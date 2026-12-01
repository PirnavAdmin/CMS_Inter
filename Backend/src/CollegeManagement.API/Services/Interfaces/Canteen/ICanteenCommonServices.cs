using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;

namespace CollegeManagement.API.Services.Interfaces.Canteen
{
    public interface ICanteenAuditService
    {
        Task LogAsync(string action, string entityName, string? entityId = null, string? details = null, int? userId = null, string? userName = null, int campusId = 1, string? ipAddress = null);
        Task LogActionAsync(int campusId, int? userId, string userName, string action, string entityName, string? entityId = null, string? details = null);
    }

    public interface ICanteenNotificationService
    {
        Task NotifyUserAsync(int userId, string title, string message, string category = "Order", string type = "Info", string? actionUrl = null, string? entityId = null, string? entityType = null, int campusId = 1);
        Task NotifyOutletAsync(int outletId, string? targetRole, string title, string message, string category = "Order", string type = "Info", string? actionUrl = null, string? entityId = null, string? entityType = null, int campusId = 1);
        Task NotifyAdminsAsync(int campusId, string title, string message, string category = "System", string type = "Info", string? actionUrl = null, string? entityId = null, string? entityType = null);
    }

    public interface ICanteenMediaStorageService
    {
        Task<string> SaveImageAsync(IFormFile file, string subFolder = "menu");
        bool DeleteImage(string relativePath);
    }
}
