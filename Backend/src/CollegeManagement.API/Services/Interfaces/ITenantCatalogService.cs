using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Models.Tenancy;

namespace CollegeManagement.API.Services.Interfaces
{
    public sealed record GlobalEmailConflict(
        int CollegeId,
        string? CollegeName,
        int? UserId,
        string? RoleName,
        string? Source);

    public interface ITenantCatalogService
    {
        string MasterConnectionString { get; }
        string DefaultConnectionString { get; }
        bool IsMultiTenancyEnabled { get; }
        bool AllowDefaultFallback { get; }

        string BuildTenantDatabaseName(int collegeId);
        string BuildTenantConnectionString(string databaseName);

        Task EnsureMasterSchemaAsync(CancellationToken ct = default);
        Task<bool> IsMasterCatalogAvailableAsync(CancellationToken ct = default);

        Task<TenantRecord?> GetTenantByCollegeIdAsync(int collegeId, CancellationToken ct = default);
        Task<bool> IsCollegeActiveAsync(int collegeId, CancellationToken ct = default);
        Task<TenantRecord?> GetTenantByCodeAsync(string collegeCode, CancellationToken ct = default);
        Task<IReadOnlyList<TenantRecord>> GetAllActiveTenantsAsync(CancellationToken ct = default);

        Task UpsertTenantAsync(TenantRecord tenant, CancellationToken ct = default);
        Task UpdateTenantStatusAsync(int collegeId, string status, bool isActive, CancellationToken ct = default);

        Task<IReadOnlyList<UserTenantDirectoryEntry>> LookupUserTenantsAsync(string rawIdentifier, CancellationToken ct = default);
        Task<IReadOnlyList<UserTenantDirectoryEntry>> DiscoverAndSyncUserTenantsAsync(string rawIdentifier, CancellationToken ct = default);
        Task<int> SyncCollegeDirectoryFromDatabaseAsync(int collegeId, string databaseConnectionString, CancellationToken ct = default);
        Task UpsertUserDirectoryEntriesAsync(
            int collegeId,
            int? userId,
            string? canonicalEmail,
            string? roleName,
            bool isSuperAdmin,
            bool isActive,
            IEnumerable<(string Identifier, string Type)>? identifiers = null,
            CancellationToken ct = default);
        Task RemoveUserDirectoryEntriesAsync(int collegeId, int userId, CancellationToken ct = default);
        Task<GlobalEmailConflict?> FindGlobalEmailConflictAsync(
            string rawEmail,
            int? excludeCollegeId = null,
            int? excludeUserId = null,
            CancellationToken ct = default);
        Task<Dictionary<string, GlobalEmailConflict>> FindGlobalEmailConflictsAsync(
            IEnumerable<string> rawEmails,
            int? excludeCollegeId = null,
            CancellationToken ct = default);

        Task RecordMigrationAsync(int collegeId, string migrationKey, bool success, string? details = null, CancellationToken ct = default);
        Task<bool> HasMigrationAppliedAsync(int collegeId, string migrationKey, CancellationToken ct = default);

        void InvalidateTenantCache(int? collegeId = null, string? collegeCode = null);
    }
}
