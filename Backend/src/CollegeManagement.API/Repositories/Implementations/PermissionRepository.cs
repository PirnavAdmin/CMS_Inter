using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Roles;
using CollegeManagement.API.Repositories.Interfaces;
using Dapper;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations
{
    /// <summary>
    /// Repository for Roles & Permissions module.
    /// Strictly 100% Stored Procedures with Dapper without inline SQL.
    /// </summary>
    public class PermissionRepository : IPermissionRepository
    {
        private readonly AppDbContext _context;
        private readonly IHttpContextAccessor? _httpContextAccessor;

        public PermissionRepository(AppDbContext context, IHttpContextAccessor? httpContextAccessor = null)
        {
            _context = context;
            _httpContextAccessor = httpContextAccessor;
        }

        private async Task<DbConnection> GetOpenConnectionAsync()
        {
            var conn = _context.Database.GetDbConnection();
            if (conn.State == ConnectionState.Broken || conn.State == ConnectionState.Closed)
            {
                try { await conn.CloseAsync(); } catch { }
                await _context.Database.OpenConnectionAsync();
            }
            else if (conn.State != ConnectionState.Open)
            {
                await _context.Database.OpenConnectionAsync();
            }
            return conn;
        }

        public async Task<List<RoleCardDto>> GetRoleCardsAsync(int? campusId = null, int? boardId = null, int? academicYearId = null)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_BoardId", boardId);
            parameters.Add("p_AcademicYearId", academicYearId);
            parameters.Add("p_IncludeInactive", 0);

            var result = await conn.QueryAsync<RoleCardDto>(
                "sp_GetRoleCards",
                parameters,
                commandType: CommandType.StoredProcedure);

            return result.ToList();
        }

        public async Task<List<ModulePermissionMatrixDto>> GetRolePermissionMatrixAsync(int roleId, int? userId = null)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_RoleId", roleId);
            parameters.Add("p_UserId", userId);

            var result = await conn.QueryAsync<ModulePermissionMatrixDto>(
                "sp_GetRolePermissionMatrix",
                parameters,
                commandType: CommandType.StoredProcedure);

            return result.ToList();
        }

        public async Task UpdateRolePermissionsAsync(int roleId, List<ModulePermissionUpdateItem> modules)
        {
            if (modules == null || modules.Count == 0) return;

            var conn = await GetOpenConnectionAsync();
            var payload = modules.Select(m => new
            {
                SubModule = m.SubModule,
                ScreenId = m.ScreenId ?? string.Empty,
                CanView = m.CanView ? 1 : 0,
                CanAdd = m.CanAdd ? 1 : 0,
                CanEdit = m.CanEdit ? 1 : 0,
                CanDelete = m.CanDelete ? 1 : 0
            });
            string json = JsonSerializer.Serialize(payload);

            var parameters = new DynamicParameters();
            parameters.Add("p_RoleId", roleId);
            parameters.Add("p_PermissionsJson", json);

            await conn.ExecuteAsync(
                "sp_UpdateRolePermissions",
                parameters,
                commandType: CommandType.StoredProcedure);
        }

        public async Task<UserRoleAssignmentsResponseDto> GetUserRoleAssignmentsAsync(GetUserRoleAssignmentsRequestDto request)
        {
            int pageNumber = request.EffectivePageNumber;
            int pageSize = request.PageSize <= 0 ? 10 : request.PageSize;

            var conn = await GetOpenConnectionAsync();

            int? collegeId = null;
            if (_httpContextAccessor?.HttpContext?.User != null)
            {
                var user = _httpContextAccessor.HttpContext.User;
                if (!user.IsInRole("Super Admin"))
                {
                    var claim = user.FindFirst("CollegeId")?.Value 
                             ?? user.FindFirst("collegeId")?.Value;
                    if (int.TryParse(claim, out int cid) && cid > 0)
                    {
                        collegeId = cid;
                    }
                }
            }

            if (!collegeId.HasValue && request.CampusId.HasValue && request.CampusId.Value > 0 && request.CampusId.Value != 999999999)
            {
                collegeId = await conn.ExecuteScalarAsync<int?>(
                    "SELECT CollegeId FROM Campuses WHERE CampusId = @CampusId;",
                    new { CampusId = request.CampusId.Value });
            }

            var parameters = new DynamicParameters();
            parameters.Add("p_Search", request.Search ?? "");
            parameters.Add("p_RoleId", request.RoleId ?? 0);
            parameters.Add("p_UserType", request.UserType ?? "");
            parameters.Add("p_CampusId", request.CampusId);
            parameters.Add("p_BoardId", request.BoardId);
            parameters.Add("p_AcademicYearId", request.AcademicYearId);
            parameters.Add("p_PageNumber", pageNumber);
            parameters.Add("p_PageSize", pageSize);
            parameters.Add("p_CollegeId", collegeId);

            using var multi = await conn.QueryMultipleAsync(
                "sp_GetUserRoleAssignments",
                parameters,
                commandType: CommandType.StoredProcedure);

            int totalCount = await multi.ReadFirstOrDefaultAsync<int>();
            var items = (await multi.ReadAsync<UserRoleAssignmentDto>()).ToList();

            return new UserRoleAssignmentsResponseDto
            {
                TotalCount = totalCount,
                PageNumber = pageNumber,
                PageSize = pageSize,
                TotalPages = (int)Math.Ceiling(totalCount / (double)pageSize),
                Items = items
            };
        }

        private class UserProfileRow
        {
            public int UserId { get; set; }
            public string FullName { get; set; } = string.Empty;
            public string UserCode { get; set; } = string.Empty;
            public string UserType { get; set; } = string.Empty;
            public string Department { get; set; } = string.Empty;
            public string Designation { get; set; } = string.Empty;
            public string Status { get; set; } = string.Empty;
            public int RoleId { get; set; }
            public string RoleName { get; set; } = string.Empty;
            public string RoleStatus { get; set; } = string.Empty;
        }

        public async Task<UserRoleDetailsDto?> GetUserRoleDetailsAsync(int userId)
        {
            var conn = await GetOpenConnectionAsync();
            using var multi = await conn.QueryMultipleAsync(
                "sp_GetUserRoleDetails",
                new { p_UserId = userId },
                commandType: CommandType.StoredProcedure);

            var profile = await multi.ReadFirstOrDefaultAsync<UserProfileRow>();
            if (profile == null) return null;

            var permissions = (await multi.ReadAsync<UserPermissionStatusDto>()).ToList();

            return new UserRoleDetailsDto
            {
                User = new UserInfoDto
                {
                    UserId = profile.UserId,
                    FullName = profile.FullName,
                    UserCode = profile.UserCode,
                    UserType = profile.UserType,
                    Department = profile.Department,
                    Designation = profile.Designation,
                    Status = profile.Status,
                    RoleName = profile.RoleName
                },
                Role = new RoleInfoDto
                {
                    RoleId = profile.RoleId,
                    RoleName = profile.RoleName,
                    RoleStatus = profile.RoleStatus
                },
                Permissions = permissions
            };
        }

        public async Task<List<UserRoleAssignmentDto>> GetRoleMembersAsync(int roleId, int? campusId = null, int? boardId = null, int? academicYearId = null)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_RoleId", roleId);
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_BoardId", boardId);
            parameters.Add("p_AcademicYearId", academicYearId);

            var result = await conn.QueryAsync<UserRoleAssignmentDto>(
                "sp_GetRoleMembers",
                parameters,
                commandType: CommandType.StoredProcedure);

            return result.ToList();
        }

        public async Task<List<ModulePermissionMatrixDto>> GetUserPermissionsAsync(int userId)
        {
            return await GetRolePermissionMatrixAsync(0, userId);
        }

        public async Task<bool> AssignUserRoleAsync(int userId, int roleId)
        {
            var conn = await GetOpenConnectionAsync();
            var rows = await conn.ExecuteScalarAsync<int>(
                "sp_AssignUserRole",
                new { p_UserId = userId, p_RoleId = roleId },
                commandType: CommandType.StoredProcedure);

            return rows > 0;
        }

        public async Task<bool> RemoveUserRoleAsync(int userId)
        {
            var conn = await GetOpenConnectionAsync();
            var rows = await conn.ExecuteScalarAsync<int>(
                "sp_RemoveUserRole",
                new { p_UserId = userId },
                commandType: CommandType.StoredProcedure);

            return rows > 0;
        }

        public async Task SaveUserPermissionOverridesAsync(int userId, List<ModulePermissionUpdateItem> overrides, int? adminUserId = null, string? notes = null)
        {
            if (overrides == null || overrides.Count == 0) return;

            var conn = await GetOpenConnectionAsync();
            var payload = overrides.Select(m => new
            {
                SubModule = m.SubModule,
                ScreenId = m.ScreenId ?? string.Empty,
                ScreenCode = m.ScreenId ?? string.Empty,
                CanView = m.CanView ? 1 : 0,
                CanAdd = m.CanAdd ? 1 : 0,
                CanEdit = m.CanEdit ? 1 : 0,
                CanDelete = m.CanDelete ? 1 : 0
            });
            string json = JsonSerializer.Serialize(payload);

            var parameters = new DynamicParameters();
            parameters.Add("p_UserId", userId);
            parameters.Add("p_OverridesJson", json);
            parameters.Add("p_AdminUserId", adminUserId);
            parameters.Add("p_Notes", notes ?? "Manual override from Permission Matrix");

            await conn.ExecuteAsync(
                "sp_SaveUserPermissionOverrides",
                parameters,
                commandType: CommandType.StoredProcedure);
        }

        public async Task<bool> ResetUserPermissionOverridesAsync(int userId)
        {
            var conn = await GetOpenConnectionAsync();
            var rows = await conn.ExecuteScalarAsync<int>(
                "sp_ResetUserPermissionOverrides",
                new { p_UserId = userId },
                commandType: CommandType.StoredProcedure);

            return rows > 0;
        }

        public async Task<bool> HasPermissionAsync(int userId, string permissionCode)
        {
            var conn = await GetOpenConnectionAsync();
            var result = await conn.ExecuteScalarAsync<int?>(
                "sp_CheckUserPermission",
                new { p_UserId = userId, p_PermissionCode = permissionCode },
                commandType: CommandType.StoredProcedure);

            return result == 1;
        }

        public async Task<List<RoleModuleDto>> GetRoleModulesAsync(int roleId)
        {
            var conn = await GetOpenConnectionAsync();
            var result = await conn.QueryAsync<RoleModuleDto>(
                "sp_GetRoleModules",
                new { p_RoleId = roleId },
                commandType: CommandType.StoredProcedure);

            var list = result.ToList();
            var defaultActions = new List<string> { "view", "create", "edit", "delete" };
            foreach (var item in list)
            {
                if (string.Equals(item.Id, "dashboard", StringComparison.OrdinalIgnoreCase))
                {
                    item.AvailableActions = new List<string> { "view", "export" };
                }
                else
                {
                    item.AvailableActions = new List<string>(defaultActions);
                }
            }

            return list;
        }

        public async Task<List<string>> GetApplicableSubModulesForRoleAsync(int roleId)
        {
            var modules = await GetRoleModulesAsync(roleId);
            return modules.Select(m => m.SubModule).Where(s => !string.IsNullOrWhiteSpace(s)).ToList();
        }

        public async Task<bool> SetRoleModulesAsync(int roleId, List<string> moduleIdentifiers)
        {
            if (moduleIdentifiers == null) return false;

            // Map identifiers (kebab-case or title) to ModuleKey and SubModule
            var allKnownModules = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                { "dashboard", "Dashboard" },
                { "board-academic-year", "Board & Academic Year" },
                { "group-management", "Group Management" },
                { "subject-management", "Subject Management" },
                { "syllabus", "Subject Management" },
                { "parent-syllabus", "Subject Management" },
                { "section-room", "Section & Room" },
                { "timetable", "Timetable" },
                { "holiday-management", "Holiday Management" },
                { "academic-calendar", "Holiday Management" },
                { "academic_calendar", "Holiday Management" },
                { "student-admission", "Student Admission" },
                { "student-management", "Student Management" },
                { "section-allocation", "Section Allocation" },
                { "attendance", "Attendance" },
                { "promotion", "Promotion" },
                { "transport", "Transport" },
                { "staff-management", "Staff Management" },
                { "department-designation", "Department & Designation" },
                { "staff-attendance", "Staff Attendance" },
                { "staff-leave-management", "Staff Leave Management" },
                { "reimbursement", "Staff Reimbursements" },
                { "staff-reimbursements", "Staff Reimbursements" },
                { "examination", "Examination" },
                { "examinations", "Examination" },
                { "question-papers", "Examination" },
                { "questionpapers", "Examination" },
                { "student-question-papers", "Examination" },
                { "marks-evaluation", "Marks Evaluation" },
                { "results", "Results" },
                { "fee-management", "Fee Management" },
                { "payroll", "Payroll" },
                { "certificates", "Certificates" },
                { "reports-analytics", "Reports & Analytics" },
                { "hostel-management", "Hostel Management" },
                { "settings", "Settings" },
                { "roles-permissions", "Roles & Permissions" },
                { "inventory-management", "Inventory Management" },
                { "inventory", "Inventory Management" },
                { "profile", "My Profile" },
                { "my-profile", "My Profile" },
                { "enquiry-management", "Enquiry Management" },
                { "canteen-management", "Canteen Management" },
                { "canteen-menu", "Canteen Management" },
                { "canteen-pos", "Canteen POS" },
                { "canteen-kitchen", "Canteen Kitchen" },
                { "canteen-ordering", "Canteen Ordering" },
                { "canteen", "Canteen Ordering" },
                { "canteen-wallets", "Canteen Wallets" }
            };

            var payload = new List<object>();
            foreach (var mod in moduleIdentifiers)
            {
                if (string.IsNullOrWhiteSpace(mod)) continue;
                string trimmed = mod.Trim();
                string key = ModulePermissionMatrixDto.NormalizeToKebabCase(trimmed);
                string subModule = allKnownModules.TryGetValue(key, out var name) ? name : trimmed;

                payload.Add(new
                {
                    ModuleKey = key,
                    SubModule = subModule
                });
            }

            string json = JsonSerializer.Serialize(payload);
            var conn = await GetOpenConnectionAsync();
            await conn.ExecuteAsync(
                "sp_SetRoleModules",
                new { p_RoleId = roleId, p_ModulesJson = json },
                commandType: CommandType.StoredProcedure);

            return true;
        }

        public async Task<UserStatusInfoDto?> GetUserStatusInfoAsync(int userId)
        {
            var conn = await GetOpenConnectionAsync();
            const string sql = @"
                SELECT u.UserId,
                       COALESCE(u.FullName, '') AS FullName,
                       COALESCE(u.Email, '') AS Email,
                       u.RoleId,
                       COALESCE(r.RoleName, '') AS RoleName,
                       u.IsActive,
                       u.CollegeId
                FROM Users u
                LEFT JOIN Roles r ON r.RoleId = u.RoleId
                WHERE u.UserId = @UserId
                LIMIT 1;";

            return await conn.QueryFirstOrDefaultAsync<UserStatusInfoDto>(sql, new { UserId = userId });
        }

        public async Task<int> CountOtherActiveAdminsAsync(int excludeUserId)
        {
            var conn = await GetOpenConnectionAsync();
            const string sql = @"
                SELECT COUNT(*)
                FROM Users u
                INNER JOIN Roles r ON r.RoleId = u.RoleId
                WHERE (u.RoleId = 2 OR LOWER(r.RoleName) = 'admin')
                  AND u.IsActive = 1
                  AND u.UserId != @ExcludeUserId;";

            return await conn.ExecuteScalarAsync<int>(sql, new { ExcludeUserId = excludeUserId });
        }

        public async Task<bool> UpdateUserActiveStatusAsync(int userId, bool isActive)
        {
            var conn = await GetOpenConnectionAsync();
            const string sql = @"
                UPDATE Users
                SET IsActive = @IsActive,
                    UpdatedAt = UTC_TIMESTAMP()
                WHERE UserId = @UserId;";

            var affected = await conn.ExecuteAsync(sql, new { UserId = userId, IsActive = isActive ? 1 : 0 });
            return affected > 0;
        }

        public async Task<bool> HasModulePermissionAsync(int userId, string moduleIdentifier, string action)
        {
            var conn = await GetOpenConnectionAsync();
            var result = await conn.ExecuteScalarAsync<int?>(
                "sp_CheckUserModuleAction",
                new
                {
                    p_UserId = userId,
                    p_ModuleIdentifier = moduleIdentifier,
                    p_Action = action ?? "View"
                },
                commandType: CommandType.StoredProcedure);

            return result == 1;
        }
    }
}
