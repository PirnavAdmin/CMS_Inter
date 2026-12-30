using CollegeManagement.API.DTOs.Authentication;
using CollegeManagement.API.DTOs.AcademicYear;
using CollegeManagement.API.DTOs.Admin;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Services.Implementations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Produces("application/json")]
    [Authorize]
    public class AuthController : ControllerBase
    {
        private readonly IAuthService _authService;
        private readonly IEmailService _emailService;
        private readonly IJwtTokenHelper _jwtTokenHelper;

        public AuthController(IAuthService authService, IEmailService emailService, IJwtTokenHelper? jwtTokenHelper = null)
        {
            _authService = authService;
            _emailService = emailService;
            _jwtTokenHelper = jwtTokenHelper!;
        }

        /// <summary>
        /// Changes the password for the currently authenticated user.
        /// </summary>
        [HttpPost("change-password")]
        public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var userId = _jwtTokenHelper.GetUserId(User);
            if (!userId.HasValue || userId.Value <= 0)
            {
                return Unauthorized(new
                {
                    Status = false,
                    Message = "User is not authenticated or user identifier claim is missing/invalid."
                });
            }

            var (success, message) = await _authService.ChangePasswordAsync(
                userId.Value,
                request.OldPassword,
                request.NewPassword,
                request.ConfirmNewPassword);

            if (!success)
            {
                return BadRequest(new
                {
                    Status = false,
                    Message = message
                });
            }

            return Ok(new
            {
                Status = true,
                Message = message
            });
        }

        /// <summary>
        /// Authenticates the user. Validates the provided Email/Mobile and Password, and ensures
        /// that the user belongs to the requested Role (e.g., Super Admin, Admin, Teacher, Student).
        /// </summary>
        [HttpPost("login")]
        [AllowAnonymous]
        [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("AuthStrictPolicy")]
        public async Task<IActionResult> Login(LoginRequest request)
        {
            var result = await _authService.LoginAsync(request);
            if (!result.Status)
            {
                return Unauthorized(new
                {
                    Status = result.Status,
                    Message = result.Message
                });
            }

            return Ok(new
            {
                Status = result.Status,
                Success = result.Status,
                Message = result.Message,
                AccessToken = result.AccessToken,
                Token = result.AccessToken,
                UserId = result.UserId,
                Name = result.Name,
                Email = result.Email,
                StaffId = result.StaffId,
                StudentId = result.StudentId,
                AdminId = result.AdminId,
                CollegeId = result.CollegeId,
                CollegeName = result.CollegeName,
                CollegeLogo = result.CollegeLogo,
                Role = result.Role,
                Roles = new[] { result.Role },
                StaffType = result.StaffType,
                Designation = result.Designation,
                EmployeeId = result.EmployeeId,
                AssignedCampusIds = result.AssignedCampusIds,
                AssignedBoardIds = result.AssignedBoardIds,
                PhotoPath = result.PhotoPath,
                PhotoUrl = result.PhotoUrl,
                User = new
                {
                    id = result.StaffId ?? result.UserId,
                    staffId = result.StaffId,
                    userId = result.UserId,
                    collegeId = result.CollegeId,
                    collegeName = result.CollegeName,
                    collegeLogo = result.CollegeLogo,
                    role = result.Role,
                    roles = new[] { result.Role },
                    staffType = result.StaffType,
                    designation = result.Designation,
                    designationId = result.DesignationId,
                    department = result.Department,
                    departmentId = result.DepartmentId,
                    campusId = result.AssignedCampusIds.FirstOrDefault(),
                    boardId = result.AssignedBoardIds.FirstOrDefault(),
                    allocatedSubjects = result.AllocatedSubjects,
                    subjects = result.AllocatedSubjects,
                    assignedCampusIds = result.AssignedCampusIds,
                    assignedBoardIds = result.AssignedBoardIds,
                    employeeId = result.EmployeeId,
                    email = result.Email,
                    name = result.Name,
                    photoPath = result.PhotoPath,
                    photoUrl = result.PhotoUrl,
                    photo = result.PhotoUrl,
                    profileStatus = result.ProfileStatus,
                    profileCompletionPercentage = result.ProfileCompletionPercentage,
                    isOnboarded = result.IsOnboarded,
                    isAdmin = result.AdminId.HasValue && result.AdminId.Value > 0
                },
                Data = new
                {
                    accessToken = result.AccessToken,
                    user = new
                    {
                        id = result.StaffId ?? result.UserId,
                        userId = result.UserId,
                        staffId = result.StaffId,
                        collegeId = result.CollegeId,
                        collegeName = result.CollegeName,
                        collegeLogo = result.CollegeLogo,
                        employeeId = result.EmployeeId,
                        name = result.Name,
                        email = result.Email,
                        role = result.Role,
                        roles = new[] { result.Role },
                        staffType = result.StaffType,
                        designation = result.Designation,
                        designationId = result.DesignationId,
                        department = result.Department,
                        departmentId = result.DepartmentId,
                        campusId = result.AssignedCampusIds.FirstOrDefault(),
                        boardId = result.AssignedBoardIds.FirstOrDefault(),
                        allocatedSubjects = result.AllocatedSubjects,
                        subjects = result.AllocatedSubjects,
                        assignedCampusIds = result.AssignedCampusIds,
                        assignedBoardIds = result.AssignedBoardIds,
                        photoPath = result.PhotoPath,
                        photoUrl = result.PhotoUrl,
                        profileStatus = result.ProfileStatus,
                        profileCompletionPercentage = result.ProfileCompletionPercentage,
                        isOnboarded = result.IsOnboarded,
                        isAdmin = result.AdminId.HasValue && result.AdminId.Value > 0
                    }
                },
                ProfileStatus = result.ProfileStatus,
                ProfileCompletionPercentage = result.ProfileCompletionPercentage,
                IsOnboarded = result.IsOnboarded
            });
        }

        /// <summary>
        /// Refreshes the JWT access token for an active user session.
        /// Accepts token in body { "token": "..." } or via Authorization header.
        /// </summary>
        [HttpPost("refresh-token")]
        [HttpPost("refresh")]
        [AllowAnonymous]
        public async Task<IActionResult> RefreshToken([FromBody] RefreshTokenRequest? request)
        {
            var token = request?.Token;
            if (string.IsNullOrWhiteSpace(token))
            {
                if (Request.Headers.TryGetValue("Authorization", out var authHeader))
                {
                    token = authHeader.ToString();
                }
            }

            if (string.IsNullOrWhiteSpace(token))
            {
                return Unauthorized(new
                {
                    Status = false,
                    Message = "No token provided for refresh."
                });
            }

            var result = await _authService.RefreshTokenAsync(token);
            if (!result.Status)
            {
                return Unauthorized(new
                {
                    Status = result.Status,
                    Message = result.Message
                });
            }

            return Ok(new
            {
                Status = result.Status,
                Success = result.Status,
                Message = result.Message,
                AccessToken = result.AccessToken,
                Token = result.AccessToken,
                UserId = result.UserId,
                Name = result.Name,
                Email = result.Email,
                StaffId = result.StaffId,
                StudentId = result.StudentId,
                AdminId = result.AdminId,
                CollegeId = result.CollegeId,
                Role = result.Role,
                Roles = new[] { result.Role },
                StaffType = result.StaffType,
                Designation = result.Designation,
                EmployeeId = result.EmployeeId,
                AssignedCampusIds = result.AssignedCampusIds,
                AssignedBoardIds = result.AssignedBoardIds,
                PhotoPath = result.PhotoPath,
                PhotoUrl = result.PhotoUrl,
                User = new
                {
                    id = result.StaffId ?? result.UserId,
                    staffId = result.StaffId,
                    userId = result.UserId,
                    collegeId = result.CollegeId,
                    role = result.Role,
                    roles = new[] { result.Role },
                    staffType = result.StaffType,
                    designation = result.Designation,
                    designationId = result.DesignationId,
                    department = result.Department,
                    departmentId = result.DepartmentId,
                    campusId = result.AssignedCampusIds.FirstOrDefault(),
                    boardId = result.AssignedBoardIds.FirstOrDefault(),
                    allocatedSubjects = result.AllocatedSubjects,
                    subjects = result.AllocatedSubjects,
                    assignedCampusIds = result.AssignedCampusIds,
                    assignedBoardIds = result.AssignedBoardIds,
                    employeeId = result.EmployeeId,
                    email = result.Email,
                    name = result.Name,
                    photoPath = result.PhotoPath,
                    photoUrl = result.PhotoUrl,
                    photo = result.PhotoUrl,
                    profileStatus = result.ProfileStatus,
                    profileCompletionPercentage = result.ProfileCompletionPercentage,
                    isOnboarded = result.IsOnboarded,
                    isAdmin = result.AdminId.HasValue && result.AdminId.Value > 0
                },
                Data = new
                {
                    accessToken = result.AccessToken,
                    user = new
                    {
                        id = result.StaffId ?? result.UserId,
                        userId = result.UserId,
                        staffId = result.StaffId,
                        collegeId = result.CollegeId,
                        employeeId = result.EmployeeId,
                        name = result.Name,
                        email = result.Email,
                        role = result.Role,
                        roles = new[] { result.Role },
                        staffType = result.StaffType,
                        designation = result.Designation,
                        designationId = result.DesignationId,
                        department = result.Department,
                        departmentId = result.DepartmentId,
                        campusId = result.AssignedCampusIds.FirstOrDefault(),
                        boardId = result.AssignedBoardIds.FirstOrDefault(),
                        allocatedSubjects = result.AllocatedSubjects,
                        subjects = result.AllocatedSubjects,
                        assignedCampusIds = result.AssignedCampusIds,
                        assignedBoardIds = result.AssignedBoardIds,
                        photoPath = result.PhotoPath,
                        photoUrl = result.PhotoUrl,
                        profileStatus = result.ProfileStatus,
                        profileCompletionPercentage = result.ProfileCompletionPercentage,
                        isOnboarded = result.IsOnboarded,
                        isAdmin = result.AdminId.HasValue && result.AdminId.Value > 0
                    }
                }
            });
        }

        /// <summary>
        /// Registers a new user.
        /// </summary>
        [HttpPost("register")]
        [AllowAnonymous]
        [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("AuthStrictPolicy")]
        public async Task<IActionResult> Register(RegisterRequest request)
        {
            var result = await _authService.RegisterAsync(request);
            if (!result.Status)
            {
                return BadRequest(new
                {
                    Status = result.Status,
                    Message = result.Message
                });
            }

            return Ok(new
            {
                Status = result.Status,
                Message = result.Message,
                UserId = result.UserId,
                Name = result.Name,
                Role = result.Role
            });
        }

        /// <summary>
        /// Initiates the forgot password process. Sends a password reset OTP to the registered email.
        /// </summary>
        [HttpPost("forgot-password")]
        [AllowAnonymous]
        [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("AuthStrictPolicy")]
        public async Task<IActionResult> ForgotPassword(ForgotPasswordRequest request)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var result = await _authService.ForgotPasswordAsync(request);
            return Ok(new
            {
                Status = true,
                Message = result.Message
            });
        }

        /// <summary>
        /// Verifies the OTP sent for password reset validation and establishes a verified reset context.
        /// </summary>
        [HttpPost("verify-otp")]
        [AllowAnonymous]
        [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("AuthStrictPolicy")]
        public async Task<IActionResult> VerifyOtp(VerifyOtpRequest request)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var result = await _authService.VerifyOtpAsync(request);
            if (!result.Status)
            {
                return BadRequest(new
                {
                    Status = result.Status,
                    Message = result.Message
                });
            }

            return Ok(new
            {
                Status = result.Status,
                Message = result.Message,
                ResetToken = result.ResetToken
            });
        }

        /// <summary>
        /// Resets the user's password using the verified reset context and new password details.
        /// </summary>
        [HttpPost("reset-password")]
        [AllowAnonymous]
        [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("AuthStrictPolicy")]
        public async Task<IActionResult> ResetPassword(ResetPasswordRequest request)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var result = await _authService.ResetPasswordAsync(request);
            if (!result.Status)
            {
                return BadRequest(new
                {
                    Status = result.Status,
                    Message = result.Message
                });
            }

            return Ok(new
            {
                Status = result.Status,
                Message = result.Message
            });
        }

        /// <summary>
        /// Retrieves a list of all registered users in the system.
        /// Restricted to Super Admin, Admin, and Principal.
        /// </summary>
        [HttpGet("users")]
        [Authorize(Roles = "Super Admin,Admin,Principal")]
        public async Task<ActionResult> GetUsers()
        {
            var users = await _authService.GetAllUsersAsync();
            return Ok(new
            {
                Status = true,
                Message = "Users retrieved successfully.",
                Data = users
            });
        }

        /// <summary>
        /// Retrieves a single user by their UserId.
        /// Restricted to Super Admin, Admin, Principal, or the authenticated user themselves.
        /// </summary>
        [HttpGet("user/{id}")]
        public async Task<ActionResult> GetUserById(int id)
        {
            var currentUserId = _jwtTokenHelper?.GetUserId(User);
            bool isPrivileged = User.IsInRole("Super Admin")
                || User.IsInRole("Admin")
                || User.IsInRole("Principal");

            if (!isPrivileged && (!currentUserId.HasValue || currentUserId.Value != id))
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    Status = false,
                    Message = "Access denied. You can only view your own user record."
                });
            }

            var user = await _authService.GetUserByIdAsync(id);
            if (user == null)
            {
                return NotFound(new
                {
                    Status = false,
                    Message = $"User with ID {id} not found."
                });
            }
            return Ok(new
            {
                Status = true,
                Message = "User details retrieved successfully.",
                Data = user
            });
        }
    }
}