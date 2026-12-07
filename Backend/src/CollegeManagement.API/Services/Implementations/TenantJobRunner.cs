using System;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Services.Implementations
{
    public class TenantJobRunner : ITenantJobRunner
    {
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ITenantCatalogService _catalog;
        private readonly ILogger<TenantJobRunner> _logger;

        public TenantJobRunner(
            IServiceScopeFactory scopeFactory,
            ITenantCatalogService catalog,
            ILogger<TenantJobRunner> logger)
        {
            _scopeFactory = scopeFactory;
            _catalog = catalog;
            _logger = logger;
        }

        public async Task RunForAllTenantsAsync(
            string jobName,
            Func<IServiceProvider, int, CancellationToken, Task> work,
            CancellationToken ct = default)
        {
            var tenants = await _catalog.GetAllActiveTenantsAsync(ct);

            if (tenants.Count == 0)
            {
                if (_catalog.AllowDefaultFallback)
                {
                    using var fallbackScope = _scopeFactory.CreateScope();
                    await work(fallbackScope.ServiceProvider, 0, ct);
                }
                return;
            }

            foreach (var tenant in tenants)
            {
                if (ct.IsCancellationRequested) break;

                try
                {
                    using var scope = _scopeFactory.CreateScope();
                    var tenantContext = scope.ServiceProvider.GetRequiredService<ITenantContext>();
                    tenantContext.SetTenant(tenant.CollegeId, tenant.CollegeCode, tenant.DatabaseName, tenant.ConnectionString);
                    await work(scope.ServiceProvider, tenant.CollegeId, ct);
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "[{JobName}] Error running background cycle for CollegeId {CollegeId} ({Database})",
                        jobName, tenant.CollegeId, tenant.DatabaseName);
                }
            }
        }
    }
}
