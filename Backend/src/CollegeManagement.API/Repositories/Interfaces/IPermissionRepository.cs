using System.Collections.Generic;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Roles;

namespace CollegeManagement.API.Repositories.Interfaces
{
    public interface IPermissionRepository
    {
        Task<List<RoleCardDto>> GetRoleCardsAsync(int? campusId = null, int? boardId = null, int? academicYearId = null);
        Task<List<ModulePermissionMatrixDto>> GetRolePermissionMatrixAsync(int roleId, int? userId = null);
        Task UpdateRolePermissionsAsync(int roleId, List<ModulePermissionUpdateItem> modules);
        Task<UserRoleAssignmentsResponseDto> GetUserRoleAssignmentsAsync(GetUserRoleAssignmentsRequestDto request);
        Task<UserRoleDetailsDto?> GetUserRoleDetailsAsync(int userId);
        Task<List<UserRoleAssignmentDto>> GetRoleMembersAsync(int roleId, int? campusId = null, int? boardId = null, int? academicYearId = null);
        Task<List<ModulePermissionMatrixDto>> GetUserPermissionsAsync(int userId);
        Task<bool> AssignUserRoleAsync(int userId, int roleId);
        Task<bool> RemoveUserRoleAsync(int userId);
        Task SaveUserPermissionOverridesAsync(int userId, List<ModulePermissionUpdateItem> overrides, int? adminUserId = null, string? notes = null);
        Task<bool> ResetUserPermissionOverridesAsync(int userId);
        Task<bool> HasPermissionAsync(int userId, string permissionCode);
        Task<List<RoleModuleDto>> GetRoleModulesAsync(int roleId);
        Task<bool> SetRoleModulesAsync(int roleId, List<string> moduleIdentifiers);
        Task<bool> HasModulePermissionAsync(int userId, string moduleIdentifier, string action, string? screenCode = null);
        Task<List<string>> GetApplicableSubModulesForRoleAsync(int roleId);
        Task<UserStatusInfoDto?> GetUserStatusInfoAsync(int userId);
        Task<int> CountOtherActiveAdminsAsync(int excludeUserId);
        Task<bool> UpdateUserActiveStatusAsync(int userId, bool isActive);
    }
}
