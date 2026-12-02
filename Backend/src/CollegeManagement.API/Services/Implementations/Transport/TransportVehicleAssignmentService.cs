using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using CollegeManagement.API.Common;
using CollegeManagement.API.Data;
using CollegeManagement.API.Dtos.Transport.VehicleAssignment;
using CollegeManagement.API.Enums;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Hubs;
using CollegeManagement.API.Models.Transport;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Dapper;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace CollegeManagement.API.Services.Implementations
{
    public class TransportVehicleAssignmentService : ITransportVehicleAssignmentService
    {
        private readonly ITransportVehicleAssignmentRepository _repository;
        private readonly AppDbContext _context;
        private readonly IHubContext<DriverNotificationHub> _hubContext;
        private readonly IHttpContextAccessor? _httpContextAccessor;

        private static readonly Regex AcademicYearRegex = new(@"^(\d{4})-(\d{4})$", RegexOptions.Compiled);

        public TransportVehicleAssignmentService(
            ITransportVehicleAssignmentRepository repository,
            AppDbContext context,
            IHubContext<DriverNotificationHub> hubContext,
            IHttpContextAccessor? httpContextAccessor = null)
        {
            _repository = repository;
            _context = context;
            _hubContext = hubContext;
            _httpContextAccessor = httpContextAccessor;
        }

        private async Task NotifyDriverAsync(
            long driverIdOrStaffId,
            long assignmentId,
            string type,
            string title,
            string message)
        {
            try
            {
                var driverRecord = await _context.TransportDrivers
                    .AsNoTracking()
                    .FirstOrDefaultAsync(d =>
                        d.DriverId == driverIdOrStaffId ||
                        d.StaffId == (int)driverIdOrStaffId);

                int staffId = driverRecord?.StaffId ?? (int)driverIdOrStaffId;
                if (staffId <= 0) return;

                var eventKey = $"{assignmentId}_{type}_{DateTime.UtcNow:yyyyMMddHH}";
                var alreadyExists = await _context.DriverNotifications
                    .AnyAsync(n => n.EventKey == eventKey);

                if (!alreadyExists)
                {
                    _context.DriverNotifications.Add(new DriverNotification
                    {
                        StaffId = staffId,
                        Type = type,
                        Title = title,
                        Message = message,
                        AssignmentId = assignmentId,
                        EventKey = eventKey,
                        CreatedTime = DateTime.UtcNow,
                        IsDelivered = false
                    });
                    await _context.SaveChangesAsync();
                }

                try
                {
                    await _hubContext.Clients
                        .Group($"driver-{staffId}")
                        .SendAsync("ReceiveNotification", new
                        {
                            type,
                            title,
                            message,
                            assignmentId,
                            createdAt = DateTime.UtcNow
                        });
                }
                catch { /* non-fatal */ }
            }
            catch { /* notification must never block an assignment write */ }
        }

        private static string BuildAssignmentMessage(
            string action,
            string? vehicleNumber,
            string? routeName,
            DateTime effectiveFrom,
            DateTime? effectiveTo)
        {
            var dateStr = effectiveFrom.ToString("dd MMM yyyy");
            var endStr = effectiveTo.HasValue
                ? $" to {effectiveTo.Value:dd MMM yyyy}"
                : string.Empty;

            return action switch
            {
                "ASSIGNMENT_CREATED" =>
                    $"You have been assigned Vehicle {vehicleNumber ?? "N/A"} on Route '{routeName ?? "N/A"}' effective {dateStr}{endStr}.",
                "ASSIGNMENT_UPDATED" =>
                    $"Your assignment has been updated: Vehicle {vehicleNumber ?? "N/A"} on Route '{routeName ?? "N/A"}', effective {dateStr}{endStr}.",
                "ASSIGNMENT_REMOVED" =>
                    $"Your vehicle/route assignment (Vehicle {vehicleNumber ?? "N/A"}, Route '{routeName ?? "N/A"}') has been removed.",
                "ASSIGNMENT_REASSIGNED" =>
                    $"You have been assigned Vehicle {vehicleNumber ?? "N/A"} on Route '{routeName ?? "N/A"}' effective {dateStr}{endStr}.",
                "ASSIGNMENT_DEASSIGNED" =>
                    $"You have been unassigned from Vehicle {vehicleNumber ?? "N/A"} on Route '{routeName ?? "N/A"}' as of {dateStr}.",
                _ => "Your transport assignment has been updated."
            };
        }

        public async Task<PagedResult<TransportVehicleAssignmentDto>> GetAllAsync(TransportVehicleAssignmentFilterDto filter)
        {
            TransportValidationHelper.ValidateFilterPagination(filter.PageNumber, filter.PageSize);
            return await _repository.GetAllAsync(filter);
        }

        public async Task<TransportVehicleAssignmentDto?> GetByIdAsync(long assignmentId)
        {
            if (assignmentId <= 0)
            {
                throw new ValidationException("Invalid assignment ID.", new Dictionary<string, string[]>
                {
                    ["assignmentId"] = new[] { "AssignmentId must be greater than zero." }
                });
            }

            return await _repository.GetByIdAsync(assignmentId);
        }

        public async Task<long> CreateAsync(CreateTransportVehicleAssignmentDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            NormalizeDto(dto);

            var validated = await ValidateAssignmentAsync(
                dto.RouteId,
                dto.VehicleId,
                dto.DriverId,
                dto.AttendantId,
                dto.EffectiveFrom,
                dto.EffectiveTo,
                dto.Shift,
                normalizedShift => dto.Shift = normalizedShift,
                dto.MorningTripTime,
                dto.EveningTripTime,
                dto.AcademicYear,
                dto.CampusId,
                dto.CollegeId,
                isActiveAssignment: dto.Status,
                excludeAssignmentId: null);

            dto.CampusId = validated.EffectiveCampusId;
            dto.CollegeId = validated.EffectiveCollegeId;

            long assignmentId;
            await using var tx = await _context.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
            try
            {
                await CheckOverlapsUnderLockAsync(
                    dto.VehicleId,
                    validated.DriverAliasIds,
                    validated.AttendantAliasIds,
                    dto.EffectiveFrom,
                    dto.EffectiveTo,
                    dto.Shift ?? "Morning",
                    validated.MorningTime,
                    validated.EveningTime,
                    isActiveAssignment: dto.Status,
                    excludeAssignmentId: null);

                assignmentId = await _repository.CreateAsync(dto, userId);
                await tx.CommitAsync();
            }
            catch
            {
                await tx.RollbackAsync();
                throw;
            }

            if (assignmentId > 0)
            {
                await NotifyDriverAsync(
                    dto.DriverId,
                    assignmentId,
                    "ASSIGNMENT_CREATED",
                    "New Vehicle Assigned",
                    BuildAssignmentMessage("ASSIGNMENT_CREATED", validated.VehicleNumber, validated.RouteName, dto.EffectiveFrom, dto.EffectiveTo));
            }

            return assignmentId;
        }

        public async Task<bool> UpdateAsync(long assignmentId, UpdateTransportVehicleAssignmentDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            if (assignmentId <= 0)
                return false;

            var existing = await _repository.GetByIdAsync(assignmentId);
            if (existing == null)
                return false;

            var previousDriverId = existing.DriverId;
            var driverChanged = dto.DriverId > 0 && dto.DriverId != previousDriverId;

            if (dto.EffectiveFrom == default)
                dto.EffectiveFrom = existing.EffectiveFrom;

            NormalizeDto(dto);

            var validated = await ValidateAssignmentAsync(
                dto.RouteId,
                dto.VehicleId,
                dto.DriverId,
                dto.AttendantId,
                dto.EffectiveFrom,
                dto.EffectiveTo,
                dto.Shift,
                normalizedShift => dto.Shift = normalizedShift,
                dto.MorningTripTime,
                dto.EveningTripTime,
                dto.AcademicYear,
                dto.CampusId ?? existing.CampusId,
                dto.CollegeId,
                isActiveAssignment: dto.Status,
                excludeAssignmentId: assignmentId);

            dto.CampusId = validated.EffectiveCampusId;
            dto.CollegeId = validated.EffectiveCollegeId;

            if (existing.IsActive && !dto.Status)
            {
                var activeStudentCount = await _context.StudentTransportAssignments
                    .CountAsync(s => s.VehicleAssignmentId == assignmentId && !s.IsDeleted && s.Status);
                if (activeStudentCount > 0)
                    throw new ConflictException($"Cannot deactivate vehicle assignment because {activeStudentCount} active student assignment(s) depend on it.");
            }

            bool success;
            await using var tx = await _context.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
            try
            {
                await CheckOverlapsUnderLockAsync(
                    dto.VehicleId,
                    validated.DriverAliasIds,
                    validated.AttendantAliasIds,
                    dto.EffectiveFrom,
                    dto.EffectiveTo,
                    dto.Shift ?? "Morning",
                    validated.MorningTime,
                    validated.EveningTime,
                    isActiveAssignment: dto.Status,
                    excludeAssignmentId: assignmentId);

                success = await _repository.UpdateAsync(assignmentId, dto, userId);
                await tx.CommitAsync();
            }
            catch
            {
                await tx.RollbackAsync();
                throw;
            }

            if (success)
            {
                if (driverChanged)
                {
                    await NotifyDriverAsync(
                        previousDriverId,
                        assignmentId,
                        "ASSIGNMENT_DEASSIGNED",
                        "Assignment Removed",
                        BuildAssignmentMessage("ASSIGNMENT_DEASSIGNED", validated.VehicleNumber, validated.RouteName, dto.EffectiveFrom, dto.EffectiveTo));

                    await NotifyDriverAsync(
                        dto.DriverId,
                        assignmentId,
                        "ASSIGNMENT_REASSIGNED",
                        "Vehicle Assignment Updated",
                        BuildAssignmentMessage("ASSIGNMENT_REASSIGNED", validated.VehicleNumber, validated.RouteName, dto.EffectiveFrom, dto.EffectiveTo));
                }
                else
                {
                    await NotifyDriverAsync(
                        dto.DriverId,
                        assignmentId,
                        "ASSIGNMENT_UPDATED",
                        "Assignment Details Updated",
                        BuildAssignmentMessage("ASSIGNMENT_UPDATED", validated.VehicleNumber, validated.RouteName, dto.EffectiveFrom, dto.EffectiveTo));
                }
            }

            return success;
        }

        public async Task<bool> DeleteAsync(long assignmentId, long? userId)
        {
            if (assignmentId <= 0)
            {
                throw new ValidationException("Invalid assignment ID.", new Dictionary<string, string[]>
                {
                    ["assignmentId"] = new[] { "AssignmentId must be greater than zero." }
                });
            }

            var existing = await _repository.GetByIdAsync(assignmentId);
            if (existing == null)
                return false;

            var conn = _context.Database.GetDbConnection();
            var activeStudents = await conn.ExecuteScalarAsync<int>(@"
                SELECT COUNT(1)
                FROM StudentTransportAssignments
                WHERE VehicleAssignmentId = @AssignmentId
                  AND IsDeleted = 0
                  AND Status = 1;",
                new { AssignmentId = assignmentId });
            if (activeStudents > 0)
                throw new ConflictException($"Cannot delete vehicle assignment because {activeStudents} active student transport assignment(s) depend on it.");

            var activeTrips = await conn.ExecuteScalarAsync<int>(@"
                SELECT COUNT(1)
                FROM TransportTrips
                WHERE VehicleId = @VehicleId
                  AND RouteId = @RouteId
                  AND IsDeleted = 0
                  AND COALESCE(Status, '') IN ('Scheduled', 'In Progress', 'Running', 'Delayed');",
                new { existing.VehicleId, existing.RouteId });
            if (activeTrips > 0)
                throw new ConflictException($"Cannot delete vehicle assignment because {activeTrips} scheduled or ongoing trip(s) exist for this vehicle and route.");

            var deleted = await _repository.DeleteAsync(assignmentId, userId);

            if (deleted)
            {
                var vehicle = await _context.TransportVehicles.AsNoTracking()
                    .FirstOrDefaultAsync(v => v.VehicleId == existing.VehicleId);
                var route = await _context.TransportRoutes.AsNoTracking()
                    .FirstOrDefaultAsync(r => r.RouteId == existing.RouteId);

                await NotifyDriverAsync(
                    existing.DriverId,
                    assignmentId,
                    "ASSIGNMENT_REMOVED",
                    "Assignment Removed",
                    BuildAssignmentMessage(
                        "ASSIGNMENT_REMOVED",
                        vehicle?.VehicleNumber,
                        route?.RouteName,
                        existing.EffectiveFrom,
                        existing.EffectiveTo));
            }

            return deleted;
        }

        public async Task<IEnumerable<TransportVehicleAssignmentLookupDto>> GetLookupAsync()
        {
            return await _repository.GetLookupAsync();
        }

        private sealed class ValidatedAssignmentContext
        {
            public int? EffectiveCampusId { get; init; }
            public int? EffectiveCollegeId { get; init; }
            public string VehicleNumber { get; init; } = string.Empty;
            public string RouteName { get; init; } = string.Empty;
            public List<long> DriverAliasIds { get; init; } = new();
            public List<long> AttendantAliasIds { get; init; } = new();
            public TimeSpan? MorningTime { get; init; }
            public TimeSpan? EveningTime { get; init; }
        }

        private async Task<ValidatedAssignmentContext> ValidateAssignmentAsync(
            long routeId,
            long vehicleId,
            long driverId,
            long? attendantId,
            DateTime effectiveFrom,
            DateTime? effectiveTo,
            string? rawShift,
            Action<string> setNormalizedShift,
            string? morningTripTime,
            string? eveningTripTime,
            string? academicYear,
            int? requestedCampusId,
            int? requestedCollegeId,
            bool isActiveAssignment,
            long? excludeAssignmentId)
        {
            var errors = new FieldValidationBuilder();

            if (routeId <= 0) errors.Add("routeId", "RouteId is required and must be greater than zero.");
            if (vehicleId <= 0) errors.Add("vehicleId", "VehicleId is required and must be greater than zero.");
            if (driverId <= 0) errors.Add("driverId", "DriverId is required and must be greater than zero.");

            if (effectiveFrom == default || !TransportValidationHelper.IsValidCalendarDate(effectiveFrom))
                errors.Add("effectiveFrom", "EffectiveFrom must be a valid calendar date.");

            if (effectiveTo.HasValue)
            {
                if (!TransportValidationHelper.IsValidCalendarDate(effectiveTo))
                    errors.Add("effectiveTo", "EffectiveTo must be a valid calendar date.");
                else if (effectiveFrom != default && effectiveTo.Value.Date < effectiveFrom.Date)
                    errors.Add("effectiveTo", "Effective To date cannot be earlier than Effective From date.");
            }

            var shiftInput = string.IsNullOrWhiteSpace(rawShift) ? "Morning" : rawShift.Trim();
            if (!TransportValidationHelper.TryNormalizeShift(shiftInput, out var normalizedShift))
                errors.Add("shift", "Shift must be one of: Morning, Evening, Both, Full Day.");
            else
                setNormalizedShift(normalizedShift);

            TimeSpan? parsedMorning = null;
            TimeSpan? parsedEvening = null;
            if (!string.IsNullOrWhiteSpace(morningTripTime))
            {
                if (!TransportValidationHelper.TryParseTripTime(morningTripTime, out var ts))
                    errors.Add("morningTripTime", "Invalid morning trip time format. Expected HH:mm.");
                else
                    parsedMorning = ts;
            }
            if (!string.IsNullOrWhiteSpace(eveningTripTime))
            {
                if (!TransportValidationHelper.TryParseTripTime(eveningTripTime, out var ts))
                    errors.Add("eveningTripTime", "Invalid evening trip time format. Expected HH:mm.");
                else
                    parsedEvening = ts;
            }
            if (parsedMorning.HasValue && parsedEvening.HasValue && parsedEvening.Value <= parsedMorning.Value)
                errors.Add("eveningTripTime", "Evening trip time must be later than morning trip time.");

            if (!string.IsNullOrWhiteSpace(academicYear))
            {
                var ayMatch = AcademicYearRegex.Match(academicYear.Trim());
                if (!ayMatch.Success ||
                    !int.TryParse(ayMatch.Groups[1].Value, out var y1) ||
                    !int.TryParse(ayMatch.Groups[2].Value, out var y2) ||
                    y2 != y1 + 1)
                {
                    errors.Add("academicYear", "Academic year must follow YYYY-YYYY consecutive format (e.g., 2026-2027).");
                }
            }

            errors.ThrowIfInvalid();

            var route = await _context.TransportRoutes.AsNoTracking()
                .FirstOrDefaultAsync(x => x.RouteId == routeId && !x.IsDeleted);
            if (route == null)
                throw new ValidationException("The selected route does not exist.", new Dictionary<string, string[]> { ["routeId"] = new[] { $"Route {routeId} was not found." } });
            if (isActiveAssignment && !route.Status)
                throw new ValidationException("The selected route is inactive.", new Dictionary<string, string[]> { ["routeId"] = new[] { $"Route '{route.RouteName}' is inactive." } });

            var vehicle = await _context.TransportVehicles.AsNoTracking()
                .FirstOrDefaultAsync(x => x.VehicleId == vehicleId && !x.IsDeleted);
            if (vehicle == null)
                throw new ValidationException("The selected vehicle does not exist.", new Dictionary<string, string[]> { ["vehicleId"] = new[] { $"Vehicle {vehicleId} was not found." } });
            if (isActiveAssignment && !vehicle.Status)
                throw new ValidationException("The selected vehicle is inactive.", new Dictionary<string, string[]> { ["vehicleId"] = new[] { $"Vehicle '{vehicle.VehicleNumber}' is inactive." } });

            var callerCollegeId = requestedCollegeId.HasValue && requestedCollegeId.Value > 0
                ? requestedCollegeId
                : CampusContextResolver.ResolveCollegeId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);

            if (callerCollegeId.HasValue && callerCollegeId.Value > 0 && vehicle.CollegeId > 0 && vehicle.CollegeId != callerCollegeId.Value)
                throw new ForbiddenException("Access denied: Vehicle belongs to another college.");

            int? routeCollegeId = null;
            if (route.CampusId.HasValue && route.CampusId.Value > 0)
            {
                routeCollegeId = await _context.Campuses.AsNoTracking()
                    .Where(c => c.CampusId == route.CampusId.Value)
                    .Select(c => (int?)c.CollegeId)
                    .FirstOrDefaultAsync();
            }

            var effectiveCollegeId = callerCollegeId ?? (vehicle.CollegeId > 0 ? vehicle.CollegeId : routeCollegeId);
            if (vehicle.CollegeId > 0 && routeCollegeId.HasValue && vehicle.CollegeId != routeCollegeId.Value)
                errors.Add("routeId", "Selected route and vehicle belong to different colleges.");

            if (route.CampusId.HasValue && route.CampusId.Value > 0 &&
                vehicle.CampusId.HasValue && vehicle.CampusId.Value > 0 &&
                route.CampusId.Value != vehicle.CampusId.Value)
            {
                errors.Add("vehicleId", "Selected vehicle and route belong to different campuses.");
            }

            var effectiveCampusId = route.CampusId ?? vehicle.CampusId ?? requestedCampusId;

            if (isActiveAssignment)
            {
                var today = TransportValidationHelper.GetIstToday();
                var startDate = effectiveFrom.Date;
                var periodEnd = (effectiveTo ?? effectiveFrom).Date;

                // Block vehicle under maintenance
                var conn = _context.Database.GetDbConnection();
                var maintenanceOverlap = await conn.ExecuteScalarAsync<int>(@"
                    SELECT COUNT(1)
                    FROM VehicleMaintenances
                    WHERE VehicleId = @VehicleId
                      AND IsDeleted = 0
                      AND (
                           Status = 'In Progress'
                           OR (Status = 'Scheduled' AND DATE(ServiceDate) BETWEEN @StartDate AND @EndDate)
                      );",
                    new { VehicleId = vehicleId, StartDate = startDate, EndDate = periodEnd });

                if (maintenanceOverlap > 0)
                {
                    throw new ConflictException(
                        $"Vehicle '{vehicle.VehicleNumber}' is currently under maintenance or has maintenance scheduled during the assignment period.",
                        new Dictionary<string, string[]> { ["vehicleId"] = new[] { $"Vehicle '{vehicle.VehicleNumber}' is under maintenance." } });
                }

                // Block vehicle with expired mandatory docs during the assignment period
                var checkUpperBound = effectiveTo.HasValue && effectiveTo.Value.Date > startDate
                    ? effectiveTo.Value.Date
                    : (today > startDate ? today : startDate);

                if (vehicle.InsuranceExpiry.HasValue &&
                    (vehicle.InsuranceExpiry.Value.Date < today || vehicle.InsuranceExpiry.Value.Date < startDate ||
                     (effectiveTo.HasValue && vehicle.InsuranceExpiry.Value.Date < effectiveTo.Value.Date)))
                {
                    errors.Add("vehicleId", $"Vehicle '{vehicle.VehicleNumber}' insurance expires on {vehicle.InsuranceExpiry.Value:yyyy-MM-dd}, which does not cover the assignment period.");
                }
                if (vehicle.FitnessExpiry.HasValue &&
                    (vehicle.FitnessExpiry.Value.Date < today || vehicle.FitnessExpiry.Value.Date < startDate ||
                     (effectiveTo.HasValue && vehicle.FitnessExpiry.Value.Date < effectiveTo.Value.Date)))
                {
                    errors.Add("vehicleId", $"Vehicle '{vehicle.VehicleNumber}' fitness certificate expires on {vehicle.FitnessExpiry.Value:yyyy-MM-dd}.");
                }
                if (vehicle.PollutionExpiry.HasValue &&
                    (vehicle.PollutionExpiry.Value.Date < today || vehicle.PollutionExpiry.Value.Date < startDate ||
                     (effectiveTo.HasValue && vehicle.PollutionExpiry.Value.Date < effectiveTo.Value.Date)))
                {
                    errors.Add("vehicleId", $"Vehicle '{vehicle.VehicleNumber}' pollution (PUC) certificate expires on {vehicle.PollutionExpiry.Value:yyyy-MM-dd}.");
                }
            }

            // Resolve Driver (Staff.Id OR TransportDrivers.DriverId)
            var staffDriver = await _context.Staffs.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == driverId && !x.IsDeleted && x.IsDriver);

            var transportDriver = await _context.TransportDrivers.AsNoTracking()
                .FirstOrDefaultAsync(x => !x.IsDeleted && (x.DriverId == driverId || x.StaffId == (int)driverId));

            if (staffDriver == null && transportDriver?.StaffId is > 0)
            {
                staffDriver = await _context.Staffs.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Id == transportDriver.StaffId.Value && !x.IsDeleted);
            }

            var driverAliases = new List<long> { driverId };
            if (staffDriver != null && !driverAliases.Contains(staffDriver.Id)) driverAliases.Add(staffDriver.Id);
            if (transportDriver != null && !driverAliases.Contains(transportDriver.DriverId)) driverAliases.Add(transportDriver.DriverId);

            bool driverActive = (staffDriver != null && string.Equals(staffDriver.Status, "Active", StringComparison.OrdinalIgnoreCase))
                             || (staffDriver == null && transportDriver != null && transportDriver.Status);
            if (!driverActive || (transportDriver != null && !transportDriver.Status))
            {
                errors.Add("driverId", "The selected driver does not exist or is inactive.");
            }
            else
            {
                if (staffDriver?.CampusId is > 0)
                {
                    var drvCollegeId = await _context.Campuses.AsNoTracking()
                        .Where(c => c.CampusId == staffDriver.CampusId.Value)
                        .Select(c => (int?)c.CollegeId)
                        .FirstOrDefaultAsync();
                    if (effectiveCollegeId.HasValue && drvCollegeId.HasValue && drvCollegeId.Value != effectiveCollegeId.Value)
                        errors.Add("driverId", "Selected driver belongs to another college.");
                    if (effectiveCampusId.HasValue && effectiveCampusId.Value > 0 && staffDriver.CampusId.Value != effectiveCampusId.Value)
                        errors.Add("driverId", "Selected driver belongs to a different campus than the route/vehicle.");
                }

                var licenceExpiry = transportDriver?.LicenceExpiry ?? staffDriver?.DrivingLicenseExpiryDate;
                var today = TransportValidationHelper.GetIstToday();
                if (isActiveAssignment && licenceExpiry.HasValue &&
                    (licenceExpiry.Value.Date < today ||
                     licenceExpiry.Value.Date < effectiveFrom.Date ||
                     (effectiveTo.HasValue && licenceExpiry.Value.Date < effectiveTo.Value.Date)))
                {
                    errors.Add("driverId", $"Selected driver's driving licence ({licenceExpiry.Value:yyyy-MM-dd}) does not remain valid for the assignment period.");
                }

                // Block driver if approved leave overlaps assignment period
                if (isActiveAssignment && staffDriver != null)
                {
                    var periodEnd = (effectiveTo ?? effectiveFrom).Date;
                    var hasApprovedLeave = await _context.StaffLeaveRequests.AsNoTracking()
                        .AnyAsync(l => l.StaffId == staffDriver.Id
                                    && l.Status == LeaveStatus.Approved
                                    && l.StartDate.Date <= periodEnd
                                    && l.EndDate.Date >= effectiveFrom.Date);
                    if (hasApprovedLeave)
                        errors.Add("driverId", "Selected driver has approved leave overlapping the assignment period.");
                }
            }

            // Resolve Attendant (optional)
            var attendantAliases = new List<long>();
            if (attendantId.HasValue && attendantId.Value > 0)
            {
                attendantAliases.Add(attendantId.Value);
                var attRecord = await _context.TransportAttendants.AsNoTracking()
                    .FirstOrDefaultAsync(a => !a.IsDeleted && (a.AttendantId == attendantId.Value || a.StaffId == (int)attendantId.Value));

                Models.Staff.Staff? attStaff = null;
                if (attRecord?.StaffId is > 0)
                {
                    attStaff = await _context.Staffs.AsNoTracking()
                        .FirstOrDefaultAsync(s => s.Id == attRecord.StaffId.Value && !s.IsDeleted);
                    if (!attendantAliases.Contains(attRecord.StaffId.Value)) attendantAliases.Add(attRecord.StaffId.Value);
                }
                else if (attRecord == null)
                {
                    attStaff = await _context.Staffs.AsNoTracking()
                        .FirstOrDefaultAsync(s => s.Id == attendantId.Value && !s.IsDeleted && !s.IsDriver);
                }
                if (attRecord != null && !attendantAliases.Contains(attRecord.AttendantId))
                    attendantAliases.Add(attRecord.AttendantId);

                bool attValid = (attRecord != null && attRecord.Status && (attStaff == null || string.Equals(attStaff.Status, "Active", StringComparison.OrdinalIgnoreCase)))
                             || (attRecord == null && attStaff != null && string.Equals(attStaff.Status, "Active", StringComparison.OrdinalIgnoreCase));

                if (!attValid)
                {
                    errors.Add("attendantId", "Selected bus attendant does not exist or is inactive.");
                }
                else if (attStaff?.CampusId is > 0)
                {
                    var attCollegeId = await _context.Campuses.AsNoTracking()
                        .Where(c => c.CampusId == attStaff.CampusId.Value)
                        .Select(c => (int?)c.CollegeId)
                        .FirstOrDefaultAsync();
                    if (effectiveCollegeId.HasValue && attCollegeId.HasValue && attCollegeId.Value != effectiveCollegeId.Value)
                        errors.Add("attendantId", "Selected bus attendant belongs to another college.");
                    if (effectiveCampusId.HasValue && effectiveCampusId.Value > 0 && attStaff.CampusId.Value != effectiveCampusId.Value)
                        errors.Add("attendantId", "Selected bus attendant belongs to a different campus than the route/vehicle.");
                }
            }

            errors.ThrowIfInvalid();

            return new ValidatedAssignmentContext
            {
                EffectiveCampusId = effectiveCampusId,
                EffectiveCollegeId = effectiveCollegeId,
                VehicleNumber = vehicle.VehicleNumber ?? $"#{vehicle.VehicleId}",
                RouteName = route.RouteName ?? $"#{route.RouteId}",
                DriverAliasIds = driverAliases,
                AttendantAliasIds = attendantAliases,
                MorningTime = parsedMorning,
                EveningTime = parsedEvening
            };
        }

        private async Task CheckOverlapsUnderLockAsync(
            long vehicleId,
            List<long> driverAliases,
            List<long> attendantAliases,
            DateTime effectiveFrom,
            DateTime? effectiveTo,
            string shift,
            TimeSpan? newMorning,
            TimeSpan? newEvening,
            bool isActiveAssignment,
            long? excludeAssignmentId)
        {
            if (!isActiveAssignment)
                return;

            var conn = _context.Database.GetDbConnection();
            var dbTx = _context.Database.CurrentTransaction?.GetDbTransaction();

            // Acquire pessimistic row locks so concurrent creation cannot pass overlap checks together
            await conn.ExecuteScalarAsync<long?>(
                "SELECT VehicleId FROM TransportVehicles WHERE VehicleId = @VehicleId FOR UPDATE;",
                new { VehicleId = vehicleId }, transaction: dbTx);

            await conn.ExecuteAsync(
                "SELECT Id FROM Staffs WHERE Id IN @Ids FOR UPDATE;",
                new { Ids = driverAliases }, transaction: dbTx);

            var activeRows = (await conn.QueryAsync<(long AssignmentId, long VehicleId, long DriverId, long? AttendantId, DateTime EffectiveFrom, DateTime? EffectiveTo, string? Shift, string? MorningTripTime, string? EveningTripTime)>(@"
                SELECT AssignmentId, VehicleId, DriverId, AttendantId, EffectiveFrom, EffectiveTo, Shift, MorningTripTime, EveningTripTime
                FROM TransportVehicleAssignments
                WHERE IsDeleted = 0
                  AND (Status = 1 OR IsActive = 1)
                  AND (@ExcludeId IS NULL OR AssignmentId != @ExcludeId)
                  AND (VehicleId = @VehicleId OR DriverId IN @DriverIds OR (@HasAttendant = 1 AND AttendantId IN @AttendantIds))
                FOR UPDATE;",
                new
                {
                    ExcludeId = excludeAssignmentId,
                    VehicleId = vehicleId,
                    DriverIds = driverAliases,
                    HasAttendant = attendantAliases.Count > 0 ? 1 : 0,
                    AttendantIds = attendantAliases.Count > 0 ? attendantAliases : new List<long> { -1 }
                },
                transaction: dbTx)).ToList();

            var newStart = effectiveFrom.Date;
            var newEnd = effectiveTo?.Date ?? DateTime.MaxValue.Date;

            foreach (var row in activeRows)
            {
                var exStart = row.EffectiveFrom.Date;
                var exEnd = row.EffectiveTo?.Date ?? DateTime.MaxValue.Date;
                bool datesOverlap = exStart <= newEnd && exEnd >= newStart;
                if (!datesOverlap)
                    continue;

                if (!ShiftsAndTimingsOverlap(row.Shift, shift, row.MorningTripTime, row.EveningTripTime, newMorning, newEvening))
                    continue;

                if (row.VehicleId == vehicleId)
                {
                    throw new ConflictException(
                        $"Vehicle is already assigned in an overlapping schedule (Assignment #{row.AssignmentId}, Shift: {row.Shift ?? "Both"}).",
                        new Dictionary<string, string[]> { ["vehicleId"] = new[] { $"Vehicle already has an overlapping assignment (#{row.AssignmentId})." } });
                }

                if (driverAliases.Contains(row.DriverId))
                {
                    throw new ConflictException(
                        $"Driver is already assigned in an overlapping schedule (Assignment #{row.AssignmentId}, Shift: {row.Shift ?? "Both"}).",
                        new Dictionary<string, string[]> { ["driverId"] = new[] { $"Driver already has an overlapping assignment (#{row.AssignmentId})." } });
                }

                if (row.AttendantId.HasValue && attendantAliases.Contains(row.AttendantId.Value))
                {
                    throw new ConflictException(
                        $"Attendant is already assigned in an overlapping schedule (Assignment #{row.AssignmentId}, Shift: {row.Shift ?? "Both"}).",
                        new Dictionary<string, string[]> { ["attendantId"] = new[] { $"Attendant already has an overlapping assignment (#{row.AssignmentId})." } });
                }
            }
        }

        private static bool ShiftsAndTimingsOverlap(
            string? existingShift,
            string? newShift,
            string? existingMorningStr,
            string? existingEveningStr,
            TimeSpan? newMorning,
            TimeSpan? newEvening)
        {
            var s1 = (existingShift ?? "Both").Trim().ToLowerInvariant();
            var s2 = (newShift ?? "Both").Trim().ToLowerInvariant();

            bool shiftOverlaps =
                s1 is "both" or "full day" or "" ||
                s2 is "both" or "full day" or "" ||
                s1 == s2;

            if (shiftOverlaps)
                return true;

            // Even across Morning vs Evening shifts, check explicit trip timings if both sets specify windows
            TimeSpan? exMorning = TransportValidationHelper.TryParseTripTime(existingMorningStr, out var em) ? em : null;
            TimeSpan? exEvening = TransportValidationHelper.TryParseTripTime(existingEveningStr, out var ee) ? ee : null;

            if (exMorning.HasValue && newMorning.HasValue && exMorning.Value == newMorning.Value)
                return true;
            if (exEvening.HasValue && newEvening.HasValue && exEvening.Value == newEvening.Value)
                return true;

            return false;
        }

        private static void NormalizeDto(CreateTransportVehicleAssignmentDto dto)
        {
            dto.Shift = TransportValidationHelper.TrimOrNull(dto.Shift) ?? "Morning";
            dto.MorningTripTime = TransportValidationHelper.TrimOrNull(dto.MorningTripTime);
            dto.EveningTripTime = TransportValidationHelper.TrimOrNull(dto.EveningTripTime);
            dto.AcademicYear = TransportValidationHelper.TrimOrNull(dto.AcademicYear);
            dto.Remarks = TransportValidationHelper.TrimOrNull(dto.Remarks);
        }

        private static void NormalizeDto(UpdateTransportVehicleAssignmentDto dto)
        {
            dto.Shift = TransportValidationHelper.TrimOrNull(dto.Shift) ?? "Morning";
            dto.MorningTripTime = TransportValidationHelper.TrimOrNull(dto.MorningTripTime);
            dto.EveningTripTime = TransportValidationHelper.TrimOrNull(dto.EveningTripTime);
            dto.AcademicYear = TransportValidationHelper.TrimOrNull(dto.AcademicYear);
            dto.Remarks = TransportValidationHelper.TrimOrNull(dto.Remarks);
        }
    }
}
