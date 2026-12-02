using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using CollegeManagement.API.Dtos.Transport.Reports;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Controllers
{
    [ApiController]
    [Route("api/v1/transport/reports")]
    [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
    [Tags("Transport Management Reports")]
    public class TransportReportController : ControllerBase
    {
        private readonly ITransportReportService _service;

        public TransportReportController(ITransportReportService service)
        {
            _service = service;
        }

        private void ApplyTenantContext(ReportFilterDto filter)
        {
            var resolvedCampus = CampusContextResolver.ResolveAndValidateCampusId(User, filter.CampusId.HasValue ? (int)filter.CampusId.Value : null);
            if (resolvedCampus > 0)
            {
                filter.CampusId = resolvedCampus;
            }
            if (!filter.CollegeId.HasValue || filter.CollegeId.Value <= 0)
            {
                filter.CollegeId = CampusContextResolver.ResolveCollegeId(User, Request);
            }
        }

        [HttpGet("dashboard")]
        public async Task<IActionResult> GetDashboardReport([FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var result = await _service.GetDashboardReportAsync(filter);
                return Ok(new
                {
                    success = true,
                    message = "Transport dashboard report retrieved successfully.",
                    summary = result.Summary,
                    data = result.Metrics,
                    metrics = result.Metrics,
                    totalCount = result.Metrics.Count
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve transport dashboard report.");
            }
        }

        [HttpGet("trips")]
        public async Task<IActionResult> GetTripReports([FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var result = await _service.GetTripReportsAsync(filter);
                return Ok(new
                {
                    success = true,
                    message = "Trip reports retrieved successfully.",
                    data = result,
                    totalCount = result.Count()
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve trip reports.");
            }
        }

        [HttpGet("vehicles")]
        public async Task<IActionResult> GetVehicleReports([FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var result = await _service.GetVehicleReportsAsync(filter);
                return Ok(new
                {
                    success = true,
                    message = "Vehicle reports retrieved successfully.",
                    data = result,
                    totalCount = result.Count()
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve vehicle reports.");
            }
        }

        [HttpGet("drivers")]
        public async Task<IActionResult> GetDriverReports([FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var result = await _service.GetDriverReportsAsync(filter);
                return Ok(new
                {
                    success = true,
                    message = "Driver reports retrieved successfully.",
                    data = result,
                    totalCount = result.Count()
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve driver reports.");
            }
        }

        [HttpGet("routes")]
        public async Task<IActionResult> GetRouteReports([FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var result = await _service.GetRouteReportsAsync(filter);
                return Ok(new
                {
                    success = true,
                    message = "Route reports retrieved successfully.",
                    data = result,
                    totalCount = result.Count()
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve route reports.");
            }
        }

        [HttpGet("students")]
        public async Task<IActionResult> GetStudentTransportReports([FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var result = await _service.GetStudentTransportReportsAsync(filter);
                return Ok(new
                {
                    success = true,
                    message = "Student transport reports retrieved successfully.",
                    data = result,
                    totalCount = result.Count()
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve student transport reports.");
            }
        }

        [HttpGet("pickup-wise")]
        public async Task<IActionResult> GetPickupPointWise([FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var result = await _service.GetPickupPointWiseAsync(filter);
                return Ok(new { success = true, data = result, totalCount = result.Count() });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve pickup-wise reports.");
            }
        }

        [HttpGet("seat-occupancy")]
        public async Task<IActionResult> GetSeatOccupancy([FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var result = await _service.GetSeatOccupancyAsync(filter);
                return Ok(new { success = true, data = result, totalCount = result.Count() });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve seat occupancy reports.");
            }
        }

        [HttpGet("maintenance")]
        public async Task<IActionResult> GetMaintenance([FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var result = await _service.GetMaintenanceAsync(filter);
                return Ok(new { success = true, data = result, totalCount = result.Count() });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve maintenance reports.");
            }
        }

        [HttpGet("monthly-cost")]
        public async Task<IActionResult> GetMonthlyCost([FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var result = await _service.GetMonthlyCostAsync(filter);
                return Ok(new { success = true, data = result, totalCount = result.Count() });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve monthly cost reports.");
            }
        }

        [HttpGet("print")]
        public async Task<IActionResult> PrintReport(string? reportType, [FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var type = !string.IsNullOrWhiteSpace(reportType) ? reportType : (filter.ReportType ?? "dashboard");
                var html = await _service.GetPrintHtmlAsync(type, filter);
                return Content(html, "text/html");
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to generate print report.");
            }
        }

        [HttpGet("export/pdf")]
        public async Task<IActionResult> ExportPdf(string? reportType, [FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var type = !string.IsNullOrWhiteSpace(reportType) ? reportType : (filter.ReportType ?? "dashboard");
                var bytes = await _service.GetPdfExportAsync(type, filter);
                return File(bytes, "application/pdf", $"{type}_report_{DateTime.Now:yyyyMMdd}.pdf");
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to export PDF report.");
            }
        }

        [HttpGet("export/csv")]
        public async Task<IActionResult> DownloadCsv(string? reportType, [FromQuery] ReportFilterDto filter)
        {
            try
            {
                ApplyTenantContext(filter);
                var type = !string.IsNullOrWhiteSpace(reportType) ? reportType : (filter.ReportType ?? "dashboard");
                var bytes = await _service.GetCsvExportAsync(type, filter);
                return File(bytes, "text/csv", $"{type}_report_{DateTime.Now:yyyyMMdd}.csv");
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to export CSV report.");
            }
        }
    }
}
