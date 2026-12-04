using System.Collections.Generic;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Examination;
using Microsoft.AspNetCore.Http;

namespace CollegeManagement.API.Services.Interfaces
{
    public interface IPreviousYearPaperService
    {
        Task<List<PreviousYearPaperRecordDto>> GetPapersAsync(int collegeId, PreviousYearPaperFilterDto filter);
        Task<PreviousYearPaperRecordDto> GetPaperByIdAsync(int paperRecordId, int collegeId);

        Task<PreviousYearPaperUploadResponseDto> CreatePaperAsync(
            int collegeId,
            int? userId,
            PreviousYearPaperUploadFormDto form,
            IReadOnlyList<IFormFile> files);

        Task<PreviousYearPaperUploadResponseDto> UpdatePaperAsync(
            int paperRecordId,
            int collegeId,
            int? userId,
            PreviousYearPaperUploadFormDto form,
            IReadOnlyList<IFormFile> files);

        Task<PreviousYearPaperFileDto> ReplaceFileAsync(
            int fileId,
            int collegeId,
            int? userId,
            IFormFile newFile);

        Task<(byte[] Content, string FileName, string MimeType)> GetFileStreamAsync(int fileId, int collegeId);

        Task DeleteFileAsync(int fileId, int collegeId, int? userId);
        Task DeletePaperAsync(int paperRecordId, int collegeId, int? userId);
    }
}
