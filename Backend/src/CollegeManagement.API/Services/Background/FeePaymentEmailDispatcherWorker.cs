using CollegeManagement.API.Services.Implementations;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Services.Background;

public sealed class FeePaymentEmailDispatcherWorker : BackgroundService
{
    private readonly ITenantJobRunner _tenantJobRunner;
    private readonly PaymentEmailDispatchSignal _signal;
    private readonly ILogger<FeePaymentEmailDispatcherWorker> _logger;

    public FeePaymentEmailDispatcherWorker(
        ITenantJobRunner tenantJobRunner,
        PaymentEmailDispatchSignal signal,
        ILogger<FeePaymentEmailDispatcherWorker> logger)
    {
        _tenantJobRunner = tenantJobRunner;
        _signal = signal;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("FeePaymentEmailDispatcherWorker started.");

        // Small initial startup delay so EF/DB initialization finishes cleanly
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                bool anyFullBatch = false;
                await _tenantJobRunner.RunForAllTenantsAsync(nameof(FeePaymentEmailDispatcherWorker), async (sp, collegeId, ct) =>
                {
                    var outboxService = sp.GetRequiredService<IPaymentEmailOutboxService>();
                    int processed = await outboxService.DispatchDueAsync(20, ct);
                    if (processed >= 20) anyFullBatch = true;
                }, stoppingToken);

                // If any tenant processed a full batch, drain again immediately without waiting
                if (anyFullBatch)
                    continue;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error occurred in FeePaymentEmailDispatcherWorker polling loop.");
            }

            await _signal.WaitAsync(TimeSpan.FromSeconds(15), stoppingToken);
        }
    }
}
