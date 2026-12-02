using System.Collections.Generic;
using System.Threading.Tasks;
using CollegeManagement.API.Common;
using CollegeManagement.API.Dtos.Transport.Driver;

namespace CollegeManagement.API.Repositories.Interfaces
{
    public interface ITransportDriverRepository
    {
        Task<PagedResult<TransportDriverDto>> GetAllAsync(
            TransportDriverFilterDto filter);

        Task<TransportDriverDto?> GetByIdAsync(long driverId);

        Task<long> CreateAsync(
            CreateTransportDriverDto dto,
            long? userId);

        Task<bool> UpdateAsync(
            long driverId,
            UpdateTransportDriverDto dto,
            long? userId);

        Task<bool> DeleteAsync(
            long driverId,
            long? userId);

        Task<bool> ExistsAsync(
            string licenceNumber,
            string mobileNumber,
            long? excludeDriverId = null);

        Task<IEnumerable<TransportDriverLookupDto>> GetLookupAsync();

        Task<TransportDriverDto?> GetByIdOrNumberAsync(string driverIdOrNumber);

        Task<IEnumerable<DriverDocumentDto>> GetDocumentsAsync(long driverId);

        Task<DriverDocumentDto> CreateDocumentAsync(long driverId, DriverDocumentDto dto);

        Task<bool> DeleteDocumentAsync(long documentId, long driverId);

        Task<bool> IsLicenseNumberDuplicateAsync(string licenseNumber, int? collegeId, long? excludeDriverId = null, long? excludeStaffId = null);

        Task<bool> IsActiveVehicleInTenantAsync(long vehicleId, int? collegeId, int? campusId);

        Task<string?> GetDeleteOrDeactivateBlockerAsync(long driverId, long? staffId, bool isDelete);
    }
}
