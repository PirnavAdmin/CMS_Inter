using CollegeManagement.API.DTOs.Canteen.Outlets;
using CollegeManagement.API.Helpers.Canteen;

namespace CollegeManagement.API.Services.Interfaces.Canteen
{
    public interface ICanteenOutletService
    {
        Task<CanteenApiResponse<IEnumerable<CanteenOutletDto>>> GetAllAsync(int campusId, string? status = null, string? search = null);
        Task<CanteenApiResponse<CanteenOutletDto>> GetByIdAsync(int outletId, int campusId);
        Task<CanteenApiResponse<CanteenOutletDto>> CreateAsync(int campusId, CreateCanteenOutletDto dto, int userId, string userName);
        Task<CanteenApiResponse<CanteenOutletDto>> UpdateAsync(int outletId, int campusId, UpdateCanteenOutletDto dto, int userId, string userName);
        Task<CanteenApiResponse<CanteenOutletDto>> ToggleStatusAsync(int outletId, int campusId, string status, int userId, string userName);
        Task<CanteenApiResponse<bool>> DeleteAsync(int outletId, int campusId, int userId, string userName);
        Task<CanteenApiResponse<CanteenOutletStatsDto>> GetStatsAsync(int campusId);
        Task<CanteenApiResponse<CanteenOutletSettingDto>> GetSettingsAsync(int outletId, int campusId);
        Task<CanteenApiResponse<CanteenOutletSettingDto>> UpdateSettingsAsync(int outletId, int campusId, UpdateOutletSettingsDto dto, int userId, string userName);
        Task<CanteenApiResponse<IEnumerable<CanteenStaffOptionDto>>> GetCanteenStaffOptionsAsync(int campusId);
        Task<CanteenApiResponse<CanteenOutletDto?>> GetMyAssignedOutletAsync(int userId, int campusId, string? userFullName = null, string? userEmail = null);
    }
}


