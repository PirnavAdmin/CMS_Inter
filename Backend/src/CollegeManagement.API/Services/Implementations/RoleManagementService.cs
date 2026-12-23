using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Roles;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Models;
using CollegeManagement.API.Models.Faculty;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Hubs;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Services.Implementations
{
    public class RoleManagementService : IRoleManagementService
    {
        private readonly IRoleRepository _roleRepository;
        private readonly IPermissionRepository _permissionRepository;
        private readonly IUserRepository _userRepository;
        private readonly AppDbContext _context;
        private readonly IMemoryCache _memoryCache;
        private readonly IHubContext<NotificationHub> _notificationHubContext;
        private readonly IAuditLoggingService _auditLoggingService;
        private readonly ILogger<RoleManagementService> _logger;

        public RoleManagementService(
            IRoleRepository roleRepository,
            IPermissionRepository permissionRepository,
            IUserRepository userRepository,
            AppDbContext context,
            IMemoryCache memoryCache,
            IHubContext<NotificationHub> notificationHubContext,
            IAuditLoggingService auditLoggingService,
            ILogger<RoleManagementService> logger)
        {
            _roleRepository = roleRepository;
            _permissionRepository = permissionRepository;
            _userRepository = userRepository;
            _context = context;
            _memoryCache = memoryCache;
            _notificationHubContext = notificationHubContext;
            _auditLoggingService = auditLoggingService;
            _logger = logger;
        }

        public async Task<List<RoleResponse>> GetAllRolesAsync(string? staffType = null, bool includeInactive = false)
        {
            var roles = await _roleRepository.GetAllAsync(staffType, includeInactive);
            return roles.Select(r => new RoleResponse
            {
                RoleId = r.RoleId,
                RoleName = r.RoleName,
                Description = r.Description,
                DepartmentId = r.DepartmentId,
                DepartmentName = r.Department?.DepartmentName,
                DesignationId = r.DesignationId,
                DesignationName = r.Designation?.Name,
                IsSystemRole = r.IsSystemRole,
                IsActive = r.IsActive,
                StaffType = r.StaffType,
                CreatedAt = r.CreatedAt,
                UpdatedAt = r.UpdatedAt
            }).ToList();
        }

        public async Task<RoleResponse?> GetRoleByIdAsync(int id)
        {
            var role = await _roleRepository.GetByIdAsync(id);
            if (role == null) return null;

            return new RoleResponse
            {
                RoleId = role.RoleId,
                RoleName = role.RoleName,
                Description = role.Description,
                DepartmentId = role.DepartmentId,
                DepartmentName = role.Department?.DepartmentName,
                DesignationId = role.DesignationId,
                DesignationName = role.Designation?.Name,
                IsSystemRole = role.IsSystemRole,
                IsActive = role.IsActive,
                StaffType = role.StaffType,
                CreatedAt = role.CreatedAt,
                UpdatedAt = role.UpdatedAt
            };
        }

        public async Task<RoleResponse> CreateRoleAsync(CreateRoleRequest request)
        {
            if (await _roleRepository.RoleExistsAsync(request.RoleName))
            {
                throw new InvalidOperationException($"Role '{request.RoleName}' already exists.");
            }

            int? departmentId = request.DepartmentId;
            int? designationId = request.DesignationId;
            string staffType = string.IsNullOrWhiteSpace(request.StaffType) ? "Both" : request.StaffType.Trim();

            // 1. Handle inline department creation if provided
            if (!string.IsNullOrWhiteSpace(request.NewDepartmentName))
            {
                var normDeptName = request.NewDepartmentName.Trim();
                var existingDept = await _context.Departments
                    .FirstOrDefaultAsync(d => d.DepartmentName.ToLower() == normDeptName.ToLower());
                if (existingDept != null)
                {
                    departmentId = existingDept.DepartmentId;
                    if (existingDept.StaffType != "Both" && (string.IsNullOrWhiteSpace(request.StaffType) || request.StaffType == "Both"))
                    {
                        staffType = existingDept.StaffType;
                    }
                }
                else
                {
                    var codeBase = "DEP_" + Regex.Replace(normDeptName.ToUpper(), @"[^A-Z0-9]", "_").Trim('_');
                    if (codeBase.Length > 15) codeBase = codeBase.Substring(0, 15);
                    if (await _context.Departments.AnyAsync(d => d.DepartmentCode == codeBase))
                    {
                        codeBase = $"{codeBase}_{Guid.NewGuid().ToString("N").Substring(0, 4).ToUpperInvariant()}";
                    }
                    var newDept = new Department
                    {
                        DepartmentName = normDeptName,
                        DepartmentCode = codeBase,
                        StaffType = staffType,
                        Description = $"Created via Role ({request.RoleName})",
                        IsActive = true,
                        CreatedAt = DateTime.UtcNow
                    };
                    _context.Departments.Add(newDept);
                    await _context.SaveChangesAsync();
                    departmentId = newDept.DepartmentId;
                }
            }
            else if (departmentId.HasValue && departmentId.Value > 0)
            {
                var existingDept = await _context.Departments.FindAsync(departmentId.Value);
                if (existingDept != null && existingDept.StaffType != "Both" && (string.IsNullOrWhiteSpace(request.StaffType) || request.StaffType == "Both"))
                {
                    staffType = existingDept.StaffType;
                }
            }

            // 2. Handle inline designation creation if provided
            if (!string.IsNullOrWhiteSpace(request.NewDesignationName))
            {
                var normDesigName = request.NewDesignationName.Trim();
                var existingDesig = await _context.Designations
                    .FirstOrDefaultAsync(d => d.Name.ToLower() == normDesigName.ToLower() && (departmentId == null || d.DepartmentId == departmentId));
                if (existingDesig != null)
                {
                    designationId = existingDesig.Id;
                }
                else
                {
                    var newDesig = new Designation
                    {
                        Name = normDesigName,
                        DepartmentId = departmentId,
                        StaffType = staffType,
                        IsActive = true,
                        CreatedAt = DateTime.UtcNow
                    };
                    _context.Designations.Add(newDesig);
                    await _context.SaveChangesAsync();
                    designationId = newDesig.Id;
                }
            }
            else if (designationId.HasValue && designationId.Value > 0)
            {
                var existingDesig = await _context.Designations.FindAsync(designationId.Value);
                if (existingDesig != null && existingDesig.StaffType != "Both" && (string.IsNullOrWhiteSpace(request.StaffType) || request.StaffType == "Both"))
                {
                    staffType = existingDesig.StaffType;
                }
            }

            var role = new Role
            {
                RoleName = request.RoleName.Trim(),
                Description = request.Description?.Trim(),
                DepartmentId = departmentId,
                DesignationId = designationId,
                StaffType = staffType,
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };

            await _roleRepository.AddAsync(role);

            // Fetch newly saved role with department and designation navigation
            var savedRole = await _roleRepository.GetByIdAsync(role.RoleId) ?? role;
            await SafeAuditLogAsync("CreateRole", $"Role:{savedRole.RoleId}", $"Created role '{savedRole.RoleName}' (StaffType={savedRole.StaffType}).");

            return new RoleResponse
            {
                RoleId = savedRole.RoleId,
                RoleName = savedRole.RoleName,
                Description = savedRole.Description,
                DepartmentId = savedRole.DepartmentId,
                DepartmentName = savedRole.Department?.DepartmentName,
                DesignationId = savedRole.DesignationId,
                DesignationName = savedRole.Designation?.Name,
                IsSystemRole = savedRole.IsSystemRole,
                IsActive = savedRole.IsActive,
                StaffType = savedRole.StaffType,
                CreatedAt = savedRole.CreatedAt,
                UpdatedAt = savedRole.UpdatedAt
            };
        }

        public async Task<RoleResponse?> UpdateRoleAsync(int id, UpdateRoleRequest request, bool actingIsSuperAdmin = false)
        {
            var role = await _roleRepository.GetByIdAsync(id);
            if (role == null) return null;

            if (IsSuperAdminRole(role) && !actingIsSuperAdmin)
            {
                throw new UnauthorizedAccessException("Only a Super Admin can modify the Super Admin role.");
            }

            var trimmedRoleName = request.RoleName.Trim();
            if (!string.Equals(role.RoleName.Trim(), trimmedRoleName, StringComparison.OrdinalIgnoreCase)
                && await _roleRepository.RoleExistsAsync(trimmedRoleName))
            {
                throw new InvalidOperationException($"Role '{trimmedRoleName}' already exists.");
            }

            int? departmentId = request.DepartmentId ?? role.DepartmentId;
            int? designationId = request.DesignationId ?? role.DesignationId;
            string staffType = !string.IsNullOrWhiteSpace(request.StaffType) ? request.StaffType.Trim() : role.StaffType;

            // 1. Handle inline department creation if provided
            if (!string.IsNullOrWhiteSpace(request.NewDepartmentName))
            {
                var normDeptName = request.NewDepartmentName.Trim();
                var existingDept = await _context.Departments
                    .FirstOrDefaultAsync(d => d.DepartmentName.ToLower() == normDeptName.ToLower());
                if (existingDept != null)
                {
                    departmentId = existingDept.DepartmentId;
                }
                else
                {
                    var codeBase = "DEP_" + Regex.Replace(normDeptName.ToUpper(), @"[^A-Z0-9]", "_").Trim('_');
                    if (codeBase.Length > 15) codeBase = codeBase.Substring(0, 15);
                    if (await _context.Departments.AnyAsync(d => d.DepartmentCode == codeBase))
                    {
                        codeBase = $"{codeBase}_{Guid.NewGuid().ToString("N").Substring(0, 4).ToUpperInvariant()}";
                    }
                    var newDept = new Department
                    {
                        DepartmentName = normDeptName,
                        DepartmentCode = codeBase,
                        StaffType = staffType,
                        Description = $"Created via Role ({request.RoleName})",
                        IsActive = true,
                        CreatedAt = DateTime.UtcNow
                    };
                    _context.Departments.Add(newDept);
                    await _context.SaveChangesAsync();
                    departmentId = newDept.DepartmentId;
                }
            }

            // 2. Handle inline designation creation if provided
            if (!string.IsNullOrWhiteSpace(request.NewDesignationName))
            {
                var normDesigName = request.NewDesignationName.Trim();
                var existingDesig = await _context.Designations
                    .FirstOrDefaultAsync(d => d.Name.ToLower() == normDesigName.ToLower() && (departmentId == null || d.DepartmentId == departmentId));
                if (existingDesig != null)
                {
                    designationId = existingDesig.Id;
                }
                else
                {
                    var newDesig = new Designation
                    {
                        Name = normDesigName,
                        DepartmentId = departmentId,
                        StaffType = staffType,
                        IsActive = true,
                        CreatedAt = DateTime.UtcNow
                    };
                    _context.Designations.Add(newDesig);
                    await _context.SaveChangesAsync();
                    designationId = newDesig.Id;
                }
            }

            role.RoleName = request.RoleName.Trim();
            if (request.Description != null) role.Description = request.Description.Trim();
            role.DepartmentId = departmentId;
            role.DesignationId = designationId;
            role.StaffType = staffType;
            if (request.IsActive.HasValue) role.IsActive = request.IsActive.Value;
            role.UpdatedAt = DateTime.UtcNow;

            await _roleRepository.UpdateAsync(role);

            var savedRole = await _roleRepository.GetByIdAsync(role.RoleId) ?? role;
            RbacCacheKeys.BumpPermissionVersion(_memoryCache);
            await SafeAuditLogAsync("UpdateRole", $"Role:{savedRole.RoleId}", $"Updated role '{savedRole.RoleName}' (IsActive={savedRole.IsActive}, StaffType={savedRole.StaffType}).");

            return new RoleResponse
            {
                RoleId = savedRole.RoleId,
                RoleName = savedRole.RoleName,
                Description = savedRole.Description,
                DepartmentId = savedRole.DepartmentId,
                DepartmentName = savedRole.Department?.DepartmentName,
                DesignationId = savedRole.DesignationId,
                DesignationName = savedRole.Designation?.Name,
                IsSystemRole = savedRole.IsSystemRole,
                IsActive = savedRole.IsActive,
                StaffType = savedRole.StaffType,
                CreatedAt = savedRole.CreatedAt,
                UpdatedAt = savedRole.UpdatedAt
            };
        }

        public async Task<bool> DeleteRoleAsync(int id, bool actingIsSuperAdmin = false)
        {
            var role = await _roleRepository.GetByIdAsync(id);
            if (role == null) return false;

            if (IsSuperAdminRole(role) && !actingIsSuperAdmin)
            {
                throw new UnauthorizedAccessException("Only a Super Admin can delete the Super Admin role.");
            }

            if (role.IsSystemRole)
            {
                throw new InvalidOperationException($"System role '{role.RoleName}' cannot be deleted.");
            }

            await _roleRepository.DeleteAsync(id);
            RbacCacheKeys.BumpPermissionVersion(_memoryCache);
            await SafeAuditLogAsync("DeleteRole", $"Role:{id}", $"Deleted role '{role.RoleName}'.", "Warning");
            return true;
        }

        public async Task<List<RoleCardDto>> GetRoleCardsAsync(int? campusId = null, int? boardId = null, int? academicYearId = null)
        {
            var cards = await _permissionRepository.GetRoleCardsAsync(campusId, boardId, academicYearId);
            var roles = await _roleRepository.GetAllAsync(includeInactive: true);
            var roleMap = roles.ToDictionary(r => r.RoleId);

            foreach (var card in cards)
            {
                if (roleMap.TryGetValue(card.RoleId, out var r))
                {
                    if (string.IsNullOrWhiteSpace(card.StaffType) || card.StaffType == "Both")
                    {
                        card.StaffType = r.StaffType;
                    }
                    card.DepartmentId = r.DepartmentId;
                    card.DepartmentName = r.Department?.DepartmentName;
                    card.DesignationId = r.DesignationId;
                    card.DesignationName = r.Designation?.Name;
                }
            }

            return cards;
        }

        public async Task<RolePermissionsMatrixResponseDto> GetRolePermissionMatrixAsync(int roleId, int? userId = null)
        {
            var role = await _roleRepository.GetByIdAsync(roleId);
            if (role == null)
            {
                throw new KeyNotFoundException($"Role with ID {roleId} was not found.");
            }

            string? targetUserName = null;
            bool isMemberOverrideMode = false;

            if (userId.HasValue && userId.Value > 0)
            {
                var user = await _userRepository.GetByIdAsync(userId.Value);
                if (user != null)
                {
                    targetUserName = user.FullName;
                    isMemberOverrideMode = true;
                }
            }

            var permissions = await _permissionRepository.GetRolePermissionMatrixAsync(roleId, userId);

            return new RolePermissionsMatrixResponseDto
            {
                RoleId = role.RoleId,
                RoleName = role.RoleName,
                TargetUserId = userId,
                TargetUserName = targetUserName,
                IsMemberOverrideMode = isMemberOverrideMode,
                Permissions = permissions
            };
        }

        public async Task<bool> UpdateRolePermissionsAsync(int roleId, UpdateRolePermissionsRequest request, bool actingIsSuperAdmin = false)
        {
            var role = await _roleRepository.GetByIdAsync(roleId);
            if (role == null)
            {
                throw new KeyNotFoundException($"Role with ID {roleId} was not found.");
            }

            if (IsSuperAdminRole(role) && !actingIsSuperAdmin)
            {
                throw new UnauthorizedAccessException("Only a Super Admin can modify Super Admin role permissions.");
            }

            var normalizedModules = request.GetNormalizedModules();

            // Enforce dependencies: Add/Edit/Delete require View
            EnforceViewDependency(normalizedModules);

            await _permissionRepository.UpdateRolePermissionsAsync(roleId, normalizedModules);
            RbacCacheKeys.BumpPermissionVersion(_memoryCache);
            await SafeAuditLogAsync("UpdateRolePermissions", $"Role:{roleId}", $"Updated permissions for role '{role.RoleName}' ({normalizedModules.Count} entries).");
            return true;
        }

        public async Task<UserRoleAssignmentsResponseDto> GetUserRoleAssignmentsAsync(GetUserRoleAssignmentsRequestDto request)
        {
            return await _permissionRepository.GetUserRoleAssignmentsAsync(request);
        }

        public async Task<UserRoleDetailsDto?> GetUserRoleDetailsAsync(int userId)
        {
            return await _permissionRepository.GetUserRoleDetailsAsync(userId);
        }

        public async Task<List<UserRoleAssignmentDto>> GetRoleMembersAsync(int roleId, int? campusId = null, int? boardId = null, int? academicYearId = null)
        {
            return await _permissionRepository.GetRoleMembersAsync(roleId, campusId, boardId, academicYearId);
        }

        public async Task<List<ModulePermissionMatrixDto>> GetUserPermissionsAsync(int userId)
        {
            return await _permissionRepository.GetUserPermissionsAsync(userId);
        }

        public async Task<bool> AssignUserRoleAsync(int userId, int? roleId, string? roleCode = null, bool actingIsSuperAdmin = false)
        {
            var user = await _userRepository.GetByIdAsync(userId);
            if (user == null)
            {
                throw new KeyNotFoundException($"User with ID {userId} was not found.");
            }

            var currentRole = user.RoleId > 0 ? await _roleRepository.GetByIdAsync(user.RoleId) : null;
            if (IsSuperAdminRole(currentRole) && !actingIsSuperAdmin)
            {
                throw new UnauthorizedAccessException("Only a Super Admin can reassign a Super Admin account.");
            }

            int resolvedRoleId = roleId ?? 0;
            if (resolvedRoleId <= 0 && !string.IsNullOrWhiteSpace(roleCode))
            {
                var normalizedCode = roleCode.Trim().ToUpperInvariant();
                var allRoles = await _roleRepository.GetAllAsync();
                var matched = allRoles.FirstOrDefault(r =>
                    r.RoleName.ToUpperInvariant().Replace(" ", "_").Replace("/", "_").Replace("-", "_") == normalizedCode ||
                    r.RoleName.Equals(roleCode, StringComparison.OrdinalIgnoreCase));

                if (matched != null)
                {
                    resolvedRoleId = matched.RoleId;
                }
            }

            if (resolvedRoleId <= 0)
            {
                throw new KeyNotFoundException($"Valid Role or RoleCode must be provided to assign role.");
            }

            var role = await _roleRepository.GetByIdAsync(resolvedRoleId);
            if (role == null)
            {
                throw new KeyNotFoundException($"Role with ID {resolvedRoleId} was not found.");
            }

            if (IsSuperAdminRole(role) && !actingIsSuperAdmin)
            {
                throw new UnauthorizedAccessException("Only a Super Admin can assign the Super Admin role.");
            }

            var assigned = await _permissionRepository.AssignUserRoleAsync(userId, resolvedRoleId);
            if (assigned && user.StaffId.HasValue && user.StaffId.Value > 0)
            {
                await _userRepository.UpdateRoleByStaffIdAsync(user.StaffId.Value, resolvedRoleId);
            }
            if (assigned)
            {
                RbacCacheKeys.InvalidateUserSessionCache(_memoryCache, user.CollegeId, userId);
                RbacCacheKeys.BumpPermissionVersion(_memoryCache);
                await SafeAuditLogAsync("AssignUserRole", $"User:{userId}", $"Assigned role '{role.RoleName}' (ID={resolvedRoleId}) to user '{user.FullName}' (previous role='{currentRole?.RoleName ?? "None"}').", "Warning");
            }
            return assigned;
        }

        public async Task<bool> RemoveUserRoleAsync(int userId, string? roleCode = null, bool actingIsSuperAdmin = false)
        {
            var user = await _userRepository.GetByIdAsync(userId);
            if (user == null)
            {
                throw new KeyNotFoundException($"User with ID {userId} was not found.");
            }

            var currentRole = user.RoleId > 0 ? await _roleRepository.GetByIdAsync(user.RoleId) : null;
            if (IsSuperAdminRole(currentRole) && !actingIsSuperAdmin)
            {
                throw new UnauthorizedAccessException("Only a Super Admin can remove the Super Admin role from an account.");
            }

            var removed = await _permissionRepository.RemoveUserRoleAsync(userId);
            if (removed)
            {
                RbacCacheKeys.InvalidateUserSessionCache(_memoryCache, user.CollegeId, userId);
                RbacCacheKeys.BumpPermissionVersion(_memoryCache);
                await SafeAuditLogAsync("RemoveUserRole", $"User:{userId}", $"Removed role '{currentRole?.RoleName ?? "Unknown"}' from user '{user.FullName}'.", "Warning");
            }
            return removed;
        }

        public async Task<bool> SaveUserPermissionOverridesAsync(int userId, SaveUserPermissionOverridesRequest request, int? adminUserId = null, bool actingIsSuperAdmin = false)
        {
            var user = await _userRepository.GetByIdAsync(userId);
            if (user == null)
            {
                throw new KeyNotFoundException($"User with ID {userId} was not found.");
            }

            var targetRole = user.RoleId > 0 ? await _roleRepository.GetByIdAsync(user.RoleId) : null;
            if (IsSuperAdminRole(targetRole) && !actingIsSuperAdmin)
            {
                throw new UnauthorizedAccessException("Only a Super Admin can modify permission overrides for a Super Admin account.");
            }

            var normalizedOverrides = request.GetNormalizedOverrides();
            EnforceViewDependency(normalizedOverrides);
            await _permissionRepository.SaveUserPermissionOverridesAsync(userId, normalizedOverrides, adminUserId, request.Notes);
            RbacCacheKeys.BumpPermissionVersion(_memoryCache);
            await SafeAuditLogAsync("SaveUserPermissionOverrides", $"User:{userId}", $"Saved {normalizedOverrides.Count} permission override entries for user '{user.FullName}'.");
            return true;
        }

        public async Task<bool> ResetUserPermissionOverridesAsync(int userId, bool actingIsSuperAdmin = false)
        {
            var user = await _userRepository.GetByIdAsync(userId);
            if (user == null)
            {
                throw new KeyNotFoundException($"User with ID {userId} was not found.");
            }

            var targetRole = user.RoleId > 0 ? await _roleRepository.GetByIdAsync(user.RoleId) : null;
            if (IsSuperAdminRole(targetRole) && !actingIsSuperAdmin)
            {
                throw new UnauthorizedAccessException("Only a Super Admin can reset permission overrides for a Super Admin account.");
            }

            var reset = await _permissionRepository.ResetUserPermissionOverridesAsync(userId);
            RbacCacheKeys.BumpPermissionVersion(_memoryCache);
            await SafeAuditLogAsync("ResetUserPermissionOverrides", $"User:{userId}", $"Reset permission overrides to role defaults for user '{user.FullName}'.");
            return reset;
        }

        public List<object> GetModulesMetadata()
        {
            var actions = new[] { "view", "create", "edit", "delete" };
            return new List<object>
            {
                new { id = "dashboard", name = "Dashboard", route = "/dashboard", section = "Overview", availableActions = actions,
                    screens = new[] {
                        new { id = "overview", name = "Overview & Metrics", availableActions = actions },
                        new { id = "analytics", name = "Analytics & BI", availableActions = actions }
                    }
                },
                new { id = "board-academic-year", name = "Board & Academic Year", route = "/dashboard/board-academic-year", section = "Academic", availableActions = actions,
                    screens = new[] {
                        new { id = "boards-master", name = "Boards & Universities", availableActions = actions },
                        new { id = "academic-years", name = "Academic Years & Sessions", availableActions = actions }
                    }
                },
                new { id = "group-management", name = "Group Management", route = "/dashboard/courses", section = "Academic", availableActions = actions,
                    screens = new[] {
                        new { id = "courses", name = "Courses & Groups", availableActions = actions },
                        new { id = "batches", name = "Batches & Streams", availableActions = actions }
                    }
                },
                new { id = "subject-management", name = "Subject Management", route = "/dashboard/subjects", section = "Academic", availableActions = actions,
                    screens = new[] {
                        new { id = "subjects", name = "Subjects Directory", availableActions = actions },
                        new { id = "subject-assignment", name = "Faculty Subject Allocation", availableActions = actions }
                    }
                },
                new { id = "section-room", name = "Section & Room", route = "/dashboard/sections", section = "Academic", availableActions = actions,
                    screens = new[] {
                        new { id = "sections", name = "Sections Directory", availableActions = actions },
                        new { id = "rooms", name = "Classrooms & Labs", availableActions = actions }
                    }
                },
                new { id = "timetable", name = "Timetable", route = "/dashboard/timetable", section = "Academic", availableActions = actions,
                    screens = new[] {
                        new { id = "view-timetable", name = "Weekly Timetable View", availableActions = actions },
                        new { id = "setup-timetable", name = "Period Slots & Timetable Setup", availableActions = actions },
                        new { id = "draft-timetable", name = "Draft Schedules & Revisions", availableActions = actions },
                        new { id = "generate-timetable", name = "Auto Schedule Generator", availableActions = actions },
                        new { id = "faculty-timetable", name = "Faculty Timetable & Substitutions", availableActions = actions }
                    }
                },
                new { id = "holiday-management", name = "Holiday Management", route = "/dashboard/holidays", section = "Academic", availableActions = actions,
                    screens = new[] {
                        new { id = "academic-holidays", name = "Holidays Calendar", availableActions = actions }
                    }
                },
                new { id = "inventory-management", name = "Inventory Management", route = "/dashboard/inventory-management", section = "Academic", availableActions = actions,
                    screens = new[] {
                        new { id = "inventory-items", name = "Items Catalog & Stocks", availableActions = actions },
                        new { id = "stock-movements", name = "Stock Movements & Issues", availableActions = actions },
                        new { id = "purchase-orders", name = "Vendors & Purchase Orders", availableActions = actions }
                    }
                },
                new { id = "student-admission", name = "Student Admission", route = "/dashboard/admission", section = "Student", availableActions = actions,
                    screens = new[] {
                        new { id = "admission-pipeline", name = "Admission Inquiries & Forms", availableActions = actions },
                        new { id = "admission-approval", name = "Verification & Approval", availableActions = actions }
                    }
                },
                new { id = "student-management", name = "Student Management", route = "/dashboard/students", section = "Student", availableActions = actions,
                    screens = new[] {
                        new { id = "student-directory", name = "Student Directory", availableActions = actions },
                        new { id = "student-profile", name = "Student Profile & Bio", availableActions = actions },
                        new { id = "student-enrollment", name = "Enrollment & Documents", availableActions = actions }
                    }
                },
                new { id = "section-allocation", name = "Section Allocation", route = "/dashboard/section-allocation", section = "Student", availableActions = actions,
                    screens = new[] {
                        new { id = "student-allocation", name = "Allocate Sections", availableActions = actions },
                        new { id = "allocated-list", name = "Allocated Students Register", availableActions = actions },
                        new { id = "roll-numbers", name = "Roll Numbers", availableActions = actions }
                    }
                },
                new { id = "attendance", name = "Attendance", route = "/dashboard/attendance/student", section = "Student", availableActions = actions,
                    screens = new[] {
                        new { id = "student-attendance", name = "Daily Attendance Entry", availableActions = actions },
                        new { id = "attendance-overview", name = "Student Attendance Overview", availableActions = actions },
                        new { id = "attendance-reports", name = "Attendance Reports & Defaulters", availableActions = actions }
                    }
                },
                new { id = "promotion", name = "Promotion", route = "/dashboard/promotion", section = "Student", availableActions = actions,
                    screens = new[] {
                        new { id = "eligible", name = "Promotion Eligibility", availableActions = actions },
                        new { id = "single", name = "Single Student Promotion", availableActions = actions },
                        new { id = "allocation", name = "Section Allocation on Promotion", availableActions = actions },
                        new { id = "history", name = "Promotion History & Audits", availableActions = actions },
                        new { id = "report", name = "Promotion Analytics Report", availableActions = actions }
                    }
                },
                new { id = "transport", name = "Transport", route = "/dashboard/transport", section = "Student", availableActions = actions,
                    screens = new[] {
                        new { id = "routes", name = "Bus Routes & Stops", availableActions = actions },
                        new { id = "vehicles", name = "Fleet & Vehicles", availableActions = actions },
                        new { id = "driver-assignment", name = "Driver & Bus Allocations", availableActions = actions },
                        new { id = "student-transport", name = "Student Transport Passes", availableActions = actions },
                        new { id = "live-tracking", name = "Live GPS Tracking", availableActions = actions }
                    }
                },
                new { id = "staff-management", name = "Staff Management", route = "/dashboard/staff", section = "Staff", availableActions = actions,
                    screens = new[] {
                        new { id = "teaching-staff", name = "Teaching Faculty Directory", availableActions = actions },
                        new { id = "non-teaching-staff", name = "Non-Teaching Staff Directory", availableActions = actions },
                        new { id = "staff-onboarding", name = "Staff Onboarding & Review", availableActions = actions },
                        new { id = "staff-profile", name = "Staff Profile & KYC Details", availableActions = actions }
                    }
                },
                new { id = "department-designation", name = "Department & Designation", route = "/dashboard/departments", section = "Staff", availableActions = actions,
                    screens = new[] {
                        new { id = "departments", name = "Departments Directory", availableActions = actions },
                        new { id = "designations", name = "Designations Directory", availableActions = actions }
                    }
                },
                new { id = "staff-attendance", name = "Staff Attendance", route = "/dashboard/attendance/staff", section = "Staff", availableActions = actions,
                    screens = new[] {
                        new { id = "my-attendance", name = "My Attendance", availableActions = actions },
                        new { id = "mark-staff-attendance", name = "Mark Staff Attendance", availableActions = actions },
                        new { id = "staff-attendance-overview", name = "Staff Attendance Overview", availableActions = actions },
                        new { id = "staff-attendance-logs", name = "Biometric Logs & Reports", availableActions = actions }
                    }
                },
                new { id = "staff-leave-management", name = "Staff Leave Management", route = "/dashboard/leave-management?tab=staff", section = "Staff", availableActions = actions,
                    screens = new[] {
                        new { id = "apply-leave", name = "Apply Leave", availableActions = actions },
                        new { id = "leave-applications", name = "Leave Applications", availableActions = actions },
                        new { id = "leave-approvals", name = "Leave Approvals", availableActions = actions },
                        new { id = "leave-balances", name = "Leave Balance & History", availableActions = actions }
                    }
                },
                new { id = "reimbursement", name = "Staff Reimbursements", route = "/dashboard/reimbursements", section = "Staff", availableActions = actions,
                    screens = new[] {
                        new { id = "submit-claim", name = "Submit Reimbursement Claim", availableActions = actions },
                        new { id = "claim-approvals", name = "Claim Approvals Desk", availableActions = actions },
                        new { id = "disbursement-history", name = "Disbursement History", availableActions = actions }
                    }
                },
                new { id = "examination", name = "Examination", route = "/dashboard/examinations", section = "Examinations", availableActions = actions,
                    screens = new[] {
                        new { id = "exam-schedules", name = "Exam Schedules & Datesheets", availableActions = actions },
                        new { id = "hall-allocation", name = "Exam Hall Allocation", availableActions = actions },
                        new { id = "hall-tickets", name = "Hall Tickets", availableActions = actions },
                        new { id = "exam-reports", name = "Exam Cell Reports", availableActions = actions }
                    }
                },
                new { id = "marks-evaluation", name = "Marks Evaluation", route = "/dashboard/marks-entry", section = "Examinations", availableActions = actions,
                    screens = new[] {
                        new { id = "marks-entry", name = "Enter Subject Marks", availableActions = actions },
                        new { id = "marks-verification", name = "Marks Verification & Lock", availableActions = actions }
                    }
                },
                new { id = "results", name = "Results", route = "/dashboard/results", section = "Examinations", availableActions = actions,
                    screens = new[] {
                        new { id = "process-results", name = "Process & Calculate GPA", availableActions = actions },
                        new { id = "publish-results", name = "Publish Results & Memos", availableActions = actions }
                    }
                },
                new { id = "fee-management", name = "Fee Management", route = "/dashboard/fee-structure", section = "Finance", availableActions = actions,
                    screens = new[] {
                        new { id = "fee-structure", name = "Fee Structure", availableActions = actions },
                        new { id = "student-fees", name = "Student Fee Ledger", availableActions = actions },
                        new { id = "hostel-fees", name = "Hostel Fees", availableActions = actions },
                        new { id = "fee-collection", name = "Fee Collection & Receipts", availableActions = actions },
                        new { id = "fee-reports", name = "Fee Defaulters & Reports", availableActions = actions }
                    }
                },
                new { id = "payroll", name = "Payroll", route = "/dashboard/payroll", section = "Finance", availableActions = actions,
                    screens = new[] {
                        new { id = "salary-structures", name = "Salary Structures", availableActions = actions },
                        new { id = "payroll-assignments", name = "Staff Salary Mapping", availableActions = actions },
                        new { id = "payroll-generation", name = "Monthly Payroll Processing", availableActions = actions },
                        new { id = "payslips", name = "Staff Payslips", availableActions = actions },
                        new { id = "salary-revisions", name = "Revisions, Bonuses & Overtime", availableActions = actions },
                        new { id = "payroll-approvals", name = "Payroll Approvals & Bank Files", availableActions = actions }
                    }
                },
                new { id = "certificates", name = "Certificates", route = "/dashboard/certificates", section = "Documents & Reports", availableActions = actions,
                    screens = new[] {
                        new { id = "issue-certificates", name = "Generate & Issue Certificates", availableActions = actions },
                        new { id = "certificate-history", name = "Issued Certificates Register", availableActions = actions }
                    }
                },
                new { id = "reports-analytics", name = "Reports & Analytics", route = "/dashboard/reports", section = "Documents & Reports", availableActions = actions,
                    screens = new[] {
                        new { id = "academic-reports", name = "Academic & Performance Reports", availableActions = actions },
                        new { id = "administrative-reports", name = "Enrollment & Administrative", availableActions = actions },
                        new { id = "custom-reports", name = "Custom Exports & Data Dumps", availableActions = actions }
                    }
                },
                new { id = "hostel-management", name = "Hostel Management", route = "/dashboard/hostel", section = "Hostel Management", availableActions = actions,
                    screens = new[] {
                        new { id = "hostel-rooms", name = "Hostel Blocks, Rooms & Beds", availableActions = actions },
                        new { id = "bed-allocation", name = "Resident Student Allocation", availableActions = actions },
                        new { id = "hostel-attendance", name = "Hostel Night Attendance", availableActions = actions },
                        new { id = "hostel-complaints", name = "Outpass, Leaves & Complaints", availableActions = actions },
                        new { id = "hostel-reports", name = "Hostel Occupancy & Mess Dues", availableActions = actions }
                    }
                },
                new { id = "settings", name = "Settings", route = "/dashboard/settings", section = "Administration", availableActions = actions,
                    screens = new[] {
                        new { id = "landing-configuration", name = "Landing Page Configuration", availableActions = actions },
                        new { id = "login-configuration", name = "Login Page Configuration", availableActions = actions },
                        new { id = "campus-images", name = "Campus Images & Sliders", availableActions = actions },
                        new { id = "campus-configuration", name = "Campus Configuration & Branches", availableActions = actions },
                        new { id = "number-series", name = "Auto Number Series", availableActions = actions },
                        new { id = "templates", name = "Templates & Bulk Uploaders", availableActions = actions },
                        new { id = "leave-types", name = "Leave Types & Quotas", availableActions = actions },
                        new { id = "lop-configuration", name = "LOP (Loss of Pay) Configuration", availableActions = actions },
                        new { id = "attendance-timing", name = "Attendance Timings & Shifts", availableActions = actions },
                        new { id = "credentials", name = "Credentials Generator", availableActions = actions },
                        new { id = "audit-logs", name = "Audit & Security Logs", availableActions = actions }
                    }
                },
                new { id = "roles-permissions", name = "Roles & Permissions", route = "/dashboard/settings/roles-permissions", section = "Administration", availableActions = actions,
                    screens = new[] {
                        new { id = "role-management", name = "Role & Permission Matrix", availableActions = actions },
                        new { id = "user-role-assignment", name = "User Role Assignment", availableActions = actions }
                    }
                }
            };
        }

        public async Task<List<RoleModuleDto>> GetModulesForRoleAsync(int roleId)
        {
            var role = await _roleRepository.GetByIdAsync(roleId);
            if (role == null)
            {
                throw new KeyNotFoundException($"Role with ID {roleId} was not found.");
            }

            return await _permissionRepository.GetRoleModulesAsync(roleId);
        }

        public async Task<UpdateUserStatusResponse> UpdateUserStatusAsync(int userId, bool isActive, int? actingUserId, bool actingIsSuperAdmin, string? reason = null)
        {
            var target = await _permissionRepository.GetUserStatusInfoAsync(userId);
            if (target == null)
            {
                throw new KeyNotFoundException($"User with ID {userId} was not found.");
            }

            if (!isActive)
            {
                if (actingUserId.HasValue && actingUserId.Value == userId)
                {
                    throw new InvalidOperationException("You cannot deactivate your own account.");
                }

                if (target.RoleId == 1 || string.Equals(target.RoleName, "Super Admin", StringComparison.OrdinalIgnoreCase))
                {
                    throw new UnauthorizedAccessException("Super Admin accounts cannot be deactivated.");
                }

                if (target.RoleId == 2 || string.Equals(target.RoleName, "Admin", StringComparison.OrdinalIgnoreCase))
                {
                    if (!actingIsSuperAdmin)
                    {
                        throw new UnauthorizedAccessException("Only a Super Admin can deactivate an Admin account.");
                    }

                    if (await _permissionRepository.CountOtherActiveAdminsAsync(userId) == 0)
                    {
                        throw new InvalidOperationException("Cannot deactivate the last remaining active Admin account.");
                    }
                }
            }

            await _permissionRepository.UpdateUserActiveStatusAsync(userId, isActive);

            var updatedAt = DateTime.UtcNow;
            RbacCacheKeys.SetUserActiveStatus(_memoryCache, target.CollegeId, userId, isActive, TimeSpan.FromSeconds(60));
            RbacCacheKeys.BumpPermissionVersion(_memoryCache);

            if (!isActive)
            {
                try
                {
                    await _notificationHubContext.Clients.Group($"User_{userId}").SendAsync("AccountDeactivated", new
                    {
                        userId,
                        message = "Your account has been deactivated by an administrator.",
                        reason,
                        deactivatedAt = updatedAt
                    });
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to broadcast AccountDeactivated SignalR event for user {UserId}.", userId);
                }
            }

            try
            {
                var action = isActive ? "ActivateUser" : "DeactivateUser";
                var details = string.IsNullOrWhiteSpace(reason)
                    ? $"User '{target.FullName}' ({target.Email}, ID={userId}, Role={target.RoleName}) was {(isActive ? "activated" : "deactivated")}."
                    : $"User '{target.FullName}' ({target.Email}, ID={userId}, Role={target.RoleName}) was {(isActive ? "activated" : "deactivated")}. Reason: {reason}";

                await _auditLoggingService.LogAsync(
                    action: action,
                    module: "Roles & Permissions",
                    target: $"User:{userId}",
                    severity: isActive ? "Info" : "Warning",
                    status: "Success",
                    details: details);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to log audit entry for user status change on user {UserId}.", userId);
            }

            return new UpdateUserStatusResponse
            {
                UserId = userId,
                IsActive = isActive,
                Status = isActive ? "Active" : "Inactive",
                UpdatedAt = updatedAt
            };
        }

        public async Task<bool> SetModulesForRoleAsync(int roleId, UpdateRoleModulesRequest request, bool actingIsSuperAdmin = false)
        {
            var role = await _roleRepository.GetByIdAsync(roleId);
            if (role == null)
            {
                throw new KeyNotFoundException($"Role with ID {roleId} was not found.");
            }

            if (IsSuperAdminRole(role) && !actingIsSuperAdmin)
            {
                throw new UnauthorizedAccessException("Only a Super Admin can modify modules for the Super Admin role.");
            }

            var ok = await _permissionRepository.SetRoleModulesAsync(roleId, request.Modules);
            RbacCacheKeys.BumpPermissionVersion(_memoryCache);
            await SafeAuditLogAsync("SetRoleModules", $"Role:{roleId}", $"Updated applicable modules for role '{role.RoleName}' ({request.Modules?.Count ?? 0} modules).");
            return ok;
        }

        private static bool IsSuperAdminRole(Role? role)
        {
            if (role == null) return false;
            return role.RoleId == 1 || string.Equals(role.RoleName?.Trim(), "Super Admin", StringComparison.OrdinalIgnoreCase);
        }

        private static void EnforceViewDependency(List<ModulePermissionUpdateItem> items)
        {
            foreach (var item in items)
            {
                if (item.CanAdd || item.CanEdit || item.CanDelete)
                {
                    item.CanView = true;
                }
                if (!item.CanView)
                {
                    item.CanAdd = false;
                    item.CanEdit = false;
                    item.CanDelete = false;
                }
            }
        }

        private async Task SafeAuditLogAsync(string action, string target, string details, string severity = "Info")
        {
            try
            {
                await _auditLoggingService.LogAsync(
                    action: action,
                    module: "Roles & Permissions",
                    target: target,
                    severity: severity,
                    status: "Success",
                    details: details);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to log audit entry for {Action} on {Target}.", action, target);
            }
        }
    }
}
