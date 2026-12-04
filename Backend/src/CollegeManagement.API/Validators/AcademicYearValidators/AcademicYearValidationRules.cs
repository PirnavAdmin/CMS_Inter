using System;
using System.Text.RegularExpressions;
using FluentValidation;

namespace CollegeManagement.API.Validators.AcademicYearValidators
{
    internal static class AcademicYearValidationRules
    {
        public const int MinimumDurationDays = 270;
        public const int MaximumDurationDays = 400;

        private static readonly Regex YearRangeRegex = new(
            @"^(\d{4})\s*[-–—]\s*(\d{4})$",
            RegexOptions.Compiled);

        public static bool TryParseYearRange(string? rawName, out int startYear, out int endYear, out string canonicalName, out string errorMessage)
        {
            startYear = 0;
            endYear = 0;
            canonicalName = string.Empty;

            if (string.IsNullOrWhiteSpace(rawName))
            {
                errorMessage = "Academic Year Name is required.";
                return false;
            }

            var match = YearRangeRegex.Match(rawName.Trim());
            if (!match.Success ||
                !int.TryParse(match.Groups[1].Value, out startYear) ||
                !int.TryParse(match.Groups[2].Value, out endYear))
            {
                errorMessage = "Academic Year Name must be in YYYY-YYYY format (e.g., 2026-2027).";
                return false;
            }

            if (startYear < 2000 || endYear > 2100)
            {
                errorMessage = "Academic Year Name years must be between 2000 and 2100.";
                return false;
            }

            if (endYear <= startYear)
            {
                errorMessage = "Academic Year Name end year must be greater than start year (e.g., 2026-2027). Identical or reversed years are not allowed.";
                return false;
            }

            if (endYear != startYear + 1)
            {
                errorMessage = "Academic Year Name must span one consecutive academic year (e.g., 2026-2027).";
                return false;
            }

            canonicalName = $"{startYear}-{endYear}";
            errorMessage = string.Empty;
            return true;
        }

        public static string ValidateAndNormalize(
            string? academicYearName,
            DateOnly startDate,
            DateOnly endDate,
            DateOnly? admissionStartDate,
            DateOnly? admissionEndDate)
        {
            if (!TryParseYearRange(academicYearName, out int startYear, out int endYear, out string canonicalName, out string nameError))
            {
                throw new ArgumentException(nameError);
            }

            if (startDate >= endDate)
            {
                throw new ArgumentException("Start Date must be before End Date.");
            }

            int durationDays = endDate.DayNumber - startDate.DayNumber;
            if (durationDays < MinimumDurationDays)
            {
                throw new ArgumentException(
                    $"Academic Year duration must be at least {MinimumDurationDays} days (9–12 months). Short durations like {durationDays} day(s) are not allowed.");
            }

            if (durationDays > MaximumDurationDays)
            {
                throw new ArgumentException(
                    $"Academic Year duration cannot exceed {MaximumDurationDays} days.");
            }

            if (startDate.Year != startYear || endDate.Year != endYear)
            {
                throw new ArgumentException(
                    $"Start Date year ({startDate.Year}) and End Date year ({endDate.Year}) must match Academic Year Name ({canonicalName}).");
            }

            if (admissionStartDate.HasValue && admissionEndDate.HasValue)
            {
                if (admissionStartDate.Value >= admissionEndDate.Value)
                {
                    throw new ArgumentException("Admission Start Date must be before Admission End Date.");
                }

                if (admissionEndDate.Value > endDate)
                {
                    throw new ArgumentException("Admission End Date cannot be after the Academic Year End Date.");
                }
            }
            else if (admissionStartDate.HasValue && !admissionEndDate.HasValue)
            {
                throw new ArgumentException("Admission End Date is required when Admission Start Date is specified.");
            }
            else if (!admissionStartDate.HasValue && admissionEndDate.HasValue)
            {
                throw new ArgumentException("Admission Start Date is required when Admission End Date is specified.");
            }

            return canonicalName;
        }

        public static void ApplyRules<T>(
            AbstractValidator<T> validator,
            Func<T, string> nameSelector,
            Func<T, DateOnly> startSelector,
            Func<T, DateOnly> endSelector,
            Func<T, DateOnly?> admissionStartSelector,
            Func<T, DateOnly?> admissionEndSelector,
            Func<T, string?> descriptionSelector)
        {
            validator.RuleFor(x => x).Custom((dto, context) =>
            {
                var name = nameSelector(dto);
                if (!TryParseYearRange(name, out int startYear, out int endYear, out string canonicalName, out string nameError))
                {
                    context.AddFailure("AcademicYearName", nameError);
                }

                var start = startSelector(dto);
                var end = endSelector(dto);
                if (start == default)
                {
                    context.AddFailure("StartDate", "Start Date is required.");
                }
                if (end == default)
                {
                    context.AddFailure("EndDate", "End Date is required.");
                }

                if (start != default && end != default)
                {
                    if (start >= end)
                    {
                        context.AddFailure("EndDate", "End Date must be after Start Date.");
                    }
                    else
                    {
                        int durationDays = end.DayNumber - start.DayNumber;
                        if (durationDays < MinimumDurationDays)
                        {
                            context.AddFailure("EndDate",
                                $"Academic Year duration must be at least {MinimumDurationDays} days (9–12 months). Short durations like {durationDays} day(s) are not allowed.");
                        }
                        else if (durationDays > MaximumDurationDays)
                        {
                            context.AddFailure("EndDate",
                                $"Academic Year duration cannot exceed {MaximumDurationDays} days.");
                        }

                        if (!string.IsNullOrEmpty(canonicalName) && (start.Year != startYear || end.Year != endYear))
                        {
                            context.AddFailure("StartDate",
                                $"Start Date year ({start.Year}) and End Date year ({end.Year}) must match Academic Year Name ({canonicalName}).");
                        }
                    }
                }

                var admStart = admissionStartSelector(dto);
                var admEnd = admissionEndSelector(dto);
                if (admStart.HasValue && !admEnd.HasValue)
                {
                    context.AddFailure("AdmissionEndDate", "Admission End Date is required when Admission Start Date is specified.");
                }
                else if (!admStart.HasValue && admEnd.HasValue)
                {
                    context.AddFailure("AdmissionStartDate", "Admission Start Date is required when Admission End Date is specified.");
                }
                else if (admStart.HasValue && admEnd.HasValue)
                {
                    if (admStart.Value >= admEnd.Value)
                    {
                        context.AddFailure("AdmissionEndDate", "Admission End Date must be after Admission Start Date.");
                    }
                    else if (end != default && admEnd.Value > end)
                    {
                        context.AddFailure("AdmissionEndDate", "Admission End Date cannot be after the Academic Year End Date.");
                    }
                }

                var desc = descriptionSelector(dto);
                if (!string.IsNullOrEmpty(desc) && desc.Length > 500)
                {
                    context.AddFailure("Description", "Description / Notes cannot exceed 500 characters.");
                }
            });
        }
    }
}
