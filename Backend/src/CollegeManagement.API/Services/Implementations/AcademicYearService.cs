using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.DTOs.AcademicYear;
using CollegeManagement.API.Models;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Validators.AcademicYearValidators;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using MiniExcelLibs;

namespace CollegeManagement.API.Services.Implementations
{
    public class AcademicYearService : IAcademicYearService
    {
        private readonly IAcademicYearRepository _repository;
        private readonly Microsoft.AspNetCore.Http.IHttpContextAccessor? _httpContextAccessor;
        private readonly ILookupCacheService _cache;

        public AcademicYearService(IAcademicYearRepository repository, ILookupCacheService cache, Microsoft.AspNetCore.Http.IHttpContextAccessor? httpContextAccessor = null)
        {
            _repository = repository;
            _cache = cache;
            _httpContextAccessor = httpContextAccessor;
        }

        public async Task<IEnumerable<AcademicYearResponseDto>> GetAllAsync()
        {
            var col = _httpContextAccessor?.HttpContext?.User?.FindFirst("CollegeId")?.Value ?? _httpContextAccessor?.HttpContext?.User?.FindFirst("collegeId")?.Value ?? "0";
            var camp = _httpContextAccessor?.HttpContext?.Request?.Headers["X-Campus-Id"].FirstOrDefault() ?? "0";
            return await _cache.GetOrCreateAsync($"lookup:academicyears:all:c{col}:p{camp}", async () =>
            {
                var years = await _repository.GetAllAsync();
                return years.Select(MapToResponseDto).ToList();
            });
        }

        public async Task<PagedAcademicYearResponseDto> GetPagedAsync(AcademicYearSearchRequestDto request)
        {
            int pageNumber = request.PageNumber <= 0 ? 1 : request.PageNumber;
            int pageSize = request.PageSize <= 0 ? 10 : request.PageSize;

            var (items, totalCount) = await _repository.GetPagedAsync(
                request.Search,
                request.Status,
                pageNumber,
                pageSize,
                request.CampusId,
                request.BoardId);

            return new PagedAcademicYearResponseDto
            {
                Items = items.Select(MapToResponseDto),
                TotalCount = totalCount,
                PageNumber = pageNumber,
                PageSize = pageSize
            };
        }

        public async Task<IEnumerable<AcademicYearResponseDto>> GetActiveAsync()
        {
            var col = _httpContextAccessor?.HttpContext?.User?.FindFirst("CollegeId")?.Value ?? _httpContextAccessor?.HttpContext?.User?.FindFirst("collegeId")?.Value ?? "0";
            var camp = _httpContextAccessor?.HttpContext?.Request?.Headers["X-Campus-Id"].FirstOrDefault() ?? "0";
            return await _cache.GetOrCreateAsync($"lookup:academicyears:active:c{col}:p{camp}", async () =>
            {
                var years = await _repository.GetAllAsync();
                var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(5.5));
                return years
                    .Where(y => y.IsActive)
                    .OrderBy(y =>
                    {
                        var start = y.StartDate;
                        var end = y.EndDate;
                        if (start <= today && today <= end) return 0; // Active current academic year first
                        if (start <= today) return 1;                 // Already-started year next
                        return 2;                                     // Future academic years last
                    })
                    .ThenByDescending(y => y.StartDate <= today ? y.StartDate : DateOnly.MinValue)
                    .ThenBy(y => y.StartDate)
                    .Select(MapToResponseDto)
                    .ToList();
            });
        }

        public async Task<AcademicYearResponseDto?> GetByIdAsync(int id)
        {
            var year = await _repository.GetByIdAsync(id);
            return year == null ? null : MapToResponseDto(year);
        }

        public async Task<AcademicYearResponseDto> CreateAsync(CreateAcademicYearDto dto)
        {
            var canonicalName = AcademicYearValidationRules.ValidateAndNormalize(
                dto.AcademicYearName,
                dto.StartDate,
                dto.EndDate,
                dto.AdmissionStartDate,
                dto.AdmissionEndDate);

            var academicYear = new AcademicYear
            {
                AcademicYearName = canonicalName,
                CollegeId = dto.CollegeId > 0 ? dto.CollegeId : null,
                CampusId = dto.CampusId > 0 ? dto.CampusId : null,
                BoardId = dto.BoardId,
                StartDate = dto.StartDate,
                EndDate = dto.EndDate,
                AdmissionStartDate = dto.AdmissionStartDate,
                AdmissionEndDate = dto.AdmissionEndDate,
                IsActive = dto.IsActive,
                Description = dto.Description?.Trim()
            };

            await _repository.AddAsync(academicYear);
            _cache.RemoveByPrefix("lookup:academicyears");
            var reloaded = await _repository.GetByIdAsync(academicYear.AcademicYearId);
            return MapToResponseDto(reloaded ?? academicYear);
        }

        public async Task<AcademicYearResponseDto?> UpdateAsync(int id, UpdateAcademicYearDto dto)
        {
            var canonicalName = AcademicYearValidationRules.ValidateAndNormalize(
                dto.AcademicYearName,
                dto.StartDate,
                dto.EndDate,
                dto.AdmissionStartDate,
                dto.AdmissionEndDate);

            var academicYear = await _repository.GetByIdAsync(id);
            if (academicYear == null)
            {
                return null;
            }

            academicYear.AcademicYearName = canonicalName;
            if (dto.CampusId.HasValue && dto.CampusId.Value > 0) academicYear.CampusId = dto.CampusId.Value;
            academicYear.BoardId = dto.BoardId;
            academicYear.StartDate = dto.StartDate;
            academicYear.EndDate = dto.EndDate;
            academicYear.AdmissionStartDate = dto.AdmissionStartDate;
            academicYear.AdmissionEndDate = dto.AdmissionEndDate;
            academicYear.IsActive = dto.IsActive;
            academicYear.Description = dto.Description?.Trim();

            await _repository.UpdateAsync(academicYear);
            _cache.RemoveByPrefix("lookup:academicyears");
            var reloaded = await _repository.GetByIdAsync(id);
            return MapToResponseDto(reloaded ?? academicYear);
        }

        public async Task<bool> DeleteAsync(int id)
        {
            var academicYear = await _repository.GetByIdAsync(id);
            if (academicYear == null)
            {
                return false;
            }

            await _repository.DeleteAsync(academicYear);
            _cache.RemoveByPrefix("lookup:academicyears");
            return true;
        }

        public async Task<bool> ActivateAsync(int id)
        {
            var academicYear = await _repository.GetByIdAsync(id);
            if (academicYear == null)
            {
                return false;
            }

            if (academicYear.IsActive)
            {
                _cache.RemoveByPrefix("lookup:academicyears");
                return true;
            }

            academicYear.IsActive = true;
            await _repository.UpdateAsync(academicYear);
            _cache.RemoveByPrefix("lookup:academicyears");
            return true;
        }

        public async Task<bool> DeactivateAsync(int id)
        {
            var academicYear = await _repository.GetByIdAsync(id);
            if (academicYear == null)
            {
                return false;
            }

            academicYear.IsActive = false;
            await _repository.UpdateAsync(academicYear);
            _cache.RemoveByPrefix("lookup:academicyears");
            return true;
        }

        public async Task<byte[]> ExportToCsvAsync(string? search, bool? status, int? campusId = null)
        {
            var years = await _repository.GetForExportAsync(search, status, campusId);
            var sb = new StringBuilder();
            sb.AppendLine("AcademicYearId,AcademicYearName,BoardName,StartDate,EndDate,AdmissionPeriod,Status,Description");

            foreach (var y in years)
            {
                var dto = MapToResponseDto(y);
                sb.AppendLine($"\"{dto.AcademicYearId}\",\"{dto.AcademicYearName}\",\"{dto.BoardName ?? "—"}\",\"{dto.StartDate:dd MMM yyyy}\",\"{dto.EndDate:dd MMM yyyy}\",\"{dto.AdmissionPeriod ?? "—"}\",\"{dto.Status}\",\"{dto.Description ?? ""}\"");
            }

            return Encoding.UTF8.GetBytes(sb.ToString());
        }

        public async Task<byte[]> ExportToExcelAsync(string? search, bool? status, int? campusId = null)
        {
            var years = await _repository.GetForExportAsync(search, status, campusId);
            var dataList = new List<Dictionary<string, object>>();

            foreach (var y in years)
            {
                var dto = MapToResponseDto(y);
                var row = new Dictionary<string, object>
                {
                    { "Academic Year ID", dto.AcademicYearId },
                    { "Academic Year Name", dto.AcademicYearName },
                    { "Board Name", dto.BoardName ?? "—" },
                    { "Start Date", dto.StartDate.ToString("dd MMM yyyy") },
                    { "End Date", dto.EndDate.ToString("dd MMM yyyy") },
                    { "Admission Period", dto.AdmissionPeriod ?? "—" },
                    { "Status", dto.Status },
                    { "Description / Notes", dto.Description ?? "" }
                };
                dataList.Add(row);
            }

            using var ms = new MemoryStream();
            await ms.SaveAsAsync(dataList, sheetName: "Academic Years");
            return ms.ToArray();
        }

        private AcademicYearResponseDto MapToResponseDto(AcademicYear ay)
        {
            string? admissionPeriod = null;
            if (ay.AdmissionStartDate.HasValue && ay.AdmissionEndDate.HasValue)
            {
                admissionPeriod = $"{ay.AdmissionStartDate.Value:dd MMM yyyy} – {ay.AdmissionEndDate.Value:dd MMM yyyy}";
            }

            var boardName = ay.Board != null ? ay.Board.BoardName : null;
            var boardCode = ay.Board != null ? ay.Board.BoardCode : null;

            return new AcademicYearResponseDto
            {
                AcademicYearId = ay.AcademicYearId,
                AcademicYearName = ay.AcademicYearName,
                CampusId = ay.CampusId,
                BoardId = ay.BoardId,
                BoardName = boardName,
                BoardCode = boardCode,
                Board = boardName,
                BoardNames = boardName != null ? new List<string> { boardName } : new List<string>(),
                StartDate = ay.StartDate,
                EndDate = ay.EndDate,
                AdmissionStartDate = ay.AdmissionStartDate,
                AdmissionEndDate = ay.AdmissionEndDate,
                AdmissionPeriod = admissionPeriod,
                IsActive = ay.IsActive,
                Status = ay.IsActive ? "Active" : "Inactive",
                Description = ay.Description
            };
        }
    }
}
