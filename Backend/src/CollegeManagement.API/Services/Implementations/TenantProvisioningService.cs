using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Models.Tenancy;
using CollegeManagement.API.Services.Interfaces;
using Dapper;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using MySqlConnector;

namespace CollegeManagement.API.Services.Implementations
{
    public partial class TenantProvisioningService : ITenantProvisioningService
    {
        private readonly ITenantCatalogService _catalog;
        private readonly ILogger<TenantProvisioningService> _logger;
        private readonly IMemoryCache? _cache;

        [GeneratedRegex(@"DEFINER\s*=\s*[`""'][^`""']+[`""']@[`""'][^`""']+[`""']\s*", RegexOptions.IgnoreCase | RegexOptions.Compiled)]
        private static partial Regex DefinerRegex();

        [GeneratedRegex(@"\s+AUTO_INCREMENT=\d+", RegexOptions.IgnoreCase | RegexOptions.Compiled)]
        private static partial Regex AutoIncrementRegex();

        private sealed class SourceSchemaSnapshot
        {
            public List<(string Name, string Sql)> Tables { get; init; } = new();
            public List<(string Name, string Sql)> Views { get; init; } = new();
            public List<(string Name, string Kind, string Sql)> Routines { get; init; } = new();
        }

        public TenantProvisioningService(
            ITenantCatalogService catalog,
            ILogger<TenantProvisioningService> logger,
            IMemoryCache? cache = null)
        {
            _catalog = catalog;
            _logger = logger;
            _cache = cache;
        }

        private string GetServerConnectionString(string? database = null, int commandTimeout = 120)
        {
            var csb = new MySqlConnectionStringBuilder(_catalog.DefaultConnectionString)
            {
                Database = database ?? string.Empty,
                DefaultCommandTimeout = (uint)commandTimeout,
                AllowUserVariables = true,
                Pooling = false
            };
            return csb.ConnectionString;
        }

        private static string GetSourceDatabaseName(string connectionString)
        {
            var csb = new MySqlConnectionStringBuilder(connectionString);
            if (string.IsNullOrWhiteSpace(csb.Database))
                throw new InvalidOperationException("DefaultConnection must specify a source Database name.");
            return csb.Database;
        }

        private static void ValidateDbIdentifier(string identifier)
        {
            if (string.IsNullOrWhiteSpace(identifier) || !Regex.IsMatch(identifier, @"^[a-zA-Z0-9_]+$"))
                throw new ArgumentException($"Invalid database identifier '{identifier}'.");
        }

        public async Task<TenantRecord> ProvisionNewCollegeDatabaseAsync(
            int collegeId,
            string collegeCode,
            string collegeName,
            string officialEmail,
            string? contactPhone,
            string? address,
            string? logoUrl,
            string adminFullName,
            string adminEmail,
            string? adminPasswordHash,
            CancellationToken ct = default)
        {
            if (collegeId <= 0) throw new ArgumentOutOfRangeException(nameof(collegeId));

            await _catalog.EnsureMasterSchemaAsync(ct);

            var sourceDb = GetSourceDatabaseName(_catalog.DefaultConnectionString);
            var targetDb = _catalog.BuildTenantDatabaseName(collegeId);
            ValidateDbIdentifier(sourceDb);
            ValidateDbIdentifier(targetDb);

            _logger.LogInformation("Provisioning isolated database '{TargetDb}' for CollegeId {CollegeId} ({Code})...", targetDb, collegeId, collegeCode);

            // 1. Fast batched + parallel schema and routine cloning (without triggers yet)
            await CloneSchemaAndRoutinesAsync(sourceDb, targetDb, includeTriggers: false, ct);

            // 2. Seed global lookup tables & college-specific initial records safely (skipping GENERATED columns)
            var tenantConnStr = _catalog.BuildTenantConnectionString(targetDb);
            await SeedInitialTenantDataAsync(
                sourceDb,
                targetDb,
                collegeId,
                collegeCode,
                collegeName,
                officialEmail,
                contactPhone,
                address,
                logoUrl,
                adminFullName,
                adminEmail,
                adminPasswordHash,
                ct);

            // 3. Apply triggers now that seed rows are inserted
            await ApplyTriggersAsync(sourceDb, targetDb, ct);

            // 4. Register tenant in cms_master & sync initial admin directory entry
            var tenant = new TenantRecord
            {
                CollegeId = collegeId,
                CollegeCode = collegeCode.Trim().ToUpperInvariant(),
                CollegeName = collegeName.Trim(),
                DatabaseName = targetDb,
                ConnectionString = tenantConnStr,
                Status = "Active",
                IsActive = true
            };

            await _catalog.UpsertTenantAsync(tenant, ct);
            await _catalog.SyncCollegeDirectoryFromDatabaseAsync(collegeId, tenantConnStr, ct);
            await _catalog.RecordMigrationAsync(collegeId, "initial_provision_v1", true, $"Provisioned database {targetDb}", ct);

            _logger.LogInformation("Successfully provisioned database '{TargetDb}' for CollegeId {CollegeId}.", targetDb, collegeId);
            return tenant;
        }

        private async Task<SourceSchemaSnapshot> GetOrExtractSourceSnapshotAsync(string sourceDatabaseName, CancellationToken ct)
        {
            var cacheKey = $"tenancy:source_snapshot:{sourceDatabaseName}";
            if (_cache != null && _cache.TryGetValue(cacheKey, out SourceSchemaSnapshot? cached) && cached != null)
            {
                return cached;
            }

            await using var sourceConn = new MySqlConnection(GetServerConnectionString(sourceDatabaseName));
            await sourceConn.OpenAsync(ct);

            var tables = (await sourceConn.QueryAsync<string>(new CommandDefinition(
                "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = @Db AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME;",
                new { Db = sourceDatabaseName },
                cancellationToken: ct))).ToList();

            var tableBag = new ConcurrentBag<(string Name, string Sql)>();
            using (var tblGate = new SemaphoreSlim(3, 3))
            {
                var tblTasks = tables.Select(async table =>
                {
                    await tblGate.WaitAsync(ct);
                    try
                    {
                        await using var tConn = new MySqlConnection(GetServerConnectionString(sourceDatabaseName));
                        await tConn.OpenAsync(ct);
                        await using var cmd = new MySqlCommand($"SHOW CREATE TABLE `{sourceDatabaseName}`.`{table}`;", tConn);
                        await using var reader = await cmd.ExecuteReaderAsync(ct);
                        if (await reader.ReadAsync(ct))
                        {
                            var createSql = reader.GetString(1);
                            createSql = Regex.Replace(createSql, @"^\s*CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\b)", "CREATE TABLE IF NOT EXISTS ", RegexOptions.IgnoreCase);
                            createSql = AutoIncrementRegex().Replace(createSql, string.Empty);
                            tableBag.Add((table, createSql));
                        }
                    }
                    finally
                    {
                        tblGate.Release();
                    }
                });
                await Task.WhenAll(tblTasks);
            }

            var views = (await sourceConn.QueryAsync<string>(new CommandDefinition(
                "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = @Db AND TABLE_TYPE = 'VIEW' ORDER BY TABLE_NAME;",
                new { Db = sourceDatabaseName },
                cancellationToken: ct))).ToList();

            var viewList = new List<(string Name, string Sql)>(views.Count);
            foreach (var view in views)
            {
                await using var cmd = new MySqlCommand($"SHOW CREATE VIEW `{sourceDatabaseName}`.`{view}`;", sourceConn);
                await using var reader = await cmd.ExecuteReaderAsync(ct);
                if (await reader.ReadAsync(ct))
                {
                    var viewSql = SanitizeRoutineSql(reader.GetString(1), sourceDatabaseName, null);
                    viewSql = Regex.Replace(viewSql, @"SQL SECURITY DEFINER", "SQL SECURITY INVOKER", RegexOptions.IgnoreCase);
                    viewList.Add((view, viewSql));
                }
            }

            var routines = (await sourceConn.QueryAsync<(string Name, string Type)>(new CommandDefinition(
                @"SELECT ROUTINE_NAME, ROUTINE_TYPE
                  FROM information_schema.ROUTINES
                  WHERE ROUTINE_SCHEMA = @Db
                  ORDER BY FIELD(ROUTINE_TYPE, 'FUNCTION', 'PROCEDURE'), ROUTINE_NAME;",
                new { Db = sourceDatabaseName },
                cancellationToken: ct))).ToList();

            var routineBag = new ConcurrentBag<(string Name, string Kind, string Sql)>();
            using (var rGate = new SemaphoreSlim(3, 3))
            {
                var rTasks = routines.Select(async r =>
                {
                    await rGate.WaitAsync(ct);
                    try
                    {
                        var showKeyword = string.Equals(r.Type, "FUNCTION", StringComparison.OrdinalIgnoreCase) ? "FUNCTION" : "PROCEDURE";
                        await using var rConn = new MySqlConnection(GetServerConnectionString(sourceDatabaseName));
                        await rConn.OpenAsync(ct);
                        await using var cmd = new MySqlCommand($"SHOW CREATE {showKeyword} `{sourceDatabaseName}`.`{r.Name}`;", rConn);
                        await using var reader = await cmd.ExecuteReaderAsync(ct);
                        if (await reader.ReadAsync(ct) && !reader.IsDBNull(2))
                        {
                            var routineSql = SanitizeRoutineSql(reader.GetString(2), sourceDatabaseName, null);
                            routineBag.Add((r.Name, showKeyword, routineSql));
                        }
                    }
                    finally
                    {
                        rGate.Release();
                    }
                });
                await Task.WhenAll(rTasks);
            }

            var snapshot = new SourceSchemaSnapshot
            {
                Tables = tableBag.OrderBy(t => t.Name, StringComparer.OrdinalIgnoreCase).ToList(),
                Views = viewList,
                Routines = routineBag.OrderBy(r => r.Name, StringComparer.OrdinalIgnoreCase).ToList()
            };

            _cache?.Set(cacheKey, snapshot, TimeSpan.FromMinutes(5));
            return snapshot;
        }

        public async Task CloneSchemaAndRoutinesAsync(
            string sourceDatabaseName,
            string targetDatabaseName,
            bool includeTriggers,
            CancellationToken ct = default)
        {
            ValidateDbIdentifier(sourceDatabaseName);
            ValidateDbIdentifier(targetDatabaseName);

            // 1. Resolve source DB charset/collation and match target DB to it
            string srcCharset = "utf8mb4";
            string srcCollation = "utf8mb4_0900_ai_ci";
            await using (var rootConn = new MySqlConnection(GetServerConnectionString()))
            {
                await rootConn.OpenAsync(ct);
                var srcSchema = await rootConn.QueryFirstOrDefaultAsync<(string Charset, string Collation)>(new CommandDefinition(
                    "SELECT DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = @Db LIMIT 1;",
                    new { Db = sourceDatabaseName },
                    cancellationToken: ct));

                if (!string.IsNullOrWhiteSpace(srcSchema.Charset)) srcCharset = srcSchema.Charset;
                if (!string.IsNullOrWhiteSpace(srcSchema.Collation)) srcCollation = srcSchema.Collation;

                await rootConn.ExecuteAsync(new CommandDefinition(
                    $"CREATE DATABASE IF NOT EXISTS `{targetDatabaseName}` CHARACTER SET {srcCharset} COLLATE {srcCollation};",
                    cancellationToken: ct));
                await rootConn.ExecuteAsync(new CommandDefinition(
                    $"ALTER DATABASE `{targetDatabaseName}` CHARACTER SET {srcCharset} COLLATE {srcCollation};",
                    cancellationToken: ct));
            }

            var snapshot = await GetOrExtractSourceSnapshotAsync(sourceDatabaseName, ct);

            // 2. Apply missing tables in batches of 25 statements + Views (2-pass)
            await using (var targetConn = new MySqlConnection(GetServerConnectionString(targetDatabaseName)))
            {
                await targetConn.OpenAsync(ct);
                var src = GetServerConnectionString(targetDatabaseName);
                await targetConn.ExecuteAsync(new CommandDefinition($"SET NAMES {srcCharset} COLLATE {srcCollation};", cancellationToken: ct));
                _ = src;
                var existingTargetTables = (await targetConn.QueryAsync<string>(new CommandDefinition(
                    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = @Db AND TABLE_TYPE = 'BASE TABLE';",
                    new { Db = targetDatabaseName },
                    cancellationToken: ct))).ToHashSet(StringComparer.OrdinalIgnoreCase);

                var pendingTables = snapshot.Tables
                    .Where(t => !existingTargetTables.Contains(t.Name))
                    .ToList();

                await targetConn.ExecuteAsync(new CommandDefinition("SET FOREIGN_KEY_CHECKS = 0;", cancellationToken: ct));
                try
                {
                    const int batchSize = 25;
                    for (int i = 0; i < pendingTables.Count; i += batchSize)
                    {
                        var batch = pendingTables.Skip(i).Take(batchSize).ToList();
                        var batchSql = string.Join(";\n", batch.Select(t => t.Sql.TrimEnd().TrimEnd(';'))) + ";";
                        try
                        {
                            await targetConn.ExecuteAsync(new CommandDefinition(batchSql, commandTimeout: 120, cancellationToken: ct));
                        }
                        catch
                        {
                            // Fallback per table if any batch fails
                            foreach (var tbl in batch)
                            {
                                await targetConn.ExecuteAsync(new CommandDefinition(tbl.Sql, cancellationToken: ct));
                            }
                        }
                    }

                    // Two-pass view creation in case of view-on-view dependencies
                    var pendingViews = snapshot.Views
                        .Select(v => (v.Name, Sql: RetargetSql(v.Sql, sourceDatabaseName, targetDatabaseName)))
                        .ToList();

                    for (int pass = 0; pass < 2 && pendingViews.Count > 0; pass++)
                    {
                        var failedViews = new List<(string Name, string Sql)>();
                        foreach (var (vName, vSql) in pendingViews)
                        {
                            try
                            {
                                await targetConn.ExecuteAsync(new CommandDefinition($"DROP VIEW IF EXISTS `{vName}`;", cancellationToken: ct));
                                await targetConn.ExecuteAsync(new CommandDefinition(vSql, cancellationToken: ct));
                            }
                            catch (Exception ex)
                            {
                                if (pass == 1)
                                    _logger.LogWarning(ex, "Non-fatal error cloning view {View} to {TargetDb}", vName, targetDatabaseName);
                                failedViews.Add((vName, vSql));
                            }
                        }
                        pendingViews = failedViews;
                    }
                }
                finally
                {
                    await targetConn.ExecuteAsync(new CommandDefinition("SET FOREIGN_KEY_CHECKS = 1;", cancellationToken: ct));
                }
            }

            // 3. Apply Stored Functions & Procedures (recreate missing or mismatched DB/Connection/Parameter collation)
            await using var checkConn = new MySqlConnection(GetServerConnectionString(targetDatabaseName));
            await checkConn.OpenAsync(ct);
            await checkConn.ExecuteAsync(new CommandDefinition($"SET NAMES {srcCharset} COLLATE {srcCollation};", cancellationToken: ct));

            var routinesWithBadParams = (await checkConn.QueryAsync<string>(new CommandDefinition(@"
                SELECT DISTINCT SPECIFIC_NAME
                FROM information_schema.PARAMETERS
                WHERE SPECIFIC_SCHEMA = @Db
                  AND DATA_TYPE IN ('varchar', 'char', 'text', 'tinytext', 'mediumtext', 'longtext', 'enum', 'set')
                  AND COALESCE(COLLATION_NAME, '') <> @Collation;",
                new { Db = targetDatabaseName, Collation = srcCollation },
                cancellationToken: ct))).ToHashSet(StringComparer.OrdinalIgnoreCase);

            var existingTargetRoutines = (await checkConn.QueryAsync<(string Name, string Type, string DbCollation, string ConnCollation)>(new CommandDefinition(
                "SELECT ROUTINE_NAME, ROUTINE_TYPE, COALESCE(DATABASE_COLLATION, ''), COALESCE(COLLATION_CONNECTION, '') FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = @Db;",
                new { Db = targetDatabaseName },
                cancellationToken: ct)))
                .Where(x => string.Equals(x.DbCollation, srcCollation, StringComparison.OrdinalIgnoreCase)
                         && string.Equals(x.ConnCollation, srcCollation, StringComparison.OrdinalIgnoreCase)
                         && !routinesWithBadParams.Contains(x.Name))
                .Select(x => $"{x.Type}:{x.Name}")
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            var pendingRoutines = snapshot.Routines
                .Where(r => !existingTargetRoutines.Contains($"{r.Kind}:{r.Name}"))
                .Select(r => (r.Name, r.Kind, Sql: InjectRoutineParameterCollation(RetargetSql(r.Sql, sourceDatabaseName, targetDatabaseName), srcCharset, srcCollation)))
                .ToList();

            var functions = pendingRoutines.Where(r => r.Kind == "FUNCTION").ToList();
            var procedures = pendingRoutines.Where(r => r.Kind == "PROCEDURE").ToList();

            foreach (var (name, kind, sql) in functions)
            {
                try
                {
                    await checkConn.ExecuteAsync(new CommandDefinition($"DROP {kind} IF EXISTS `{name}`;", cancellationToken: ct));
                    await checkConn.ExecuteAsync(new CommandDefinition(sql, cancellationToken: ct));
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Non-fatal error cloning function {Name} to {TargetDb}", name, targetDatabaseName);
                }
            }

            int failedProcs = 0;
            if (procedures.Count > 0)
            {
                var queue = new ConcurrentQueue<(string Name, string Kind, string Sql)>(procedures);
                int workerCount = Math.Min(3, procedures.Count);
                var workers = Enumerable.Range(0, workerCount).Select(async _ =>
                {
                    await using var pConn = new MySqlConnection(GetServerConnectionString(targetDatabaseName));
                    await pConn.OpenAsync(ct);
                    await pConn.ExecuteAsync(new CommandDefinition($"SET NAMES {srcCharset} COLLATE {srcCollation};", cancellationToken: ct));

                    while (queue.TryDequeue(out var proc))
                    {
                        if (ct.IsCancellationRequested) break;
                        try
                        {
                            await pConn.ExecuteAsync(new CommandDefinition($"DROP PROCEDURE IF EXISTS `{proc.Name}`;", cancellationToken: ct));
                            await pConn.ExecuteAsync(new CommandDefinition(proc.Sql, cancellationToken: ct));
                        }
                        catch (Exception ex)
                        {
                            Interlocked.Increment(ref failedProcs);
                            _logger.LogWarning(ex, "Non-fatal error cloning procedure {Name} to {TargetDb}", proc.Name, targetDatabaseName);
                        }
                    }
                });
                await Task.WhenAll(workers);
            }

            if (failedProcs > 0)
            {
                _logger.LogWarning("Cloned {Total} procedures to {TargetDb} with {Failed} non-fatal warnings.", procedures.Count, targetDatabaseName, failedProcs);
            }

            if (includeTriggers)
            {
                await ApplyTriggersAsync(sourceDatabaseName, targetDatabaseName, ct);
            }
        }

        public async Task<IReadOnlyList<string>> ApplyTriggersAsync(
            string sourceDatabaseName,
            string targetDatabaseName,
            CancellationToken ct = default)
        {
            ValidateDbIdentifier(sourceDatabaseName);
            ValidateDbIdentifier(targetDatabaseName);

            var warnings = new List<string>();
            await using var sourceConn = new MySqlConnection(GetServerConnectionString(sourceDatabaseName));
            await using var targetConn = new MySqlConnection(GetServerConnectionString(targetDatabaseName));
            await sourceConn.OpenAsync(ct);
            await targetConn.OpenAsync(ct);

            var triggers = (await sourceConn.QueryAsync<string>(new CommandDefinition(
                "SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = @Db ORDER BY TRIGGER_NAME;",
                new { Db = sourceDatabaseName },
                cancellationToken: ct))).ToList();

            foreach (var trigger in triggers)
            {
                try
                {
                    await using var cmd = new MySqlCommand($"SHOW CREATE TRIGGER `{sourceDatabaseName}`.`{trigger}`;", sourceConn);
                    await using var reader = await cmd.ExecuteReaderAsync(ct);
                    if (await reader.ReadAsync(ct) && !reader.IsDBNull(2))
                    {
                        var triggerSql = SanitizeRoutineSql(reader.GetString(2), sourceDatabaseName, targetDatabaseName);
                        await targetConn.ExecuteAsync(new CommandDefinition($"DROP TRIGGER IF EXISTS `{trigger}`;", cancellationToken: ct));
                        await targetConn.ExecuteAsync(new CommandDefinition(triggerSql, cancellationToken: ct));
                    }
                }
                catch (Exception ex)
                {
                    warnings.Add($"Trigger {trigger}: {ex.Message}");
                    _logger.LogWarning(ex, "Non-fatal warning cloning trigger {Trigger} to {TargetDb}", trigger, targetDatabaseName);
                }
            }

            return warnings;
        }

        private async Task SeedInitialTenantDataAsync(
            string sourceDb,
            string targetDb,
            int collegeId,
            string collegeCode,
            string collegeName,
            string officialEmail,
            string? contactPhone,
            string? address,
            string? logoUrl,
            string adminFullName,
            string adminEmail,
            string? adminPasswordHash,
            CancellationToken ct)
        {
            await using var conn = new MySqlConnection(GetServerConnectionString(targetDb));
            await conn.OpenAsync(ct);
            await conn.ExecuteAsync(new CommandDefinition("SET FOREIGN_KEY_CHECKS = 0;", cancellationToken: ct));

            try
            {
                // Copy core lookup & default reference tables safely without GENERATED columns
                var seedTables = new[]
                {
                    "Roles",
                    "Permissions",
                    "RoleModules",
                    "RolePermissions",
                    "ModuleKeyAliases",
                    "PlanModules",
                    "Departments",
                    "Designations",
                    "Boards",
                    "AcademicLevels",
                    "AcademicPatterns",
                    "AssessmentTypes",
                    "BoardAcademicLevels",
                    "BreakTypes",
                    "Countries",
                    "States",
                    "FeeComponents",
                    "FeeTypes",
                    "GradingSystems",
                    "HolidayTypes",
                    "LeaveCategories",
                    "MasterGroups",
                    "MasterGroupPrograms",
                    "Programs",
                    "TemplateTypes",
                    "Templates",
                    "DocumentTemplates",
                    "SubscriptionPlans",
                    "__EFMigrationsHistory"
                };

                foreach (var tbl in seedTables)
                {
                    var hasCollegeCol = await conn.ExecuteScalarAsync<int>(new CommandDefinition(
                        "SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @Db AND TABLE_NAME = @Tbl AND COLUMN_NAME = 'CollegeId';",
                        new { Db = sourceDb, Tbl = tbl },
                        cancellationToken: ct));

                    var whereClause = hasCollegeCol > 0 ? "WHERE (`CollegeId` IS NULL OR `CollegeId` = 0)" : string.Empty;
                    await CopyFilteredRowsWithoutGeneratedAsync(conn, sourceDb, targetDb, tbl, whereClause, null, ct);
                }

                // Copy college-owned records created in sourceDb (e.g., via sp_SuperAdmin_CreateCollegeWithAdmin) OR seed directly
                var collegeExistsInTarget = await conn.ExecuteScalarAsync<int>(new CommandDefinition(
                    $"SELECT COUNT(*) FROM `{targetDb}`.`Colleges` WHERE `CollegeId` = @CollegeId;",
                    new { CollegeId = collegeId },
                    cancellationToken: ct));

                if (collegeExistsInTarget == 0)
                {
                    var sourceHasCollege = await conn.ExecuteScalarAsync<int>(new CommandDefinition(
                        $"SELECT COUNT(*) FROM `{sourceDb}`.`Colleges` WHERE `CollegeId` = @CollegeId;",
                        new { CollegeId = collegeId },
                        cancellationToken: ct));

                    if (sourceHasCollege > 0)
                    {
                        var colParam = new { CollegeId = collegeId };
                        await CopyFilteredRowsWithoutGeneratedAsync(conn, sourceDb, targetDb, "Colleges", "WHERE `CollegeId` = @CollegeId", colParam, ct);
                        await CopyFilteredRowsWithoutGeneratedAsync(conn, sourceDb, targetDb, "Campuses", "WHERE `CollegeId` = @CollegeId", colParam, ct);
                        await CopyFilteredRowsWithoutGeneratedAsync(conn, sourceDb, targetDb, "NumberSeriesConfigurations", "WHERE `CollegeId` = @CollegeId", colParam, ct);
                        await CopyFilteredRowsWithoutGeneratedAsync(conn, sourceDb, targetDb, "Users", "WHERE `CollegeId` = @CollegeId", colParam, ct);
                        await CopyFilteredRowsWithoutGeneratedAsync(
                            conn,
                            sourceDb,
                            targetDb,
                            "admins",
                            $"WHERE `id` IN (SELECT `AdminId` FROM `{sourceDb}`.`Users` WHERE `CollegeId` = @CollegeId AND `AdminId` IS NOT NULL)",
                            colParam,
                            ct);
                    }
                    else
                    {
                        await conn.ExecuteAsync(new CommandDefinition(@"
                            INSERT INTO `Colleges` (`CollegeId`, `CollegeCode`, `CollegeName`, `OfficialEmail`, `ContactPhone`, `Address`, `LogoUrl`, `Status`, `IsDeleted`, `CreatedAt`)
                            VALUES (@CollegeId, @Code, @Name, @Email, @Phone, @Address, @LogoUrl, 'Active', 0, UTC_TIMESTAMP());",
                            new
                            {
                                CollegeId = collegeId,
                                Code = collegeCode.Trim().ToUpperInvariant(),
                                Name = collegeName.Trim(),
                                Email = officialEmail.Trim().ToLowerInvariant(),
                                Phone = contactPhone,
                                Address = address,
                                LogoUrl = logoUrl
                            },
                            cancellationToken: ct));

                        await conn.ExecuteAsync(new CommandDefinition(@"
                            INSERT INTO `Campuses` (`CampusName`, `CampusCode`, `CollegeId`, `Address`, `IsActive`, `IsHQ`, `CreatedAt`)
                            VALUES ('Main Campus', @CampusCode, @CollegeId, @Address, 1, 1, UTC_TIMESTAMP());",
                            new
                            {
                                CampusCode = $"{collegeCode.Trim().ToUpperInvariant()}-MAIN",
                                CollegeId = collegeId,
                                Address = !string.IsNullOrWhiteSpace(address) ? address : $"{collegeName.Trim()} Main Campus"
                            },
                            cancellationToken: ct));

                        if (!string.IsNullOrWhiteSpace(adminEmail) && !string.IsNullOrWhiteSpace(adminPasswordHash))
                        {
                            var normalizedAdminEmail = adminEmail.Trim().ToLowerInvariant();
                            await conn.ExecuteAsync(new CommandDefinition(@"
                                INSERT INTO `admins` (`Email`, `Password`, `IsActive`, `CreatedAt`)
                                VALUES (@Email, @PasswordHash, 1, UTC_TIMESTAMP());",
                                new { Email = normalizedAdminEmail, PasswordHash = adminPasswordHash },
                                cancellationToken: ct));

                            var adminId = await conn.ExecuteScalarAsync<int>(new CommandDefinition("SELECT LAST_INSERT_ID();", cancellationToken: ct));
                            var adminRoleId = await conn.ExecuteScalarAsync<int?>(new CommandDefinition(
                                "SELECT `RoleId` FROM `Roles` WHERE `RoleCode` = 'COLLEGE_ADMIN' OR `RoleName` = 'Admin' ORDER BY `RoleId` ASC LIMIT 1;",
                                cancellationToken: ct)) ?? 2;

                            await conn.ExecuteAsync(new CommandDefinition(@"
                                INSERT INTO `Users` (`FullName`, `Email`, `PasswordHash`, `PhoneNumber`, `RoleId`, `AdminId`, `CollegeId`, `IsFirstLogin`, `IsActive`, `CreatedAt`, `UpdatedAt`)
                                VALUES (@FullName, @Email, @PasswordHash, @Phone, @RoleId, @AdminId, @CollegeId, 1, 1, UTC_TIMESTAMP(), UTC_TIMESTAMP());",
                                new
                                {
                                    FullName = string.IsNullOrWhiteSpace(adminFullName) ? "College Admin" : adminFullName.Trim(),
                                    Email = normalizedAdminEmail,
                                    PasswordHash = adminPasswordHash,
                                    Phone = contactPhone ?? string.Empty,
                                    RoleId = adminRoleId,
                                    AdminId = adminId,
                                    CollegeId = collegeId
                                },
                                cancellationToken: ct));
                        }
                    }
                }
            }
            finally
            {
                await conn.ExecuteAsync(new CommandDefinition("SET FOREIGN_KEY_CHECKS = 1;", cancellationToken: ct));
            }
        }

        private static async Task CopyFilteredRowsWithoutGeneratedAsync(
            MySqlConnection conn,
            string sourceDb,
            string targetDb,
            string tableName,
            string whereClause,
            object? param,
            CancellationToken ct)
        {
            var cols = (await conn.QueryAsync<string>(new CommandDefinition(@"
                SELECT COLUMN_NAME
                FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = @Db
                  AND TABLE_NAME = @Tbl
                  AND COALESCE(EXTRA, '') NOT LIKE '%GENERATED%'
                ORDER BY ORDINAL_POSITION;",
                new { Db = sourceDb, Tbl = tableName },
                cancellationToken: ct))).ToList();

            if (cols.Count == 0) return;

            var colList = string.Join(", ", cols.Select(c => $"`{c}`"));
            var sql = $"INSERT IGNORE INTO `{targetDb}`.`{tableName}` ({colList}) SELECT {colList} FROM `{sourceDb}`.`{tableName}` {whereClause};";
            await conn.ExecuteAsync(new CommandDefinition(sql, param, cancellationToken: ct));
        }

        public async Task SyncCollegeMetadataToTenantAsync(
            int collegeId,
            string? collegeName = null,
            string? contactPhone = null,
            string? address = null,
            string? logoUrl = null,
            string? status = null,
            CancellationToken ct = default)
        {
            if (collegeId <= 0 || !_catalog.IsMultiTenancyEnabled) return;

            var tenant = await _catalog.GetTenantByCollegeIdAsync(collegeId, ct);
            if (tenant == null) return;

            try
            {
                await using var conn = new MySqlConnection(tenant.ConnectionString);
                await conn.OpenAsync(ct);

                await conn.ExecuteAsync(new CommandDefinition(@"
                    UPDATE `Colleges`
                    SET `CollegeName` = COALESCE(@CollegeName, `CollegeName`),
                        `ContactPhone` = COALESCE(@ContactPhone, `ContactPhone`),
                        `Address` = COALESCE(@Address, `Address`),
                        `LogoUrl` = COALESCE(@LogoUrl, `LogoUrl`),
                        `Status` = COALESCE(@Status, `Status`)
                    WHERE `CollegeId` = @CollegeId;",
                    new
                    {
                        CollegeId = collegeId,
                        CollegeName = string.IsNullOrWhiteSpace(collegeName) ? null : collegeName.Trim(),
                        ContactPhone = contactPhone,
                        Address = address,
                        LogoUrl = logoUrl,
                        Status = string.IsNullOrWhiteSpace(status) ? null : status.Trim()
                    },
                    cancellationToken: ct));

                if (!string.IsNullOrWhiteSpace(collegeName) || !string.IsNullOrWhiteSpace(status))
                {
                    var effectiveStatus = !string.IsNullOrWhiteSpace(status) ? status.Trim() : tenant.Status;
                    bool effectiveActive = string.Equals(effectiveStatus, "Active", StringComparison.OrdinalIgnoreCase);

                    await _catalog.UpsertTenantAsync(new TenantRecord
                    {
                        CollegeId = tenant.CollegeId,
                        CollegeCode = tenant.CollegeCode,
                        CollegeName = !string.IsNullOrWhiteSpace(collegeName) ? collegeName.Trim() : tenant.CollegeName,
                        DatabaseName = tenant.DatabaseName,
                        ConnectionString = tenant.ConnectionString,
                        Status = effectiveStatus,
                        IsActive = effectiveActive
                    }, ct);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed syncing college metadata to tenant DB for CollegeId {CollegeId}", collegeId);
            }
        }

        public async Task SyncAdminUserToTenantAsync(
            int collegeId,
            string fullName,
            string email,
            string phone,
            string passwordHash,
            bool isActive,
            CancellationToken ct = default)
        {
            if (collegeId <= 0 || string.IsNullOrWhiteSpace(email) || !_catalog.IsMultiTenancyEnabled) return;

            var tenant = await _catalog.GetTenantByCollegeIdAsync(collegeId, ct);
            if (tenant == null) return;

            var normEmail = email.Trim().ToLowerInvariant();
            try
            {
                await using var conn = new MySqlConnection(tenant.ConnectionString);
                await conn.OpenAsync(ct);

                var existingUserId = await conn.QueryFirstOrDefaultAsync<int?>(new CommandDefinition(
                    "SELECT `UserId` FROM `Users` WHERE LOWER(`Email`) = @Email LIMIT 1;",
                    new { Email = normEmail },
                    cancellationToken: ct));

                int tenantUserId;
                if (existingUserId.HasValue && existingUserId.Value > 0)
                {
                    tenantUserId = existingUserId.Value;
                    await conn.ExecuteAsync(new CommandDefinition(@"
                        UPDATE `Users`
                        SET `FullName` = @FullName,
                            `PhoneNumber` = @Phone,
                            `PasswordHash` = @PasswordHash,
                            `IsActive` = @IsActive,
                            `UpdatedAt` = CURRENT_TIMESTAMP(6)
                        WHERE `UserId` = @UserId;",
                        new
                        {
                            UserId = tenantUserId,
                            FullName = fullName.Trim(),
                            Phone = phone,
                            PasswordHash = passwordHash,
                            IsActive = isActive ? 1 : 0
                        },
                        cancellationToken: ct));
                }
                else
                {
                    var adminRoleId = await conn.QueryFirstOrDefaultAsync<int?>(new CommandDefinition(
                        "SELECT `RoleId` FROM `Roles` WHERE `RoleCode` = 'COLLEGE_ADMIN' OR `RoleName` = 'Admin' ORDER BY `RoleId` ASC LIMIT 1;",
                        cancellationToken: ct)) ?? 2;

                    tenantUserId = await conn.ExecuteScalarAsync<int>(new CommandDefinition(@"
                        INSERT INTO `Users` (`CollegeId`, `RoleId`, `Email`, `PhoneNumber`, `PasswordHash`, `FullName`, `IsActive`, `IsFirstLogin`, `CreatedAt`, `UpdatedAt`)
                        VALUES (@CollegeId, @RoleId, @Email, @Phone, @PasswordHash, @FullName, @IsActive, 1, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6));
                        SELECT LAST_INSERT_ID();",
                        new
                        {
                            CollegeId = collegeId,
                            RoleId = adminRoleId,
                            Email = normEmail,
                            Phone = phone,
                            PasswordHash = passwordHash,
                            FullName = fullName.Trim(),
                            IsActive = isActive ? 1 : 0
                        },
                        cancellationToken: ct));
                }

                await _catalog.UpsertUserDirectoryEntriesAsync(
                    collegeId,
                    tenantUserId,
                    normEmail,
                    "Admin",
                    false,
                    isActive,
                    string.IsNullOrWhiteSpace(phone) ? null : new[] { (phone.Trim(), "Phone") },
                    ct);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed syncing new College Admin '{Email}' into tenant DB for CollegeId {CollegeId}", normEmail, collegeId);
            }
        }

        public async Task SyncUserMutationToTenantAsync(
            int collegeId,
            string lookupEmail,
            string? newFullName = null,
            string? newEmail = null,
            string? newPhone = null,
            bool? newIsActive = null,
            string? newPasswordHash = null,
            CancellationToken ct = default)
        {
            if (collegeId <= 0 || string.IsNullOrWhiteSpace(lookupEmail) || !_catalog.IsMultiTenancyEnabled) return;

            var tenant = await _catalog.GetTenantByCollegeIdAsync(collegeId, ct);
            if (tenant == null) return;

            var normLookupEmail = lookupEmail.Trim().ToLowerInvariant();
            var normNewEmail = string.IsNullOrWhiteSpace(newEmail) ? normLookupEmail : newEmail.Trim().ToLowerInvariant();

            try
            {
                await using var conn = new MySqlConnection(tenant.ConnectionString);
                await conn.OpenAsync(ct);

                var tenantUser = await conn.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(@"
                    SELECT u.`UserId`, u.`AdminId`, u.`IsActive`, u.`PhoneNumber`, r.`RoleName`
                    FROM `Users` u
                    LEFT JOIN `Roles` r ON u.`RoleId` = r.`RoleId`
                    WHERE LOWER(u.`Email`) = @Email
                    LIMIT 1;",
                    new { Email = normLookupEmail },
                    cancellationToken: ct));

                if (tenantUser == null) return;

                int tenantUserId = Convert.ToInt32(tenantUser.UserId);
                int? adminId = tenantUser.AdminId != null ? Convert.ToInt32(tenantUser.AdminId) : null;
                bool effectiveActive = newIsActive ?? Convert.ToBoolean(tenantUser.IsActive);
                string? roleName = tenantUser.RoleName as string;
                string? effectivePhone = !string.IsNullOrWhiteSpace(newPhone) ? newPhone.Trim() : (tenantUser.PhoneNumber as string);

                await conn.ExecuteAsync(new CommandDefinition(@"
                    UPDATE `Users`
                    SET `FullName` = COALESCE(@FullName, `FullName`),
                        `Email` = COALESCE(@NewEmail, `Email`),
                        `PhoneNumber` = COALESCE(@Phone, `PhoneNumber`),
                        `IsActive` = COALESCE(@IsActive, `IsActive`),
                        `PasswordHash` = COALESCE(@PasswordHash, `PasswordHash`),
                        `UpdatedAt` = CURRENT_TIMESTAMP(6)
                    WHERE `UserId` = @UserId;",
                    new
                    {
                        UserId = tenantUserId,
                        FullName = string.IsNullOrWhiteSpace(newFullName) ? null : newFullName.Trim(),
                        NewEmail = string.IsNullOrWhiteSpace(newEmail) ? null : normNewEmail,
                        Phone = string.IsNullOrWhiteSpace(newPhone) ? null : newPhone.Trim(),
                        IsActive = newIsActive.HasValue ? (newIsActive.Value ? 1 : 0) : (int?)null,
                        PasswordHash = newPasswordHash
                    },
                    cancellationToken: ct));

                if (adminId.HasValue && adminId.Value > 0 &&
                    (newIsActive.HasValue || !string.IsNullOrWhiteSpace(newPasswordHash) || !string.IsNullOrWhiteSpace(newEmail)))
                {
                    await conn.ExecuteAsync(new CommandDefinition(@"
                        UPDATE `admins`
                        SET `Email` = COALESCE(@NewEmail, `Email`),
                            `IsActive` = COALESCE(@IsActive, `IsActive`),
                            `Password` = COALESCE(@PasswordHash, `Password`)
                        WHERE `id` = @AdminId;",
                        new
                        {
                            AdminId = adminId.Value,
                            NewEmail = string.IsNullOrWhiteSpace(newEmail) ? null : normNewEmail,
                            IsActive = newIsActive.HasValue ? (newIsActive.Value ? 1 : 0) : (int?)null,
                            PasswordHash = newPasswordHash
                        },
                        cancellationToken: ct));
                }

                // Evict active status cache immediately so user deactivation/reactivation takes effect immediately
                _cache?.Remove($"user_active_status:{collegeId}:{tenantUserId}");

                if (!string.Equals(normLookupEmail, normNewEmail, StringComparison.OrdinalIgnoreCase))
                {
                    await _catalog.RemoveUserDirectoryEntriesAsync(collegeId, tenantUserId, ct);
                }

                await _catalog.UpsertUserDirectoryEntriesAsync(
                    collegeId,
                    tenantUserId,
                    normNewEmail,
                    roleName,
                    false,
                    effectiveActive,
                    string.IsNullOrWhiteSpace(effectivePhone) ? null : new[] { (effectivePhone, "Phone") },
                    ct);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed syncing user mutation for '{Email}' in CollegeId {CollegeId}", normLookupEmail, collegeId);
            }
        }

        private static string SanitizeRoutineSql(string sql, string sourceDb, string? targetDb)
        {
            var sanitized = DefinerRegex().Replace(sql, string.Empty);
            if (!string.IsNullOrWhiteSpace(targetDb))
            {
                sanitized = RetargetSql(sanitized, sourceDb, targetDb);
            }
            return sanitized;
        }

        private static string RetargetSql(string sql, string sourceDb, string targetDb)
        {
            return Regex.Replace(
                sql,
                $@"[`""]{Regex.Escape(sourceDb)}[`""]\s*\.",
                $"`{targetDb}`.",
                RegexOptions.IgnoreCase);
        }

        /// <summary>
        /// Ensures string routine parameters (e.g. VARCHAR, CHAR, TEXT) explicitly declare the target
        /// CHARACTER SET and COLLATE when omitted, preventing MySQL 8 server-default utf8mb4_0900_ai_ci
        /// parameter collations from colliding with utf8mb4_unicode_ci table columns.
        /// </summary>
        private static string InjectRoutineParameterCollation(string sql, string charset, string collation)
        {
            if (string.IsNullOrWhiteSpace(sql)) return sql;

            // Find the opening '(' of the PROCEDURE/FUNCTION signature
            var headerMatch = Regex.Match(sql, @"\b(?:PROCEDURE|FUNCTION)\s+(?:`[^`]+`|""[^""]+""|[a-zA-Z0-9_]+)\s*\(", RegexOptions.IgnoreCase);
            if (!headerMatch.Success) return sql;

            int openIdx = headerMatch.Index + headerMatch.Length - 1;
            int closeIdx = FindMatchingCloseParen(sql, openIdx);
            if (closeIdx < 0) return sql;

            var paramBlock = sql.Substring(openIdx + 1, closeIdx - openIdx - 1);
            var updatedParams = Regex.Replace(
                paramBlock,
                @"\b(VARCHAR\s*\(\s*\d+\s*\)|CHAR\s*\(\s*\d+\s*\)|TINYTEXT|MEDIUMTEXT|LONGTEXT|TEXT|ENUM\s*\([^)]+\)|SET\s*\([^)]+\))(?!\s*(?:CHARACTER\s+SET|CHARSET|COLLATE|BINARY)\b)",
                $"$1 CHARACTER SET {charset} COLLATE {collation}",
                RegexOptions.IgnoreCase);

            // Also handle FUNCTION RETURNS <string-type> right after ')' before characteristic/BEGIN
            var tail = sql.Substring(closeIdx);
            var returnsMatch = Regex.Match(
                tail,
                @"^(\)\s*RETURNS\s+)(VARCHAR\s*\(\s*\d+\s*\)|CHAR\s*\(\s*\d+\s*\)|TINYTEXT|MEDIUMTEXT|LONGTEXT|TEXT)(?!\s*(?:CHARACTER\s+SET|CHARSET|COLLATE|BINARY)\b)",
                RegexOptions.IgnoreCase);

            if (returnsMatch.Success)
            {
                tail = string.Concat(
                    returnsMatch.Groups[1].Value,
                    returnsMatch.Groups[2].Value,
                    $" CHARACTER SET {charset} COLLATE {collation}",
                    tail.AsSpan(returnsMatch.Length));
            }

            return string.Concat(sql.AsSpan(0, openIdx + 1), updatedParams, tail);
        }

        private static int FindMatchingCloseParen(string sql, int openIdx)
        {
            int depth = 0;
            bool inSingle = false;
            bool inDouble = false;
            bool inBacktick = false;

            for (int i = openIdx; i < sql.Length; i++)
            {
                char c = sql[i];
                if (inSingle)
                {
                    if (c == '\\') { i++; continue; }
                    if (c == '\'') inSingle = false;
                    continue;
                }
                if (inDouble)
                {
                    if (c == '"' && (i + 1 >= sql.Length || sql[i + 1] != '"')) inDouble = false;
                    continue;
                }
                if (inBacktick)
                {
                    if (c == '`') inBacktick = false;
                    continue;
                }

                if (c == '\'') { inSingle = true; continue; }
                if (c == '"') { inDouble = true; continue; }
                if (c == '`') { inBacktick = true; continue; }
                if (c == '(') depth++;
                else if (c == ')')
                {
                    depth--;
                    if (depth == 0) return i;
                }
            }
            return -1;
        }
    }
}
