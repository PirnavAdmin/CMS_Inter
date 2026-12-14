using CollegeManagement.API.DTOs.Canteen.Menu;
using CollegeManagement.API.Models.Canteen;

namespace CollegeManagement.API.Repositories.Interfaces.Canteen
{
    public interface ICanteenMenuRepository
    {
        Task<IEnumerable<CanteenMenuItem>> GetAllAsync(int campusId, MenuItemFilterDto? filter = null);
        Task<CanteenMenuItem?> GetByIdAsync(int id, int campusId);
        Task<bool> ExistsByCodeAsync(string code, int campusId, int? excludeId = null);
        Task<CanteenMenuItem> CreateAsync(CanteenMenuItem item);
        Task<CanteenMenuItem> UpdateAsync(CanteenMenuItem item);
        Task<bool> DeleteAsync(int id, int campusId);
        Task<int> GetHistoricalOrderCountAsync(int menuItemId);
        Task<int> GetActiveTodayOrderCountAsync(int menuItemId);
        Task<bool> DeductCapacityAsync(int menuItemId, int quantity);
        Task<bool> RestoreCapacityAsync(int menuItemId, int quantity);
        Task<int> ResetDailyCapacityAsync(int campusId, bool force = false, int? outletId = null);
    }
}


