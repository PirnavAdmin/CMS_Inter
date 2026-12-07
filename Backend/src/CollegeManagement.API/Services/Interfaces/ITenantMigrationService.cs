using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace CollegeManagement.API.Services.Interfaces
{
    public class TenancyInspectionReport
    {
        public string SourceDatabase { get; set; } = string.Empty;
        public string MasterDatabase { get; set; } = string.Empty;
        public bool MasterCatalogExists { get; set; }
        public List<string> Databases { get; set; } = new();
        public List<string> Grants { get; set; } = new();
        public int SourceTablesCount { get; set; }
        public int SourceViewsCount { get; set; }
        public int SourceRoutinesCount { get; set; }
        public int SourceTriggersCount { get; set; }
        public List<(int CollegeId, string CollegeCode, string CollegeName, string Status, bool IsDeleted)> SourceColleges { get; set; } = new();
        public int RegisteredTenantsCount { get; set; }
        public int DirectoryEntriesCount { get; set; }
    }

    public class TenantMigrationResult
    {
        public int CollegeId { get; set; }
        public string CollegeCode { get; set; } = string.Empty;
        public string TargetDatabase { get; set; } = string.Empty;
        public int TablesProcessed { get; set; }
        public long TotalRowsCopied { get; set; }
        public int DirectoryEntriesSynced { get; set; }
        public bool Success { get; set; }
        public string? ErrorMessage { get; set; }
    }

    public interface ITenantMigrationService
    {
        Task<TenancyInspectionReport> InspectAsync(CancellationToken ct = default);
        Task<IReadOnlyList<TenantMigrationResult>> MigrateSharedToTenantsAsync(int? onlyCollegeId = null, CancellationToken ct = default);
        Task<int> DeployStoredProceduresToAllTenantsAsync(CancellationToken ct = default);
        Task<int> SyncAllTenantsSchemaFromSourceAsync(CancellationToken ct = default);
    }
}
