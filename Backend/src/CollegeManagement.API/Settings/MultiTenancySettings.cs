namespace CollegeManagement.API.Settings
{
    public class MultiTenancySettings
    {
        public bool Enabled { get; set; } = true;
        public string MasterDatabaseName { get; set; } = "cms_master";
        public string DatabasePrefix { get; set; } = "cms_college_";
        public int DefaultTenantPoolSize { get; set; } = 12;
        public int DefaultTenantMinPoolSize { get; set; } = 0;
        public bool FallbackToDefaultConnection { get; set; } = true;
        public int CatalogCacheMinutes { get; set; } = 5;
    }
}
