using CollegeManagement.API.Data;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Common;
using CollegeManagement.API.Dtos.Transport.Driver;
using Dapper;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace CollegeManagement.API.Repositories.Implementations.Transport
{
    public class TransportDriverRepository : ITransportDriverRepository
    {
        private readonly AppDbContext _context;
        private readonly Microsoft.AspNetCore.Http.IHttpContextAccessor? _httpContextAccessor;

        public TransportDriverRepository(AppDbContext context, Microsoft.AspNetCore.Http.IHttpContextAccessor? httpContextAccessor = null)
        {
            _context = context;
            _httpContextAccessor = httpContextAccessor;
        }

        private int? ResolveCollegeId() =>
            CollegeManagement.API.Helpers.CampusContextResolver.ResolveCollegeId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);

        private int? ResolveCampusId() =>
            CollegeManagement.API.Helpers.CampusContextResolver.ResolveCampusId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);

        private IDbConnection Connection => _context.Database.GetDbConnection();

        public async Task<PagedResult<TransportDriverDto>> GetAllAsync(TransportDriverFilterDto filter)
        {
            var c = Connection;
            var collegeId = filter.CollegeId ?? ResolveCollegeId();
            using var multi = await c.QueryMultipleAsync(
                "sp_GetTransportDrivers",
                new
                {
                    p_Search = filter.Search ?? "",
                    p_Status = filter.Status.HasValue ? (filter.Status.Value ? (byte)1 : (byte)0) : (byte?)null,
                    p_CampusId = filter.CampusId,
                    p_CollegeId = collegeId,
                    p_PageNumber = filter.PageNumber > 0 ? filter.PageNumber : 1,
                    p_PageSize = filter.PageSize > 0 ? filter.PageSize : 20
                },
                commandType: CommandType.StoredProcedure);

            var totalCount = 0;
            var items = new List<TransportDriverDto>();
            if (!multi.IsConsumed)
            {
                var firstSet = (await multi.ReadAsync<dynamic>()).ToList();
                if (firstSet.Count > 0)
                {
                    var firstRow = (System.Collections.Generic.IDictionary<string, object>)firstSet[0];
                    if (firstRow.ContainsKey("TotalCount"))
                    {
                        totalCount = Convert.ToInt32(firstRow["TotalCount"]);
                        if (!multi.IsConsumed)
                        {
                            items = (await multi.ReadAsync<TransportDriverDto>()).ToList();
                        }
                    }
                    else
                    {
                        var json = System.Text.Json.JsonSerializer.Serialize(firstSet);
                        items = System.Text.Json.JsonSerializer.Deserialize<List<TransportDriverDto>>(json, new System.Text.Json.JsonSerializerOptions { PropertyNameCaseInsensitive = true }) ?? new List<TransportDriverDto>();
                        totalCount = items.Count;
                    }
                }
            }

            return new PagedResult<TransportDriverDto>
            {
                Items = items,
                TotalCount = totalCount > 0 ? totalCount : items.Count,
                PageNumber = filter.PageNumber > 0 ? filter.PageNumber : 1,
                PageSize = filter.PageSize > 0 ? filter.PageSize : 20
            };
        }

        public async Task<TransportDriverDto?> GetByIdAsync(long driverId)
        {
            var c = Connection;
            var collegeId = ResolveCollegeId();
            var driver = await c.QueryFirstOrDefaultAsync<TransportDriverDto>(
                "sp_GetTransportDriversById",
                new { p_Id = driverId, p_CollegeId = collegeId },
                commandType: CommandType.StoredProcedure);

            if (driver == null)
            {
                driver = await c.QueryFirstOrDefaultAsync<TransportDriverDto>(
                    "sp_GetTransportDriverByIdOrNumber",
                    new { p_SearchId = driverId, p_SearchStr = driverId.ToString(), p_CollegeId = collegeId },
                    commandType: CommandType.StoredProcedure);
            }

            return driver;
        }

        public async Task<long> CreateAsync(CreateTransportDriverDto dto, long? userId)
        {
            var c = Connection;
            var licNum = !string.IsNullOrWhiteSpace(dto.LicenseNumber) && !dto.LicenseNumber.Equals("string", System.StringComparison.OrdinalIgnoreCase)
                ? dto.LicenseNumber.Trim()
                : string.Empty;

            var driverName = !string.IsNullOrWhiteSpace(dto.DriverName) && !dto.DriverName.Equals("string", System.StringComparison.OrdinalIgnoreCase)
                ? dto.DriverName.Trim()
                : "Driver";

            return await c.ExecuteScalarAsync<long>(
                "sp_CreateTransportDrivers",
                new
                {
                    p_StaffId = dto.StaffId,
                    p_DriverName = driverName,
                    p_EmployeeId = dto.EmployeeId?.Trim(),
                    p_MobileNumber = dto.MobileNumber?.Trim() ?? string.Empty,
                    p_AlternateMobileNumber = dto.AlternateMobileNumber?.Trim() ?? string.Empty,
                    p_Email = dto.Email?.Trim(),
                    p_LicenceNumber = licNum,
                    p_LicenceExpiry = dto.LicenseExpiryDate,
                    p_Address = dto.Address?.Trim() ?? string.Empty,
                    p_BloodGroup = dto.BloodGroup?.Trim() ?? string.Empty,
                    p_EmergencyContactName = dto.EmergencyContactName?.Trim() ?? string.Empty,
                    p_EmergencyContactNumber = dto.EmergencyContactNumber?.Trim() ?? string.Empty,
                    p_Experience = dto.ExperienceYears > 0 ? dto.ExperienceYears : 5,
                    p_AssignedVehicleId = dto.AssignedVehicleId,
                    p_Status = dto.Status ? (byte)1 : (byte)0,
                    p_CreatedBy = userId,
                    p_UpdatedBy = userId
                },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<bool> UpdateAsync(long driverId, UpdateTransportDriverDto dto, long? userId)
        {
            var c = Connection;
            var rows = await c.ExecuteAsync(
                "sp_UpdateTransportDrivers",
                new
                {
                    p_Id = driverId,
                    p_DriverName = dto.DriverName,
                    p_EmployeeId = dto.EmployeeId,
                    p_MobileNumber = dto.MobileNumber,
                    p_AlternateMobileNumber = dto.AlternateMobileNumber,
                    p_Email = dto.Email,
                    p_LicenceNumber = dto.LicenseNumber,
                    p_LicenceExpiry = dto.LicenseExpiryDate,
                    p_Address = dto.Address,
                    p_BloodGroup = dto.BloodGroup,
                    p_EmergencyContactName = dto.EmergencyContactName,
                    p_EmergencyContactNumber = dto.EmergencyContactNumber,
                    p_Experience = dto.ExperienceYears,
                    p_AssignedVehicleId = dto.AssignedVehicleId,
                    p_Status = dto.Status ? (byte)1 : (byte)0,
                    p_CreatedBy = (long?)null,
                    p_UpdatedBy = userId
                },
                commandType: CommandType.StoredProcedure);
            return rows > 0;
        }

        public async Task<bool> DeleteAsync(long driverId, long? userId)
        {
            var c = Connection;
            var collegeId = ResolveCollegeId();
            try
            {
                var result = await c.ExecuteScalarAsync<int?>(
                    "sp_DeleteTransportDrivers",
                    new { p_DriverId = driverId, p_UpdatedBy = userId, p_CollegeId = collegeId },
                    commandType: CommandType.StoredProcedure);
                if (result.HasValue && result.Value == 1) return true;
            }
            catch
            {
                // Fallback to ExecuteAsync
            }

            var rows = await c.ExecuteAsync(
                "sp_DeleteTransportDrivers",
                new { p_DriverId = driverId, p_UpdatedBy = userId, p_CollegeId = collegeId },
                commandType: CommandType.StoredProcedure);
            return rows > 0 || rows == -1;
        }

        public async Task<bool> ExistsAsync(string licenceNumber, string mobileNumber, long? excludeDriverId = null)
        {
            var c = Connection;
            var count = await c.ExecuteScalarAsync<int>(
                "sp_CheckTransportDriverExists",
                new { p_LicenceNumber = licenceNumber.Trim(), p_MobileNumber = mobileNumber.Trim(), p_ExcludeId = excludeDriverId, p_CollegeId = ResolveCollegeId() },
                commandType: CommandType.StoredProcedure);
            return count > 0;
        }

        public async Task<IEnumerable<TransportDriverLookupDto>> GetLookupAsync()
        {
            var c = Connection;
            return await c.QueryAsync<TransportDriverLookupDto>(
                "sp_GetTransportDriverLookup",
                new { p_CampusId = ResolveCampusId(), p_CollegeId = ResolveCollegeId() },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<TransportDriverDto?> GetByIdOrNumberAsync(string driverIdOrNumber)
        {
            if (string.IsNullOrWhiteSpace(driverIdOrNumber)) return null;
            var trimmed = driverIdOrNumber.Trim();
            var isNumeric = long.TryParse(trimmed, out var id);

            var c = Connection;
            return await c.QueryFirstOrDefaultAsync<TransportDriverDto>(
                "sp_GetTransportDriverByIdOrNumber",
                new { p_SearchId = isNumeric ? id : -1, p_SearchStr = trimmed, p_CollegeId = ResolveCollegeId() },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<IEnumerable<DriverDocumentDto>> GetDocumentsAsync(long driverId)
        {
            var c = Connection;
            return await c.QueryAsync<DriverDocumentDto>(
                "sp_GetDriverDocuments",
                new { p_DriverId = driverId, p_CollegeId = ResolveCollegeId() },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<DriverDocumentDto> CreateDocumentAsync(long driverId, DriverDocumentDto dto)
        {
            var c = Connection;
            var docId = await c.ExecuteScalarAsync<long>(
                "sp_CreateDriverDocument",
                new
                {
                    p_DriverId = driverId,
                    p_DocumentCategory = dto.DocumentCategory,
                    p_DocumentNumber = dto.DocumentNumber,
                    p_BadgeNumber = dto.BadgeNumber,
                    p_IssueDate = !string.IsNullOrWhiteSpace(dto.IssueDate) ? DateTime.Parse(dto.IssueDate) : (DateTime?)null,
                    p_ExpiryDate = !string.IsNullOrWhiteSpace(dto.ExpiryDate) ? DateTime.Parse(dto.ExpiryDate) : (DateTime?)null,
                    p_Status = dto.Status,
                    p_FileName = dto.FileName,
                    p_CollegeId = ResolveCollegeId()
                },
                commandType: CommandType.StoredProcedure);

            dto.Id = docId;
            return dto;
        }

        public async Task<bool> DeleteDocumentAsync(long documentId, long driverId)
        {
            var c = Connection;
            var rows = await c.ExecuteScalarAsync<int>(
                "sp_DeleteDriverDocument",
                new { p_DocumentId = documentId, p_DriverId = driverId, p_CollegeId = ResolveCollegeId() },
                commandType: CommandType.StoredProcedure);
            return rows > 0;
        }

        public async Task<bool> IsLicenseNumberDuplicateAsync(
            string licenseNumber,
            int? collegeId,
            long? excludeDriverId = null,
            long? excludeStaffId = null)
        {
            var c = Connection;
            var tenantCollegeId = collegeId ?? ResolveCollegeId();
            var norm = CollegeManagement.API.Helpers.TransportValidationHelper.NormalizeIdentifierKey(licenseNumber);
            if (string.IsNullOrEmpty(norm))
                return false;

            const string sql = @"
                SELECT DriverId, StaffId,
                       COALESCE(NULLIF(TRIM(LicenseNo), ''), NULLIF(TRIM(LicenceNumber), ''), '') AS Lic
                FROM TransportDrivers
                WHERE IsDeleted = 0
                  AND (@CollegeId IS NULL OR @CollegeId <= 0 OR CollegeId = @CollegeId);";

            var rows = await c.QueryAsync<(long DriverId, long? StaffId, string Lic)>(
                sql,
                new { CollegeId = tenantCollegeId });

            return rows.Any(r =>
                (!excludeDriverId.HasValue || r.DriverId != excludeDriverId.Value) &&
                (!excludeStaffId.HasValue || r.StaffId != excludeStaffId.Value) &&
                CollegeManagement.API.Helpers.TransportValidationHelper.NormalizeIdentifierKey(r.Lic) == norm);
        }

        public async Task<bool> IsActiveVehicleInTenantAsync(long vehicleId, int? collegeId, int? campusId)
        {
            var c = Connection;
            var tenantCollegeId = collegeId ?? ResolveCollegeId();
            const string sql = @"
                SELECT COUNT(1)
                FROM TransportVehicles
                WHERE VehicleId = @VehicleId
                  AND IsDeleted = 0
                  AND Status = 1
                  AND (@CollegeId IS NULL OR @CollegeId <= 0 OR CollegeId = @CollegeId)
                  AND (@CampusId IS NULL OR @CampusId <= 0 OR CampusId IS NULL OR CampusId = @CampusId);";
            return await c.ExecuteScalarAsync<int>(sql, new { VehicleId = vehicleId, CollegeId = tenantCollegeId, CampusId = campusId }) > 0;
        }

        public async Task<string?> GetDeleteOrDeactivateBlockerAsync(long driverId, long? staffId, bool isDelete)
        {
            var c = Connection;
            var ids = new List<long> { driverId };
            if (staffId.HasValue && staffId.Value > 0 && staffId.Value != driverId)
                ids.Add(staffId.Value);

            var activeAssignments = await c.ExecuteScalarAsync<int>(@"
                SELECT COUNT(1)
                FROM TransportVehicleAssignments
                WHERE DriverId IN @Ids
                  AND IsDeleted = 0
                  AND IsActive = 1
                  AND Status = 1;",
                new { Ids = ids });
            if (activeAssignments > 0)
                return $"Cannot {(isDelete ? "delete" : "deactivate")} driver because they have {activeAssignments} active vehicle assignment(s).";

            var activeTrips = await c.ExecuteScalarAsync<int>(@"
                SELECT COUNT(1)
                FROM TransportTrips
                WHERE DriverId IN @Ids
                  AND IsDeleted = 0
                  AND COALESCE(Status, '') IN ('Scheduled', 'In Progress', 'Running', 'Delayed');",
                new { Ids = ids });
            if (activeTrips > 0)
                return $"Cannot {(isDelete ? "delete" : "deactivate")} driver because they have {activeTrips} scheduled or ongoing trip(s).";

            return null;
        }
    }
}
