using CollegeManagement.API.Common;
using CollegeManagement.API.Dtos.Transport.PickupPoint;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Services.Implementations
{
    public class PickupPointService : IPickupPointService
    {
        private readonly IPickupPointRepository _repository;
        private readonly ITransportRouteRepository _routeRepository;

        public PickupPointService(
            IPickupPointRepository repository,
            ITransportRouteRepository routeRepository)
        {
            _repository = repository;
            _routeRepository = routeRepository;
        }

        public async Task<PagedResult<PickupPointDto>> GetAllAsync(PickupPointFilterDto filter)
        {
            TransportValidationHelper.ValidateFilterPagination(filter.PageNumber, filter.PageSize);
            return await _repository.GetAllAsync(filter);
        }

        public async Task<PickupPointDto?> GetByIdAsync(long pickupPointId)
        {
            if (pickupPointId <= 0)
            {
                throw new ValidationException("Invalid pickup point ID.", new Dictionary<string, string[]>
                {
                    ["pickupPointId"] = new[] { "PickupPointId must be greater than zero." }
                });
            }

            return await _repository.GetByIdAsync(pickupPointId);
        }

        public async Task<long> CreateAsync(CreatePickupPointDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            dto.PickupPointName = TransportValidationHelper.TrimOrEmpty(dto.PickupPointName);
            dto.Landmark = TransportValidationHelper.TrimOrNull(dto.Landmark);
            dto.Description = TransportValidationHelper.TrimOrNull(dto.Description);

            await ValidatePickupPointAsync(
                dto.RouteId,
                dto.CampusId,
                cId => dto.CampusId = cId,
                dto.PickupPointName,
                dto.Landmark,
                dto.Description,
                dto.SequenceNo,
                dto.DistanceFromStart,
                dto.MonthlyFee,
                dto.PickupTime,
                dto.DropTime,
                dto.Status,
                excludePickupPointId: null);

            return await _repository.CreateAsync(dto, userId);
        }

        public async Task<bool> UpdateAsync(long pickupPointId, UpdatePickupPointDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            var existing = await _repository.GetByIdAsync(pickupPointId);
            if (existing == null)
                return false;

            if (dto.RouteId <= 0)
                dto.RouteId = existing.RouteId;

            if ((!dto.CampusId.HasValue || dto.CampusId.Value <= 0) && existing.CampusId.HasValue)
                dto.CampusId = existing.CampusId;

            dto.PickupPointName = TransportValidationHelper.TrimOrEmpty(dto.PickupPointName);
            dto.Landmark = TransportValidationHelper.TrimOrNull(dto.Landmark);
            dto.Description = TransportValidationHelper.TrimOrNull(dto.Description);

            await ValidatePickupPointAsync(
                dto.RouteId,
                dto.CampusId,
                cId => dto.CampusId = cId,
                dto.PickupPointName,
                dto.Landmark,
                dto.Description,
                dto.SequenceNo,
                dto.DistanceFromStart,
                dto.MonthlyFee,
                dto.PickupTime,
                dto.DropTime,
                dto.Status,
                excludePickupPointId: pickupPointId);

            if (existing.Status && !dto.Status)
            {
                var blocker = await _repository.GetDeleteOrDeactivateBlockerAsync(pickupPointId, isDelete: false);
                if (!string.IsNullOrEmpty(blocker))
                    throw new ConflictException(blocker);
            }

            return await _repository.UpdateAsync(pickupPointId, dto, userId);
        }

        public async Task<bool> DeleteAsync(long pickupPointId, long? userId)
        {
            if (pickupPointId <= 0)
            {
                throw new ValidationException("Invalid pickup point ID.", new Dictionary<string, string[]>
                {
                    ["pickupPointId"] = new[] { "PickupPointId must be greater than zero." }
                });
            }

            var existing = await _repository.GetByIdAsync(pickupPointId);
            if (existing == null)
                return false;

            var blocker = await _repository.GetDeleteOrDeactivateBlockerAsync(pickupPointId, isDelete: true);
            if (!string.IsNullOrEmpty(blocker))
                throw new ConflictException(blocker);

            return await _repository.DeleteAsync(pickupPointId, userId);
        }

        public async Task<IEnumerable<PickupPointLookupDto>> GetLookupAsync(long? routeId)
        {
            return await _repository.GetLookupAsync(routeId);
        }

        public async Task<PickupPointDto?> GetByIdOrNameAsync(string pickupIdOrName)
        {
            return await _repository.GetByIdOrNameAsync(pickupIdOrName);
        }

        public async Task<bool> ExistsAsync(long routeId, string pickupPointName, long? excludePickupPointId = null)
        {
            return await _repository.ExistsAsync(routeId, pickupPointName, excludePickupPointId);
        }

        public async Task<bool> SequenceExistsAsync(long routeId, int sequenceNo, long? excludePickupPointId = null)
        {
            return await _repository.SequenceExistsAsync(routeId, sequenceNo, excludePickupPointId);
        }

        private async Task ValidatePickupPointAsync(
            long routeId,
            long? requestedCampusId,
            Action<long?> setCampusId,
            string pickupPointName,
            string? landmark,
            string? description,
            int sequenceNo,
            decimal distanceFromStart,
            decimal monthlyFee,
            TimeSpan pickupTime,
            TimeSpan dropTime,
            bool status,
            long? excludePickupPointId)
        {
            var errors = new FieldValidationBuilder();

            if (routeId <= 0)
            {
                errors.Add("routeId", "RouteId is required and must be greater than zero.");
            }

            errors.Required("pickupPointName", pickupPointName, "Pickup point name is required.")
                  .MaxLength("pickupPointName", pickupPointName, 150, "Pickup point name cannot exceed 150 characters.")
                  .MaxLength("landmark", landmark, 250, "Landmark cannot exceed 250 characters.")
                  .MaxLength("description", description, 500, "Description cannot exceed 500 characters.");

            if (sequenceNo < 1)
                errors.Add("sequenceNo", "Sequence number must be a positive integer (>= 1).");

            if (distanceFromStart < 0)
                errors.Add("distanceFromStart", "Distance from start cannot be negative.");
            else if (!TransportValidationHelper.HasMaxDecimalPlaces(distanceFromStart, 2))
                errors.Add("distanceFromStart", "Distance from start cannot have more than 2 decimal places.");

            if (monthlyFee < 0)
                errors.Add("monthlyFee", "Monthly fee cannot be negative.");
            else if (!TransportValidationHelper.HasMaxDecimalPlaces(monthlyFee, 2))
                errors.Add("monthlyFee", "Monthly fee cannot have more than 2 decimal places.");

            if (pickupTime >= dropTime)
                errors.Add("dropTime", "Drop time must be after pickup time.");

            errors.ThrowIfInvalid();

            var route = await _routeRepository.GetByIdAsync(routeId);
            if (route == null)
                throw new NotFoundException($"Route with ID {routeId} not found.");

            if (status && !string.Equals(route.Status, "Active", StringComparison.OrdinalIgnoreCase))
            {
                throw new ValidationException(
                    $"Route with ID {routeId} is inactive.",
                    new Dictionary<string, string[]> { ["routeId"] = new[] { $"Route '{route.RouteName}' is inactive." } });
            }

            if (requestedCampusId.HasValue && requestedCampusId.Value > 0 &&
                route.CampusId.HasValue && route.CampusId.Value > 0 &&
                requestedCampusId.Value != route.CampusId.Value)
            {
                throw new ValidationException(
                    "Pickup point campus does not match the selected route's campus.",
                    new Dictionary<string, string[]> { ["campusId"] = new[] { "Pickup point campus must match the selected route's campus." } });
            }

            setCampusId(route.CampusId);

            if (route.DistanceKm > 0 && distanceFromStart > route.DistanceKm)
            {
                throw new ValidationException(
                    $"Distance from start ({distanceFromStart} km) cannot exceed the route's total distance ({route.DistanceKm} km).",
                    new Dictionary<string, string[]>
                    {
                        ["distanceFromStart"] = new[] { $"Distance ({distanceFromStart} km) cannot exceed route total distance ({route.DistanceKm} km)." }
                    });
            }

            if (await _repository.ExistsAsync(routeId, pickupPointName, excludePickupPointId))
            {
                throw new ConflictException(
                    "Pickup point already exists for this route.",
                    new Dictionary<string, string[]> { ["pickupPointName"] = new[] { $"Pickup point '{pickupPointName}' already exists on this route." } });
            }

            if (await _repository.SequenceExistsAsync(routeId, sequenceNo, excludePickupPointId))
            {
                throw new ConflictException(
                    "Pickup point sequence number already exists for this route.",
                    new Dictionary<string, string[]> { ["sequenceNo"] = new[] { $"Sequence number {sequenceNo} is already used on this route." } });
            }

            var otherStops = (await _repository.GetAllByRouteIdAsync(routeId))
                .Where(s => !excludePickupPointId.HasValue || s.PickupPointId != excludePickupPointId.Value)
                .OrderBy(s => s.SequenceNo)
                .ToList();

            if (otherStops.Count > 0)
            {
                bool descending = otherStops.Count >= 2 &&
                                  otherStops[^1].DistanceFromStart < otherStops[0].DistanceFromStart;

                var prev = otherStops.LastOrDefault(s => s.SequenceNo < sequenceNo);
                var next = otherStops.FirstOrDefault(s => s.SequenceNo > sequenceNo);

                if (descending)
                {
                    if ((prev != null && distanceFromStart > prev.DistanceFromStart) ||
                        (next != null && distanceFromStart < next.DistanceFromStart))
                    {
                        throw new ValidationException(
                            "Pickup point distance must follow the route's sequence order.",
                            new Dictionary<string, string[]>
                            {
                                ["distanceFromStart"] = new[] { "Distance must stay ordered between adjacent pickup sequence stops on this route." }
                            });
                    }
                }
                else
                {
                    if ((prev != null && distanceFromStart < prev.DistanceFromStart) ||
                        (next != null && distanceFromStart > next.DistanceFromStart))
                    {
                        throw new ValidationException(
                            "Pickup point distance must follow the route's sequence order.",
                            new Dictionary<string, string[]>
                            {
                                ["distanceFromStart"] = new[] { "Distance must stay ordered between adjacent pickup sequence stops on this route." }
                            });
                    }
                }
            }
        }
    }
}
