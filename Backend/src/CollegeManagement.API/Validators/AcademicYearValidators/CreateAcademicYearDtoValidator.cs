using CollegeManagement.API.DTOs.AcademicYear;
using FluentValidation;

namespace CollegeManagement.API.Validators.AcademicYearValidators
{
    public class CreateAcademicYearDtoValidator : AbstractValidator<CreateAcademicYearDto>
    {
        public CreateAcademicYearDtoValidator()
        {
            RuleLevelCascadeMode = CascadeMode.Stop;

            AcademicYearValidationRules.ApplyRules(
                this,
                x => x.AcademicYearName,
                x => x.StartDate,
                x => x.EndDate,
                x => x.AdmissionStartDate,
                x => x.AdmissionEndDate,
                x => x.Description);
        }
    }
}
