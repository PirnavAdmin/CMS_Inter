using CollegeManagement.API.Models.Canteen;

namespace CollegeManagement.API.Repositories.Interfaces.Canteen
{
    public interface ICanteenOrderRepository
    {
        Task<IEnumerable<CanteenOrder>> GetAllAsync(int campusId, int? outletId = null, string? status = null, string? searchTerm = null);
        Task<IEnumerable<CanteenOrder>> GetByUserIdAsync(int userId, int campusId, bool activeOnly = false);
        Task<CanteenOrder?> GetByIdAsync(string id, int campusId);
        Task<string> GenerateNextDailyTokenAsync(int outletId, DateTime date);
        Task<CanteenOrder> CreateAsync(CanteenOrder CanteenOrder);
        Task<CanteenOrder> UpdateAsync(CanteenOrder CanteenOrder);
        Task<bool> UpdatePaymentTransactionAsync(CanteenPaymentTransaction payment);
        Task<bool> DeleteAsync(string id, int campusId);
    }
}

