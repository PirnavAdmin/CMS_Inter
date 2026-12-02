using CollegeManagement.API.Common;
using CollegeManagement.API.Dtos.Transport.Vehicle;

namespace CollegeManagement.API.Repositories.Interfaces
{
    public interface ITransportVehicleRepository
    {
        Task<PagedResult<TransportVehicleDto>> GetAllAsync(TransportVehicleFilterDto filter);

        Task<TransportVehicleDto?> GetByIdAsync(long vehicleId);

        Task<long> CreateAsync(CreateTransportVehicleDto dto, long? userId);

        Task<bool> UpdateAsync(long vehicleId, UpdateTransportVehicleDto dto, long? userId);

        Task<bool> DeleteAsync(long vehicleId, long? userId);

        Task<IEnumerable<TransportVehicleLookupDto>> GetLookupAsync();

        Task<TransportVehicleDto?> GetByIdOrNumberAsync(string vehicleIdOrNumber);

        Task<bool> ExistsAsync(
            string vehicleNumber,
            string registrationNumber,
            long? excludeVehicleId = null);

        Task<bool> CampusExistsAsync(int campusId);

        Task<bool> CampusBelongsToCollegeAsync(int campusId, int? collegeId);

        Task<(string Field, string Message)?> FindDuplicateFieldAsync(
            string vehicleNumber,
            string registrationNumber,
            string? chassisNumber,
            string? engineNumber,
            string? gpsDeviceId,
            int? collegeId,
            long? excludeVehicleId = null,
            bool skipUnchangedLegacyChassisEngine = false,
            string? existingChassis = null,
            string? existingEngine = null);

        Task<int> GetActiveAssignedStudentCountAsync(long vehicleId);

        Task<string?> GetDeleteOrDeactivateBlockerAsync(long vehicleId, bool isDelete);
    }
}
