using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Realtime;
using CollegeManagement.API.Hubs;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Services.Implementations
{
    public class RealtimeEventService : IRealtimeEventService
    {
        private readonly IHubContext<NotificationHub> _hubContext;
        private readonly ILogger<RealtimeEventService> _logger;
        private readonly IHttpContextAccessor? _httpContextAccessor;
        private readonly IServiceScopeFactory? _scopeFactory;

        private static readonly HashSet<string> PlatformSuperAdminModules = new(StringComparer.OrdinalIgnoreCase)
        {
            "Platform", "Colleges", "CollegeAdmins", "Subscriptions", "Plans", "Renewals", "LandingPage", "LandingConfig", "Modules", "SuperAdmin"
        };

        private static readonly Dictionary<string, string[]> ModuleTargetRoles = new(StringComparer.OrdinalIgnoreCase)
        {
            ["Certificates"] = new[] { "admin", "principal", "exam_cell" },
            ["Reimbursements"] = new[] { "admin", "principal", "accountant" },
            ["Leave"] = new[] { "admin", "principal" },
            ["Payroll"] = new[] { "admin", "principal", "accountant" },
            ["Fee"] = new[] { "admin", "principal", "accountant" },
            ["Admissions"] = new[] { "admin", "principal" },
            ["Marks"] = new[] { "admin", "principal", "exam_cell", "faculty" },
            ["Examinations"] = new[] { "admin", "principal", "exam_cell", "faculty", "student", "parent" },
            ["Results"] = new[] { "admin", "principal", "exam_cell", "student", "parent" },
            ["Promotions"] = new[] { "admin", "principal", "exam_cell" },
            ["Canteen"] = new[] { "admin", "canteen_admin", "canteen_chef", "canteen_staff", "cashier" },
            ["Hostel"] = new[] { "admin", "principal", "warden" },
            ["Transport"] = new[] { "admin", "principal", "transport_manager", "driver" },
            ["Inventory"] = new[] { "admin", "principal", "inventory_manager" },
            ["StaffAttendance"] = new[] { "admin", "principal" },
            ["Enquiries"] = new[] { "admin" },
        };

        public RealtimeEventService(
            IHubContext<NotificationHub> hubContext,
            ILogger<RealtimeEventService> logger,
            IHttpContextAccessor? httpContextAccessor = null,
            IServiceScopeFactory? scopeFactory = null)
        {
            _hubContext = hubContext;
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _scopeFactory = scopeFactory;
        }

        private int? ReadCallerCollegeId()
        {
            var claim = _httpContextAccessor?.HttpContext?.User?.FindFirst("CollegeId")?.Value
                        ?? _httpContextAccessor?.HttpContext?.User?.FindFirst("collegeId")?.Value;
            return int.TryParse(claim, out var cid) && cid > 0 ? cid : null;
        }

        private async Task<int?> ResolveCollegeIdAsync(DomainEventPayload payload)
        {
            if (payload.CollegeId.HasValue && payload.CollegeId.Value > 0)
            {
                return payload.CollegeId.Value;
            }

            if (payload.CampusId.HasValue && payload.CampusId.Value > 0 && _scopeFactory != null)
            {
                try
                {
                    using var scope = _scopeFactory.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                    var cid = await db.Campuses.AsNoTracking()
                        .Where(c => c.CampusId == payload.CampusId.Value)
                        .Select(c => (int?)c.CollegeId)
                        .FirstOrDefaultAsync();
                    if (cid.HasValue && cid.Value > 0)
                    {
                        return cid.Value;
                    }
                }
                catch { }
            }

            return ReadCallerCollegeId();
        }

        public async Task PublishDomainEventAsync(DomainEventPayload payload)
        {
            if (payload == null || string.IsNullOrWhiteSpace(payload.Module))
            {
                return;
            }

            try
            {
                var moduleKey = payload.Module.Trim();

                // Platform / SuperAdmin-only topics (including Landing Page platform leads when CampusId is absent)
                if (PlatformSuperAdminModules.Contains(moduleKey) ||
                    (string.Equals(moduleKey, "Enquiries", StringComparison.OrdinalIgnoreCase) && (!payload.CampusId.HasValue || payload.CampusId.Value <= 0)))
                {
                    await _hubContext.Clients.Group("Topic_superadmin")
                        .SendAsync("DomainDataChanged", payload);
                    return;
                }

                var groups = new List<string>();
                int? resolvedCollegeId = await ResolveCollegeIdAsync(payload);

                if (ModuleTargetRoles.TryGetValue(moduleKey, out var allowedRoles))
                {
                    foreach (var role in allowedRoles)
                    {
                        if (payload.CampusId.HasValue && payload.CampusId.Value > 0)
                        {
                            groups.Add($"Campus_{payload.CampusId.Value}_Role_{role}");
                        }
                        if (resolvedCollegeId.HasValue && resolvedCollegeId.Value > 0)
                        {
                            groups.Add($"College_{resolvedCollegeId.Value}_Role_{role}");
                        }
                    }
                }
                else
                {
                    // Tenant-scoped fallback (never broadcasts to Super Admin or other colleges)
                    if (payload.CampusId.HasValue && payload.CampusId.Value > 0)
                    {
                        groups.Add($"Campus_{payload.CampusId.Value}");
                    }
                    else if (resolvedCollegeId.HasValue && resolvedCollegeId.Value > 0)
                    {
                        groups.Add($"College_{resolvedCollegeId.Value}");
                    }
                }

                if (groups.Count > 0)
                {
                    await _hubContext.Clients.Groups(groups.Distinct().ToList())
                        .SendAsync("DomainDataChanged", payload);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to broadcast real-time domain event for module '{Module}'", payload.Module);
            }
        }

        public Task PublishDomainChangeAsync(string module, string action, int? campusId = null, string? entityId = null)
        {
            return PublishDomainEventAsync(new DomainEventPayload
            {
                Module = module,
                Action = action,
                CampusId = campusId,
                CollegeId = ReadCallerCollegeId(),
                EntityId = entityId
            });
        }
    }
}
