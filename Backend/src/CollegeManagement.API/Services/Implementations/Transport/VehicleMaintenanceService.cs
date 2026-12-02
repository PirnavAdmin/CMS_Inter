using Microsoft.EntityFrameworkCore;
using CollegeManagement.API.Data;
using CollegeManagement.API.Dtos.Transport.VehicleMaintenance;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Dapper;
using Microsoft.AspNetCore.Http;

namespace CollegeManagement.API.Services.Implementations
{
    public class VehicleMaintenanceService : IVehicleMaintenanceService
    {
        private readonly IVehicleMaintenanceRepository _repository;
        private readonly AppDbContext _context;
        private readonly IHttpContextAccessor? _httpContextAccessor;

        public VehicleMaintenanceService(
            IVehicleMaintenanceRepository repository,
            AppDbContext context,
            IHttpContextAccessor? httpContextAccessor = null)
        {
            _repository = repository;
            _context = context;
            _httpContextAccessor = httpContextAccessor;
        }

        public async Task<(IEnumerable<VehicleMaintenanceDto> Items, int TotalCount)> GetAllAsync(VehicleMaintenanceFilterDto filter)
        {
            filter ??= new VehicleMaintenanceFilterDto();
            TransportValidationHelper.ValidateFilterPagination(filter.PageNumber, filter.PageSize);

            if (filter.FromDate.HasValue && filter.ToDate.HasValue && filter.FromDate.Value.Date > filter.ToDate.Value.Date)
            {
                throw new ValidationException("From date cannot be greater than To date.", new Dictionary<string, string[]>
                {
                    ["fromDate"] = new[] { "From date cannot be greater than To date." }
                });
            }

            filter.Search = NormalizeOptionalText(filter.Search);
            filter.SortBy = NormalizeSortBy(filter.SortBy);
            filter.SortOrder = NormalizeSortOrder(filter.SortOrder);

            return await _repository.GetAllAsync(filter);
        }

        public async Task<VehicleMaintenanceDto?> GetByIdAsync(long maintenanceId)
        {
            if (maintenanceId <= 0)
            {
                throw new ValidationException("Invalid maintenance ID.", new Dictionary<string, string[]>
                {
                    ["maintenanceId"] = new[] { "MaintenanceId must be greater than zero." }
                });
            }

            var item = await _repository.GetByIdAsync(maintenanceId);
            if (item != null)
            {
                await EnsureVehicleOwnedByCallerCollegeAsync(item.VehicleId, null);
            }
            return item;
        }

        public async Task<long> CreateAsync(CreateVehicleMaintenanceDto dto, long createdBy)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            NormalizeCreateDto(dto);

            await ValidateVehicleAsync(dto.VehicleId, dto.CollegeId);

            ValidateMaintenanceData(
                dto.ServiceType,
                dto.ServiceDate,
                dto.Cost,
                dto.NextServiceDue,
                dto.VendorCenter,
                dto.Remarks);

            return await _repository.CreateAsync(dto, createdBy);
        }

        public async Task<bool> UpdateAsync(long maintenanceId, UpdateVehicleMaintenanceDto dto, long updatedBy)
        {
            if (maintenanceId <= 0)
                throw new ValidationException("Invalid maintenance ID.", new Dictionary<string, string[]> { ["maintenanceId"] = new[] { "Invalid maintenance ID." } });

            if (dto == null)
                throw new ValidationException("Request body is required.");

            var existing = await _repository.GetByIdAsync(maintenanceId);
            if (existing == null)
                return false;

            await EnsureVehicleOwnedByCallerCollegeAsync(existing.VehicleId, dto.CollegeId);

            // Prevent Completed -> Scheduled backward transition (query raw Status column because SP DTO StatusBool may be unmapped)
            var conn = _context.Database.GetDbConnection();
            var rawStatus = await conn.QueryFirstOrDefaultAsync<string?>(
                "SELECT CAST(Status AS CHAR) FROM VehicleMaintenances WHERE MaintenanceId = @Id AND IsDeleted = 0 LIMIT 1;",
                new { Id = maintenanceId });
            bool wasCompleted = existing.StatusBool
                || string.Equals(rawStatus?.Trim(), "1", StringComparison.OrdinalIgnoreCase)
                || string.Equals(rawStatus?.Trim(), "true", StringComparison.OrdinalIgnoreCase)
                || string.Equals(rawStatus?.Trim(), "Completed", StringComparison.OrdinalIgnoreCase);
            if (wasCompleted && !dto.Status)
            {
                throw new ConflictException("Completed maintenance records cannot be reverted back to Scheduled status.",
                    new Dictionary<string, string[]> { ["status"] = new[] { "Cannot revert Completed maintenance back to Scheduled." } });
            }

            NormalizeUpdateDto(dto);

            await ValidateVehicleAsync(dto.VehicleId, dto.CollegeId);

            ValidateMaintenanceData(
                dto.ServiceType,
                dto.ServiceDate,
                dto.Cost,
                dto.NextServiceDue,
                dto.VendorCenter,
                dto.Remarks);

            return await _repository.UpdateAsync(maintenanceId, dto, updatedBy);
        }

        public async Task<bool> DeleteAsync(long maintenanceId, long updatedBy)
        {
            if (maintenanceId <= 0)
                throw new ValidationException("Invalid maintenance ID.", new Dictionary<string, string[]> { ["maintenanceId"] = new[] { "Invalid maintenance ID." } });

            var existing = await _repository.GetByIdAsync(maintenanceId);
            if (existing == null)
                return false;

            await EnsureVehicleOwnedByCallerCollegeAsync(existing.VehicleId, null);

            return await _repository.DeleteAsync(maintenanceId, updatedBy);
        }

        public async Task<IEnumerable<VehicleMaintenanceLookupDto>> GetLookupAsync()
        {
            return await _repository.GetLookupAsync();
        }

        private async Task EnsureVehicleOwnedByCallerCollegeAsync(long vehicleId, int? collegeOverride)
        {
            var collegeId = collegeOverride ?? CampusContextResolver.ResolveCollegeId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);
            if (!collegeId.HasValue || collegeId.Value <= 0)
                return;

            var vehicle = await _context.TransportVehicles.AsNoTracking()
                .FirstOrDefaultAsync(v => v.VehicleId == vehicleId && !v.IsDeleted);
            if (vehicle != null && vehicle.CollegeId > 0 && vehicle.CollegeId != collegeId.Value)
            {
                throw new ForbiddenException("Access denied: Vehicle belongs to another college.");
            }
        }

        private async Task ValidateVehicleAsync(long vehicleId, int? collegeOverride)
        {
            if (vehicleId <= 0)
            {
                throw new ValidationException("Please select a valid vehicle.", new Dictionary<string, string[]>
                {
                    ["vehicleId"] = new[] { "VehicleId is required and must be greater than zero." }
                });
            }

            var vehicle = await _context.TransportVehicles.AsNoTracking()
                .FirstOrDefaultAsync(x => x.VehicleId == vehicleId);

            if (vehicle == null || vehicle.IsDeleted)
                throw new NotFoundException($"Selected vehicle ({vehicleId}) does not exist or has been deleted.");

            if (!vehicle.Status)
            {
                throw new ValidationException("Selected vehicle is inactive.", new Dictionary<string, string[]>
                {
                    ["vehicleId"] = new[] { "Selected vehicle is inactive." }
                });
            }

            await EnsureVehicleOwnedByCallerCollegeAsync(vehicleId, collegeOverride);
        }

        private static void ValidateMaintenanceData(
            string serviceType,
            DateTime serviceDate,
            decimal cost,
            DateTime? nextServiceDue,
            string? vendorCenter,
            string? remarks)
        {
            var errors = new FieldValidationBuilder();

            errors.Required("serviceType", serviceType, "Service type is required.")
                  .MaxLength("serviceType", serviceType, 150, "Service type cannot exceed 150 characters.")
                  .MaxLength("vendorCenter", vendorCenter, 150, "Vendor / service center name cannot exceed 150 characters.")
                  .MaxLength("remarks", remarks, 500, "Remarks cannot exceed 500 characters.");

            var istToday = TransportValidationHelper.GetIstToday();
            if (serviceDate == default || !TransportValidationHelper.IsValidCalendarDate(serviceDate))
            {
                errors.Add("serviceDate", "Service date is required and must be a valid calendar date.");
            }
            else if (serviceDate.Date > istToday)
            {
                errors.Add("serviceDate", "Service date cannot be in the future.");
            }

            if (cost < 0)
            {
                errors.Add("cost", "Maintenance cost cannot be negative.");
            }
            else if (!TransportValidationHelper.HasMaxDecimalPlaces(cost, 2))
            {
                errors.Add("cost", "Maintenance cost cannot have more than 2 decimal places.");
            }

            if (nextServiceDue.HasValue)
            {
                if (!TransportValidationHelper.IsValidCalendarDate(nextServiceDue))
                    errors.Add("nextServiceDue", "Next service due date must be a valid calendar date.");
                else if (serviceDate != default && nextServiceDue.Value.Date < serviceDate.Date)
                    errors.Add("nextServiceDue", "Next service due date cannot be before the service date.");
            }

            errors.ThrowIfInvalid();
        }

        private static void NormalizeCreateDto(CreateVehicleMaintenanceDto dto)
        {
            dto.ServiceType = dto.ServiceType?.Trim() ?? string.Empty;
            dto.VendorCenter = NormalizeOptionalText(dto.VendorCenter);
            dto.Remarks = NormalizeOptionalText(dto.Remarks);
            if (dto.ServiceDate != default) dto.ServiceDate = dto.ServiceDate.Date;
            if (dto.NextServiceDue.HasValue) dto.NextServiceDue = dto.NextServiceDue.Value.Date;
        }

        private static void NormalizeUpdateDto(UpdateVehicleMaintenanceDto dto)
        {
            dto.ServiceType = dto.ServiceType?.Trim() ?? string.Empty;
            dto.VendorCenter = NormalizeOptionalText(dto.VendorCenter);
            dto.Remarks = NormalizeOptionalText(dto.Remarks);
            if (dto.ServiceDate != default) dto.ServiceDate = dto.ServiceDate.Date;
            if (dto.NextServiceDue.HasValue) dto.NextServiceDue = dto.NextServiceDue.Value.Date;
        }

        private static string? NormalizeOptionalText(string? value)
        {
            return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        }

        private static string NormalizeSortOrder(string? sortOrder)
        {
            return string.Equals(sortOrder, "asc", StringComparison.OrdinalIgnoreCase) ? "asc" : "desc";
        }

        private static string NormalizeSortBy(string? sortBy)
        {
            var allowedFields = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "ServiceDate", "ServiceType", "VehicleNumber", "Cost"
            };
            return !string.IsNullOrWhiteSpace(sortBy) && allowedFields.Contains(sortBy) ? sortBy : "ServiceDate";
        }
    }
}
