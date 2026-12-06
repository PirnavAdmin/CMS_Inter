using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Settings;
using CollegeManagement.API.Models.Settings;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;

namespace CollegeManagement.API.Services.Implementations
{
    public class TemplateService : ITemplateService
    {
        private readonly ITemplateRepository _repository;
        private readonly IWebHostEnvironment? _environment;
        private readonly IConfiguration? _configuration;

        public TemplateService(
            ITemplateRepository repository,
            IWebHostEnvironment? environment = null,
            IConfiguration? configuration = null)
        {
            _repository = repository;
            _environment = environment;
            _configuration = configuration;
        }

        private static List<string> ExtractPlaceholders(string contentBody, List<string>? providedList)
        {
            var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            if (providedList != null && providedList.Any())
            {
                foreach (var p in providedList)
                {
                    if (!string.IsNullOrWhiteSpace(p))
                    {
                        var clean = p.Trim();
                        if (!clean.StartsWith("{{")) clean = "{{" + clean;
                        if (!clean.EndsWith("}}")) clean = clean + "}}";
                        set.Add(clean);
                    }
                }
            }

            if (!string.IsNullOrWhiteSpace(contentBody))
            {
                var matches = Regex.Matches(contentBody, @"\{\{([a-zA-Z0-9_\-]+)\}\}");
                foreach (Match m in matches)
                {
                    if (m.Success)
                    {
                        set.Add(m.Value.ToLowerInvariant());
                    }
                }
            }

            return set.ToList();
        }

        private static string SanitizeHtml(string? html)
        {
            if (string.IsNullOrWhiteSpace(html)) return string.Empty;

            // 1. Strip <script>...</script> tags and contents
            html = Regex.Replace(html, @"<script[\s\S]*?>[\s\S]*?</script>", string.Empty, RegexOptions.IgnoreCase);
            html = Regex.Replace(html, @"<script[\s\S]*?>", string.Empty, RegexOptions.IgnoreCase);

            // 2. Strip <iframe>, <object>, <embed>, <applet>, <form>, <input>, <meta>
            html = Regex.Replace(html, @"</?(iframe|object|embed|applet|form|input|meta)[\s\S]*?>", string.Empty, RegexOptions.IgnoreCase);

            // 3. Strip inline event handlers (onload, onerror, onclick, onmouseover, etc.)
            html = Regex.Replace(html, @"\s+on[a-zA-Z]+\s*=\s*(""[^""]*""|'[^']*'|[^\s>]+)", string.Empty, RegexOptions.IgnoreCase);

            // 4. Strip javascript: and vbscript: URIs in href/src
            html = Regex.Replace(html, @"(href|src)\s*=\s*[""']?\s*(javascript|vbscript|data):[^""'>]*[""']?", string.Empty, RegexOptions.IgnoreCase);

            return html.Trim();
        }

        private static TemplateResponseDto MapToDto(Template t)
        {
            List<string> placeholders;
            try
            {
                placeholders = JsonSerializer.Deserialize<List<string>>(t.PlaceholdersJson) ?? new List<string>();
            }
            catch
            {
                placeholders = new List<string>();
            }

            int ver = 1;
            if (!string.IsNullOrWhiteSpace(t.Version))
            {
                int.TryParse(t.Version.Trim().TrimStart('v', 'V'), out ver);
                if (ver < 1) ver = 1;
            }

            return new TemplateResponseDto
            {
                Id = t.Id,
                TemplateCode = t.TemplateCode,
                Title = t.Title,
                Category = t.Category,
                CertificateType = t.CertificateType,
                ContentBody = t.ContentBody,
                Placeholders = placeholders,
                LogoPath = t.LogoPath,
                DocumentFilePath = t.DocumentFilePath,
                IsDefault = t.IsDefault == true,
                IsActive = t.IsActive,
                Version = ver,
                CampusId = t.CampusId,
                CollegeId = t.CollegeId,
                CreatedAt = t.CreatedAt,
                UpdatedAt = t.UpdatedAt
            };
        }

        public async Task<TemplatePagedResponseDto> GetAllTemplatesAsync(
            int pageNumber,
            int pageSize,
            string? search,
            string? category,
            bool? isActive,
            int? campusId = null,
            CancellationToken ct = default,
            int? collegeId = null)
        {
            if (pageNumber < 1) pageNumber = 1;
            if (pageSize < 1) pageSize = 10;
            if (pageSize > 100) pageSize = 100;

            await _repository.EnsureSeedsAsync(collegeId, ct);

            return await _repository.GetAllAsync(pageNumber, pageSize, search, category, isActive, campusId, ct, collegeId);
        }

        public async Task<TemplateResponseDto?> GetTemplateByIdAsync(int id, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            if (id <= 0) return null;
            var t = await _repository.GetByIdAsync(id, campusId, ct, collegeId);
            return t == null ? null : MapToDto(t);
        }

        public async Task<TemplateResponseDto?> GetTemplateByCodeAsync(string templateCode, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            if (string.IsNullOrWhiteSpace(templateCode)) return null;
            var code = templateCode.Trim();
            var t = await _repository.GetByCodeAsync(code, campusId, ct, collegeId);
            if (t == null)
            {
                var alias = code.ToUpperInvariant().Replace("-", "_") switch
                {
                    "BONAFIDE_CERT" or "BONAFIDE" or "CERTIFICATE_BONAFIDE" => "BC",
                    "CONDUCT_CERT" or "CONDUCT" or "CERTIFICATE_CONDUCT" => "CC",
                    "STUDY_CERT" or "STUDY" or "CERTIFICATE_STUDY" => "SC",
                    "TRANSFER_CERT" or "TRANSFER" or "CERTIFICATE_TRANSFER" => "TC",
                    "CUSTOM_CERT" or "OTHER_CERT" or "OTHER" or "CERTIFICATE_OTHERS" => "OC",
                    "BC" => "BONAFIDE_CERT",
                    "CC" => "CONDUCT_CERT",
                    "SC" => "STUDY_CERT",
                    "TC" => "TRANSFER_CERT",
                    "OC" => "CUSTOM_CERT",
                    _ => null
                };
                if (!string.IsNullOrEmpty(alias))
                {
                    t = await _repository.GetByCodeAsync(alias, campusId, ct, collegeId);
                }
            }
            return t == null ? null : MapToDto(t);
        }

        public async Task<IReadOnlyList<TemplateResponseDto>> GetActiveTemplatesByCategoryAsync(string? category, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            var cat = string.IsNullOrWhiteSpace(category) ? "Certificate" : category.Trim();
            var list = await _repository.GetActiveByCategoryAsync(cat, campusId, ct, collegeId);
            return list.Select(MapToDto).ToList();
        }

        public async Task<TemplateResponseDto> CreateTemplateAsync(CreateTemplateDto dto, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            if (dto == null)
                throw new ValidationException("Request body cannot be null.");

            var cleanCode = dto.TemplateCode.Trim().ToUpperInvariant();
            if (await _repository.ExistsByCodeAsync(cleanCode, null, campusId, ct, collegeId))
            {
                throw new ValidationException($"A template with code '{cleanCode}' already exists.");
            }

            var sanitizedBody = SanitizeHtml(dto.ContentBody);
            var placeholders = ExtractPlaceholders(sanitizedBody, dto.Placeholders);

            var template = new Template
            {
                TemplateCode = cleanCode,
                Title = dto.Title.Trim(),
                Category = string.IsNullOrWhiteSpace(dto.Category) ? "Certificate" : dto.Category.Trim(),
                CertificateType = string.IsNullOrWhiteSpace(dto.CertificateType) ? null : dto.CertificateType.Trim(),
                ContentBody = sanitizedBody,
                PlaceholdersJson = JsonSerializer.Serialize(placeholders),
                LogoPath = string.IsNullOrWhiteSpace(dto.LogoPath) ? null : dto.LogoPath.Trim(),
                DocumentFilePath = string.IsNullOrWhiteSpace(dto.DocumentFilePath) ? null : dto.DocumentFilePath.Trim(),
                IsDefault = dto.IsDefault == true,
                IsActive = dto.IsActive,
                Version = "v1",
                CampusId = campusId,
                CollegeId = (collegeId.HasValue && collegeId.Value > 0) ? collegeId.Value : (dto.CollegeId ?? 1),
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };

            var created = await _repository.CreateAsync(template, ct);
            if (created.CollegeId <= 0 && template.CollegeId > 0)
            {
                created.CollegeId = template.CollegeId;
            }
            return MapToDto(created);
        }

        public async Task<TemplateResponseDto?> UpdateTemplateAsync(int id, UpdateTemplateDto dto, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            if (id <= 0)
                throw new ValidationException("Invalid template ID.");

            if (dto == null)
                throw new ValidationException("Request body cannot be null.");

            var existing = await _repository.GetByIdAsync(id, campusId, ct, collegeId);
            if (existing == null)
                return null;

            if (!string.IsNullOrWhiteSpace(dto.Title))
                existing.Title = dto.Title.Trim();

            if (!string.IsNullOrWhiteSpace(dto.Category))
                existing.Category = dto.Category.Trim();

            if (dto.CertificateType != null)
                existing.CertificateType = string.IsNullOrWhiteSpace(dto.CertificateType) ? null : dto.CertificateType.Trim();

            if (!string.IsNullOrWhiteSpace(dto.ContentBody))
                existing.ContentBody = SanitizeHtml(dto.ContentBody);

            if (dto.LogoPath != null)
                existing.LogoPath = string.IsNullOrWhiteSpace(dto.LogoPath) ? null : dto.LogoPath.Trim();

            if (dto.DocumentFilePath != null)
                existing.DocumentFilePath = string.IsNullOrWhiteSpace(dto.DocumentFilePath) ? null : dto.DocumentFilePath.Trim();

            if (dto.IsDefault.HasValue)
                existing.IsDefault = dto.IsDefault.Value;

            existing.IsActive = dto.IsActive;

            var placeholders = ExtractPlaceholders(existing.ContentBody, dto.Placeholders);
            existing.PlaceholdersJson = JsonSerializer.Serialize(placeholders);

            int currentVer = 1;
            if (!string.IsNullOrWhiteSpace(existing.Version))
            {
                int.TryParse(existing.Version.Trim().TrimStart('v', 'V'), out currentVer);
                if (currentVer < 1) currentVer = 1;
            }
            existing.Version = $"v{currentVer + 1}";
            existing.UpdatedAt = DateTime.UtcNow;

            var updated = await _repository.UpdateAsync(id, existing, campusId, ct, collegeId);
            if (updated != null && updated.CollegeId <= 0)
            {
                updated.CollegeId = (collegeId.HasValue && collegeId.Value > 0) ? collegeId.Value : existing.CollegeId;
            }
            return updated == null ? null : MapToDto(updated);
        }

        public async Task<TemplateResponseDto?> DuplicateTemplateAsync(int id, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            if (id <= 0) return null;
            var cloned = await _repository.DuplicateAsync(id, campusId, ct, collegeId);
            return cloned == null ? null : MapToDto(cloned);
        }

        public async Task<bool> SetDefaultTemplateAsync(int id, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            if (id <= 0) return false;
            var result = await _repository.SetDefaultAsync(id, campusId, ct, collegeId);
            return result != null;
        }

        public async Task<bool> DeleteTemplateAsync(int id, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            if (id <= 0) return false;
            return await _repository.DeleteAsync(id, campusId, ct, collegeId);
        }

        public async Task<bool> ToggleTemplateActiveAsync(int id, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            if (id <= 0) return false;
            return await _repository.ToggleActiveAsync(id, campusId, ct, collegeId);
        }

        public async Task<(string Url, string RelativePath)> SaveTemplateLogoAsync(IFormFile file, CancellationToken ct = default)
        {
            if (file == null || file.Length == 0)
                throw new ValidationException("No file was uploaded.");

            if (file.Length > 5 * 1024 * 1024)
                throw new ValidationException("Logo file size exceeds maximum limit of 5 MB.");

            var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
            var allowed = new[] { ".png", ".jpg", ".jpeg", ".svg", ".webp" };
            if (!allowed.Contains(ext))
                throw new ValidationException($"Invalid file extension '{ext}'. Supported formats: .png, .jpg, .jpeg, .svg, .webp.");

            var uniqueName = $"logo_{Guid.NewGuid():N}_{Path.GetFileName(file.FileName)}";

            // 1. Permanent Storage (outside wwwroot)
            var storageRoot = _configuration?["TemplateStorage:StorageRoot"]
                ?? Path.Combine(Directory.GetCurrentDirectory(), "App_Data", "PrivateStorage", "Templates");
            var permFolder = Path.Combine(storageRoot, "Logos");
            if (!Directory.Exists(permFolder)) Directory.CreateDirectory(permFolder);
            var permPhysicalPath = Path.Combine(permFolder, uniqueName);

            // 2. WebRoot public preview path
            var webRoot = _environment?.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
            var webFolder = Path.Combine(webRoot, "uploads", "templates", "logos");
            if (!Directory.Exists(webFolder)) Directory.CreateDirectory(webFolder);
            var webPhysicalPath = Path.Combine(webFolder, uniqueName);

            using (var stream = new FileStream(permPhysicalPath, FileMode.Create))
            {
                await file.CopyToAsync(stream, ct);
            }

            File.Copy(permPhysicalPath, webPhysicalPath, overwrite: true);

            var relativePath = $"uploads/templates/logos/{uniqueName}";
            var url = $"/{relativePath}";

            return (url, relativePath);
        }

        public async Task<RenderedTemplateResponseDto> RenderTemplateAsync(
            RenderCertificateTemplateRequestDto request,
            int? campusId = null,
            CancellationToken ct = default,
            int? collegeId = null)
        {
            if (request == null)
                throw new ValidationException("Render request cannot be null.");

            Template? template = null;

            if (!string.IsNullOrWhiteSpace(request.TemplateCode))
            {
                var code = request.TemplateCode.Trim();
                template = await _repository.GetByCodeAsync(code, campusId, ct, collegeId);
                if (template == null)
                {
                    var alias = code.ToUpperInvariant() switch
                    {
                        "BONAFIDE_CERT" => "BC",
                        "CONDUCT_CERT" => "CC",
                        "STUDY_CERT" => "SC",
                        "TRANSFER_CERT" => "TC",
                        "CUSTOM_CERT" => "OC",
                        "BC" => "BONAFIDE_CERT",
                        "CC" => "CONDUCT_CERT",
                        "SC" => "STUDY_CERT",
                        "TC" => "TRANSFER_CERT",
                        "OC" => "CUSTOM_CERT",
                        _ => null
                    };
                    if (!string.IsNullOrEmpty(alias))
                    {
                        template = await _repository.GetByCodeAsync(alias, campusId, ct, collegeId);
                    }
                }
            }

            if (template == null && request.TemplateId.HasValue && request.TemplateId.Value > 0)
            {
                template = await _repository.GetByIdAsync(request.TemplateId.Value, campusId, ct, collegeId);
            }

            if (template == null)
            {
                template = await _repository.GetByCodeAsync("BC", campusId, ct, collegeId)
                    ?? await _repository.GetByCodeAsync("BONAFIDE_CERT", campusId, ct, collegeId)
                    ?? (await _repository.GetActiveByCategoryAsync("Certificate", campusId, ct, collegeId)).FirstOrDefault();
            }

            if (template == null)
            {
                throw new ValidationException("No valid template found to render.");
            }

            string studentName = "Sample Student";
            string fatherName = "Sample Father";
            string motherName = "Sample Mother";
            string admissionNo = request.AdmissionNo ?? "ADM2026001";
            string rollNo = "001";
            string academicLevel = "Intermediate 1st Year";
            string groupName = "MPC";
            string sectionName = "A";
            string academicYear = $"{DateTime.UtcNow.Year}-{DateTime.UtcNow.Year + 1}";
            string boardName = "State Board of Intermediate Education";
            string dob = "14/05/2009";
            string bloodGroup = "O+";
            string mobile = "9876543210";

            var studentDto = await _repository.GetStudentPreviewDetailsAsync(request.StudentId, request.AdmissionNo, ct);

            if (studentDto != null)
            {
                studentName = studentDto.StudentName ?? studentName;
                fatherName = studentDto.FatherName ?? "—";
                motherName = studentDto.MotherName ?? "—";
                admissionNo = studentDto.AdmissionNo ?? admissionNo;
                rollNo = studentDto.RollNo ?? studentDto.AdmissionNo ?? rollNo;
                academicLevel = studentDto.AcademicLevel ?? academicLevel;
                groupName = studentDto.GroupName ?? groupName;
                sectionName = studentDto.SectionName ?? sectionName;
                academicYear = studentDto.AcademicYearName ?? academicYear;
                boardName = studentDto.BoardName ?? boardName;
                dob = studentDto.DateOfBirth.HasValue ? studentDto.DateOfBirth.Value.ToString("dd/MM/yyyy") : dob;
                bloodGroup = studentDto.BloodGroup ?? bloodGroup;
                mobile = studentDto.MobileNumber ?? mobile;
            }

            var issueDateStr = (request.IssueDate ?? DateTime.UtcNow).ToString("dd/MM/yyyy");
            var certNo = !string.IsNullOrWhiteSpace(request.CertificateNo)
                ? request.CertificateNo
                : $"CERT-{DateTime.UtcNow.Year}-" + new Random().Next(1000, 9999);
            var studentIdStr = studentDto != null ? studentDto.StudentId.ToString() : (request.StudentId?.ToString() ?? "518");

            var branding = await _repository.GetBrandingAsync(collegeId, campusId, ct);
            var resolvedCollegeName = !string.IsNullOrWhiteSpace(branding.CollegeName) ? branding.CollegeName : "College";
            var resolvedCollegeAddress = !string.IsNullOrWhiteSpace(branding.CampusAddress) ? branding.CampusAddress : "Campus Address";
            var resolvedPlace = !string.IsNullOrWhiteSpace(branding.CampusName) ? branding.CampusName : "Campus";

            var placeholderValues = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["{{college_name}}"] = resolvedCollegeName,
                ["{{college_code}}"] = branding.CollegeCode,
                ["{{campus_name}}"] = branding.CampusName,
                ["{{college_address}}"] = resolvedCollegeAddress,
                ["{{board_name}}"] = boardName,
                ["{{certificate_no}}"] = certNo,
                ["{{certificate_number}}"] = certNo,
                ["{{place}}"] = resolvedPlace,
                ["{{issue_date}}"] = issueDateStr,
                ["{{student_name}}"] = studentName,
                ["{{student_id}}"] = studentIdStr,
                ["{{father_name}}"] = fatherName,
                ["{{mother_name}}"] = motherName,
                ["{{admission_no}}"] = admissionNo,
                ["{{roll_no}}"] = rollNo,
                ["{{academic_level}}"] = academicLevel,
                ["{{group_name}}"] = groupName,
                ["{{section_name}}"] = sectionName,
                ["{{section}}"] = sectionName,
                ["{{group}}"] = groupName,
                ["{{custom_body}}"] = !string.IsNullOrWhiteSpace(request.Remarks) ? request.Remarks : string.Empty,
                ["{{academic_year}}"] = academicYear,
                ["{{dob}}"] = dob,
                ["{{date_of_birth}}"] = dob,
                ["{{study_from}}"] = "June 2025",
                ["{{study_to}}"] = "May 2027",
                ["{{blood_group}}"] = bloodGroup,
                ["{{mobile}}"] = mobile,
                ["{{valid_upto}}"] = $"31/05/{DateTime.UtcNow.Year + 1}",
                ["{{conduct}}"] = !string.IsNullOrWhiteSpace(request.Conduct) ? request.Conduct : "Good",
                ["{{conduct_rating}}"] = !string.IsNullOrWhiteSpace(request.Conduct) ? request.Conduct : "Good",
                ["{{purpose}}"] = !string.IsNullOrWhiteSpace(request.Purpose) ? request.Purpose : "Higher Education / Verification",
                ["{{remarks}}"] = request.Remarks ?? string.Empty,
                ["{{issued_by}}"] = !string.IsNullOrWhiteSpace(request.IssuedBy) ? request.IssuedBy : "Principal"
            };

            if (request.CustomPlaceholders != null)
            {
                foreach (var kvp in request.CustomPlaceholders)
                {
                    var key = kvp.Key.Trim();
                    if (!key.StartsWith("{{")) key = "{{" + key;
                    if (!key.EndsWith("}}")) key = key + "}}";
                    placeholderValues[key] = kvp.Value;
                }
            }

            var renderedHtml = SanitizeHtml(template.ContentBody);
            foreach (var kvp in placeholderValues)
            {
                var safeVal = System.Net.WebUtility.HtmlEncode(kvp.Value ?? string.Empty);
                renderedHtml = Regex.Replace(
                    renderedHtml,
                    Regex.Escape(kvp.Key),
                    safeVal,
                    RegexOptions.IgnoreCase);
            }

            int ver = 1;
            if (!string.IsNullOrWhiteSpace(template.Version))
            {
                int.TryParse(template.Version.Trim().TrimStart('v', 'V'), out ver);
                if (ver < 1) ver = 1;
            }

            return new RenderedTemplateResponseDto
            {
                TemplateCode = template.TemplateCode,
                Title = template.Title,
                Category = template.Category,
                RenderedHtml = renderedHtml,
                AppliedPlaceholders = placeholderValues,
                Version = ver
            };
        }
    }
}
