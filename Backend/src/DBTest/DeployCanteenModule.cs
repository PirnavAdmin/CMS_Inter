using System;
using System.IO;
using System.Text.RegularExpressions;
using MySqlConnector;

namespace DBTest
{
    public static class DeployCanteenModule
    {
        public static void Run(string connStr, string sqlFilePath)
        {
            Console.WriteLine("=================================================================");
            Console.WriteLine("  DEPLOYING CANTEEN MODULE SCHEMA, ROLES, PERMISSIONS & SPs");
            Console.WriteLine("=================================================================");
            Console.WriteLine($"Reading SQL from: {sqlFilePath}");

            if (!File.Exists(sqlFilePath))
            {
                Console.WriteLine("[ERROR] SQL file not found!");
                return;
            }

            string fullSql = File.ReadAllText(sqlFilePath).TrimStart('\uFEFF', '\u200B');

            // Split Part 1-3 (DDL & Seeds before PART 4 stored procedures) from Part 4 (Stored Procedures)
            int part4Idx = fullSql.IndexOf("-- PART 4:", StringComparison.OrdinalIgnoreCase);
            string ddlAndSeedSql = part4Idx > 0 ? fullSql.Substring(0, part4Idx) : fullSql;
            string spSql = part4Idx > 0 ? fullSql.Substring(part4Idx) : string.Empty;

            using var conn = new MySqlConnection(connStr);
            conn.Open();
            using (var collationCmd = new MySqlCommand("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;", conn))
            {
                collationCmd.ExecuteNonQuery();
            }
            Console.WriteLine("Connected to CMS MySQL database successfully (utf8mb4_unicode_ci).");

            // 1. Execute DDL & Seeds statement-by-statement
            var statements = ddlAndSeedSql.Split(';', StringSplitOptions.RemoveEmptyEntries);
            int executed = 0;
            int failed = 0;
            foreach (var raw in statements)
            {
                // Strip leading single-line comments
                var lines = raw.Split(new[] { "\r\n", "\n" }, StringSplitOptions.None);
                var cleanedLines = System.Linq.Enumerable.Where(lines, l => !l.TrimStart().StartsWith("--"));
                string stmt = string.Join("\n", cleanedLines).Trim();
                if (string.IsNullOrWhiteSpace(stmt)) continue;

                try
                {
                    using var cmd = new MySqlCommand(stmt, conn) { CommandTimeout = 120 };
                    cmd.ExecuteNonQuery();
                    executed++;
                }
                catch (Exception ex)
                {
                    failed++;
                    Console.WriteLine($"[DDL/SEED ERROR] {ex.Message}\nStatement: {stmt.Substring(0, Math.Min(120, stmt.Length))}...");
                }
            }
            Console.WriteLine($"[1/2] DDL & Seeds finished: {executed} succeeded, {failed} failed.");

            // 2. Execute Stored Procedures (DELIMITER $$ blocks)
            if (!string.IsNullOrWhiteSpace(spSql))
            {
                var spBlocks = spSql.Split(new[] { "DROP PROCEDURE IF EXISTS" }, StringSplitOptions.RemoveEmptyEntries);
                int spOk = 0;
                int spFail = 0;
                foreach (var block in spBlocks)
                {
                    var match = Regex.Match(block, @"^\s*`?([a-zA-Z0-9_]+)`?\s*;\s*DELIMITER\s+\$\$\s*([\s\S]+?)\s*\$\$\s*DELIMITER\s*;", RegexOptions.IgnoreCase);
                    if (!match.Success) continue;

                    string spName = match.Groups[1].Value.Trim();
                    string createBody = match.Groups[2].Value.Trim();

                    try
                    {
                        using (var dropCmd = new MySqlCommand($"DROP PROCEDURE IF EXISTS `{spName}`;", conn) { CommandTimeout = 60 })
                        {
                            dropCmd.ExecuteNonQuery();
                        }
                        using (var createCmd = new MySqlCommand(createBody, conn) { CommandTimeout = 60 })
                        {
                            createCmd.ExecuteNonQuery();
                        }
                        spOk++;
                        Console.WriteLine($"  [OK] {spName}");
                    }
                    catch (Exception ex)
                    {
                        spFail++;
                        Console.WriteLine($"  [FAIL] {spName}: {ex.Message}");
                    }
                }
                Console.WriteLine($"[2/2] Stored Procedures finished: {spOk} deployed, {spFail} failed.");
            }
        }
    }
}
