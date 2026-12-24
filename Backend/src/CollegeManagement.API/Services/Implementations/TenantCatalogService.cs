using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Models.Tenancy;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Settings;
using Dapper;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MySqlConnector;

namespace CollegeManagement.API.Services.Implementations
{
    public class TenantCatalogService : ITenantCatalogService
    {
        private const string AllActiveTenantsCacheKey = "tenancy:catalog:active_all";
        private readonly IConfiguration _configuration;
        private readonly IMemoryCache _cache;
        private readonly MultiTenancySettings _settings;
        private readonly ILogger<TenantCatalogService> _logger;
        private readonly SemaphoreSlim _initLock = new(1, 1);

        private volatile bool _masterVerified;
        private DateTime _lastAvailabilityCheckUtc = DateTime.MinValue;
        private bool _lastAvailabilityResult;

        public string DefaultConnectionString { get; }
        public string MasterConnectionString { get; }
        public bool IsMultiTenancyEnabled => _settings.Enabled;
        public bool AllowDefaultFallback => _settings.FallbackToDefaultConnection;

        public TenantCatalogService(
            IConfiguration configuration,
            IMemoryCache cache,
            IOptions<MultiTenancySettings> settings,
            ILogger<TenantCatalogService> logger)
        {
            _configuration = configuration;
            _cache = cache;
            _settings = settings.Value ?? new MultiTenancySettings();
            _logger = logger;

            DefaultConnectionString = _configuration.GetConnectionString("DefaultConnection") ?? string.Empty;
            var configuredMaster = _configuration.GetConnectionString("MasterConnection");
            MasterConnectionString = !string.IsNullOrWhiteSpace(configuredMaster)
                ? NormalizePoolSize(configuredMaster, _settings.DefaultTenantPoolSize)
                : BuildTenantConnectionString(_settings.MasterDatabaseName);
        }

        public string BuildTenantDatabaseName(int collegeId)
        {
            var prefix = string.IsNullOrWhiteSpace(_settings.DatabasePrefix) ? "cms_college_" : _settings.DatabasePrefix.Trim();
            return $"{prefix}{collegeId}";
        }

        public string BuildTenantConnectionString(string databaseName)
        {
            if (string.IsNullOrWhiteSpace(DefaultConnectionString))
                return string.Empty;

            return NormalizePoolSize(DefaultConnectionString, _settings.DefaultTenantPoolSize, databaseName);
        }

        private string NormalizePoolSize(string baseConnStr, int maxPoolSize, string? databaseOverride = null)
        {
            var csb = new MySqlConnectionStringBuilder(baseConnStr);
            if (!string.IsNullOrWhiteSpace(databaseOverride))
            {
                csb.Database = databaseOverride;
            }
            if (maxPoolSize > 0)
            {
                csb.MaximumPoolSize = (uint)maxPoolSize;
            }
            if (_settings.DefaultTenantMinPoolSize >= 0)
            {
                csb.MinimumPoolSize = (uint)_settings.DefaultTenantMinPoolSize;
            }
            return csb.ConnectionString;
        }

        private string BuildServerRootConnectionString()
        {
            var csb = new MySqlConnectionStringBuilder(MasterConnectionString)
            {
                Database = string.Empty
            };
            return csb.ConnectionString;
        }

        public async Task<bool> IsMasterCatalogAvailableAsync(CancellationToken ct = default)
        {
            if (_masterVerified) return true;
            if ((DateTime.UtcNow - _lastAvailabilityCheckUtc).TotalSeconds < 15)
            {
                return _lastAvailabilityResult;
            }

            try
            {
                await using var conn = new MySqlConnection(MasterConnectionString);
                await conn.OpenAsync(ct);
                var count = await conn.ExecuteScalarAsync<int>(
                    new CommandDefinition(
                        "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Tenants';",
                        cancellationToken: ct));

                _lastAvailabilityCheckUtc = DateTime.UtcNow;
                _lastAvailabilityResult = count > 0;
                if (_lastAvailabilityResult) _masterVerified = true;
                return _lastAvailabilityResult;
            }
            catch
            {
                _lastAvailabilityCheckUtc = DateTime.UtcNow;
                _lastAvailabilityResult = false;
                return false;
            }
        }

        public async Task EnsureMasterSchemaAsync(CancellationToken ct = default)
        {
            if (_masterVerified) return;

            await _initLock.WaitAsync(ct);
            try
            {
                if (_masterVerified) return;

                var masterCsb = new MySqlConnectionStringBuilder(MasterConnectionString);
                var masterDbName = masterCsb.Database;
                if (string.IsNullOrWhiteSpace(masterDbName))
                    throw new InvalidOperationException("MasterConnection database name cannot be empty.");

                string srcCharset = "utf8mb4";
                string srcCollation = "utf8mb4_0900_ai_ci";
                await using (var serverConn = new MySqlConnection(BuildServerRootConnectionString()))
                {
                    await serverConn.OpenAsync(ct);
                    if (!string.IsNullOrWhiteSpace(DefaultConnectionString))
                    {
                        var defDb = new MySqlConnectionStringBuilder(DefaultConnectionString).Database;
                        if (!string.IsNullOrWhiteSpace(defDb))
                        {
                            var src = await serverConn.QueryFirstOrDefaultAsync<(string Charset, string Collation)>(new CommandDefinition(
                                "SELECT DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = @Db LIMIT 1;",
                                new { Db = defDb }, cancellationToken: ct));
                            if (!string.IsNullOrWhiteSpace(src.Charset)) srcCharset = src.Charset;
                            if (!string.IsNullOrWhiteSpace(src.Collation)) srcCollation = src.Collation;
                        }
                    }

                    await serverConn.ExecuteAsync(
                        new CommandDefinition(
                            $"CREATE DATABASE IF NOT EXISTS `{masterDbName}` CHARACTER SET {srcCharset} COLLATE {srcCollation};",
                            cancellationToken: ct));
                }

                await using var masterConn = new MySqlConnection(MasterConnectionString);
                await masterConn.OpenAsync(ct);

                const string ddl = @"
                    CREATE TABLE IF NOT EXISTS `Tenants` (
                        `CollegeId` INT NOT NULL,
                        `CollegeCode` VARCHAR(50) NOT NULL,
                        `CollegeName` VARCHAR(200) NOT NULL,
                        `DatabaseName` VARCHAR(100) NOT NULL,
                        `ConnectionString` VARCHAR(1000) NOT NULL,
                        `Status` VARCHAR(30) NOT NULL DEFAULT 'Active',
                        `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
                        `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                        PRIMARY KEY (`CollegeId`),
                        UNIQUE KEY `UX_Tenants_CollegeCode` (`CollegeCode`),
                        UNIQUE KEY `UX_Tenants_DatabaseName` (`DatabaseName`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

                    CREATE TABLE IF NOT EXISTS `UserTenantDirectory` (
                        `Id` BIGINT NOT NULL AUTO_INCREMENT,
                        `NormalizedIdentifier` VARCHAR(255) NOT NULL,
                        `IdentifierType` VARCHAR(30) NOT NULL DEFAULT 'Email',
                        `CollegeId` INT NOT NULL,
                        `UserId` INT NULL,
                        `CanonicalEmail` VARCHAR(255) NULL,
                        `RoleName` VARCHAR(100) NULL,
                        `IsSuperAdmin` TINYINT(1) NOT NULL DEFAULT 0,
                        `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
                        `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                        PRIMARY KEY (`Id`),
                        UNIQUE KEY `UX_UserTenantDirectory_Key` (`NormalizedIdentifier`, `CollegeId`, `IdentifierType`),
                        KEY `IX_UserTenantDirectory_Identifier` (`NormalizedIdentifier`, `IsActive`),
                        KEY `IX_UserTenantDirectory_CollegeUser` (`CollegeId`, `UserId`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

                    CREATE TABLE IF NOT EXISTS `TenantMigrationHistory` (
                        `Id` BIGINT NOT NULL AUTO_INCREMENT,
                        `CollegeId` INT NOT NULL,
                        `MigrationKey` VARCHAR(200) NOT NULL,
                        `AppliedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        `Success` TINYINT(1) NOT NULL DEFAULT 1,
                        `Details` LONGTEXT NULL,
                        PRIMARY KEY (`Id`),
                        KEY `IX_TenantMigrationHistory_Lookup` (`CollegeId`, `MigrationKey`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;";

                await masterConn.ExecuteAsync(new CommandDefinition(ddl, cancellationToken: ct));

                _masterVerified = true;
                _lastAvailabilityResult = true;
                _lastAvailabilityCheckUtc = DateTime.UtcNow;
                _logger.LogInformation("Ensured Master Catalog database '{MasterDb}' schema is initialized.", masterDbName);
            }
            finally
            {
                _initLock.Release();
            }
        }

        public async Task<TenantRecord?> GetTenantByCollegeIdAsync(int collegeId, CancellationToken ct = default)
        {
            if (collegeId <= 0) return null;

            string cacheKey = $"tenancy:catalog:id:{collegeId}";
            if (_cache.TryGetValue(cacheKey, out TenantRecord? cached))
            {
                return cached;
            }

            if (!await IsMasterCatalogAvailableAsync(ct))
            {
                return null;
            }

            try
            {
                await using var conn = new MySqlConnection(MasterConnectionString);
                var tenant = await conn.QueryFirstOrDefaultAsync<TenantRecord>(
                    new CommandDefinition(
                        "SELECT CollegeId, CollegeCode, CollegeName, DatabaseName, ConnectionString, Status, IsActive, CreatedAt, UpdatedAt FROM Tenants WHERE CollegeId = @CollegeId LIMIT 1;",
                        new { CollegeId = collegeId },
                        cancellationToken: ct));

                if (tenant != null)
                {
                    if (string.IsNullOrWhiteSpace(tenant.ConnectionString))
                    {
                        tenant.ConnectionString = BuildTenantConnectionString(tenant.DatabaseName);
                    }
                    _cache.Set(cacheKey, tenant, TimeSpan.FromMinutes(Math.Max(1, _settings.CatalogCacheMinutes)));
                }
                return tenant;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to query Master catalog for CollegeId {CollegeId}", collegeId);
                return null;
            }
        }

        public async Task<TenantRecord?> GetTenantByCodeAsync(string collegeCode, CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(collegeCode)) return null;
            var normalizedCode = collegeCode.Trim().ToUpperInvariant();

            string cacheKey = $"tenancy:catalog:code:{normalizedCode}";
            if (_cache.TryGetValue(cacheKey, out TenantRecord? cached))
            {
                return cached;
            }

            if (!await IsMasterCatalogAvailableAsync(ct))
            {
                return null;
            }

            try
            {
                await using var conn = new MySqlConnection(MasterConnectionString);
                var tenant = await conn.QueryFirstOrDefaultAsync<TenantRecord>(
                    new CommandDefinition(
                        "SELECT CollegeId, CollegeCode, CollegeName, DatabaseName, ConnectionString, Status, IsActive, CreatedAt, UpdatedAt FROM Tenants WHERE UPPER(CollegeCode) = @Code LIMIT 1;",
                        new { Code = normalizedCode },
                        cancellationToken: ct));

                if (tenant != null)
                {
                    if (string.IsNullOrWhiteSpace(tenant.ConnectionString))
                    {
                        tenant.ConnectionString = BuildTenantConnectionString(tenant.DatabaseName);
                    }
                    _cache.Set(cacheKey, tenant, TimeSpan.FromMinutes(Math.Max(1, _settings.CatalogCacheMinutes)));
                }
                return tenant;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to query Master catalog for CollegeCode {CollegeCode}", normalizedCode);
                return null;
            }
        }

        public async Task<IReadOnlyList<TenantRecord>> GetAllActiveTenantsAsync(CancellationToken ct = default)
        {
            if (_cache.TryGetValue(AllActiveTenantsCacheKey, out IReadOnlyList<TenantRecord>? cached) && cached != null)
            {
                return cached;
            }

            if (!await IsMasterCatalogAvailableAsync(ct))
            {
                return Array.Empty<TenantRecord>();
            }

            try
            {
                await using var conn = new MySqlConnection(MasterConnectionString);
                var list = (await conn.QueryAsync<TenantRecord>(
                    new CommandDefinition(
                        "SELECT CollegeId, CollegeCode, CollegeName, DatabaseName, ConnectionString, Status, IsActive, CreatedAt, UpdatedAt FROM Tenants WHERE IsActive = 1 ORDER BY CollegeId ASC;",
                        cancellationToken: ct))).ToList();

                foreach (var t in list)
                {
                    if (string.IsNullOrWhiteSpace(t.ConnectionString))
                    {
                        t.ConnectionString = BuildTenantConnectionString(t.DatabaseName);
                    }
                }

                _cache.Set(AllActiveTenantsCacheKey, (IReadOnlyList<TenantRecord>)list, TimeSpan.FromMinutes(2));
                return list;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to fetch active tenants from Master catalog.");
                return Array.Empty<TenantRecord>();
            }
        }

        public async Task UpsertTenantAsync(TenantRecord tenant, CancellationToken ct = default)
        {
            await EnsureMasterSchemaAsync(ct);

            var connStrToStore = string.IsNullOrWhiteSpace(tenant.ConnectionString)
                ? BuildTenantConnectionString(tenant.DatabaseName)
                : NormalizePoolSize(tenant.ConnectionString, _settings.DefaultTenantPoolSize, tenant.DatabaseName);

            await using var conn = new MySqlConnection(MasterConnectionString);
            await conn.ExecuteAsync(new CommandDefinition(@"
                INSERT INTO Tenants (CollegeId, CollegeCode, CollegeName, DatabaseName, ConnectionString, Status, IsActive, CreatedAt, UpdatedAt)
                VALUES (@CollegeId, @CollegeCode, @CollegeName, @DatabaseName, @ConnectionString, @Status, @IsActive, UTC_TIMESTAMP(), UTC_TIMESTAMP())
                ON DUPLICATE KEY UPDATE
                    CollegeCode = VALUES(CollegeCode),
                    CollegeName = VALUES(CollegeName),
                    DatabaseName = VALUES(DatabaseName),
                    ConnectionString = VALUES(ConnectionString),
                    Status = VALUES(Status),
                    IsActive = VALUES(IsActive),
                    UpdatedAt = UTC_TIMESTAMP();",
                new
                {
                    tenant.CollegeId,
                    CollegeCode = tenant.CollegeCode.Trim().ToUpperInvariant(),
                    CollegeName = tenant.CollegeName.Trim(),
                    DatabaseName = tenant.DatabaseName.Trim(),
                    ConnectionString = connStrToStore,
                    Status = string.IsNullOrWhiteSpace(tenant.Status) ? "Active" : tenant.Status.Trim(),
                    tenant.IsActive
                },
                cancellationToken: ct));

            InvalidateTenantCache(tenant.CollegeId, tenant.CollegeCode);
        }

        public async Task UpdateTenantStatusAsync(int collegeId, string status, bool isActive, CancellationToken ct = default)
        {
            if (!await IsMasterCatalogAvailableAsync(ct)) return;

            await using var conn = new MySqlConnection(MasterConnectionString);
            await conn.ExecuteAsync(new CommandDefinition(
                "UPDATE Tenants SET Status = @Status, IsActive = @IsActive, UpdatedAt = UTC_TIMESTAMP() WHERE CollegeId = @CollegeId;",
                new { CollegeId = collegeId, Status = status, IsActive = isActive },
                cancellationToken: ct));

            InvalidateTenantCache(collegeId);
        }

        public async Task<IReadOnlyList<UserTenantDirectoryEntry>> LookupUserTenantsAsync(string rawIdentifier, CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(rawIdentifier) || !await IsMasterCatalogAvailableAsync(ct))
            {
                return Array.Empty<UserTenantDirectoryEntry>();
            }

            var normalized = rawIdentifier.Trim().ToLowerInvariant();
            try
            {
                await using var conn = new MySqlConnection(MasterConnectionString);
                var rows = (await conn.QueryAsync<UserTenantDirectoryEntry>(new CommandDefinition(@"
                    SELECT d.Id, d.NormalizedIdentifier, d.IdentifierType, d.CollegeId, d.UserId, d.CanonicalEmail, d.RoleName, d.IsSuperAdmin, d.IsActive, d.UpdatedAt
                    FROM UserTenantDirectory d
                    LEFT JOIN Tenants t ON d.CollegeId = t.CollegeId
                    WHERE d.NormalizedIdentifier = @Identifier
                      AND d.IsActive = 1
                      AND (d.IsSuperAdmin = 1 OR t.IsActive = 1);",
                    new { Identifier = normalized },
                    cancellationToken: ct))).ToList();

                return rows;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "UserTenantDirectory lookup failed for identifier {Identifier}", normalized);
                return Array.Empty<UserTenantDirectoryEntry>();
            }
        }

        public async Task<IReadOnlyList<UserTenantDirectoryEntry>> DiscoverAndSyncUserTenantsAsync(string rawIdentifier, CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(rawIdentifier) || !await IsMasterCatalogAvailableAsync(ct))
            {
                return Array.Empty<UserTenantDirectoryEntry>();
            }

            var tenants = await GetAllActiveTenantsAsync(ct);
            if (tenants.Count == 0)
            {
                return Array.Empty<UserTenantDirectoryEntry>();
            }

            var trimmed = rawIdentifier.Trim();
            var normalized = trimmed.ToLowerInvariant();
            var discovered = new List<UserTenantDirectoryEntry>();

            var tasks = tenants.Select(async tenant =>
            {
                try
                {
                    await using var conn = new MySqlConnection(tenant.ConnectionString);
                    await conn.OpenAsync(ct);

                    string? resolvedEmail = await conn.QueryFirstOrDefaultAsync<string>(new CommandDefinition(@"
                        SELECT Email FROM Users
                        WHERE (LOWER(Email) = @Norm OR PhoneNumber = @Raw) AND IsActive = 1
                        LIMIT 1;",
                        new { Norm = normalized, Raw = trimmed }, cancellationToken: ct));

                    if (string.IsNullOrWhiteSpace(resolvedEmail) && !trimmed.Contains('@'))
                    {
                        resolvedEmail = await conn.QueryFirstOrDefaultAsync<string>(new CommandDefinition(@"
                            SELECT Email FROM Staff
                            WHERE (LOWER(EmployeeId) = @Norm OR LOWER(ActiveEmployeeId) = @Norm OR Mobile = @Raw) AND IsDeleted = 0
                            LIMIT 1;",
                            new { Norm = normalized, Raw = trimmed }, cancellationToken: ct));

                        if (string.IsNullOrWhiteSpace(resolvedEmail))
                        {
                            resolvedEmail = await conn.QueryFirstOrDefaultAsync<string>(new CommandDefinition(@"
                                SELECT Email FROM Students
                                WHERE (LOWER(AdmissionNo) = @Norm OR LOWER(RollNo) = @Norm OR MobileNumber = @Raw) AND IsDeleted = 0
                                LIMIT 1;",
                                new { Norm = normalized, Raw = trimmed }, cancellationToken: ct));
                        }
                    }

                    if (string.IsNullOrWhiteSpace(resolvedEmail))
                    {
                        resolvedEmail = await conn.QueryFirstOrDefaultAsync<string>(new CommandDefinition(@"
                            SELECT Email FROM admins WHERE LOWER(Email) = @Norm AND IsActive = 1 LIMIT 1;",
                            new { Norm = normalized }, cancellationToken: ct));
                    }

                    if (string.IsNullOrWhiteSpace(resolvedEmail)) return null;

                    var userRow = await conn.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(@"
                        SELECT u.UserId, u.Email, r.RoleName, u.IsActive
                        FROM Users u
                        LEFT JOIN Roles r ON u.RoleId = r.RoleId
                        WHERE LOWER(u.Email) = @Email
                        LIMIT 1;",
                        new { Email = resolvedEmail.Trim().ToLowerInvariant() }, cancellationToken: ct));

                    int? userId = userRow?.UserId != null ? Convert.ToInt32(userRow.UserId) : null;
                    string? roleName = userRow?.RoleName != null ? (string)userRow.RoleName : null;
                    bool isSuperAdmin = string.Equals(roleName, "Super Admin", StringComparison.OrdinalIgnoreCase)
                                     || string.Equals(roleName, "SuperAdmin", StringComparison.OrdinalIgnoreCase);

                    string idType = trimmed.Contains('@') ? "Email" : "Identifier";
                    await UpsertUserDirectoryEntriesAsync(
                        tenant.CollegeId,
                        userId,
                        resolvedEmail,
                        roleName,
                        isSuperAdmin,
                        true,
                        new[] { (trimmed, idType) },
                        ct);

                    return new UserTenantDirectoryEntry
                    {
                        NormalizedIdentifier = normalized,
                        IdentifierType = idType,
                        CollegeId = tenant.CollegeId,
                        UserId = userId,
                        CanonicalEmail = resolvedEmail.Trim().ToLowerInvariant(),
                        RoleName = roleName,
                        IsSuperAdmin = isSuperAdmin,
                        IsActive = true
                    };
                }
                catch (Exception ex)
                {
                    _logger.LogDebug(ex, "Directory probe skipped for CollegeId {CollegeId}", tenant.CollegeId);
                    return null;
                }
            });

            var results = await Task.WhenAll(tasks);
            foreach (var r in results)
            {
                if (r != null) discovered.Add(r);
            }

            return discovered;
        }

        public async Task<int> SyncCollegeDirectoryFromDatabaseAsync(int collegeId, string databaseConnectionString, CancellationToken ct = default)
        {
            await EnsureMasterSchemaAsync(ct);

            await using var sourceConn = new MySqlConnection(databaseConnectionString);
            await sourceConn.OpenAsync(ct);

            var users = (await sourceConn.QueryAsync<dynamic>(new CommandDefinition(@"
                SELECT u.UserId, u.Email, u.PhoneNumber, r.RoleName, u.IsActive,
                       s.EmployeeId AS StaffEmployeeId, s.ActiveEmployeeId, s.Mobile AS StaffMobile,
                       st.AdmissionNo, st.RollNo, st.MobileNumber AS StudentMobile
                FROM Users u
                LEFT JOIN Roles r ON u.RoleId = r.RoleId
                LEFT JOIN Staff s ON u.StaffId = s.Id
                LEFT JOIN Students st ON u.StudentId = st.StudentId;", cancellationToken: ct))).ToList();

            int synced = 0;
            foreach (var u in users)
            {
                string? email = u.Email as string;
                string? roleName = u.RoleName as string;
                bool isActive = u.IsActive != null && Convert.ToBoolean(u.IsActive);
                bool isSuperAdmin = string.Equals(roleName, "Super Admin", StringComparison.OrdinalIgnoreCase)
                                 || string.Equals(roleName, "SuperAdmin", StringComparison.OrdinalIgnoreCase);
                int userId = Convert.ToInt32(u.UserId);

                var extras = new List<(string Identifier, string Type)>();
                void AddIfValid(object? val, string type)
                {
                    var s = val as string;
                    if (!string.IsNullOrWhiteSpace(s)) extras.Add((s.Trim(), type));
                }

                AddIfValid(u.PhoneNumber, "Phone");
                AddIfValid(u.StaffEmployeeId, "EmployeeId");
                AddIfValid(u.ActiveEmployeeId, "EmployeeId");
                AddIfValid(u.StaffMobile, "Phone");
                AddIfValid(u.AdmissionNo, "AdmissionNo");
                AddIfValid(u.RollNo, "RollNo");
                AddIfValid(u.StudentMobile, "Phone");

                await UpsertUserDirectoryEntriesAsync(
                    isSuperAdmin ? 0 : collegeId,
                    userId,
                    email,
                    roleName,
                    isSuperAdmin,
                    isActive,
                    extras,
                    ct);
                synced++;
            }

            // Include legacy admins without Users row
            var legacyAdmins = await sourceConn.QueryAsync<dynamic>(new CommandDefinition(
                "SELECT Email, IsActive FROM admins;", cancellationToken: ct));
            foreach (var adm in legacyAdmins)
            {
                string? email = adm.Email as string;
                if (string.IsNullOrWhiteSpace(email)) continue;
                bool active = adm.IsActive != null && Convert.ToBoolean(adm.IsActive);
                bool isSa = email.Contains("superadmin", StringComparison.OrdinalIgnoreCase)
                         || email.Contains("super.admin", StringComparison.OrdinalIgnoreCase)
                         || email.Contains("super_admin", StringComparison.OrdinalIgnoreCase);
                await UpsertUserDirectoryEntriesAsync(
                    isSa ? 0 : collegeId,
                    null,
                    email,
                    isSa ? "Super Admin" : "Admin",
                    isSa,
                    active,
                    null,
                    ct);
            }

            return synced;
        }

        public async Task UpsertUserDirectoryEntriesAsync(
            int collegeId,
            int? userId,
            string? canonicalEmail,
            string? roleName,
            bool isSuperAdmin,
            bool isActive,
            IEnumerable<(string Identifier, string Type)>? identifiers = null,
            CancellationToken ct = default)
        {
            if (!await IsMasterCatalogAvailableAsync(ct)) return;

            var items = new List<(string Identifier, string Type)>();
            if (!string.IsNullOrWhiteSpace(canonicalEmail))
            {
                items.Add((canonicalEmail.Trim().ToLowerInvariant(), "Email"));
            }

            if (identifiers != null)
            {
                foreach (var (id, type) in identifiers)
                {
                    if (!string.IsNullOrWhiteSpace(id))
                    {
                        items.Add((id.Trim().ToLowerInvariant(), string.IsNullOrWhiteSpace(type) ? "Identifier" : type.Trim()));
                    }
                }
            }

            if (items.Count == 0) return;

            try
            {
                await using var conn = new MySqlConnection(MasterConnectionString);
                await conn.OpenAsync(ct);

                if (userId.HasValue && userId.Value > 0 && !string.IsNullOrWhiteSpace(canonicalEmail))
                {
                    var normalizedNewEmail = canonicalEmail.Trim().ToLowerInvariant();
                    await conn.ExecuteAsync(new CommandDefinition(@"
                        DELETE FROM UserTenantDirectory
                        WHERE CollegeId = @CollegeId
                          AND UserId = @UserId
                          AND IdentifierType = 'Email'
                          AND NormalizedIdentifier <> @NewEmail;",
                        new { CollegeId = collegeId, UserId = userId.Value, NewEmail = normalizedNewEmail },
                        cancellationToken: ct));
                }

                foreach (var (normId, idType) in items.Distinct())
                {
                    await conn.ExecuteAsync(new CommandDefinition(@"
                        INSERT INTO UserTenantDirectory
                            (NormalizedIdentifier, IdentifierType, CollegeId, UserId, CanonicalEmail, RoleName, IsSuperAdmin, IsActive, UpdatedAt)
                        VALUES
                            (@NormalizedIdentifier, @IdentifierType, @CollegeId, @UserId, @CanonicalEmail, @RoleName, @IsSuperAdmin, @IsActive, UTC_TIMESTAMP())
                        ON DUPLICATE KEY UPDATE
                            UserId = COALESCE(VALUES(UserId), UserId),
                            CanonicalEmail = COALESCE(VALUES(CanonicalEmail), CanonicalEmail),
                            RoleName = COALESCE(VALUES(RoleName), RoleName),
                            IsSuperAdmin = VALUES(IsSuperAdmin),
                            IsActive = VALUES(IsActive),
                            UpdatedAt = UTC_TIMESTAMP();",
                        new
                        {
                            NormalizedIdentifier = normId,
                            IdentifierType = idType,
                            CollegeId = collegeId,
                            UserId = userId,
                            CanonicalEmail = canonicalEmail?.Trim().ToLowerInvariant(),
                            RoleName = roleName,
                            IsSuperAdmin = isSuperAdmin,
                            IsActive = isActive
                        },
                        cancellationToken: ct));
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed syncing UserTenantDirectory for CollegeId {CollegeId}, Email {Email}", collegeId, canonicalEmail);
            }
        }

        public async Task RemoveUserDirectoryEntriesAsync(int collegeId, int userId, CancellationToken ct = default)
        {
            if (!await IsMasterCatalogAvailableAsync(ct)) return;

            try
            {
                await using var conn = new MySqlConnection(MasterConnectionString);
                await conn.ExecuteAsync(new CommandDefinition(
                    "UPDATE UserTenantDirectory SET IsActive = 0, UpdatedAt = UTC_TIMESTAMP() WHERE CollegeId = @CollegeId AND UserId = @UserId;",
                    new { CollegeId = collegeId, UserId = userId },
                    cancellationToken: ct));
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed deactivating UserTenantDirectory for CollegeId {CollegeId}, UserId {UserId}", collegeId, userId);
            }
        }

        public async Task<GlobalEmailConflict?> FindGlobalEmailConflictAsync(
            string rawEmail,
            int? excludeCollegeId = null,
            int? excludeUserId = null,
            CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(rawEmail) || !IsMultiTenancyEnabled || !await IsMasterCatalogAvailableAsync(ct))
            {
                return null;
            }

            var norm = rawEmail.Trim().ToLowerInvariant();
            if (norm.EndsWith("@college.local", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            try
            {
                await using var masterConn = new MySqlConnection(MasterConnectionString);
                var dirMatch = await masterConn.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(@"
                    SELECT d.CollegeId, COALESCE(t.CollegeName, CASE WHEN d.CollegeId = 0 THEN 'Platform Super Admin' ELSE CONCAT('College #', d.CollegeId) END) AS CollegeName,
                           d.UserId, d.RoleName, d.IsActive
                    FROM UserTenantDirectory d
                    LEFT JOIN Tenants t ON d.CollegeId = t.CollegeId
                    WHERE d.NormalizedIdentifier = @Email
                      AND d.IdentifierType = 'Email'
                      AND (d.IsSuperAdmin = 1 OR t.IsActive = 1)
                      AND (
                            @ExcludeCollegeId IS NULL
                            OR d.CollegeId <> @ExcludeCollegeId
                            OR (@ExcludeUserId IS NOT NULL AND d.UserId IS NOT NULL AND d.UserId <> @ExcludeUserId)
                          )
                    ORDER BY d.IsActive DESC, d.Id ASC
                    LIMIT 1;",
                    new { Email = norm, ExcludeCollegeId = excludeCollegeId, ExcludeUserId = excludeUserId },
                    cancellationToken: ct));

                if (dirMatch != null)
                {
                    return new GlobalEmailConflict(
                        Convert.ToInt32(dirMatch.CollegeId),
                        (string?)dirMatch.CollegeName,
                        dirMatch.UserId != null ? Convert.ToInt32(dirMatch.UserId) : null,
                        (string?)dirMatch.RoleName,
                        "UserTenantDirectory");
                }

                // Fallback probe across other active tenant DBs for un-indexed legacy/recently added users/staff/admins
                var tenants = await GetAllActiveTenantsAsync(ct);
                var targetTenants = tenants
                    .Where(t => !excludeCollegeId.HasValue || t.CollegeId != excludeCollegeId.Value)
                    .ToList();

                if (targetTenants.Count == 0) return null;

                var probes = targetTenants.Select(async tenant =>
                {
                    try
                    {
                        await using var conn = new MySqlConnection(tenant.ConnectionString);
                        await conn.OpenAsync(ct);

                        var uRow = await conn.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(@"
                            SELECT u.UserId, r.RoleName
                            FROM Users u
                            LEFT JOIN Roles r ON u.RoleId = r.RoleId
                            WHERE LOWER(TRIM(u.Email)) = @Email
                            LIMIT 1;",
                            new { Email = norm }, cancellationToken: ct));

                        if (uRow != null)
                        {
                            int? uid = uRow.UserId != null ? Convert.ToInt32(uRow.UserId) : null;
                            string? rName = (string?)uRow.RoleName ?? "User";
                            await UpsertUserDirectoryEntriesAsync(tenant.CollegeId, uid, norm, rName, string.Equals(rName, "Super Admin", StringComparison.OrdinalIgnoreCase), true, null, ct);
                            return new GlobalEmailConflict(tenant.CollegeId, tenant.CollegeName, uid, rName, "Users");
                        }

                        var sRow = await conn.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(@"
                            SELECT Id, StaffType, Designation
                            FROM Staff
                            WHERE LOWER(TRIM(Email)) = @Email AND IsDeleted = 0
                            LIMIT 1;",
                            new { Email = norm }, cancellationToken: ct));

                        if (sRow != null)
                        {
                            string? rName = (string?)sRow.Designation ?? (string?)sRow.StaffType ?? "Staff";
                            await UpsertUserDirectoryEntriesAsync(tenant.CollegeId, null, norm, rName, false, true, null, ct);
                            return new GlobalEmailConflict(tenant.CollegeId, tenant.CollegeName, null, rName, "Staff");
                        }

                        var aRow = await conn.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(@"
                            SELECT id
                            FROM admins
                            WHERE LOWER(TRIM(Email)) = @Email
                            LIMIT 1;",
                            new { Email = norm }, cancellationToken: ct));

                        if (aRow != null)
                        {
                            await UpsertUserDirectoryEntriesAsync(tenant.CollegeId, null, norm, "Admin", false, true, null, ct);
                            return new GlobalEmailConflict(tenant.CollegeId, tenant.CollegeName, null, "Admin", "Admins");
                        }

                        var stRow = await conn.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(@"
                            SELECT StudentId
                            FROM Students
                            WHERE LOWER(TRIM(Email)) = @Email AND IsDeleted = 0
                            LIMIT 1;",
                            new { Email = norm }, cancellationToken: ct));

                        if (stRow != null)
                        {
                            await UpsertUserDirectoryEntriesAsync(tenant.CollegeId, null, norm, "Student", false, true, null, ct);
                            return new GlobalEmailConflict(tenant.CollegeId, tenant.CollegeName, null, "Student", "Students");
                        }

                        return null;
                    }
                    catch (Exception ex)
                    {
                        _logger.LogDebug(ex, "Cross-tenant email probe skipped for CollegeId {CollegeId}", tenant.CollegeId);
                        return null;
                    }
                });

                var hits = await Task.WhenAll(probes);
                return hits.FirstOrDefault(h => h != null);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Global email conflict lookup failed for {Email}", norm);
                return null;
            }
        }

        public async Task<Dictionary<string, GlobalEmailConflict>> FindGlobalEmailConflictsAsync(
            IEnumerable<string> rawEmails,
            int? excludeCollegeId = null,
            CancellationToken ct = default)
        {
            var result = new Dictionary<string, GlobalEmailConflict>(StringComparer.OrdinalIgnoreCase);
            if (!IsMultiTenancyEnabled || !await IsMasterCatalogAvailableAsync(ct))
            {
                return result;
            }

            var normalizedList = (rawEmails ?? Array.Empty<string>())
                .Where(e => !string.IsNullOrWhiteSpace(e))
                .Select(e => e.Trim().ToLowerInvariant())
                .Where(e => !e.EndsWith("@college.local", StringComparison.OrdinalIgnoreCase))
                .Distinct()
                .ToList();

            if (normalizedList.Count == 0) return result;

            try
            {
                await using var masterConn = new MySqlConnection(MasterConnectionString);
                var rows = await masterConn.QueryAsync<dynamic>(new CommandDefinition(@"
                    SELECT d.NormalizedIdentifier, d.CollegeId,
                           COALESCE(t.CollegeName, CASE WHEN d.CollegeId = 0 THEN 'Platform Super Admin' ELSE CONCAT('College #', d.CollegeId) END) AS CollegeName,
                           d.UserId, d.RoleName
                    FROM UserTenantDirectory d
                    LEFT JOIN Tenants t ON d.CollegeId = t.CollegeId
                    WHERE d.NormalizedIdentifier IN @Emails
                      AND d.IdentifierType = 'Email'
                      AND (d.IsSuperAdmin = 1 OR t.IsActive = 1)
                      AND (@ExcludeCollegeId IS NULL OR d.CollegeId <> @ExcludeCollegeId);",
                    new { Emails = normalizedList, ExcludeCollegeId = excludeCollegeId },
                    cancellationToken: ct));

                foreach (var r in rows)
                {
                    string key = ((string)r.NormalizedIdentifier).Trim().ToLowerInvariant();
                    if (!result.ContainsKey(key))
                    {
                        result[key] = new GlobalEmailConflict(
                            Convert.ToInt32(r.CollegeId),
                            (string?)r.CollegeName,
                            r.UserId != null ? Convert.ToInt32(r.UserId) : null,
                            (string?)r.RoleName,
                            "UserTenantDirectory");
                    }
                }

                var remaining = normalizedList.Where(e => !result.ContainsKey(e)).ToList();
                if (remaining.Count > 0)
                {
                    var tenants = await GetAllActiveTenantsAsync(ct);
                    var targetTenants = tenants
                        .Where(t => !excludeCollegeId.HasValue || t.CollegeId != excludeCollegeId.Value)
                        .ToList();

                    if (targetTenants.Count > 0)
                    {
                        var probes = targetTenants.Select(async tenant =>
                        {
                            var found = new List<(string Email, GlobalEmailConflict Conflict)>();
                            try
                            {
                                await using var conn = new MySqlConnection(tenant.ConnectionString);
                                await conn.OpenAsync(ct);

                                var uRows = await conn.QueryAsync<dynamic>(new CommandDefinition(@"
                                    SELECT LOWER(TRIM(u.Email)) AS NormEmail, u.UserId, r.RoleName
                                    FROM Users u
                                    LEFT JOIN Roles r ON u.RoleId = r.RoleId
                                    WHERE LOWER(TRIM(u.Email)) IN @Emails;",
                                    new { Emails = remaining }, cancellationToken: ct));
                                foreach (var u in uRows)
                                {
                                    found.Add(((string)u.NormEmail, new GlobalEmailConflict(tenant.CollegeId, tenant.CollegeName, u.UserId != null ? Convert.ToInt32(u.UserId) : null, (string?)u.RoleName ?? "User", "Users")));
                                }

                                var sRows = await conn.QueryAsync<dynamic>(new CommandDefinition(@"
                                    SELECT LOWER(TRIM(Email)) AS NormEmail, Designation, StaffType
                                    FROM Staff
                                    WHERE LOWER(TRIM(Email)) IN @Emails AND IsDeleted = 0;",
                                    new { Emails = remaining }, cancellationToken: ct));
                                foreach (var s in sRows)
                                {
                                    string rName = (string?)s.Designation ?? (string?)s.StaffType ?? "Staff";
                                    found.Add(((string)s.NormEmail, new GlobalEmailConflict(tenant.CollegeId, tenant.CollegeName, null, rName, "Staff")));
                                }

                                var aRows = await conn.QueryAsync<dynamic>(new CommandDefinition(@"
                                    SELECT LOWER(TRIM(Email)) AS NormEmail
                                    FROM admins
                                    WHERE LOWER(TRIM(Email)) IN @Emails;",
                                    new { Emails = remaining }, cancellationToken: ct));
                                foreach (var a in aRows)
                                {
                                    found.Add(((string)a.NormEmail, new GlobalEmailConflict(tenant.CollegeId, tenant.CollegeName, null, "Admin", "Admins")));
                                }
                            }
                            catch (Exception ex)
                            {
                                _logger.LogDebug(ex, "Batch cross-tenant email probe skipped for CollegeId {CollegeId}", tenant.CollegeId);
                            }
                            return found;
                        });

                        foreach (var tenantHits in await Task.WhenAll(probes))
                        {
                            foreach (var (emailKey, conflict) in tenantHits)
                            {
                                if (!result.ContainsKey(emailKey))
                                {
                                    result[emailKey] = conflict;
                                }
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Batch global email conflict lookup failed.");
            }

            return result;
        }

        public async Task RecordMigrationAsync(int collegeId, string migrationKey, bool success, string? details = null, CancellationToken ct = default)
        {
            await EnsureMasterSchemaAsync(ct);
            await using var conn = new MySqlConnection(MasterConnectionString);
            await conn.ExecuteAsync(new CommandDefinition(@"
                INSERT INTO TenantMigrationHistory (CollegeId, MigrationKey, AppliedAt, Success, Details)
                VALUES (@CollegeId, @MigrationKey, UTC_TIMESTAMP(), @Success, @Details);",
                new { CollegeId = collegeId, MigrationKey = migrationKey, Success = success, Details = details },
                cancellationToken: ct));
        }

        public async Task<bool> HasMigrationAppliedAsync(int collegeId, string migrationKey, CancellationToken ct = default)
        {
            if (!await IsMasterCatalogAvailableAsync(ct)) return false;

            await using var conn = new MySqlConnection(MasterConnectionString);
            var count = await conn.ExecuteScalarAsync<int>(new CommandDefinition(
                "SELECT COUNT(*) FROM TenantMigrationHistory WHERE CollegeId = @CollegeId AND MigrationKey = @MigrationKey AND Success = 1;",
                new { CollegeId = collegeId, MigrationKey = migrationKey },
                cancellationToken: ct));
            return count > 0;
        }

        public void InvalidateTenantCache(int? collegeId = null, string? collegeCode = null)
        {
            _cache.Remove(AllActiveTenantsCacheKey);
            if (collegeId.HasValue && collegeId.Value > 0)
            {
                _cache.Remove($"tenancy:catalog:id:{collegeId.Value}");
                CollegeManagement.API.Helpers.RbacCacheKeys.InvalidateCollegeActiveStatus(_cache, collegeId.Value);
            }
            if (!string.IsNullOrWhiteSpace(collegeCode))
            {
                _cache.Remove($"tenancy:catalog:code:{collegeCode.Trim().ToUpperInvariant()}");
            }
        }

        public async Task<bool> IsCollegeActiveAsync(int collegeId, CancellationToken ct = default)
        {
            if (collegeId <= 0) return true;

            var cacheKey = CollegeManagement.API.Helpers.RbacCacheKeys.CollegeActiveStatus(collegeId);
            if (_cache.TryGetValue(cacheKey, out bool cachedActive))
            {
                return cachedActive;
            }

            if (IsMultiTenancyEnabled)
            {
                var tenant = await GetTenantByCollegeIdAsync(collegeId, ct);
                if (tenant != null)
                {
                    _cache.Set(cacheKey, tenant.IsActive, TimeSpan.FromSeconds(60));
                    return tenant.IsActive;
                }
            }

            if (!string.IsNullOrWhiteSpace(DefaultConnectionString))
            {
                try
                {
                    await using var conn = new MySqlConnection(DefaultConnectionString);
                    await conn.OpenAsync(ct);
                    var row = await conn.QueryFirstOrDefaultAsync<(string? Status, bool IsDeleted)>(
                        "SELECT Status, IsDeleted FROM Colleges WHERE CollegeId = @CollegeId LIMIT 1;",
                        new { CollegeId = collegeId });
                    if (row.Status != null || row.IsDeleted)
                    {
                        bool isActive = !row.IsDeleted && string.Equals(row.Status?.Trim(), "Active", StringComparison.OrdinalIgnoreCase);
                        _cache.Set(cacheKey, isActive, TimeSpan.FromSeconds(60));
                        return isActive;
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogDebug(ex, "Colleges fallback status check skipped for CollegeId {CollegeId}.", collegeId);
                }
            }

            _cache.Set(cacheKey, true, TimeSpan.FromSeconds(60));
            return true;
        }
    }
}
