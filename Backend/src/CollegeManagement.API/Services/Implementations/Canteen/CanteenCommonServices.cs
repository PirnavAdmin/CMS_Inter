using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Realtime;
using CollegeManagement.API.Hubs;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Services.Implementations.Canteen
{
    public class CanteenAuditService : ICanteenAuditService
    {
        private readonly IAuditLoggingService _cmsAudit;

        public CanteenAuditService(IAuditLoggingService cmsAudit)
        {
            _cmsAudit = cmsAudit;
        }

        public async Task LogAsync(string action, string entityName, string? entityId = null, string? details = null, int? userId = null, string? userName = null, int campusId = 1, string? ipAddress = null)
        {
            await LogActionAsync(campusId, userId, userName ?? "System", action, entityName, entityId, details);
        }

        public async Task LogActionAsync(int campusId, int? userId, string userName, string action, string entityName, string? entityId = null, string? details = null)
        {
            await _cmsAudit.LogAsync(
                action: action,
                module: "Canteen",
                target: string.IsNullOrWhiteSpace(entityId) ? entityName : $"{entityName}:{entityId}",
                severity: "Info",
                status: "Success",
                details: details,
                overrideUser: string.IsNullOrWhiteSpace(userName) ? null : userName);
        }
    }

    public class CanteenNotificationService : ICanteenNotificationService
    {
        private readonly INotificationService _cmsNotificationService;
        private readonly IHubContext<NotificationHub> _hubContext;
        private readonly IRealtimeEventService _realtimeEventService;
        private readonly ILogger<CanteenNotificationService> _logger;

        public CanteenNotificationService(
            INotificationService cmsNotificationService,
            IHubContext<NotificationHub> hubContext,
            IRealtimeEventService realtimeEventService,
            ILogger<CanteenNotificationService> logger)
        {
            _cmsNotificationService = cmsNotificationService;
            _hubContext = hubContext;
            _realtimeEventService = realtimeEventService;
            _logger = logger;
        }

        public async Task NotifyUserAsync(
            int userId,
            string title,
            string message,
            string category = "Order",
            string type = "Info",
            string? actionUrl = null,
            string? entityId = null,
            string? entityType = null,
            int campusId = 1)
        {
            try
            {
                await _cmsNotificationService.SendToUserAsync(
                    userId: userId,
                    title: title,
                    message: message,
                    type: string.IsNullOrWhiteSpace(category) ? "General" : category,
                    referenceId: int.TryParse(entityId, out var numId) ? numId : null,
                    actionUrl: actionUrl);

                if (string.Equals(entityType, "Wallet", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(category, "Wallet", StringComparison.OrdinalIgnoreCase))
                {
                    await _hubContext.Clients.Group($"User_{userId}").SendAsync("ReceiveCanteenWalletUpdate", new
                    {
                        entityId,
                        title,
                        message,
                        category,
                        type,
                        campusId
                    });
                }
                else if (string.Equals(entityType, "Order", StringComparison.OrdinalIgnoreCase) ||
                         string.Equals(category, "Order", StringComparison.OrdinalIgnoreCase))
                {
                    await _hubContext.Clients.Group($"User_{userId}").SendAsync("ReceiveCanteenOrderUpdate", new
                    {
                        orderId = entityId,
                        title,
                        message,
                        category,
                        type,
                        campusId
                    });
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Canteen NotifyUserAsync failed for User {UserId}", userId);
            }
        }

        public async Task NotifyOutletAsync(
            int outletId,
            string? targetRole,
            string title,
            string message,
            string category = "Order",
            string type = "Info",
            string? actionUrl = null,
            string? entityId = null,
            string? entityType = null,
            int campusId = 1)
        {
            try
            {
                var rolesToNotify = new List<string>();
                if (string.Equals(targetRole, "Cashier", StringComparison.OrdinalIgnoreCase))
                {
                    rolesToNotify.AddRange(new[] { "Cashier", "Canteen Manager", "Canteen Admin", "Admin" });
                }
                else if (string.Equals(targetRole, "Staff", StringComparison.OrdinalIgnoreCase))
                {
                    rolesToNotify.AddRange(new[] { "Canteen Chef", "Canteen Staff", "Canteen Manager", "Canteen Admin", "Admin" });
                }
                else if (!string.IsNullOrWhiteSpace(targetRole))
                {
                    rolesToNotify.Add(targetRole);
                }
                else
                {
                    rolesToNotify.AddRange(new[] { "Cashier", "Canteen Chef", "Canteen Staff", "Canteen Manager", "Canteen Admin", "Admin" });
                }

                await _cmsNotificationService.SendToRolesAsync(
                    roles: rolesToNotify,
                    campusId: campusId > 0 ? campusId : null,
                    title: title,
                    message: message,
                    type: string.IsNullOrWhiteSpace(category) ? "General" : category,
                    referenceId: int.TryParse(entityId, out var numId) ? numId : null,
                    actionUrl: actionUrl);

                if (campusId > 0)
                {
                    await _hubContext.Clients.Group($"Campus_{campusId}").SendAsync("ReceiveCanteenOrderUpdate", new
                    {
                        orderId = entityId,
                        outletId,
                        targetRole,
                        title,
                        message,
                        category,
                        type,
                        campusId
                    });

                    await _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                    {
                        Module = "Canteen",
                        Action = title,
                        CampusId = campusId,
                        EntityId = entityId
                    });
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Canteen NotifyOutletAsync failed for Outlet {OutletId}", outletId);
            }
        }

        public async Task NotifyAdminsAsync(
            int campusId,
            string title,
            string message,
            string category = "System",
            string type = "Info",
            string? actionUrl = null,
            string? entityId = null,
            string? entityType = null)
        {
            try
            {
                await _cmsNotificationService.SendToRolesAsync(
                    roles: new[] { "Admin", "Canteen Manager", "Canteen Admin", "Principal" },
                    campusId: campusId > 0 ? campusId : null,
                    title: title,
                    message: message,
                    type: string.IsNullOrWhiteSpace(category) ? "General" : category,
                    referenceId: int.TryParse(entityId, out var numId) ? numId : null,
                    actionUrl: actionUrl);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Canteen NotifyAdminsAsync failed for Campus {CampusId}", campusId);
            }
        }
    }

    public class CanteenMediaStorageService : ICanteenMediaStorageService
    {
        private readonly IWebHostEnvironment _environment;
        private readonly ILogger<CanteenMediaStorageService> _logger;
        private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
        {
            ".jpg", ".jpeg", ".png", ".webp", ".jfif", ".avif"
        };
        private static readonly HashSet<string> AllowedContentTypes = new(StringComparer.OrdinalIgnoreCase)
        {
            "image/jpeg", "image/jpg", "image/pjpeg", "image/png", "image/webp", "image/avif"
        };
        private const long MaxFileSizeInBytes = 10 * 1024 * 1024; // 10 MB

        private static bool HasValidImageSignature(ReadOnlySpan<byte> header, string extension)
        {
            if (extension is ".jpg" or ".jpeg" or ".jfif")
            {
                return header.Length >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF;
            }
            if (extension == ".png")
            {
                return header.Length >= 8
                    && header[0] == 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47
                    && header[4] == 0x0D && header[5] == 0x0A && header[6] == 0x1A && header[7] == 0x0A;
            }
            if (extension == ".webp")
            {
                return header.Length >= 12
                    && header[0] == 0x52 && header[1] == 0x49 && header[2] == 0x46 && header[3] == 0x46
                    && header[8] == 0x57 && header[9] == 0x45 && header[10] == 0x42 && header[11] == 0x50;
            }
            if (extension == ".avif")
            {
                if (header.Length < 12) return false;
                bool isFtyp = header[4] == 0x66 && header[5] == 0x74 && header[6] == 0x79 && header[7] == 0x70;
                if (!isFtyp) return false;
                var brand = System.Text.Encoding.ASCII.GetString(header.Slice(8, 4));
                return brand is "avif" or "avis" or "mif1" or "msf1";
            }
            return false;
        }

        public CanteenMediaStorageService(IWebHostEnvironment environment, ILogger<CanteenMediaStorageService> logger)
        {
            _environment = environment;
            _logger = logger;
        }

        public async Task<string> SaveImageAsync(IFormFile file, string subFolder = "menu")
        {
            if (file == null || file.Length == 0)
            {
                throw new ArgumentException("No image file provided or file is empty.");
            }

            if (file.Length > MaxFileSizeInBytes)
            {
                throw new ArgumentException($"File size exceeds maximum allowed limit of {MaxFileSizeInBytes / (1024 * 1024)}MB.");
            }

            var contentType = file.ContentType?.Trim().ToLowerInvariant();
            if (!string.IsNullOrWhiteSpace(contentType) && !AllowedContentTypes.Contains(contentType))
            {
                throw new ArgumentException($"Unsupported content type '{file.ContentType}'. Allowed types: {string.Join(", ", AllowedContentTypes)}");
            }

            var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
            if (string.IsNullOrEmpty(extension))
            {
                extension = contentType switch
                {
                    "image/jpeg" or "image/jpg" or "image/pjpeg" => ".jpg",
                    "image/png" => ".png",
                    "image/webp" => ".webp",
                    "image/avif" => ".avif",
                    _ => string.Empty
                };
            }

            if (string.IsNullOrEmpty(extension) || !AllowedExtensions.Contains(extension))
            {
                throw new ArgumentException($"Unsupported file format '{extension}'. Allowed formats: {string.Join(", ", AllowedExtensions)}");
            }

            await using var inputStream = file.OpenReadStream();
            var header = new byte[12];
            int totalRead = 0;
            while (totalRead < header.Length)
            {
                var read = await inputStream.ReadAsync(header.AsMemory(totalRead, header.Length - totalRead));
                if (read == 0) break;
                totalRead += read;
            }

            if (!HasValidImageSignature(header.AsSpan(0, totalRead), extension))
            {
                throw new ArgumentException($"File content does not match a valid {extension} image signature.");
            }

            var safeSubFolder = string.Join("_", subFolder.Split(Path.GetInvalidFileNameChars(), StringSplitOptions.RemoveEmptyEntries))
                .Replace("..", string.Empty)
                .Trim('.', '_', ' ')
                .ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(safeSubFolder))
            {
                safeSubFolder = "menu";
            }

            var webRootPath = _environment.WebRootPath ?? Path.Combine(_environment.ContentRootPath, "wwwroot");
            var canteenUploadsBase = Path.GetFullPath(Path.Combine(webRootPath, "uploads", "canteen"))
                .TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            var uploadsRoot = Path.GetFullPath(Path.Combine(canteenUploadsBase, safeSubFolder));
            if (!uploadsRoot.StartsWith(canteenUploadsBase, StringComparison.OrdinalIgnoreCase))
            {
                throw new ArgumentException("Invalid upload folder.");
            }
            if (!Directory.Exists(uploadsRoot))
            {
                Directory.CreateDirectory(uploadsRoot);
            }

            var uniqueFileName = $"{Guid.NewGuid():N}{extension}";
            var physicalPath = Path.Combine(uploadsRoot, uniqueFileName);

            await using (var stream = new FileStream(physicalPath, FileMode.Create))
            {
                await stream.WriteAsync(header.AsMemory(0, totalRead));
                await inputStream.CopyToAsync(stream);
            }

            _logger.LogInformation("Saved Canteen media file {FileName} to {PhysicalPath}", uniqueFileName, physicalPath);
            return $"/uploads/canteen/{safeSubFolder}/{uniqueFileName}";
        }

        public bool DeleteImage(string relativePath)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(relativePath)) return false;

                var cleanPath = relativePath.TrimStart('/').Replace('\\', '/');
                if (!cleanPath.StartsWith("uploads/", StringComparison.OrdinalIgnoreCase))
                {
                    return false;
                }

                var webRootPath = _environment.WebRootPath ?? Path.Combine(_environment.ContentRootPath, "wwwroot");
                var uploadsBase = Path.GetFullPath(Path.Combine(webRootPath, "uploads"))
                    .TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                var physicalPath = Path.GetFullPath(Path.Combine(webRootPath, cleanPath.Replace('/', Path.DirectorySeparatorChar)));
                if (!physicalPath.StartsWith(uploadsBase, StringComparison.OrdinalIgnoreCase))
                {
                    _logger.LogWarning("Rejected path traversal attempt in DeleteImage: {RelativePath}", relativePath);
                    return false;
                }
                if (File.Exists(physicalPath))
                {
                    File.Delete(physicalPath);
                    return true;
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error deleting Canteen image at {RelativePath}", relativePath);
            }

            return false;
        }
    }
}
