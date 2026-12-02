using CollegeManagement.API.Models.Canteen;

namespace CollegeManagement.API.Repositories.Interfaces.Canteen
{
    public interface ICanteenFeedbackRepository
    {
        Task<IEnumerable<CanteenFeedbackTicket>> GetAllAsync(int campusId, int? outletId = null, string? status = null, int? rating = null);
        Task<CanteenFeedbackTicket?> GetByIdAsync(string id, int campusId);
        Task<CanteenFeedbackTicket> CreateAsync(CanteenFeedbackTicket ticket);
        Task<CanteenFeedbackTicket> UpdateAsync(CanteenFeedbackTicket ticket);
    }
}


