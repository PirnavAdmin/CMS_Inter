using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Users;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Models;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Services.Implementations
{
    public class UserManagementService : IUserManagementService
    {
        private readonly IUserRepository _userRepository;
        private readonly AppDbContext? _context;
        private readonly ITenantCatalogService? _tenantCatalog;
        private readonly ITenantContext? _tenantContext;

        public UserManagementService(
            IUserRepository userRepository,
            AppDbContext? context = null,
            ITenantCatalogService? tenantCatalog = null,
            ITenantContext? tenantContext = null)
        {
            _userRepository = userRepository;
            _context = context;
            _tenantCatalog = tenantCatalog;
            _tenantContext = tenantContext;
        }

        private async Task EnsureEmailAvailableAsync(string normalizedEmail, int? excludeUserId = null, int? excludeStaffId = null)
        {
            var existingUser = await _userRepository.GetByEmailAsync(normalizedEmail);
            if (existingUser != null && (!excludeUserId.HasValue || existingUser.UserId != excludeUserId.Value))
            {
                throw new ConflictException($"Email address '{normalizedEmail}' is already registered to another user account.");
            }

            if (_context != null && !normalizedEmail.EndsWith("@college.local", StringComparison.OrdinalIgnoreCase))
            {
                bool staffExists = await _context.Staffs
                    .IgnoreQueryFilters()
                    .AsNoTracking()
                    .AnyAsync(s => !s.IsDeleted && s.Email != null && s.Email.Trim().ToLower() == normalizedEmail && (!excludeStaffId.HasValue || s.Id != excludeStaffId.Value));
                if (staffExists)
                {
                    throw new ConflictException($"Email address '{normalizedEmail}' is already registered to a staff account. Each email can only be used once.");
                }
            }

            if (_tenantCatalog != null && _tenantCatalog.IsMultiTenancyEnabled)
            {
                var globalConflict = await _tenantCatalog.FindGlobalEmailConflictAsync(normalizedEmail, _tenantContext?.CollegeId, excludeUserId);
                if (globalConflict != null)
                {
                    string collegeLabel = !string.IsNullOrWhiteSpace(globalConflict.CollegeName) ? globalConflict.CollegeName : $"College #{globalConflict.CollegeId}";
                    throw new ConflictException($"Email address '{normalizedEmail}' is already registered in '{collegeLabel}'. Each email can only be used once across all roles and colleges.");
                }
            }
        }

        public async Task<List<UserResponse>> GetAllUsersAsync()
        {
            var users = await _userRepository.GetAllUsersAsync();
            return users.Select(u => new UserResponse
            {
                UserId = u.UserId,
                FullName = u.FullName,
                Email = u.Email,
                PhoneNumber = u.PhoneNumber,
                RoleId = u.RoleId,
                RoleName = u.Role?.RoleName ?? string.Empty
            }).ToList();
        }

        public async Task<UserResponse?> GetUserByIdAsync(int id)
        {
            var user = await _userRepository.GetByIdAsync(id);
            if (user == null) return null;

            return new UserResponse
            {
                UserId = user.UserId,
                FullName = user.FullName,
                Email = user.Email,
                PhoneNumber = user.PhoneNumber,
                RoleId = user.RoleId,
                RoleName = user.Role?.RoleName ?? string.Empty
            };
        }

        public async Task<UserResponse> CreateUserAsync(CreateUserRequest request)
        {
            var normalizedEmail = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(normalizedEmail))
            {
                throw new ValidationException("Email is required.");
            }

            await EnsureEmailAvailableAsync(normalizedEmail);

            // Hashing password, in a real scenario use proper hashing like BCrypt.Net.BCrypt.HashPassword
            // But per instruction, check how it's done or use BCryptNet if available. Let's use BCrypt
            string hashedPassword = BCrypt.Net.BCrypt.HashPassword(request.Password);

            var user = new User
            {
                FullName = request.FullName,
                Email = normalizedEmail,
                PasswordHash = hashedPassword,
                PhoneNumber = request.PhoneNumber,
                RoleId = request.RoleId
            };

            await _userRepository.AddAsync(user);

            // Fetch again to get Role name
            var createdUser = await _userRepository.GetByIdAsync(user.UserId) ?? user;

            if (_tenantCatalog != null && _tenantCatalog.IsMultiTenancyEnabled && _tenantContext?.CollegeId is > 0)
            {
                await _tenantCatalog.UpsertUserDirectoryEntriesAsync(
                    _tenantContext.CollegeId.Value,
                    createdUser.UserId,
                    normalizedEmail,
                    createdUser.Role?.RoleName,
                    string.Equals(createdUser.Role?.RoleName, "Super Admin", StringComparison.OrdinalIgnoreCase),
                    true);
            }

            return new UserResponse
            {
                UserId = createdUser.UserId,
                FullName = createdUser.FullName,
                Email = createdUser.Email,
                PhoneNumber = createdUser.PhoneNumber,
                RoleId = createdUser.RoleId,
                RoleName = createdUser.Role?.RoleName ?? string.Empty
            };
        }

        public async Task<UserResponse?> UpdateUserAsync(int id, UpdateUserRequest request)
        {
            var user = await _userRepository.GetByIdAsync(id);
            if (user == null) return null;

            var normalizedEmail = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
            if (!string.Equals(user.Email, normalizedEmail, StringComparison.OrdinalIgnoreCase))
            {
                await EnsureEmailAvailableAsync(normalizedEmail, id, user.StaffId);
            }

            user.FullName = request.FullName;
            user.Email = normalizedEmail;
            user.PhoneNumber = request.PhoneNumber;
            user.RoleId = request.RoleId;

            if (!string.IsNullOrEmpty(request.Password))
            {
                user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password);
            }

            await _userRepository.UpdateAsync(user);

            if (user.StaffId.HasValue && user.StaffId.Value > 0)
            {
                await _userRepository.UpdateRoleByStaffIdAsync(user.StaffId.Value, request.RoleId);
                await _userRepository.UpdateEmailByStaffIdAsync(user.StaffId.Value, normalizedEmail);
            }

            var updatedUser = await _userRepository.GetByIdAsync(id) ?? user;

            if (_tenantCatalog != null && _tenantCatalog.IsMultiTenancyEnabled && _tenantContext?.CollegeId is > 0)
            {
                await _tenantCatalog.UpsertUserDirectoryEntriesAsync(
                    _tenantContext.CollegeId.Value,
                    updatedUser.UserId,
                    normalizedEmail,
                    updatedUser.Role?.RoleName,
                    string.Equals(updatedUser.Role?.RoleName, "Super Admin", StringComparison.OrdinalIgnoreCase),
                    updatedUser.IsActive);
            }

            return new UserResponse
            {
                UserId = updatedUser.UserId,
                FullName = updatedUser.FullName,
                Email = updatedUser.Email,
                PhoneNumber = updatedUser.PhoneNumber,
                RoleId = updatedUser.RoleId,
                RoleName = updatedUser.Role?.RoleName ?? string.Empty
            };
        }

        public async Task<bool> DeleteUserAsync(int id)
        {
            var user = await _userRepository.GetByIdAsync(id);
            if (user == null) return false;

            await _userRepository.DeleteAsync(id);
            if (_tenantCatalog != null && _tenantCatalog.IsMultiTenancyEnabled && _tenantContext?.CollegeId is > 0)
            {
                await _tenantCatalog.RemoveUserDirectoryEntriesAsync(_tenantContext.CollegeId.Value, id);
            }
            return true;
        }
    }
}
