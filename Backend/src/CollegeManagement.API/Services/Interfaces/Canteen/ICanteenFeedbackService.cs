using CollegeManagement.API.DTOs.Canteen.Feedback;

namespace CollegeManagement.API.Services.Interfaces.Canteen
{
    public interface ICanteenFeedbackService
    {
        Task<IEnumerable<FeedbackDto>> GetAllAsync(int campusId, int? outletId = null, string? status = null, int? rating = null);
        Task<FeedbackDto?> GetByIdAsync(string id, int campusId);
        Task<FeedbackDto> CreateAsync(CreateFeedbackDto dto, int campusId, string performedBy);
        Task<FeedbackDto> ResolveTicketAsync(string id, ResolveFeedbackDto dto, int campusId, string performedBy);
    }
}


