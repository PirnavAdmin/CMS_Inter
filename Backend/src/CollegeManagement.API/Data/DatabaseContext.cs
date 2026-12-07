using System.Data;
using CollegeManagement.API.Services.Interfaces;
using MySqlConnector;
using Microsoft.Extensions.Configuration;

namespace CollegeManagement.API.Data
{
    public class DatabaseContext
    {
        private readonly IConfiguration _configuration;
        private readonly ITenantContext? _tenantContext;
        private readonly string _connectionString;

        public DatabaseContext(IConfiguration configuration, ITenantContext? tenantContext = null)
        {
            _configuration = configuration;
            _tenantContext = tenantContext;
            _connectionString = _configuration.GetConnectionString("DefaultConnection")!;
        }

        public IDbConnection CreateConnection()
        {
            var effectiveConnStr = !string.IsNullOrWhiteSpace(_tenantContext?.ConnectionString)
                ? _tenantContext.ConnectionString!
                : _connectionString;
            return new MySqlConnection(effectiveConnStr);
        }
    }
}
