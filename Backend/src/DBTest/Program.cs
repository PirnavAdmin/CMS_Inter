using System;
using System.Data;
using System.IO;
using System.Text.Json;
using MySqlConnector;

class Program
{
    static void Main(string[] args)
    {
        string appSettingsPath = Path.Combine(AppContext.BaseDirectory, "../../../../CollegeManagement.API/appsettings.json");
        if (!File.Exists(appSettingsPath))
        {
            appSettingsPath = Path.Combine(Directory.GetCurrentDirectory(), "Backend/src/CollegeManagement.API/appsettings.json");
        }
        
        string connStr = "";
        if (File.Exists(appSettingsPath))
        {
            var json = JsonDocument.Parse(File.ReadAllText(appSettingsPath));
            connStr = json.RootElement.GetProperty("ConnectionStrings").GetProperty("DefaultConnection").GetString() ?? "";
        }

        if (string.IsNullOrEmpty(connStr))
        {
            Console.WriteLine("Could not find ConnectionString in appsettings.json");
            return;
        }

        if (args.Length > 0 && args[0] == "AUDIT_DUMP")
        {
            string outDir = args.Length > 1 ? args[1] : Directory.GetCurrentDirectory();
            DBTest.AuditDump.Run(connStr, outDir);
            return;
        }

        if (args.Length > 0 && args[0] == "DEPLOY_TEMPLATES")
        {
            string sqlFile = args.Length > 1 ? args[1] : "scratch/update_templates_sps.sql";
            DBTest.DeployTemplates.Run(connStr, sqlFile);
            return;
        }

        if (args.Length > 0 && args[0] == "DROP_DEFAULTS")
        {
            DBTest.DropDefaults.Run(connStr);
            return;
        }

        if (args.Length > 0 && args[0] == "VERIFY_ISOLATION")
        {
            DBTest.VerifyMultiTenantIsolation.Run(connStr);
            return;
        }

        if (args.Length > 0 && args[0] == "DEPLOY_CANTEEN")
        {
            string sqlFile = args.Length > 1
                ? args[1]
                : Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../CollegeManagement.API/Database/Canteen/01_Canteen_Schema_And_SPs.sql"));
            DBTest.DeployCanteenModule.Run(connStr, sqlFile);
            return;
        }

        if (args.Length > 0 && args[0] == "DEPLOY_ACADEMIC_CALENDAR")
        {
            string apiRoot = args.Length > 1
                ? args[1]
                : Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "Backend/src/CollegeManagement.API"));
            DBTest.DeployAcademicCalendarModule.Run(connStr, apiRoot);
            return;
        }

        string sql = args.Length > 0 ? string.Join(" ", args) : Console.In.ReadToEnd();
        if (string.IsNullOrWhiteSpace(sql))
        {
            Console.WriteLine("No SQL provided.");
            return;
        }

        using var conn = new MySqlConnection(connStr);
        conn.Open();

        using var cmd = new MySqlCommand(sql, conn);
        cmd.CommandTimeout = 120;

        try
        {
            using var reader = cmd.ExecuteReader();
            bool hasResult = false;
            do
            {
                if (reader.HasRows)
                {
                    hasResult = true;
                    var schema = reader.GetColumnSchema();
                    var headers = new List<string>();
                    foreach (var col in schema)
                    {
                        headers.Add(col.ColumnName);
                    }
                    Console.WriteLine(string.Join("\t|\t", headers));
                    Console.WriteLine(new string('-', 80));

                    while (reader.Read())
                    {
                        var row = new List<string>();
                        for (int i = 0; i < reader.FieldCount; i++)
                        {
                            row.Add(reader.IsDBNull(i) ? "NULL" : reader.GetValue(i)?.ToString() ?? "");
                        }
                        Console.WriteLine(string.Join("\t|\t", row));
                    }
                    Console.WriteLine();
                }
            } while (reader.NextResult());

            if (!hasResult)
            {
                Console.WriteLine($"Query executed successfully. Affected rows: {reader.RecordsAffected}");
            }
        }
        catch (Exception ex)
        {
            Console.WriteLine($"Error: {ex.Message}");
        }
    }
}
