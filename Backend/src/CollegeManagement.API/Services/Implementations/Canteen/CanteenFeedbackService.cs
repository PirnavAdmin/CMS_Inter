using CollegeManagement.API.DTOs.Canteen.Feedback;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;

namespace CollegeManagement.API.Services.Implementations.Canteen
{
    public class CanteenFeedbackService : ICanteenFeedbackService
    {
        private readonly ICanteenFeedbackRepository _repository;
        private readonly ICanteenAuditService _auditService;

        public CanteenFeedbackService(ICanteenFeedbackRepository repository, ICanteenAuditService auditService)
        {
            _repository = repository;
            _auditService = auditService;
        }

        public async Task<IEnumerable<FeedbackDto>> GetAllAsync(int campusId, int? outletId = null, string? status = null, int? rating = null)
        {
            var tickets = await _repository.GetAllAsync(campusId, outletId, status, rating);
            return tickets.Select(MapToDto).ToList();
        }

        public async Task<FeedbackDto?> GetByIdAsync(string id, int campusId)
        {
            var ticket = await _repository.GetByIdAsync(id, campusId);
            return ticket == null ? null : MapToDto(ticket);
        }

        public async Task<FeedbackDto> CreateAsync(CreateFeedbackDto dto, int campusId, string performedBy)
        {
            var ticketId = $"FB-{DateTime.UtcNow.Year}-{Random.Shared.Next(100, 999)}";
            var now = DateTime.UtcNow;

            var ticket = new CanteenFeedbackTicket
            {
                TicketId = ticketId,
                CampusId = campusId,
                OutletId = dto.OutletId,
                CustomerName = dto.CustomerName.Trim(),
                CustomerRole = dto.CustomerRole,
                CustomerEmail = dto.CustomerEmail,
                OrderId = dto.OrderId,
                OrderToken = dto.OrderToken,
                Rating = dto.Rating,
                ComplaintCategory = dto.ComplaintCategory,
                Comments = dto.Comments.Trim(),
                Status = "New",
                CreatedAt = now,
                History = new List<CanteenFeedbackHistory>
                {
                    new()
                    {
                        TicketId = ticketId,
                        Status = "New",
                        Note = "Grievance ticket created",
                        Timestamp = now
                    }
                }
            };

            var created = await _repository.CreateAsync(ticket);

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "CREATE_FEEDBACK",
                "CanteenFeedbackTicket",
                created.TicketId,
                $"Feedback ticket {created.TicketId} logged for {created.ComplaintCategory} (Rating: {created.Rating})."
            );

            return MapToDto(created);
        }

        public async Task<FeedbackDto> ResolveTicketAsync(string id, ResolveFeedbackDto dto, int campusId, string performedBy)
        {
            var ticket = await _repository.GetByIdAsync(id, campusId);
            if (ticket == null)
            {
                throw new KeyNotFoundException($"Feedback ticket with ID {id} was not found.");
            }

            var now = DateTime.UtcNow;
            ticket.Status = dto.Status;
            ticket.ResolutionNotes = dto.Notes;
            ticket.ResolvedBy = dto.ResolvedBy ?? performedBy;
            ticket.ResolvedAt = now;

            ticket.History.Add(new CanteenFeedbackHistory
            {
                TicketId = ticket.TicketId,
                Status = dto.Status,
                Note = dto.Notes,
                Timestamp = now
            });

            var updated = await _repository.UpdateAsync(ticket);

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "RESOLVE_FEEDBACK",
                "CanteenFeedbackTicket",
                updated.TicketId,
                $"Feedback ticket {updated.TicketId} resolved with status {dto.Status}."
            );

            return MapToDto(updated);
        }

        private static FeedbackDto MapToDto(CanteenFeedbackTicket f) => new()
        {
            Id = f.TicketId,
            CustomerName = f.CustomerName,
            CustomerRole = f.CustomerRole,
            CustomerEmail = f.CustomerEmail,
            OutletId = f.OutletId,
            OutletName = f.Outlet?.Name ?? string.Empty,
            OrderId = f.OrderId,
            OrderToken = f.OrderToken,
            Rating = f.Rating,
            ComplaintCategory = f.ComplaintCategory,
            Comments = f.Comments,
            Status = f.Status,
            CreatedAt = f.CreatedAt,
            ResolutionNotes = f.ResolutionNotes,
            ResolvedBy = f.ResolvedBy,
            ResolvedAt = f.ResolvedAt,
            History = f.History.Select(h => new FeedbackHistoryDto
            {
                Status = h.Status,
                Timestamp = Helpers.Canteen.IndianTime.ToIst(h.Timestamp).ToString("hh:mm tt"),
                Note = h.Note
            }).ToList()
        };
    }
}


