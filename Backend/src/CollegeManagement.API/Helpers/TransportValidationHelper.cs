using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;
using CollegeManagement.API.Exceptions;

namespace CollegeManagement.API.Helpers
{
    public sealed class FieldValidationBuilder
    {
        private readonly Dictionary<string, List<string>> _errors = new(StringComparer.OrdinalIgnoreCase);

        public bool HasErrors => _errors.Count > 0;

        public FieldValidationBuilder Add(string fieldName, string message)
        {
            if (string.IsNullOrWhiteSpace(fieldName) || string.IsNullOrWhiteSpace(message))
                return this;

            if (!_errors.TryGetValue(fieldName, out var list))
            {
                list = new List<string>();
                _errors[fieldName] = list;
            }

            if (!list.Contains(message, StringComparer.Ordinal))
            {
                list.Add(message);
            }

            return this;
        }

        public FieldValidationBuilder Required(string fieldName, string? value, string message)
        {
            if (string.IsNullOrWhiteSpace(value))
            {
                Add(fieldName, message);
            }
            return this;
        }

        public FieldValidationBuilder MaxLength(string fieldName, string? value, int maxLength, string message)
        {
            if (!string.IsNullOrEmpty(value) && value.Trim().Length > maxLength)
            {
                Add(fieldName, message);
            }
            return this;
        }

        public Dictionary<string, string[]> ToDictionary() =>
            _errors.ToDictionary(kv => kv.Key, kv => kv.Value.ToArray(), StringComparer.OrdinalIgnoreCase);

        public void ThrowIfInvalid(string? summaryMessage = null)
        {
            if (!HasErrors) return;

            var dict = ToDictionary();
            var msg = !string.IsNullOrWhiteSpace(summaryMessage)
                ? summaryMessage
                : dict.Values.FirstOrDefault()?.FirstOrDefault() ?? "One or more validation errors occurred.";

            throw new ValidationException(msg, dict);
        }
    }

    public static class TransportValidationHelper
    {
        private static readonly HashSet<string> ValidIndianStateCodes = new(StringComparer.OrdinalIgnoreCase)
        {
            "AN", "AP", "AR", "AS", "BR", "CG", "CH", "DD", "DL", "DN",
            "GA", "GJ", "HP", "HR", "JH", "JK", "KA", "KL", "LA", "LD",
            "MH", "ML", "MN", "MP", "MZ", "NL", "OD", "OR", "PB", "PY",
            "RJ", "SK", "TG", "TN", "TR", "TS", "UK", "UP", "WB"
        };

        private static readonly Regex AllowedVehiclePlateCharsRegex =
            new(@"^[A-Za-z0-9][A-Za-z0-9\s\-]{4,29}$", RegexOptions.Compiled);

        private static readonly Regex StandardStateVehicleRegex =
            new(@"^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$", RegexOptions.Compiled);

        private static readonly Regex BharatSeriesVehicleRegex =
            new(@"^\d{2}BH(\d{4})[A-Z]{1,2}$", RegexOptions.Compiled);

        private static readonly Regex TempTradeVehicleRegex =
            new(@"^([A-Z]{2})(\d{1,2})(?:TR|TC|TEMP|T)(\d{1,6})[A-Z]{0,2}$", RegexOptions.Compiled);

        private static readonly Regex DiplomaticVehicleRegex =
            new(@"^(\d{1,3})(?:CD|CC|UN)(\d{1,4})$", RegexOptions.Compiled);

        private static readonly Regex DefenceVehicleRegex =
            new(@"^\d{2}[A-Z](\d{5,6})[A-Z]?$", RegexOptions.Compiled);

        private static readonly Regex VintageVehicleRegex =
            new(@"^([A-Z]{2})VA[A-Z]{2}(\d{4})$", RegexOptions.Compiled);

        private static readonly Regex IndianMobileRegex =
            new(@"^[6-9]\d{9}$", RegexOptions.Compiled);

        private static readonly Regex EmailRegex =
            new(@"^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$", RegexOptions.Compiled);

        private static readonly Regex StateDrivingLicenseRegex =
            new(@"^([A-Z]{2})(\d{2})[A-Z0-9]{6,14}$", RegexOptions.Compiled);

        private static readonly Regex AlphanumericDrivingLicenseRegex =
            new(@"^[A-Z0-9]{15,16}$", RegexOptions.Compiled);

        private static readonly Dictionary<string, string> CanonicalVehicleTypes =
            new(StringComparer.OrdinalIgnoreCase)
            {
                ["Bus"] = "Bus",
                ["Mini Bus"] = "Mini Bus",
                ["Mini-Bus"] = "Mini-Bus",
                ["MiniBus"] = "Mini Bus",
                ["Van"] = "Van"
            };

        private static readonly Dictionary<string, string> CanonicalVehicleAssignmentShifts =
            new(StringComparer.OrdinalIgnoreCase)
            {
                ["Morning"] = "Morning",
                ["Evening"] = "Evening",
                ["Both"] = "Both",
                ["Full Day"] = "Full Day",
                ["FullDay"] = "Full Day"
            };

        private static readonly Dictionary<string, string> CanonicalStudentTransportTypes =
            new(StringComparer.OrdinalIgnoreCase)
            {
                ["Pickup"] = "Pickup",
                ["Drop"] = "Drop",
                ["Both"] = "Both",
                ["TwoWay"] = "TwoWay",
                ["Two-Way"] = "TwoWay",
                ["Two Way"] = "TwoWay",
                ["OneWay"] = "Pickup"
            };

        private static readonly Dictionary<string, string> CanonicalTripStatuses =
            new(StringComparer.OrdinalIgnoreCase)
            {
                ["Scheduled"] = "Scheduled",
                ["Running"] = "Running",
                ["In Progress"] = "In Progress",
                ["InProgress"] = "In Progress",
                ["Delayed"] = "Delayed",
                ["Completed"] = "Completed",
                ["Cancelled"] = "Cancelled"
            };

        private static readonly Dictionary<string, string> CanonicalStudentAttendanceStatuses =
            new(StringComparer.OrdinalIgnoreCase)
            {
                ["Pending"] = "Pending",
                ["Picked Up"] = "Picked Up",
                ["Boarded"] = "Boarded",
                ["Dropped"] = "Dropped",
                ["Dropped Off"] = "Dropped Off",
                ["Absent"] = "Absent",
                ["Skipped"] = "Skipped",
                ["On Leave"] = "On Leave"
            };

        private static readonly string[] SupportedTimeFormats =
        {
            "hh\\:mm",
            "hh\\:mm\\:ss",
            "h\\:mm",
            "HH:mm",
            "HH:mm:ss",
            "H:mm",
            "H:mm:ss",
            "hh:mm tt",
            "h:mm tt",
            "hh:mm:ss tt",
            "h:mm:ss tt"
        };

        public static DateTime GetIstToday() => DateTime.UtcNow.AddMinutes(330).Date;

        public static string TrimOrEmpty(string? value) =>
            string.IsNullOrWhiteSpace(value) ? string.Empty : Regex.Replace(value.Trim(), @"\s+", " ");

        public static string? TrimOrNull(string? value) =>
            string.IsNullOrWhiteSpace(value) ? null : Regex.Replace(value.Trim(), @"\s+", " ");

        public static string NormalizeUpper(string? value) =>
            string.IsNullOrWhiteSpace(value) ? string.Empty : Regex.Replace(value.Trim(), @"\s+", " ").ToUpperInvariant();

        public static string? NormalizeUpperOrNull(string? value) =>
            string.IsNullOrWhiteSpace(value) ? null : Regex.Replace(value.Trim(), @"\s+", " ").ToUpperInvariant();

        public static string NormalizeIdentifierKey(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return string.Empty;
            return Regex.Replace(value.Trim().ToUpperInvariant(), @"[\s\-/]+", string.Empty);
        }

        public static bool IsValidIndianVehicleRegistration(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return false;
            var trimmed = value.Trim();
            if (!AllowedVehiclePlateCharsRegex.IsMatch(trimmed)) return false;

            var compact = Regex.Replace(trimmed.ToUpperInvariant(), @"[\s\-]+", string.Empty);
            if (compact.Length < 5 || compact.Length > 15) return false;

            var std = StandardStateVehicleRegex.Match(compact);
            if (std.Success)
            {
                var state = std.Groups[1].Value;
                var rto = int.Parse(std.Groups[2].Value, CultureInfo.InvariantCulture);
                var series = std.Groups[3].Value;
                var num = int.Parse(std.Groups[4].Value, CultureInfo.InvariantCulture);

                // Avoid misclassifying temporary/trade series unless handled below
                if (ValidIndianStateCodes.Contains(state) && rto > 0 && num > 0 &&
                    series is not ("TR" or "TC" or "TEMP"))
                {
                    return true;
                }
            }

            var bh = BharatSeriesVehicleRegex.Match(compact);
            if (bh.Success && int.Parse(bh.Groups[1].Value, CultureInfo.InvariantCulture) > 0)
            {
                return true;
            }

            var temp = TempTradeVehicleRegex.Match(compact);
            if (temp.Success &&
                ValidIndianStateCodes.Contains(temp.Groups[1].Value) &&
                int.Parse(temp.Groups[2].Value, CultureInfo.InvariantCulture) > 0 &&
                long.Parse(temp.Groups[3].Value, CultureInfo.InvariantCulture) > 0)
            {
                return true;
            }

            var dip = DiplomaticVehicleRegex.Match(compact);
            if (dip.Success &&
                int.Parse(dip.Groups[1].Value, CultureInfo.InvariantCulture) > 0 &&
                int.Parse(dip.Groups[2].Value, CultureInfo.InvariantCulture) > 0)
            {
                return true;
            }

            var def = DefenceVehicleRegex.Match(compact);
            if (def.Success && long.Parse(def.Groups[1].Value, CultureInfo.InvariantCulture) > 0)
            {
                return true;
            }

            var vin = VintageVehicleRegex.Match(compact);
            if (vin.Success &&
                ValidIndianStateCodes.Contains(vin.Groups[1].Value) &&
                int.Parse(vin.Groups[2].Value, CultureInfo.InvariantCulture) > 0)
            {
                return true;
            }

            return false;
        }

        public static bool TryNormalizeVehicleType(string? value, out string normalized)
        {
            normalized = string.Empty;
            if (string.IsNullOrWhiteSpace(value)) return false;
            return CanonicalVehicleTypes.TryGetValue(TrimOrEmpty(value), out normalized!);
        }

        public static bool TryNormalizeShift(string? value, out string normalized)
        {
            normalized = "Morning";
            if (string.IsNullOrWhiteSpace(value)) return true;
            return CanonicalVehicleAssignmentShifts.TryGetValue(TrimOrEmpty(value), out normalized!);
        }

        public static bool TryNormalizeStudentTransportType(string? value, out string normalized)
        {
            normalized = string.Empty;
            if (string.IsNullOrWhiteSpace(value)) return false;
            return CanonicalStudentTransportTypes.TryGetValue(TrimOrEmpty(value), out normalized!);
        }

        public static bool TryNormalizeTripStatus(string? value, out string normalized)
        {
            normalized = string.Empty;
            if (string.IsNullOrWhiteSpace(value)) return false;
            return CanonicalTripStatuses.TryGetValue(TrimOrEmpty(value), out normalized!);
        }

        public static bool TryNormalizeStudentAttendanceStatus(string? value, out string normalized)
        {
            normalized = string.Empty;
            if (string.IsNullOrWhiteSpace(value)) return false;
            return CanonicalStudentAttendanceStatuses.TryGetValue(TrimOrEmpty(value), out normalized!);
        }

        public static bool IsValidIndianMobile(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return false;
            var cleaned = Regex.Replace(value.Trim(), @"[\s\-]+", string.Empty);
            if (cleaned.StartsWith("+91", StringComparison.Ordinal) && cleaned.Length == 13)
                cleaned = cleaned.Substring(3);
            return IndianMobileRegex.IsMatch(cleaned);
        }

        public static string NormalizeMobile(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return string.Empty;
            var cleaned = Regex.Replace(value.Trim(), @"[\s\-]+", string.Empty);
            if (cleaned.StartsWith("+91", StringComparison.Ordinal) && cleaned.Length == 13)
                cleaned = cleaned.Substring(3);
            return cleaned;
        }

        public static bool IsValidEmail(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return false;
            return EmailRegex.IsMatch(value.Trim());
        }

        public static bool IsValidDrivingLicense(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return false;
            var compact = NormalizeIdentifierKey(value);
            if (compact.Length < 10 || compact.Length > 18) return false;

            var stateMatch = StateDrivingLicenseRegex.Match(compact);
            if (stateMatch.Success)
            {
                return ValidIndianStateCodes.Contains(stateMatch.Groups[1].Value) &&
                       int.Parse(stateMatch.Groups[2].Value, CultureInfo.InvariantCulture) > 0;
            }

            return AlphanumericDrivingLicenseRegex.IsMatch(compact);
        }

        public static bool HasMaxDecimalPlaces(decimal value, int maxDecimalPlaces = 2)
        {
            decimal factor = (decimal)Math.Pow(10, maxDecimalPlaces);
            return decimal.Truncate(value * factor) == value * factor;
        }

        public static bool IsValidCalendarDate(DateTime date)
        {
            return date != default && date.Year >= 1990 && date.Year <= 2100;
        }

        public static bool IsValidCalendarDate(DateTime? date)
        {
            return date.HasValue && IsValidCalendarDate(date.Value);
        }

        public static bool IsValidLatitude(double lat) => !double.IsNaN(lat) && !double.IsInfinity(lat) && lat >= -90.0 && lat <= 90.0;
        public static bool IsValidLongitude(double lng) => !double.IsNaN(lng) && !double.IsInfinity(lng) && lng >= -180.0 && lng <= 180.0;
        public static bool IsValidLatitude(decimal lat) => lat >= -90m && lat <= 90m;
        public static bool IsValidLongitude(decimal lng) => lng >= -180m && lng <= 180m;

        public static bool TryParseTripTime(string? raw, out TimeSpan parsed)
        {
            parsed = default;
            if (string.IsNullOrWhiteSpace(raw)) return false;

            var cleaned = raw.Replace('\u202F', ' ').Replace('\u00A0', ' ').Trim();
            if (TimeSpan.TryParseExact(cleaned, new[] { @"hh\:mm", @"h\:mm", @"hh\:mm\:ss", @"h\:mm\:ss" }, CultureInfo.InvariantCulture, out parsed))
            {
                return parsed >= TimeSpan.Zero && parsed < TimeSpan.FromHours(24);
            }

            if (DateTime.TryParseExact(cleaned, SupportedTimeFormats, CultureInfo.InvariantCulture, DateTimeStyles.NoCurrentDateDefault, out var dt))
            {
                parsed = dt.TimeOfDay;
                return true;
            }

            return false;
        }

        public static void ValidateDateRange(
            DateTime? fromDate,
            DateTime? toDate,
            string fromField,
            string toField,
            FieldValidationBuilder errors,
            int? maxSpanDays = null)
        {
            if (fromDate.HasValue && !IsValidCalendarDate(fromDate.Value))
            {
                errors.Add(fromField, "Please provide a valid start date.");
            }
            if (toDate.HasValue && !IsValidCalendarDate(toDate.Value))
            {
                errors.Add(toField, "Please provide a valid end date.");
            }
            if (fromDate.HasValue && toDate.HasValue)
            {
                if (toDate.Value.Date < fromDate.Value.Date)
                {
                    errors.Add(toField, "End date cannot be earlier than start date.");
                }
                else if (maxSpanDays.HasValue && (toDate.Value.Date - fromDate.Value.Date).TotalDays > maxSpanDays.Value)
                {
                    errors.Add(toField, $"Date range cannot exceed {maxSpanDays.Value} days.");
                }
            }
        }

        public static void ValidatePagination(int pageNumber, int pageSize, FieldValidationBuilder errors)
        {
            if (pageNumber < 1)
            {
                errors.Add("pageNumber", "PageNumber must be greater than or equal to 1.");
            }
            if (pageSize < 1 || pageSize > 100)
            {
                errors.Add("pageSize", "PageSize must be between 1 and 100.");
            }
        }

        public static void ValidateFilterPagination(int pageNumber, int pageSize)
        {
            var errors = new FieldValidationBuilder();
            ValidatePagination(pageNumber, pageSize, errors);
            errors.ThrowIfInvalid();
        }
    }
}
