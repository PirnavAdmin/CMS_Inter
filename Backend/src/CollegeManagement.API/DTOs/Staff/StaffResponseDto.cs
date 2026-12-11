using System;
using System.Collections.Generic;

namespace CollegeManagement.API.DTOs.Staff
{
    public class StaffResponseDto
    {
        public int Id { get; set; }
        public int StaffId => Id;
        public int FacultyId => Id;
        public string EmployeeId { get; set; } = string.Empty;
        public string FirstName { get; set; } = string.Empty;
        public string? MiddleName { get; set; }
        public string LastName { get; set; } = string.Empty;
        public string FullName => string.IsNullOrWhiteSpace(MiddleName) ? $"{FirstName} {LastName}".Trim() : $"{FirstName} {MiddleName} {LastName}".Trim();
        
        public string? GuardianName
        {
            get => FatherOrHusbandName;
            set => FatherOrHusbandName = value;
        }
        public string? FatherOrHusbandName { get; set; }
        public string Gender { get; set; } = string.Empty;
        public DateTime DateOfBirth { get; set; }
        public string? MaritalStatus { get; set; }
        public string? Nationality { get; set; } = "Indian";
        public string? Aadhaar { get; set; }
        
        public string? Pan
        {
            get => PanNumber;
            set => PanNumber = value;
        }
        public string? PanNumber { get; set; }
        public string Mobile { get; set; } = string.Empty;
        public string? AlternateMobile { get; set; }
        public string Email { get; set; } = string.Empty;
        public string? BloodGroup { get; set; }

        public string? CurrentAddress { get; set; }
        public string? PermanentAddress { get; set; }
        public string? City { get; set; }
        public string? District { get; set; }
        public string? State { get; set; }
        
        public string? Pin
        {
            get => Pincode;
            set => Pincode = value;
        }
        public string? Pincode { get; set; }
        public string? Country { get; set; } = "India";

        public string Qualification { get; set; } = string.Empty;
        public string Designation { get; set; } = string.Empty;
        public int? DesignationId { get; set; }
        public int? RoleId { get; set; }
        public string? RoleName { get; set; }
        public string? Role => RoleName;
        public string StaffType { get; set; } = "Teaching";
        public string FacultyType => StaffType;
        public int? DepartmentId { get; set; }
        public string Department { get; set; } = string.Empty;
        public int? CampusId { get; set; }
        public string? CampusName { get; set; }
        public List<int> AssignedCampusIds { get; set; } = new();
        public List<object> AssignedCampuses { get; set; } = new();
        public string? CampusBoardAssignmentsJson { get; set; }

        public int? BoardId { get; set; }
        public string? BoardCode { get; set; }
        public string? BoardName { get; set; }
        public string? Board => !string.IsNullOrWhiteSpace(BoardCode) ? BoardCode : BoardName;
        public List<int> AssignedBoardIds { get; set; } = new();
        public List<object> AssignedBoards { get; set; } = new();
        
        public DateTime DateOfJoining
        {
            get => JoiningDate;
            set => JoiningDate = value;
        }
        public DateTime JoiningDate { get; set; }
        public decimal Experience { get; set; }
        public string? EmploymentType { get; set; } = "Full Time";
        public string Status { get; set; } = "Active";

        // Inter-Campus Transfer Tracking
        public bool IsTransferred { get; set; } = false;
        public int? TransferredFromCampusId { get; set; }
        public string? TransferredFromCampusName { get; set; }
        public int? TransferredToCampusId { get; set; }
        public string? TransferredToCampusName { get; set; }
        public string? TransferStatus { get; set; }
        public DateTime? TransferredAt { get; set; }

        public string? PhotoPath { get; set; }
        public string? OfferLetterPath { get; set; }
        public string? OfferLetterUrl => OfferLetterPath;
        public string? ProfilePhoto => PhotoPath;
        public string? PhotoUrl => PhotoPath;

        public string ProfileStatus { get; set; } = "PendingLink";
        public int ProfileCompletion
        {
            get => ProfileCompletionPercentage;
            set => ProfileCompletionPercentage = value;
        }
        public int ProfileCompletionPercentage { get; set; } = 30;
        public string? ProfileLinkToken { get; set; }
        public bool LinkSent => ProfileLinkSentAt.HasValue || ProfileStatus == "Link Sent" || ProfileStatus == "LinkSent";
        public string? LinkSentAt => ProfileLinkSentAt.HasValue ? ProfileLinkSentAt.Value.ToString("yyyy-MM-dd") : null;
        public DateTime? ProfileLinkSentAt { get; set; }
        public DateTime? ProfileLinkExpiresAt { get; set; }
        public DateTime? SubmittedAt { get; set; }
        public DateTime? ApprovedAt { get; set; }
        public DateTime? CorrectionRequestedAt { get; set; }
        public string? CorrectionNote
        {
            get => CorrectionNotes;
            set => CorrectionNotes = value;
        }
        public string? CorrectionNotes { get; set; }
        public string? ReviewStatus { get; set; }

        public List<string> AllocatedSubjects { get; set; } = new();
        public List<string> Subjects
        {
            get => AllocatedSubjects;
            set => AllocatedSubjects = value;
        }

        // Dynamic Role-Specific & Non-Teaching Fields
        public Dictionary<string, object>? DepartmentSpecific { get; set; }
        public Dictionary<string, object>? CustomFields => DepartmentSpecific;
        public List<StaffDocumentPayloadItem>? Documents { get; set; }

        // Transport / Driver Specific
        public bool IsDriver { get; set; }
        public string? DrivingLicenseNumber { get; set; }
        public DateTime? DrivingLicenseExpiryDate { get; set; }
        public int? DrivingExperienceYears { get; set; }

        public DateTime CreatedAt { get; set; }
        public DateTime? UpdatedAt { get; set; }

        // Email Delivery Feedback on Creation / Resend
        public bool? EmailSent { get; set; }
        public string? EmailError { get; set; }
        public string? EmailRecipient { get; set; }
    }
}
