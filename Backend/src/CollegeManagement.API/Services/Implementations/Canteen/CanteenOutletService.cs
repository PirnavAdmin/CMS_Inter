using CollegeManagement.API.DTOs.Canteen.Outlets;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;

namespace CollegeManagement.API.Services.Implementations.Canteen
{
    public class CanteenOutletService : ICanteenOutletService
    {
        private readonly ICanteenOutletRepository _repository;
        private readonly ICanteenAuditService _auditLogger;
        private readonly ILogger<CanteenOutletService> _logger;

        public CanteenOutletService(
            ICanteenOutletRepository repository,
            ICanteenAuditService auditLogger,
            ILogger<CanteenOutletService> logger)
        {
            _repository = repository;
            _auditLogger = auditLogger;
            _logger = logger;
        }

        public async Task<CanteenApiResponse<IEnumerable<CanteenOutletDto>>> GetAllAsync(int campusId, string? status = null, string? search = null)
        {
            var outlets = await _repository.GetAllAsync(campusId, status, search);
            var dtos = outlets.Select(MapToDto);
            return CanteenApiResponse<IEnumerable<CanteenOutletDto>>.Ok(dtos);
        }

        public async Task<CanteenApiResponse<CanteenOutletDto>> GetByIdAsync(int outletId, int campusId)
        {
            var outlet = await _repository.GetByIdAsync(outletId, campusId);
            if (outlet == null)
            {
                return CanteenApiResponse<CanteenOutletDto>.Fail("Canteen outlet not found.", statusCode: 404);
            }

            return CanteenApiResponse<CanteenOutletDto>.Ok(MapToDto(outlet));
        }

        public async Task<CanteenApiResponse<CanteenOutletDto>> CreateAsync(int campusId, CreateCanteenOutletDto dto, int userId, string userName)
        {
            if (await _repository.ExistsByCodeAsync(dto.Code, campusId))
            {
                return CanteenApiResponse<CanteenOutletDto>.Fail($"Outlet Code '{dto.Code}' already exists. Please choose a unique code.", statusCode: 400);
            }

            var chefConflict = await _repository.ValidateChefAssignmentAsync(campusId, dto.AdminContactJson);
            if (!string.IsNullOrEmpty(chefConflict))
            {
                return CanteenApiResponse<CanteenOutletDto>.Fail(chefConflict, statusCode: 400);
            }

            var outlet = new CanteenOutlet
            {
                CampusId = campusId,
                Code = dto.Code.Trim().ToUpper(),
                Name = dto.Name.Trim(),
                Location = dto.Location?.Trim(),
                OpenTime = dto.OpenTime,
                CloseTime = dto.CloseTime,
                FssaiLicenseNo = dto.FssaiLicenseNo?.Trim(),
                FssaiValidTill = dto.FssaiValidTill,
                ContactNumber = dto.ContactNumber?.Trim(),
                Status = dto.Status,
                IsOrderAcceptanceEnabled = dto.IsOrderAcceptanceEnabled,
                WorkingDays = dto.WorkingDays,
                AdminContactJson = dto.AdminContactJson,
                CreatedAt = DateTime.UtcNow,
                Settings = new CanteenOutletSetting
                {
                    AutoExpireUnpaidMinutes = 10,
                    PickupHoldMinutes = 30,
                    CancellationPolicy = "UntilAccepted",
                    AllowUpi = true,
                    AllowCards = true,
                    AllowWallet = true,
                    AllowCash = true,
                    UpdatedAt = DateTime.UtcNow
                }
            };

            var created = await _repository.CreateAsync(outlet);
            await _repository.SyncOutletStaffAssignmentsAsync(campusId, created.CollegeId, created.OutletId, created.AdminContactJson);

            // Audit log creation
            await _auditLogger.LogAsync(
                action: "Create",
                entityName: "CanteenOutlet",
                entityId: created.OutletId.ToString(),
                details: $"Created outlet '{created.Name}' ({created.Code})",
                userId: userId,
                userName: userName,
                campusId: campusId);

            return CanteenApiResponse<CanteenOutletDto>.Ok(MapToDto(created), "Canteen outlet created successfully.", statusCode: 201);
        }

        public async Task<CanteenApiResponse<CanteenOutletDto>> UpdateAsync(int outletId, int campusId, UpdateCanteenOutletDto dto, int userId, string userName)
        {
            var existing = await _repository.GetByIdAsync(outletId, campusId);
            if (existing == null)
            {
                return CanteenApiResponse<CanteenOutletDto>.Fail("Canteen outlet not found.", statusCode: 404);
            }

            var chefConflict = await _repository.ValidateChefAssignmentAsync(campusId, dto.AdminContactJson, outletId);
            if (!string.IsNullOrEmpty(chefConflict))
            {
                return CanteenApiResponse<CanteenOutletDto>.Fail(chefConflict, statusCode: 400);
            }

            existing.Name = dto.Name.Trim();
            existing.Location = dto.Location?.Trim();
            existing.OpenTime = dto.OpenTime;
            existing.CloseTime = dto.CloseTime;
            existing.FssaiLicenseNo = dto.FssaiLicenseNo?.Trim();
            existing.FssaiValidTill = dto.FssaiValidTill;
            var trimmedContact = dto.ContactNumber?.Trim();
            string? existingEmail = null;
            string? existingPhone = null;
            string? existingManagerName = null;
            string? existingManagerRole = null;

            if (!string.IsNullOrWhiteSpace(existing.AdminContactJson))
            {
                try
                {
                    using var existingDoc = System.Text.Json.JsonDocument.Parse(existing.AdminContactJson);
                    if (existingDoc.RootElement.ValueKind == System.Text.Json.JsonValueKind.Object)
                    {
                        if (existingDoc.RootElement.TryGetProperty("email", out var eEl) && eEl.ValueKind == System.Text.Json.JsonValueKind.String)
                            existingEmail = eEl.GetString()?.Trim();
                        if (existingDoc.RootElement.TryGetProperty("phone", out var pEl) && pEl.ValueKind == System.Text.Json.JsonValueKind.String)
                            existingPhone = pEl.GetString()?.Trim();
                        if (existingDoc.RootElement.TryGetProperty("name", out var nEl) && nEl.ValueKind == System.Text.Json.JsonValueKind.String)
                            existingManagerName = nEl.GetString()?.Trim();
                        if (existingDoc.RootElement.TryGetProperty("role", out var rEl) && rEl.ValueKind == System.Text.Json.JsonValueKind.String)
                            existingManagerRole = rEl.GetString()?.Trim();
                    }
                }
                catch { }
            }

            string? mergedAdminContactJson = dto.AdminContactJson;
            if (!string.IsNullOrWhiteSpace(dto.AdminContactJson))
            {
                try
                {
                    var incomingDict = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, object?>>(dto.AdminContactJson) ?? new();
                    var incomingPhone = incomingDict.TryGetValue("phone", out var ip) ? ip?.ToString()?.Trim() : null;
                    var incomingEmail = incomingDict.TryGetValue("email", out var ie) ? ie?.ToString()?.Trim() : null;

                    if (string.IsNullOrWhiteSpace(trimmedContact) && !string.IsNullOrWhiteSpace(incomingPhone))
                        trimmedContact = incomingPhone;
                    if (string.IsNullOrWhiteSpace(trimmedContact))
                        trimmedContact = !string.IsNullOrWhiteSpace(existing.ContactNumber) ? existing.ContactNumber : existingPhone;

                    if (string.IsNullOrWhiteSpace(incomingPhone) && !string.IsNullOrWhiteSpace(trimmedContact))
                        incomingDict["phone"] = trimmedContact;
                    if (string.IsNullOrWhiteSpace(incomingEmail) && !string.IsNullOrWhiteSpace(existingEmail))
                        incomingDict["email"] = existingEmail;
                    if ((!incomingDict.TryGetValue("name", out var inName) || string.IsNullOrWhiteSpace(inName?.ToString())) && !string.IsNullOrWhiteSpace(existingManagerName))
                        incomingDict["name"] = existingManagerName;
                    if ((!incomingDict.TryGetValue("role", out var inRole) || string.IsNullOrWhiteSpace(inRole?.ToString())) && !string.IsNullOrWhiteSpace(existingManagerRole))
                        incomingDict["role"] = existingManagerRole;

                    mergedAdminContactJson = System.Text.Json.JsonSerializer.Serialize(incomingDict);
                }
                catch { }
            }

            if (!string.IsNullOrWhiteSpace(trimmedContact))
            {
                existing.ContactNumber = trimmedContact;
            }
            existing.Status = dto.Status;
            existing.IsOrderAcceptanceEnabled = dto.IsOrderAcceptanceEnabled;
            if (dto.WorkingDays != null) existing.WorkingDays = dto.WorkingDays;
            if (mergedAdminContactJson != null) existing.AdminContactJson = mergedAdminContactJson;
            existing.UpdatedAt = DateTime.UtcNow;

            await _repository.UpdateAsync(existing);
            await _repository.SyncOutletStaffAssignmentsAsync(campusId, existing.CollegeId, existing.OutletId, existing.AdminContactJson);

            // Audit log update
            await _auditLogger.LogAsync(
                action: "Update",
                entityName: "CanteenOutlet",
                entityId: existing.OutletId.ToString(),
                details: $"Updated outlet '{existing.Name}' ({existing.Code})",
                userId: userId,
                userName: userName,
                campusId: campusId);

            return CanteenApiResponse<CanteenOutletDto>.Ok(MapToDto(existing), "Canteen outlet updated successfully.");
        }

        public async Task<CanteenApiResponse<CanteenOutletDto>> ToggleStatusAsync(int outletId, int campusId, string status, int userId, string userName)
        {
            var existing = await _repository.GetByIdAsync(outletId, campusId);
            if (existing == null)
            {
                return CanteenApiResponse<CanteenOutletDto>.Fail("Canteen outlet not found.", statusCode: 404);
            }

            var oldStatus = existing.Status;
            existing.Status = status;
            existing.IsOrderAcceptanceEnabled = status == "Active";
            existing.UpdatedAt = DateTime.UtcNow;

            await _repository.UpdateAsync(existing);

            // Audit log status change
            await _auditLogger.LogAsync(
                action: "StatusChange",
                entityName: "CanteenOutlet",
                entityId: existing.OutletId.ToString(),
                details: $"Changed status from '{oldStatus}' to '{status}'",
                userId: userId,
                userName: userName,
                campusId: campusId);

            return CanteenApiResponse<CanteenOutletDto>.Ok(MapToDto(existing), $"Outlet status changed to {status}.");
        }

        public async Task<CanteenApiResponse<bool>> DeleteAsync(int outletId, int campusId, int userId, string userName)
        {
            var existing = await _repository.GetByIdAsync(outletId, campusId);
            if (existing == null)
            {
                return CanteenApiResponse<bool>.Fail("Canteen outlet not found.", statusCode: 404);
            }

            var deleted = await _repository.DeleteAsync(outletId, campusId);
            if (deleted)
            {
                await _auditLogger.LogAsync(
                    action: "Delete",
                    entityName: "CanteenOutlet",
                    entityId: outletId.ToString(),
                    details: $"Deleted outlet '{existing.Name}' ({existing.Code})",
                    userId: userId,
                    userName: userName,
                    campusId: campusId);
            }

            return CanteenApiResponse<bool>.Ok(deleted, "Canteen outlet deleted successfully.");
        }

        public async Task<CanteenApiResponse<CanteenOutletStatsDto>> GetStatsAsync(int campusId)
        {
            var stats = await _repository.GetStatsAsync(campusId);
            return CanteenApiResponse<CanteenOutletStatsDto>.Ok(stats);
        }

        public async Task<CanteenApiResponse<CanteenOutletSettingDto>> GetSettingsAsync(int outletId, int campusId)
        {
            var outlet = await _repository.GetByIdAsync(outletId, campusId);
            if (outlet == null)
            {
                return CanteenApiResponse<CanteenOutletSettingDto>.Fail("Canteen outlet not found.", statusCode: 404);
            }

            var settings = await _repository.GetSettingsAsync(outletId) ?? new CanteenOutletSetting { OutletId = outletId };
            return CanteenApiResponse<CanteenOutletSettingDto>.Ok(MapToSettingDto(settings));
        }

        public async Task<CanteenApiResponse<CanteenOutletSettingDto>> UpdateSettingsAsync(int outletId, int campusId, UpdateOutletSettingsDto dto, int userId, string userName)
        {
            var outlet = await _repository.GetByIdAsync(outletId, campusId);
            if (outlet == null)
            {
                return CanteenApiResponse<CanteenOutletSettingDto>.Fail("Canteen outlet not found.", statusCode: 404);
            }

            var settings = await _repository.GetSettingsAsync(outletId);
            if (settings == null)
            {
                settings = new CanteenOutletSetting
                {
                    OutletId = outletId,
                    AutoExpireUnpaidMinutes = dto.AutoExpireUnpaidMinutes,
                    PickupHoldMinutes = dto.PickupHoldMinutes,
                    CancellationPolicy = dto.CancellationPolicy,
                    AllowUpi = dto.AllowUpi,
                    AllowCards = dto.AllowCards,
                    AllowWallet = dto.AllowWallet,
                    AllowCash = dto.AllowCash,
                    UpdatedAt = DateTime.UtcNow
                };
            }
            else
            {
                settings.AutoExpireUnpaidMinutes = dto.AutoExpireUnpaidMinutes;
                settings.PickupHoldMinutes = dto.PickupHoldMinutes;
                settings.CancellationPolicy = dto.CancellationPolicy;
                settings.AllowUpi = dto.AllowUpi;
                settings.AllowCards = dto.AllowCards;
                settings.AllowWallet = dto.AllowWallet;
                settings.AllowCash = dto.AllowCash;
            }

            await _repository.UpdateSettingsAsync(settings);

            // Audit log settings change
            await _auditLogger.LogAsync(
                action: "UpdateSettings",
                entityName: "CanteenOutletSetting",
                entityId: outletId.ToString(),
                details: $"Updated operational settings for outlet '{outlet.Name}'",
                userId: userId,
                userName: userName,
                campusId: campusId);

            return CanteenApiResponse<CanteenOutletSettingDto>.Ok(MapToSettingDto(settings), "Outlet settings updated successfully.");
        }

        public async Task<CanteenApiResponse<IEnumerable<CanteenStaffOptionDto>>> GetCanteenStaffOptionsAsync(int campusId)
        {
            var staffOptions = await _repository.GetCanteenStaffOptionsAsync(campusId);
            return CanteenApiResponse<IEnumerable<CanteenStaffOptionDto>>.Ok(staffOptions);
        }

        public async Task<CanteenApiResponse<CanteenOutletDto?>> GetMyAssignedOutletAsync(int userId, int campusId, string? userFullName = null, string? userEmail = null)
        {
            var outlet = await _repository.GetAssignedOutletForUserAsync(userId, campusId, userFullName, userEmail);
            if (outlet == null)
            {
                return CanteenApiResponse<CanteenOutletDto?>.Ok(null, "User is not assigned to any canteen outlet.");
            }
            return CanteenApiResponse<CanteenOutletDto?>.Ok(MapToDto(outlet));
        }

        private static CanteenOutletDto MapToDto(CanteenOutlet outlet)
        {
            string? assignedChef = null;
            string? assignedCashier = null;
            string? contactEmail = null;
            string? contactPhone = outlet.ContactNumber;
            string? managerName = null;
            string? managerRole = null;
            var assignedStaff = new List<CanteenAssignedStaffItemDto>();

            if (!string.IsNullOrWhiteSpace(outlet.AdminContactJson))
            {
                try
                {
                    using var doc = System.Text.Json.JsonDocument.Parse(outlet.AdminContactJson);
                    var root = doc.RootElement;
                    if (root.ValueKind == System.Text.Json.JsonValueKind.Object)
                    {
                        string? GetStr(string prop) =>
                            root.TryGetProperty(prop, out var el) && el.ValueKind == System.Text.Json.JsonValueKind.String
                                ? el.GetString()?.Trim()
                                : null;

                        assignedChef = GetStr("assignedChef") ?? GetStr("chef");
                        assignedCashier = GetStr("assignedCashier") ?? GetStr("cashier");
                        contactEmail = GetStr("email");
                        var jsonPhone = GetStr("phone");
                        if (string.IsNullOrWhiteSpace(contactPhone) && !string.IsNullOrWhiteSpace(jsonPhone))
                        {
                            contactPhone = jsonPhone;
                        }
                        managerName = GetStr("name");
                        managerRole = GetStr("role");

                        if (root.TryGetProperty("assignedStaff", out var staffArr) && staffArr.ValueKind == System.Text.Json.JsonValueKind.Array)
                        {
                            foreach (var item in staffArr.EnumerateArray())
                            {
                                if (item.ValueKind != System.Text.Json.JsonValueKind.Object) continue;
                                var sName = item.TryGetProperty("name", out var nEl) && nEl.ValueKind == System.Text.Json.JsonValueKind.String ? nEl.GetString()?.Trim() : null;
                                if (string.IsNullOrWhiteSpace(sName)) continue;
                                var sId = item.TryGetProperty("id", out var idEl) && idEl.ValueKind == System.Text.Json.JsonValueKind.String ? idEl.GetString()?.Trim() : "";
                                var sRole = item.TryGetProperty("role", out var rEl) && rEl.ValueKind == System.Text.Json.JsonValueKind.String ? rEl.GetString()?.Trim() : "";
                                var sPhone = item.TryGetProperty("phone", out var pEl) && pEl.ValueKind == System.Text.Json.JsonValueKind.String ? pEl.GetString()?.Trim() : null;
                                var sStatus = item.TryGetProperty("status", out var stEl) && stEl.ValueKind == System.Text.Json.JsonValueKind.String ? stEl.GetString()?.Trim() : "Active";
                                assignedStaff.Add(new CanteenAssignedStaffItemDto
                                {
                                    Id = sId ?? string.Empty,
                                    Name = sName,
                                    Role = sRole ?? string.Empty,
                                    Phone = sPhone,
                                    Status = string.IsNullOrWhiteSpace(sStatus) ? "Active" : sStatus
                                });
                            }
                        }
                    }
                }
                catch { }
            }

            if (!string.IsNullOrWhiteSpace(assignedChef) && !assignedStaff.Any(s => s.Id == "STF-CHEF" || s.Role.Contains("Chef", StringComparison.OrdinalIgnoreCase)))
            {
                assignedStaff.Add(new CanteenAssignedStaffItemDto { Id = "STF-CHEF", Name = assignedChef, Role = "Lead Chef", Status = "Active" });
            }
            if (!string.IsNullOrWhiteSpace(assignedCashier) && !assignedStaff.Any(s => s.Id == "STF-CASH" || s.Role.Contains("Cashier", StringComparison.OrdinalIgnoreCase)))
            {
                assignedStaff.Add(new CanteenAssignedStaffItemDto { Id = "STF-CASH", Name = assignedCashier, Role = "Billing Cashier", Status = "Active" });
            }

            return new CanteenOutletDto
            {
                OutletId = outlet.OutletId,
                CampusId = outlet.CampusId,
                Code = outlet.Code,
                Name = outlet.Name,
                Location = outlet.Location,
                OpenTime = outlet.OpenTime,
                CloseTime = outlet.CloseTime,
                FssaiLicenseNo = outlet.FssaiLicenseNo,
                FssaiValidTill = outlet.FssaiValidTill,
                ContactNumber = contactPhone,
                ContactPhone = contactPhone,
                ContactEmail = string.IsNullOrWhiteSpace(contactEmail) ? null : contactEmail,
                AssignedChef = string.IsNullOrWhiteSpace(assignedChef) ? null : assignedChef,
                AssignedCashier = string.IsNullOrWhiteSpace(assignedCashier) ? null : assignedCashier,
                ManagerName = string.IsNullOrWhiteSpace(managerName) ? null : managerName,
                ManagerRole = string.IsNullOrWhiteSpace(managerRole) ? null : managerRole,
                AssignedStaff = assignedStaff,
                Status = outlet.Status,
                IsOrderAcceptanceEnabled = outlet.IsOrderAcceptanceEnabled,
                WorkingDays = outlet.WorkingDays,
                AdminContactJson = outlet.AdminContactJson,
                CreatedAt = outlet.CreatedAt,
                UpdatedAt = outlet.UpdatedAt,
                Settings = outlet.Settings != null ? MapToSettingDto(outlet.Settings) : null
            };
        }

        private static CanteenOutletSettingDto MapToSettingDto(CanteenOutletSetting s)
        {
            return new CanteenOutletSettingDto
            {
                SettingId = s.SettingId,
                OutletId = s.OutletId,
                AutoExpireUnpaidMinutes = s.AutoExpireUnpaidMinutes,
                PickupHoldMinutes = s.PickupHoldMinutes,
                CancellationPolicy = s.CancellationPolicy,
                AllowUpi = s.AllowUpi,
                AllowCards = s.AllowCards,
                AllowWallet = s.AllowWallet,
                AllowCash = s.AllowCash,
                UpdatedAt = s.UpdatedAt
            };
        }
    }
}



