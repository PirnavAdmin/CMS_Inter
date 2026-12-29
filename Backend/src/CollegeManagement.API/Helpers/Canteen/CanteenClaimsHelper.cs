using System.Security.Claims;
using CollegeManagement.API.Data;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Helpers.Canteen
{
    public static class CanteenClaimsHelper
    {
        public static int ResolveUserId(this ClaimsPrincipal? user)
        {
            var claim = user?.FindFirst(ClaimTypes.NameIdentifier)?.Value
                        ?? user?.FindFirst("sub")?.Value
                        ?? user?.FindFirst("UserId")?.Value;

            return int.TryParse(claim, out var id) ? id : 0;
        }

        public static string ResolveUserName(this ClaimsPrincipal? user)
        {
            return user?.FindFirst(ClaimTypes.Name)?.Value
                   ?? user?.FindFirst("unique_name")?.Value
                   ?? user?.FindFirst("FullName")?.Value
                   ?? user?.FindFirst(ClaimTypes.Email)?.Value
                   ?? "System";
        }

        public static string ResolveUserRole(this ClaimsPrincipal? user)
        {
            return user?.FindFirst(ClaimTypes.Role)?.Value
                   ?? user?.FindFirst("role")?.Value
                   ?? "Student";
        }

        public static int ResolveCollegeId(this ClaimsPrincipal? user, HttpRequest? request = null)
        {
            return CampusContextResolver.ResolveCollegeId(user, request) ?? 1;
        }

        public static int ResolveCampusId(this ClaimsPrincipal? user, HttpRequest? request = null, int? explicitCampusId = null)
        {
            var cid = CampusContextResolver.ResolveCampusId(user, request, explicitCampusId);
            if (cid.HasValue && cid.Value > 0 && cid.Value != 999999999)
                return cid.Value;
            return 1;
        }

        public static int? ResolveOutletId(this ClaimsPrincipal? user)
        {
            var claim = user?.FindFirst("OutletId")?.Value
                        ?? user?.FindFirst("outlet_id")?.Value
                        ?? user?.FindFirst("Outlet")?.Value;

            return int.TryParse(claim, out var outletId) && outletId > 0 ? outletId : null;
        }

        public static int? ResolveAcademicYearId(this ClaimsPrincipal? user, HttpRequest? request = null)
        {
            if (request?.Headers.TryGetValue("X-AcademicYear-Id", out var headerVal) == true &&
                int.TryParse(headerVal.FirstOrDefault(), out var headerAyId) && headerAyId > 0)
            {
                return headerAyId;
            }

            if (request?.Query.TryGetValue("academicYearId", out var queryVal) == true &&
                int.TryParse(queryVal.FirstOrDefault(), out var queryAyId) && queryAyId > 0)
            {
                return queryAyId;
            }

            var claim = user?.FindFirst("AcademicYearId")?.Value
                        ?? user?.FindFirst("academic_year_id")?.Value;
            return int.TryParse(claim, out var claimAyId) && claimAyId > 0 ? claimAyId : null;
        }

        public static async Task<(DateTime Start, DateTime End)?> ResolveAcademicYearWindowAsync(
            AppDbContext dbContext,
            ClaimsPrincipal? user,
            HttpRequest? request = null)
        {
            var academicYearId = user.ResolveAcademicYearId(request);
            if (!academicYearId.HasValue || academicYearId.Value <= 0)
            {
                return null;
            }

            var ay = await dbContext.AcademicYears
                .AsNoTracking()
                .Where(a => a.AcademicYearId == academicYearId.Value)
                .Select(a => new { a.StartDate, a.EndDate })
                .FirstOrDefaultAsync();

            if (ay == null)
            {
                return null;
            }

            return (ay.StartDate.ToDateTime(TimeOnly.MinValue), ay.EndDate.ToDateTime(TimeOnly.MaxValue));
        }

        public static IReadOnlyList<string> ResolveUserRoles(this ClaimsPrincipal? user)
        {
            if (user == null) return Array.Empty<string>();

            var roles = user.FindAll(ClaimTypes.Role)
                .Concat(user.FindAll("role"))
                .Select(c => c.Value?.Trim())
                .Where(v => !string.IsNullOrWhiteSpace(v))
                .Select(v => v!)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            return roles;
        }

        public static bool IsCanteenAdminRole(this ClaimsPrincipal? user)
        {
            var roles = user.ResolveUserRoles();
            return roles.Any(role =>
                role.Contains("Admin", StringComparison.OrdinalIgnoreCase) ||
                role.Contains("Manager", StringComparison.OrdinalIgnoreCase) ||
                role.Contains("Principal", StringComparison.OrdinalIgnoreCase));
        }

        public static bool IsCanteenPrivilegedRole(this ClaimsPrincipal? user)
        {
            if (user.IsCanteenAdminRole()) return true;

            var roles = user.ResolveUserRoles();
            return roles.Any(role =>
                role.Contains("Cashier", StringComparison.OrdinalIgnoreCase) ||
                role.Contains("Chef", StringComparison.OrdinalIgnoreCase) ||
                role.Contains("Canteen", StringComparison.OrdinalIgnoreCase));
        }

        public static bool IsOutletRestrictedRole(this ClaimsPrincipal? user)
        {
            var roles = user.ResolveUserRoles();
            if (roles.Count == 0) return false;

            if (user.IsCanteenAdminRole())
            {
                return false;
            }

            return roles.Any(role =>
                role.Contains("Cashier", StringComparison.OrdinalIgnoreCase) ||
                role.Contains("Chef", StringComparison.OrdinalIgnoreCase) ||
                role.Contains("Canteen Staff", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(role.Trim(), "Staff", StringComparison.OrdinalIgnoreCase));
        }

        public static async Task<(int? OutletId, IActionResult? ErrorResult)> ResolveEffectiveOutletAsync(
            AppDbContext dbContext,
            ClaimsPrincipal? user,
            int campusId,
            int? requestedOutletId = null,
            string unassignedMessage = "No canteen assigned yet. Please contact an administrator.",
            bool validateCampusOwnership = false)
        {
            if (user.IsOutletRestrictedRole())
            {
                var liveOutletId = await ResolveLiveAssignedOutletIdAsync(dbContext, user, campusId);
                if (!liveOutletId.HasValue || liveOutletId.Value <= 0)
                {
                    return (null, CanteenControllerResults.Forbidden(unassignedMessage));
                }
                return (liveOutletId.Value, null);
            }

            if (validateCampusOwnership && requestedOutletId.HasValue && requestedOutletId.Value > 0)
            {
                var belongsToCampus = await dbContext.CanteenOutlets
                    .AsNoTracking()
                    .AnyAsync(o => o.OutletId == requestedOutletId.Value && o.CampusId == campusId);
                if (!belongsToCampus)
                {
                    return (null, CanteenControllerResults.Forbidden("You are not authorized to access the specified outlet."));
                }
            }

            return (requestedOutletId, null);
        }

        public static async Task<(int? LiveOutletId, IActionResult? ErrorResult)> EnsureRestrictedOutletMatchAsync(
            AppDbContext dbContext,
            ClaimsPrincipal? user,
            int campusId,
            int? targetOutletId,
            string forbiddenMessage,
            string unassignedMessage = "No canteen assigned yet. Please contact an administrator.")
        {
            if (!user.IsOutletRestrictedRole())
            {
                return (null, null);
            }

            var liveOutletId = await ResolveLiveAssignedOutletIdAsync(dbContext, user, campusId);
            if (!liveOutletId.HasValue || liveOutletId.Value <= 0)
            {
                return (null, CanteenControllerResults.Forbidden(unassignedMessage));
            }

            if (targetOutletId.HasValue && targetOutletId.Value != liveOutletId.Value)
            {
                return (liveOutletId.Value, CanteenControllerResults.Forbidden(forbiddenMessage));
            }

            return (liveOutletId.Value, null);
        }

        public static async Task<int?> ResolveLiveAssignedOutletIdAsync(
            AppDbContext dbContext,
            ClaimsPrincipal? user,
            int campusId)
        {
            var userId = user.ResolveUserId();
            if (userId > 0)
            {
                var assignedOutletId = await (
                    from a in dbContext.CanteenStaffAssignments.AsNoTracking()
                    join o in dbContext.CanteenOutlets.AsNoTracking() on a.OutletId equals o.OutletId
                    where a.UserId == userId && a.IsActive && o.Code != "WH-01" && (campusId <= 0 || o.CampusId == campusId)
                    orderby (a.UpdatedAt ?? a.AssignedAt) descending
                    select (int?)o.OutletId
                ).FirstOrDefaultAsync();

                if (assignedOutletId.HasValue && assignedOutletId.Value > 0)
                {
                    return assignedOutletId.Value;
                }
            }

            return null;
        }
    }
}
