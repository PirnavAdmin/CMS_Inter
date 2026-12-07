using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Models.Tenancy;
using CollegeManagement.API.Services.Interfaces;
using Dapper;
using Microsoft.Extensions.Logging;
using MySqlConnector;

namespace CollegeManagement.API.Services.Implementations
{
    public class TenantMigrationService : ITenantMigrationService
    {
        private readonly ITenantCatalogService _catalog;
        private readonly ITenantProvisioningService _provisioning;
        private readonly ILogger<TenantMigrationService> _logger;

        private static readonly HashSet<string> PlatformOnlyTables = new(StringComparer.OrdinalIgnoreCase)
        {
            "PlatformAuditLogs",
            "PlatformPayments",
            "PlatformNotifications",
            "PlatformSettings",
            "PlanModuleMatrix",
            "CollegeSubscriptions"
        };

        private static readonly HashSet<string> LookupTablesAllowingNullCollegeId = new(StringComparer.OrdinalIgnoreCase)
        {
            "Roles",
            "Departments",
            "Designations",
            "Boards",
            "AcademicLevels",
            "HolidayTypes",
            "LeaveCategories",
            "TemplateTypes",
            "Templates",
            "DocumentTemplates",
            "SubjectGroups",
            "GradeScales",
            "FeeTypes",
            "SubscriptionPlans"
        };

        private static readonly Dictionary<string, (string Table, string Column)> ImplicitDomainParents = new(StringComparer.OrdinalIgnoreCase)
        {
            ["CampusId"] = ("Campuses", "CampusId"),
            ["UserId"] = ("Users", "UserId"),
            ["StudentId"] = ("Students", "StudentId"),
            ["StaffId"] = ("Staff", "Id"),
            ["AdminId"] = ("admins", "id"),
            ["ExaminationId"] = ("Examinations", "ExaminationId"),
            ["ExamScheduleId"] = ("ExamSchedules", "ExamScheduleId"),
            ["StudentFeeId"] = ("StudentFees", "StudentFeeId"),
            ["FeePaymentPlanId"] = ("FeePaymentPlans", "FeePaymentPlanId"),
            ["FeeInstallmentId"] = ("FeeInstallments", "FeeInstallmentId"),
            ["OrderId"] = ("CanteenOrders", "OrderId"),
            ["OutletId"] = ("CanteenOutlets", "OutletId"),
            ["MenuItemId"] = ("CanteenMenuItems", "MenuItemId"),
            ["RouteId"] = ("TransportRoutes", "RouteId"),
            ["VehicleId"] = ("TransportVehicles", "VehicleId"),
            ["BlockId"] = ("HostelBlocks", "BlockId"),
            ["HostelBlockId"] = ("HostelBlocks", "BlockId"),
            ["RoomId"] = ("HostelRooms", "RoomId"),
            ["DepartmentId"] = ("Departments", "DepartmentId")
        };

        public TenantMigrationService(
            ITenantCatalogService catalog,
            ITenantProvisioningService provisioning,
            ILogger<TenantMigrationService> logger)
        {
            _catalog = catalog;
            _provisioning = provisioning;
            _logger = logger;
        }

        private string GetSourceDatabaseName()
        {
            var csb = new MySqlConnectionStringBuilder(_catalog.DefaultConnectionString);
            if (string.IsNullOrWhiteSpace(csb.Database))
                throw new InvalidOperationException("DefaultConnection must specify Database.");
            return csb.Database;
        }

        private string GetMasterDatabaseName()
        {
            var csb = new MySqlConnectionStringBuilder(_catalog.MasterConnectionString);
            return csb.Database;
        }

        public async Task<TenancyInspectionReport> InspectAsync(CancellationToken ct = default)
        {
            var sourceDb = GetSourceDatabaseName();
            var masterDb = GetMasterDatabaseName();
            var report = new TenancyInspectionReport
            {
                SourceDatabase = sourceDb,
                MasterDatabase = masterDb
            };

            await using var conn = new MySqlConnection(_catalog.DefaultConnectionString);
            await conn.OpenAsync(ct);

            report.Databases = (await conn.QueryAsync<string>(new CommandDefinition("SHOW DATABASES;", cancellationToken: ct))).ToList();
            report.Grants = (await conn.QueryAsync<string>(new CommandDefinition("SHOW GRANTS FOR CURRENT_USER();", cancellationToken: ct))).ToList();

            report.SourceTablesCount = await conn.ExecuteScalarAsync<int>(new CommandDefinition(
                "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @Db AND TABLE_TYPE = 'BASE TABLE';",
                new { Db = sourceDb }, cancellationToken: ct));
            report.SourceViewsCount = await conn.ExecuteScalarAsync<int>(new CommandDefinition(
                "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = @Db AND TABLE_TYPE = 'VIEW';",
                new { Db = sourceDb }, cancellationToken: ct));
            report.SourceRoutinesCount = await conn.ExecuteScalarAsync<int>(new CommandDefinition(
                "SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = @Db;",
                new { Db = sourceDb }, cancellationToken: ct));
            report.SourceTriggersCount = await conn.ExecuteScalarAsync<int>(new CommandDefinition(
                "SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = @Db;",
                new { Db = sourceDb }, cancellationToken: ct));

            var colleges = await conn.QueryAsync<dynamic>(new CommandDefinition(
                "SELECT CollegeId, CollegeCode, CollegeName, Status, IsDeleted FROM Colleges ORDER BY CollegeId;",
                cancellationToken: ct));
            foreach (var c in colleges)
            {
                report.SourceColleges.Add((
                    Convert.ToInt32(c.CollegeId),
                    (string)(c.CollegeCode ?? ""),
                    (string)(c.CollegeName ?? ""),
                    (string)(c.Status ?? ""),
                    c.IsDeleted != null && Convert.ToBoolean(c.IsDeleted)));
            }

            report.MasterCatalogExists = await _catalog.IsMasterCatalogAvailableAsync(ct);
            if (report.MasterCatalogExists)
            {
                await using var masterConn = new MySqlConnection(_catalog.MasterConnectionString);
                await masterConn.OpenAsync(ct);
                report.RegisteredTenantsCount = await masterConn.ExecuteScalarAsync<int>(
                    new CommandDefinition("SELECT COUNT(*) FROM Tenants;", cancellationToken: ct));
                report.DirectoryEntriesCount = await masterConn.ExecuteScalarAsync<int>(
                    new CommandDefinition("SELECT COUNT(*) FROM UserTenantDirectory;", cancellationToken: ct));
            }

            return report;
        }

        public async Task<IReadOnlyList<TenantMigrationResult>> MigrateSharedToTenantsAsync(
            int? onlyCollegeId = null,
            CancellationToken ct = default)
        {
            await _catalog.EnsureMasterSchemaAsync(ct);

            var sourceDb = GetSourceDatabaseName();
            var results = new List<TenantMigrationResult>();

            await using var sourceConn = new MySqlConnection(_catalog.DefaultConnectionString);
            await sourceConn.OpenAsync(ct);

            // Sync SuperAdmins first into UserTenantDirectory (CollegeId = 0, IsSuperAdmin = true)
            await SyncSuperAdminsFromSourceAsync(sourceConn, ct);

            var colleges = (await sourceConn.QueryAsync<dynamic>(new CommandDefinition(@"
                SELECT CollegeId, CollegeCode, CollegeName, Status
                FROM Colleges
                WHERE IsDeleted = 0
                  AND (@OnlyId IS NULL OR CollegeId = @OnlyId)
                ORDER BY CollegeId;",
                new { OnlyId = onlyCollegeId },
                cancellationToken: ct))).ToList();

            var schemaMeta = await LoadSchemaMetadataAsync(sourceConn, sourceDb, ct);
            var orderedTables = TopologicalSortTables(schemaMeta.Tables, schemaMeta.ForeignKeys);

            foreach (var c in colleges)
            {
                int collegeId = Convert.ToInt32(c.CollegeId);
                string collegeCode = ((string?)c.CollegeCode ?? $"COL{collegeId}").Trim().ToUpperInvariant();
                string collegeName = ((string?)c.CollegeName ?? $"College {collegeId}").Trim();
                string status = ((string?)c.Status ?? "Active").Trim();
                bool isActive = string.Equals(status, "Active", StringComparison.OrdinalIgnoreCase);

                string targetDb = _catalog.BuildTenantDatabaseName(collegeId);
                string tenantConnStr = _catalog.BuildTenantConnectionString(targetDb);

                var migrationResult = new TenantMigrationResult
                {
                    CollegeId = collegeId,
                    CollegeCode = collegeCode,
                    TargetDatabase = targetDb
                };

                try
                {
                    _logger.LogInformation("Starting migration for CollegeId {CollegeId} ({Code}) -> {TargetDb}...", collegeId, collegeCode, targetDb);

                    // 1. Clone tables, views, functions, procedures (triggers deferred until after bulk copy)
                    await _provisioning.CloneSchemaAndRoutinesAsync(sourceDb, targetDb, includeTriggers: false, ct);

                    // 2. Copy college-scoped data in parent-to-child FK topological order
                    var copiedTables = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    await using (var targetConn = new MySqlConnection(BuildMigrationConnectionString(targetDb)))
                    {
                        await targetConn.OpenAsync(ct);
                        await targetConn.ExecuteAsync(new CommandDefinition("SET FOREIGN_KEY_CHECKS = 0; SET UNIQUE_CHECKS = 0;", cancellationToken: ct));

                        try
                        {
                            foreach (var table in orderedTables)
                            {
                                if (ct.IsCancellationRequested) break;

                                if (PlatformOnlyTables.Contains(table))
                                {
                                    copiedTables.Add(table);
                                    continue;
                                }

                                var columns = schemaMeta.TableColumns[table];
                                var insertColumns = schemaMeta.InsertableColumns[table];
                                var fks = schemaMeta.ForeignKeys.Where(f => string.Equals(f.Table, table, StringComparison.OrdinalIgnoreCase)).ToList();

                                var whereClause = await BuildWhereClauseAsync(
                                    table,
                                    columns,
                                    fks,
                                    copiedTables,
                                    sourceDb,
                                    targetDb,
                                    collegeId,
                                    targetConn,
                                    ct);

                                await targetConn.ExecuteAsync(new CommandDefinition(
                                    $"TRUNCATE TABLE `{targetDb}`.`{table}`;",
                                    cancellationToken: ct));

                                var colList = string.Join(", ", insertColumns.Select(col => $"`{col}`"));
                                var sql = $"INSERT IGNORE INTO `{targetDb}`.`{table}` ({colList}) SELECT {colList} FROM `{sourceDb}`.`{table}` {whereClause};";
                                int rows = await targetConn.ExecuteAsync(new CommandDefinition(sql, new { CollegeId = collegeId }, commandTimeout: 300, cancellationToken: ct));

                                copiedTables.Add(table);
                                migrationResult.TablesProcessed++;
                                migrationResult.TotalRowsCopied += rows;
                            }
                        }
                        finally
                        {
                            await targetConn.ExecuteAsync(new CommandDefinition("SET UNIQUE_CHECKS = 1; SET FOREIGN_KEY_CHECKS = 1;", cancellationToken: ct));
                        }
                    }

                    // 3. Re-apply triggers now that bulk copy is complete
                    await _provisioning.ApplyTriggersAsync(sourceDb, targetDb, ct);

                    // 4. Register tenant & sync UserTenantDirectory
                    await _catalog.UpsertTenantAsync(new TenantRecord
                    {
                        CollegeId = collegeId,
                        CollegeCode = collegeCode,
                        CollegeName = collegeName,
                        DatabaseName = targetDb,
                        ConnectionString = tenantConnStr,
                        Status = status,
                        IsActive = isActive
                    }, ct);

                    migrationResult.DirectoryEntriesSynced = await _catalog.SyncCollegeDirectoryFromDatabaseAsync(collegeId, tenantConnStr, ct);
                    migrationResult.Success = true;

                    await _catalog.RecordMigrationAsync(
                        collegeId,
                        "shared_to_tenant_initial_v1",
                        true,
                        $"Tables={migrationResult.TablesProcessed}, Rows={migrationResult.TotalRowsCopied}, Directory={migrationResult.DirectoryEntriesSynced}",
                        ct);

                    _logger.LogInformation("Completed migration for CollegeId {CollegeId} -> {TargetDb}: {Tables} tables, {Rows} rows copied, {Dir} directory entries.",
                        collegeId, targetDb, migrationResult.TablesProcessed, migrationResult.TotalRowsCopied, migrationResult.DirectoryEntriesSynced);
                }
                catch (Exception ex)
                {
                    migrationResult.Success = false;
                    migrationResult.ErrorMessage = ex.Message;
                    _logger.LogError(ex, "Migration failed for CollegeId {CollegeId} ({TargetDb})", collegeId, targetDb);
                    await _catalog.RecordMigrationAsync(collegeId, "shared_to_tenant_initial_v1", false, ex.ToString(), ct);
                }

                results.Add(migrationResult);
            }

            return results;
        }

        public async Task<int> DeployStoredProceduresToAllTenantsAsync(CancellationToken ct = default)
        {
            var tenants = await _catalog.GetAllActiveTenantsAsync(ct);
            int succeeded = 0;

            foreach (var tenant in tenants)
            {
                if (ct.IsCancellationRequested) break;
                var connStr = tenant.ConnectionString;

                await CollegeManagement.API.Tests.CertificateDbDeployer.DeployProceduresAsync(connStr);
                await CollegeManagement.API.Tests.ExamCellModuleDbDeployer.DeployProceduresAsync(connStr);
                await CollegeManagement.API.Tests.DriverModuleDbDeployer.DeployProceduresAsync(connStr);
                await CollegeManagement.API.Tests.InventoryDbDeployer.DeployAsync(connStr);

                await _catalog.RecordMigrationAsync(tenant.CollegeId, $"sp_deploy_{DateTime.UtcNow:yyyyMMddHHmmss}", true, "Deployed module SPs", ct);
                succeeded++;
            }

            return succeeded;
        }

        public async Task<int> SyncAllTenantsSchemaFromSourceAsync(CancellationToken ct = default)
        {
            var sourceDb = GetSourceDatabaseName();
            await using var masterConn = new MySqlConnection(_catalog.MasterConnectionString);
            await masterConn.OpenAsync(ct);
            var tenants = (await masterConn.QueryAsync<TenantRecord>(new CommandDefinition(
                "SELECT CollegeId, CollegeCode, CollegeName, DatabaseName, ConnectionString, Status, IsActive FROM Tenants ORDER BY CollegeId ASC;",
                cancellationToken: ct))).ToList();
            int synced = 0;

            foreach (var tenant in tenants)
            {
                if (ct.IsCancellationRequested) break;
                _logger.LogInformation("Synchronizing schema, collation & routines for CollegeId {CollegeId} ({Db})...", tenant.CollegeId, tenant.DatabaseName);
                await _provisioning.CloneSchemaAndRoutinesAsync(sourceDb, tenant.DatabaseName, includeTriggers: false, ct);
                await _catalog.RecordMigrationAsync(tenant.CollegeId, $"schema_sync_{DateTime.UtcNow:yyyyMMddHHmmss}", true, $"Synced schema, collation & routines from {sourceDb}", ct);
                synced++;
            }

            return synced;
        }

        private string BuildMigrationConnectionString(string databaseName)
        {
            var csb = new MySqlConnectionStringBuilder(_catalog.DefaultConnectionString)
            {
                Database = databaseName,
                DefaultCommandTimeout = 300,
                AllowUserVariables = true
            };
            return csb.ConnectionString;
        }

        private async Task SyncSuperAdminsFromSourceAsync(MySqlConnection sourceConn, CancellationToken ct)
        {
            var superAdmins = await sourceConn.QueryAsync<dynamic>(new CommandDefinition(@"
                SELECT u.UserId, u.Email, u.PhoneNumber, u.IsActive, r.RoleName
                FROM Users u
                INNER JOIN Roles r ON u.RoleId = r.RoleId
                WHERE LOWER(r.RoleName) IN ('super admin', 'superadmin');", cancellationToken: ct));

            foreach (var sa in superAdmins)
            {
                string? email = sa.Email as string;
                if (string.IsNullOrWhiteSpace(email)) continue;
                bool active = sa.IsActive != null && Convert.ToBoolean(sa.IsActive);
                string? phone = sa.PhoneNumber as string;
                var extras = !string.IsNullOrWhiteSpace(phone) ? new[] { (phone.Trim(), "Phone") } : null;

                await _catalog.UpsertUserDirectoryEntriesAsync(
                    0,
                    Convert.ToInt32(sa.UserId),
                    email,
                    sa.RoleName as string ?? "Super Admin",
                    true,
                    active,
                    extras,
                    ct);
            }
        }

        private async Task<(List<string> Tables, Dictionary<string, List<string>> TableColumns, Dictionary<string, List<string>> InsertableColumns, List<(string Table, string Column, string RefTable, string RefColumn)> ForeignKeys)> LoadSchemaMetadataAsync(
            MySqlConnection sourceConn,
            string sourceDb,
            CancellationToken ct)
        {
            var tables = (await sourceConn.QueryAsync<string>(new CommandDefinition(
                "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = @Db AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME;",
                new { Db = sourceDb }, cancellationToken: ct))).ToList();

            var colsRaw = await sourceConn.QueryAsync<(string TableName, string ColumnName, string Extra)>(new CommandDefinition(
                @"SELECT TABLE_NAME, COLUMN_NAME, COALESCE(EXTRA, '')
                  FROM information_schema.COLUMNS
                  WHERE TABLE_SCHEMA = @Db
                  ORDER BY TABLE_NAME, ORDINAL_POSITION;",
                new { Db = sourceDb }, cancellationToken: ct));

            var colsGrouped = colsRaw.GroupBy(x => x.TableName, StringComparer.OrdinalIgnoreCase).ToList();

            var tableColumns = colsGrouped.ToDictionary(
                g => g.Key,
                g => g.Select(x => x.ColumnName).ToList(),
                StringComparer.OrdinalIgnoreCase);

            var insertableColumns = colsGrouped.ToDictionary(
                g => g.Key,
                g => g.Where(x => !x.Extra.Contains("GENERATED", StringComparison.OrdinalIgnoreCase))
                      .Select(x => x.ColumnName)
                      .ToList(),
                StringComparer.OrdinalIgnoreCase);

            var fks = (await sourceConn.QueryAsync<(string Table, string Column, string RefTable, string RefColumn)>(new CommandDefinition(
                @"SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
                  FROM information_schema.KEY_COLUMN_USAGE
                  WHERE TABLE_SCHEMA = @Db
                    AND REFERENCED_TABLE_SCHEMA = @Db
                    AND REFERENCED_TABLE_NAME IS NOT NULL;",
                new { Db = sourceDb }, cancellationToken: ct))).ToList();

            return (tables, tableColumns, insertableColumns, fks);
        }

        private static List<string> TopologicalSortTables(
            List<string> tables,
            List<(string Table, string Column, string RefTable, string RefColumn)> fks)
        {
            var priority = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase)
            {
                ["Colleges"] = 1,
                ["Campuses"] = 2,
                ["Roles"] = 3,
                ["Departments"] = 4,
                ["Designations"] = 5,
                ["admins"] = 6,
                ["Staff"] = 7,
                ["Students"] = 8,
                ["Users"] = 9
            };

            var sorted = new List<string>();
            var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var visiting = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            var depMap = tables.ToDictionary(t => t, _ => new HashSet<string>(StringComparer.OrdinalIgnoreCase), StringComparer.OrdinalIgnoreCase);
            foreach (var fk in fks)
            {
                if (!string.Equals(fk.Table, fk.RefTable, StringComparison.OrdinalIgnoreCase) && depMap.ContainsKey(fk.Table))
                {
                    depMap[fk.Table].Add(fk.RefTable);
                }
            }

            void Visit(string table)
            {
                if (visited.Contains(table)) return;
                if (visiting.Contains(table)) return; // Break cycles safely (FK_CHECKS=0 is set during insert)

                visiting.Add(table);
                if (depMap.TryGetValue(table, out var parents))
                {
                    foreach (var p in parents.OrderBy(x => priority.GetValueOrDefault(x, 100)).ThenBy(x => x))
                    {
                        Visit(p);
                    }
                }
                visiting.Remove(table);
                visited.Add(table);
                sorted.Add(table);
            }

            foreach (var t in tables.OrderBy(x => priority.GetValueOrDefault(x, 100)).ThenBy(x => x))
            {
                Visit(t);
            }

            return sorted;
        }

        private static async Task<string> BuildWhereClauseAsync(
            string table,
            List<string> columns,
            List<(string Table, string Column, string RefTable, string RefColumn)> fks,
            HashSet<string> copiedTables,
            string sourceDb,
            string targetDb,
            int collegeId,
            MySqlConnection targetConn,
            CancellationToken ct)
        {
            var colSet = new HashSet<string>(columns, StringComparer.OrdinalIgnoreCase);

            // Special rules for core identity tables
            if (string.Equals(table, "Colleges", StringComparison.OrdinalIgnoreCase))
            {
                return "WHERE `CollegeId` = @CollegeId";
            }

            if (string.Equals(table, "Campuses", StringComparison.OrdinalIgnoreCase))
            {
                return "WHERE `CollegeId` = @CollegeId";
            }

            if (string.Equals(table, "Users", StringComparison.OrdinalIgnoreCase))
            {
                // Users belonging to this college OR linked via Staff/Students belonging to this college's campuses
                var parts = new List<string> { "`CollegeId` = @CollegeId" };
                if (copiedTables.Contains("Campuses"))
                {
                    parts.Add($"(`StaffId` IS NOT NULL AND `StaffId` IN (SELECT `Id` FROM `{sourceDb}`.`Staff` WHERE `CampusId` IN (SELECT `CampusId` FROM `{targetDb}`.`Campuses`)))");
                    parts.Add($"(`StudentId` IS NOT NULL AND `StudentId` IN (SELECT `StudentId` FROM `{sourceDb}`.`Students` WHERE `CampusId` IN (SELECT `CampusId` FROM `{targetDb}`.`Campuses`)))");
                }
                return $"WHERE ({string.Join(" OR ", parts)})";
            }

            if (string.Equals(table, "admins", StringComparison.OrdinalIgnoreCase))
            {
                var adminClauses = new List<string>();
                if (colSet.Contains("CollegeId"))
                    adminClauses.Add("`CollegeId` = @CollegeId");
                adminClauses.Add($"`id` IN (SELECT `AdminId` FROM `{(copiedTables.Contains("Users") ? targetDb : sourceDb)}`.`Users` WHERE `AdminId` IS NOT NULL AND `CollegeId` = @CollegeId)");
                return adminClauses.Count > 0 ? $"WHERE ({string.Join(" OR ", adminClauses)})" : string.Empty;
            }

            // 1. Direct CollegeId column
            if (colSet.Contains("CollegeId"))
            {
                if (LookupTablesAllowingNullCollegeId.Contains(table))
                {
                    return "WHERE (`CollegeId` = @CollegeId OR `CollegeId` IS NULL OR `CollegeId` = 0)";
                }

                // For mixed audit/notification tables that also carry CampusId/UserId/StaffId/StudentId, fallback cleanly
                var conditions = new List<string> { "`CollegeId` = @CollegeId" };
                if (colSet.Contains("CampusId") && copiedTables.Contains("Campuses"))
                {
                    conditions.Add($"(`CollegeId` IS NULL AND `CampusId` IN (SELECT `CampusId` FROM `{targetDb}`.`Campuses`))");
                }
                if (colSet.Contains("UserId") && copiedTables.Contains("Users"))
                {
                    conditions.Add($"(`CollegeId` IS NULL AND `UserId` IN (SELECT `UserId` FROM `{targetDb}`.`Users`))");
                }
                return $"WHERE ({string.Join(" OR ", conditions)})";
            }

            // 2. Direct CampusId column
            if (colSet.Contains("CampusId") && copiedTables.Contains("Campuses"))
            {
                if (LookupTablesAllowingNullCollegeId.Contains(table))
                {
                    return $"WHERE (`CampusId` IN (SELECT `CampusId` FROM `{targetDb}`.`Campuses`) OR `CampusId` IS NULL)";
                }
                return $"WHERE `CampusId` IN (SELECT `CampusId` FROM `{targetDb}`.`Campuses`)";
            }

            // 3. Explicit Foreign Key to an already-copied parent table (excluding pure global lookup tables if any other FK exists)
            var validFks = fks
                .Where(f => !string.Equals(f.RefTable, table, StringComparison.OrdinalIgnoreCase)
                         && copiedTables.Contains(f.RefTable)
                         && !LookupTablesAllowingNullCollegeId.Contains(f.RefTable))
                .ToList();

            if (validFks.Count > 0)
            {
                var fkClauses = validFks.Select(f => $"`{f.Column}` IN (SELECT `{f.RefColumn}` FROM `{targetDb}`.`{f.RefTable}`)");
                return $"WHERE ({string.Join(" AND ", fkClauses)})";
            }

            // 4. Implicit domain columns without formal FK constraint
            var implicitClauses = new List<string>();
            foreach (var kvp in ImplicitDomainParents)
            {
                var col = kvp.Key;
                var (parentTbl, parentCol) = kvp.Value;
                if (colSet.Contains(col) && copiedTables.Contains(parentTbl) &&
                    !string.Equals(parentTbl, table, StringComparison.OrdinalIgnoreCase) &&
                    !LookupTablesAllowingNullCollegeId.Contains(parentTbl))
                {
                    // Ensure target table actually has rows or we still filter safely (empty parent = 0 child rows!)
                    _ = await targetConn.ExecuteScalarAsync<int>(
                        new CommandDefinition("SELECT 1;", cancellationToken: ct));
                    implicitClauses.Add($"`{col}` IN (SELECT `{parentCol}` FROM `{targetDb}`.`{parentTbl}`)");
                }
            }

            if (implicitClauses.Count > 0)
            {
                return $"WHERE ({string.Join(" OR ", implicitClauses)})";
            }

            // 5. Fallback for explicit lookup FKs or pure system/global reference tables
            return string.Empty;
        }
    }
}
