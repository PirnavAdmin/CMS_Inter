using System;
using System.Collections.Concurrent;
using System.Linq;
using System.Security.Claims;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Chatbot;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;

namespace CollegeManagement.API.Hubs;

[Authorize]
public class ChatbotHub : Hub
{
    private const int MaxMessageLength = 4000;
    private const int MaxRequestsPerMinute = 20;
    private static readonly Regex SafeSessionKeyRegex = new("^[A-Za-z0-9_-]{1,64}$", RegexOptions.Compiled);

    private sealed class UserRateBucket
    {
        public DateTime WindowStartUtc;
        public int Count;
    }

    // Mirrors HTTP ChatbotUserPolicy (20 req / 60s per authenticated UserId) so WebSocket callers cannot bypass throttling.
    private static readonly ConcurrentDictionary<string, UserRateBucket> HubRateBuckets = new(StringComparer.Ordinal);

    private readonly IServiceProvider _serviceProvider;
    private readonly ITenantContext _tenantContext;
    private readonly ITenantCatalogService _tenantCatalog;

    public ChatbotHub(
        IServiceProvider serviceProvider,
        ITenantContext tenantContext,
        ITenantCatalogService tenantCatalog)
    {
        _serviceProvider = serviceProvider;
        _tenantContext = tenantContext;
        _tenantCatalog = tenantCatalog;
    }

    /// <summary>
    /// Processes a chatbot message and streams progressive reply chunks back to the caller.
    /// </summary>
    public async Task StreamMessage(ChatMessageRequestDto request)
    {
        var user = Context.User;
        if (user?.Identity?.IsAuthenticated != true)
        {
            await Clients.Caller.SendAsync("StreamError", "Unauthorized");
            return;
        }

        var hasAttachments = request?.Attachments is { Count: > 0 };
        if (request == null || (string.IsNullOrWhiteSpace(request.Message) && !hasAttachments))
        {
            await Clients.Caller.SendAsync("StreamError", "Message cannot be empty.");
            return;
        }

        var trimmedMessage = (request.Message ?? string.Empty).Trim();
        if (trimmedMessage.Length > MaxMessageLength)
        {
            await Clients.Caller.SendAsync("StreamError", $"Message exceeds maximum length of {MaxMessageLength} characters.");
            return;
        }
        request.Message = trimmedMessage;

        if (!TryConsumeRateLimit(user))
        {
            await Clients.Caller.SendAsync("StreamError", "Too many chatbot requests. Please wait a moment and try again.");
            return;
        }

        var (ok, tenantError) = await ResolveHubTenantAsync(user, Context.ConnectionAborted);
        if (!ok)
        {
            await Clients.Caller.SendAsync("StreamError", tenantError ?? "Unable to resolve college tenant context.");
            return;
        }

        var rawSession = request.SessionId?.Trim() ?? string.Empty;
        var sessionKey = !string.IsNullOrWhiteSpace(rawSession) && SafeSessionKeyRegex.IsMatch(rawSession)
            ? rawSession
            : Guid.NewGuid().ToString("N");
        request.SessionId = sessionKey;

        // Resolve IChatbotService AFTER ITenantContext is populated for this Hub invocation scope
        var chatbotService = _serviceProvider.GetRequiredService<IChatbotService>();
        var response = await chatbotService.ProcessMessageAsync(
            request,
            user,
            Context.ConnectionAborted,
            async chunk =>
            {
                if (!string.IsNullOrEmpty(chunk))
                {
                    await Clients.Caller.SendAsync("ReceiveChunk", sessionKey, chunk, Context.ConnectionAborted);
                }
            });

        await Clients.Caller.SendAsync("StreamCompleted", response, Context.ConnectionAborted);
    }

    private static bool TryConsumeRateLimit(ClaimsPrincipal user)
    {
        var userKey = user.FindFirstValue(ClaimTypes.NameIdentifier)
                   ?? user.FindFirstValue("sub")
                   ?? user.FindFirstValue(ClaimTypes.Email);

        if (string.IsNullOrWhiteSpace(userKey))
        {
            return false;
        }

        var bucketKey = $"hub:{userKey}";
        var now = DateTime.UtcNow;
        var bucket = HubRateBuckets.GetOrAdd(bucketKey, _ => new UserRateBucket
        {
            WindowStartUtc = now,
            Count = 0
        });

        lock (bucket)
        {
            if (now - bucket.WindowStartUtc >= TimeSpan.FromMinutes(1))
            {
                bucket.WindowStartUtc = now;
                bucket.Count = 0;
            }

            if (bucket.Count >= MaxRequestsPerMinute)
            {
                return false;
            }

            bucket.Count++;
            return true;
        }
    }

    private async Task<(bool Ok, string? Error)> ResolveHubTenantAsync(ClaimsPrincipal user, CancellationToken ct)
    {
        if (_tenantContext.IsResolved || !_tenantCatalog.IsMultiTenancyEnabled)
        {
            return (true, null);
        }

        if (!await _tenantCatalog.IsMasterCatalogAvailableAsync(ct))
        {
            return (true, null);
        }

        var roleVal = user.FindFirst(ClaimTypes.Role)?.Value ?? user.FindFirst("role")?.Value;
        var isSuperAdmin = string.Equals(roleVal, "SuperAdmin", StringComparison.OrdinalIgnoreCase)
                        || string.Equals(roleVal, "Super Admin", StringComparison.OrdinalIgnoreCase);

        if (isSuperAdmin)
        {
            int? targetCollegeId = null;
            var httpCtx = Context.GetHttpContext();
            var rawCollege = httpCtx?.Request.Headers["X-College-Id"].FirstOrDefault()
                          ?? httpCtx?.Request.Query["collegeId"].FirstOrDefault();
            if (int.TryParse(rawCollege, out var parsed) && parsed > 0)
            {
                targetCollegeId = parsed;
                var targetTenant = await _tenantCatalog.GetTenantByCollegeIdAsync(parsed, ct);
                if (targetTenant != null)
                {
                    _tenantContext.SetTenant(targetTenant.CollegeId, targetTenant.CollegeCode, targetTenant.DatabaseName, targetTenant.ConnectionString);
                }
            }

            _tenantContext.SetSuperAdmin(targetCollegeId);
            return (true, null);
        }

        var collegeClaim = user.FindFirst("CollegeId")?.Value ?? user.FindFirst("collegeId")?.Value;
        if (int.TryParse(collegeClaim, out var jwtCollegeId) && jwtCollegeId > 0)
        {
            var tenant = await _tenantCatalog.GetTenantByCollegeIdAsync(jwtCollegeId, ct);
            if (tenant != null)
            {
                if (!tenant.IsActive)
                {
                    return (false, "Your college account is currently inactive or suspended.");
                }

                _tenantContext.SetTenant(tenant.CollegeId, tenant.CollegeCode, tenant.DatabaseName, tenant.ConnectionString);
                return (true, null);
            }

            if (!_tenantCatalog.AllowDefaultFallback)
            {
                return (false, "College tenant database is not provisioned.");
            }
        }

        return (true, null);
    }
}
