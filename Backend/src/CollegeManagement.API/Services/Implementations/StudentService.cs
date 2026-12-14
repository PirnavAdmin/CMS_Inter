using CollegeManagement.API.Common;
using CollegeManagement.API.DTOs.Students;
using CollegeManagement.API.DTOs.Students.Requests;
using CollegeManagement.API.DTOs.Students.Responses;
using CollegeManagement.API.Repositories;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.DTOs.Settings;


namespace CollegeManagement.API.Services
{
    public class StudentService : IStudentService
    {
        private readonly IStudentRepository _repository;
        private readonly Microsoft.AspNetCore.Hosting.IWebHostEnvironment? _environment;
        private readonly INumberSeriesService _numberSeriesService;
        private readonly IUserEmailSyncService? _userEmailSyncService;

        public StudentService(
            IStudentRepository repository,
            INumberSeriesService numberSeriesService,
            Microsoft.AspNetCore.Hosting.IWebHostEnvironment? environment = null,
            IUserEmailSyncService? userEmailSyncService = null)
        {
            _repository = repository;
            _numberSeriesService = numberSeriesService;
            _environment = environment;
            _userEmailSyncService = userEmailSyncService;
        }

        // =========================================================
        // STUDENT CRUD
        // =========================================================

        public async Task<PagedResult<StudentListItemDto>> GetPagedAsync(
            string? search = null,
            int? boardId = null,
            int? academicYearId = null,
            int? academicLevelId = null,
            int? groupId = null,
            int? programId = null,
            int? sectionId = null,
            string? status = null,
            bool? isActive = null,
            int? campusId = null,
            int pageNumber = 1,
            int pageSize = 10,
            bool? isAllocated = null)
        {
            return await _repository.GetPagedAsync(
                search,
                boardId,
                academicYearId,
                academicLevelId,
                groupId,
                programId,
                sectionId,
                status,
                isActive,
                campusId,
                pageNumber,
                pageSize,
                isAllocated);
        }

        public async Task<List<StudentListItemDto>> GetAllAsync(
            int? boardId = null,
            int? academicYearId = null,
            int? academicLevelId = null,
            int? groupId = null,
            int? programId = null,
            int? sectionId = null,
            string? status = null,
            int? campusId = null,
            string? search = null,
            bool? isAllocated = null)
        {
            return await _repository.GetAllAsync(boardId, academicYearId, academicLevelId, groupId, programId, sectionId, status, campusId, search, isAllocated);
        }

        public async Task<StudentResponse?> GetByIdAsync(int studentId)
        {
            return await _repository.GetByIdAsync(studentId);
        }

        public async Task<StudentResponse> CreateAsync(
            CreateStudentRequest request)
        {
            return await _repository.CreateAsync(request);
        }

        public async Task<StudentResponse?> UpdateAsync(
            int studentId,
            UpdateStudentRequest request)
        {
            var existing = await _repository.GetByIdAsync(studentId);
            var updated = await _repository.UpdateAsync(studentId, request);
            if (updated != null && _userEmailSyncService != null && !string.IsNullOrWhiteSpace(request.Email))
            {
                var newEmail = request.Email.Trim().ToLowerInvariant();
                var oldEmail = existing?.Email?.Trim().ToLowerInvariant();
                if (!string.Equals(oldEmail, newEmail, StringComparison.OrdinalIgnoreCase))
                {
                    await _userEmailSyncService.SyncEmailChangeAsync(new EmailChangeSyncRequest
                    {
                        StudentId = studentId,
                        OldEmail = oldEmail,
                        NewEmail = newEmail,
                        RoleName = "Student",
                        AdmissionNumber = updated.AdmissionNumber,
                        Phone = updated.MobileNumber
                    });
                }
            }
            return updated;
        }

        public async Task<bool> DeleteAsync(int studentId)
        {
            return await _repository.DeleteAsync(studentId);
        }


        // =========================================================
        // STUDENT PROFILE
        // =========================================================

        public async Task<StudentProfileDto?> GetProfileAsync(
            int studentId)
        {
            return await _repository.GetProfileAsync(studentId);
        }

        public async Task<StudentProfileDto?> UpdateProfileAsync(
            int studentId,
            StudentProfileDto request)
        {
            var existing = await _repository.GetByIdAsync(studentId);
            var updated = await _repository.UpdateProfileAsync(studentId, request);
            if (updated != null && _userEmailSyncService != null && !string.IsNullOrWhiteSpace(request.Email))
            {
                var newEmail = request.Email.Trim().ToLowerInvariant();
                var oldEmail = existing?.Email?.Trim().ToLowerInvariant();
                if (!string.Equals(oldEmail, newEmail, StringComparison.OrdinalIgnoreCase))
                {
                    await _userEmailSyncService.SyncEmailChangeAsync(new EmailChangeSyncRequest
                    {
                        StudentId = studentId,
                        OldEmail = oldEmail,
                        NewEmail = newEmail,
                        RoleName = "Student",
                        AdmissionNumber = existing?.AdmissionNumber
                    });
                }
            }
            return updated;
        }


        // =========================================================
        // ACADEMIC OPERATIONS
        // =========================================================

        public async Task<bool> ChangeSectionAsync(
            int studentId,
            ChangeSectionRequest request)
        {
            return await _repository.ChangeSectionAsync(
                studentId,
                request);
        }

        public async Task<bool> ChangeGroupAsync(
            int studentId,
            ChangeGroupRequest request)
        {
            return await _repository.ChangeGroupAsync(
                studentId,
                request);
        }

        public async Task<bool> TransferAsync(
            int studentId,
            TransferStudentRequest request)
        {
            return await _repository.TransferAsync(
                studentId,
                request);
        }


        // =========================================================
        // STUDENT STATUS
        // =========================================================

        public async Task<bool> SuspendAsync(
            int studentId,
            SuspendStudentRequest request)
        {
            return await _repository.SuspendAsync(
                studentId,
                request);
        }

        public async Task<bool> ActivateAsync(
            int studentId)
        {
            return await _repository.ActivateAsync(studentId);
        }


        // =========================================================
        // AUTHENTICATION
        // =========================================================

        public async Task<bool> ResetPasswordAsync(
            int studentId)
        {
            return await _repository.ResetPasswordAsync(studentId);
        }


        // =========================================================
        // DASHBOARD
        // =========================================================

        public async Task<StudentDashboardDto?> GetDashboardAsync(
            int studentId)
        {
            return await _repository.GetDashboardAsync(studentId);
        }


        // =========================================================
        // SEARCH STUDENTS
        // =========================================================

        public async Task<List<StudentListItemDto>> SearchAsync(
            string? search,
            int? boardId,
            int? academicYearId,
            int? academicLevelId,
            int? groupId,
            int? sectionId,
            bool? isActive,
            int? campusId = null)
        {
            return await _repository.SearchAsync(
                search,
                boardId,
                academicYearId,
                academicLevelId,
                groupId,
                sectionId,
                isActive,
                campusId);
        }


        // =========================================================
        // GET STUDENTS BY GROUP
        // =========================================================

        public async Task<List<StudentListItemDto>> GetByGroupAsync(
            int groupId)
        {
            return await _repository.GetByGroupAsync(groupId);
        }


        // =========================================================
        // GET STUDENTS BY SECTION
        // =========================================================

        public async Task<List<StudentListItemDto>> GetBySectionAsync(
            int sectionId)
        {
            return await _repository.GetBySectionAsync(sectionId);
        }


        // =========================================================
        // GET ACTIVE STUDENTS
        // =========================================================

        public async Task<List<StudentListItemDto>> GetActiveAsync(int? collegeId = null, int? campusId = null)
        {
            return await _repository.GetActiveAsync(collegeId, campusId);
        }


        // =========================================================
        // CHECK EMAIL EXISTS
        // =========================================================

        public async Task<bool> EmailExistsAsync(
            string email,
            int? excludeStudentId = null)
        {
            if (string.IsNullOrWhiteSpace(email))
                return false;

            return await _repository.EmailExistsAsync(
                email,
                excludeStudentId);
        }


        // =========================================================
        // CHECK MOBILE EXISTS
        // =========================================================

        public async Task<bool> MobileExistsAsync(
            string mobile,
            int? excludeStudentId = null)
        {
            if (string.IsNullOrWhiteSpace(mobile))
                return false;

            return await _repository.MobileExistsAsync(
                mobile,
                excludeStudentId);
        }

        // =========================================================
        // COMMON STUDENT PHOTO & DOCUMENT UPLOADS (CATEGORY B)
        // =========================================================

        private static readonly HashSet<string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
        {
            ".jpg", ".jpeg", ".png", ".webp"
        };

        private static readonly HashSet<string> AllowedDocumentExtensions = new(StringComparer.OrdinalIgnoreCase)
        {
            ".pdf", ".jpg", ".jpeg", ".png"
        };

        private static readonly Dictionary<string, string> DocumentTypeToColumnMap = new(StringComparer.OrdinalIgnoreCase)
        {
            { "BirthCertificate", "BirthCertificate" },
            { "TransferCertificate", "TransferCertificate" },
            { "StudyCertificate", "StudyCertificate" },
            { "AadhaarDocument", "AadhaarDocument" },
            { "CommunityCertificate", "CommunityCertificate" },
            { "IncomeCertificate", "IncomeCertificate" },
            { "CasteCertificate", "CasteCertificate" },
            { "TenthCertificate", "TenthCertificate" },
            { "MarksMemo", "MarksMemo" }
        };

        public async Task<StudentPhotoUploadResultDto> UploadPhotoAsync(
            int studentId,
            Microsoft.AspNetCore.Http.IFormFile file,
            System.Threading.CancellationToken ct = default)
        {
            var student = await _repository.GetByIdAsync(studentId);
            if (student == null)
            {
                throw new KeyNotFoundException($"Student with ID {studentId} not found.");
            }

            if (file == null || file.Length == 0)
            {
                throw new ArgumentException("No photo file uploaded or file is empty.");
            }

            var ext = Path.GetExtension(file.FileName);
            if (string.IsNullOrWhiteSpace(ext) || !AllowedImageExtensions.Contains(ext))
            {
                throw new ArgumentException("Invalid file format. Only JPG, JPEG, PNG, and WEBP image formats are supported.");
            }

            if (file.Length > 5 * 1024 * 1024)
            {
                throw new ArgumentException("Photo file size cannot exceed 5 MB.");
            }

            var webRoot = _environment?.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
            var uploadsFolder = Path.Combine(webRoot, "uploads", "student-photos");
            if (!Directory.Exists(uploadsFolder))
            {
                Directory.CreateDirectory(uploadsFolder);
            }

            // 1. Delete previous photo file referenced in student record if it exists
            if (!string.IsNullOrWhiteSpace(student.Photo))
            {
                try
                {
                    var oldRelPath = student.Photo.Split('?')[0].TrimStart('/', '\\').Replace('/', Path.DirectorySeparatorChar);
                    var oldFile = Path.Combine(webRoot, oldRelPath);
                    if (File.Exists(oldFile))
                    {
                        File.Delete(oldFile);
                    }
                }
                catch
                {
                    // Ignore deletion error on legacy file
                }
            }

            // 2. Delete any existing files matching student_photo_{studentId}.* or student_photo_{studentId}_*.* in uploads folder
            try
            {
                var existingFiles = Directory.GetFiles(uploadsFolder, $"student_photo_{studentId}.*")
                    .Concat(Directory.GetFiles(uploadsFolder, $"student_photo_{studentId}_*"));
                foreach (var f in existingFiles)
                {
                    try
                    {
                        File.Delete(f);
                    }
                    catch
                    {
                        // Ignore locked or inaccessible files
                    }
                }
            }
            catch
            {
                // Ignore directory scan errors
            }

            // 3. Save new photo with unique timestamped filename to prevent stale caching
            var timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            var targetFileName = $"student_photo_{studentId}_{timestamp}{ext}";
            var physicalPath = Path.Combine(uploadsFolder, targetFileName);

            using (var stream = new FileStream(physicalPath, FileMode.Create))
            {
                await file.CopyToAsync(stream, ct);
            }

            var relativePath = $"/uploads/student-photos/{targetFileName}";
            await _repository.UpdatePhotoPathAsync(studentId, relativePath);

            return new StudentPhotoUploadResultDto
            {
                StudentId = studentId,
                Uploaded = true,
                PhotoUrl = $"{relativePath}?v={timestamp}",
                Message = "Student photo uploaded successfully."
            };
        }

        public async Task<bool> RemovePhotoAsync(int studentId, System.Threading.CancellationToken ct = default)
        {
            var student = await _repository.GetByIdAsync(studentId);
            if (student == null)
            {
                throw new KeyNotFoundException($"Student with ID {studentId} not found.");
            }

            var webRoot = _environment?.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
            var uploadsFolder = Path.Combine(webRoot, "uploads", "student-photos");

            if (!string.IsNullOrWhiteSpace(student.Photo))
            {
                try
                {
                    var oldRelPath = student.Photo.Split('?')[0].TrimStart('/', '\\').Replace('/', Path.DirectorySeparatorChar);
                    var oldFile = Path.Combine(webRoot, oldRelPath);
                    if (File.Exists(oldFile))
                    {
                        File.Delete(oldFile);
                    }
                }
                catch
                {
                    // Ignore deletion error on legacy file
                }
            }

            try
            {
                if (Directory.Exists(uploadsFolder))
                {
                    var legacyFiles = Directory.GetFiles(uploadsFolder, $"student_photo_{studentId}.*")
                        .Concat(Directory.GetFiles(uploadsFolder, $"student_photo_{studentId}_*"));
                    foreach (var f in legacyFiles)
                    {
                        try { File.Delete(f); } catch { }
                    }
                }
            }
            catch
            {
                // Ignore directory scan errors
            }

            return await _repository.UpdatePhotoPathAsync(studentId, null!);
        }

        public async Task<StudentDocumentUploadResultDto> UploadDocumentAsync(
            int studentId,
            string documentType,
            Microsoft.AspNetCore.Http.IFormFile file,
            System.Threading.CancellationToken ct = default)
        {
            var student = await _repository.GetByIdAsync(studentId);
            if (student == null)
            {
                throw new KeyNotFoundException($"Student with ID {studentId} not found.");
            }

            if (string.IsNullOrWhiteSpace(documentType) || !DocumentTypeToColumnMap.TryGetValue(documentType.Trim(), out var targetColumn))
            {
                throw new ArgumentException($"Unsupported document type '{documentType}'. Supported types are: {string.Join(", ", DocumentTypeToColumnMap.Keys)}.");
            }

            if (file == null || file.Length == 0)
            {
                throw new ArgumentException("No document file uploaded or file is empty.");
            }

            var ext = Path.GetExtension(file.FileName);
            if (string.IsNullOrWhiteSpace(ext) || !AllowedDocumentExtensions.Contains(ext))
            {
                throw new ArgumentException("Invalid file format. Only PDF, JPG, JPEG, and PNG document formats are supported.");
            }

            if (file.Length > 10 * 1024 * 1024)
            {
                throw new ArgumentException("Document file size cannot exceed 10 MB.");
            }

            var webRoot = _environment?.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
            var uploadsFolder = Path.Combine(webRoot, "uploads", "student-documents");
            if (!Directory.Exists(uploadsFolder))
            {
                Directory.CreateDirectory(uploadsFolder);
            }

            // Clean up any older document files for this student and target column
            try
            {
                var existingFiles = Directory.GetFiles(uploadsFolder, $"student_doc_{studentId}_{targetColumn}.*")
                    .Concat(Directory.GetFiles(uploadsFolder, $"student_doc_{studentId}_{targetColumn}_*"));
                foreach (var f in existingFiles)
                {
                    try { File.Delete(f); } catch { }
                }
            }
            catch
            {
                // Ignore cleanup error
            }

            var timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            var targetFileName = $"student_doc_{studentId}_{targetColumn}_{timestamp}{ext}";
            var physicalPath = Path.Combine(uploadsFolder, targetFileName);

            using (var stream = new FileStream(physicalPath, FileMode.Create))
            {
                await file.CopyToAsync(stream, ct);
            }

            var relativePath = $"/uploads/student-documents/{targetFileName}";
            await _repository.UpdateDocumentPathAsync(studentId, targetColumn, relativePath);

            return new StudentDocumentUploadResultDto
            {
                StudentId = studentId,
                DocumentType = targetColumn,
                Uploaded = true,
                DocumentUrl = $"{relativePath}?v={timestamp}",
                Message = $"{targetColumn} uploaded successfully."
            };
        }

    
        // =========================================================
        // SELF-SERVICE PROFILE & CREDENTIALS
        // =========================================================

        public async Task<StudentSelfProfileResponseDto?> GetSelfProfileAsync(int studentId)
        {
            if (studentId <= 0)
                throw new ArgumentException("Invalid student ID.");

            return await _repository.GetSelfProfileAsync(studentId);
        }

        public async Task<bool> UpdateSelfProfileAsync(int studentId, StudentSelfProfileDto request)
        {
            if (studentId <= 0)
                throw new ArgumentException("Invalid student ID.");

            if (request == null)
                throw new ArgumentNullException(nameof(request));

            var student = await _repository.GetByIdAsync(studentId);
            if (student == null)
            {
                throw new KeyNotFoundException($"Student with ID {studentId} not found.");
            }

            var updated = await _repository.UpdateSelfProfileAsync(studentId, request);
            if (updated && _userEmailSyncService != null && !string.IsNullOrWhiteSpace(request.Email))
            {
                var newEmail = request.Email.Trim().ToLowerInvariant();
                var oldEmail = student.Email?.Trim().ToLowerInvariant();
                if (!string.Equals(oldEmail, newEmail, StringComparison.OrdinalIgnoreCase))
                {
                    await _userEmailSyncService.SyncEmailChangeAsync(new EmailChangeSyncRequest
                    {
                        StudentId = studentId,
                        OldEmail = oldEmail,
                        NewEmail = newEmail,
                        RoleName = "Student",
                        AdmissionNumber = student.AdmissionNumber
                    });
                }
            }
            return updated;
        }

        public async Task<IEnumerable<ParentChildDto>> GetParentChildrenAsync(int parentUserId)
        {
            return await _repository.GetParentChildrenAsync(parentUserId);
        }
    }
}
