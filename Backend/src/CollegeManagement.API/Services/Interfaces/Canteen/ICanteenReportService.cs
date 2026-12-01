using CollegeManagement.API.DTOs.Canteen.Reports;

namespace CollegeManagement.API.Services.Interfaces.Canteen
{
    public interface ICanteenReportService
    {
        Task<ReportResultDto> GetReportDataAsync(int campusId, ReportFilterDto filter);
    }
}


