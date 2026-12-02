using CollegeManagement.API.Common;
using CollegeManagement.API.Dtos.Transport;


namespace CollegeManagement.API.Repositories.Interfaces
{
    public interface ITransportRouteRepository
    {
        Task<PagedResult<TransportRouteDto>> GetAllAsync(
            TransportRouteFilterDto filter);

        Task<TransportRouteDto?> GetByIdAsync(long routeId);

        Task<long> CreateAsync(
            CreateTransportRouteDto dto,
            long? userId);

        Task<bool> UpdateAsync(
            long routeId,
            UpdateTransportRouteDto dto,
            long? userId);

        Task<bool> DeleteAsync(
            long routeId,
            long? userId);

        Task<IEnumerable<TransportRouteLookupDto>> GetLookupAsync(
            string? search,
            string? busType,
            int limit);

        Task<TransportRouteDto?> GetByIdOrCodeAsync(string routeIdOrCode);

        Task<bool> RouteCodeExistsAsync(
            string routeCode,
            long? excludeRouteId = null);

        Task<bool> RouteNameExistsAsync(
            string routeName,
            long? excludeRouteId = null);

        Task<RouteDistanceLookupResult?> GetRouteDistanceLookupAsync(
            string startLocation,
            string endLocation,
            int? campusId = null);

        Task<bool> CampusBelongsToCollegeAsync(int campusId, int? collegeId);

        Task<string?> GetDeleteOrDeactivateBlockerAsync(long routeId, bool isDelete);
    }
}
