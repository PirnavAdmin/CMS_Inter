using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Transport;
using CollegeManagement.API.Enums;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Models.Transport;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Dapper;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Services.Implementations.Transport
{
    public class TransportDriverDashboardService : ITransportDriverDashboardService
    {
        private readonly ITransportDriverDashboardRepository _repository;
        private readonly AppDbContext? _context;

        public TransportDriverDashboardService(
            ITransportDriverDashboardRepository repository,
            AppDbContext? context = null)
        {
            _repository = repository;
            _context = context;
        }

        public Task<DriverSettingsResponseDto?> GetSettingsAsync(int staffId, CancellationToken ct = default) =>
            _repository.GetSettingsAsync(staffId, ct);

        public async Task<bool> UpdateProfileAsync(int staffId, DriverProfileUpdateRequestDto request, CancellationToken ct = default)
        {
            if (staffId <= 0)
                throw new ValidationException("Invalid driver staff ID.");
            if (request == null)
                throw new ValidationException("Request body is required.");

            request.FullName = TransportValidationHelper.TrimOrEmpty(request.FullName);
            request.Mobile = TransportValidationHelper.NormalizeMobile(request.Mobile) ?? string.Empty;
            request.PersonalEmail = TransportValidationHelper.TrimOrEmpty(request.PersonalEmail);
            request.Address = TransportValidationHelper.TrimOrEmpty(request.Address);

            var errors = new FieldValidationBuilder();
            errors.Required("fullName", request.FullName, "Full name is required.")
                  .MaxLength("fullName", request.FullName, 100, "Full name cannot exceed 100 characters.")
                  .MaxLength("address", request.Address, 255, "Address cannot exceed 255 characters.");

            if (string.IsNullOrWhiteSpace(request.Mobile) || !TransportValidationHelper.IsValidIndianMobile(request.Mobile))
                errors.Add("mobile", "Mobile must be a valid 10-digit Indian number starting with 6-9.");

            if (!string.IsNullOrWhiteSpace(request.PersonalEmail) && !TransportValidationHelper.IsValidEmail(request.PersonalEmail))
                errors.Add("personalEmail", "Invalid email format.");

            errors.ThrowIfInvalid();
            return await _repository.UpdateProfileAsync(staffId, request, ct);
        }

        public async Task<bool> UpdatePreferencesAsync(int staffId, DriverPreferencesUpdateRequestDto request, CancellationToken ct = default)
        {
            if (staffId <= 0)
                throw new ValidationException("Invalid driver staff ID.");
            if (request == null)
                throw new ValidationException("Request body is required.");

            if (request.AutoLogoutMinutes < 5 || request.AutoLogoutMinutes > 1440)
            {
                throw new ValidationException("Auto-logout duration must be between 5 and 1440 minutes.",
                    new Dictionary<string, string[]> { ["autoLogoutMinutes"] = new[] { "Must be between 5 and 1440 minutes." } });
            }

            return await _repository.UpdatePreferencesAsync(staffId, request, ct);
        }

        public Task<List<DriverNotification>> GetNotificationsAsync(int staffId, CancellationToken ct = default) =>
            _repository.GetNotificationsAsync(staffId, ct);

        public Task<bool> MarkNotificationsAsReadAsync(int staffId, CancellationToken ct = default) =>
            _repository.MarkNotificationsAsReadAsync(staffId, ct);

        public Task<object?> GetDashboardDataAsync(int staffId, int campusId = 0, int? academicYearId = null, CancellationToken ct = default) =>
            _repository.GetDashboardDataAsync(staffId, campusId, academicYearId, ct);

        public Task<object?> GetRouteDetailsAsync(int staffId, CancellationToken ct = default) =>
            _repository.GetRouteDetailsAsync(staffId, ct);

        public Task<object?> GetProfileAsync(int staffId, CancellationToken ct = default) =>
            _repository.GetProfileAsync(staffId, ct);

        public async Task<object> GetTripsAsync(int staffId, DateTime? tripDate = null, CancellationToken ct = default)
        {
            if (tripDate.HasValue && !TransportValidationHelper.IsValidCalendarDate(tripDate))
                throw new ValidationException("Invalid trip date.");

            return await _repository.GetTripsAsync(staffId, tripDate, ct);
        }

        public async Task<bool> StartTripAsync(long tripId, int staffId, CancellationToken ct = default)
        {
            if (tripId <= 0)
                throw new ValidationException("Invalid trip ID.", new Dictionary<string, string[]> { ["tripId"] = new[] { "TripId must be greater than zero." } });

            if (_context != null)
            {
                var conn = _context.Database.GetDbConnection();
                var trip = await conn.QueryFirstOrDefaultAsync<(long TripId, long VehicleId, long DriverId, string? TripStatus, DateTime TripDate)?>(@"
                    SELECT TripId, VehicleId, DriverId, Status AS TripStatus, COALESCE(TripDate, DATE(CreatedAt)) AS TripDate
                    FROM TransportTrips
                    WHERE TripId = @TripId AND IsDeleted = 0 LIMIT 1;",
                    new { TripId = tripId });

                if (trip == null)
                    throw new NotFoundException($"Trip {tripId} not found.");

                var drvRecordId = await conn.ExecuteScalarAsync<long?>(
                    "SELECT DriverId FROM TransportDrivers WHERE StaffId = @StaffId AND IsDeleted = 0 LIMIT 1;",
                    new { StaffId = staffId });

                if (trip.Value.DriverId != staffId && (!drvRecordId.HasValue || trip.Value.DriverId != drvRecordId.Value))
                    throw new ForbiddenException("Access denied: This trip is not assigned to you.");

                var cur = (trip.Value.TripStatus ?? "Scheduled").Trim();
                if (!cur.Equals("Scheduled", StringComparison.OrdinalIgnoreCase) &&
                    !cur.Equals("Delayed", StringComparison.OrdinalIgnoreCase))
                {
                    throw new ConflictException($"Cannot start a trip that is currently '{cur}'.");
                }

                var today = TransportValidationHelper.GetIstToday();
                if (await _context.StaffLeaveRequests.AsNoTracking()
                    .AnyAsync(l => l.StaffId == staffId && l.Status == LeaveStatus.Approved && l.StartDate.Date <= today && l.EndDate.Date >= today, ct))
                {
                    throw new ConflictException("Cannot start trip while on approved leave.");
                }

                var dupRunning = await conn.ExecuteScalarAsync<int>(@"
                    SELECT COUNT(1)
                    FROM TransportTrips
                    WHERE IsDeleted = 0
                      AND TripId != @TripId
                      AND DATE(COALESCE(TripDate, CreatedAt)) = DATE(@TripDate)
                      AND COALESCE(Status, '') IN ('Running', 'In Progress')
                      AND (VehicleId = @VehicleId OR DriverId IN @DriverIds);",
                    new
                    {
                        TripId = tripId,
                        trip.Value.TripDate,
                        trip.Value.VehicleId,
                        DriverIds = drvRecordId.HasValue ? new[] { (long)staffId, drvRecordId.Value } : new[] { (long)staffId }
                    });
                if (dupRunning > 0)
                    throw new ConflictException("Duplicate running trip detected: Another trip is already active for this driver or vehicle.");
            }

            return await _repository.StartTripAsync(tripId, staffId, ct);
        }

        public async Task<bool> EndTripAsync(long tripId, int staffId, CancellationToken ct = default)
        {
            if (tripId <= 0)
                throw new ValidationException("Invalid trip ID.", new Dictionary<string, string[]> { ["tripId"] = new[] { "TripId must be greater than zero." } });

            if (_context != null)
            {
                var conn = _context.Database.GetDbConnection();
                var trip = await conn.QueryFirstOrDefaultAsync<(long TripId, long DriverId, string? TripStatus)?>(@"
                    SELECT TripId, DriverId, Status AS TripStatus
                    FROM TransportTrips
                    WHERE TripId = @TripId AND IsDeleted = 0 LIMIT 1;",
                    new { TripId = tripId });

                if (trip == null)
                    throw new NotFoundException($"Trip {tripId} not found.");

                var drvRecordId = await conn.ExecuteScalarAsync<long?>(
                    "SELECT DriverId FROM TransportDrivers WHERE StaffId = @StaffId AND IsDeleted = 0 LIMIT 1;",
                    new { StaffId = staffId });

                if (trip.Value.DriverId != staffId && (!drvRecordId.HasValue || trip.Value.DriverId != drvRecordId.Value))
                    throw new ForbiddenException("Access denied: This trip is not assigned to you.");

                var cur = (trip.Value.TripStatus ?? string.Empty).Trim();
                if (!cur.Equals("Running", StringComparison.OrdinalIgnoreCase) &&
                    !cur.Equals("In Progress", StringComparison.OrdinalIgnoreCase) &&
                    !cur.Equals("Delayed", StringComparison.OrdinalIgnoreCase))
                {
                    throw new ConflictException($"Cannot end trip #{tripId} because its current status is '{cur}'. Only Running or Delayed trips can be ended.");
                }
            }

            return await _repository.EndTripAsync(tripId, staffId, ct);
        }

        public Task<object> GetRouteStudentsAsync(int staffId, int? academicYearId = null, CancellationToken ct = default) =>
            _repository.GetRouteStudentsAsync(staffId, academicYearId, ct);

        public async Task<bool> UpdateStudentAttendanceAsync(long studentId, long tripId, string status, CancellationToken ct = default)
        {
            if (studentId <= 0)
                throw new ValidationException("Invalid student ID.", new Dictionary<string, string[]> { ["studentId"] = new[] { "StudentId must be greater than zero." } });
            if (tripId <= 0)
                throw new ValidationException("TripId is required.", new Dictionary<string, string[]> { ["tripId"] = new[] { "TripId must be greater than zero." } });

            if (!TransportValidationHelper.TryNormalizeStudentAttendanceStatus(status, out var normalizedStatus))
            {
                throw new ValidationException("Invalid attendance status.", new Dictionary<string, string[]>
                {
                    ["status"] = new[] { "Allowed statuses: Pending, Picked Up, Boarded, Dropped, Dropped Off, Absent, Skipped, On Leave." }
                });
            }

            if (_context != null)
            {
                var conn = _context.Database.GetDbConnection();
                var trip = await conn.QueryFirstOrDefaultAsync<(long TripId, long RouteId, string? TripStatus)?>(@"
                    SELECT TripId, RouteId, Status AS TripStatus FROM TransportTrips WHERE TripId = @TripId AND IsDeleted = 0 LIMIT 1;",
                    new { TripId = tripId });

                if (trip == null)
                    throw new NotFoundException($"Trip {tripId} not found.");

                if (string.Equals(trip.Value.TripStatus, "Cancelled", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(trip.Value.TripStatus, "Completed", StringComparison.OrdinalIgnoreCase))
                {
                    throw new ConflictException($"Cannot mark student attendance on a '{trip.Value.TripStatus}' trip.");
                }

                var activeStudentOnRoute = await conn.ExecuteScalarAsync<int>(@"
                    SELECT COUNT(1)
                    FROM Students s
                    INNER JOIN StudentTransportAssignments sta ON sta.AdmissionNo = s.AdmissionNo AND sta.IsDeleted = 0 AND sta.Status = 1
                    WHERE s.StudentId = @StudentId AND s.IsActive = 1 AND sta.RouteId = @RouteId;",
                    new { StudentId = studentId, trip.Value.RouteId });

                if (activeStudentOnRoute == 0)
                    throw new ValidationException("Student is not an active passenger assigned to this trip's route.");

                var existingAttStatus = await conn.QueryFirstOrDefaultAsync<string?>(@"
                    SELECT Status
                    FROM StudentTripAttendance
                    WHERE TripId = @TripId AND StudentId = @StudentId
                      AND DATE(AttendanceDate) = CURRENT_DATE()
                    LIMIT 1;",
                    new { TripId = tripId, StudentId = studentId });

                if (!string.IsNullOrWhiteSpace(existingAttStatus) &&
                    string.Equals(existingAttStatus.Trim(), normalizedStatus, StringComparison.OrdinalIgnoreCase))
                {
                    throw new ConflictException($"Student attendance is already marked as '{normalizedStatus}' for trip #{tripId}.");
                }
            }

            return await _repository.UpdateStudentAttendanceAsync(studentId, tripId, normalizedStatus, ct);
        }

        public async Task<bool> UpdateStudentAttendanceBulkAsync(int staffId, string stopName, string status, CancellationToken ct = default)
        {
            stopName = TransportValidationHelper.TrimOrEmpty(stopName);
            if (string.IsNullOrWhiteSpace(stopName))
                throw new ValidationException("Stop name is required for bulk attendance.", new Dictionary<string, string[]> { ["stop"] = new[] { "Stop name is required." } });

            if (!TransportValidationHelper.TryNormalizeStudentAttendanceStatus(status, out var normalizedStatus))
            {
                throw new ValidationException("Invalid attendance status.", new Dictionary<string, string[]>
                {
                    ["status"] = new[] { "Allowed statuses: Pending, Picked Up, Boarded, Dropped, Dropped Off, Absent, Skipped, On Leave." }
                });
            }

            return await _repository.UpdateStudentAttendanceBulkAsync(staffId, stopName, normalizedStatus, ct);
        }

        public Task<object> GetCurrentGpsAsync(int staffId, CancellationToken ct = default) =>
            _repository.GetCurrentGpsAsync(staffId, ct);

        public async Task<bool> UpdateGpsLocationAsync(int staffId, decimal lat, decimal lng, decimal speed, decimal heading, CancellationToken ct = default)
        {
            var errors = new FieldValidationBuilder();

            if (!TransportValidationHelper.IsValidLatitude((double)lat))
                errors.Add("lat", "Latitude must be between -90 and 90 degrees.");
            if (!TransportValidationHelper.IsValidLongitude((double)lng))
                errors.Add("lng", "Longitude must be between -180 and 180 degrees.");
            if (lat == 0m && lng == 0m)
                errors.Add("lat", "GPS coordinates cannot be (0, 0).");
            if (speed < 0m || speed > 200m)
                errors.Add("speed", "Vehicle speed must be between 0 and 200 km/h.");
            if (heading < 0m || heading > 360m)
                errors.Add("heading", "Heading angle must be between 0 and 360 degrees.");

            errors.ThrowIfInvalid();
            return await _repository.UpdateGpsLocationAsync(staffId, lat, lng, speed, heading, ct);
        }

        public Task<object> GetReportsAsync(int staffId, int? academicYearId = null, CancellationToken ct = default) =>
            _repository.GetReportsAsync(staffId, academicYearId, ct);
    }
}
