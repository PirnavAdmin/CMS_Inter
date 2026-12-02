using CollegeManagement.API.Common;
using CollegeManagement.API.Dtos.Transport.Vehicle;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Services.Implementations
{
    public class TransportVehicleService : ITransportVehicleService
    {
        private readonly ITransportVehicleRepository _repository;

        public TransportVehicleService(ITransportVehicleRepository repository)
        {
            _repository = repository;
        }

        public async Task<PagedResult<TransportVehicleDto>> GetAllAsync(TransportVehicleFilterDto filter)
        {
            TransportValidationHelper.ValidateFilterPagination(filter.PageNumber, filter.PageSize);
            return await _repository.GetAllAsync(filter);
        }

        public async Task<TransportVehicleDto?> GetByIdAsync(long vehicleId)
        {
            if (vehicleId <= 0)
            {
                throw new ValidationException("Invalid vehicle ID.", new Dictionary<string, string[]>
                {
                    ["vehicleId"] = new[] { "VehicleId must be greater than zero." }
                });
            }

            return await _repository.GetByIdAsync(vehicleId);
        }

        public async Task<long> CreateAsync(CreateTransportVehicleDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            var errors = new FieldValidationBuilder();

            dto.VehicleNumber = TransportValidationHelper.NormalizeUpper(dto.VehicleNumber);
            dto.RegistrationNumber = TransportValidationHelper.NormalizeUpper(dto.RegistrationNumber);
            dto.VehicleName = TransportValidationHelper.TrimOrNull(dto.VehicleName);
            dto.VehicleType = TransportValidationHelper.TrimOrEmpty(dto.VehicleType);
            dto.Manufacturer = TransportValidationHelper.TrimOrNull(dto.Manufacturer);
            dto.Model = TransportValidationHelper.TrimOrNull(dto.Model);
            dto.ChassisNumber = TransportValidationHelper.NormalizeUpperOrNull(dto.ChassisNumber);
            dto.EngineNumber = TransportValidationHelper.NormalizeUpperOrNull(dto.EngineNumber);
            dto.GpsDeviceId = TransportValidationHelper.NormalizeUpperOrNull(dto.GpsDeviceId);
            dto.InsuranceNumber = TransportValidationHelper.NormalizeUpperOrNull(dto.InsuranceNumber);

            await ValidateVehicleFieldsAsync(
                errors,
                dto.CampusId,
                dto.CollegeId,
                dto.VehicleNumber,
                dto.RegistrationNumber,
                dto.VehicleName,
                dto.VehicleType,
                normalizedType => dto.VehicleType = normalizedType,
                dto.Capacity,
                dto.Manufacturer,
                dto.Model,
                dto.ChassisNumber,
                dto.EngineNumber,
                dto.GpsDeviceId,
                dto.InsuranceNumber,
                dto.InsuranceExpiry,
                dto.FitnessExpiry,
                dto.PollutionExpiry,
                isCreate: true,
                existing: null);

            errors.ThrowIfInvalid();

            var duplicate = await _repository.FindDuplicateFieldAsync(
                dto.VehicleNumber,
                dto.RegistrationNumber,
                dto.ChassisNumber,
                dto.EngineNumber,
                dto.GpsDeviceId,
                dto.CollegeId);

            if (duplicate != null)
            {
                throw new ConflictException(duplicate.Value.Message, new Dictionary<string, string[]>
                {
                    [duplicate.Value.Field] = new[] { duplicate.Value.Message }
                });
            }

            return await _repository.CreateAsync(dto, userId);
        }

        public async Task<bool> UpdateAsync(long vehicleId, UpdateTransportVehicleDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            var existing = await _repository.GetByIdAsync(vehicleId);
            if (existing == null)
                return false;

            var effectiveCampusId = dto.CampusId.HasValue && dto.CampusId.Value > 0 ? dto.CampusId : existing.CampusId;
            var effectiveCollegeId = dto.CollegeId.HasValue && dto.CollegeId.Value > 0 ? dto.CollegeId : existing.CollegeId;
            dto.CampusId = effectiveCampusId;
            dto.CollegeId = effectiveCollegeId;

            dto.VehicleNumber = TransportValidationHelper.NormalizeUpper(dto.VehicleNumber);
            dto.RegistrationNumber = TransportValidationHelper.NormalizeUpper(dto.RegistrationNumber);
            dto.VehicleName = TransportValidationHelper.TrimOrNull(dto.VehicleName);
            dto.VehicleType = TransportValidationHelper.TrimOrEmpty(dto.VehicleType);
            dto.Manufacturer = TransportValidationHelper.TrimOrNull(dto.Manufacturer);
            dto.Model = TransportValidationHelper.TrimOrNull(dto.Model);
            dto.ChassisNumber = TransportValidationHelper.NormalizeUpperOrNull(dto.ChassisNumber);
            dto.EngineNumber = TransportValidationHelper.NormalizeUpperOrNull(dto.EngineNumber);
            dto.GpsDeviceId = TransportValidationHelper.NormalizeUpperOrNull(dto.GpsDeviceId);
            dto.InsuranceNumber = TransportValidationHelper.NormalizeUpperOrNull(dto.InsuranceNumber);

            var errors = new FieldValidationBuilder();

            await ValidateVehicleFieldsAsync(
                errors,
                dto.CampusId,
                dto.CollegeId,
                dto.VehicleNumber,
                dto.RegistrationNumber,
                dto.VehicleName,
                dto.VehicleType,
                normalizedType => dto.VehicleType = normalizedType,
                dto.Capacity,
                dto.Manufacturer,
                dto.Model,
                dto.ChassisNumber,
                dto.EngineNumber,
                dto.GpsDeviceId,
                dto.InsuranceNumber,
                dto.InsuranceExpiry,
                dto.FitnessExpiry,
                dto.PollutionExpiry,
                isCreate: false,
                existing: existing);

            var activeStudents = await _repository.GetActiveAssignedStudentCountAsync(vehicleId);
            if (dto.Capacity >= 1 && dto.Capacity < activeStudents)
            {
                errors.Add("capacity", $"Capacity ({dto.Capacity}) cannot be less than currently assigned active students ({activeStudents}).");
            }

            errors.ThrowIfInvalid();

            if (string.Equals(existing.Status, "Active", StringComparison.OrdinalIgnoreCase) && !dto.Status)
            {
                var blocker = await _repository.GetDeleteOrDeactivateBlockerAsync(vehicleId, isDelete: false);
                if (!string.IsNullOrEmpty(blocker))
                    throw new ConflictException(blocker);
            }

            var duplicate = await _repository.FindDuplicateFieldAsync(
                dto.VehicleNumber,
                dto.RegistrationNumber,
                dto.ChassisNumber,
                dto.EngineNumber,
                dto.GpsDeviceId,
                dto.CollegeId,
                excludeVehicleId: vehicleId,
                skipUnchangedLegacyChassisEngine: true,
                existingChassis: existing.ChassisNumber,
                existingEngine: existing.EngineNumber);

            if (duplicate != null)
            {
                throw new ConflictException(duplicate.Value.Message, new Dictionary<string, string[]>
                {
                    [duplicate.Value.Field] = new[] { duplicate.Value.Message }
                });
            }

            return await _repository.UpdateAsync(vehicleId, dto, userId);
        }

        public async Task<bool> DeleteAsync(long vehicleId, long? userId)
        {
            if (vehicleId <= 0)
            {
                throw new ValidationException("Invalid vehicle ID.", new Dictionary<string, string[]>
                {
                    ["vehicleId"] = new[] { "VehicleId must be greater than zero." }
                });
            }

            var existing = await _repository.GetByIdAsync(vehicleId);
            if (existing == null)
                return false;

            var blocker = await _repository.GetDeleteOrDeactivateBlockerAsync(vehicleId, isDelete: true);
            if (!string.IsNullOrEmpty(blocker))
                throw new ConflictException(blocker);

            return await _repository.DeleteAsync(vehicleId, userId);
        }

        public async Task<IEnumerable<TransportVehicleLookupDto>> GetLookupAsync()
        {
            return await _repository.GetLookupAsync();
        }

        public async Task<TransportVehicleDto?> GetByIdOrNumberAsync(string vehicleIdOrNumber)
        {
            return await _repository.GetByIdOrNumberAsync(vehicleIdOrNumber);
        }

        private async Task ValidateVehicleFieldsAsync(
            FieldValidationBuilder errors,
            int? campusId,
            int? collegeId,
            string vehicleNumber,
            string registrationNumber,
            string? vehicleName,
            string vehicleType,
            Action<string> setNormalizedVehicleType,
            int capacity,
            string? manufacturer,
            string? model,
            string? chassisNumber,
            string? engineNumber,
            string? gpsDeviceId,
            string? insuranceNumber,
            DateTime? insuranceExpiry,
            DateTime? fitnessExpiry,
            DateTime? pollutionExpiry,
            bool isCreate,
            TransportVehicleDto? existing)
        {
            if (!campusId.HasValue || campusId.Value <= 0)
            {
                errors.Add("campusId", "CampusId is required to create or update a vehicle.");
            }
            else
            {
                var campusActive = await _repository.CampusExistsAsync(campusId.Value);
                if (!campusActive)
                {
                    errors.Add("campusId", $"Campus with ID {campusId.Value} does not exist or is inactive.");
                }
                else if (collegeId.HasValue && collegeId.Value > 0 &&
                         !await _repository.CampusBelongsToCollegeAsync(campusId.Value, collegeId.Value))
                {
                    errors.Add("campusId", $"Campus {campusId.Value} does not belong to the active college ({collegeId.Value}).");
                }
            }

            errors.Required("vehicleNumber", vehicleNumber, "Vehicle number is required.")
                  .MaxLength("vehicleNumber", vehicleNumber, 50, "Vehicle number cannot exceed 50 characters.");

            if (string.IsNullOrWhiteSpace(registrationNumber))
            {
                errors.Add("registrationNumber", "Registration number is required.");
            }
            else if (registrationNumber.Length > 50)
            {
                errors.Add("registrationNumber", "Registration number cannot exceed 50 characters.");
            }
            else if (!TransportValidationHelper.IsValidIndianVehicleRegistration(registrationNumber))
            {
                errors.Add("registrationNumber", "Invalid Indian vehicle registration format (e.g., TS09AB1234, TG07XY9999, AP28CD5678, 24BH1234AB).");
            }

            if (string.IsNullOrWhiteSpace(vehicleType))
            {
                errors.Add("vehicleType", "Vehicle type is required.");
            }
            else if (!TransportValidationHelper.TryNormalizeVehicleType(vehicleType, out var normalizedType))
            {
                errors.Add("vehicleType", "Vehicle type must be one of: Bus, Mini Bus, Mini-Bus, Van.");
            }
            else
            {
                setNormalizedVehicleType(normalizedType);
            }

            if (capacity < 1 || capacity > 120)
            {
                errors.Add("capacity", "Seating capacity must be a whole number between 1 and 120.");
            }

            errors.MaxLength("vehicleName", vehicleName, 100, "Vehicle name cannot exceed 100 characters.")
                  .MaxLength("manufacturer", manufacturer, 50, "Manufacturer cannot exceed 50 characters.")
                  .MaxLength("model", model, 50, "Model cannot exceed 50 characters.")
                  .MaxLength("chassisNumber", chassisNumber, 50, "Chassis number cannot exceed 50 characters.")
                  .MaxLength("engineNumber", engineNumber, 50, "Engine number cannot exceed 50 characters.")
                  .MaxLength("gpsDeviceId", gpsDeviceId, 50, "GPS device ID cannot exceed 50 characters.")
                  .MaxLength("insuranceNumber", insuranceNumber, 50, "Insurance policy number cannot exceed 50 characters.");

            var today = TransportValidationHelper.GetIstToday();
            ValidateCertificateExpiry(errors, "insuranceExpiry", "Insurance expiry", insuranceExpiry, isCreate, existing?.InsuranceExpiry, today);
            ValidateCertificateExpiry(errors, "fitnessExpiry", "Fitness certificate expiry", fitnessExpiry, isCreate, existing?.FitnessExpiry, today);
            ValidateCertificateExpiry(errors, "pollutionExpiry", "Pollution certificate (PUC) expiry", pollutionExpiry, isCreate, existing?.PollutionExpiry, today);
        }

        private static void ValidateCertificateExpiry(
            FieldValidationBuilder errors,
            string field,
            string label,
            DateTime? value,
            bool isCreate,
            DateTime? existingValue,
            DateTime today)
        {
            if (!value.HasValue)
                return;

            if (!TransportValidationHelper.IsValidCalendarDate(value))
            {
                errors.Add(field, $"{label} date must be a valid date between 1990 and 2100.");
                return;
            }

            var newDate = value.Value.Date;
            var unchangedOnUpdate = !isCreate && existingValue.HasValue && existingValue.Value.Date == newDate;
            if (!unchangedOnUpdate && newDate < today)
            {
                errors.Add(field, $"{label} date cannot be in the past.");
            }
        }
    }
}
