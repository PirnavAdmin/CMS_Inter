using System;
using System.Collections.Generic;
using MySqlConnector;

namespace DBTest
{
    public static class DropDefaults
    {
        public static void Run(string connStr)
        {
            using var conn = new MySqlConnection(connStr);
            conn.Open();

            var queries = new List<(string Table, string Column)>();

            using (var cmd = new MySqlCommand(@"
                SELECT TABLE_NAME, COLUMN_NAME 
                FROM INFORMATION_SCHEMA.COLUMNS 
                WHERE TABLE_SCHEMA = 'CollegeManagement' 
                  AND COLUMN_NAME IN ('CollegeId', 'CampusId') 
                  AND COLUMN_DEFAULT = '1';", conn))
            using (var reader = cmd.ExecuteReader())
            {
                while (reader.Read())
                {
                    queries.Add((reader.GetString(0), reader.GetString(1)));
                }
            }

            Console.WriteLine($"Found {queries.Count} columns with DEFAULT 1 to remediate.");

            int successCount = 0;
            foreach (var (table, column) in queries)
            {
                try
                {
                    string sql = $"ALTER TABLE `{table}` ALTER COLUMN `{column}` DROP DEFAULT;";
                    using var alterCmd = new MySqlCommand(sql, conn);
                    alterCmd.ExecuteNonQuery();
                    Console.WriteLine($"[SUCCESS] {table}.{column}: DROP DEFAULT");
                    successCount++;
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[ERROR] Failed to drop default on {table}.{column}: {ex.Message}");
                }
            }

            Console.WriteLine($"\nCompleted: {successCount}/{queries.Count} table columns successfully updated.");
        }
    }
}
