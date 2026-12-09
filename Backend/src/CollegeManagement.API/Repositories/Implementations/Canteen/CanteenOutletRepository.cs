using System.Data;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Outlets;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using Dapper;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations.Canteen
{
    public class CanteenOutletRepository : ICanteenOutletRepository
    {
        private readonly AppDbContext _context;
        private readonly DatabaseContext _dbConnectionFactory;

        public CanteenOutletRepository(AppDbContext context, DatabaseContext dbConnectionFactory)
        {
            _context = context;
            _dbConnectionFactory = dbConnectionFactory;
        }

        public async Task<IEnumerable<CanteenOutlet>> GetAllAsync(int campusId, string? status = null, string? search = null)
        {
            var query = _context.CanteenOutlets
                .Include(o => o.Settings)
                .Where(o => o.CampusId == campusId)
                .AsNoTracking();

            if (!string.IsNullOrWhiteSpace(status))
            {
                query = query.Where(o => o.Status.ToLower() == status.Trim().ToLower());
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var searchLower = search.Trim().ToLower();
                query = query.Where(o => o.Name.ToLower().Contains(searchLower) ||
                                         o.Code.ToLower().Contains(searchLower) ||
                                         (o.Location != null && o.Location.ToLower().Contains(searchLower)));
            }

            return await query.OrderByDescending(o => o.OutletId).ToListAsync();
        }

        public async Task<CanteenOutlet?> GetByIdAsync(int outletId, int campusId)
        {
            return await _context.CanteenOutlets
                .Include(o => o.Settings)
                .FirstOrDefaultAsync(o => o.OutletId == outletId && o.CampusId == campusId);
        }

        public async Task<CanteenOutlet?> GetByCodeAsync(string code, int campusId)
        {
            var upperCode = code.Trim().ToUpper();
            return await _context.CanteenOutlets
                .Include(o => o.Settings)
                .FirstOrDefaultAsync(o => o.CampusId == campusId && o.Code.ToUpper() == upperCode);
        }

        public async Task<bool> ExistsByCodeAsync(string code, int campusId, int? excludeOutletId = null)
        {
            var upperCode = code.Trim().ToUpper();
            return await _context.CanteenOutlets
                .AnyAsync(o => o.CampusId == campusId &&
                               o.Code.ToUpper() == upperCode &&
                               (excludeOutletId == null || o.OutletId != excludeOutletId));
        }

        public async Task<CanteenOutlet> CreateAsync(CanteenOutlet outlet)
        {
            // Default outlet settings if not set
            if (outlet.Settings == null)
            {
                outlet.Settings = new CanteenOutletSetting
                {
                    AutoExpireUnpaidMinutes = 10,
                    PickupHoldMinutes = 30,
                    CancellationPolicy = "UntilAccepted",
                    AllowUpi = true,
                    AllowCards = true,
                    AllowWallet = true,
                    AllowCash = true,
                    UpdatedAt = DateTime.UtcNow
                };
            }

            _context.CanteenOutlets.Add(outlet);
            await _context.SaveChangesAsync();
            return outlet;
        }

        public async Task<bool> UpdateAsync(CanteenOutlet outlet)
        {
            _context.CanteenOutlets.Update(outlet);
            var affected = await _context.SaveChangesAsync();
            return affected > 0;
        }

        public async Task<bool> DeleteAsync(int outletId, int campusId)
        {
            var outlet = await _context.CanteenOutlets.FirstOrDefaultAsync(o => o.OutletId == outletId && o.CampusId == campusId);
            if (outlet == null) return false;

            _context.CanteenOutlets.Remove(outlet);
            var affected = await _context.SaveChangesAsync();
            return affected > 0;
        }

        /// <summary>
        /// Dual ORM demonstration: Using Dapper for high-performance aggregate stats query
        /// </summary>
        public async Task<CanteenOutletStatsDto> GetStatsAsync(int campusId)
        {
            try
            {
                using var connection = _dbConnectionFactory.CreateConnection();
                var stats = await connection.QueryFirstOrDefaultAsync<CanteenOutletStatsDto>(
                    "sp_Canteen_GetCanteenOutletStats",
                    new { p_CampusId = campusId },
                    commandType: CommandType.StoredProcedure);
                return stats ?? new CanteenOutletStatsDto();
            }
            catch
            {
                // Resilient fallback to EF Core query if direct connection has local driver constraints
                var total = await _context.CanteenOutlets.CountAsync(o => o.CampusId == campusId);
                var active = await _context.CanteenOutlets.CountAsync(o => o.CampusId == campusId && o.Status == "Active");
                return new CanteenOutletStatsDto
                {
                    TotalOutlets = total,
                    ActiveOutlets = active,
                    InactiveOutlets = total - active
                };
            }
        }

        public async Task<CanteenOutletSetting?> GetSettingsAsync(int outletId)
        {
            return await _context.CanteenOutletSettings
                .FirstOrDefaultAsync(s => s.OutletId == outletId);
        }

        public async Task<bool> UpdateSettingsAsync(CanteenOutletSetting settings)
        {
            settings.UpdatedAt = DateTime.UtcNow;
            _context.CanteenOutletSettings.Update(settings);
            var affected = await _context.SaveChangesAsync();
            return affected > 0;
        }

        public async Task<IEnumerable<CanteenStaffOptionDto>> GetCanteenStaffOptionsAsync(int campusId)
        {
            var query =
                from s in _context.Staffs.AsNoTracking()
                join u in _context.Users.Include(u => u.Role).AsNoTracking()
                    on s.Id equals u.StaffId into userJoin
                from linkedUser in userJoin.DefaultIfEmpty()
                where s.Status != null && s.Status.ToLower() == "active"
                   && (campusId <= 0
                       || s.CampusId == campusId
                       || s.CampusId == null
                       || s.StaffCampusAssignments.Any(a => a.CampusId == campusId && a.IsActive))
                select new
                {
                    s.Id,
                    s.EmployeeId,
                    s.FirstName,
                    s.MiddleName,
                    s.LastName,
                    s.Designation,
                    UserId = linkedUser != null ? (int?)linkedUser.UserId : null,
                    UserActive = linkedUser == null || linkedUser.IsActive,
                    RoleName = linkedUser != null && linkedUser.Role != null ? linkedUser.Role.RoleName : string.Empty
                };

            var rows = await query.ToListAsync();

            static bool IsCanteenKeyword(string? text)
            {
                if (string.IsNullOrWhiteSpace(text)) return false;
                var lower = text.ToLowerInvariant();
                return lower.Contains("canteen")
                    || lower.Contains("cashier")
                    || lower.Contains("chef")
                    || lower.Contains("cook")
                    || lower.Contains("kitchen");
            }

            var results = new List<CanteenStaffOptionDto>();
            foreach (var row in rows.Where(r => r.UserActive))
            {
                var roleName = row.RoleName?.Trim() ?? string.Empty;
                var designation = row.Designation?.Trim() ?? string.Empty;

                if (!IsCanteenKeyword(roleName) && !IsCanteenKeyword(designation))
                {
                    continue;
                }

                var combined = $"{roleName} {designation}".ToLowerInvariant();
                string category;
                if (combined.Contains("cashier"))
                {
                    category = "Cashier";
                }
                else if (combined.Contains("chef") || combined.Contains("cook") || combined.Contains("kitchen") || combined.Contains("canteen staff"))
                {
                    category = "Chef";
                }
                else
                {
                    category = "CanteenAdmin";
                }

                var fullName = string.IsNullOrWhiteSpace(row.MiddleName)
                    ? $"{row.FirstName} {row.LastName}".Trim()
                    : $"{row.FirstName} {row.MiddleName} {row.LastName}".Trim();

                var roleDisplay = !string.IsNullOrWhiteSpace(designation) && !string.Equals(designation, roleName, StringComparison.OrdinalIgnoreCase)
                    ? (!string.IsNullOrWhiteSpace(roleName) ? $"{roleName} - {designation}" : designation)
                    : (!string.IsNullOrWhiteSpace(roleName) ? roleName : designation);

                var displayLabel = string.IsNullOrWhiteSpace(roleDisplay)
                    ? fullName
                    : $"{fullName} ({roleDisplay})";

                results.Add(new CanteenStaffOptionDto
                {
                    StaffId = row.Id,
                    UserId = row.UserId,
                    EmployeeId = row.EmployeeId ?? string.Empty,
                    FullName = fullName,
                    RoleName = roleName,
                    Designation = designation,
                    StaffCategory = category,
                    DisplayLabel = displayLabel
                });
            }

            return results
                .GroupBy(r => r.StaffId)
                .Select(g => g.First())
                .OrderBy(r => r.FullName)
                .ToList();
        }

        public async Task<string?> ValidateChefAssignmentAsync(int campusId, string? adminContactJson, int? excludeOutletId = null)
        {
            var (chefLabels, _) = ExtractStaffLabelsFromJson(adminContactJson);
            if (chefLabels.Count == 0) return null;

            var staffOptions = (await GetCanteenStaffOptionsAsync(campusId)).ToList();
            var otherOutlets = await _context.CanteenOutlets
                .AsNoTracking()
                .Where(o => o.CampusId == campusId
                         && o.Code != "WH-01"
                         && (!excludeOutletId.HasValue || o.OutletId != excludeOutletId.Value))
                .ToListAsync();

            var activeDbChefAssignments = await (
                from a in _context.CanteenStaffAssignments.AsNoTracking()
                join o in _context.CanteenOutlets.AsNoTracking() on a.OutletId equals o.OutletId
                where a.CampusId == campusId
                   && a.IsActive
                   && o.Code != "WH-01"
                   && (!excludeOutletId.HasValue || a.OutletId != excludeOutletId.Value)
                   && a.Role != null
                   && (a.Role.ToLower().Contains("chef") || a.Role.ToLower().Contains("cook") || a.Role.ToLower().Contains("kitchen"))
                select new { a.UserId, o.OutletId, o.Name }
            ).ToListAsync();

            foreach (var rawChef in chefLabels)
            {
                var chefKey = NormalizeStaffNameKey(rawChef);
                if (string.IsNullOrEmpty(chefKey)) continue;

                var matchedOption = FindMatchingStaffOption(staffOptions, rawChef);
                if (matchedOption?.UserId > 0)
                {
                    var dbConflict = activeDbChefAssignments.FirstOrDefault(a => a.UserId == matchedOption.UserId.Value);
                    if (dbConflict != null)
                    {
                        return $"Chef '{matchedOption.FullName}' is already assigned to outlet '{dbConflict.Name}'. One chef cannot be assigned to two outlets.";
                    }
                }

                foreach (var other in otherOutlets)
                {
                    var (otherChefs, _) = ExtractStaffLabelsFromJson(other.AdminContactJson);
                    if (otherChefs.Any(oc => NormalizeStaffNameKey(oc) == chefKey))
                    {
                        var displayChef = matchedOption?.FullName ?? StripRoleSuffix(rawChef);
                        return $"Chef '{displayChef}' is already assigned to outlet '{other.Name}'. One chef cannot be assigned to two outlets.";
                    }
                }
            }

            return null;
        }

        public async Task SyncOutletStaffAssignmentsAsync(int campusId, int collegeId, int outletId, string? adminContactJson)
        {
            if (outletId <= 0) return;

            var (chefLabels, cashierLabels) = ExtractStaffLabelsFromJson(adminContactJson);
            var staffOptions = (await GetCanteenStaffOptionsAsync(campusId)).ToList();

            var chefUserId = chefLabels
                .Select(lbl => FindMatchingStaffOption(staffOptions, lbl)?.UserId)
                .FirstOrDefault(uid => uid.HasValue && uid.Value > 0);
            var cashierUserId = cashierLabels
                .Select(lbl => FindMatchingStaffOption(staffOptions, lbl)?.UserId)
                .FirstOrDefault(uid => uid.HasValue && uid.Value > 0);

            var existingAssignments = await _context.CanteenStaffAssignments
                .Where(a => a.OutletId == outletId)
                .ToListAsync();

            void SyncRole(string roleName, int? targetUserId)
            {
                foreach (var row in existingAssignments.Where(a => string.Equals(a.Role, roleName, StringComparison.OrdinalIgnoreCase)))
                {
                    if (!targetUserId.HasValue || row.UserId != targetUserId.Value)
                    {
                        row.IsActive = false;
                        row.UpdatedAt = DateTime.UtcNow;
                    }
                    else
                    {
                        row.IsActive = true;
                        row.UpdatedAt = DateTime.UtcNow;
                    }
                }

                if (targetUserId.HasValue && targetUserId.Value > 0 &&
                    !existingAssignments.Any(a => a.UserId == targetUserId.Value && string.Equals(a.Role, roleName, StringComparison.OrdinalIgnoreCase)))
                {
                    _context.CanteenStaffAssignments.Add(new CanteenStaffAssignment
                    {
                        CollegeId = collegeId > 0 ? collegeId : 1,
                        CampusId = campusId > 0 ? campusId : 1,
                        OutletId = outletId,
                        UserId = targetUserId.Value,
                        Role = roleName,
                        IsActive = true,
                        AssignedAt = DateTime.UtcNow
                    });
                }
            }

            SyncRole("Chef", chefUserId);
            SyncRole("Cashier", cashierUserId);

            await _context.SaveChangesAsync();
        }

        private static string StripRoleSuffix(string? raw)
        {
            var s = (raw ?? string.Empty).Trim();
            var parenIdx = s.IndexOf('(');
            if (parenIdx > 0) s = s.Substring(0, parenIdx).Trim();
            return string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        }

        private static string NormalizeStaffNameKey(string? raw) => StripRoleSuffix(raw).ToLowerInvariant();

        private static CanteenStaffOptionDto? FindMatchingStaffOption(IEnumerable<CanteenStaffOptionDto> options, string rawLabel)
        {
            var exact = rawLabel.Trim();
            var key = NormalizeStaffNameKey(rawLabel);
            return options.FirstOrDefault(o =>
                string.Equals(o.DisplayLabel?.Trim(), exact, StringComparison.OrdinalIgnoreCase) ||
                NormalizeStaffNameKey(o.FullName) == key);
        }

        private static (List<string> Chefs, List<string> Cashiers) ExtractStaffLabelsFromJson(string? adminContactJson)
        {
            var chefs = new List<string>();
            var cashiers = new List<string>();
            if (string.IsNullOrWhiteSpace(adminContactJson)) return (chefs, cashiers);

            try
            {
                using var doc = System.Text.Json.JsonDocument.Parse(adminContactJson);
                var root = doc.RootElement;
                if (root.ValueKind != System.Text.Json.JsonValueKind.Object) return (chefs, cashiers);

                void TryAdd(List<string> list, string propName)
                {
                    if (root.TryGetProperty(propName, out var el) && el.ValueKind == System.Text.Json.JsonValueKind.String)
                    {
                        var val = el.GetString()?.Trim();
                        if (!string.IsNullOrWhiteSpace(val) && !list.Contains(val, StringComparer.OrdinalIgnoreCase))
                            list.Add(val);
                    }
                }

                TryAdd(chefs, "assignedChef");
                TryAdd(chefs, "chef");
                TryAdd(cashiers, "assignedCashier");
                TryAdd(cashiers, "cashier");

                if (root.TryGetProperty("assignedStaff", out var staffArr) && staffArr.ValueKind == System.Text.Json.JsonValueKind.Array)
                {
                    foreach (var item in staffArr.EnumerateArray())
                    {
                        if (item.ValueKind != System.Text.Json.JsonValueKind.Object) continue;
                        var name = item.TryGetProperty("name", out var nEl) && nEl.ValueKind == System.Text.Json.JsonValueKind.String
                            ? nEl.GetString()?.Trim()
                            : null;
                        var role = item.TryGetProperty("role", out var rEl) && rEl.ValueKind == System.Text.Json.JsonValueKind.String
                            ? (rEl.GetString() ?? string.Empty).ToLowerInvariant()
                            : string.Empty;
                        if (string.IsNullOrWhiteSpace(name)) continue;

                        if (role.Contains("chef") || role.Contains("cook") || role.Contains("kitchen"))
                        {
                            if (!chefs.Contains(name, StringComparer.OrdinalIgnoreCase)) chefs.Add(name);
                        }
                        else if (role.Contains("cashier") || role.Contains("billing"))
                        {
                            if (!cashiers.Contains(name, StringComparer.OrdinalIgnoreCase)) cashiers.Add(name);
                        }
                    }
                }
            }
            catch
            {
                // Ignore malformed JSON
            }

            return (chefs, cashiers);
        }
    }
}


