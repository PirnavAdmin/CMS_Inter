using System;
using System.IO;
using System.Text.RegularExpressions;
using MySqlConnector;

namespace DBTest
{
    public class DeployTemplates
    {
        public static void Run(string connStr, string sqlFilePath)
        {
            Console.WriteLine("Deploying templates stored procedures from: " + sqlFilePath);
            using var conn = new MySqlConnection(connStr);
            conn.Open();

            string fullSql = File.ReadAllText(sqlFilePath);
            // Clean BOM
            fullSql = fullSql.TrimStart('\uFEFF', '\u200B');

            // Find all DROP and CREATE statements
            var parts = fullSql.Split(new[] { "DROP PROCEDURE IF EXISTS" }, StringSplitOptions.RemoveEmptyEntries);

            foreach (var part in parts)
            {
                var cleanPart = ("DROP PROCEDURE IF EXISTS " + part).Trim();
                var match = Regex.Match(cleanPart, @"DROP\s+PROCEDURE\s+IF\s+EXISTS\s+`?([a-zA-Z0-9_]+)`?\s*;([\s\S]+)", RegexOptions.IgnoreCase);
                if (match.Success)
                {
                    string spName = match.Groups[1].Value.Trim();
                    string createBody = match.Groups[2].Value.Trim();

                    try
                    {
                        using var dropCmd = new MySqlCommand($"DROP PROCEDURE IF EXISTS `{spName}`;", conn);
                        dropCmd.ExecuteNonQuery();

                        using var createCmd = new MySqlCommand(createBody, conn);
                        createCmd.ExecuteNonQuery();

                        Console.WriteLine($"[DEPLOYED] Stored Procedure: `{spName}`");
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"[ERROR] `{spName}`: {ex.Message}");
                    }
                }
                else
                {
                    // Maybe comment block
                }
            }
            Console.WriteLine("Templates deployment finished.");
        }
    }
}
