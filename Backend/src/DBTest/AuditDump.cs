using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using Dapper;
using MySqlConnector;

namespace DBTest
{
    public class AuditDump
    {
        public static void Run(string connStr, string outputDir)
        {
            Console.WriteLine("Starting Full Database Audit Dump...");
            using var conn = new MySqlConnection(connStr);
            conn.Open();

            // 1. Get all tables and columns
            var columns = conn.Query<ColumnInfo>(@"
                SELECT 
                    TABLE_NAME as TableName, 
                    COLUMN_NAME as ColumnName, 
                    DATA_TYPE as DataType, 
                    IS_NULLABLE as IsNullable, 
                    COLUMN_KEY as ColumnKey, 
                    COLUMN_DEFAULT as ColumnDefault,
                    EXTRA as Extra
                FROM information_schema.COLUMNS 
                WHERE TABLE_SCHEMA = DATABASE()
                ORDER BY TABLE_NAME, ORDINAL_POSITION;").ToList();

            var tablesDict = new Dictionary<string, TableAudit>();
            foreach (var col in columns)
            {
                if (!tablesDict.TryGetValue(col.TableName, out var t))
                {
                    t = new TableAudit { TableName = col.TableName };
                    tablesDict[col.TableName] = t;
                }
                t.Columns.Add(col);
                if (col.ColumnName.Equals("CollegeId", StringComparison.OrdinalIgnoreCase)) t.HasCollegeId = true;
                if (col.ColumnName.Equals("CampusId", StringComparison.OrdinalIgnoreCase)) t.HasCampusId = true;
                if (col.ColumnName.Equals("BoardId", StringComparison.OrdinalIgnoreCase)) t.HasBoardId = true;
                if (col.ColumnName.Equals("AcademicYearId", StringComparison.OrdinalIgnoreCase)) t.HasAcademicYearId = true;
            }

            // 2. Get all indexes
            var indexes = conn.Query<IndexInfo>(@"
                SELECT 
                    TABLE_NAME as TableName,
                    INDEX_NAME as IndexName,
                    NON_UNIQUE as NonUnique,
                    COLUMN_NAME as ColumnName,
                    SEQ_IN_INDEX as SeqInIndex
                FROM information_schema.STATISTICS
                WHERE TABLE_SCHEMA = DATABASE()
                ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX;").ToList();

            foreach (var grp in indexes.GroupBy(i => (i.TableName, i.IndexName)))
            {
                var first = grp.First();
                if (tablesDict.TryGetValue(first.TableName, out var t))
                {
                    t.Indexes.Add(new TableIndex
                    {
                        IndexName = first.IndexName,
                        IsUnique = first.NonUnique == 0,
                        Columns = grp.Select(x => x.ColumnName).ToList()
                    });
                }
            }

            // 3. Get all Stored Procedures and scan bodies
            var sps = conn.Query<SpInfo>(@"
                SELECT 
                    ROUTINE_NAME as RoutineName,
                    ROUTINE_TYPE as RoutineType,
                    ROUTINE_DEFINITION as RoutineDefinition
                FROM information_schema.ROUTINES
                WHERE ROUTINE_SCHEMA = DATABASE()
                ORDER BY ROUTINE_NAME;").ToList();

            var auditedSps = new List<SpAudit>();
            foreach (var sp in sps)
            {
                // Routine definition in information_schema can be truncated or null depending on permissions, so let's check SHOW CREATE PROCEDURE if needed
                string definition = sp.RoutineDefinition ?? "";
                if (string.IsNullOrEmpty(definition))
                {
                    try
                    {
                        var showCreate = conn.QueryFirstOrDefault<dynamic>($"SHOW CREATE {sp.RoutineType} `{sp.RoutineName}`;");
                        var dict = (IDictionary<string, object>)showCreate;
                        definition = dict?["Create Procedure"]?.ToString() ?? dict?["Create Function"]?.ToString() ?? "";
                    }
                    catch { }
                }

                bool hasFallback1 = Regex.IsMatch(definition, @"(COALESCE|IFNULL|ISNULL)\s*\([^,]+,\s*1\s*\)", RegexOptions.IgnoreCase);
                bool hasCampusFallback = Regex.IsMatch(definition, @"p_CampusId\s*=\s*(COALESCE|IFNULL)\s*\([^,]+,\s*1\s*\)", RegexOptions.IgnoreCase);
                bool hasCollegeFallback = Regex.IsMatch(definition, @"p_CollegeId\s*=\s*(COALESCE|IFNULL)\s*\([^,]+,\s*1\s*\)", RegexOptions.IgnoreCase);
                bool hasCampusIsNull = Regex.IsMatch(definition, @"(CampusId\s+IS\s+NULL|p_CampusId\s+IS\s+NULL)", RegexOptions.IgnoreCase);
                bool hasCollegeIsNull = Regex.IsMatch(definition, @"(CollegeId\s+IS\s+NULL|p_CollegeId\s+IS\s+NULL)", RegexOptions.IgnoreCase);

                auditedSps.Add(new SpAudit
                {
                    Name = sp.RoutineName,
                    Type = sp.RoutineType,
                    HasFallback1 = hasFallback1,
                    HasCampusFallback = hasCampusFallback,
                    HasCollegeFallback = hasCollegeFallback,
                    HasCampusIsNull = hasCampusIsNull,
                    HasCollegeIsNull = hasCollegeIsNull,
                    DefinitionSnippet = definition.Length > 200 ? definition.Substring(0, 200) : definition
                });
            }

            // Save JSON files
            File.WriteAllText(Path.Combine(outputDir, "db_tables_audit.json"), JsonSerializer.Serialize(tablesDict.Values, new JsonSerializerOptions { WriteIndented = true }));
            File.WriteAllText(Path.Combine(outputDir, "db_sps_audit.json"), JsonSerializer.Serialize(auditedSps, new JsonSerializerOptions { WriteIndented = true }));

            Console.WriteLine($"Audit Dump completed. Tables: {tablesDict.Count}, SPs: {auditedSps.Count}");
        }

        public class ColumnInfo
        {
            public string TableName { get; set; } = "";
            public string ColumnName { get; set; } = "";
            public string DataType { get; set; } = "";
            public string IsNullable { get; set; } = "";
            public string ColumnKey { get; set; } = "";
            public string ColumnDefault { get; set; } = "";
            public string Extra { get; set; } = "";
        }

        public class IndexInfo
        {
            public string TableName { get; set; } = "";
            public string IndexName { get; set; } = "";
            public int NonUnique { get; set; }
            public string ColumnName { get; set; } = "";
            public int SeqInIndex { get; set; }
        }

        public class SpInfo
        {
            public string RoutineName { get; set; } = "";
            public string RoutineType { get; set; } = "";
            public string RoutineDefinition { get; set; } = "";
        }

        public class TableAudit
        {
            public string TableName { get; set; } = "";
            public bool HasCollegeId { get; set; }
            public bool HasCampusId { get; set; }
            public bool HasBoardId { get; set; }
            public bool HasAcademicYearId { get; set; }
            public List<ColumnInfo> Columns { get; set; } = new();
            public List<TableIndex> Indexes { get; set; } = new();
        }

        public class TableIndex
        {
            public string IndexName { get; set; } = "";
            public bool IsUnique { get; set; }
            public List<string> Columns { get; set; } = new();
        }

        public class SpAudit
        {
            public string Name { get; set; } = "";
            public string Type { get; set; } = "";
            public bool HasFallback1 { get; set; }
            public bool HasCampusFallback { get; set; }
            public bool HasCollegeFallback { get; set; }
            public bool HasCampusIsNull { get; set; }
            public bool HasCollegeIsNull { get; set; }
            public string DefinitionSnippet { get; set; } = "";
        }
    }
}
