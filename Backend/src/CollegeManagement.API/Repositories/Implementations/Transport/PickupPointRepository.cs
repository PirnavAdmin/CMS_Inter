using CollegeManagement.API.Data;
using CollegeManagement.API.Models;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Common;
using CollegeManagement.API.Dtos.Transport.PickupPoint;
using CollegeManagement.API.Helpers;
using Dapper;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using System.Data;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace CollegeManagement.API.Repositories.Implementations.Transport
{
    public class PickupPointRepository : IPickupPointRepository
    {
        private readonly AppDbContext _context;
        private readonly IHttpContextAccessor? _httpContextAccessor;

        public PickupPointRepository(AppDbContext context, IHttpContextAccessor? httpContextAccessor = null)
        {
            _context = context;
            _httpContextAccessor = httpContextAccessor;
        }

        private IDbConnection Connection => _context.Database.GetDbConnection();

        private (int? collegeId, int? campusId) ResolveTenant(int? collegeOverride = null, int? campusOverride = null)
        {
            var user = _httpContextAccessor?.HttpContext?.User;
            var req = _httpContextAccessor?.HttpContext?.Request;
            int? collegeId = (collegeOverride > 0) ? collegeOverride : CampusContextResolver.ResolveCollegeId(user, req);
            int? campusId = (campusOverride > 0) ? campusOverride : CampusContextResolver.ResolveCampusId(user, req);
            return (collegeId, campusId);
        }

        public async Task<PagedResult<PickupPointDto>> GetAllAsync(PickupPointFilterDto filter)
        {
            var pageNumber = filter.PageNumber < 1 ? 1 : filter.PageNumber;
            var pageSize = filter.PageSize < 1 ? 10 : filter.PageSize;

            var c = Connection;
            var (collegeId, campusId) = ResolveTenant(filter.CollegeId, filter.CampusId.HasValue ? (int)filter.CampusId.Value : null);
            var all = (await c.QueryAsync<PickupPointDto>(
                "sp_GetPickupPoints",
                new
                {
                    p_RouteId = filter.RouteId,
                    p_Search = filter.Search ?? "",
                    p_Status = filter.Status.HasValue ? (filter.Status.Value ? (byte)1 : (byte)0) : (byte?)null,
                    p_CampusId = campusId,
                    p_CollegeId = collegeId
                },
                commandType: CommandType.StoredProcedure)).ToList();

            var totalCount = all.Count;
            var paged = all
                .Skip((pageNumber - 1) * pageSize)
                .Take(pageSize)
                .ToList();

            return new PagedResult<PickupPointDto>
            {
                Items = paged,
                TotalCount = totalCount,
                PageNumber = pageNumber,
                PageSize = pageSize
            };
        }

        public async Task<PickupPointDto?> GetByIdAsync(long pickupPointId)
        {
            var c = Connection;
            var (collegeId, _) = ResolveTenant();
            return await c.QueryFirstOrDefaultAsync<PickupPointDto>(
                "sp_GetPickupPointById",
                new { p_Id = pickupPointId, p_CollegeId = collegeId },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<long> CreateAsync(CreatePickupPointDto dto, long? userId)
        {
            var c = Connection;
            var (collegeId, campusId) = ResolveTenant(null, dto.CampusId.HasValue ? (int?)dto.CampusId.Value : null);
            return await c.ExecuteScalarAsync<long>(
                "sp_CreatePickupPoints",
                new
                {
                    p_RouteId = dto.RouteId,
                    p_StopName = dto.PickupPointName.Trim(),
                    p_StopAddress = dto.Landmark,
                    p_StopOrder = dto.SequenceNo,
                    p_PickupTime = dto.PickupTime,
                    p_DropTime = dto.DropTime,
                    p_DistanceFromSchool = dto.DistanceFromStart,
                    p_MonthlyFee = dto.MonthlyFee >= 0 ? dto.MonthlyFee : (dto.MonthlyFare ?? 1200m),
                    p_Description = dto.Description,
                    p_Time = (TimeSpan?)null,
                    p_Status = dto.Status ? (byte)1 : (byte)0,
                    p_IsActive = (byte)1,
                    p_CreatedBy = userId,
                    p_UpdatedBy = userId,
                    p_CampusId = campusId,
                    p_CollegeId = collegeId
                },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<bool> UpdateAsync(long pickupPointId, UpdatePickupPointDto dto, long? userId)
        {
            var c = Connection;
            var (collegeId, campusId) = ResolveTenant(null, dto.CampusId.HasValue ? (int?)dto.CampusId.Value : null);
            var rows = await c.QueryFirstOrDefaultAsync<int>(
                "sp_UpdatePickupPoints",
                new
                {
                    p_Id = pickupPointId,
                    p_RouteId = dto.RouteId,
                    p_StopName = dto.PickupPointName.Trim(),
                    p_StopAddress = dto.Landmark,
                    p_StopOrder = dto.SequenceNo,
                    p_PickupTime = dto.PickupTime,
                    p_DropTime = dto.DropTime,
                    p_DistanceFromSchool = dto.DistanceFromStart,
                    p_MonthlyFee = dto.MonthlyFee >= 0 ? dto.MonthlyFee : (dto.MonthlyFare ?? 1200m),
                    p_Description = dto.Description,
                    p_Time = (TimeSpan?)null,
                    p_Status = dto.Status ? (byte)1 : (byte)0,
                    p_IsActive = (byte)1,
                    p_CreatedBy = (long?)null,
                    p_UpdatedBy = userId,
                    p_CampusId = campusId,
                    p_CollegeId = collegeId
                },
                commandType: CommandType.StoredProcedure);

            return rows > 0;
        }

        public async Task<bool> DeleteAsync(long pickupPointId, long? userId)
        {
            var c = Connection;
            var (collegeId, _) = ResolveTenant();
            var rows = await c.QueryFirstOrDefaultAsync<int>(
                "sp_DeletePickupPoints",
                new { p_Id = pickupPointId, p_UpdatedBy = userId, p_CollegeId = collegeId },
                commandType: CommandType.StoredProcedure);
            return rows > 0;
        }

        public async Task<IEnumerable<PickupPointLookupDto>> GetLookupAsync(long? routeId)
        {
            var c = Connection;
            var (collegeId, campusId) = ResolveTenant();
            return await c.QueryAsync<PickupPointLookupDto>(
                "sp_GetPickupPointLookup",
                new { p_RouteId = routeId, p_CampusId = campusId, p_CollegeId = collegeId },
                commandType: CommandType.StoredProcedure);
        }

        public async Task<PickupPointDto?> GetByIdOrNameAsync(string pickupIdOrName)
        {
            return await GetByIdOrNameAsync(pickupIdOrName, null);
        }

        public async Task<PickupPointDto?> GetByIdOrNameAsync(string idOrName, long? routeId)
        {
            if (string.IsNullOrWhiteSpace(idOrName)) return null;
            string search = System.Uri.UnescapeDataString(idOrName.Trim());

            if (long.TryParse(search, out long pickupPointId))
            {
                var byId = await GetByIdAsync(pickupPointId);
                if (byId != null) return byId;
            }

            var c = Connection;
            var (collegeId, campusId) = ResolveTenant();
            var all = await c.QueryAsync<PickupPointDto>(
                "sp_GetPickupPoints",
                new { p_RouteId = routeId, p_Search = search, p_Status = (byte?)null, p_CampusId = campusId, p_CollegeId = collegeId },
                commandType: CommandType.StoredProcedure);

            return all.FirstOrDefault(p => p.PickupPointName.Equals(search, System.StringComparison.OrdinalIgnoreCase));
        }

        public async Task<bool> ExistsAsync(long routeId, string pickupPointName, long? excludePickupPointId = null)
        {
            var c = Connection;
            var (collegeId, _) = ResolveTenant();
            var count = await c.ExecuteScalarAsync<int>(
                "sp_CheckPickupPointExists",
                new { p_RouteId = routeId, p_StopName = pickupPointName.Trim(), p_ExcludeId = excludePickupPointId, p_CollegeId = collegeId },
                commandType: CommandType.StoredProcedure);
            return count > 0;
        }

        public async Task<bool> SequenceExistsAsync(long routeId, int sequenceNo, long? excludePickupPointId = null)
        {
            var c = Connection;
            var (collegeId, _) = ResolveTenant();
            return await c.ExecuteScalarAsync<int>(
                "sp_CheckPickupPointSequenceExists",
                new { p_RouteId = routeId, p_SequenceNo = sequenceNo, p_ExcludeId = excludePickupPointId, p_CollegeId = collegeId },
                commandType: CommandType.StoredProcedure) > 0;
        }

        public async Task<List<PickupPointDto>> GetAllByRouteIdAsync(long routeId)
        {
            var c = Connection;
            var rows = await c.QueryAsync<PickupPointDto>(@"
                SELECT
                    PickupPointId,
                    RouteId,
                    CampusId,
                    CollegeId,
                    StopName AS PickupPointName,
                    COALESCE(StopOrder, SequenceNo, 1) AS SequenceNo,
                    COALESCE(DistanceFromSchool, 0) AS DistanceFromStart,
                    COALESCE(MonthlyFee, 0) AS MonthlyFee,
                    Status
                FROM PickupPoints
                WHERE RouteId = @RouteId
                  AND IsDeleted = 0
                ORDER BY COALESCE(StopOrder, SequenceNo, 1), PickupPointId;",
                new { RouteId = routeId });
            return rows.ToList();
        }

        public async Task<string?> GetDeleteOrDeactivateBlockerAsync(long pickupPointId, bool isDelete)
        {
            var c = Connection;
            var activeStudents = await c.ExecuteScalarAsync<int>(@"
                SELECT COUNT(1)
                FROM StudentTransportAssignments
                WHERE PickupPointId = @Id
                  AND IsDeleted = 0
                  AND Status = 1;",
                new { Id = pickupPointId });
            if (activeStudents > 0)
                return $"Cannot {(isDelete ? "delete" : "deactivate")} pickup point because {activeStudents} active student assignment(s) reference it.";

            return null;
        }
    }
}
