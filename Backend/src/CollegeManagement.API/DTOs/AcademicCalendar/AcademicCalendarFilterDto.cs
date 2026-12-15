using System;

namespace CollegeManagement.API.DTOs.AcademicCalendar
{
    public class AcademicCalendarFilterDto
    {
        public int? AcademicYearId { get; set; }
        public int? BoardId { get; set; }
        public int? CampusId { get; set; }
        public int? AcademicLevelId { get; set; }
        public int? GroupId { get; set; }
        public int? ProgramId { get; set; }
        public int? SectionId { get; set; }

        public string? EventType { get; set; }
        public string? Status { get; set; } // 'Draft', 'Published', 'Cancelled'
        public string? Audience { get; set; } // Admin filter: 'Student', 'Staff', 'Both'
        public string? StaffType { get; set; } // Admin filter: 'All Staff', 'Teaching Staff', 'Non-Teaching Staff'
        public string? Search { get; set; }

        // Server-enforced caller scope (never bound from external query params)
        [Microsoft.AspNetCore.Mvc.ModelBinding.BindNever]
        public string? AudienceScope { get; set; } // 'Student', 'Teaching', 'Non-Teaching', 'Staff', or null (all)
        [Microsoft.AspNetCore.Mvc.ModelBinding.BindNever]
        public bool PublishedOnly { get; set; } = false;

        public DateTime? StartDate { get; set; }
        public DateTime? EndDate { get; set; }
        public int? Month { get; set; }
        public int? Year { get; set; }

        public int Page { get; set; } = 1;
        public int PageSize { get; set; } = 50;
    }
}
