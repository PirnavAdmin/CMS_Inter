using System;
using System.Threading;
using Microsoft.Extensions.Caching.Memory;

namespace CollegeManagement.API.Helpers
{
    /// <summary>
    /// Shared cache keys and invalidation helpers for Roles, Permissions, and User Session Status.
    /// Ensures writers (RoleManagementService) and readers (Program.cs OnTokenValidated, RequirePermissionFilter)
    /// always use identical key formats.
    /// </summary>
    public static class RbacCacheKeys
    {
        private static readonly string PermissionVersionKey = "rbac:permissions_version";
        private static long _permissionVersion = 1;

        public static string UserActiveStatus(int collegeId, int userId)
            => $"user_active_status:{collegeId}:{userId}";

        public static string UserRoleId(int collegeId, int userId)
            => $"user_role_id:{collegeId}:{userId}";

        public static string CollegeActiveStatus(int collegeId)
            => $"college_active_status:{collegeId}";

        public static void InvalidateCollegeActiveStatus(IMemoryCache? cache, int collegeId)
        {
            if (cache == null || collegeId <= 0) return;
            cache.Remove(CollegeActiveStatus(collegeId));
            cache.Remove($"tenant_campuses_{collegeId}");
        }

        public static string PermissionCheck(int collegeId, int userId, string module, string action, long version, string? screenCode = null)
            => string.IsNullOrWhiteSpace(screenCode)
                ? $"rbac:perm:{version}:{collegeId}:{userId}:{module.Trim().ToLowerInvariant()}:{action.Trim().ToLowerInvariant()}"
                : $"rbac:perm:{version}:{collegeId}:{userId}:{module.Trim().ToLowerInvariant()}:{screenCode.Trim().ToLowerInvariant()}:{action.Trim().ToLowerInvariant()}";

        public static long GetPermissionVersion(IMemoryCache? cache)
        {
            if (cache != null && cache.TryGetValue(PermissionVersionKey, out long cached))
            {
                return cached;
            }
            return Interlocked.Read(ref _permissionVersion);
        }

        public static long BumpPermissionVersion(IMemoryCache? cache)
        {
            var next = Interlocked.Increment(ref _permissionVersion);
            cache?.Set(PermissionVersionKey, next);
            return next;
        }

        public static void SetUserActiveStatus(IMemoryCache? cache, int? collegeId, int userId, bool isActive, TimeSpan? ttl = null)
        {
            if (cache == null) return;
            var expiry = ttl ?? TimeSpan.FromSeconds(60);
            var cid = collegeId.GetValueOrDefault(0);
            cache.Set(UserActiveStatus(cid, userId), isActive, expiry);
            if (cid != 0)
            {
                // Also update fallback key in case token carried CollegeId=0
                cache.Set(UserActiveStatus(0, userId), isActive, expiry);
            }
        }

        public static void InvalidateUserSessionCache(IMemoryCache? cache, int? collegeId, int userId)
        {
            if (cache == null) return;
            var cid = collegeId.GetValueOrDefault(0);
            cache.Remove(UserActiveStatus(cid, userId));
            cache.Remove(UserActiveStatus(0, userId));
            cache.Remove(UserRoleId(cid, userId));
            cache.Remove(UserRoleId(0, userId));
            // Also clean up any legacy key format if present
            cache.Remove($"user_active_status:{userId}");
        }
    }
}
