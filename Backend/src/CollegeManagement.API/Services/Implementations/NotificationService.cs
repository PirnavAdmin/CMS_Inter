using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Notification;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Hubs;
using CollegeManagement.API.Models;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Primitives;

namespace CollegeManagement.API.Services.Implementations
{
    public class NotificationService : INotificationService
    {
        private static readonly ConcurrentDictionary<int, CancellationTokenSource> UserCacheTokens = new();
        private static long GlobalCacheEpoch = 0;

        private readonly INotificationRepository _notificationRepo;
        private readonly AppDbContext _context;
        private readonly IHubContext<NotificationHub> _hubContext;
        private readonly IDistributedCache _cache;
        private readonly ILogger<NotificationService> _logger;
        private readonly IHttpContextAccessor? _httpContextAccessor;
        private readonly ITenantContext? _tenantContext;

        private sealed class CachedNotificationList
        {
            public List<NotificationDto> Items { get; set; } = new();
            public int TotalCount { get; set; }
            public int UnreadCount { get; set; }
        }

        private sealed class CachedHistoryList
        {
            public List<NotificationDto> Items { get; set; } = new();
            public int UnreadCount { get; set; }
        }

        private const string GlobalEpochDistributedKey = "notif:global:epoch";
        private static string UserVerDistributedKey(int userId) => $"notif:user:ver:{userId}";
        private static readonly DistributedCacheEntryOptions NotificationCacheOptions = new()
        {
            AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(2)
        };
        private static readonly DistributedCacheEntryOptions VersionMarkerCacheOptions = new()
        {
            AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(12)
        };

        public NotificationService(
            INotificationRepository notificationRepo,
            AppDbContext context,
            IHubContext<NotificationHub> hubContext,
            IDistributedCache cache,
            ILogger<NotificationService> logger,
            IHttpContextAccessor? httpContextAccessor = null,
            ITenantContext? tenantContext = null)
        {
            _notificationRepo = notificationRepo;
            _context = context;
            _hubContext = hubContext;
            _cache = cache;
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _tenantContext = tenantContext;
        }

        private int ResolveCollegeScopeId() =>
            _tenantContext?.CollegeId
            ?? (_httpContextAccessor?.HttpContext?.RequestServices.GetService(typeof(ITenantContext)) as ITenantContext)?.CollegeId
            ?? 0;

        private string UserSignalRGroup(int userId)
        {
            int cid = ResolveCollegeScopeId();
            return cid > 0 ? $"College_{cid}_User_{userId}" : $"User_{userId}";
        }

        private string StaffSignalRGroup(int staffId)
        {
            int cid = ResolveCollegeScopeId();
            return cid > 0 ? $"College_{cid}_Staff_{staffId}" : $"Staff_{staffId}";
        }

        private static IChangeToken GetUserChangeToken(int userId)
        {
            var cts = UserCacheTokens.GetOrAdd(userId, _ => new CancellationTokenSource());
            return new CancellationChangeToken(cts.Token);
        }

        public static void InvalidateUserCache(int userId)
        {
            if (UserCacheTokens.TryRemove(userId, out var oldCts))
            {
                try
                {
                    oldCts.Cancel();
                    oldCts.Dispose();
                }
                catch
                {
                    // Ignore cancellation errors during invalidation
                }
            }
        }

        public static void InvalidateAllUserCaches()
        {
            Interlocked.Increment(ref GlobalCacheEpoch);
            foreach (var uid in UserCacheTokens.Keys.ToList())
            {
                InvalidateUserCache(uid);
            }
        }

        public static async Task InvalidateUserCacheAsync(IDistributedCache? cache, int userId)
        {
            InvalidateUserCache(userId);
            if (cache == null) return;
            try
            {
                var nextVer = Guid.NewGuid().ToString("N")[..12];
                await cache.SetStringAsync(UserVerDistributedKey(userId), nextVer, VersionMarkerCacheOptions);
            }
            catch { }
        }

        public static async Task InvalidateAllUserCachesAsync(IDistributedCache? cache)
        {
            InvalidateAllUserCaches();
            if (cache == null) return;
            try
            {
                await cache.SetStringAsync(GlobalEpochDistributedKey, DateTime.UtcNow.Ticks.ToString(), VersionMarkerCacheOptions);
            }
            catch { }
        }

        private async Task<string> BuildDistributedCacheKeyAsync(string kind, int userId, string suffix)
        {
            string globalVer = Volatile.Read(ref GlobalCacheEpoch).ToString();
            string userVer = "0";
            try
            {
                var g = await _cache.GetStringAsync(GlobalEpochDistributedKey);
                if (!string.IsNullOrEmpty(g)) globalVer = g;
                var u = await _cache.GetStringAsync(UserVerDistributedKey(userId));
                if (!string.IsNullOrEmpty(u)) userVer = u;
            }
            catch { }
            int collegeScope = ResolveCollegeScopeId();
            return $"notif:t{collegeScope}:g{globalVer}:u{userId}:v{userVer}:{kind}:{suffix}";
        }

        private async Task<T?> TryGetCachedAsync<T>(string key)
        {
            try
            {
                var raw = await _cache.GetStringAsync(key);
                if (string.IsNullOrEmpty(raw)) return default;
                return JsonSerializer.Deserialize<T>(raw);
            }
            catch
            {
                return default;
            }
        }

        private async Task TrySetCachedAsync<T>(string key, T value)
        {
            try
            {
                var raw = JsonSerializer.Serialize(value);
                await _cache.SetStringAsync(key, raw, NotificationCacheOptions);
            }
            catch { }
        }

        public async Task<int> PublishEventNotificationsAsync(int eventId)
        {
            try
            {
                var calendarEvent = await _context.AcademicCalendarEvents
                    .AsNoTracking()
                    .FirstOrDefaultAsync(e => e.EventId == eventId && !e.IsDeleted);

                if (calendarEvent == null)
                {
                    _logger.LogWarning("PublishEventNotificationsAsync: Event #{EventId} not found or deleted.", eventId);
                    return 0;
                }

                _logger.LogInformation("PublishEventNotificationsAsync: Resolving audience for Event #{EventId} ('{Title}')", eventId, calendarEvent.Title);

                var targetUserIds = new HashSet<int>();
                var eventAudience = (calendarEvent.Audience ?? "Both").Trim().ToLowerInvariant();
                bool notifyStudentsAndParents = eventAudience is "" or "both" or "all" or "student";
                bool notifyStaff = eventAudience is "" or "both" or "all" or "staff";

                if (notifyStudentsAndParents)
                {
                    // 1. Resolve Matching Students
                    var studentsQuery = _context.Students.AsNoTracking()
                        .Where(s => (s.CampusId != null || s.BoardId != null));

                    if (calendarEvent.BoardId > 0)
                        studentsQuery = studentsQuery.Where(s => s.BoardId == calendarEvent.BoardId);

                    if (calendarEvent.AcademicYearId > 0)
                        studentsQuery = studentsQuery.Where(s => s.AcademicYearId == calendarEvent.AcademicYearId);

                    if (calendarEvent.CampusId.HasValue && calendarEvent.CampusId > 0)
                        studentsQuery = studentsQuery.Where(s => s.CampusId == calendarEvent.CampusId.Value);

                    if (calendarEvent.AcademicLevelId.HasValue && calendarEvent.AcademicLevelId > 0)
                        studentsQuery = studentsQuery.Where(s => s.AcademicLevelId == calendarEvent.AcademicLevelId.Value);

                    if (calendarEvent.GroupId.HasValue && calendarEvent.GroupId > 0)
                        studentsQuery = studentsQuery.Where(s => s.GroupId == calendarEvent.GroupId.Value);

                    if (calendarEvent.ProgramId.HasValue && calendarEvent.ProgramId > 0)
                        studentsQuery = studentsQuery.Where(s => s.ProgramId == calendarEvent.ProgramId.Value);

                    if (calendarEvent.SectionId.HasValue && calendarEvent.SectionId > 0)
                        studentsQuery = studentsQuery.Where(s => s.SectionId == calendarEvent.SectionId.Value);

                    var matchedStudentIds = await studentsQuery
                        .Select(s => s.StudentId)
                        .ToListAsync();

                    // 2. Add Student User Accounts
                    if (matchedStudentIds.Any())
                    {
                        var studentUserIds = await _context.Users.AsNoTracking()
                            .Where(u => u.IsActive && u.StudentId.HasValue && matchedStudentIds.Contains(u.StudentId.Value))
                            .Select(u => u.UserId)
                            .ToListAsync();

                        foreach (var uid in studentUserIds) targetUserIds.Add(uid);

                        // 3. Add Mapped Parent User Accounts via Stored Procedure
                        var conn = _context.Database.GetDbConnection();
                        if (conn.State != System.Data.ConnectionState.Open)
                        {
                            await conn.OpenAsync();
                        }
                        var activeParentUserIds = (await Dapper.SqlMapper.QueryAsync<int>(
                            conn,
                            "sp_GetParentUserIdsForStudents",
                            new { p_StudentIds = string.Join(",", matchedStudentIds) },
                            commandType: System.Data.CommandType.StoredProcedure)).ToList();

                        foreach (var uid in activeParentUserIds) targetUserIds.Add(uid);
                    }
                }

                if (notifyStaff)
                {
                    // 4. Resolve Matching Staff filtered by StaffType ('All Staff', 'Teaching Staff', 'Non-Teaching Staff')
                    var staffIdQuery = _context.Staffs.AsNoTracking().Where(s => s.Status == "Active");
                    var staffTypeNorm = (calendarEvent.StaffType ?? "All Staff").Trim().ToLowerInvariant();
                    if (staffTypeNorm is "teaching" or "teaching staff")
                    {
                        staffIdQuery = staffIdQuery.Where(s => s.StaffType == "Teaching");
                    }
                    else if (staffTypeNorm is "non-teaching" or "nonteaching" or "non-teaching staff" or "nonteaching staff")
                    {
                        staffIdQuery = staffIdQuery.Where(s => s.StaffType == "Non-Teaching");
                    }

                    if (calendarEvent.CampusId.HasValue && calendarEvent.CampusId > 0)
                    {
                        var staffInCampus = _context.StaffCampusAssignments.AsNoTracking()
                            .Where(a => a.CampusId == calendarEvent.CampusId.Value)
                            .Select(a => a.StaffId);

                        staffIdQuery = staffIdQuery.Where(s => s.CampusId == calendarEvent.CampusId.Value || staffInCampus.Contains(s.StaffId));
                    }

                    if (calendarEvent.BoardId > 0)
                    {
                        var staffInBoard = _context.StaffBoardAssignments.AsNoTracking()
                            .Where(b => b.BoardId == calendarEvent.BoardId)
                            .Select(b => b.StaffId);

                        // Non-Teaching staff generally do not hold board assignments; keep them included when campus matches
                        staffIdQuery = staffIdQuery.Where(s =>
                            s.StaffType == "Non-Teaching"
                            || s.BoardId == calendarEvent.BoardId
                            || staffInBoard.Contains(s.StaffId));
                    }

                    var matchedStaffIds = await staffIdQuery.Select(s => s.StaffId).ToListAsync();

                    if (matchedStaffIds.Any())
                    {
                        var staffUserIds = await _context.Users.AsNoTracking()
                            .Where(u => u.IsActive && u.StaffId.HasValue && matchedStaffIds.Contains(u.StaffId.Value))
                            .Select(u => u.UserId)
                            .ToListAsync();

                        foreach (var uid in staffUserIds) targetUserIds.Add(uid);
                    }
                }

                // Also notify active Admins scoped to the same college
                int? eventCollegeId = null;
                if (calendarEvent.CampusId.HasValue && calendarEvent.CampusId > 0 && calendarEvent.CampusId.Value != 999999999)
                {
                    eventCollegeId = await GetCampusCollegeIdAsync(calendarEvent.CampusId.Value);
                }

                if (!eventCollegeId.HasValue && calendarEvent.CreatedBy > 0)
                {
                    eventCollegeId = await _context.Users.AsNoTracking()
                        .Where(u => u.UserId == calendarEvent.CreatedBy)
                        .Select(u => u.CollegeId)
                        .FirstOrDefaultAsync();
                }

                var adminQuery = _context.Users.AsNoTracking()
                    .Where(u => u.IsActive && (u.AdminId.HasValue || (u.Role != null && u.Role.RoleName.ToLower().Contains("admin"))));

                if (eventCollegeId.HasValue && eventCollegeId.Value > 0)
                {
                    int targetCollege = eventCollegeId.Value;
                    adminQuery = targetCollege == 1
                        ? adminQuery.Where(u => u.CollegeId == 1 || !u.CollegeId.HasValue)
                        : adminQuery.Where(u => u.CollegeId == targetCollege);
                }
                else
                {
                    adminQuery = adminQuery.Where(u => false);
                }

                var adminUserIds = await adminQuery
                    .Select(u => u.UserId)
                    .ToListAsync();
                foreach (var uid in adminUserIds) targetUserIds.Add(uid);

                if (!targetUserIds.Any())
                {
                    _logger.LogInformation("PublishEventNotificationsAsync: No active users matched scope for event #{EventId}", eventId);
                    return 0;
                }

                var dateRangeStr = calendarEvent.StartDate.Date == calendarEvent.EndDate.Date
                    ? calendarEvent.StartDate.ToString("dd MMM yyyy")
                    : $"{calendarEvent.StartDate:dd MMM yyyy} to {calendarEvent.EndDate:dd MMM yyyy}";

                var locationStr = !string.IsNullOrWhiteSpace(calendarEvent.Location) ? $" at {calendarEvent.Location}" : "";
                var timeStr = !calendarEvent.IsAllDay && !string.IsNullOrWhiteSpace(calendarEvent.StartTime) ? $" ({calendarEvent.StartTime})" : "";

                var title = $"Academic Calendar: {calendarEvent.Title}";
                var message = $"{calendarEvent.EventType} has been scheduled for {dateRangeStr}{timeStr}{locationStr}.";

                int insertedCount = await SendToUsersAsync(
                    targetUserIds,
                    title,
                    message,
                    "AcademicCalendar",
                    calendarEvent.EventId,
                    "/dashboard/academic-calendar");

                _logger.LogInformation("PublishEventNotificationsAsync: Created {Count} notifications for Event #{EventId}", insertedCount, eventId);

                if (eventCollegeId.HasValue && eventCollegeId.Value > 0)
                {
                    await _hubContext.Clients.Group($"College_{eventCollegeId.Value}").SendAsync("AcademicCalendarEventPublished", new
                    {
                        eventId = calendarEvent.EventId,
                        title = calendarEvent.Title,
                        eventType = calendarEvent.EventType,
                        startDate = calendarEvent.StartDate,
                        endDate = calendarEvent.EndDate
                    });
                }

                return insertedCount;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "PublishEventNotificationsAsync failed for Event #{EventId}", eventId);
                return 0;
            }
        }

        private static NotificationDto MapToDto(Notification n) => new NotificationDto
        {
            NotificationId = n.NotificationId,
            UserId = n.UserId,
            Title = n.Title,
            Message = n.Message,
            Type = n.Type,
            ReferenceId = n.ReferenceId,
            ActionUrl = n.ActionUrl,
            GroupKey = !string.IsNullOrWhiteSpace(n.GroupKey)
                ? n.GroupKey
                : NotificationGroupingHelper.ResolveGroupKey(n.Type, n.Title, n.ActionUrl),
            GroupCount = 1,
            IsRead = n.IsRead,
            ReadAt = n.ReadAt.HasValue ? DateTime.SpecifyKind(n.ReadAt.Value, DateTimeKind.Utc) : null,
            CreatedAt = DateTime.SpecifyKind(n.CreatedAt, DateTimeKind.Utc)
        };

        public async Task<(List<NotificationDto> Items, int TotalCount, int UnreadCount)> GetUserNotificationsAsync(
            int userId, int page = 1, int pageSize = 20, bool? unreadOnly = null)
        {
            bool activeOnly = unreadOnly ?? true;
            string filterTag = activeOnly ? "active" : "all";
            string key = await BuildDistributedCacheKeyAsync("list", userId, $"{filterTag}:{page}:{pageSize}");

            var cached = await TryGetCachedAsync<CachedNotificationList>(key);
            if (cached != null)
            {
                return (cached.Items, cached.TotalCount, cached.UnreadCount);
            }

            if (activeOnly)
            {
                var rawUnread = await _notificationRepo.GetActiveUnreadNotificationsAsync(userId);
                var groupedAll = NotificationGroupingHelper.AggregateActiveUnread(rawUnread, MapToDto);
                int p = page > 0 ? page : 1;
                int ps = Math.Clamp(pageSize > 0 ? pageSize : 20, 1, 100);
                var paged = groupedAll.Skip((p - 1) * ps).Take(ps).ToList();
                int totalGrouped = groupedAll.Count;
                await TrySetCachedAsync(key, new CachedNotificationList { Items = paged, TotalCount = totalGrouped, UnreadCount = totalGrouped });
                return (paged, totalGrouped, totalGrouped);
            }

            var (items, totalCount, unreadCount) = await _notificationRepo.GetUserNotificationsAsync(userId, page, pageSize, unreadOnly);
            var dtoList = items.Select(MapToDto).ToList();
            await TrySetCachedAsync(key, new CachedNotificationList { Items = dtoList, TotalCount = totalCount, UnreadCount = unreadCount });
            return (dtoList, totalCount, unreadCount);
        }

        public async Task<(List<NotificationDto> Items, int UnreadCount)> GetUserNotificationHistoryAsync(
            int userId, int limit = 10)
        {
            int clampedLimit = Math.Clamp(limit, 1, 10);
            string key = await BuildDistributedCacheKeyAsync("history", userId, $"{clampedLimit}");

            var cached = await TryGetCachedAsync<CachedHistoryList>(key);
            if (cached != null)
            {
                return (cached.Items, cached.UnreadCount);
            }

            var (items, unreadCount) = await _notificationRepo.GetLatestNotificationHistoryAsync(userId, clampedLimit);
            var dtoList = items.Select(MapToDto).ToList();
            await TrySetCachedAsync(key, new CachedHistoryList { Items = dtoList, UnreadCount = unreadCount });
            return (dtoList, unreadCount);
        }

        public async Task<int> GetUnreadCountAsync(int userId)
        {
            string key = await BuildDistributedCacheKeyAsync("unread", userId, "cnt");
            try
            {
                var cachedRaw = await _cache.GetStringAsync(key);
                if (!string.IsNullOrEmpty(cachedRaw) && int.TryParse(cachedRaw, out int cachedCount))
                {
                    return cachedCount;
                }
            }
            catch { }

            int count = await _notificationRepo.GetUnreadCountAsync(userId);
            try { await _cache.SetStringAsync(key, count.ToString(), NotificationCacheOptions); } catch { }
            return count;
        }

        public async Task<bool> MarkAsReadAsync(int notificationId, int userId)
        {
            var (updated, groupKey, markedIds) = await _notificationRepo.MarkNotificationOrGroupAsReadAsync(notificationId, userId);
            if (updated)
            {
                await InvalidateUserCacheAsync(_cache, userId);
                try
                {
                    int unreadCount = await _notificationRepo.GetUnreadCountAsync(userId);
                    try { await _cache.SetStringAsync(await BuildDistributedCacheKeyAsync("unread", userId, "cnt"), unreadCount.ToString(), NotificationCacheOptions); } catch { }
                    await _hubContext.Clients.Group(UserSignalRGroup(userId)).SendAsync("NotificationRead", new
                    {
                        notificationId,
                        notificationIds = markedIds,
                        groupKey,
                        userId,
                        unreadCount,
                        readAt = DateTime.UtcNow
                    });
                }
                catch
                {
                    // Non-blocking SignalR cross-tab sync
                }
            }
            return updated;
        }

        public async Task<bool> MarkGroupAsReadAsync(string groupKey, int userId)
        {
            var (updated, markedIds) = await _notificationRepo.MarkGroupAsReadAsync(groupKey, userId);
            if (updated)
            {
                await InvalidateUserCacheAsync(_cache, userId);
                try
                {
                    int unreadCount = await _notificationRepo.GetUnreadCountAsync(userId);
                    try { await _cache.SetStringAsync(await BuildDistributedCacheKeyAsync("unread", userId, "cnt"), unreadCount.ToString(), NotificationCacheOptions); } catch { }
                    await _hubContext.Clients.Group(UserSignalRGroup(userId)).SendAsync("NotificationRead", new
                    {
                        notificationId = markedIds.FirstOrDefault(),
                        notificationIds = markedIds,
                        groupKey,
                        userId,
                        unreadCount,
                        readAt = DateTime.UtcNow
                    });
                }
                catch
                {
                    // Non-blocking SignalR cross-tab sync
                }
            }
            return updated;
        }

        public async Task<bool> MarkAllAsReadAsync(int userId)
        {
            bool updated = await _notificationRepo.MarkAllAsReadAsync(userId);
            if (updated)
            {
                await InvalidateUserCacheAsync(_cache, userId);
                try
                {
                    try { await _cache.SetStringAsync(await BuildDistributedCacheKeyAsync("unread", userId, "cnt"), "0", NotificationCacheOptions); } catch { }
                    await _hubContext.Clients.Group(UserSignalRGroup(userId)).SendAsync("AllNotificationsRead", new
                    {
                        userId,
                        unreadCount = 0,
                        readAt = DateTime.UtcNow
                    });
                }
                catch
                {
                    // Non-blocking SignalR cross-tab sync
                }
            }
            return updated;
        }

        private async Task<NotificationDto> BuildRealtimeGroupedDtoAsync(Notification latestRow)
        {
            string groupKey = !string.IsNullOrWhiteSpace(latestRow.GroupKey)
                ? latestRow.GroupKey
                : NotificationGroupingHelper.ResolveGroupKey(latestRow.Type, latestRow.Title, latestRow.ActionUrl);

            var groupItems = await _notificationRepo.GetActiveUnreadByGroupKeyAsync(latestRow.UserId, groupKey);
            if (!groupItems.Any(x => x.NotificationId == latestRow.NotificationId))
            {
                groupItems.Insert(0, latestRow);
            }

            var dto = NotificationGroupingHelper.BuildGroupedDto(groupKey, groupItems, MapToDto);
            dto.UnreadCount = await _notificationRepo.GetUnreadCountAsync(latestRow.UserId);
            return dto;
        }

        public async Task<NotificationDto> SendToUserAsync(
            int userId, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null)
        {
            string groupKey = NotificationGroupingHelper.ResolveGroupKey(type, title, actionUrl);
            var notification = new Notification
            {
                UserId = userId,
                Title = title,
                Message = message,
                Type = type,
                ReferenceId = referenceId,
                ActionUrl = actionUrl,
                GroupKey = groupKey,
                IsRead = false,
                CreatedAt = DateTime.UtcNow
            };

            var created = await _notificationRepo.CreateNotificationAsync(notification);
            await InvalidateUserCacheAsync(_cache, userId);

            var dto = await BuildRealtimeGroupedDtoAsync(created);

            try
            {
                await _hubContext.Clients.Group(UserSignalRGroup(userId)).SendAsync("ReceiveNotification", dto);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to broadcast notification to User_{UserId}", userId);
            }

            return dto;
        }

        public async Task<int> SendToUsersAsync(
            IEnumerable<int> userIds, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null, int? collegeId = null, int? campusId = null)
        {
            var distinctIds = userIds.Distinct().ToList();
            if (!distinctIds.Any()) return 0;

            var now = DateTime.UtcNow;
            string groupKey = NotificationGroupingHelper.ResolveGroupKey(type, title, actionUrl);
            var notifications = distinctIds.Select(uid => new Notification
            {
                UserId = uid,
                Title = title,
                Message = message,
                Type = type,
                ReferenceId = referenceId,
                ActionUrl = actionUrl,
                GroupKey = groupKey,
                IsRead = false,
                CreatedAt = now,
                CollegeId = collegeId ?? 1,
                CampusId = campusId
            }).ToList();

            int count = await _notificationRepo.CreateBatchNotificationsAsync(notifications);

            foreach (var notif in notifications)
            {
                await InvalidateUserCacheAsync(_cache, notif.UserId);
                try
                {
                    var groupedDto = await BuildRealtimeGroupedDtoAsync(notif);
                    await _hubContext.Clients.Group(UserSignalRGroup(notif.UserId)).SendAsync("ReceiveNotification", groupedDto);
                }
                catch { }
            }

            return count;
        }

        private async Task<int?> GetCampusCollegeIdAsync(int campusId)
        {
            var conn = _context.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open)
            {
                await conn.OpenAsync();
            }
            return await Dapper.SqlMapper.QueryFirstOrDefaultAsync<int?>(
                conn,
                "SELECT CollegeId FROM Campuses WHERE CampusId = @CampusId;",
                new { CampusId = campusId });
        }

        private async Task<List<int>> ResolveRoleUserIdsAsync(IEnumerable<string> roles, int? campusId, int? explicitCollegeId = null)
        {
            var rawRoles = (roles ?? Enumerable.Empty<string>())
                .Where(r => !string.IsNullOrWhiteSpace(r))
                .Select(r => r.Trim())
                .ToList();

            if (!rawRoles.Any()) return new List<int>();

            var canonicalTargets = rawRoles
                .Select(NotificationHub.NormalizeRoleKey)
                .Where(k => !string.IsNullOrEmpty(k))
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            // Treat generic "staff" alias safely as teaching faculty without leaking into Admin/SuperAdmin
            bool wantsGenericStaff = rawRoles.Any(r => string.Equals(r, "staff", StringComparison.OrdinalIgnoreCase));
            if (wantsGenericStaff)
            {
                canonicalTargets.Add("faculty");
            }

            bool wantsSuperAdmin = canonicalTargets.Contains("super_admin");
            bool wantsAdmin = canonicalTargets.Contains("admin");

            int? targetCollegeId = explicitCollegeId;
            if (!targetCollegeId.HasValue && campusId.HasValue && campusId.Value > 0 && campusId.Value != 999999999)
            {
                targetCollegeId = await GetCampusCollegeIdAsync(campusId.Value);
            }

            if (!targetCollegeId.HasValue)
            {
                var httpContext = _httpContextAccessor?.HttpContext;
                if (httpContext?.User != null)
                {
                    var collegeClaim = httpContext.User.FindFirst("CollegeId")?.Value
                                    ?? httpContext.User.FindFirst("collegeId")?.Value;
                    if (int.TryParse(collegeClaim, out int cid) && cid > 0)
                    {
                        targetCollegeId = cid;
                    }
                }
            }

            HashSet<int>? assignedStaffIdsForCampus = null;
            if (campusId.HasValue && campusId.Value > 0 && campusId.Value != 999999999)
            {
                try
                {
                    assignedStaffIdsForCampus = (await _context.StaffCampusAssignments.AsNoTracking()
                        .Where(a => a.CampusId == campusId.Value)
                        .Select(a => a.StaffId)
                        .ToListAsync())
                        .ToHashSet();
                }
                catch { }
            }

            var activeUsers = await _context.Users.AsNoTracking()
                .Where(u => u.IsActive)
                .Select(u => new
                {
                    u.UserId,
                    u.CollegeId,
                    RoleName = u.Role != null ? u.Role.RoleName : string.Empty,
                    StaffDesignation = u.Staff != null ? u.Staff.Designation : string.Empty,
                    u.AdminId,
                    u.StaffId,
                    StaffCampusId = u.Staff != null ? u.Staff.CampusId : null,
                    StudentCampusId = u.Student != null ? u.Student.CampusId : null
                })
                .ToListAsync();

            var result = new List<int>();

            foreach (var u in activeUsers)
            {
                var userRoleKey = NotificationHub.NormalizeRoleKey(u.RoleName);
                var desigRoleKey = string.IsNullOrEmpty(userRoleKey)
                    ? NotificationHub.NormalizeRoleKey(u.StaffDesignation)
                    : string.Empty;
                var effectiveRoleKey = !string.IsNullOrEmpty(userRoleKey) ? userRoleKey : desigRoleKey;

                bool isUserSuperAdmin = effectiveRoleKey == "super_admin";

                // Strict boundary: Super Admin only receives notifications explicitly addressed to Super Admin
                if (isUserSuperAdmin)
                {
                    if (wantsSuperAdmin)
                    {
                        result.Add(u.UserId);
                    }
                    continue;
                }

                // Non-Super-Admin users never match a Super Admin-only target
                bool roleMatched = canonicalTargets.Contains(effectiveRoleKey)
                    || (wantsAdmin && u.AdminId.HasValue && string.IsNullOrEmpty(userRoleKey));

                if (!roleMatched)
                {
                    continue;
                }

                // Enforce strict tenant (College) isolation
                int effectiveCollegeId = targetCollegeId.HasValue && targetCollegeId.Value > 0 ? targetCollegeId.Value : 1;
                bool sameCollege = effectiveCollegeId == 1
                    ? (u.CollegeId == 1 || !u.CollegeId.HasValue)
                    : (u.CollegeId == effectiveCollegeId);

                if (!sameCollege)
                {
                    continue;
                }

                // Enforce strict Campus isolation when campusId is specified
                if (campusId.HasValue && campusId.Value > 0 && campusId.Value != 999999999)
                {
                    bool hasAssignedCampus = u.StaffId.HasValue && assignedStaffIdsForCampus != null && assignedStaffIdsForCampus.Contains(u.StaffId.Value);
                    bool isCollegeWideAdmin = effectiveRoleKey == "admin" && !u.StaffCampusId.HasValue;
                    bool campusMatched =
                        u.StaffCampusId == campusId.Value ||
                        u.StudentCampusId == campusId.Value ||
                        hasAssignedCampus ||
                        isCollegeWideAdmin;

                    if (!campusMatched)
                    {
                        continue;
                    }
                }

                result.Add(u.UserId);
            }

            return result.Distinct().ToList();
        }

        public async Task<int> SendToRoleAsync(
            string role, int? campusId, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null, int? collegeId = null)
        {
            try
            {
                var userIds = await ResolveRoleUserIdsAsync(new[] { role }, campusId, collegeId);
                if (userIds.Any())
                {
                    return await SendToUsersAsync(userIds, title, message, type, referenceId, actionUrl, collegeId, campusId);
                }
                return 0;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "SendToRoleAsync failed for role {Role}", role);
                return 0;
            }
        }

        public async Task<int> SendToCampusAsync(
            int campusId, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null)
        {
            try
            {
                if (campusId <= 0 || campusId == 999999999)
                {
                    return 0;
                }

                var targetCollegeId = await GetCampusCollegeIdAsync(campusId);
                if (!targetCollegeId.HasValue || targetCollegeId.Value <= 0)
                {
                    _logger.LogWarning("SendToCampusAsync: Campus #{CampusId} has no associated college.", campusId);
                    return 0;
                }
                int resolvedCollege = targetCollegeId.Value;

                var query = _context.Users.AsNoTracking()
                    .Include(u => u.Role)
                    .Include(u => u.Staff)
                    .Include(u => u.Student)
                    .Where(u => u.IsActive &&
                        (u.Role == null || (u.Role.RoleName != "Super Admin" && u.Role.RoleName != "SuperAdmin")) && (
                        (u.Staff != null && u.Staff.CampusId == campusId) ||
                        (u.Student != null && u.Student.CampusId == campusId) ||
                        (((u.CollegeId == resolvedCollege) || (resolvedCollege == 1 && !u.CollegeId.HasValue)) &&
                         (u.AdminId.HasValue || (u.Role != null && u.Role.RoleName == "Admin")))));

                var userIds = await query.Select(u => u.UserId).Distinct().ToListAsync();
                if (userIds.Any())
                {
                    return await SendToUsersAsync(userIds, title, message, type, referenceId, actionUrl, resolvedCollege, campusId);
                }

                return 0;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "SendToCampusAsync failed for campus #{CampusId}", campusId);
                return 0;
            }
        }

        public async Task<int> SendGlobalAsync(
            string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null, int? collegeId = null)
        {
            try
            {
                int? targetCollegeId = collegeId;
                if (!targetCollegeId.HasValue)
                {
                    var httpContext = _httpContextAccessor?.HttpContext;
                    if (httpContext?.User != null && !httpContext.User.IsInRole("Super Admin"))
                    {
                        var collegeClaim = httpContext.User.FindFirst("CollegeId")?.Value 
                                        ?? httpContext.User.FindFirst("collegeId")?.Value;
                        if (int.TryParse(collegeClaim, out int cid) && cid > 0)
                        {
                            targetCollegeId = cid;
                        }
                    }
                }

                var query = _context.Users.AsNoTracking()
                    .Where(u => u.IsActive && (u.Role == null || (u.Role.RoleName != "Super Admin" && u.Role.RoleName != "SuperAdmin")));
                if (targetCollegeId.HasValue && targetCollegeId.Value > 0)
                {
                    int cid = targetCollegeId.Value;
                    query = cid == 1
                        ? query.Where(u => u.CollegeId == 1 || !u.CollegeId.HasValue)
                        : query.Where(u => u.CollegeId == cid);
                }

                var userIds = await query.Select(u => u.UserId).ToListAsync();
                if (userIds.Any())
                {
                    return await SendToUsersAsync(userIds, title, message, type, referenceId, actionUrl, targetCollegeId, null);
                }

                return 0;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "SendGlobalAsync failed");
                return 0;
            }
        }

        public async Task<int> SendToRolesAsync(
            IEnumerable<string> roles, int? campusId, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null, int? collegeId = null)
        {
            try
            {
                var distinctUserIds = await ResolveRoleUserIdsAsync(roles, campusId, collegeId);
                if (!distinctUserIds.Any()) return 0;
                return await SendToUsersAsync(distinctUserIds, title, message, type, referenceId, actionUrl, collegeId, campusId);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "SendToRolesAsync failed");
                return 0;
            }
        }

        public async Task<int> SendToStaffAsync(
            int staffId, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null)
        {
            try
            {
                var userIds = await _context.Users.AsNoTracking()
                    .Where(u => u.IsActive && u.StaffId == staffId)
                    .Select(u => u.UserId)
                    .ToListAsync();

                if (userIds.Any())
                {
                    return await SendToUsersAsync(userIds, title, message, type, referenceId, actionUrl);
                }

                try
                {
                    var payload = new
                    {
                        title,
                        message,
                        type,
                        referenceId,
                        actionUrl,
                        isRead = false,
                        createdAt = DateTime.UtcNow
                    };
                    await _hubContext.Clients.Group(StaffSignalRGroup(staffId)).SendAsync("ReceiveNotification", payload);
                }
                catch { }

                return userIds.Count;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "SendToStaffAsync failed for StaffId {StaffId}", staffId);
                return 0;
            }
        }

        public async Task<int> SendToStaffListAsync(
            IEnumerable<int> staffIds, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null)
        {
            try
            {
                var distinctStaffIds = staffIds.Distinct().ToList();
                if (!distinctStaffIds.Any()) return 0;

                var userIds = await _context.Users.AsNoTracking()
                    .Where(u => u.IsActive && u.StaffId.HasValue && distinctStaffIds.Contains(u.StaffId.Value))
                    .Select(u => u.UserId)
                    .ToListAsync();

                if (userIds.Any())
                {
                    return await SendToUsersAsync(userIds, title, message, type, referenceId, actionUrl);
                }

                return 0;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "SendToStaffListAsync failed");
                return 0;
            }
        }

        public async Task<int> SendToStudentAsync(
            int studentId, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null)
        {
            try
            {
                var userIds = await _context.Users.AsNoTracking()
                    .Where(u => u.IsActive && u.StudentId == studentId)
                    .Select(u => u.UserId)
                    .ToListAsync();

                if (userIds.Any())
                {
                    await SendToUsersAsync(userIds, title, message, type, referenceId, actionUrl);
                }

                return userIds.Count;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "SendToStudentAsync failed for StudentId {StudentId}", studentId);
                return 0;
            }
        }

        public async Task<int> SendToStudentsAsync(
            IEnumerable<int> studentIds, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null)
        {
            try
            {
                var distinct = studentIds.Distinct().ToList();
                if (!distinct.Any()) return 0;

                var userIds = await _context.Users.AsNoTracking()
                    .Where(u => u.IsActive && u.StudentId.HasValue && distinct.Contains(u.StudentId.Value))
                    .Select(u => u.UserId)
                    .ToListAsync();

                if (userIds.Any())
                {
                    await SendToUsersAsync(userIds, title, message, type, referenceId, actionUrl);
                }

                return userIds.Count;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "SendToStudentsAsync failed");
                return 0;
            }
        }

        public Task<int> SendToStudentParentsAsync(
            int studentId, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null)
        {
            if (studentId <= 0) return Task.FromResult(0);
            return SendToStudentsParentsAsync(new[] { studentId }, title, message, type, referenceId, actionUrl);
        }

        public async Task<int> SendToStudentsParentsAsync(
            IEnumerable<int> studentIds, string title, string message, string type = "General", int? referenceId = null, string? actionUrl = null)
        {
            try
            {
                var distinct = (studentIds ?? Enumerable.Empty<int>()).Where(id => id > 0).Distinct().ToList();
                if (!distinct.Any()) return 0;

                var conn = _context.Database.GetDbConnection();
                if (conn.State != System.Data.ConnectionState.Open)
                {
                    await conn.OpenAsync();
                }

                var parentUserIds = (await Dapper.SqlMapper.QueryAsync<int>(
                    conn,
                    "sp_GetParentUserIdsForStudents",
                    new { p_StudentIds = string.Join(",", distinct) },
                    commandType: System.Data.CommandType.StoredProcedure))
                    .Where(uid => uid > 0)
                    .Distinct()
                    .ToList();

                if (parentUserIds.Any())
                {
                    return await SendToUsersAsync(parentUserIds, title, message, type, referenceId, actionUrl);
                }

                return 0;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "SendToStudentsParentsAsync failed");
                return 0;
            }
        }
    }
}
