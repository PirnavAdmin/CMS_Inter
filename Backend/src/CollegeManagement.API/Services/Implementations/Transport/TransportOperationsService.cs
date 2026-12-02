using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.Dtos.Transport.Operations;
using CollegeManagement.API.Enums;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Dapper;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Services.Implementations.Transport
{
    public class TransportOperationsService : ITransportOperationsService
    {
        private readonly ITransportOperationsRepository _repository;
        private readonly AppDbContext? _context;
        private readonly IHttpContextAccessor? _httpContextAccessor;

        public TransportOperationsService(
            ITransportOperationsRepository repository,
            AppDbContext? context = null,
            IHttpContextAccessor? httpContextAccessor = null)
        {
            _repository = repository;
            _context = context;
            _httpContextAccessor = httpContextAccessor;
        }

        public async Task<VehicleTripsResponseDto> GetTripsResponseAsync(
            long? routeId,
            long? vehicleId,
            DateTime? tripDate,
            string? status,
            string? search,
            CancellationToken ct = default)
        {
            if (tripDate.HasValue && !TransportValidationHelper.IsValidCalendarDate(tripDate))
            {
                throw new ValidationException("Invalid tripDate filter.", new Dictionary<string, string[]>
                {
                    ["tripDate"] = new[] { "Invalid trip date provided." }
                });
            }

            if (!string.IsNullOrWhiteSpace(status) && !TransportValidationHelper.TryNormalizeTripStatus(status, out var normStatus))
            {
                throw new ValidationException("Invalid trip status filter.", new Dictionary<string, string[]>
                {
                    ["status"] = new[] { "Trip status must be one of: Scheduled, Running, In Progress, Delayed, Completed, Cancelled." }
                });
            }
            else if (!string.IsNullOrWhiteSpace(status))
            {
                TransportValidationHelper.TryNormalizeTripStatus(status, out status);
            }

            var tripCards = await _repository.GetTripsAsync(routeId, vehicleId, tripDate, status, search?.Trim(), ct);

            var metrics = new VehicleTripMetricsDto
            {
                VehiclesRunning = tripCards.Count(x => x.Status == "Running" || x.Status == "In Progress"),
                TripsCompleted = tripCards.Count(x => x.Status == "Completed"),
                DelayedTrips = tripCards.Count(x => x.Status == "Delayed" || x.Status == "Cancelled"),
                OfflineGpsDevices = 0,
                ActiveMorningTrips = tripCards.Count(x => x.Status == "Running" || x.Status == "In Progress"),
                StudentsOnBoard = tripCards.Sum(x => x.StudentsCount),
                ActiveEveningTrips = 0
            };

            return new VehicleTripsResponseDto
            {
                Metrics = metrics,
                Trips = tripCards
            };
        }

        public async Task<long> CreateTripAsync(VehicleTripCardDto dto, CancellationToken ct = default)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            var normalizedStatus = string.IsNullOrWhiteSpace(dto.Status) ? "Running" : dto.Status.Trim();
            if (!TransportValidationHelper.TryNormalizeTripStatus(normalizedStatus, out var validStatus))
            {
                throw new ValidationException("Invalid trip status.", new Dictionary<string, string[]>
                {
                    ["status"] = new[] { "Status must be Scheduled, Running, In Progress, Delayed, Completed, or Cancelled." }
                });
            }
            dto.Status = validStatus;

            var errors = new FieldValidationBuilder();
            if (dto.VehicleId <= 0) errors.Add("vehicleId", "VehicleId is required and must be greater than zero.");
            if (dto.RouteId <= 0) errors.Add("routeId", "RouteId is required and must be greater than zero.");
            if (dto.DriverId <= 0) errors.Add("driverId", "DriverId is required and must be greater than zero.");
            if (dto.StudentsCount < 0) errors.Add("studentsCount", "Students count cannot be negative.");

            TimeSpan? startTs = null;
            TimeSpan? endTs = null;
            if (!string.IsNullOrWhiteSpace(dto.MorningTripTime))
            {
                if (!TransportValidationHelper.TryParseTripTime(dto.MorningTripTime, out var ts))
                    errors.Add("morningTripTime", "Invalid start time format (expected HH:mm).");
                else
                    startTs = ts;
            }
            if (!string.IsNullOrWhiteSpace(dto.EveningTripTime))
            {
                if (!TransportValidationHelper.TryParseTripTime(dto.EveningTripTime, out var ts))
                    errors.Add("eveningTripTime", "Invalid end time format (expected HH:mm).");
                else
                    endTs = ts;
            }
            if (startTs.HasValue && endTs.HasValue && endTs.Value <= startTs.Value)
                errors.Add("eveningTripTime", "Trip end time must be later than start time.");

            errors.ThrowIfInvalid();

            if (_context != null)
            {
                var route = await _context.TransportRoutes.AsNoTracking()
                    .FirstOrDefaultAsync(r => r.RouteId == dto.RouteId && !r.IsDeleted, ct);
                if (route == null || !route.Status)
                    throw new ValidationException("Selected route does not exist or is inactive.", new Dictionary<string, string[]> { ["routeId"] = new[] { "Valid active route is required." } });

                var vehicle = await _context.TransportVehicles.AsNoTracking()
                    .FirstOrDefaultAsync(v => v.VehicleId == dto.VehicleId && !v.IsDeleted, ct);
                if (vehicle == null || !vehicle.Status)
                    throw new ValidationException("Selected vehicle does not exist or is inactive.", new Dictionary<string, string[]> { ["vehicleId"] = new[] { "Valid active vehicle is required." } });

                var callerCollegeId = CampusContextResolver.ResolveCollegeId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);
                if (callerCollegeId.HasValue && callerCollegeId.Value > 0 && vehicle.CollegeId > 0 && vehicle.CollegeId != callerCollegeId.Value)
                    throw new ForbiddenException("Access denied: Vehicle belongs to another college.");

                if (dto.StudentsCount > vehicle.Capacity)
                    throw new ValidationException($"Students count ({dto.StudentsCount}) exceeds vehicle seating capacity ({vehicle.Capacity}).",
                        new Dictionary<string, string[]> { ["studentsCount"] = new[] { $"Cannot exceed vehicle capacity ({vehicle.Capacity})." } });

                var today = TransportValidationHelper.GetIstToday();
                var conn = _context.Database.GetDbConnection();
                var underMaintenance = await conn.ExecuteScalarAsync<int>(@"
                    SELECT COUNT(1) FROM VehicleMaintenances
                    WHERE VehicleId = @VehicleId AND IsDeleted = 0
                      AND (Status = 'In Progress' OR (Status = 'Scheduled' AND DATE(ServiceDate) = @Today));",
                    new { dto.VehicleId, Today = today });
                if (underMaintenance > 0)
                    throw new ConflictException($"Vehicle '{vehicle.VehicleNumber}' is under maintenance and cannot run trips.");

                if ((vehicle.InsuranceExpiry.HasValue && vehicle.InsuranceExpiry.Value.Date < today) ||
                    (vehicle.FitnessExpiry.HasValue && vehicle.FitnessExpiry.Value.Date < today) ||
                    (vehicle.PollutionExpiry.HasValue && vehicle.PollutionExpiry.Value.Date < today))
                {
                    throw new ValidationException($"Vehicle '{vehicle.VehicleNumber}' has expired mandatory certificate(s).");
                }

                // Driver check
                var staff = await _context.Staffs.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.Id == dto.DriverId && !s.IsDeleted && s.IsDriver && s.Status == "Active", ct);
                var drv = await _context.TransportDrivers.AsNoTracking()
                    .FirstOrDefaultAsync(d => !d.IsDeleted && d.Status && (d.DriverId == dto.DriverId || d.StaffId == (int)dto.DriverId), ct);
                if (staff == null && drv == null)
                    throw new ValidationException("Selected driver does not exist or is inactive.", new Dictionary<string, string[]> { ["driverId"] = new[] { "Valid active driver is required." } });

                var licExp = drv?.LicenceExpiry ?? staff?.DrivingLicenseExpiryDate;
                if (licExp.HasValue && licExp.Value.Date < today)
                    throw new ValidationException("Selected driver's driving license has expired.");

                if (staff != null && await _context.StaffLeaveRequests.AsNoTracking()
                    .AnyAsync(l => l.StaffId == staff.Id && l.Status == LeaveStatus.Approved && l.StartDate.Date <= today && l.EndDate.Date >= today, ct))
                {
                    throw new ConflictException("Selected driver is on approved leave today.");
                }

                // Prevent duplicate running trip for same vehicle or driver today
                if (dto.Status is "Running" or "In Progress")
                {
                    var dupRunning = await conn.ExecuteScalarAsync<int>(@"
                        SELECT COUNT(1)
                        FROM TransportTrips
                        WHERE IsDeleted = 0
                          AND DATE(COALESCE(TripDate, CreatedAt)) = @TripDate
                          AND COALESCE(Status, '') IN ('Running', 'In Progress')
                          AND (VehicleId = @VehicleId OR DriverId = @DriverId);",
                        new { TripDate = DateTime.UtcNow.Date, dto.VehicleId, dto.DriverId });
                    if (dupRunning > 0)
                        throw new ConflictException("A running trip already exists today for this vehicle or driver.");
                }
            }

            return await _repository.CreateTripAsync(dto, ct);
        }

        public async Task<bool> UpdateTripAsync(long tripId, VehicleTripCardDto dto, CancellationToken ct = default)
        {
            if (tripId <= 0)
                throw new ValidationException("Invalid trip ID.", new Dictionary<string, string[]> { ["tripId"] = new[] { "TripId must be greater than zero." } });

            if (dto == null)
                throw new ValidationException("Request body is required.");

            var errors = new FieldValidationBuilder();
            if (dto.StudentsCount < 0) errors.Add("studentsCount", "Students count cannot be negative.");

            TimeSpan? startTs = null;
            TimeSpan? endTs = null;
            if (!string.IsNullOrWhiteSpace(dto.MorningTripTime))
            {
                if (!TransportValidationHelper.TryParseTripTime(dto.MorningTripTime, out var ts))
                    errors.Add("morningTripTime", "Invalid start time format.");
                else
                    startTs = ts;
            }
            if (!string.IsNullOrWhiteSpace(dto.EveningTripTime))
            {
                if (!TransportValidationHelper.TryParseTripTime(dto.EveningTripTime, out var ts))
                    errors.Add("eveningTripTime", "Invalid end time format.");
                else
                    endTs = ts;
            }
            if (startTs.HasValue && endTs.HasValue && endTs.Value <= startTs.Value)
                errors.Add("eveningTripTime", "End time must be later than start time.");

            if (!string.IsNullOrWhiteSpace(dto.Status))
            {
                if (!TransportValidationHelper.TryNormalizeTripStatus(dto.Status, out var norm))
                    errors.Add("status", "Invalid trip status.");
                else
                    dto.Status = norm;
            }

            errors.ThrowIfInvalid();

            if (_context != null)
            {
                var conn = _context.Database.GetDbConnection();
                var current = await conn.QueryFirstOrDefaultAsync<(long TripId, long VehicleId, long DriverId, string? TripStatus, DateTime TripDate)?>(@"
                    SELECT TripId, VehicleId, DriverId, Status AS TripStatus, COALESCE(TripDate, DATE(CreatedAt)) AS TripDate
                    FROM TransportTrips
                    WHERE TripId = @TripId AND IsDeleted = 0 LIMIT 1;",
                    new { TripId = tripId });

                if (current == null)
                    return false;

                var vehicleCap = await _context.TransportVehicles.AsNoTracking()
                    .Where(v => v.VehicleId == current.Value.VehicleId && !v.IsDeleted)
                    .Select(v => (int?)v.Capacity)
                    .FirstOrDefaultAsync(ct);
                if (vehicleCap.HasValue && dto.StudentsCount > vehicleCap.Value)
                {
                    throw new ValidationException($"Students count ({dto.StudentsCount}) exceeds vehicle seating capacity ({vehicleCap.Value}).",
                        new Dictionary<string, string[]> { ["studentsCount"] = new[] { $"Cannot exceed vehicle capacity ({vehicleCap.Value})." } });
                }

                if (!string.IsNullOrWhiteSpace(dto.Status) && !string.IsNullOrWhiteSpace(current.Value.TripStatus))
                {
                    ValidateTripTransition(current.Value.TripStatus!, dto.Status!);

                    if (dto.Status is "Running" or "In Progress")
                    {
                        var dupRunning = await conn.ExecuteScalarAsync<int>(@"
                            SELECT COUNT(1)
                            FROM TransportTrips
                            WHERE IsDeleted = 0
                              AND TripId != @TripId
                              AND DATE(COALESCE(TripDate, CreatedAt)) = DATE(@TripDate)
                              AND COALESCE(Status, '') IN ('Running', 'In Progress')
                              AND (VehicleId = @VehicleId OR DriverId = @DriverId);",
                            new { TripId = tripId, current.Value.TripDate, current.Value.VehicleId, current.Value.DriverId });
                        if (dupRunning > 0)
                            throw new ConflictException("Another running trip already exists on this date for the same vehicle or driver.");
                    }
                }
            }

            return await _repository.UpdateTripAsync(tripId, dto, ct);
        }

        public async Task<bool> DeleteTripAsync(long tripId, CancellationToken ct = default)
        {
            if (tripId <= 0)
                throw new ValidationException("Invalid trip ID.", new Dictionary<string, string[]> { ["tripId"] = new[] { "TripId must be greater than zero." } });

            if (_context != null)
            {
                var conn = _context.Database.GetDbConnection();
                var currentStatus = await conn.QueryFirstOrDefaultAsync<string?>(@"
                    SELECT Status FROM TransportTrips WHERE TripId = @TripId AND IsDeleted = 0 LIMIT 1;",
                    new { TripId = tripId });
                if (currentStatus == null)
                    return false;

                if (currentStatus is "Running" or "In Progress")
                    throw new ConflictException("Cannot delete an ongoing running trip. Complete or cancel the trip first.");
            }

            return await _repository.DeleteTripAsync(tripId, ct);
        }

        public Task<List<GpsVehicleTrackingDto>> GetGpsTrackingAsync(CancellationToken ct = default) =>
            _repository.GetGpsTrackingAsync(ct);

        private static void ValidateTripTransition(string currentStatus, string targetStatus)
        {
            if (string.Equals(currentStatus, targetStatus, StringComparison.OrdinalIgnoreCase))
                return;

            var allowed = currentStatus.Trim().ToLowerInvariant() switch
            {
                "scheduled" => new[] { "running", "in progress", "delayed", "cancelled" },
                "delayed" => new[] { "running", "in progress", "completed", "cancelled" },
                "running" or "in progress" => new[] { "delayed", "completed", "cancelled" },
                "completed" => Array.Empty<string>(),
                "cancelled" => Array.Empty<string>(),
                _ => new[] { "scheduled", "running", "in progress", "delayed", "completed", "cancelled" }
            };

            if (!allowed.Contains(targetStatus.Trim().ToLowerInvariant()))
            {
                throw new ConflictException(
                    $"Invalid trip status transition from '{currentStatus}' to '{targetStatus}'.",
                    new Dictionary<string, string[]> { ["status"] = new[] { $"Cannot change trip status from '{currentStatus}' to '{targetStatus}'." } });
            }
        }
    }
}
