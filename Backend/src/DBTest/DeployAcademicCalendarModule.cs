using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Dapper;
using MySqlConnector;

namespace DBTest
{
    public static class DeployAcademicCalendarModule
    {
        public static void Run(string defaultConnStr, string apiRoot)
        {
            string colMigrationPath = Path.Combine(apiRoot, "Database", "Scripts", "StoredProcedures", "AcademicCalendarModule", "02_Add_Audience_And_StaffType_To_AcademicCalendar.sql");
            string spScriptPath = Path.Combine(apiRoot, "Database", "Scripts", "StoredProcedures", "AcademicCalendarModule", "01_Unified_AcademicCalendar_Stored_Procedures.sql");
            string rbacScriptPath = Path.Combine(apiRoot, "Database", "Scripts", "StoredProcedures", "RoleModule", "13_Seed_Academic_Calendar_Portal_RBAC.sql");

            foreach (var p in new[] { colMigrationPath, spScriptPath, rbacScriptPath })
            {
                if (!File.Exists(p))
                {
                    Console.WriteLine($"[ERROR] Missing SQL file: {p}");
                    return;
                }
            }

            List<string> targetDatabases;
            using (var rootConn = new MySqlConnection(defaultConnStr))
            {
                rootConn.Open();
                targetDatabases = rootConn.Query<string>(
                    @"SELECT SCHEMA_NAME
                      FROM information_schema.SCHEMATA
                      WHERE SCHEMA_NAME = 'CollegeManagement' OR SCHEMA_NAME LIKE 'cms_college_%'
                      ORDER BY SCHEMA_NAME;")
                    .ToList();
            }

            Console.WriteLine($"Target schemas ({targetDatabases.Count}): {string.Join(", ", targetDatabases)}");

            foreach (var dbName in targetDatabases)
            {
                Console.WriteLine($"\n================ Deploying to schema: {dbName} ================");
                var csb = new MySqlConnectionStringBuilder(defaultConnStr)
                {
                    Database = dbName,
                    AllowUserVariables = true
                };

                using var conn = new MySqlConnection(csb.ConnectionString);
                conn.Open();
                conn.Execute("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;");

                int hasTable = conn.ExecuteScalar<int>(
                    "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @Db AND TABLE_NAME = 'AcademicCalendarEvents';",
                    new { Db = dbName });

                if (hasTable == 0)
                {
                    Console.WriteLine($"  [SKIP] AcademicCalendarEvents not present in {dbName}.");
                    continue;
                }

                // 1. Schema migration
                ExecuteSemicolonStatements(conn, File.ReadAllText(colMigrationPath), "SchemaMigration");

                // 2. Stored Procedures (DELIMITER // blocks)
                DeploySlashSlashProcedures(conn, File.ReadAllText(spScriptPath));

                // 3. RBAC Aliases, RoleModules & RolePermissions
                ExecuteSemicolonStatements(conn, File.ReadAllText(rbacScriptPath), "RBACSeed");

                // 4. Verify
                var cols = conn.Query<string>(
                    @"SELECT COLUMN_NAME
                      FROM information_schema.COLUMNS
                      WHERE TABLE_SCHEMA = @Db AND TABLE_NAME = 'AcademicCalendarEvents'
                        AND COLUMN_NAME IN ('Audience', 'StaffType');",
                    new { Db = dbName }).ToList();
                var spCount = conn.ExecuteScalar<int>(
                    @"SELECT COUNT(*)
                      FROM information_schema.ROUTINES
                      WHERE ROUTINE_SCHEMA = @Db AND ROUTINE_TYPE = 'PROCEDURE'
                        AND (ROUTINE_NAME LIKE 'sp_%AcademicCalendar%' OR ROUTINE_NAME = 'sp_GetUserCalendarAudienceScope');",
                    new { Db = dbName });
                var holidayViewCount = conn.ExecuteScalar<int>(
                    @"SELECT COUNT(DISTINCT rp.RoleId)
                      FROM RolePermissions rp
                      INNER JOIN Permissions p ON p.PermissionId = rp.PermissionId
                      WHERE LOWER(p.SubModule) = 'holiday management'
                        AND LOWER(p.Action) = 'view'
                        AND COALESCE(p.ScreenCode, '') = '';");

                Console.WriteLine($"  [VERIFY {dbName}] Columns=[{string.Join(",", cols)}], CalendarSPs={spCount}, RolesWithHolidayView={holidayViewCount}");
            }
        }

        private static void ExecuteSemicolonStatements(MySqlConnection conn, string sql, string label)
        {
            sql = sql.TrimStart('\uFEFF', '\u200B');
            var lines = sql.Split(new[] { "\r\n", "\n" }, StringSplitOptions.None)
                .Where(l => !l.TrimStart().StartsWith("--"));
            string cleaned = string.Join("\n", lines);

            var statements = cleaned.Split(';', StringSplitOptions.RemoveEmptyEntries);
            int ok = 0;
            foreach (var raw in statements)
            {
                string stmt = raw.Trim();
                if (string.IsNullOrWhiteSpace(stmt)) continue;

                using var cmd = new MySqlCommand(stmt, conn) { CommandTimeout = 120 };
                cmd.ExecuteNonQuery();
                ok++;
            }
            Console.WriteLine($"  [{label}] Executed {ok} statements.");
        }

        private static void DeploySlashSlashProcedures(MySqlConnection conn, string fullSql)
        {
            fullSql = fullSql.TrimStart('\uFEFF', '\u200B');
            var blocks = fullSql.Split(new[] { "DROP PROCEDURE IF EXISTS" }, StringSplitOptions.RemoveEmptyEntries);
            int deployed = 0;
            foreach (var block in blocks)
            {
                var match = Regex.Match(block, @"^\s*`?([a-zA-Z0-9_]+)`?\s*//\s*([\s\S]+?)\s*//", RegexOptions.IgnoreCase);
                if (!match.Success) continue;

                string spName = match.Groups[1].Value.Trim();
                string createBody = match.Groups[2].Value.Trim();

                using (var dropCmd = new MySqlCommand($"DROP PROCEDURE IF EXISTS `{spName}`;", conn) { CommandTimeout = 60 })
                {
                    dropCmd.ExecuteNonQuery();
                }
                using (var createCmd = new MySqlCommand(createBody, conn) { CommandTimeout = 60 })
                {
                    createCmd.ExecuteNonQuery();
                }
                deployed++;
                Console.WriteLine($"  [SP OK] {spName}");
            }
            Console.WriteLine($"  [SPs] Deployed {deployed} procedures.");
        }
    }
}
