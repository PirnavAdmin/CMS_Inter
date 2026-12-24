using Asp.Versioning;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Reports;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/canteen-reports")]
    [Authorize(Policy = "RequireCanteenReportsAccess")]
    public class CanteenReportsController : ControllerBase
    {
        private readonly ICanteenReportService _reportService;
        private readonly AppDbContext _dbContext;

        public CanteenReportsController(ICanteenReportService reportService, AppDbContext dbContext)
        {
            _reportService = reportService;
            _dbContext = dbContext;
        }

        private async Task ApplyAcademicYearScopeAsync(ReportFilterDto filter)
        {
            var ayWindow = await CanteenClaimsHelper.ResolveAcademicYearWindowAsync(_dbContext, User, Request);
            if (!ayWindow.HasValue) return;

            var dr = (filter.DateRange ?? "today").Trim().ToLowerInvariant();
            if (dr == "all" || dr == "any")
            {
                filter.DateRange = "custom";
                filter.StartDate = ayWindow.Value.Start;
                filter.EndDate = ayWindow.Value.End;
                return;
            }

            if (dr == "custom")
            {
                if (!filter.StartDate.HasValue || filter.StartDate.Value < ayWindow.Value.Start)
                    filter.StartDate = ayWindow.Value.Start;
                if (!filter.EndDate.HasValue || filter.EndDate.Value > ayWindow.Value.End)
                    filter.EndDate = ayWindow.Value.End;
                return;
            }

            var nowIst = IndianTime.Now;
            if ((dr == "today" || dr == "yesterday" || dr == "this_week" || dr == "week" || dr == "this_month" || dr == "month" || dr == "qtd" || dr == "this_quarter") &&
                (nowIst < ayWindow.Value.Start || nowIst > ayWindow.Value.End))
            {
                var emptyEnd = ayWindow.Value.Start.AddDays(1).AddTicks(-1);
                filter.DateRange = "custom";
                filter.StartDate = ayWindow.Value.Start;
                filter.EndDate = emptyEnd;
            }
        }

        [HttpGet("sales")]
        public async Task<IActionResult> GetSalesReport([FromQuery] ReportFilterDto filter)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                filter.OutletId = liveOutletId.Value;
            }
            filter.ReportType = "sales_summary";
            await ApplyAcademicYearScopeAsync(filter);
            var result = await _reportService.GetReportDataAsync(campusId, filter);
            return Ok(CanteenApiResponse<ReportResultDto>.SuccessResponse(result));
        }

        [HttpGet("items")]
        public async Task<IActionResult> GetItemWiseReport([FromQuery] ReportFilterDto filter)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                filter.OutletId = liveOutletId.Value;
            }
            filter.ReportType = "item_wise";
            await ApplyAcademicYearScopeAsync(filter);
            var result = await _reportService.GetReportDataAsync(campusId, filter);
            return Ok(CanteenApiResponse<ReportResultDto>.SuccessResponse(result));
        }

        [HttpGet("export")]
        public async Task<IActionResult> ExportReport([FromQuery] ReportFilterDto filter)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                filter.OutletId = liveOutletId.Value;
            }
            await ApplyAcademicYearScopeAsync(filter);
            var result = await _reportService.GetReportDataAsync(campusId, filter);

            if (filter.Format?.ToLower() == "csv")
            {
                var csv = new System.Text.StringBuilder();
                csv.AppendLine(string.Join(",", result.Columns.Select(c => $"\"{c.Header}\"")));

                foreach (var row in result.Rows)
                {
                    var values = result.Columns.Select(c =>
                    {
                        var val = row.GetValueOrDefault(c.Key)?.ToString() ?? "";
                        return $"\"{val.Replace("\"", "\"\"")}\"";
                    });
                    csv.AppendLine(string.Join(",", values));
                }

                var bytes = System.Text.Encoding.UTF8.GetBytes(csv.ToString());
                return File(bytes, "text/csv", $"{filter.ReportType}_{DateTime.UtcNow:yyyyMMdd}.csv");
            }

            return Ok(CanteenApiResponse<ReportResultDto>.SuccessResponse(result));
        }
    }
}


