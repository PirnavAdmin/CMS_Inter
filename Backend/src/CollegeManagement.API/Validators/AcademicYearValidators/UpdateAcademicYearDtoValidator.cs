using CollegeManagement.API.DTOs.AcademicYear;
using FluentValidation;

namespace CollegeManagement.API.Validators.AcademicYearValidators
{
    public class UpdateAcademicYearDtoValidator : AbstractValidator<UpdateAcademicYearDto>
    {
        public UpdateAcademicYearDtoValidator()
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
