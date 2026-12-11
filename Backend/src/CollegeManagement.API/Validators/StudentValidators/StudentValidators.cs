using CollegeManagement.API.DTOs.Students;
using CollegeManagement.API.DTOs.Students.Requests;
using FluentValidation;
using System;
using System.Text.RegularExpressions;

namespace CollegeManagement.API.Validators.StudentValidators
{
    internal static class StudentMobileValidationHelper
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
    // =========================================================
    // CHANGE SECTION
    // =========================================================

    public class ChangeSectionRequestValidator
        : AbstractValidator<ChangeSectionRequest>
    {
        public ChangeSectionRequestValidator()
        {
            RuleFor(x => x.SectionId)
                .GreaterThan(0)
                .WithMessage("Valid SectionId is required.");

            RuleFor(x => x.Remarks)
                .MaximumLength(1000)
                .WithMessage("Remarks cannot exceed 1000 characters.");
        }
    }


    // =========================================================
    // CHANGE GROUP
    // =========================================================

    public class ChangeGroupRequestValidator
        : AbstractValidator<ChangeGroupRequest>
    {
        public ChangeGroupRequestValidator()
        {
            RuleFor(x => x.GroupId)
                .GreaterThan(0)
                .WithMessage("Valid GroupId is required.");

            RuleFor(x => x.ProgramId)
                .GreaterThan(0)
                .WithMessage("Valid ProgramId is required.");

            RuleFor(x => x.Remarks)
                .MaximumLength(1000)
                .WithMessage("Remarks cannot exceed 1000 characters.");
        }
    }


    // =========================================================
    // TRANSFER STUDENT
    // =========================================================

    public class TransferStudentRequestValidator
        : AbstractValidator<TransferStudentRequest>
    {
        public TransferStudentRequestValidator()
        {
            RuleFor(x => x.TransferReason)
                .NotEmpty()
                .WithMessage("TransferReason is required.")
                .MaximumLength(500)
                .WithMessage("TransferReason cannot exceed 500 characters.");

            RuleFor(x => x.Remarks)
                .MaximumLength(1000)
                .WithMessage("Remarks cannot exceed 1000 characters.");
        }
    }


    // =========================================================
    // SUSPEND STUDENT
    // =========================================================

    public class SuspendStudentRequestValidator
        : AbstractValidator<SuspendStudentRequest>
    {
        public SuspendStudentRequestValidator()
        {
            RuleFor(x => x.Reason)
                .NotEmpty()
                .WithMessage("Reason is required.")
                .MaximumLength(500)
                .WithMessage("Reason cannot exceed 500 characters.");

            RuleFor(x => x.Remarks)
                .MaximumLength(1000)
                .WithMessage("Remarks cannot exceed 1000 characters.");
        }
    }


    // =========================================================
    // UPDATE STUDENT
    // =========================================================

    public class UpdateStudentRequestValidator
        : AbstractValidator<UpdateStudentRequest>
    {
        public UpdateStudentRequestValidator()
        {
            When(x => !string.IsNullOrWhiteSpace(x.StudentName), () =>
            {
                RuleFor(x => x.StudentName)
                    .MaximumLength(150)
                    .WithMessage("StudentName cannot exceed 150 characters.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.Email), () =>
            {
                RuleFor(x => x.Email)
                    .EmailAddress()
                    .WithMessage("Invalid Email address.")
                    .MaximumLength(150)
                    .WithMessage("Email cannot exceed 150 characters.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.MobileNumber), () =>
            {
                RuleFor(x => x.MobileNumber)
                    .Must(StudentMobileValidationHelper.IsValid)
                    .WithMessage("MobileNumber must be a valid 10-digit number starting with 6-9.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.FatherMobile), () =>
            {
                RuleFor(x => x.FatherMobile)
                    .Must(StudentMobileValidationHelper.IsValid)
                    .WithMessage("FatherMobile must be a valid 10-digit number starting with 6-9.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.MotherMobile), () =>
            {
                RuleFor(x => x.MotherMobile)
                    .Must(StudentMobileValidationHelper.IsValid)
                    .WithMessage("MotherMobile must be a valid 10-digit number starting with 6-9.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.GuardianMobile), () =>
            {
                RuleFor(x => x.GuardianMobile)
                    .Must(StudentMobileValidationHelper.IsValid)
                    .WithMessage("GuardianMobile must be a valid 10-digit number starting with 6-9.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.AadhaarNumber), () =>
            {
                RuleFor(x => x.AadhaarNumber)
                    .Matches(@"^[0-9]{12}$")
                    .WithMessage("AadhaarNumber must be 12 digits.");
            });

            RuleFor(x => x.Photo)
                .MaximumLength(500)
                .When(x => x.Photo != null)
                .WithMessage("Photo cannot exceed 500 characters.");

            RuleFor(x => x.Address)
                .MaximumLength(500)
                .When(x => x.Address != null)
                .WithMessage("Address cannot exceed 500 characters.");

            RuleFor(x => x.City)
                .MaximumLength(100)
                .When(x => x.City != null)
                .WithMessage("City cannot exceed 100 characters.");

            RuleFor(x => x.District)
                .MaximumLength(100)
                .When(x => x.District != null)
                .WithMessage("District cannot exceed 100 characters.");

            RuleFor(x => x.State)
                .MaximumLength(100)
                .When(x => x.State != null)
                .WithMessage("State cannot exceed 100 characters.");

            RuleFor(x => x.Pincode)
                .MaximumLength(20)
                .When(x => x.Pincode != null)
                .WithMessage("Pincode cannot exceed 20 characters.");

            RuleFor(x => x.ParentGuardianEmail)
                .EmailAddress()
                .When(x => !string.IsNullOrWhiteSpace(x.ParentGuardianEmail))
                .WithMessage("Invalid Guardian Email address.");

            RuleFor(x => x.PreviousYearOfPassing)
                .InclusiveBetween(1950, DateTime.UtcNow.Year)
                .When(x => x.PreviousYearOfPassing.HasValue)
                .WithMessage($"PreviousYearOfPassing must be between 1950 and {DateTime.UtcNow.Year}.");

            RuleFor(x => x.PreviousSchool)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousSchool))
                .WithMessage("PreviousSchool cannot exceed 100 characters.");

            RuleFor(x => x.PreviousBoard)
                .MaximumLength(80)
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousBoard))
                .WithMessage("PreviousBoard cannot exceed 80 characters.");

            RuleFor(x => x.FatherName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.FatherName))
                .WithMessage("FatherName cannot exceed 100 characters.");

            RuleFor(x => x.MotherName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.MotherName))
                .WithMessage("MotherName cannot exceed 100 characters.");

            RuleFor(x => x.GuardianName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.GuardianName))
                .WithMessage("GuardianName cannot exceed 100 characters.");

            RuleFor(x => x.FatherOccupation)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.FatherOccupation))
                .WithMessage("FatherOccupation cannot exceed 100 characters.");

            RuleFor(x => x.MotherOccupation)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.MotherOccupation))
                .WithMessage("MotherOccupation cannot exceed 100 characters.");
        }
    }

    // =========================================================
    // CREATE STUDENT REQUEST VALIDATOR
    // =========================================================

    public class CreateStudentRequestValidator
        : AbstractValidator<CreateStudentRequest>
    {
        public CreateStudentRequestValidator()
        {
            RuleFor(x => x.StudentName)
                .NotEmpty().WithMessage("StudentName is required.")
                .MaximumLength(150).WithMessage("StudentName cannot exceed 150 characters.");

            RuleFor(x => x.AdmissionNo)
                .NotEmpty().WithMessage("AdmissionNo is required.")
                .MaximumLength(50).WithMessage("AdmissionNo cannot exceed 50 characters.");

            RuleFor(x => x.Gender)
                .NotEmpty().WithMessage("Gender is required.");

            RuleFor(x => x.DateOfBirth)
                .NotEmpty().WithMessage("DateOfBirth is required.");

            RuleFor(x => x.BoardId)
                .GreaterThan(0).WithMessage("Valid BoardId is required.");

            RuleFor(x => x.AcademicYearId)
                .GreaterThan(0).WithMessage("Valid AcademicYearId is required.");

            When(x => !string.IsNullOrWhiteSpace(x.Email), () =>
            {
                RuleFor(x => x.Email)
                    .EmailAddress().WithMessage("Invalid Email address.")
                    .MaximumLength(150).WithMessage("Email cannot exceed 150 characters.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.MobileNumber), () =>
            {
                RuleFor(x => x.MobileNumber)
                    .Must(StudentMobileValidationHelper.IsValid)
                    .WithMessage("MobileNumber must be a valid 10-digit number starting with 6-9.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.FatherMobile), () =>
            {
                RuleFor(x => x.FatherMobile)
                    .Must(StudentMobileValidationHelper.IsValid)
                    .WithMessage("FatherMobile must be a valid 10-digit number starting with 6-9.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.MotherMobile), () =>
            {
                RuleFor(x => x.MotherMobile)
                    .Must(StudentMobileValidationHelper.IsValid)
                    .WithMessage("MotherMobile must be a valid 10-digit number starting with 6-9.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.GuardianMobile), () =>
            {
                RuleFor(x => x.GuardianMobile)
                    .Must(StudentMobileValidationHelper.IsValid)
                    .WithMessage("GuardianMobile must be a valid 10-digit number starting with 6-9.");
            });

            RuleFor(x => x.PreviousYearOfPassing)
                .InclusiveBetween(1950, DateTime.UtcNow.Year)
                .When(x => x.PreviousYearOfPassing.HasValue)
                .WithMessage($"PreviousYearOfPassing must be between 1950 and {DateTime.UtcNow.Year}.");

            RuleFor(x => x.PreviousSchool)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousSchool))
                .WithMessage("PreviousSchool cannot exceed 100 characters.");

            RuleFor(x => x.PreviousBoard)
                .MaximumLength(80)
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousBoard))
                .WithMessage("PreviousBoard cannot exceed 80 characters.");

            RuleFor(x => x.FatherName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.FatherName))
                .WithMessage("FatherName cannot exceed 100 characters.");

            RuleFor(x => x.MotherName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.MotherName))
                .WithMessage("MotherName cannot exceed 100 characters.");

            RuleFor(x => x.GuardianName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.GuardianName))
                .WithMessage("GuardianName cannot exceed 100 characters.");

            RuleFor(x => x.FatherOccupation)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.FatherOccupation))
                .WithMessage("FatherOccupation cannot exceed 100 characters.");

            RuleFor(x => x.MotherOccupation)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.MotherOccupation))
                .WithMessage("MotherOccupation cannot exceed 100 characters.");
        }
    }

    // =========================================================
    // STUDENT PROFILE DTO VALIDATOR (ADMIN)
    // =========================================================

    public class StudentProfileDtoValidator
        : AbstractValidator<StudentProfileDto>
    {
        public StudentProfileDtoValidator()
        {
            When(x => !string.IsNullOrWhiteSpace(x.Email), () =>
            {
                RuleFor(x => x.Email)
                    .EmailAddress().WithMessage("Invalid Email address.")
                    .MaximumLength(150).WithMessage("Email cannot exceed 150 characters.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.ParentGuardianEmail), () =>
            {
                RuleFor(x => x.ParentGuardianEmail)
                    .EmailAddress().WithMessage("Invalid Guardian Email address.");
            });
        }
    }

    // =========================================================
    // STUDENT SELF PROFILE
    // =========================================================

    public class StudentSelfProfileDtoValidator
        : AbstractValidator<StudentSelfProfileDto>
    {
        public StudentSelfProfileDtoValidator()
        {
            When(x => !string.IsNullOrWhiteSpace(x.Email), () =>
            {
                RuleFor(x => x.Email)
                    .EmailAddress()
                    .WithMessage("Invalid Email address.")
                    .MaximumLength(150)
                    .WithMessage("Email cannot exceed 150 characters.");
            });

            RuleFor(x => x.ParentGuardianEmail)
                .EmailAddress()
                .When(x => !string.IsNullOrWhiteSpace(x.ParentGuardianEmail))
                .WithMessage("Invalid Guardian Email address.");

            RuleFor(x => x.PreviousYearOfPassing)
                .InclusiveBetween(1950, DateTime.UtcNow.Year)
                .When(x => x.PreviousYearOfPassing.HasValue)
                .WithMessage($"PreviousYearOfPassing must be between 1950 and {DateTime.UtcNow.Year}.");

            RuleFor(x => x.PreviousSchool)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousSchool))
                .WithMessage("PreviousSchool cannot exceed 100 characters.");

            RuleFor(x => x.PreviousBoard)
                .MaximumLength(80)
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousBoard))
                .WithMessage("PreviousBoard cannot exceed 80 characters.");
        }
    }

    // =========================================================
    // CREATE STUDENT ADMISSION
    // =========================================================

    public class CreateStudentAdmissionRequestValidator
        : AbstractValidator<CollegeManagement.API.DTOs.StudentAdmission.CreateStudentAdmissionRequest>
    {
        public CreateStudentAdmissionRequestValidator()
        {
            RuleFor(x => x.FirstName)
                .NotEmpty()
                .WithMessage("First name is required.")
                .MaximumLength(100);

            RuleFor(x => x.StudentEmail)
                .EmailAddress()
                .When(x => !string.IsNullOrWhiteSpace(x.StudentEmail))
                .WithMessage("Invalid Student Email address.");

            RuleFor(x => x.ParentGuardianEmail)
                .EmailAddress()
                .When(x => !string.IsNullOrWhiteSpace(x.ParentGuardianEmail))
                .WithMessage("Invalid Guardian Email address.");

            RuleFor(x => x.PreviousYearOfPassing)
                .InclusiveBetween(1950, DateTime.UtcNow.Year)
                .When(x => x.PreviousYearOfPassing.HasValue)
                .WithMessage($"PreviousYearOfPassing must be between 1950 and {DateTime.UtcNow.Year}.");

            RuleFor(x => x.PreviousSchool)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousSchool))
                .WithMessage("PreviousSchool cannot exceed 100 characters.");

            RuleFor(x => x.PreviousBoard)
                .MaximumLength(80)
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousBoard))
                .WithMessage("PreviousBoard cannot exceed 80 characters.");

            RuleFor(x => x.FatherName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.FatherName))
                .WithMessage("FatherName cannot exceed 100 characters.");

            RuleFor(x => x.MotherName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.MotherName))
                .WithMessage("MotherName cannot exceed 100 characters.");

            RuleFor(x => x.GuardianName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.GuardianName))
                .WithMessage("GuardianName cannot exceed 100 characters.");

            RuleFor(x => x.FatherOccupation)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.FatherOccupation))
                .WithMessage("FatherOccupation cannot exceed 100 characters.");

            RuleFor(x => x.MotherOccupation)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.MotherOccupation))
                .WithMessage("MotherOccupation cannot exceed 100 characters.");
        }
    }

    // =========================================================
    // UPDATE STUDENT ADMISSION
    // =========================================================

    public class UpdateStudentAdmissionRequestValidator
        : AbstractValidator<CollegeManagement.API.DTOs.StudentAdmission.UpdateStudentAdmissionRequest>
    {
        public UpdateStudentAdmissionRequestValidator()
        {
            RuleFor(x => x.FirstName)
                .NotEmpty()
                .WithMessage("First name is required.")
                .MaximumLength(100);

            RuleFor(x => x.StudentEmail)
                .EmailAddress()
                .When(x => !string.IsNullOrWhiteSpace(x.StudentEmail))
                .WithMessage("Invalid Student Email address.");

            RuleFor(x => x.ParentGuardianEmail)
                .EmailAddress()
                .When(x => !string.IsNullOrWhiteSpace(x.ParentGuardianEmail))
                .WithMessage("Invalid Guardian Email address.");

            RuleFor(x => x.PreviousYearOfPassing)
                .InclusiveBetween(1950, DateTime.UtcNow.Year)
                .When(x => x.PreviousYearOfPassing.HasValue)
                .WithMessage($"PreviousYearOfPassing must be between 1950 and {DateTime.UtcNow.Year}.");

            RuleFor(x => x.PreviousSchool)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousSchool))
                .WithMessage("PreviousSchool cannot exceed 100 characters.");

            RuleFor(x => x.PreviousBoard)
                .MaximumLength(80)
                .When(x => !string.IsNullOrWhiteSpace(x.PreviousBoard))
                .WithMessage("PreviousBoard cannot exceed 80 characters.");

            RuleFor(x => x.FatherName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.FatherName))
                .WithMessage("FatherName cannot exceed 100 characters.");

            RuleFor(x => x.MotherName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.MotherName))
                .WithMessage("MotherName cannot exceed 100 characters.");

            RuleFor(x => x.GuardianName)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.GuardianName))
                .WithMessage("GuardianName cannot exceed 100 characters.");

            RuleFor(x => x.FatherOccupation)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.FatherOccupation))
                .WithMessage("FatherOccupation cannot exceed 100 characters.");

            RuleFor(x => x.MotherOccupation)
                .MaximumLength(100)
                .When(x => !string.IsNullOrWhiteSpace(x.MotherOccupation))
                .WithMessage("MotherOccupation cannot exceed 100 characters.");
        }
    }

}
