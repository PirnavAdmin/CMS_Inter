using CollegeManagement.API.Models.Canteen;

namespace CollegeManagement.API.Repositories.Interfaces.Canteen
{
    public interface ICanteenCategoryRepository
    {
        Task<IEnumerable<CanteenCategory>> GetAllAsync(int campusId);
        Task<CanteenCategory?> GetByIdAsync(int id, int campusId);
        Task<bool> ExistsByNameAsync(string name, int campusId, int? excludeId = null);
        Task<CanteenCategory> CreateAsync(CanteenCategory CanteenCategory);
        Task<CanteenCategory> UpdateAsync(CanteenCategory CanteenCategory);
        Task<bool> DeleteAsync(int id, int campusId);
        Task<(int linkedItemCount, int historicalOrderCount)> GetDependencyCountsAsync(int categoryId);
        Task<Dictionary<int, (int linkedItemCount, int historicalOrderCount)>> GetBatchDependencyCountsAsync(int campusId);
    }
}


