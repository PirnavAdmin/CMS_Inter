using System.Security.Claims;
using Microsoft.AspNetCore.Http;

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
    }
}
