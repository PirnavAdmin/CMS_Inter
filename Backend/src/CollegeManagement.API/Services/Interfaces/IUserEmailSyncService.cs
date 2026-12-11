using System.Threading;
using System.Threading.Tasks;

namespace CollegeManagement.API.Services.Interfaces
{
    public sealed class EmailChangeSyncRequest
    {
        public int? CollegeId { get; init; }
        public int? UserId { get; init; }
        public int? StaffId { get; init; }
        public int? StudentId { get; init; }
        public int? AdminId { get; init; }
        public string? OldEmail { get; init; }
        public string NewEmail { get; init; } = string.Empty;
        public string? RoleName { get; init; }
        public bool IsSuperAdmin { get; init; }
        public string? EmployeeId { get; init; }
        public string? AdmissionNumber { get; init; }
        public string? Phone { get; init; }
    }

    public interface IUserEmailSyncService
    {
        Task SyncEmailChangeAsync(EmailChangeSyncRequest request, CancellationToken ct = default);
    }
}
