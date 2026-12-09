using System;
using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
using ValidationException = CollegeManagement.API.Exceptions.ValidationException;

namespace CollegeManagement.API.Validators
{
    /// <summary>
    /// Validates non-empty email strings using strict domain/TLD rules and normalizes valid emails to trimmed lowercase.
    /// Prevents permissive inputs like "test@gmail" (missing TLD) and case inconsistencies from bypassing API contracts.
    /// </summary>
    [AttributeUsage(AttributeTargets.Property | AttributeTargets.Field | AttributeTargets.Parameter)]
    public sealed partial class StrictEmailAddressAttribute : ValidationAttribute
    {
        public StrictEmailAddressAttribute()
            : base("Please enter a valid email address.")
        {
        }

        [GeneratedRegex(@"^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$", RegexOptions.Compiled)]
        private static partial Regex StrictEmailRegex();

        public static bool IsValidFormat(string? email)
        {
            var normalized = (email ?? string.Empty).Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(normalized)) return true;
            if (normalized.Length > 150 || normalized.Contains("..", StringComparison.Ordinal)) return false;
            return StrictEmailRegex().IsMatch(normalized);
        }

        public static string? NormalizeAndValidate(string? email)
        {
            if (string.IsNullOrWhiteSpace(email)) return null;
            var normalized = email.Trim().ToLowerInvariant();
            if (normalized.Length > 150 || normalized.Contains("..", StringComparison.Ordinal) || !StrictEmailRegex().IsMatch(normalized))
            {
                throw new ValidationException("Please enter a valid email address.");
            }
            return normalized;
        }

        protected override ValidationResult? IsValid(object? value, ValidationContext validationContext)
        {
            if (value == null) return ValidationResult.Success;
            var text = value as string ?? value.ToString();
            if (string.IsNullOrWhiteSpace(text)) return ValidationResult.Success;

            if (IsValidFormat(text))
            {
                return ValidationResult.Success;
            }

            var message = string.IsNullOrWhiteSpace(ErrorMessage)
                ? "Please enter a valid email address."
                : ErrorMessage;
            return new ValidationResult(message, validationContext.MemberName is { } name ? new[] { name } : null);
        }
    }
}
