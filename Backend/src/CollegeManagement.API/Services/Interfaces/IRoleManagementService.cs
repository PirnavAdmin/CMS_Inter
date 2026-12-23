using System.Collections.Generic;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Roles;

namespace CollegeManagement.API.Services.Interfaces
{
    public interface IRoleManagementService
    {
        // Existing Role CRUD
        Task<List<RoleResponse>> GetAllRolesAsync(string? staffType = null, bool includeInactive = false);
        Task<RoleResponse?> GetRoleByIdAsync(int id);
        Task<RoleResponse> CreateRoleAsync(CreateRoleRequest request);
        Task<RoleResponse?> UpdateRoleAsync(int id, UpdateRoleRequest request, bool actingIsSuperAdmin = false);
        Task<bool> DeleteRoleAsync(int id, bool actingIsSuperAdmin = false);

        // Roles & Permissions Module Features
        Task<List<RoleCardDto>> GetRoleCardsAsync(int? campusId = null, int? boardId = null, int? academicYearId = null);
        Task<RolePermissionsMatrixResponseDto> GetRolePermissionMatrixAsync(int roleId, int? userId = null);
        Task<bool> UpdateRolePermissionsAsync(int roleId, UpdateRolePermissionsRequest request, bool actingIsSuperAdmin = false);
        Task<UserRoleAssignmentsResponseDto> GetUserRoleAssignmentsAsync(GetUserRoleAssignmentsRequestDto request);
        Task<UserRoleDetailsDto?> GetUserRoleDetailsAsync(int userId);
        Task<List<UserRoleAssignmentDto>> GetRoleMembersAsync(int roleId, int? campusId = null, int? boardId = null, int? academicYearId = null);
        Task<List<ModulePermissionMatrixDto>> GetUserPermissionsAsync(int userId);
        Task<bool> AssignUserRoleAsync(int userId, int? roleId, string? roleCode = null, bool actingIsSuperAdmin = false);
        Task<bool> RemoveUserRoleAsync(int userId, string? roleCode = null, bool actingIsSuperAdmin = false);
        Task<bool> SaveUserPermissionOverridesAsync(int userId, SaveUserPermissionOverridesRequest request, int? adminUserId = null, bool actingIsSuperAdmin = false);
        Task<bool> ResetUserPermissionOverridesAsync(int userId, bool actingIsSuperAdmin = false);
        List<object> GetModulesMetadata();
        Task<List<RoleModuleDto>> GetModulesForRoleAsync(int roleId);
        Task<bool> SetModulesForRoleAsync(int roleId, UpdateRoleModulesRequest request, bool actingIsSuperAdmin = false);
        Task<UpdateUserStatusResponse> UpdateUserStatusAsync(int userId, bool isActive, int? actingUserId, bool actingIsSuperAdmin, string? reason = null);
    }
}
