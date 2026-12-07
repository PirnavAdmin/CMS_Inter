using System;
using System.Threading;
using System.Threading.Tasks;

namespace CollegeManagement.API.Services.Interfaces
{
    /// <summary>
    /// Executes a scoped unit of work once for every active tenant database
    /// (falling back to DefaultConnection if Master catalog has not been populated yet).
    /// </summary>
    public interface ITenantJobRunner
    {
        Task RunForAllTenantsAsync(
            string jobName,
            Func<IServiceProvider, int, CancellationToken, Task> work,
            CancellationToken ct = default);
    }
}
