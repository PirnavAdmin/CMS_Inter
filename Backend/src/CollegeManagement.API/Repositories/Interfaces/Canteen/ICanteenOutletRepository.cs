using CollegeManagement.API.DTOs.Canteen.Outlets;
using CollegeManagement.API.Models.Canteen;

namespace CollegeManagement.API.Repositories.Interfaces.Canteen
{
    public interface ICanteenOutletRepository
    {
        Task<IEnumerable<CanteenOutlet>> GetAllAsync(int campusId, string? status = null, string? search = null);
        Task<CanteenOutlet?> GetByIdAsync(int outletId, int campusId);
        Task<CanteenOutlet?> GetByCodeAsync(string code, int campusId);
        Task<bool> ExistsByCodeAsync(string code, int campusId, int? excludeOutletId = null);
        Task<CanteenOutlet> CreateAsync(CanteenOutlet outlet);
        Task<bool> UpdateAsync(CanteenOutlet outlet);
        Task<bool> DeleteAsync(int outletId, int campusId);
        Task<CanteenOutletStatsDto> GetStatsAsync(int campusId);
        Task<CanteenOutletSetting?> GetSettingsAsync(int outletId);
        Task<bool> UpdateSettingsAsync(CanteenOutletSetting settings);
        Task<IEnumerable<CanteenStaffOptionDto>> GetCanteenStaffOptionsAsync(int campusId);
        Task<string?> ValidateChefAssignmentAsync(int campusId, string? adminContactJson, int? excludeOutletId = null);
        Task SyncOutletStaffAssignmentsAsync(int campusId, int collegeId, int outletId, string? adminContactJson);
        Task<CanteenOutlet?> GetAssignedOutletForUserAsync(int userId, int campusId, string? userFullName = null, string? userEmail = null);
    }
}


