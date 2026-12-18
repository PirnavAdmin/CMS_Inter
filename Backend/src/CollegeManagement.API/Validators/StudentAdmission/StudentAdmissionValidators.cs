using System;
using System.Text.RegularExpressions;
using CollegeManagement.API.DTOs.StudentAdmission;
using FluentValidation;

namespace CollegeManagement.API.Validators.StudentAdmission
{
    internal static class AdmissionMobileValidationHelper
    {
        private static readonly Regex IndianMobileRegex = new(@"^[6-9][0-9]{9}$", RegexOptions.Compiled);
        private static readonly Regex RepeatedDigitRegex = new(@"^(\d)\1{9}$", RegexOptions.Compiled);

        public static bool IsValid(string? mobile)
        {
            if (string.IsNullOrWhiteSpace(mobile)) return true;
            var trimmed = mobile.Trim();
            if (!IndianMobileRegex.IsMatch(trimmed)) return false;
            if (RepeatedDigitRegex.IsMatch(trimmed)) return false;
            if (trimmed is "9876543210" or "6789012345") return false;
            return true;
        }
    }

    public class CreateStudentAdmissionRequestValidator : AbstractValidator<CreateStudentAdmissionRequest>
    {
        public CreateStudentAdmissionRequestValidator()
        {
            RuleFor(x => x.FirstName)
                .NotEmpty().WithMessage("First name is required.")
                .MaximumLength(100).WithMessage("First name cannot exceed 100 characters.");

            RuleFor(x => x.LastName)
                .MaximumLength(100).WithMessage("Last name cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.LastName));

            RuleFor(x => x.Gender)
                .NotEmpty().WithMessage("Gender is required.")
                .Must(g => g == "Male" || g == "Female" || g == "Other")
                .WithMessage("Gender must be 'Male', 'Female', or 'Other'.");

            RuleFor(x => x.DateOfBirth)
                .NotEmpty().WithMessage("Date of birth is required.")
                .LessThan(DateTime.Today).WithMessage("Date of birth must be in the past.");

            RuleFor(x => x.BoardId)
                .GreaterThan(0).WithMessage("Valid Board is required.");

            RuleFor(x => x.AcademicYearId)
                .GreaterThan(0).WithMessage("Valid Academic Year is required.");

            RuleFor(x => x.AcademicLevelId)
                .GreaterThan(0).WithMessage("Valid Academic Level is required.");

            RuleFor(x => x.GroupId)
                .GreaterThan(0).WithMessage("Valid Group is required.");

            RuleFor(x => x.ProgramId)
                .GreaterThan(0).WithMessage("Valid Program is required.");

            RuleFor(x => x.StudentEmail)
                .EmailAddress().WithMessage("A valid student email address is required.")
                .When(x => !string.IsNullOrWhiteSpace(x.StudentEmail));

            RuleFor(x => x.ParentGuardianEmail)
                .EmailAddress().WithMessage("A valid parent/guardian email address is required.")
                .When(x => !string.IsNullOrWhiteSpace(x.ParentGuardianEmail));

            RuleFor(x => x.StudentMobileNumber)
                .Must(AdmissionMobileValidationHelper.IsValid).WithMessage("Student mobile number must be a valid 10-digit number starting with 6-9.")
                .When(x => !string.IsNullOrWhiteSpace(x.StudentMobileNumber));

            RuleFor(x => x.FatherMobile)
                .Must(AdmissionMobileValidationHelper.IsValid).WithMessage("Father mobile number must be a valid 10-digit number starting with 6-9.")
                .When(x => !string.IsNullOrWhiteSpace(x.FatherMobile));

            RuleFor(x => x.MotherMobile)
                .Must(AdmissionMobileValidationHelper.IsValid).WithMessage("Mother mobile number must be a valid 10-digit number starting with 6-9.")
                .When(x => !string.IsNullOrWhiteSpace(x.MotherMobile));

            RuleFor(x => x.GuardianMobile)
                .Must(AdmissionMobileValidationHelper.IsValid).WithMessage("Guardian mobile number must be a valid 10-digit number starting with 6-9.")
                .When(x => !string.IsNullOrWhiteSpace(x.GuardianMobile));

            RuleFor(x => x.AadhaarNumber)
                .Matches(@"^[0-9]{12}$").WithMessage("Aadhaar number must be exactly 12 digits.")
                .When(x => !string.IsNullOrWhiteSpace(x.AadhaarNumber));

            RuleFor(x => x.Pincode)
                .Matches(@"^[0-9]{6}$").WithMessage("Pincode must be exactly 6 digits.")
                .When(x => !string.IsNullOrWhiteSpace(x.Pincode));

            RuleFor(x => x.AnnualIncome)
                .GreaterThanOrEqualTo(0).WithMessage("Annual income cannot be negative.")
                .When(x => x.AnnualIncome.HasValue);

            RuleFor(x => x.PreviousPercentage)
                .InclusiveBetween(0, 100).WithMessage("Previous percentage must be between 0 and 100.")
                .When(x => x.PreviousPercentage.HasValue);

            RuleFor(x => x.PreviousYearOfPassing)
                .InclusiveBetween(1950, DateTime.UtcNow.Year)
                .WithMessage($"Previous year of passing must be between 1950 and {DateTime.UtcNow.Year}.")
                .When(x => x.PreviousYearOfPassing.HasValue);

            RuleFor(x => x.PreviousSchool)
                .MaximumLength(100)
                .WithMessage("Previous school name cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousSchool));

            RuleFor(x => x.PreviousBoard)
                .MaximumLength(80)
                .WithMessage("Previous board cannot exceed 80 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousBoard));

            RuleFor(x => x.HallTicketNumber)
                .MaximumLength(30).WithMessage("Hall Ticket Number cannot exceed 30 characters.")
                .Matches(@"^[A-Za-z0-9/-]{3,30}$").WithMessage("Hall Ticket Number must be 3 to 30 alphanumeric characters (hyphens and slashes allowed).")
                .When(x => !string.IsNullOrWhiteSpace(x.HallTicketNumber));

            RuleFor(x => x.FatherName)
                .MaximumLength(100)
                .WithMessage("Father name cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.FatherName));

            RuleFor(x => x.MotherName)
                .MaximumLength(100)
                .WithMessage("Mother name cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.MotherName));

            RuleFor(x => x.GuardianName)
                .MaximumLength(100)
                .WithMessage("Guardian name cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.GuardianName));

            RuleFor(x => x.FatherOccupation)
                .MaximumLength(100)
                .WithMessage("Father occupation cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.FatherOccupation));

            RuleFor(x => x.MotherOccupation)
                .MaximumLength(100)
                .WithMessage("Mother occupation cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.MotherOccupation));
        }
    }

    public class UpdateStudentAdmissionRequestValidator : AbstractValidator<UpdateStudentAdmissionRequest>
    {
        public UpdateStudentAdmissionRequestValidator()
        {
            RuleFor(x => x.FirstName)
                .NotEmpty().WithMessage("First name is required.")
                .MaximumLength(100).WithMessage("First name cannot exceed 100 characters.");

            RuleFor(x => x.LastName)
                .MaximumLength(100).WithMessage("Last name cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.LastName));

            RuleFor(x => x.BoardId)
                .GreaterThan(0).WithMessage("Valid Board is required.");

            RuleFor(x => x.AcademicYearId)
                .GreaterThan(0).WithMessage("Valid Academic Year is required.");

            RuleFor(x => x.AcademicLevelId)
                .GreaterThan(0).WithMessage("Valid Academic Level is required.");

            RuleFor(x => x.GroupId)
                .GreaterThan(0).WithMessage("Valid Group is required.");

            RuleFor(x => x.ProgramId)
                .GreaterThan(0).WithMessage("Valid Program is required.");

            RuleFor(x => x.StudentEmail)
                .EmailAddress().WithMessage("A valid student email address is required.")
                .When(x => !string.IsNullOrWhiteSpace(x.StudentEmail));

            RuleFor(x => x.ParentGuardianEmail)
                .EmailAddress().WithMessage("A valid parent/guardian email address is required.")
                .When(x => !string.IsNullOrWhiteSpace(x.ParentGuardianEmail));

            RuleFor(x => x.StudentMobileNumber)
                .Must(AdmissionMobileValidationHelper.IsValid).WithMessage("Student mobile number must be a valid 10-digit number starting with 6-9.")
                .When(x => !string.IsNullOrWhiteSpace(x.StudentMobileNumber));

            RuleFor(x => x.FatherMobile)
                .Must(AdmissionMobileValidationHelper.IsValid).WithMessage("Father mobile number must be a valid 10-digit number starting with 6-9.")
                .When(x => !string.IsNullOrWhiteSpace(x.FatherMobile));

            RuleFor(x => x.MotherMobile)
                .Must(AdmissionMobileValidationHelper.IsValid).WithMessage("Mother mobile number must be a valid 10-digit number starting with 6-9.")
                .When(x => !string.IsNullOrWhiteSpace(x.MotherMobile));

            RuleFor(x => x.GuardianMobile)
                .Must(AdmissionMobileValidationHelper.IsValid).WithMessage("Guardian mobile number must be a valid 10-digit number starting with 6-9.")
                .When(x => !string.IsNullOrWhiteSpace(x.GuardianMobile));

            RuleFor(x => x.Pincode)
                .Matches(@"^[0-9]{6}$").WithMessage("Pincode must be exactly 6 digits.")
                .When(x => !string.IsNullOrWhiteSpace(x.Pincode));

            RuleFor(x => x.PreviousYearOfPassing)
                .InclusiveBetween(1950, DateTime.UtcNow.Year)
                .WithMessage($"Previous year of passing must be between 1950 and {DateTime.UtcNow.Year}.")
                .When(x => x.PreviousYearOfPassing.HasValue);

            RuleFor(x => x.PreviousSchool)
                .MaximumLength(100)
                .WithMessage("Previous school name cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousSchool));

            RuleFor(x => x.PreviousBoard)
                .MaximumLength(80)
                .WithMessage("Previous board cannot exceed 80 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousBoard));

            RuleFor(x => x.HallTicketNumber)
                .MaximumLength(30).WithMessage("Hall Ticket Number cannot exceed 30 characters.")
                .Matches(@"^[A-Za-z0-9/-]{3,30}$").WithMessage("Hall Ticket Number must be 3 to 30 alphanumeric characters (hyphens and slashes allowed).")
                .When(x => !string.IsNullOrWhiteSpace(x.HallTicketNumber));

            RuleFor(x => x.FatherName)
                .MaximumLength(100)
                .WithMessage("Father name cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.FatherName));

            RuleFor(x => x.MotherName)
                .MaximumLength(100)
                .WithMessage("Mother name cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.MotherName));

            RuleFor(x => x.GuardianName)
                .MaximumLength(100)
                .WithMessage("Guardian name cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.GuardianName));

            RuleFor(x => x.FatherOccupation)
                .MaximumLength(100)
                .WithMessage("Father occupation cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.FatherOccupation));

            RuleFor(x => x.MotherOccupation)
                .MaximumLength(100)
                .WithMessage("Mother occupation cannot exceed 100 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.MotherOccupation));
        }
    }

    public class ApproveStudentAdmissionRequestValidator : AbstractValidator<ApproveStudentAdmissionRequest>
    {
        public ApproveStudentAdmissionRequestValidator()
        {
            RuleFor(x => x.AdmissionId)
                .GreaterThan(0).WithMessage("Valid AdmissionId is required.");
        }
    }

    public class RejectStudentAdmissionRequestValidator : AbstractValidator<RejectStudentAdmissionRequest>
    {
        public RejectStudentAdmissionRequestValidator()
        {
            RuleFor(x => x.AdmissionId)
                .GreaterThan(0).WithMessage("Valid AdmissionId is required.");

            RuleFor(x => x.RejectionReason)
                .NotEmpty().WithMessage("Rejection reason is required.")
                .MaximumLength(500).WithMessage("Rejection reason cannot exceed 500 characters.");

            RuleFor(x => x.Remarks)
                .MaximumLength(1000).WithMessage("Remarks cannot exceed 1000 characters.")
                .When(x => !string.IsNullOrWhiteSpace(x.Remarks));
        }
    }

    public class VerifyStudentAdmissionRequestValidator : AbstractValidator<VerifyStudentAdmissionRequest>
    {
        public VerifyStudentAdmissionRequestValidator()
        {
            RuleFor(x => x.AdmissionId)
                .GreaterThan(0).WithMessage("Valid AdmissionId is required.");
        }
    }

    public class AllocateSectionRequestValidator : AbstractValidator<AllocateSectionRequest>
    {
        public AllocateSectionRequestValidator()
        {
            RuleFor(x => x.AdmissionId)
                .GreaterThan(0).WithMessage("Valid AdmissionId is required.");

            RuleFor(x => x.SectionId)
                .GreaterThan(0).WithMessage("Valid SectionId is required.");
        }
    }

    public class BulkSectionAllocationRequestValidator : AbstractValidator<BulkSectionAllocationRequest>
    {
        public BulkSectionAllocationRequestValidator()
        {
            RuleFor(x => x.SectionId)
                .GreaterThan(0).WithMessage("Valid SectionId is required.");

            RuleFor(x => x.AdmissionIds)
                .NotEmpty().WithMessage("At least one admission ID must be selected.");
        }
    }

    public class BulkRollNumberAllocationRequestValidator : AbstractValidator<BulkRollNumberAllocationRequest>
    {
        public BulkRollNumberAllocationRequestValidator()
        {
            RuleFor(x => x.SectionId)
                .GreaterThan(0).WithMessage("Valid SectionId is required.");

            RuleFor(x => x.StartingRollNumber)
                .GreaterThan(0).WithMessage("Starting roll number must be greater than zero.");

            RuleFor(x => x.AdmissionIds)
                .NotEmpty().WithMessage("At least one admission ID must be selected.");
        }
    }

    public class SaveAdmissionFeeSelectionsRequestValidator : AbstractValidator<SaveAdmissionFeeSelectionsRequest>
    {
        public SaveAdmissionFeeSelectionsRequestValidator()
        {
            RuleFor(x => x.SelectedFeeStructureComponentIds)
                .NotNull().WithMessage("Selected fee structure component IDs cannot be null.");
        }
    }
}
