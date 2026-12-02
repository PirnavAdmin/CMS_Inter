using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.TransportDriver.Attendance;
using CollegeManagement.API.Enums;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces.Transport;
using Dapper;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Services.Implementations.Transport
{
    public class DriverAttendanceService : IDriverAttendanceService
    {
        private readonly AppDbContext _context;

        public DriverAttendanceService(AppDbContext context)
        {
            _context = context;
        }

        private IDbConnection Connection => _context.Database.GetDbConnection();

        public async Task PunchAsync(int staffId, bool isCheckIn, DriverPunchRequest request, string deviceId, string ipAddress)
        {
            if (staffId <= 0)
                throw new ValidationException("Invalid staff ID.", new Dictionary<string, string[]> { ["staffId"] = new[] { "StaffId must be greater than zero." } });

            var staff = await _context.Staffs.AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == staffId && !s.IsDeleted);
            if (staff == null)
                throw new NotFoundException($"Driver staff record ({staffId}) not found.");

            if (!string.Equals(staff.Status, "Active", StringComparison.OrdinalIgnoreCase))
                throw new ValidationException("Inactive staff cannot punch attendance.");

            if (request != null && (request.Lat.HasValue || request.Lng.HasValue))
            {
                var gpsErrors = new FieldValidationBuilder();
                if (!request.Lat.HasValue || !request.Lng.HasValue)
                {
                    gpsErrors.Add(request.Lat.HasValue ? "lng" : "lat", "Latitude and longitude must both be provided together.");
                }
                else
                {
                    if (!TransportValidationHelper.IsValidLatitude((double)request.Lat.Value))
                        gpsErrors.Add("lat", "Latitude must be between -90 and 90.");
                    if (!TransportValidationHelper.IsValidLongitude((double)request.Lng.Value))
                        gpsErrors.Add("lng", "Longitude must be between -180 and 180.");
                    if (request.Lat.Value == 0m && request.Lng.Value == 0m)
                        gpsErrors.Add("lat", "GPS coordinates cannot be (0, 0).");
                }
                gpsErrors.ThrowIfInvalid();
            }

            var c = Connection;
            var istToday = TransportValidationHelper.GetIstToday();
            var istNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow,
                TimeZoneInfo.FindSystemTimeZoneById(OperatingSystem.IsWindows() ? "India Standard Time" : "Asia/Kolkata"));
            var punchTime = istNow.TimeOfDay;

            // Check approved leave conflict for today on Check-In
            if (isCheckIn)
            {
                var onApprovedLeave = await _context.StaffLeaveRequests.AsNoTracking()
                    .AnyAsync(l => l.StaffId == staffId
                                && l.Status == LeaveStatus.Approved
                                && l.StartDate.Date <= istToday
                                && l.EndDate.Date >= istToday);
                if (onApprovedLeave)
                    throw new ConflictException("Cannot check in because the driver has an approved leave for today.");
            }

            // Check today's attendance state to prevent duplicates / invalid check-out
            var todayRecord = await c.QueryFirstOrDefaultAsync<(TimeSpan? CheckInTime, TimeSpan? CheckOutTime)?>(@"
                SELECT sa.InTime AS CheckInTime, sa.OutTime AS CheckOutTime
                FROM StaffAttendances sa
                INNER JOIN StaffAttendanceSessions sas ON sa.StaffSessionId = sas.StaffSessionId
                WHERE sa.FacultyId = @StaffId
                  AND sa.IsActive = 1
                  AND sas.IsActive = 1
                  AND DATE(sas.AttendanceDate) = @Today
                ORDER BY sa.StaffAttendanceId DESC
                LIMIT 1;",
                new { StaffId = staffId, Today = istToday });

            if (isCheckIn)
            {
                if (todayRecord?.CheckInTime != null)
                    throw new ConflictException("Attendance check-in has already been recorded for today.");
            }
            else
            {
                if (todayRecord == null || !todayRecord.Value.CheckInTime.HasValue)
                    throw new ValidationException("Cannot check out before checking in for today.", new Dictionary<string, string[]> { ["punch"] = new[] { "Check-in must be recorded before check-out." } });

                if (todayRecord.Value.CheckOutTime.HasValue)
                    throw new ConflictException("Attendance check-out has already been recorded for today.");

                if (punchTime <= todayRecord.Value.CheckInTime.Value)
                    throw new ValidationException("Check-out time must be later than check-in time.");
            }

            var punchType = isCheckIn ? "IN" : "OUT";
            var remarks = request?.Lat.HasValue == true && request?.Lng.HasValue == true
                ? $"Driver Portal Manual Punch (GPS: {request.Lat},{request.Lng})"
                : "Driver Portal Manual Punch";

            var parameters = new DynamicParameters();
            parameters.Add("p_FacultyId", staffId);
            parameters.Add("p_PunchType", punchType);
            parameters.Add("p_PunchTime", punchTime);
            parameters.Add("p_VerificationMethod", 1);
            parameters.Add("p_DeviceId", string.IsNullOrWhiteSpace(deviceId) ? "DriverPortalWeb" : deviceId.Trim());
            parameters.Add("p_IpAddress", string.IsNullOrWhiteSpace(ipAddress) ? "127.0.0.1" : ipAddress.Trim());
            parameters.Add("p_Remarks", remarks);
            parameters.Add("p_UserId", staffId);
            parameters.Add("p_CampusId", staff.CampusId ?? 1);

            await c.ExecuteAsync("sp_PunchStaffAttendance", parameters, commandType: CommandType.StoredProcedure);
        }

        public async Task RequestRegularizationAsync(int staffId, DriverRegularizationRequest request)
        {
            if (staffId <= 0)
                throw new ValidationException("Invalid staff ID.");
            if (request == null)
                throw new ValidationException("Request body is required.");

            var staff = await _context.Staffs.AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == staffId && !s.IsDeleted);
            if (staff == null)
                throw new NotFoundException($"Driver staff record ({staffId}) not found.");

            request.Reason = TransportValidationHelper.TrimOrEmpty(request.Reason);

            var errors = new FieldValidationBuilder();
            var istToday = TransportValidationHelper.GetIstToday();

            if (request.AttendanceDate == default || !TransportValidationHelper.IsValidCalendarDate(request.AttendanceDate))
                errors.Add("attendanceDate", "Attendance date is required and must be valid.");
            else if (request.AttendanceDate.Date > istToday)
                errors.Add("attendanceDate", "Regularization cannot be requested for a future date.");
            else if (request.AttendanceDate.Date < istToday.AddDays(-90))
                errors.Add("attendanceDate", "Regularization requests cannot be older than 90 days.");

            errors.Required("reason", request.Reason, "Regularization reason is required.")
                  .MaxLength("reason", request.Reason, 500, "Reason cannot exceed 500 characters.");

            if (!request.RequestedInTime.HasValue && !request.RequestedOutTime.HasValue)
                errors.Add("requestedInTime", "At least one of RequestedInTime or RequestedOutTime must be provided.");

            if (request.RequestedInTime.HasValue && request.RequestedOutTime.HasValue &&
                request.RequestedOutTime.Value <= request.RequestedInTime.Value)
            {
                errors.Add("requestedOutTime", "Requested check-out time must be later than requested check-in time.");
            }

            errors.ThrowIfInvalid();

            var c = Connection;
            var dupReg = await c.ExecuteScalarAsync<int>(@"
                SELECT COUNT(1)
                FROM StaffAttendanceRegularizations
                WHERE FacultyId = @StaffId
                  AND DATE(AttendanceDate) = @Date
                  AND COALESCE(Status, 'Pending') IN ('Pending', 'Approved');",
                new { StaffId = staffId, Date = request.AttendanceDate.Date });
            if (dupReg > 0)
                throw new ConflictException($"A pending or approved regularization request already exists for {request.AttendanceDate:yyyy-MM-dd}.");

            var parameters = new DynamicParameters();
            parameters.Add("p_FacultyId", staffId);
            parameters.Add("p_AttendanceDate", request.AttendanceDate.Date);
            parameters.Add("p_RequestedInTime", request.RequestedInTime);
            parameters.Add("p_RequestedOutTime", request.RequestedOutTime);
            parameters.Add("p_Reason", request.Reason);
            parameters.Add("p_UserId", staffId);

            await c.ExecuteAsync("sp_SubmitStaffRegularization", parameters, commandType: CommandType.StoredProcedure);
        }

        public async Task<DriverAttendanceSummaryResponse> GetSummaryAsync(int staffId, DateTime fromDate, DateTime toDate)
        {
            if (staffId <= 0)
                throw new ValidationException("Invalid staff ID.");

            var errors = new FieldValidationBuilder();
            TransportValidationHelper.ValidateDateRange(fromDate, toDate, "fromDate", "toDate", errors, maxSpanDays: 366);
            errors.ThrowIfInvalid();

            var c = Connection;
            var parameters = new DynamicParameters();
            parameters.Add("p_StaffId", staffId);
            parameters.Add("p_FromDate", fromDate.Date);
            parameters.Add("p_ToDate", toDate.Date);

            var summary = await c.QueryFirstOrDefaultAsync<DriverAttendanceSummaryResponse>(
                "sp_GetDriverAttendanceSummary",
                parameters,
                commandType: CommandType.StoredProcedure);

            return summary ?? new DriverAttendanceSummaryResponse
            {
                WorkingDays = 0,
                PresentDays = 0,
                ApprovedLeaves = 0,
                PunctualityRate = 0.0m
            };
        }

        public async Task<DriverAttendanceHistoryResponse> GetHistoryAsync(int staffId, DateTime fromDate, DateTime toDate)
        {
            if (staffId <= 0)
                throw new ValidationException("Invalid staff ID.");

            var errors = new FieldValidationBuilder();
            TransportValidationHelper.ValidateDateRange(fromDate, toDate, "fromDate", "toDate", errors, maxSpanDays: 366);
            errors.ThrowIfInvalid();

            var c = Connection;
            var parameters = new DynamicParameters();
            parameters.Add("p_StaffId", staffId);
            parameters.Add("p_FromDate", fromDate.Date);
            parameters.Add("p_ToDate", toDate.Date);

            var records = await c.QueryAsync<DriverPunchRecord>(
                "sp_GetDriverAttendanceHistory",
                parameters,
                commandType: CommandType.StoredProcedure);

            return new DriverAttendanceHistoryResponse
            {
                Punches = records.ToList()
            };
        }
    }
}
