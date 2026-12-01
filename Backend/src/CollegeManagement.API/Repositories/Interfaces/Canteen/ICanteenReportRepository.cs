using CollegeManagement.API.DTOs.Canteen.Reports;

namespace CollegeManagement.API.Repositories.Interfaces.Canteen
{
    public interface ICanteenReportRepository
    {
        Task<ReportResultDto> GetReportDataAsync(int campusId, ReportFilterDto filter);
    }
}


