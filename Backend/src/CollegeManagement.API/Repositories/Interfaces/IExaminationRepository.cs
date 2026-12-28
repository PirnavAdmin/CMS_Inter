using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Examination;
using CollegeManagement.API.DTOs.Examination.Requests;
using CollegeManagement.API.DTOs.Examination.Responses;
using CollegeManagement.API.Models;

namespace CollegeManagement.API.Repositories.Interfaces
{
    public interface IExaminationRepository
    {
        Task<Examination> CreateExaminationAsync(Examination examination);
        Task<Examination?> GetExaminationByIdAsync(int examinationId);
        Task<IEnumerable<Examination>> GetExaminationsAsync(ExaminationSearchRequestDto filter);
        Task<IEnumerable<ExaminationResponse>> GetExaminationResponsesAsync(ExaminationSearchRequestDto filter);
        Task UpdateExaminationAsync(Examination examination);
        Task<bool> DeleteExaminationAsync(Examination examination);
        Task UpdateExaminationStatusAsync(int examinationId, string status);
        Task<List<int>> GetExaminationSubjectIdsAsync(int examinationId);
        Task SaveExaminationSubjectsAsync(int examinationId, IEnumerable<int> subjectIds);

        Task<ExamSchedule> CreateExamScheduleAsync(ExamSchedule schedule);
        Task<ExamSchedule?> GetExamScheduleByIdAsync(int examScheduleId);
        Task<IEnumerable<ExamSchedule>> GetExamSchedulesAsync(int? examinationId);
        Task UpdateExamScheduleAsync(ExamSchedule schedule);
        Task<bool> DeleteExamScheduleAsync(ExamSchedule schedule);
        Task<bool> DeleteExamSchedulesByExamIdAsync(int examinationId);
        Task<int> PublishExamSchedulesAsync(IEnumerable<int> scheduleIds);

        Task<IEnumerable<Subject>> GetEligibleSubjectsForExamAsync(int examinationId);
        Task<bool> HasRoomConflictAsync(DateOnly examDate, TimeOnly startTime, TimeOnly endTime, string hall, int? excludeScheduleId = null);
        Task<bool> HasInvigilatorConflictAsync(DateOnly examDate, TimeOnly startTime, TimeOnly endTime, string invigilator, int? excludeScheduleId = null);
        Task<IEnumerable<Models.Timetable.Room>> GetAvailableHallsAsync(DateOnly examDate, TimeOnly startTime, TimeOnly endTime, int? excludeScheduleId = null, int? campusId = null);
        Task<List<Models.Timetable.Room>> GetRoomsByIdsAsync(IEnumerable<int> roomIds);
        Task<IEnumerable<Models.Faculty.Faculty>> GetAvailableInvigilatorsAsync(DateOnly examDate, TimeOnly startTime, TimeOnly endTime, int? excludeScheduleId = null);
        Task<bool> IsInvigilatorTeachingSubjectAsync(int invigilatorId, int subjectId);

        Task<DTOs.Examination.Responses.SchedulingContextResponseDto> GetSchedulingContextAsync(int examinationId);
        Task<string> GenerateUniqueExamCodeAsync(int boardId, int academicYearId, int groupId, int? programId);
        Task<IEnumerable<DTOs.Examination.Responses.AvailableHallDto>> GetAvailableHallsFilteredAsync(DateOnly examDate, TimeOnly startTime, TimeOnly endTime, int? requiredCapacity = null, IEnumerable<int>? sectionIds = null, int? excludeScheduleId = null, int? campusId = null);
        Task<IEnumerable<DTOs.Examination.Responses.AvailableInvigilatorDto>> GetAvailableInvigilatorsFilteredAsync(DateOnly examDate, TimeOnly startTime, TimeOnly endTime, IEnumerable<int>? subjectIds = null, int? excludeScheduleId = null);
        Task<IEnumerable<Examination>> GetScheduledExamsReadyForCompletionAsync();

        Task<IEnumerable<HallTicket>> GenerateHallTicketsAsync(int examinationId, int batchId);
        Task<Stream?> GetHallTicketPdfStreamAsync(int studentId, int examinationId);

        Task AssignInvigilatorsAsync(int examScheduleId, IEnumerable<int> invigilatorIds, string hallNumber);
        Task AssignInvigilatorHallsAsync(int examScheduleId, IEnumerable<(int invigilatorId, string hallNumber)> assignments);
        Task<IEnumerable<InvigilatorAssignment>> GetInvigilatorsByScheduleIdAsync(int examScheduleId);

        Task<IEnumerable<FacultyExamDutyDto>> GetFacultyExamDutiesAsync(int? staffId = null, string? status = null, int? campusId = null, int? academicYearId = null, int? boardId = null);
        Task<bool> ReassignInvigilatorDutyAsync(int dutyId, int newStaffId, string? hallNumber = null, string? reason = null);

        Task<ExaminationSettingsDto?> GetExaminationSettingsAsync(int campusId);
        Task<ExaminationSettingsDto> SaveExaminationSettingsAsync(int campusId, ExaminationSettingsDto settings);
        Task<ExaminationSettingsDto> SaveExaminationSettingsAsync(ExaminationSettingsDto settings);
        Task<int> AutoTransitionExaminationStatusesAsync(DateTime currentTime);
    }
}
