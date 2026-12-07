using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Syllabus;
using Microsoft.AspNetCore.Http;

namespace CollegeManagement.API.Services.Interfaces
{
    public interface ISyllabusPdfExtractionService
    {
        Task<SyllabusPdfExtractionResponseDto> ExtractFromPdfAsync(IFormFile file, CancellationToken cancellationToken = default);
    }
}
