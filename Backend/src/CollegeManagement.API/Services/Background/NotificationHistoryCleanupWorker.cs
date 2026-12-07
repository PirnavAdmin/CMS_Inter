using System;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Implementations;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Services.Background
{
    /// <summary>
    /// Background cleanup service that enforces notification History retention rules:
    /// - Removes all History (IsRead = 1) rows for users with 30+ days since their latest notification.
    /// - Enforces the 10-record History limit per user without touching active/unread notifications.
    /// </summary>
    public class NotificationHistoryCleanupWorker : BackgroundService
    {
        private readonly ITenantJobRunner _tenantJobRunner;
        private readonly ILogger<NotificationHistoryCleanupWorker> _logger;

        public NotificationHistoryCleanupWorker(
            ITenantJobRunner tenantJobRunner,
            ILogger<NotificationHistoryCleanupWorker> logger)
        {
            _tenantJobRunner = tenantJobRunner;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("NotificationHistoryCleanupWorker started.");

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(20), stoppingToken);

                while (!stoppingToken.IsCancellationRequested)
                {
                    try
                    {
                        await _tenantJobRunner.RunForAllTenantsAsync(nameof(NotificationHistoryCleanupWorker), async (sp, collegeId, ct) =>
                        {
                            var repo = sp.GetRequiredService<INotificationRepository>();
                            int deleted = await repo.PurgeAllExpiredHistoryAsync();
                            if (deleted > 0)
                            {
                                var distributedCache = sp.GetService<IDistributedCache>();
                                await NotificationService.InvalidateAllUserCachesAsync(distributedCache);
                                _logger.LogInformation(
                                    "NotificationHistoryCleanupWorker purged {DeletedCount} expired or excess notification history records in CollegeId {CollegeId}.",
                                    deleted, collegeId);
                            }
                        }, stoppingToken);
                    }
                    catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                    {
                        break;
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, "Error in NotificationHistoryCleanupWorker cycle.");
                    }

                    await Task.Delay(TimeSpan.FromHours(6), stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                // Graceful shutdown
            }
        }
    }
}
