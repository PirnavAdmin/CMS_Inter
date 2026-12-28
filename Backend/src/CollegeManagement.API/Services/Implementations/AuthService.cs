using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Interfaces;
using CollegeManagement.API.DTOs.Authentication;
using CollegeManagement.API.DTOs.AcademicYear;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Models;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Repositories.Implementations;
using CollegeManagement.API.Data;
using System.Data;
using Dapper;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Services.Implementations
{
    public class AuthService : IAuthService
    {
        private readonly IUserRepository _userRepository;
        private readonly IJwtTokenHelper _jwtTokenHelper;
        private readonly IOtpRepository _otpRepository;
        private readonly ILogger<AuthService> _logger;
        private readonly IConfiguration _configuration;
        private readonly AppDbContext _context;
        private readonly IEmailService? _emailService;
        private readonly IAuditLoggingService _auditService;
        private readonly ITenantContext? _tenantContext;
        private readonly ITenantCatalogService? _tenantCatalogService;

        public class VerifiedResetContext
        {
            public int UserId { get; set; }
            public string Email { get; set; } = string.Empty;
            public int OtpId { get; set; }
            public string ResetToken { get; set; } = string.Empty;
            public DateTime ExpiryTime { get; set; }
            public bool IsConsumed { get; set; }
        }

        private class StaffAuthStatusDto
        {
            public int Id { get; set; }
            public bool IsDeleted { get; set; }
            public string Status { get; set; } = string.Empty;
        }

        private class StudentAuthStatusDto
        {
            public int StudentId { get; set; }
            public bool IsActive { get; set; }
        }

        private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, VerifiedResetContext> _verifiedResetContexts = new();

        public AuthService(
            IUserRepository userRepository,
            IJwtTokenHelper jwtTokenHelper,
            IOtpRepository otpRepository,
            ILogger<AuthService> logger,
            IConfiguration configuration,
            AppDbContext context,
            IAuditLoggingService auditService,
            IEmailService? emailService = null,
            ITenantContext? tenantContext = null,
            ITenantCatalogService? tenantCatalogService = null)
        {
            _userRepository = userRepository ?? throw new ArgumentNullException(nameof(userRepository));
            _jwtTokenHelper = jwtTokenHelper ?? throw new ArgumentNullException(nameof(jwtTokenHelper));
            _otpRepository = otpRepository ?? throw new ArgumentNullException(nameof(otpRepository));
            _logger = logger ?? throw new ArgumentNullException(nameof(logger));
            _configuration = configuration ?? throw new ArgumentNullException(nameof(configuration));
            _context = context ?? throw new ArgumentNullException(nameof(context));
            _auditService = auditService;
            _emailService = emailService;
            _tenantContext = tenantContext;
            _tenantCatalogService = tenantCatalogService;
        }

        private async Task SyncUserDirectorySafeAsync(User user, string? extraEmployeeId = null)
        {
            if (_tenantCatalogService == null || user == null) return;
            try
            {
                var effectiveCollegeId = user.CollegeId ?? _tenantContext?.CollegeId ?? 0;
                var roleName = user.Role?.RoleName;
                bool isSa = string.Equals(roleName, "Super Admin", StringComparison.OrdinalIgnoreCase)
                         || string.Equals(roleName, "SuperAdmin", StringComparison.OrdinalIgnoreCase);

                if (effectiveCollegeId <= 0 && !isSa) return;

                var extras = new List<(string Identifier, string Type)>();
                if (!string.IsNullOrWhiteSpace(user.PhoneNumber)) extras.Add((user.PhoneNumber, "Phone"));
                if (!string.IsNullOrWhiteSpace(user.EmployeeId)) extras.Add((user.EmployeeId, "EmployeeId"));
                if (!string.IsNullOrWhiteSpace(extraEmployeeId)) extras.Add((extraEmployeeId, "EmployeeId"));

                await _tenantCatalogService.UpsertUserDirectoryEntriesAsync(
                    isSa ? 0 : effectiveCollegeId,
                    user.UserId > 0 ? user.UserId : null,
                    user.Email,
                    roleName,
                    isSa,
                    user.IsActive,
                    extras);
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "Non-fatal directory sync error for User {Email}", user.Email);
            }
        }

        private async Task<bool> IsLinkedDomainActiveAsync(User user, IDbConnection connection)
        {
            if (user.AdminId.HasValue && user.AdminId.Value > 0)
            {
                var admin = await connection.QueryFirstOrDefaultAsync<Admin>(
                    "sp_GetAdminAuthStatus",
                    new { p_AdminId = user.AdminId.Value },
                    commandType: CommandType.StoredProcedure);
                return admin != null && admin.IsActive;
            }
            if (user.StaffId.HasValue && user.StaffId.Value > 0)
            {
                var staff = await connection.QueryFirstOrDefaultAsync<StaffAuthStatusDto>(
                    "sp_GetStaffAuthStatus",
                    new { p_StaffId = user.StaffId.Value },
                    commandType: CommandType.StoredProcedure);
                return staff != null && !staff.IsDeleted && string.Equals(staff.Status, "Active", StringComparison.OrdinalIgnoreCase);
            }
            if (user.StudentId.HasValue && user.StudentId.Value > 0)
            {
                var student = await connection.QueryFirstOrDefaultAsync<StudentAuthStatusDto>(
                    "sp_GetStudentAuthStatus",
                    new { p_StudentId = user.StudentId.Value },
                    commandType: CommandType.StoredProcedure);
                return student != null && student.IsActive;
            }
            return true;
        }

        public async Task<AuthResult> LoginAsync(LoginRequest request)
        {
            if (request == null)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Invalid Email or Password"
                };
            }

            var rawIdentifier = request.EmailOrMobile?.Trim();
            if (string.IsNullOrWhiteSpace(rawIdentifier) || string.IsNullOrWhiteSpace(request.Password))
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Invalid Email or Password"
                };
            }

            var connection = _context.Database.GetDbConnection();
            if (connection.State != ConnectionState.Open)
            {
                await connection.OpenAsync();
            }

            var normalizedEmail = rawIdentifier.ToLowerInvariant();

            // Support Login by Employee ID, Roll No, or Mobile in addition to Email
            if (!rawIdentifier.Contains('@'))
            {
                // 1. Try Staff lookup by EmployeeId, ActiveEmployeeId, or Mobile
                var staffEmail = await connection.QueryFirstOrDefaultAsync<string>(
                    @"SELECT Email 
                      FROM Staff 
                      WHERE (LOWER(EmployeeId) = LOWER(@rawId) 
                             OR LOWER(ActiveEmployeeId) = LOWER(@rawId)
                             OR Mobile = @rawId)
                        AND IsDeleted = 0 
                      LIMIT 1;",
                    new { rawId = rawIdentifier });

                if (!string.IsNullOrWhiteSpace(staffEmail))
                {
                    normalizedEmail = staffEmail.ToLowerInvariant();
                }
                else
                {
                    // 2. Try Student lookup by AdmissionNo, RollNo, or Mobile
                    var studentEmail = await connection.QueryFirstOrDefaultAsync<string>(
                        @"SELECT Email 
                          FROM Students 
                          WHERE (LOWER(AdmissionNo) = LOWER(@rawId) 
                                 OR LOWER(RollNo) = LOWER(@rawId)
                                 OR MobileNumber = @rawId)
                            AND IsDeleted = 0 
                          LIMIT 1;",
                        new { rawId = rawIdentifier });

                    if (!string.IsNullOrWhiteSpace(studentEmail))
                    {
                        normalizedEmail = studentEmail.ToLowerInvariant();
                    }
                    else
                    {
                        // 3. Try Users lookup by PhoneNumber
                        var userByPhone = await connection.QueryFirstOrDefaultAsync<string>(
                            @"SELECT Email FROM Users WHERE PhoneNumber = @rawId AND IsActive = 1 LIMIT 1;",
                            new { rawId = rawIdentifier });

                        if (!string.IsNullOrWhiteSpace(userByPhone))
                        {
                            normalizedEmail = userByPhone.ToLowerInvariant();
                        }
                        else
                        {
                            return new AuthResult
                            {
                                Status = false,
                                Message = "Invalid Email, Employee ID, or Password"
                            };
                        }
                    }
                }
            }

            // 1. Authoritative Users table lookup
            var user = await _userRepository.GetByEmailAsync(normalizedEmail, connection);

            if (user != null)
            {
                var pwd = request.Password ?? string.Empty;
                bool pwdValid = PasswordHasher.VerifyPassword(pwd, user.PasswordHash);

                if (!pwdValid)
                {
                    // Self-healing legacy password fallback (e.g. if password was updated in admins table)
                    bool selfHealed = false;
                    var legacyAdminCheck = await connection.QueryFirstOrDefaultAsync<Admin>(
                        "sp_GetAdminAuthByEmail",
                        new { p_Email = normalizedEmail },
                        commandType: CommandType.StoredProcedure);

                    if (legacyAdminCheck != null && legacyAdminCheck.IsActive && PasswordHasher.VerifyPassword(request.Password, legacyAdminCheck.Password))
                    {
                        // Legacy admin password verified - auto-heal centralized Users table
                        user.PasswordHash = legacyAdminCheck.Password;
                        if (!user.AdminId.HasValue || user.AdminId.Value <= 0)
                        {
                            user.AdminId = legacyAdminCheck.Id;
                        }
                        await connection.ExecuteAsync(
                            "sp_UpdateUserPasswordDualWrite",
                            new { p_UserId = user.UserId, p_PasswordHash = user.PasswordHash, p_AdminId = user.AdminId, p_StudentId = (int?)null },
                            commandType: CommandType.StoredProcedure);
                        _logger.LogInformation("Self-healed password hash for admin user {Email} from legacy admins table.", normalizedEmail);
                        selfHealed = true;
                    }

                    if (!selfHealed)
                    {
                        _logger.LogWarning("Failed login attempt for {Email}: Invalid password provided.", normalizedEmail);

                        return new AuthResult
                        {
                            Status = false,
                            Message = "Invalid Email or Password"
                        };
                    }
                }

                // Verify Users account status
                if (!user.IsActive)
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Your account is inactive. Please contact your administrator."
                    };
                }

                // Linked domain active-status validation
                if (!await IsLinkedDomainActiveAsync(user, connection))
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Invalid Email or Password"
                    };
                }

                // Dynamically resolve role if needed
                if (user.Role == null && user.RoleId > 0)
                {
                    user.Role = await _userRepository.GetRoleByIdAsync(user.RoleId, connection) ?? null!;
                }

                // Enforce active college status for non-Super-Admin users
                bool isSuperAdminLogin = string.Equals(user.Role?.RoleName, "Super Admin", StringComparison.OrdinalIgnoreCase)
                                      || string.Equals(user.Role?.RoleName, "SuperAdmin", StringComparison.OrdinalIgnoreCase);
                if (!isSuperAdminLogin && user.CollegeId.HasValue && user.CollegeId.Value > 0 && _tenantCatalogService != null)
                {
                    if (!await _tenantCatalogService.IsCollegeActiveAsync(user.CollegeId.Value))
                    {
                        return new AuthResult
                        {
                            Status = false,
                            Message = "Your college account is currently inactive or suspended. Please contact your administrator."
                        };
                    }
                }

                // Update LastLogin on successful authentication
                var now = DateTime.UtcNow;
                await _userRepository.UpdateLastLoginAsync(user.UserId, now, connection);
                user.LastLogin = now;

                // Issue standardized JWT via Phase 6A helper
                
                // Issue standardized JWT via Phase 6A helper
                var assignedCampusIds = new List<int>();
                var assignedBoardIds = new List<int>();
                dynamic? staffInfo = null;
                
                if ((!user.StaffId.HasValue || user.StaffId.Value <= 0) && !string.IsNullOrWhiteSpace(user.Email))
                {
                    var staffByEmail = await connection.QueryFirstOrDefaultAsync<dynamic>(
                        "SELECT Id, Designation, EmployeeId FROM Staff WHERE Email = @Email AND IsDeleted = 0 ORDER BY Id DESC LIMIT 1", 
                        new { Email = user.Email.Trim() });
                    if (staffByEmail != null)
                    {
                        user.StaffId = (int)staffByEmail.Id;
                        if (string.IsNullOrWhiteSpace(user.Designation)) user.Designation = staffByEmail.Designation;
                        if (string.IsNullOrWhiteSpace(user.EmployeeId)) user.EmployeeId = staffByEmail.EmployeeId;
                    }
                }

                var allocSubjectsList = new List<string>();
                if (user.StaffId.HasValue && user.StaffId.Value > 0)
                {
                    staffInfo = await connection.QueryFirstOrDefaultAsync<dynamic>(
                        @"SELECT s.Id, d.DepartmentName AS Department, s.DepartmentId, s.Designation, s.DesignationId, s.EmployeeId, 
                                 s.CampusId, s.BoardId, s.StaffType, s.PhotoPath, s.ProfileStatus, s.ProfileCompletionPercentage, s.DepartmentSpecificJson 
                          FROM Staff s 
                          LEFT JOIN Departments d ON s.DepartmentId = d.DepartmentId 
                          WHERE s.Id = @Id AND s.IsDeleted = 0", 
                        new { Id = user.StaffId.Value });
                    if (staffInfo != null)
                    {
                        var freshDesig = (string?)staffInfo.Designation;
                        if (!string.IsNullOrWhiteSpace(freshDesig))
                        {
                            user.Designation = freshDesig;
                            try
                            {
                                await connection.ExecuteAsync(
                                    "UPDATE Users SET Designation = @Designation WHERE UserId = @UserId",
                                    new { Designation = freshDesig, UserId = user.UserId });
                            }
                            catch { }
                        }
                        if (!string.IsNullOrWhiteSpace((string?)staffInfo.EmployeeId))
                        {
                            user.EmployeeId = (string)staffInfo.EmployeeId;
                        }
                    }

                    try
                    {
                        var subs = await connection.QueryAsync<string>(
                            @"SELECT s.SubjectName FROM StaffSubjectAllocations a 
                              INNER JOIN Subjects s ON a.SubjectId = s.SubjectId 
                              WHERE a.StaffId = @Id AND a.IsActive = 1",
                            new { Id = user.StaffId.Value });
                        allocSubjectsList = subs.Where(s => !string.IsNullOrWhiteSpace(s)).Distinct().ToList();
                    }
                    catch { }

                    if (!allocSubjectsList.Any() && staffInfo?.DepartmentSpecificJson != null)
                    {
                        try
                        {
                            var jsonStr = (string)staffInfo.DepartmentSpecificJson;
                            using var doc = System.Text.Json.JsonDocument.Parse(jsonStr);
                            if (doc.RootElement.TryGetProperty("allocatedSubjects", out var el) || doc.RootElement.TryGetProperty("subjects", out el))
                            {
                                if (el.ValueKind == System.Text.Json.JsonValueKind.Array)
                                {
                                    allocSubjectsList = el.EnumerateArray()
                                        .Select(x => x.GetString())
                                        .Where(x => !string.IsNullOrWhiteSpace(x))
                                        .Select(x => x!)
                                        .Distinct()
                                        .ToList();
                                }
                            }
                        }
                        catch { }
                    }
                    
                    var campuses = await connection.QueryAsync<int>(
                        "SELECT CampusId FROM StaffCampusAssignments WHERE StaffId = @Id AND IsActive = 1 AND (EndDate IS NULL OR EndDate >= CURDATE())",
                        new { Id = user.StaffId.Value });
                    assignedCampusIds = campuses.Distinct().ToList();

                    if (!assignedCampusIds.Any() && staffInfo?.CampusId != null)
                    {
                        int pCId = Convert.ToInt32(staffInfo.CampusId);
                        if (pCId > 0) assignedCampusIds.Add(pCId);
                    }
                    
                    var boards = await connection.QueryAsync<int>(
                        "SELECT BoardId FROM StaffBoardAssignments WHERE StaffId = @Id",
                        new { Id = user.StaffId.Value });
                    assignedBoardIds = boards.Distinct().ToList();

                    if (!assignedBoardIds.Any() && staffInfo?.BoardId != null)
                    {
                        int pBId = Convert.ToInt32(staffInfo.BoardId);
                        if (pBId > 0) assignedBoardIds.Add(pBId);
                    }
                }
                string? resolvedPhotoPath = (string?)staffInfo?.PhotoPath;
                if (string.IsNullOrWhiteSpace(resolvedPhotoPath) && user.AdminId.HasValue && user.AdminId.Value > 0)
                {
                    resolvedPhotoPath = await connection.QueryFirstOrDefaultAsync<string>(
                        "SELECT PhotoPath FROM admins WHERE id = @Id",
                        new { Id = user.AdminId.Value });
                }
                if (string.IsNullOrWhiteSpace(resolvedPhotoPath) && (string.Equals(user.Role?.RoleName, "Admin", StringComparison.OrdinalIgnoreCase) || string.Equals(user.Role?.RoleName, "Super Admin", StringComparison.OrdinalIgnoreCase)))
                {
                    resolvedPhotoPath = await connection.QueryFirstOrDefaultAsync<string>(
                        "SELECT PhotoPath FROM admins WHERE Email = @Email AND PhotoPath IS NOT NULL AND PhotoPath != '' LIMIT 1",
                        new { Email = user.Email });
                }
                if (string.IsNullOrWhiteSpace(resolvedPhotoPath) && user.StudentId.HasValue && user.StudentId.Value > 0)
                {
                    resolvedPhotoPath = await connection.QueryFirstOrDefaultAsync<string>(
                        "SELECT Photo FROM Students WHERE StudentId = @Id",
                        new { Id = user.StudentId.Value });
                }

                if ((!user.CollegeId.HasValue || user.CollegeId.Value <= 0) && _tenantContext?.CollegeId is > 0)
                {
                    user.CollegeId = _tenantContext.CollegeId;
                }
                if ((!user.CollegeId.HasValue || user.CollegeId.Value <= 0) && assignedCampusIds.Count > 0)
                {
                    var campusCollegeId = await connection.ExecuteScalarAsync<int?>(
                        "SELECT CollegeId FROM Campuses WHERE CampusId = @CampusId LIMIT 1;",
                        new { CampusId = assignedCampusIds[0] });
                    if (campusCollegeId.HasValue && campusCollegeId.Value > 0)
                    {
                        user.CollegeId = campusCollegeId.Value;
                    }
                }

                string? collegeName = null;
                string? collegeLogo = null;
                if (user.CollegeId.HasValue && user.CollegeId.Value > 0)
                {
                    var collegeInfo = await connection.QueryFirstOrDefaultAsync<dynamic>(
                        "SELECT CollegeName, LogoUrl FROM Colleges WHERE CollegeId = @CollegeId AND IsDeleted = 0 LIMIT 1;",
                        new { CollegeId = user.CollegeId.Value });
                    if (collegeInfo != null)
                    {
                        collegeName = (string?)collegeInfo.CollegeName;
                        collegeLogo = (string?)collegeInfo.LogoUrl;
                    }
                }

                int? assignedOutletId = null;
                string? assignedOutletName = null;
                try
                {
                    var outletRow = await connection.QueryFirstOrDefaultAsync<dynamic>(
                        @"SELECT a.OutletId, o.Name AS OutletName
                          FROM CanteenStaffAssignments a
                          INNER JOIN CanteenOutlets o ON o.OutletId = a.OutletId
                          WHERE a.UserId = @UserId AND a.IsActive = 1 AND o.Code <> 'WH-01'
                          ORDER BY a.UpdatedAt DESC, a.AssignedAt DESC
                          LIMIT 1;",
                        new { UserId = user.UserId });

                    if (outletRow != null && outletRow.OutletId != null)
                    {
                        assignedOutletId = Convert.ToInt32(outletRow.OutletId);
                        assignedOutletName = (string?)outletRow.OutletName;
                    }
                }
                catch
                {
                    // Canteen tables may not exist in minimal/legacy tenant schemas
                }

                var extraClaims = assignedOutletId.HasValue && assignedOutletId.Value > 0
                    ? new[] { new System.Security.Claims.Claim("OutletId", assignedOutletId.Value.ToString()) }
                    : null;

                var token = await _jwtTokenHelper.GenerateTokenAsync(user, extraClaims);
                await SyncUserDirectorySafeAsync(user, (string?)staffInfo?.EmployeeId);

                _logger.LogInformation("Successful login for {Email} ({Role})", user.Email, user.Role?.RoleName ?? "Unknown");

                return new AuthResult
                {
                    Status = true,
                    Message = "Login Successful",
                    AccessToken = token,
                    UserId = user.UserId,
                    Name = user.FullName,
                    Email = user.Email,
                    StaffId = user.StaffId,
                    StudentId = user.StudentId,
                    AdminId = user.AdminId,
                    CollegeId = user.CollegeId,
                    CollegeName = collegeName,
                    CollegeLogo = collegeLogo,
                    Designation = (string?)staffInfo?.Designation ?? user.Designation,
                    DesignationId = staffInfo?.DesignationId != null ? Convert.ToInt32(staffInfo.DesignationId) : null,
                    Department = (string?)staffInfo?.Department ?? string.Empty,
                    DepartmentId = staffInfo?.DepartmentId != null ? Convert.ToInt32(staffInfo.DepartmentId) : null,
                    AllocatedSubjects = allocSubjectsList,
                    EmployeeId = !string.IsNullOrWhiteSpace(user.EmployeeId) ? user.EmployeeId : (string?)staffInfo?.EmployeeId,
                    Role = user.Role?.RoleName ?? (await _userRepository.GetRoleByIdAsync(user.RoleId, connection))?.RoleName ?? string.Empty,
                    StaffType = (user.AdminId.HasValue && user.AdminId.Value > 0) || string.Equals(user.Role?.RoleName, "Admin", StringComparison.OrdinalIgnoreCase) || string.Equals(user.Role?.RoleName, "Super Admin", StringComparison.OrdinalIgnoreCase)
                        ? "Admin"
                        : (user.StudentId.HasValue
                            ? "Student"
                            : (string.Equals(user.Role?.RoleName, "Parent", StringComparison.OrdinalIgnoreCase)
                                ? "Parent"
                                : (staffInfo?.StaffType ?? "Non-Teaching"))),
                    AssignedCampusIds = assignedCampusIds,
                    AssignedBoardIds = assignedBoardIds,
                    OutletId = assignedOutletId,
                    AssignedOutletId = assignedOutletId,
                    OutletName = assignedOutletName,
                    AssignedOutletName = assignedOutletName,
                    PhotoPath = resolvedPhotoPath,
                    PhotoUrl = resolvedPhotoPath,
                    ProfileStatus = (string?)staffInfo?.ProfileStatus ?? (user.AdminId.HasValue || string.Equals(user.Role?.RoleName, "Parent", StringComparison.OrdinalIgnoreCase) ? "Approved" : "PendingLink"),
                    ProfileCompletionPercentage = staffInfo?.ProfileCompletionPercentage != null ? Convert.ToInt32(staffInfo.ProfileCompletionPercentage) : 0,
                    IsOnboarded = user.AdminId.HasValue || user.StudentId.HasValue || string.Equals(user.Role?.RoleName, "Parent", StringComparison.OrdinalIgnoreCase)
                        || string.Equals((string?)staffInfo?.ProfileStatus, "Completed", StringComparison.OrdinalIgnoreCase)
                        || string.Equals((string?)staffInfo?.ProfileStatus, "Approved", StringComparison.OrdinalIgnoreCase)
                        || string.Equals((string?)staffInfo?.ProfileStatus, "Submitted", StringComparison.OrdinalIgnoreCase)
                        || string.Equals((string?)staffInfo?.ProfileStatus, "PendingApproval", StringComparison.OrdinalIgnoreCase)
                        || string.Equals((string?)staffInfo?.ProfileStatus, "UnderVerification", StringComparison.OrdinalIgnoreCase)
                };
            }

            // 2. Controlled Legacy JIT Migration (Users row does not exist)

            // 2A. Legacy Admin JIT Migration
            var legacyAdmin = await connection.QueryFirstOrDefaultAsync<Admin>(
                "sp_GetAdminAuthByEmail",
                new { p_Email = normalizedEmail },
                commandType: CommandType.StoredProcedure);

            if (legacyAdmin != null)
            {
                if (!legacyAdmin.IsActive)
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Invalid Email or Password"
                    };
                }

                if (!PasswordHasher.VerifyPassword(request.Password, legacyAdmin.Password))
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Invalid Email or Password"
                    };
                }

                // Legacy credentials verified. Never auto-promote to Super Admin by email substring.
                const string targetRoleName = "Admin";

                var canonicalRole = await _userRepository.GetRoleByNameAsync(targetRoleName, connection);
                if (canonicalRole == null)
                {
                    canonicalRole = await _userRepository.GetRoleByNameAsync("Admin", connection);
                }

                if (canonicalRole == null)
                {
                    _logger.LogError("Could not resolve canonical Admin role during JIT migration for {Email}", normalizedEmail);
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Invalid Email or Password"
                    };
                }

                var newAdminUser = new User
                {
                    FullName = legacyAdmin.Email.Split('@')[0],
                    Email = legacyAdmin.Email.Trim().ToLowerInvariant(),
                    PasswordHash = PasswordHasher.HashPassword(request.Password),
                    PhoneNumber = string.Empty,
                    RoleId = canonicalRole.RoleId,
                    Role = canonicalRole,
                    AdminId = legacyAdmin.Id,
                    StudentId = null,
                    StaffId = null,
                    IsFirstLogin = false,
                    IsActive = legacyAdmin.IsActive,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow,
                    LastLogin = DateTime.UtcNow
                };

                var existingUserByAdminId = await _userRepository.GetByAdminIdAsync(legacyAdmin.Id, connection);
                if (existingUserByAdminId != null)
                {
                    if (!string.Equals(existingUserByAdminId.Email, normalizedEmail, StringComparison.OrdinalIgnoreCase))
                    {
                        existingUserByAdminId.Email = normalizedEmail;
                        await connection.ExecuteAsync("UPDATE Users SET Email = @Email, UpdatedAt = UTC_TIMESTAMP() WHERE UserId = @UserId", new { Email = normalizedEmail, UserId = existingUserByAdminId.UserId });
                    }
                    newAdminUser = existingUserByAdminId;
                    if (newAdminUser.Role == null && newAdminUser.RoleId > 0)
                    {
                        newAdminUser.Role = await _userRepository.GetRoleByIdAsync(newAdminUser.RoleId, connection) ?? null!;
                    }
                }
                else
                {
                    using (var transaction = connection.BeginTransaction())
                    {
                        try
                        {
                            var newUserId = await _userRepository.CreateUserAsync(newAdminUser, connection, transaction);
                            transaction.Commit();
                            newAdminUser.UserId = newUserId;
                        }
                        catch (Exception ex)
                        {
                            transaction.Rollback();
                            _logger.LogWarning(ex, "Concurrency collision during Admin JIT user creation for {Email}. Re-reading Users row.", normalizedEmail);

                            var existingUser = await _userRepository.GetByEmailAsync(normalizedEmail, connection)
                                ?? await _userRepository.GetByAdminIdAsync(legacyAdmin.Id, connection);
                            if (existingUser != null)
                            {
                                if (!string.Equals(existingUser.Email, normalizedEmail, StringComparison.OrdinalIgnoreCase))
                                {
                                    existingUser.Email = normalizedEmail;
                                    await connection.ExecuteAsync("UPDATE Users SET Email = @Email, UpdatedAt = UTC_TIMESTAMP() WHERE UserId = @UserId", new { Email = normalizedEmail, UserId = existingUser.UserId });
                                }
                                newAdminUser = existingUser;
                                if (newAdminUser.Role == null && newAdminUser.RoleId > 0)
                                {
                                    newAdminUser.Role = await _userRepository.GetRoleByIdAsync(newAdminUser.RoleId, connection) ?? null!;
                                }
                            }
                            else
                            {
                                return new AuthResult
                                {
                                    Status = false,
                                    Message = "Invalid Email or Password"
                                };
                            }
                        }
                    }
                }

                if ((!newAdminUser.CollegeId.HasValue || newAdminUser.CollegeId.Value <= 0) && _tenantContext?.CollegeId is > 0)
                {
                    newAdminUser.CollegeId = _tenantContext.CollegeId;
                }
                var adminToken = await _jwtTokenHelper.GenerateTokenAsync(newAdminUser);
                await SyncUserDirectorySafeAsync(newAdminUser);
                return new AuthResult
                {
                    Status = true,
                    Message = "Login Successful",
                    AccessToken = adminToken,
                    UserId = newAdminUser.UserId,
                    Name = newAdminUser.FullName,
                    Role = newAdminUser.Role?.RoleName ?? canonicalRole.RoleName
                };
            }

            // 2B. Legacy Student JIT Migration
            var legacyStudent = await connection.QueryFirstOrDefaultAsync<Student>(
                "sp_GetLegacyStudentAuthByEmail",
                new { p_Email = normalizedEmail },
                commandType: CommandType.StoredProcedure);

            if (legacyStudent != null)
            {
                if (string.IsNullOrWhiteSpace(legacyStudent.Email))
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Invalid Email or Password"
                    };
                }

                if (!legacyStudent.IsActive)
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Invalid Email or Password"
                    };
                }

                if (string.IsNullOrWhiteSpace(legacyStudent.PasswordHash) ||
                    !PasswordHasher.VerifyPassword(request.Password, legacyStudent.PasswordHash))
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Invalid Email or Password"
                    };
                }

                // Legacy student credentials verified. Resolve canonical Student role dynamically
                var studentRole = await _userRepository.GetRoleByNameAsync("Student", connection);
                if (studentRole == null)
                {
                    _logger.LogError("Could not resolve canonical Student role during JIT migration for {Email}", normalizedEmail);
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Invalid Email or Password"
                    };
                }

                var newStudentUser = new User
                {
                    FullName = legacyStudent.StudentName,
                    Email = legacyStudent.Email.Trim().ToLowerInvariant(),
                    PasswordHash = PasswordHasher.HashPassword(request.Password),
                    PhoneNumber = legacyStudent.MobileNumber ?? string.Empty,
                    RoleId = studentRole.RoleId,
                    Role = studentRole,
                    StudentId = legacyStudent.StudentId,
                    StaffId = null,
                    AdminId = null,
                    IsFirstLogin = false,
                    IsActive = legacyStudent.IsActive,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow,
                    LastLogin = DateTime.UtcNow
                };

                using (var transaction = connection.BeginTransaction())
                {
                    try
                    {
                        var newUserId = await _userRepository.CreateUserAsync(newStudentUser, connection, transaction);
                        transaction.Commit();
                        newStudentUser.UserId = newUserId;
                    }
                    catch (Exception ex)
                    {
                        transaction.Rollback();
                        _logger.LogWarning(ex, "Concurrency collision during Student JIT user creation for {Email}. Re-reading Users row.", normalizedEmail);

                        var existingUser = await _userRepository.GetByEmailAsync(normalizedEmail, connection);
                        if (existingUser != null)
                        {
                            newStudentUser = existingUser;
                            if (newStudentUser.Role == null && newStudentUser.RoleId > 0)
                            {
                                newStudentUser.Role = await _userRepository.GetRoleByIdAsync(newStudentUser.RoleId, connection) ?? null!;
                            }
                        }
                        else
                        {
                            return new AuthResult
                            {
                                Status = false,
                                Message = "Invalid Email or Password"
                            };
                        }
                    }
                }

                if ((!newStudentUser.CollegeId.HasValue || newStudentUser.CollegeId.Value <= 0) && _tenantContext?.CollegeId is > 0)
                {
                    newStudentUser.CollegeId = _tenantContext.CollegeId;
                }
                var studentToken = await _jwtTokenHelper.GenerateTokenAsync(newStudentUser);
                await SyncUserDirectorySafeAsync(newStudentUser);
                return new AuthResult
                {
                    Status = true,
                    Message = "Login Successful",
                    AccessToken = studentToken,
                    UserId = newStudentUser.UserId,
                    Name = newStudentUser.FullName,
                    Role = newStudentUser.Role?.RoleName ?? studentRole.RoleName
                };
            }

            // 2C. Legacy Staff / Unknown
            // Staff has NO legacy password store and cannot be authenticated via JIT password migration
            return new AuthResult
            {
                Status = false,
                Message = "Invalid Email or Password"
            };
        }

        public async Task<AuthResult> RegisterAsync(RegisterRequest request)
        {
            if (request.Password != request.ConfirmPassword)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Password and Confirm Password do not match"
                };
            }

            var normalizedRegEmail = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
            var existingUser = await _userRepository.GetByEmailAsync(normalizedRegEmail);
            if (existingUser != null)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Email address is already registered."
                };
            }

            if (_tenantCatalogService != null && _tenantCatalogService.IsMultiTenancyEnabled)
            {
                var globalConflict = await _tenantCatalogService.FindGlobalEmailConflictAsync(normalizedRegEmail, _tenantContext?.CollegeId);
                if (globalConflict != null)
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Email address is already registered in another college account."
                    };
                }
            }

            var requestedRole = (request.Role ?? string.Empty).Trim();
            var allowedSelfRegisterRoles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "Student",
                "Parent"
            };
            if (!allowedSelfRegisterRoles.Contains(requestedRole))
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Self-registration is only permitted for Student or Parent accounts."
                };
            }

            var role = await _userRepository.GetRoleByNameAsync(requestedRole);
            if (role == null)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Selected role is invalid."
                };
            }

            var user = new User
            {
                FullName = request.FullName,
                Email = request.Email,
                PhoneNumber = request.MobileNumber,
                PasswordHash = PasswordHasher.HashPassword(request.Password),
                RoleId = role.RoleId
            };

            user.CollegeId ??= _tenantContext?.CollegeId;
            await _userRepository.AddAsync(user);
            user.Role = role;
            await SyncUserDirectorySafeAsync(user);

            return new AuthResult
            {
                Status = true,
                Message = "Registration Successful",
                UserId = user.UserId,
                Name = user.FullName,
                Role = role.RoleName
            };
        }

        public async Task<AuthResult> ForgotPasswordAsync(ForgotPasswordRequest request)
        {
            if (request == null || string.IsNullOrWhiteSpace(request.Email))
            {
                return new AuthResult
                {
                    Status = true,
                    Message = "OTP has been sent to your registered email."
                };
            }

            var normalizedEmail = request.Email.Trim().ToLowerInvariant();
            var user = await _userRepository.GetByEmailAsync(normalizedEmail);

            // Enumeration protection: If user doesn't exist or is inactive, return generic success
            if (user == null || !user.IsActive)
            {
                _logger.LogWarning("ForgotPassword skipped: no active user found for {Email} in current tenant DB.", normalizedEmail);
                return new AuthResult
                {
                    Status = true,
                    Message = "OTP has been sent to your registered email."
                };
            }

            // Check linked domain entity status
            var connection = _context.Database.GetDbConnection();
            if (connection.State != ConnectionState.Open)
            {
                await connection.OpenAsync();
            }

            if (!await IsLinkedDomainActiveAsync(user, connection))
            {
                _logger.LogWarning("ForgotPassword skipped: linked domain profile inactive for UserId {UserId} ({Email}).", user.UserId, normalizedEmail);
                return new AuthResult { Status = true, Message = "OTP has been sent to your registered email." };
            }

            // Cryptographically secure 6-digit OTP
            var otpCode = System.Security.Cryptography.RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
            var otp = new OTP
            {
                Email = normalizedEmail,
                OTPCode = otpCode,
                ExpiryTime = DateTime.UtcNow.AddMinutes(5),
                IsUsed = false
            };

            await _otpRepository.AddAsync(otp);

            _logger.LogInformation("Password reset OTP created for UserId: {UserId}", user.UserId);

            // Send email via _emailService if available
            if (_emailService != null)
            {
                try
                {
                    await _emailService.SendEmailAsync(
                        normalizedEmail,
                        "Password Reset OTP",
                        $@"
                        <h2>College Management System</h2>
                        <p>Your OTP for password reset is:</p>
                        <h1>{otpCode}</h1>
                        <p>This OTP is valid for 5 minutes.</p>");
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to deliver OTP email to {Email}", normalizedEmail);
                }
            }

            return new AuthResult
            {
                Status = true,
                Message = "OTP has been sent to your registered email."
            };
        }

        public async Task<AuthResult> VerifyOtpAsync(VerifyOtpRequest request)
        {
            if (request == null || string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Otp))
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Invalid or expired OTP"
                };
            }

            var normalizedEmail = request.Email.Trim().ToLowerInvariant();
            var otpCode = request.Otp.Trim();

            var user = await _userRepository.GetByEmailAsync(normalizedEmail);
            if (user == null || !user.IsActive)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Invalid or expired OTP"
                };
            }

            // Check domain active status
            var connection = _context.Database.GetDbConnection();
            if (connection.State != ConnectionState.Open)
            {
                await connection.OpenAsync();
            }

            if (!await IsLinkedDomainActiveAsync(user, connection))
            {
                return new AuthResult { Status = false, Message = "Invalid or expired OTP" };
            }

            var otpRecord = await _otpRepository.GetLatestActiveOtpAsync(normalizedEmail, otpCode);
            if (otpRecord == null || otpRecord.IsUsed || otpRecord.ExpiryTime <= DateTime.UtcNow)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Invalid or expired OTP"
                };
            }

            // Generate secure short-lived reset context token bound strictly to Users.UserId and normalizedEmail
            var resetToken = Guid.NewGuid().ToString("N");
            var context = new VerifiedResetContext
            {
                UserId = user.UserId,
                Email = normalizedEmail,
                OtpId = otpRecord.OTPId,
                ResetToken = resetToken,
                ExpiryTime = DateTime.UtcNow.AddMinutes(10),
                IsConsumed = false
            };

            // Store in verified contexts (index by resetToken AND by email+OTP code)
            _verifiedResetContexts[resetToken] = context;
            _verifiedResetContexts[$"email_{normalizedEmail}_{otpCode}"] = context;

            return new AuthResult
            {
                Status = true,
                Message = "OTP Verified Successfully",
                ResetToken = resetToken
            };
        }

        public async Task<AuthResult> ResetPasswordAsync(ResetPasswordRequest request)
        {
            if (request == null || string.IsNullOrWhiteSpace(request.Email))
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Email address is required."
                };
            }

            if (string.IsNullOrWhiteSpace(request.Password))
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "New password is required."
                };
            }

            if (request.Password != request.ConfirmPassword)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Password and Confirm Password do not match"
                };
            }

            if (request.Password.Length < 6)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "New password must be at least 6 characters long."
                };
            }

            var normalizedEmail = request.Email.Trim().ToLowerInvariant();
            var user = await _userRepository.GetByEmailAsync(normalizedEmail);
            if (user == null || !user.IsActive)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Invalid or expired password reset session. Please request a new OTP."
                };
            }

            // Resolve verified reset context using ResetToken or email+OTP
            VerifiedResetContext? context = null;
            if (!string.IsNullOrWhiteSpace(request.ResetToken) && _verifiedResetContexts.TryGetValue(request.ResetToken.Trim(), out var ctx1))
            {
                context = ctx1;
            }
            else if (!string.IsNullOrWhiteSpace(request.OTP) && _verifiedResetContexts.TryGetValue($"email_{normalizedEmail}_{request.OTP.Trim()}", out var ctx2))
            {
                context = ctx2;
            }

            // Enforce verified reset context requirement:
            if (context == null || context.IsConsumed || context.ExpiryTime <= DateTime.UtcNow)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Invalid or expired password reset session. Please request a new OTP."
                };
            }

            // Security binding: The verified reset context MUST match user.UserId and normalizedEmail
            if (context.UserId != user.UserId || !string.Equals(context.Email, normalizedEmail, StringComparison.OrdinalIgnoreCase))
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Invalid or expired password reset session. Please request a new OTP."
                };
            }

            // Check linked domain status
            var connection = _context.Database.GetDbConnection();
            if (connection.State != ConnectionState.Open)
            {
                await connection.OpenAsync();
            }

            if (!await IsLinkedDomainActiveAsync(user, connection))
            {
                return new AuthResult { Status = false, Message = "Account is inactive or disabled." };
            }

            // Concurrency-safe atomic consumption of reset context
            lock (context)
            {
                if (context.IsConsumed)
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Invalid or expired password reset session. Please request a new OTP."
                    };
                }
                context.IsConsumed = true;
            }
            _verifiedResetContexts.TryRemove(context.ResetToken, out _);
            _verifiedResetContexts.TryRemove($"email_{context.Email}_{request.OTP?.Trim()}", out _);

            // Compute BCrypt hash using PasswordHasher
            var newPasswordHash = PasswordHasher.HashPassword(request.Password);

            // Perform atomic update in transaction
            using (var transaction = await connection.BeginTransactionAsync())
            {
                try
                {
                    await _userRepository.UpdatePasswordWithDualWriteAsync(
                        user.UserId,
                        newPasswordHash,
                        user.AdminId,
                        user.StudentId,
                        connection,
                        transaction);

                    var otpRecord = await _otpRepository.GetByIdAsync(context.OtpId, connection, transaction);
                    if (otpRecord != null)
                    {
                        otpRecord.IsUsed = true;
                        await _otpRepository.UpdateAsync(otpRecord, connection, transaction);
                    }

                    await transaction.CommitAsync();
                }
                catch (Exception ex)
                {
                    await transaction.RollbackAsync();
                    _logger.LogError(ex, "Failed to update password for UserId: {UserId}", user.UserId);
                    return new AuthResult
                    {
                        Status = false,
                        Message = "An error occurred while resetting password."
                    };
                }
            }

            _logger.LogInformation("Password reset successfully for UserId: {UserId}", user.UserId);

            await _auditService.LogAsync(
                action: "Password Reset Completed",
                module: "Authentication",
                target: user.Email,
                severity: "Info",
                status: "Success",
                details: $"Password reset successfully completed for user {user.Email}",
                overrideUser: user.FullName ?? user.Email,
                overrideRole: user.Role?.RoleName ?? "User"
            );

            if (_emailService != null)
            {
                try
                {
                    await _emailService.SendEmailAsync(
                        normalizedEmail,
                        "Password Changed Successfully",
                        @"
                        <h2>College Management System</h2>
                        <p>Your password has been changed successfully.</p>
                        <p>If you did not make this change, please contact administration immediately.</p>");
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to send password reset confirmation email to {Email}", normalizedEmail);
                }
            }

            return new AuthResult
            {
                Status = true,
                Message = "Password Reset Successfully"
            };
        }

        public async Task<(bool Success, string Message)> ChangePasswordAsync(int userId, string oldPassword, string newPassword, string confirmPassword)
        {
            if (userId <= 0)
            {
                return (false, "Invalid user identifier.");
            }

            if (string.IsNullOrWhiteSpace(oldPassword))
            {
                return (false, "Old password is required.");
            }

            if (string.IsNullOrWhiteSpace(newPassword))
            {
                return (false, "New password is required.");
            }

            if (newPassword != confirmPassword)
            {
                return (false, "New password and confirmation password do not match.");
            }

            if (newPassword.Length < 6)
            {
                return (false, "New password must be at least 6 characters.");
            }

            if (oldPassword == newPassword)
            {
                return (false, "New password cannot be the same as the old password.");
            }

            var connection = _context.Database.GetDbConnection();
            if (connection.State != ConnectionState.Open)
            {
                await connection.OpenAsync();
            }

            // 1. Authoritative Users table lookup
            var user = await _userRepository.GetByIdAsync(userId, connection);
            if (user == null || !user.IsActive)
            {
                return (false, "User account not found or is inactive.");
            }

            // 2. Linked domain active status validation
            if (user.AdminId.HasValue && user.AdminId.Value > 0)
            {
                var admin = await connection.QueryFirstOrDefaultAsync<Admin>(
                    "sp_GetAdminAuthStatus",
                    new { p_AdminId = user.AdminId.Value },
                    commandType: CommandType.StoredProcedure);

                if (admin == null || !admin.IsActive)
                {
                    return (false, "Linked administrator account is inactive.");
                }
            }
            else if (user.StaffId.HasValue && user.StaffId.Value > 0)
            {
                var staffStatus = await connection.QueryFirstOrDefaultAsync<StaffAuthStatusDto>(
                    "sp_GetStaffAuthStatus",
                    new { p_StaffId = user.StaffId.Value },
                    commandType: CommandType.StoredProcedure);

                if (staffStatus == null || staffStatus.IsDeleted || !string.Equals(staffStatus.Status, "Active", StringComparison.OrdinalIgnoreCase))
                {
                    return (false, "Linked staff account is inactive or deleted.");
                }
            }
            else if (user.StudentId.HasValue && user.StudentId.Value > 0)
            {
                var student = await connection.QueryFirstOrDefaultAsync<StudentAuthStatusDto>(
                    "sp_GetStudentAuthStatus",
                    new { p_StudentId = user.StudentId.Value },
                    commandType: CommandType.StoredProcedure);

                if (student == null || !student.IsActive)
                {
                    return (false, "Linked student account is inactive.");
                }
            }

            // 3. Verify OldPassword strictly against Users.PasswordHash
            if (!PasswordHasher.VerifyPassword(oldPassword, user.PasswordHash))
            {
                await _auditService.LogAsync(
                    action: "Failed Password Change Attempt",
                    module: "Authentication",
                    target: user.Email,
                    severity: "Warning",
                    status: "Failed",
                    details: $"User {user.Email} provided an incorrect old password."
                );
                return (false, "Old password is incorrect.");
            }

            // 4. Hash new password
            var newPasswordHash = PasswordHasher.HashPassword(newPassword);

            // 5. Transactional atomic update
            using (var transaction = connection.BeginTransaction())
            {
                try
                {
                    var updated = await _userRepository.UpdatePasswordWithDualWriteAsync(
                        userId,
                        newPasswordHash,
                        user.AdminId,
                        user.StudentId,
                        connection,
                        transaction);

                    if (!updated)
                    {
                        transaction.Rollback();
                        return (false, "Failed to update password.");
                    }

                    transaction.Commit();

                    await _auditService.LogAsync(
                        action: "Password Changed",
                        module: "Authentication",
                        target: user.Email,
                        severity: "Info",
                        status: "Success",
                        details: $"User {user.Email} (ID: {user.UserId}) successfully changed their account password."
                    );

                    return (true, "Password changed successfully.");
                }
                catch (Exception ex)
                {
                    transaction.Rollback();
                    _logger.LogError(ex, "Transaction failed while changing password for UserId {UserId}", userId);
                    return (false, "Failed to update password.");
                }
            }
        }

        public async Task<List<UserDto>> GetAllUsersAsync()
        {
            var users = await _userRepository.GetAllUsersAsync();
            return users.Select(u => new UserDto
            {
                UserId = u.UserId,
                FullName = u.FullName,
                Email = u.Email,
                PhoneNumber = u.PhoneNumber,
                RoleName = u.Role?.RoleName ?? string.Empty
            }).ToList();
        }

        public async Task<UserDto?> GetUserByIdAsync(int id)
        {
            var u = await _userRepository.GetByIdAsync(id);
            if (u == null) return null;

            return new UserDto
            {
                UserId = u.UserId,
                FullName = u.FullName,
                Email = u.Email,
                PhoneNumber = u.PhoneNumber,
                RoleName = u.Role?.RoleName ?? string.Empty
            };
        }

        public async Task<AuthResult> RefreshTokenAsync(string token)
        {
            if (string.IsNullOrWhiteSpace(token))
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Token is required for refresh."
                };
            }

            var userId = _jwtTokenHelper.GetUserIdFromToken(token);
            if (!userId.HasValue || userId.Value <= 0)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "Invalid or unparseable token."
                };
            }

            var connection = _context.Database.GetDbConnection();
            if (connection.State != ConnectionState.Open)
            {
                await connection.OpenAsync();
            }

            var user = await _userRepository.GetByIdAsync(userId.Value, connection);
            if (user == null || !user.IsActive)
            {
                return new AuthResult
                {
                    Status = false,
                    Message = "User account not found or deactivated."
                };
            }

            if (user.Role == null && user.RoleId > 0)
            {
                user.Role = await _userRepository.GetRoleByIdAsync(user.RoleId, connection) ?? null!;
            }
            bool isSuperAdminRefresh = string.Equals(user.Role?.RoleName, "Super Admin", StringComparison.OrdinalIgnoreCase)
                                    || string.Equals(user.Role?.RoleName, "SuperAdmin", StringComparison.OrdinalIgnoreCase);
            if (!isSuperAdminRefresh && user.CollegeId.HasValue && user.CollegeId.Value > 0 && _tenantCatalogService != null)
            {
                if (!await _tenantCatalogService.IsCollegeActiveAsync(user.CollegeId.Value))
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Your college account is currently inactive or suspended."
                    };
                }
            }

            // Validate domain entity active state
            if (user.AdminId.HasValue && user.AdminId.Value > 0)
            {
                var admin = await connection.QueryFirstOrDefaultAsync<Admin>(
                    "sp_GetAdminAuthStatus",
                    new { p_AdminId = user.AdminId.Value },
                    commandType: CommandType.StoredProcedure);

                if (admin == null || !admin.IsActive)
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Admin account is inactive."
                    };
                }
            }
            else if (user.StaffId.HasValue && user.StaffId.Value > 0)
            {
                var staffStatus = await connection.QueryFirstOrDefaultAsync<StaffAuthStatusDto>(
                    "sp_GetStaffAuthStatus",
                    new { p_StaffId = user.StaffId.Value },
                    commandType: CommandType.StoredProcedure);

                if (staffStatus == null || staffStatus.IsDeleted || !string.Equals(staffStatus.Status, "Active", StringComparison.OrdinalIgnoreCase))
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Staff account is inactive or deleted."
                    };
                }
            }
            else if (user.StudentId.HasValue && user.StudentId.Value > 0)
            {
                var student = await connection.QueryFirstOrDefaultAsync<StudentAuthStatusDto>(
                    "sp_GetStudentAuthStatus",
                    new { p_StudentId = user.StudentId.Value },
                    commandType: CommandType.StoredProcedure);

                if (student == null || !student.IsActive)
                {
                    return new AuthResult
                    {
                        Status = false,
                        Message = "Student account is inactive."
                    };
                }
            }

            // Resolve role
            if (user.Role == null && user.RoleId > 0)
            {
                user.Role = await _userRepository.GetRoleByIdAsync(user.RoleId, connection) ?? null!;
            }

            
            var canonicalRoleName = user.Role?.RoleName ?? (await _userRepository.GetRoleByIdAsync(user.RoleId, connection))?.RoleName ?? "User";
            
            string? staffType = null;
            string? refreshPhotoPath = null;
            string? refreshDept = null;
            int? refreshDeptId = null;
            int? refreshDesigId = null;
            string? refreshProfileStatus = null;
            int refreshProfileCompletionPct = 0;

            if (user.AdminId.HasValue && user.AdminId.Value > 0)
            {
                refreshPhotoPath = await connection.QueryFirstOrDefaultAsync<string>(
                    "SELECT PhotoPath FROM Admins WHERE Id = @Id", new { Id = user.AdminId.Value });
            }
            else if (user.StaffId.HasValue && user.StaffId.Value > 0)
            {
                var staffInfo = await connection.QueryFirstOrDefaultAsync<dynamic>(
                    @"SELECT d.DepartmentName AS Department, s.DepartmentId, s.Designation, s.DesignationId, s.EmployeeId, s.StaffType, s.PhotoPath, s.ProfileStatus, s.ProfileCompletionPercentage 
                      FROM Staff s 
                      LEFT JOIN Departments d ON s.DepartmentId = d.DepartmentId 
                      WHERE s.Id = @Id AND s.IsDeleted = 0", 
                    new { Id = user.StaffId.Value });
                if (staffInfo != null)
                {
                    user.Designation = staffInfo.Designation;
                    user.EmployeeId = staffInfo.EmployeeId;
                    staffType = staffInfo.StaffType;
                    refreshPhotoPath = (string?)staffInfo.PhotoPath;
                    refreshDept = (string?)staffInfo.Department;
                    refreshDeptId = staffInfo.DepartmentId != null ? Convert.ToInt32(staffInfo.DepartmentId) : null;
                    refreshDesigId = staffInfo.DesignationId != null ? Convert.ToInt32(staffInfo.DesignationId) : null;
                    refreshProfileStatus = (string?)staffInfo.ProfileStatus;
                    refreshProfileCompletionPct = staffInfo.ProfileCompletionPercentage != null ? Convert.ToInt32(staffInfo.ProfileCompletionPercentage) : 0;
                }
            }

            if ((!user.CollegeId.HasValue || user.CollegeId.Value <= 0) && _tenantContext?.CollegeId is > 0)
            {
                user.CollegeId = _tenantContext.CollegeId;
            }
            int? refreshOutletId = null;
            string? refreshOutletName = null;
            try
            {
                var connOutlet = _context.Database.GetDbConnection();
                var outletRow = await connOutlet.QueryFirstOrDefaultAsync<dynamic>(
                    @"SELECT a.OutletId, o.Name AS OutletName
                      FROM CanteenStaffAssignments a
                      INNER JOIN CanteenOutlets o ON o.OutletId = a.OutletId
                      WHERE a.UserId = @UserId AND a.IsActive = 1 AND o.Code <> 'WH-01'
                      ORDER BY a.UpdatedAt DESC, a.AssignedAt DESC
                      LIMIT 1;",
                    new { UserId = user.UserId });

                if (outletRow != null && outletRow.OutletId != null)
                {
                    refreshOutletId = Convert.ToInt32(outletRow.OutletId);
                    refreshOutletName = (string?)outletRow.OutletName;
                }
            }
            catch
            {
                // Ignore if canteen tables are absent
            }

            var refreshExtraClaims = refreshOutletId.HasValue && refreshOutletId.Value > 0
                ? new[] { new System.Security.Claims.Claim("OutletId", refreshOutletId.Value.ToString()) }
                : null;
            var newToken = await _jwtTokenHelper.GenerateTokenAsync(user, refreshExtraClaims);

            _logger.LogInformation("Successfully refreshed JWT access token for UserId {UserId} ({Email})", user.UserId, user.Email);

            return new AuthResult
            {
                Status = true,
                Message = "Token refreshed successfully.",
                AccessToken = newToken,
                UserId = user.UserId,
                Name = user.FullName,
                Email = user.Email,
                StaffId = user.StaffId,
                StudentId = user.StudentId,
                AdminId = user.AdminId,
                CollegeId = user.CollegeId,
                Role = canonicalRoleName,
                StaffType = (user.AdminId.HasValue && user.AdminId.Value > 0) || string.Equals(canonicalRoleName, "Admin", StringComparison.OrdinalIgnoreCase) || string.Equals(canonicalRoleName, "Super Admin", StringComparison.OrdinalIgnoreCase)
                    ? "Admin"
                    : (staffType ?? (user.StudentId.HasValue ? "Student" : "Non-Teaching")),
                Designation = user.Designation,
                DesignationId = refreshDesigId,
                Department = refreshDept ?? string.Empty,
                DepartmentId = refreshDeptId,
                EmployeeId = user.EmployeeId,
                OutletId = refreshOutletId,
                AssignedOutletId = refreshOutletId,
                OutletName = refreshOutletName,
                AssignedOutletName = refreshOutletName,
                PhotoPath = refreshPhotoPath,
                PhotoUrl = refreshPhotoPath,
                ProfileStatus = refreshProfileStatus ?? (user.AdminId.HasValue ? "Approved" : "PendingLink"),
                ProfileCompletionPercentage = refreshProfileCompletionPct,
                IsOnboarded = user.AdminId.HasValue || user.StudentId.HasValue
                    || string.Equals(refreshProfileStatus, "Completed", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(refreshProfileStatus, "Approved", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(refreshProfileStatus, "Submitted", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(refreshProfileStatus, "PendingApproval", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(refreshProfileStatus, "UnderVerification", StringComparison.OrdinalIgnoreCase)
            };
        }
    }
}


