using Asp.Versioning;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.DTOs.Transport;
using System;
using System.Threading;
using System.Threading.Tasks;

namespace CollegeManagement.API.Controllers.V1
{
    public class DriverStudentAttendanceRequest
    {
        public long? TripId { get; set; }
        public string Status { get; set; } = "Picked Up";
    }

    public class DriverBulkAttendanceRequest
    {
        public string? Stop { get; set; }
        public string? StopName { get; set; }
        public string Status { get; set; } = "Picked Up";
    }

    public class DriverGpsTelemetryRequest
    {
        public decimal? Lat { get; set; }
        public decimal? Latitude { get; set; }
        public decimal? Lng { get; set; }
        public decimal? Longitude { get; set; }
        public decimal? Speed { get; set; }
        public decimal? Heading { get; set; }
    }

    public class DriverContactUpdateRequest
    {
        public string? FullName { get; set; }
        public string? Mobile { get; set; }
        public string? PersonalEmail { get; set; }
        public string? Address { get; set; }
        public string? EmergencyContactName { get; set; }
        public string? EmergencyContactPhone { get; set; }
    }

    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/transport/driver")]
    [Authorize(Roles = "Driver, Bus Driver, Super Admin, Admin, Transport Manager")]
    public class TransportDriverDashboardController : ControllerBase
    {
        private readonly ITransportDriverDashboardService _driverDashboardService;
        private readonly IJwtTokenHelper _jwtTokenHelper;
        private readonly INotificationService? _notificationService;

        public TransportDriverDashboardController(
            ITransportDriverDashboardService driverDashboardService,
            IJwtTokenHelper jwtTokenHelper,
            INotificationService? notificationService = null)
        {
            _driverDashboardService = driverDashboardService;
            _jwtTokenHelper = jwtTokenHelper;
            _notificationService = notificationService;
        }

        [HttpGet("notifications")]
        public async Task<IActionResult> GetNotifications(CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            var notifications = await _driverDashboardService.GetNotificationsAsync(staffId.Value, ct);
            return Ok(new { success = true, data = notifications });
        }

        [HttpPost("notifications/read-all")]
        public async Task<IActionResult> MarkNotificationsAsRead(CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            await _driverDashboardService.MarkNotificationsAsReadAsync(staffId.Value, ct);
            return Ok(new { success = true, message = "Notifications marked as read." });
        }

        [HttpGet("dashboard")]
        public async Task<IActionResult> GetDashboard([FromQuery] int? academicYearId = null, CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            var campusId = CampusContextResolver.ResolveCampusId(User, Request) ?? 0;
            var data = await _driverDashboardService.GetDashboardDataAsync(staffId.Value, campusId, academicYearId, ct);
            if (data == null)
            {
                return Ok(new { success = true, message = "No active assignment found.", data = new { assignedVehicle = (object?)null, route = (object?)null } });
            }

            return Ok(new { success = true, data = data });
        }

        [HttpGet("route")]
        public async Task<IActionResult> GetRoute(CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            var data = await _driverDashboardService.GetRouteDetailsAsync(staffId.Value, ct);
            if (data == null)
            {
                return Ok(new { success = true, message = "No active route found.", data = new { route = (object?)null, pickupPoints = new object[] { } } });
            }

            return Ok(new { success = true, message = "Route retrieved.", data = data });
        }

        [HttpGet("trips")]
        public async Task<IActionResult> GetTrips([FromQuery] DateTime? tripDate, CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            try
            {
                var data = await _driverDashboardService.GetTripsAsync(staffId.Value, tripDate, ct);
                return Ok(new { success = true, message = "Trips retrieved.", data = data });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve driver trips.");
            }
        }

        [HttpPost("trips/{tripId}/start")]
        public async Task<IActionResult> StartTrip(long tripId, CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            try
            {
                var success = await _driverDashboardService.StartTripAsync(tripId, staffId.Value, ct);

                if (success && _notificationService != null)
                {
                    try
                    {
                        await _notificationService.SendToRolesAsync(
                            new[] { "Transport Manager", "Parent", "Student" },
                            null,
                            "Bus Trip Started",
                            $"Bus trip #{tripId} has started. Track live location in app.",
                            "Transport",
                            (int)tripId,
                            "/transport/live-track");
                    }
                    catch { }
                }

                return Ok(new { success = success, message = $"Trip {tripId} started." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to start trip.");
            }
        }

        [HttpPost("trips/{tripId}/end")]
        public async Task<IActionResult> EndTrip(long tripId, CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            try
            {
                var success = await _driverDashboardService.EndTripAsync(tripId, staffId.Value, ct);

                if (success && _notificationService != null)
                {
                    try
                    {
                        await _notificationService.SendToRolesAsync(
                            new[] { "Transport Manager", "Admin" },
                            null,
                            "Bus Trip Completed",
                            $"Bus trip #{tripId} completed successfully.",
                            "Transport",
                            (int)tripId,
                            "/transport/trips");
                    }
                    catch { }
                }

                return Ok(new { success = success, message = $"Trip {tripId} ended." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to end trip.");
            }
        }

        [HttpGet("students")]
        public async Task<IActionResult> GetStudents([FromQuery] int? academicYearId = null, CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            var data = await _driverDashboardService.GetRouteStudentsAsync(staffId.Value, academicYearId, ct);
            return Ok(new { success = true, message = "Students retrieved.", data = data });
        }

        [HttpPost("students/{studentId}/attendance")]
        public async Task<IActionResult> MarkAttendance(long studentId, [FromBody] DriverStudentAttendanceRequest request, CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            try
            {
                var status = request?.Status ?? "Picked Up";
                var success = await _driverDashboardService.UpdateStudentAttendanceAsync(
                    studentId,
                    request?.TripId ?? 0L,
                    status,
                    ct);

                if (success && _notificationService != null && studentId > 0)
                {
                    try
                    {
                        var timeStr = DateTime.Now.ToString("hh:mm tt");
                        string message = status.ToLower() switch
                        {
                            "picked up" or "boarded" => $"Your ward has boarded the college bus at {timeStr}.",
                            "dropped" or "dropped off" => $"Your ward has safely deboarded the college bus at {timeStr}.",
                            "absent" or "skipped" => $"College bus departed stop. Student was marked absent/not present at stop at {timeStr}.",
                            _ => $"Transport attendance update: status marked as {status} at {timeStr}."
                        };

                        await _notificationService.SendToStudentAsync(
                            (int)studentId,
                            $"Transport Update: {status}",
                            message,
                            "Transport",
                            request?.TripId != null ? (int)request.TripId.Value : null,
                            "/student/transport");
                    }
                    catch { }
                }

                return Ok(new { success = success, message = $"Attendance for student {studentId} marked." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to mark student transport attendance.");
            }
        }

        [HttpPost("students/attendance/bulk")]
        public async Task<IActionResult> MarkBulkAttendance([FromBody] DriverBulkAttendanceRequest request, CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            try
            {
                var stop = !string.IsNullOrWhiteSpace(request?.Stop) ? request.Stop : (request?.StopName ?? string.Empty);
                var success = await _driverDashboardService.UpdateStudentAttendanceBulkAsync(
                    staffId.Value,
                    stop,
                    request?.Status ?? "Picked Up",
                    ct);
                return Ok(new { success = success, message = "Bulk attendance marked." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to mark bulk transport attendance.");
            }
        }

        [HttpGet("gps/current")]
        public async Task<IActionResult> GetCurrentGps(CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            var data = await _driverDashboardService.GetCurrentGpsAsync(staffId.Value, ct);
            return Ok(new { success = true, message = "Current GPS location retrieved.", data = data });
        }

        [HttpPost("gps/location")]
        public async Task<IActionResult> UpdateGpsLocation([FromBody] DriverGpsTelemetryRequest request, CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            try
            {
                decimal lat = request?.Lat ?? request?.Latitude ?? 0m;
                decimal lng = request?.Lng ?? request?.Longitude ?? 0m;
                decimal speed = request?.Speed ?? 0m;
                decimal heading = request?.Heading ?? 0m;

                var success = await _driverDashboardService.UpdateGpsLocationAsync(staffId.Value, lat, lng, speed, heading, ct);
                return Ok(new { success = success, message = "GPS location updated." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to update GPS location.");
            }
        }

        [HttpGet("reports")]
        public async Task<IActionResult> GetReports([FromQuery] int? academicYearId = null, CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            var data = await _driverDashboardService.GetReportsAsync(staffId.Value, academicYearId, ct);
            return Ok(new { success = true, message = "Reports retrieved.", data = data });
        }

        [HttpGet("profile")]
        public async Task<IActionResult> GetProfile(CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            var profile = await _driverDashboardService.GetProfileAsync(staffId.Value, ct);
            if (profile == null) return NotFound(new { message = "Driver profile not found" });

            return Ok(new { success = true, message = "Profile retrieved.", data = profile });
        }

        [HttpPut("profile/contact")]
        public async Task<IActionResult> UpdateProfileContact([FromBody] DriverContactUpdateRequest request, CancellationToken ct = default)
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId == null) return Unauthorized();

            try
            {
                var updateDto = new DriverProfileUpdateRequestDto
                {
                    FullName = request?.FullName ?? string.Empty,
                    Mobile = request?.Mobile ?? string.Empty,
                    PersonalEmail = request?.PersonalEmail ?? string.Empty,
                    Address = request?.Address ?? string.Empty
                };

                var success = await _driverDashboardService.UpdateProfileAsync(staffId.Value, updateDto, ct);
                if (!success)
                {
                    return NotFound(new { success = false, message = "Driver profile not found or could not be updated." });
                }
                return Ok(new { success = true, message = "Profile contact updated.", driverId = staffId });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to update driver contact.");
            }
        }
    }
}
