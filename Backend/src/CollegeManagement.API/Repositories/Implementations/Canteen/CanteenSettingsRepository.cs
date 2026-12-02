using CollegeManagement.API.Data;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations.Canteen
{
    public class CanteenSettingsRepository : ICanteenSettingsRepository
    {
        private readonly AppDbContext _dbContext;

        public CanteenSettingsRepository(AppDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<CanteenSetting?> GetSettingAsync(int campusId, string category, string key)
        {
            return await _dbContext.CanteenSettings
                .FirstOrDefaultAsync(s => s.CampusId == campusId && s.Category == category && s.SettingKey == key);
        }

        public async Task<CanteenSetting> SaveSettingAsync(CanteenSetting setting)
        {
            var existing = await GetSettingAsync(setting.CampusId, setting.Category, setting.SettingKey);
            if (existing == null)
            {
                await _dbContext.CanteenSettings.AddAsync(setting);
            }
            else
            {
                existing.SettingValueJson = setting.SettingValueJson;
                existing.UpdatedAt = DateTime.UtcNow;
                _dbContext.CanteenSettings.Update(existing);
                setting = existing;
            }

            await _dbContext.SaveChangesAsync();
            return setting;
        }
    }
}


