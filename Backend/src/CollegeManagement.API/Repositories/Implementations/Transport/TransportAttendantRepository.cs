using CollegeManagement.API.Data;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Common;
using CollegeManagement.API.Dtos.Transport.Attendant;
using Dapper;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace CollegeManagement.API.Repositories.Implementations.Transport
{
    public class TransportAttendantRepository : ITransportAttendantRepository
    {
        private readonly AppDbContext _context;
        private readonly Microsoft.AspNetCore.Http.IHttpContextAccessor? _httpContextAccessor;

        public TransportAttendantRepository(AppDbContext context, Microsoft.AspNetCore.Http.IHttpContextAccessor? httpContextAccessor = null)
        {
            _context = context;
            _httpContextAccessor = httpContextAccessor;
        }

        private int? ResolveCollegeId() =>
            CollegeManagement.API.Helpers.CampusContextResolver.ResolveCollegeId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);

        private int? ResolveCampusId() =>
            CollegeManagement.API.Helpers.CampusContextResolver.ResolveCampusId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);

        private IDbConnection Connection => _context.Database.GetDbConnection();

        public async Task<PagedResult<TransportAttendantDto>> GetAllAsync(TransportAttendantFilterDto filter)
        {
            var c = Connection;
            var collegeId = filter.CollegeId ?? ResolveCollegeId();
            IEnumerable<TransportAttendantDto> all;
            try
            {
                const string sql = "CALL sp_GetTransportAttendants(@p_Search, @p_Status, @p_CampusId, @p_CollegeId);";
                all = await c.QueryAsync<TransportAttendantDto>(
                    sql,
                    new 
                    { 
                        p_Search = filter.Search ?? "",
                        p_Status = filter.Status.HasValue ? (filter.Status.Value ? (byte)1 : (byte)0) : (byte?)null,
                        p_CampusId = filter.CampusId,
                        p_CollegeId = collegeId
                    },
                    commandType: CommandType.Text);
            }
            catch (Exception ex) when (ex.Message.Contains("Incorrect number of arguments") || ex.Message.Contains("p_CollegeId") || ex.Message.Contains("not found in the collection"))
            {
                const string sql1 = "CALL sp_GetTransportAttendants(@p_Search, @p_Status, @p_CampusId);";
                all = await c.QueryAsync<TransportAttendantDto>(
                    sql1,
                    new 
                    { 
                        p_Search = filter.Search ?? "",
                        p_Status = filter.Status.HasValue ? (filter.Status.Value ? (byte)1 : (byte)0) : (byte?)null,
                        p_CampusId = filter.CampusId
                    },
                    commandType: CommandType.Text);
            }
                
            var list = all.AsQueryable();
            if (filter.Status.HasValue) list = list.Where(x => x.Status == (filter.Status.Value ? "Active" : "Inactive"));
            if (filter.CampusId.HasValue && filter.CampusId.Value > 0)
                list = list.Where(x => x.CampusId == filter.CampusId.Value);
            
            var totalCount = list.Count();
            var paged = list.Skip((filter.PageNumber - 1) * filter.PageSize).Take(filter.PageSize).ToList();
            
            return new PagedResult<TransportAttendantDto> { Items = paged, TotalCount = totalCount, PageNumber = filter.PageNumber, PageSize = filter.PageSize };
        }

        public async Task<TransportAttendantDto?> GetByIdAsync(long attendantId)
        {
            var c = Connection;
            const string sql = "CALL sp_GetTransportAttendantById(@p_Id, @p_CollegeId);";
            return await c.QueryFirstOrDefaultAsync<TransportAttendantDto>(
                sql,
                new { p_Id = attendantId, p_CollegeId = ResolveCollegeId() },
                commandType: CommandType.Text);
        }

        public async Task<long> CreateAsync(CreateTransportAttendantDto dto, long? userId)
        {
            var c = Connection;
            return await c.ExecuteScalarAsync<long>(
                "sp_CreateTransportAttendants",
                new
                {
                    p_StaffId = dto.StaffId,
                    p_EmployeeId = dto.EmployeeId?.Trim(),
                    p_AttendantName = dto.AttendantName?.Trim() ?? string.Empty,
                    p_MobileNumber = dto.MobileNumber?.Trim() ?? string.Empty,
                    p_Gender = dto.Gender?.Trim(),
                    p_BranchName = dto.BranchCampus?.Trim(),
                    p_AlternateMobileNumber = dto.AlternateMobileNumber?.Trim(),
                    p_Address = dto.Address?.Trim(),
                    p_BloodGroup = dto.BloodGroup?.Trim(),
                    p_EmergencyContactName = dto.EmergencyContactName?.Trim(),
                    p_EmergencyContactNumber = dto.EmergencyContactNumber?.Trim(),
                    p_AssignedVehicleId = dto.AssignedVehicleId > 0 ? dto.AssignedVehicleId : (long?)null,
                    p_Status = dto.Status ? (byte)1 : (byte)0,
                    p_IsDeleted = (byte)0,
                    p_CreatedBy = userId,
                    p_UpdatedBy = userId,
                    p_CampusId = ResolveCampusId(),
                    p_CollegeId = ResolveCollegeId()
                },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<bool> UpdateAsync(long attendantId, UpdateTransportAttendantDto dto, long? userId)
        {
            var c = Connection;
            var rows = await c.QueryFirstOrDefaultAsync<int>(
                "sp_UpdateTransportAttendants",
                new
                {
                    p_Id = attendantId,
                    p_StaffId = dto.StaffId,
                    p_EmployeeId = dto.EmployeeId?.Trim(),
                    p_AttendantName = dto.AttendantName?.Trim() ?? string.Empty,
                    p_MobileNumber = dto.MobileNumber?.Trim() ?? string.Empty,
                    p_Gender = dto.Gender?.Trim(),
                    p_BranchName = dto.BranchCampus?.Trim(),
                    p_AlternateMobileNumber = dto.AlternateMobileNumber?.Trim(),
                    p_Address = dto.Address?.Trim(),
                    p_BloodGroup = dto.BloodGroup?.Trim(),
                    p_EmergencyContactName = dto.EmergencyContactName?.Trim(),
                    p_EmergencyContactNumber = dto.EmergencyContactNumber?.Trim(),
                    p_AssignedVehicleId = dto.AssignedVehicleId > 0 ? dto.AssignedVehicleId : (long?)null,
                    p_Status = dto.Status ? (byte)1 : (byte)0,
                    p_IsDeleted = (byte)0,
                    p_CreatedBy = (long?)null,
                    p_UpdatedBy = userId,
                    p_CollegeId = ResolveCollegeId()
                },
                commandType: CommandType.StoredProcedure);
            return rows > 0;
        }

        public async Task<bool> DeleteAsync(long attendantId, long? userId)
        {
            var c = Connection;
            var rows = await c.QueryFirstOrDefaultAsync<int>(
                "sp_DeleteTransportAttendants",
                new { p_Id = attendantId, p_UpdatedBy = userId, p_CollegeId = ResolveCollegeId() },
                commandType: CommandType.StoredProcedure);
            return rows > 0;
        }

        public async Task<IEnumerable<TransportAttendantLookupDto>> GetLookupAsync()
        {
            var c = Connection;
            return await c.QueryAsync<TransportAttendantLookupDto>(
                "sp_GetTransportAttendantLookup",
                new { p_CampusId = ResolveCampusId(), p_CollegeId = ResolveCollegeId() },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<TransportAttendantDto?> GetByIdOrNameAsync(string attendantIdOrName)
        {
            if (string.IsNullOrWhiteSpace(attendantIdOrName)) return null;
            string search = attendantIdOrName.Trim();
            
            var id = long.TryParse(search, out long attendantId) ? attendantId : -1;
            
            var c = Connection;
            const string sql = "CALL sp_GetTransportAttendantByIdOrName(@p_SearchId, @p_SearchStr, @p_CollegeId);";
            return await c.QueryFirstOrDefaultAsync<TransportAttendantDto>(
                sql,
                new { p_SearchId = id, p_SearchStr = search, p_CollegeId = ResolveCollegeId() },
                commandType: CommandType.Text);
        }

        public async Task<string?> GetDeleteOrDeactivateBlockerAsync(long attendantId, long? staffId, bool isDelete)
        {
            var c = Connection;
            var ids = new List<long> { attendantId };
            if (staffId.HasValue && staffId.Value > 0 && staffId.Value != attendantId)
                ids.Add(staffId.Value);

            var activeAssignments = await c.ExecuteScalarAsync<int>(@"
                SELECT COUNT(1)
                FROM TransportVehicleAssignments
                WHERE AttendantId IN @Ids
                  AND IsDeleted = 0
                  AND IsActive = 1
                  AND Status = 1;",
                new { Ids = ids });
            if (activeAssignments > 0)
                return $"Cannot {(isDelete ? "delete" : "deactivate")} attendant because they have {activeAssignments} active vehicle assignment(s).";

            var activeTrips = await c.ExecuteScalarAsync<int>(@"
                SELECT COUNT(1)
                FROM TransportTrips
                WHERE AttendantId IN @Ids
                  AND IsDeleted = 0
                  AND COALESCE(Status, '') IN ('Scheduled', 'In Progress', 'Running', 'Delayed');",
                new { Ids = ids });
            if (activeTrips > 0)
                return $"Cannot {(isDelete ? "delete" : "deactivate")} attendant because they have {activeTrips} scheduled or ongoing trip(s).";

            return null;
        }
    }
}