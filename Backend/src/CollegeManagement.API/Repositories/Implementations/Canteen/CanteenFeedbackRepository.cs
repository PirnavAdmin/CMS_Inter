using CollegeManagement.API.Data;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations.Canteen
{
    public class CanteenFeedbackRepository : ICanteenFeedbackRepository
    {
        private readonly AppDbContext _dbContext;

        public CanteenFeedbackRepository(AppDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<IEnumerable<CanteenFeedbackTicket>> GetAllAsync(int campusId, int? outletId = null, string? status = null, int? rating = null)
        {
            var query = _dbContext.CanteenFeedbackTickets
                .Include(f => f.Outlet)
                .Include(f => f.History)
                .Where(f => f.CampusId == campusId);

            if (outletId.HasValue && outletId.Value > 0)
            {
                query = query.Where(f => f.OutletId == outletId.Value);
            }

            if (!string.IsNullOrWhiteSpace(status) && status != "ALL")
            {
                query = query.Where(f => f.Status == status);
            }

            if (rating.HasValue && rating.Value > 0)
            {
                query = query.Where(f => f.Rating == rating.Value);
            }

            return await query.OrderByDescending(f => f.CreatedAt).AsNoTracking().ToListAsync();
        }

        public async Task<CanteenFeedbackTicket?> GetByIdAsync(string id, int campusId)
        {
            return await _dbContext.CanteenFeedbackTickets
                .Include(f => f.Outlet)
                .Include(f => f.History)
                .FirstOrDefaultAsync(f => f.TicketId == id && f.CampusId == campusId);
        }

        public async Task<CanteenFeedbackTicket> CreateAsync(CanteenFeedbackTicket ticket)
        {
            await _dbContext.CanteenFeedbackTickets.AddAsync(ticket);
            await _dbContext.SaveChangesAsync();
            return ticket;
        }

        public async Task<CanteenFeedbackTicket> UpdateAsync(CanteenFeedbackTicket ticket)
        {
            _dbContext.CanteenFeedbackTickets.Update(ticket);
            await _dbContext.SaveChangesAsync();
            return ticket;
        }
    }
}


