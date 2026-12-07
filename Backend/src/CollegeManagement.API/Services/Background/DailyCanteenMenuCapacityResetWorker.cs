using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Services.Interfaces.Canteen;

namespace CollegeManagement.API.Services.Background
{
    /// <summary>
    /// Background service that automatically resets menu items' remaining capacity to their full daily capacity
    /// at midnight (00:00:00) every day, ensuring daily quotas are fresh for the new operational day.
    /// Also performs an immediate auto-check on startup.
    /// </summary>
    public class DailyCanteenMenuCapacityResetWorker : BackgroundService
    {
        private readonly ITenantJobRunner _tenantJobRunner;
        private readonly ILogger<DailyCanteenMenuCapacityResetWorker> _logger;

        public DailyCanteenMenuCapacityResetWorker(ITenantJobRunner tenantJobRunner, ILogger<DailyCanteenMenuCapacityResetWorker> logger)
        {
            _tenantJobRunner = tenantJobRunner;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("DailyCanteenMenuCapacityResetWorker initialized and running.");

            // 1. Initial startup check: reset if server booted up on a new day
            try
            {
                await DoCapacityResetAsync("System-Startup");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error occurred during startup daily capacity reset check.");
            }

            // 2. Loop until cancellation: sleep until next midnight
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    var now = IndianTime.Now; // Indian Standard Time (IST)
                    var nextMidnight = now.Date.AddDays(1); // exactly 00:00:00 tomorrow IST
                    var delay = nextMidnight - now;

                    // Add a tiny buffer (e.g. 2 seconds) so we are securely past midnight
                    delay = delay.Add(TimeSpan.FromSeconds(2));

                    _logger.LogInformation("DailyCanteenMenuCapacityResetWorker scheduled next midnight reset in {Hours} hours and {Minutes} minutes (at {NextMidnight}).",
                        (int)delay.TotalHours, delay.Minutes, nextMidnight);

                    await Task.Delay(delay, stoppingToken);

                    // Execute reset
                    await DoCapacityResetAsync("System-Midnight-Cron");
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Unexpected error in DailyCanteenMenuCapacityResetWorker. Retrying in 10 minutes.");
                    await Task.Delay(TimeSpan.FromMinutes(10), stoppingToken);
                }
            }

            _logger.LogInformation("DailyCanteenMenuCapacityResetWorker is stopping.");
        }

        private async Task DoCapacityResetAsync(string trigger)
        {
            await _tenantJobRunner.RunForAllTenantsAsync(nameof(DailyCanteenMenuCapacityResetWorker), async (sp, collegeId, ct) =>
            {
                var menuService = sp.GetRequiredService<ICanteenMenuService>();

                int resetCount = await menuService.ResetDailyCapacityAsync(collegeId, trigger, force: false);
                if (resetCount > 0)
                {
                    _logger.LogInformation("DailyCanteenMenuCapacityResetWorker [{Trigger}] CollegeId {CollegeId}: Successfully reset capacity for {Count} menu items.", trigger, collegeId, resetCount);
                }
                else
                {
                    _logger.LogInformation("DailyCanteenMenuCapacityResetWorker [{Trigger}] CollegeId {CollegeId}: Capacities already up-to-date for today.", trigger, collegeId);
                }
            });
        }
    }
}

