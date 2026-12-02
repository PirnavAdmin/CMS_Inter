using CollegeManagement.API.DTOs.Canteen.Reports;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;

namespace CollegeManagement.API.Services.Implementations.Canteen
{
    public class CanteenReportService : ICanteenReportService
    {
        private readonly ICanteenReportRepository _repository;

        public CanteenReportService(ICanteenReportRepository repository)
        {
            _repository = repository;
        }

        public async Task<ReportResultDto> GetReportDataAsync(int campusId, ReportFilterDto filter)
        {
            return await _repository.GetReportDataAsync(campusId, filter);
        }
    }
}


