using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Services.Implementations
{
    public class TenantContext : ITenantContext
    {
        public int? CollegeId { get; private set; }
        public string? CollegeCode { get; private set; }
        public string? DatabaseName { get; private set; }
        public string? ConnectionString { get; private set; }
        public bool IsResolved => !string.IsNullOrWhiteSpace(ConnectionString) || IsSuperAdmin;
        public bool IsSuperAdmin { get; private set; }

        public void SetTenant(int collegeId, string? collegeCode, string databaseName, string connectionString)
        {
            CollegeId = collegeId > 0 ? collegeId : null;
            CollegeCode = collegeCode;
            DatabaseName = databaseName;
            ConnectionString = connectionString;
        }

        public void SetSuperAdmin(int? targetCollegeId = null)
        {
            IsSuperAdmin = true;
            if (targetCollegeId.HasValue && targetCollegeId.Value > 0)
            {
                CollegeId = targetCollegeId.Value;
            }
        }

        public void Clear()
        {
            CollegeId = null;
            CollegeCode = null;
            DatabaseName = null;
            ConnectionString = null;
            IsSuperAdmin = false;
        }
    }
}
