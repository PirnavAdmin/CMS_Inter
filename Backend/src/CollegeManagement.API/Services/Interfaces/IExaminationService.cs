using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Examination;
using CollegeManagement.API.DTOs.Examination.Requests;
using CollegeManagement.API.DTOs.Examination.Responses;

namespace CollegeManagement.API.Services.Interfaces
{
    public interface IExaminationService
    {
        // Examination Methods
        Task<ExaminationResponse> CreateExaminationAsync(CreateExaminationRequest request);
        Task<ExaminationResponse?> GetExaminationByIdAsync(int examinationId);
        Task<IEnumerable<ExaminationResponse>> GetExaminationsAsync(ExaminationSearchRequestDto filter);
        Task<ExaminationResponse?> UpdateExaminationAsync(int examinationId, UpdateExaminationRequest request);
        Task<bool> DeleteExaminationAsync(int examinationId);
        Task<ExaminationStatusResponse?> CancelExaminationAsync(int examinationId, CancelExaminationRequest? request = null);
        Task<ExaminationStatusResponse?> RescheduleExaminationAsync(int examinationId, RescheduleExaminationRequest request);

        // Exam Schedule Methods
        Task<ExamScheduleResponse> CreateExamScheduleAsync(CreateExamScheduleRequest request);
        Task<ExamScheduleResponse?> GetExamScheduleByIdAsync(int examScheduleId);
        Task<IEnumerable<ExamScheduleResponse>> GetExamSchedulesAsync(int? examinationId);
        Task<ExamScheduleResponse?> UpdateExamScheduleAsync(int examScheduleId, UpdateExamScheduleRequest request);
        Task<bool> DeleteExamScheduleAsync(int examScheduleId);
        Task<int> PublishExamSchedulesAsync(PublishExamScheduleRequest request);
        Task<IEnumerable<EligibleSubjectResponse>> GetEligibleSubjectsAsync(int examinationId);
        Task<FinalizeScheduleResponse> FinalizeScheduleAsync(int examinationId, FinalizeScheduleRequest? request = null);
        Task<IEnumerable<ExamScheduleResponse>> AutoScheduleExaminationAsync(int examinationId, AutoScheduleExaminationRequest request);

        // Availability & Batch Schedule Methods
        Task<SchedulingContextResponseDto> GetSchedulingContextAsync(int examinationId);
        Task<IEnumerable<AvailableHallDto>> GetAvailableHallsAsync(DateOnly examDate, TimeOnly startTime, TimeOnly endTime, int? requiredCapacity = null, IEnumerable<int>? sectionIds = null, int? excludeScheduleId = null, int? campusId = null, int? examinationId = null);
        Task<IEnumerable<AvailableInvigilatorDto>> GetAvailableInvigilatorsAsync(DateOnly examDate, TimeOnly startTime, TimeOnly endTime, IEnumerable<int>? subjectIds = null, int? excludeScheduleId = null);
        Task<IEnumerable<ExamScheduleResponse>> CreateBatchExamSchedulesAsync(CreateBatchExamScheduleRequest request);

        // Hall Ticket Methods
        Task<IEnumerable<HallTicketResponse>> GenerateHallTicketsAsync(GenerateHallTicketRequest request);
        Task<Stream?> DownloadHallTicketPdfAsync(int studentId, int examinationId);

        // Invigilator Methods
        Task AssignInvigilatorsAsync(AssignInvigilatorRequest request);
        Task<IEnumerable<InvigilatorAssignmentResponse>> GetInvigilatorsAsync(int examScheduleId);
        Task<IEnumerable<FacultyExamDutyDto>> GetFacultyExamDutiesAsync(int? staffId = null, string? status = null, int? campusId = null, int? academicYearId = null, int? boardId = null);
        Task<bool> ReassignInvigilatorDutyAsync(int dutyId, ReassignInvigilatorDutyRequest request);

        // Settings Methods
        Task<ExaminationSettingsDto?> GetExaminationSettingsAsync(int campusId);
        Task<ExaminationSettingsDto> SaveExaminationSettingsAsync(int campusId, ExaminationSettingsDto settings);
        Task<ExaminationSettingsDto> UpdateExaminationSettingsAsync(int campusId, ExaminationSettingsDto settings);
    }
}
