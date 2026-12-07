namespace CollegeManagement.API.Services.Interfaces
{
    /// <summary>
    /// Scoped holder for the active tenant database context on the current request or background job scope.
    /// </summary>
    public interface ITenantContext
    {
        int? CollegeId { get; }
        string? CollegeCode { get; }
        string? DatabaseName { get; }
        string? ConnectionString { get; }
        bool IsResolved { get; }
        bool IsSuperAdmin { get; }

        void SetTenant(int collegeId, string? collegeCode, string databaseName, string connectionString);
        void SetSuperAdmin(int? targetCollegeId = null);
        void Clear();
    }
}
