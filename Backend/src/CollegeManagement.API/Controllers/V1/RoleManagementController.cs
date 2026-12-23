using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Roles;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1
{
    [Route("api/v1/roles")]
    [ApiController]
    [Authorize]
    public class RoleManagementController : ControllerBase
    {
        private readonly IRoleManagementService _roleManagementService;

        private readonly IRealtimeEventService? _realtimeEventService;

        public RoleManagementController(IRoleManagementService roleManagementService, IRealtimeEventService? realtimeEventService = null)
        {
            _roleManagementService = roleManagementService;
            _realtimeEventService = realtimeEventService;
        }

        #region Standard Role CRUD & Cards

        /// <summary>
        /// Retrieves all roles with optional card statistics (user count, active status).
        /// </summary>
        [HttpGet]
        [Authorize]
        public async Task<IActionResult> GetAllRoles([FromQuery] bool includeCards = false, [FromQuery] int? campusId = null, [FromQuery] int? boardId = null, [FromQuery] int? academicYearId = null, [FromQuery] string? staffType = null, [FromQuery] bool includeInactive = false)
        {
            try
            {
                if (includeCards)
                {
                    var cards = await _roleManagementService.GetRoleCardsAsync(campusId, boardId, academicYearId);
                    return Ok(new { success = true, data = cards });
                }

                var roles = await _roleManagementService.GetAllRolesAsync(staffType, includeInactive);
                return Ok(new { success = true, data = roles });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Retrieves role cards for the split-pane left navigation (includes user count and permissions count).
        /// </summary>
        [HttpGet("cards")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> GetRoleCards([FromQuery] int? campusId = null, [FromQuery] int? boardId = null, [FromQuery] int? academicYearId = null)
        {
            try
            {
                var cards = await _roleManagementService.GetRoleCardsAsync(campusId, boardId, academicYearId);
                return Ok(new { success = true, data = cards });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Retrieves system permission modules and their available action definitions.
        /// </summary>
        [HttpGet("modules")]
        [Authorize(Roles = "Super Admin,Admin")]
        public IActionResult GetModules()
        {
            var modules = _roleManagementService.GetModulesMetadata();
            return Ok(new { success = true, data = modules });
        }

        /// <summary>
        /// Retrieves only modules configured/applicable for a specific role.
        /// </summary>
        [HttpGet("{roleId:int}/modules")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> GetRoleModules(int roleId)
        {
            try
            {
                var modules = await _roleManagementService.GetModulesForRoleAsync(roleId);
                return Ok(new { success = true, data = modules });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Configures/updates applicable modules for a specific role.
        /// </summary>
        [HttpPut("{roleId:int}/modules")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> SetRoleModules(int roleId, [FromBody] UpdateRoleModulesRequest request)
        {
            try
            {
                var success = await _roleManagementService.SetModulesForRoleAsync(roleId, request, IsActingSuperAdmin());
                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Roles", "ModulesUpdated", null, roleId.ToString());
                }
                return Ok(new { success = true, message = "Role modules configured successfully" });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Retrieves a single role by ID.
        /// </summary>
        [HttpGet("{id:int}")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> GetRoleById(int id)
        {
            var role = await _roleManagementService.GetRoleByIdAsync(id);
            if (role == null) return NotFound(new { success = false, message = "Role not found" });
            return Ok(new { success = true, data = role });
        }

        /// <summary>
        /// Creates a new role.
        /// </summary>
        [HttpPost]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> CreateRole([FromBody] CreateRoleRequest request)
        {
            try
            {
                var role = await _roleManagementService.CreateRoleAsync(request);
                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Roles", "Created", null, role.RoleId.ToString());
                }
                return CreatedAtAction(nameof(GetRoleById), new { id = role.RoleId }, new { success = true, data = role });
            }
            catch (Exception ex)
            {
                var msg = ex.GetBaseException().Message;
                return BadRequest(new { success = false, message = msg });
            }
        }

        /// <summary>
        /// Updates an existing role name and description.
        /// </summary>
        [HttpPut("{id:int}")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> UpdateRole(int id, [FromBody] UpdateRoleRequest request)
        {
            try
            {
                var role = await _roleManagementService.UpdateRoleAsync(id, request, IsActingSuperAdmin());
                if (role == null) return NotFound(new { success = false, message = "Role not found" });

                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Roles", "Updated", null, id.ToString());
                }

                return Ok(new { success = true, data = role });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                var msg = ex.GetBaseException().Message;
                return BadRequest(new { success = false, message = msg });
            }
        }

        /// <summary>
        /// Deletes a role (prohibits deleting system roles).
        /// </summary>
        [HttpDelete("{id:int}")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> DeleteRole(int id)
        {
            try
            {
                var success = await _roleManagementService.DeleteRoleAsync(id, IsActingSuperAdmin());
                if (!success) return NotFound(new { success = false, message = "Role not found" });

                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Roles", "Deleted", null, id.ToString());
                }

                return Ok(new { success = true, message = "Role deleted successfully" });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { success = false, message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        #endregion

        #region Permission Matrix & Members (Tab 1 Right Pane)

        /// <summary>
        /// Retrieves the 4-action permission matrix (View, Add, Edit, Delete) for a specific role.
        /// If userId is supplied, member-specific overrides are applied.
        /// </summary>
        [HttpGet("{roleId:int}/permissions")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> GetRolePermissionMatrix(int roleId, [FromQuery] int? userId = null)
        {
            try
            {
                var matrix = await _roleManagementService.GetRolePermissionMatrixAsync(roleId, userId);
                return Ok(new { success = true, data = matrix });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Updates the default permission matrix for a role.
        /// Accepts both { modules: [...] } and frontend-native { permissions: [...] }.
        /// Allowed for both Super Admin and Admin (Admin cannot modify the Super Admin role itself).
        /// </summary>
        [HttpPut("{roleId:int}/permissions")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> UpdateRolePermissions(int roleId, [FromBody] UpdateRolePermissionsRequest request)
        {
            try
            {
                bool actingIsSuperAdmin = IsActingSuperAdmin();
                if (roleId == 1 && !actingIsSuperAdmin)
                {
                    return StatusCode(403, new { success = false, message = "Only Super Admin can modify Super Admin role permissions." });
                }

                var success = await _roleManagementService.UpdateRolePermissionsAsync(roleId, request, actingIsSuperAdmin);
                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Roles", "PermissionsUpdated", null, roleId.ToString());
                }
                return Ok(new { success = true, message = "Permissions updated successfully" });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { success = false, message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Retrieves members assigned to a specific role (for the [Members] dialog).
        /// </summary>
        [HttpGet("{roleId:int}/members")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> GetRoleMembers(int roleId, [FromQuery] int? campusId = null, [FromQuery] int? boardId = null, [FromQuery] int? academicYearId = null)
        {
            try
            {
                var members = await _roleManagementService.GetRoleMembersAsync(roleId, campusId, boardId, academicYearId);
                return Ok(new { success = true, data = members });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        #endregion

        #region User Role Assignment (Tab 2 Data Table)

        /// <summary>
        /// Retrieves paginated user role assignments with filters (search, roleId, userType).
        /// </summary>
        [HttpGet("user-assignments")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> GetUserRoleAssignments([FromQuery] GetUserRoleAssignmentsRequestDto request)
        {
            try
            {
                // Align page vs pageNumber
                request.PageNumber = request.EffectivePageNumber;
                var result = await _roleManagementService.GetUserRoleAssignmentsAsync(request);
                return Ok(new { success = true, data = result });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Assigns a role to a specific user by roleId or roleCode.
        /// </summary>
        [HttpPost("user-assignments/{userId:int}/assign")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> AssignUserRole(int userId, [FromBody] AssignUserRoleRequest request)
        {
            try
            {
                var success = await _roleManagementService.AssignUserRoleAsync(userId, request.RoleId, request.RoleCode, IsActingSuperAdmin());
                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Roles", "UserAssigned", null, userId.ToString());
                }
                return Ok(new { success = true, message = "Role assigned successfully" });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { success = false, message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Removes the assigned role from a user (reverts to unassigned).
        /// </summary>
        [HttpDelete("user-assignments/{userId:int}/remove")]
        [HttpPost("user-assignments/{userId:int}/remove")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> RemoveUserRole(int userId, [FromQuery] string? roleCode = null)
        {
            try
            {
                var success = await _roleManagementService.RemoveUserRoleAsync(userId, roleCode, IsActingSuperAdmin());
                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Roles", "UserRemoved", null, userId.ToString());
                }
                return Ok(new { success = true, message = "Role removed successfully" });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { success = false, message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        #endregion

        #region User Role Details & Overrides (Child Screen)

        /// <summary>
        /// Retrieves complete inspector details for a user: User info card, Role info card, and permission pill table.
        /// </summary>
        [HttpGet("users/{userId:int}/details")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> GetUserRoleDetails(int userId)
        {
            try
            {
                var details = await _roleManagementService.GetUserRoleDetailsAsync(userId);
                if (details == null)
                {
                    return NotFound(new { success = false, message = $"User with ID {userId} was not found." });
                }

                return Ok(new { success = true, data = details });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Retrieves user-specific permissions (effective permissions taking overrides into account).
        /// </summary>
        [HttpGet("users/{userId:int}/permissions")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> GetUserPermissions(int userId)
        {
            try
            {
                var permissions = await _roleManagementService.GetUserPermissionsAsync(userId);
                return Ok(new { success = true, data = permissions });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Saves member-specific permission overrides.
        /// Supports both { overrides: [...] } and frontend { permissions: [...] }.
        /// </summary>
        [HttpPut("users/{userId:int}/overrides")]
        [HttpPut("users/{userId:int}/permissions")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> SaveUserPermissionOverrides(int userId, [FromBody] SaveUserPermissionOverridesRequest request)
        {
            try
            {
                int? currentAdminId = GetCurrentUserId();
                var success = await _roleManagementService.SaveUserPermissionOverridesAsync(userId, request, currentAdminId, IsActingSuperAdmin());
                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Roles", "UserOverridesUpdated", null, userId.ToString());
                }
                return Ok(new { success = true, message = "User permission overrides saved successfully" });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { success = false, message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Resets all member overrides for a user, reverting to role defaults.
        /// </summary>
        [HttpDelete("users/{userId:int}/overrides/reset")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> ResetUserPermissionOverrides(int userId)
        {
            try
            {
                var success = await _roleManagementService.ResetUserPermissionOverridesAsync(userId, IsActingSuperAdmin());
                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Roles", "UserOverridesReset", null, userId.ToString());
                }
                return Ok(new { success = true, message = "User permission overrides reset to role defaults" });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { success = false, message = ex.Message });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Activates or deactivates a user account with role guardrails and instant session revocation.
        /// </summary>
        [HttpPatch("users/{userId:int}/status")]
        [HttpPut("users/{userId:int}/status")]
        [Authorize(Roles = "Super Admin,Admin")]
        public async Task<IActionResult> UpdateUserStatus(int userId, [FromBody] UpdateUserStatusRequest request)
        {
            if (request == null)
            {
                return BadRequest(new { success = false, message = "Request body is required." });
            }

            try
            {
                int? actingUserId = GetCurrentUserId();
                bool actingIsSuperAdmin = IsActingSuperAdmin();

                var result = await _roleManagementService.UpdateUserStatusAsync(
                    userId,
                    request.IsActive,
                    actingUserId,
                    actingIsSuperAdmin,
                    request.Reason);

                return Ok(new
                {
                    success = true,
                    message = request.IsActive ? "User activated successfully." : "User deactivated successfully.",
                    data = result
                });
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(new { success = false, message = ex.Message });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { success = false, message = ex.Message });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Returns effective permissions for the currently authenticated user (for UI permission guards).
        /// Accessible by any authenticated role (including Principal, Faculty, Student, Parent, etc.).
        /// </summary>
        [HttpGet("my-permissions")]
        [Authorize]
        public async Task<IActionResult> GetMyPermissions()
        {
            try
            {
                int? currentUserId = GetCurrentUserId();
                if (!currentUserId.HasValue)
                {
                    return Unauthorized(new { success = false, message = "Unauthorized user." });
                }

                var permissions = await _roleManagementService.GetUserPermissionsAsync(currentUserId.Value);
                var formattedPermissions = permissions
                    .Where(p => p.Actions != null && p.Actions.Any())
                    .Select(p => new
                    {
                        module = p.ModuleId,
                        moduleId = p.ModuleId,
                        subModule = p.SubModule,
                        screenId = p.ScreenId,
                        screenName = p.ScreenName,
                        categoryLabel = p.CategoryLabel,
                        displayOrder = p.DisplayOrder,
                        actions = p.Actions,
                        canView = p.CanView,
                        canAdd = p.CanAdd,
                        canEdit = p.CanEdit,
                        canDelete = p.CanDelete,
                        hasMemberOverride = p.HasMemberOverride
                    }).ToList();

                return Ok(new
                {
                    success = true,
                    permissions = formattedPermissions,
                    data = formattedPermissions
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        #endregion

        #region Helpers

        private bool IsActingSuperAdmin()
        {
            return User.IsInRole("Super Admin")
                || User.HasClaim(c => (c.Type == ClaimTypes.Role || c.Type == "role")
                    && string.Equals(c.Value, "Super Admin", StringComparison.OrdinalIgnoreCase));
        }

        private int? GetCurrentUserId()
        {
            var claim = User.FindFirst("UserId")
                     ?? User.FindFirst(ClaimTypes.NameIdentifier)
                     ?? User.FindFirst(JwtRegisteredClaimNames.Sub)
                     ?? User.FindFirst("sub");

            if (claim != null && int.TryParse(claim.Value, out int id) && id > 0)
            {
                return id;
            }
            return null;
        }

        #endregion
    }
}
