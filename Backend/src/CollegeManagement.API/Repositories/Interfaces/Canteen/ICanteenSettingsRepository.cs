using CollegeManagement.API.Models.Canteen;

namespace CollegeManagement.API.Repositories.Interfaces.Canteen
{
    public interface ICanteenSettingsRepository
    {
        Task<CanteenSetting?> GetSettingAsync(int campusId, string CanteenCategory, string key);
        Task<CanteenSetting> SaveSettingAsync(CanteenSetting setting);
    }
}


