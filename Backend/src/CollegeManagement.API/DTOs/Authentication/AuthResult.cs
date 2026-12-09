namespace CollegeManagement.API.DTOs.Authentication
{
    public class AuthResult
    {
        public bool Status { get; set; }
        public string Message { get; set; } = string.Empty;
        public string? AccessToken { get; set; }
        public int? UserId { get; set; }
        public string? Name { get; set; }
        public string? Email { get; set; }
        public int? StaffId { get; set; }
        public int? StudentId { get; set; }
        public int? AdminId { get; set; }
        public int? CollegeId { get; set; }
        public string? CollegeName { get; set; }
        public string? CollegeLogo { get; set; }
        public string? Role { get; set; }
        public string? StaffType { get; set; }
        public string? Designation { get; set; }
        public int? DesignationId { get; set; }
        public string? Department { get; set; }
        public int? DepartmentId { get; set; }
        public string? EmployeeId { get; set; }
        public List<string> AllocatedSubjects { get; set; } = new();
        public string ProfileStatus { get; set; } = "PendingLink";
        public int ProfileCompletionPercentage { get; set; } = 0;
        public bool IsOnboarded { get; set; } = true;
        public List<int> AssignedCampusIds { get; set; } = new();
        public List<int> AssignedBoardIds { get; set; } = new();
        public int? OutletId { get; set; }
        public int? AssignedOutletId { get; set; }
        public string? OutletName { get; set; }
        public string? AssignedOutletName { get; set; }
        public string? PhotoPath { get; set; }
        public string? PhotoUrl { get; set; }
        public string? Otp { get; set; }
        public string? ResetToken { get; set; }
    }
}
