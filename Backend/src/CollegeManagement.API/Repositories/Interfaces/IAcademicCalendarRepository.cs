using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.AcademicCalendar;
using CollegeManagement.API.Models;

namespace CollegeManagement.API.Repositories.Interfaces
{
    public interface IAcademicCalendarRepository
    {
        Task<(List<AcademicCalendarEvent> Items, int TotalCount)> GetPagedEventsAsync(AcademicCalendarFilterDto filter);
        Task<List<AcademicCalendarEvent>> GetEventsByRangeAsync(DateTime startDate, DateTime endDate, int? boardId = null, int? academicYearId = null, int? campusId = null, int? academicLevelId = null, int? groupId = null, string? audienceScope = null, bool publishedOnly = false);
        Task<AcademicCalendarEvent?> GetByIdAsync(int eventId);
        Task<AcademicCalendarMetricsDto> GetMetricsAsync(int? academicYearId, int? boardId, int? campusId, string? audienceScope = null, bool publishedOnly = false);
        Task<List<AcademicCalendarEvent>> GetUpcomingEventsAsync(int? academicYearId, int? boardId, int? campusId, int count = 5, string? audienceScope = null, bool publishedOnly = false);
        Task<string?> GetUserCalendarAudienceScopeAsync(int userId);
        Task<AcademicCalendarEvent> CreateAsync(AcademicCalendarEvent entity);
        Task<AcademicCalendarEvent> UpdateAsync(AcademicCalendarEvent entity);
        Task<AcademicCalendarEvent?> PublishAsync(int eventId, int? publishedBy = null);
        Task<bool> DeleteAsync(int eventId, int? deletedBy = null);
    }
}
