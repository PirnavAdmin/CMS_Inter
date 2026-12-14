using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Staff;
using CollegeManagement.API.Models.Staff;

namespace CollegeManagement.API.Repositories.Interfaces
{
    public interface IStaffRepository
    {
        Task<Staff?> GetByIdAsync(int id);
        Task<Staff?> GetByEmployeeIdAsync(string employeeId);
        Task<Staff?> GetByEmailAsync(string email);
        Task<Staff?> GetByMobileAsync(string mobile);
        Task<Staff?> GetByAadhaarAsync(string aadhaar);
        Task<Staff?> GetByTokenAsync(string token);
        Task<string?> GetPhotoPathAsync(int id);

        Task<bool> IsEmployeeIdUniqueAsync(string employeeId, int? excludeId = null);
        Task<bool> IsEmailUniqueAsync(string email, int? excludeId = null);
        Task<(bool HasConflict, string? ConflictMessage)> FindEmailConflictAsync(string email, int? excludeStaffId = null, int? excludeUserId = null);
        Task<Dictionary<string, string>> FindBatchEmailConflictsAsync(IEnumerable<string> emails, int? excludeStaffId = null);
        Task<bool> IsMobileUniqueAsync(string mobile, int? excludeId = null);
        Task<bool> IsAadhaarUniqueAsync(string aadhaar, int? excludeId = null);
        Task<Staff?> GetByDrivingLicenseAsync(string drivingLicense, int? excludeId = null);
        Task<bool> IsDrivingLicenseUniqueAsync(string drivingLicense, int? excludeId = null);

        Task<(List<Staff> Items, int TotalCount)> GetPagedStaffAsync(StaffQueryParams queryParams);
        Task<IEnumerable<StaffDropdownDto>> GetStaffDropdownAsync(string? staffType = null, int? campusId = null);
        Task<string> GenerateNextEmployeeIdAsync(string staffType, int campusId);
        Task<StaffDashboardStatsDto> GetDashboardStatsAsync(int? boardId = null, int? campusId = null);

        Task<Staff> AddAsync(Staff staff);
        Task AddRangeAsync(IEnumerable<Staff> staffs);
        Task UpdateAsync(Staff staff);
        Task UpdatePhotoPathAsync(int id, string photoPath);
        Task<string?> GetOfferLetterPathAsync(int id);
        Task UpdateOfferLetterPathAsync(int id, string offerLetterPath);
        Task UpdateOfferLetterInfoAsync(int id, string offerLetterPath, string offerLetterNumber);
        Task SoftDeleteAsync(Staff staff);
        Task BulkUpdateLinkSentAsync(List<int> staffIds, DateTime sentAt, DateTime expiresAt);
        Task UpdateProfileStatusAsync(int staffId, string profileStatus, int completionPercentage, string? correctionNotes = null);
    }
}
