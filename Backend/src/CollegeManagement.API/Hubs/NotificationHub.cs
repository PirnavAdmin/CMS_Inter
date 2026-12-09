using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Hubs
{
    [Authorize]
    public class NotificationHub : Hub
    {
        private readonly AppDbContext _db;

        public NotificationHub(AppDbContext db)
        {
            _db = db;
        }

        public static string NormalizeRoleKey(string? role)
        {
            var r = (role ?? string.Empty).Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(r)) return string.Empty;

            if (r is "super admin" or "superadmin" or "super_admin" or "super-admin" or "platform admin" or "platform_admin")
                return "super_admin";
            if (r is "canteen manager" or "canteenmanager" or "canteen_manager" or "canteen-manager")
                return "canteen_manager";
            if (r is "canteen admin" or "canteenadmin" or "canteen_admin" or "canteen-admin")
                return "canteen_admin";
            if (r is "canteen chef" or "canteenchef" or "canteen_chef" or "canteen-chef")
                return "canteen_chef";
            if (r is "canteen staff" or "canteenstaff" or "canteen_staff" or "canteen-staff")
                return "canteen_staff";
            if (r is "cashier")
                return "cashier";
            if (r is "admin" or "administrator" or "college admin" or "collegeadmin" or "college_admin")
                return "admin";
            if (r is "principal")
                return "principal";
            if (r is "dean")
                return "dean";
            if (r is "hod" or "head of department" or "head of department (hod)")
                return "hod";
            if (r is "faculty" or "teacher" or "teaching staff" or "teaching_staff" or "professor" or "assistant professor" or "associate professor")
                return "faculty";
            if (r is "accountant" or "accounts" or "finance")
                return "accountant";
            if (r is "examination cell" or "exam cell" or "examcell" or "exam_cell" or "exam-cell" or "examination incharge" or "examination_cell")
                return "exam_cell";
            if (r is "student")
                return "student";
            if (r is "parent")
                return "parent";
            if (r is "hostel warden" or "warden" or "hostel_warden" or "hostel-warden")
                return "warden";
            if (r is "transport manager" or "transportmanager" or "transport_manager" or "transport-manager")
                return "transport_manager";
            if (r is "driver" or "bus driver" or "bus_driver")
                return "driver";
            if (r is "attendant" or "bus attendant")
                return "attendant";
            if (r is "inventory manager" or "inventory" or "inventory_manager" or "inventory-manager")
                return "inventory_manager";
            if (r is "receptionist" or "non-teaching" or "non teaching" or "non_teaching" or "non-teaching staff" or "non_teaching_staff" or "office staff" or "admission staff" or "lab assistant")
                return "non_teaching";
            if (r is "librarian" or "library" or "library / librarian")
                return "librarian";
            if (r is "placement officer" or "placement_officer")
                return "placement_officer";

            return r.Replace('-', '_').Replace(' ', '_');
        }

        private static List<string> GetRoleClaims(ClaimsPrincipal? user)
        {
            return user?.Claims
                .Where(c => c.Type == ClaimTypes.Role || c.Type == "role" || c.Type == "roles")
                .Select(c => c.Value)
                .Where(v => !string.IsNullOrWhiteSpace(v))
                .Select(v => v.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList() ?? new List<string>();
        }

        public override async Task OnConnectedAsync()
        {
            var user = Context.User;
            var collegeClaim = user?.Claims.FirstOrDefault(c => c.Type == "CollegeId" || c.Type == "college_id" || c.Type == "collegeId")?.Value;
            int collegeId = 0;
            int.TryParse(collegeClaim, out collegeId);

            var roleClaims = GetRoleClaims(user);
            bool isSuperAdmin = user?.IsInRole("Super Admin") == true ||
                roleClaims.Any(r => NormalizeRoleKey(r) == "super_admin");

            var userIdClaim = user?.Claims.FirstOrDefault(c => c.Type == ClaimTypes.NameIdentifier || c.Type == "UserId" || c.Type == "sub" || c.Type == "userId")?.Value;
            if (!string.IsNullOrEmpty(userIdClaim))
            {
                if (collegeId > 0)
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"College_{collegeId}_User_{userIdClaim}");
                }
                else
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"User_{userIdClaim}");
                }
            }

            if (isSuperAdmin)
            {
                // Super Admin subscribes ONLY to its dedicated platform topics (never campus/college firehoses)
                await Groups.AddToGroupAsync(Context.ConnectionId, "Topic_superadmin");
                await Groups.AddToGroupAsync(Context.ConnectionId, "Role_super_admin");
                await base.OnConnectedAsync();
                return;
            }

            var campusClaim = user?.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId")?.Value;
            int.TryParse(campusClaim, out int campusId);

            foreach (var role in roleClaims)
            {
                var canonical = NormalizeRoleKey(role);
                if (string.IsNullOrEmpty(canonical)) continue;

                if (collegeId > 0)
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"College_{collegeId}_Role_{canonical}");
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"College_{collegeId}_Role_{role.ToLowerInvariant()}");
                }
                if (campusId > 0)
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"Campus_{campusId}_Role_{canonical}");
                }
            }

            if (collegeId > 0)
            {
                await Groups.AddToGroupAsync(Context.ConnectionId, $"College_{collegeId}");
            }

            if (campusId > 0)
            {
                await Groups.AddToGroupAsync(Context.ConnectionId, $"Campus_{campusId}");
            }

            var staffClaim = user?.Claims.FirstOrDefault(c => c.Type == "StaffId" || c.Type == "staff_id" || c.Type == "staffId")?.Value;
            if (!string.IsNullOrEmpty(staffClaim))
            {
                if (collegeId > 0)
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"College_{collegeId}_Staff_{staffClaim}");
                }
                else
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"Staff_{staffClaim}");
                }
            }

            var studentClaim = user?.Claims.FirstOrDefault(c => c.Type == "StudentId" || c.Type == "student_id" || c.Type == "studentId")?.Value;
            if (!string.IsNullOrEmpty(studentClaim))
            {
                if (collegeId > 0)
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"College_{collegeId}_Student_{studentClaim}");
                }
                else
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"Student_{studentClaim}");
                }
            }

            await base.OnConnectedAsync();
        }

        public async Task JoinCampus(int campusId)
        {
            if (campusId <= 0) return;

            var user = Context.User;
            var roleClaims = GetRoleClaims(user);
            bool isSuperAdmin = user?.IsInRole("Super Admin") == true ||
                roleClaims.Any(r => NormalizeRoleKey(r) == "super_admin");

            // Super Admin inspects platform pages; do not subscribe Super Admin to tenant campus feeds
            if (isSuperAdmin)
            {
                return;
            }

            var collegeClaim = user?.Claims.FirstOrDefault(c => c.Type == "CollegeId" || c.Type == "college_id" || c.Type == "collegeId")?.Value;
            if (int.TryParse(collegeClaim, out int collegeId) && collegeId > 0)
            {
                bool belongs = await _db.Campuses.AnyAsync(c => c.CampusId == campusId && c.CollegeId == collegeId && c.IsActive);
                if (!belongs)
                {
                    return; // Forbidden campus
                }
            }
            else
            {
                return;
            }

            await Groups.AddToGroupAsync(Context.ConnectionId, $"Campus_{campusId}");
            foreach (var role in roleClaims)
            {
                var canonical = NormalizeRoleKey(role);
                if (!string.IsNullOrEmpty(canonical))
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, $"Campus_{campusId}_Role_{canonical}");
                }
            }
        }

        public async Task LeaveCampus(int campusId)
        {
            if (campusId <= 0) return;
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, $"Campus_{campusId}");
            foreach (var role in GetRoleClaims(Context.User))
            {
                var canonical = NormalizeRoleKey(role);
                if (!string.IsNullOrEmpty(canonical))
                {
                    await Groups.RemoveFromGroupAsync(Context.ConnectionId, $"Campus_{campusId}_Role_{canonical}");
                }
            }
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            await base.OnDisconnectedAsync(exception);
        }
    }
}
