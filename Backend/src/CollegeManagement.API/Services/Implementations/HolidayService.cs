using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Holiday;
using CollegeManagement.API.Models.Holiday;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Services.Implementations
{
    public class HolidayService : IHolidayService
    {
        private readonly IHolidayRepository _holidayRepository;
        private readonly ILookupCacheService _cache;
        private readonly IHttpClientFactory? _httpClientFactory;

        public HolidayService(IHolidayRepository holidayRepository, ILookupCacheService cache, IHttpClientFactory? httpClientFactory = null)
        {
            _holidayRepository = holidayRepository;
            _cache = cache;
            _httpClientFactory = httpClientFactory;
        }

        public async Task<HolidaySummaryResponse> GetSummaryAsync(int? campusId, int? academicYearId, int? boardId)
        {
            return await _cache.GetOrCreateAsync($"lookup:holidays:summary:{campusId}:{academicYearId}:{boardId}", () => _holidayRepository.GetSummaryAsync(campusId, academicYearId, boardId));
        }

        public async Task<(IEnumerable<HolidayResponse> Items, int TotalCount, int TotalPages)> GetPagedHolidaysAsync(HolidayFilterRequest filter)
        {
            if (string.IsNullOrWhiteSpace(filter.Search) && filter.Page <= 1)
            {
                string cacheKey = $"lookup:holidays:list:{filter.CampusId}:{filter.AcademicYearId}:{filter.BoardId}:{filter.Month}:{filter.FromDate}:{filter.ToDate}:{filter.Type}:{filter.Status}:{filter.PageSize}";
                return await _cache.GetOrCreateAsync(cacheKey, async () =>
                {
                    var (cItems, cCount) = await _holidayRepository.GetPagedHolidaysAsync(filter);
                    var cSize = filter.PageSize < 1 ? 10 : filter.PageSize;
                    var cPages = Math.Max(1, (int)Math.Ceiling((double)cCount / cSize));
                    var cDtos = cItems.Select(MapToResponse).ToList();
                    return ((IEnumerable<HolidayResponse>)cDtos, cCount, cPages);
                });
            }

            var (items, totalCount) = await _holidayRepository.GetPagedHolidaysAsync(filter);
            var pageSize = filter.PageSize < 1 ? 10 : filter.PageSize;
            var totalPages = Math.Max(1, (int)Math.Ceiling((double)totalCount / pageSize));

            var dtos = items.Select(MapToResponse).ToList();
            return (dtos, totalCount, totalPages);
        }

        public async Task<HolidayResponse?> GetByIdAsync(int id)
        {
            var holiday = await _holidayRepository.GetByIdAsync(id);
            return holiday == null ? null : MapToResponse(holiday);
        }

        public async Task<HolidayResponse> CreateAsync(CreateHolidayRequest request)
        {
            ValidateHolidayRequest(request);

            var normalizedName = NormalizeHolidayName(request.HolidayName);
            var effectiveEndDate = request.DateType == "Date Range" && request.EndDate.HasValue
                ? request.EndDate.Value
                : request.StartDate;

            var isDuplicate = await _holidayRepository.ExistsDuplicateAsync(
                normalizedName,
                request.StartDate,
                effectiveEndDate,
                null,
                request.AcademicYearId,
                request.CampusId);

            if (isDuplicate)
            {
                throw new ValidationException("A holiday with the same name and date already exists.");
            }

            var entity = new Holiday
            {
                HolidayName = normalizedName,
                HolidayType = request.HolidayType.Trim(),
                AppliesTo = request.AppliesTo.Trim(),
                DateType = request.DateType.Trim(),
                StartDate = request.StartDate.ToDateTime(TimeOnly.MinValue),
                EndDate = effectiveEndDate.ToDateTime(TimeOnly.MinValue),
                Status = string.IsNullOrWhiteSpace(request.Status) ? "Active" : request.Status.Trim(),
                Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
                CampusId = request.CampusId ?? 0,
                AcademicYearId = request.AcademicYearId,
                BoardId = request.BoardId
            };

            var created = await _holidayRepository.CreateAsync(entity);
            _cache.RemoveByPrefix("lookup:holidays");
            return MapToResponse(created);
        }

        public async Task<HolidayResponse?> UpdateAsync(int id, UpdateHolidayRequest request)
        {
            ValidateHolidayRequest(request);

            var existing = await _holidayRepository.GetByIdAsync(id);
            if (existing == null) return null;

            var normalizedName = NormalizeHolidayName(request.HolidayName);
            var effectiveEndDate = request.DateType == "Date Range" && request.EndDate.HasValue
                ? request.EndDate.Value
                : request.StartDate;

            var isDuplicate = await _holidayRepository.ExistsDuplicateAsync(
                normalizedName,
                request.StartDate,
                effectiveEndDate,
                id,
                request.AcademicYearId,
                request.CampusId);

            if (isDuplicate)
            {
                throw new ValidationException("A holiday with the same name and date already exists.");
            }

            existing.HolidayName = normalizedName;
            existing.HolidayType = request.HolidayType.Trim();
            existing.AppliesTo = request.AppliesTo.Trim();
            existing.DateType = request.DateType.Trim();
            existing.StartDate = request.StartDate.ToDateTime(TimeOnly.MinValue);
            existing.EndDate = effectiveEndDate.ToDateTime(TimeOnly.MinValue);
            existing.Status = string.IsNullOrWhiteSpace(request.Status) ? "Active" : request.Status.Trim();
            existing.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
            existing.CampusId = request.CampusId ?? existing.CampusId;
            existing.AcademicYearId = request.AcademicYearId;
            existing.BoardId = request.BoardId;

            var updated = await _holidayRepository.UpdateAsync(id, existing);
            _cache.RemoveByPrefix("lookup:holidays");
            return updated == null ? null : MapToResponse(updated);
        }

        public async Task<bool> DeleteAsync(int id)
        {
            var res = await _holidayRepository.DeleteAsync(id);
            if (res) _cache.RemoveByPrefix("lookup:holidays");
            return res;
        }

        private static string NormalizeHolidayName(string? name)
        {
            if (string.IsNullOrWhiteSpace(name))
                return string.Empty;

            var collapsed = Regex.Replace(name.Trim(), @"\s+", " ");
            return Regex.Replace(collapsed, @"[A-Za-z0-9]+", match =>
            {
                var token = match.Value;
                if (char.IsDigit(token[0]))
                    return token.ToLowerInvariant();

                // Preserve short all-uppercase acronyms like NCC, NSS, BIEAP, II
                if (token.Length >= 2 && token.Length <= 5 && token.All(char.IsUpper))
                    return token;

                return char.ToUpperInvariant(token[0]) + token.Substring(1).ToLowerInvariant();
            });
        }

        private static void ValidateHolidayRequest(CreateHolidayRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.HolidayName))
                throw new ValidationException("Holiday name is required.");

            if (request.DateType == "Date Range")
            {
                if (!request.EndDate.HasValue)
                    throw new ValidationException("End date is required for Date Range holidays.");

                if (request.EndDate.Value < request.StartDate)
                    throw new ValidationException("End date must be on or after the start date.");
            }
        }

        private static HolidayResponse MapToResponse(Holiday holiday)
        {
            var startDate = DateOnly.FromDateTime(holiday.StartDate);
            var endDate = DateOnly.FromDateTime(holiday.EndDate);
            var today = DateOnly.FromDateTime(DateTime.Today);
            string lifecycleStatus;

            if (string.Equals(holiday.Status, "Inactive", StringComparison.OrdinalIgnoreCase))
            {
                lifecycleStatus = "Inactive";
            }
            else if (endDate < today)
            {
                lifecycleStatus = "Completed";
            }
            else
            {
                lifecycleStatus = "Active";
            }

            string formattedRange;
            var startStr = startDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture);
            if (holiday.DateType == "Date Range" && endDate > startDate)
            {
                var endStr = endDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture);
                formattedRange = $"{startStr} - {endStr}";
            }
            else
            {
                formattedRange = startStr;
            }

            return new HolidayResponse
            {
                Id = holiday.Id,
                HolidayCode = holiday.HolidayCode,
                CampusId = holiday.CampusId,
                AcademicYearId = holiday.AcademicYearId,
                BoardId = holiday.BoardId,
                HolidayName = holiday.HolidayName,
                HolidayType = holiday.HolidayType,
                AppliesTo = holiday.AppliesTo,
                DateType = holiday.DateType,
                StartDate = startDate,
                EndDate = endDate,
                FormattedDateRange = formattedRange,
                Status = holiday.Status,
                LifecycleStatus = lifecycleStatus,
                Description = holiday.Description,
                CreatedAt = holiday.CreatedAt,
                UpdatedAt = holiday.UpdatedAt
            };
        }

        public async Task<byte[]> GenerateImportTemplateAsync()
        {
            var dataList = new List<Dictionary<string, object>>
            {
                new Dictionary<string, object>
                {
                    { "HolidayName", "New Year" },
                    { "HolidayType", "National Holiday" },
                    { "DateType", "Single Date" },
                    { "StartDate", "2027-01-01" },
                    { "EndDate", "" },
                    { "AppliesTo", "All Students & Staff" },
                    { "Description", "New Year Celebration" },
                    { "Status", "Active" }
                }
            };
            using var ms = new MemoryStream();
            await MiniExcelLibs.MiniExcel.SaveAsAsync(ms, dataList, true, "Holiday_Template");
            return ms.ToArray();
        }

        public async Task<object> ImportHolidaysFromExcelAsync(byte[] fileBytes, bool validateOnly, int? currentUserId, int? campusId, int? academicYearId, int? boardId)
        {
            using var ms = new MemoryStream(fileBytes);
            var rows = await MiniExcelLibs.MiniExcel.QueryAsync(ms, useHeaderRow: true);
            var holidays = new List<Holiday>();
            var errors = new List<string>();
            var validCount = 0;
            var invalidCount = 0;
            int rowIndex = 2;

            foreach (var r in rows)
            {
                var row = (IDictionary<string, object>)r;
                if (!row.ContainsKey("HolidayName") || string.IsNullOrWhiteSpace(row["HolidayName"]?.ToString()))
                {
                    invalidCount++;
                    errors.Add($"Row {rowIndex}: HolidayName is required.");
                    rowIndex++;
                    continue;
                }
                if (!row.ContainsKey("StartDate") || string.IsNullOrWhiteSpace(row["StartDate"]?.ToString()))
                {
                    invalidCount++;
                    errors.Add($"Row {rowIndex}: StartDate is required.");
                    rowIndex++;
                    continue;
                }

                if (!DateTime.TryParse(row["StartDate"].ToString(), out var start))
                {
                    invalidCount++;
                    errors.Add($"Row {rowIndex}: StartDate is invalid.");
                    rowIndex++;
                    continue;
                }

                DateTime? end = null;
                if (row.ContainsKey("EndDate") && !string.IsNullOrWhiteSpace(row["EndDate"]?.ToString()))
                {
                    if (DateTime.TryParse(row["EndDate"].ToString(), out var e)) end = e;
                }

                validCount++;
                if (!validateOnly)
                {
                    holidays.Add(new Holiday
                    {
                        HolidayName = NormalizeHolidayName(row["HolidayName"]?.ToString()),
                        HolidayType = row.ContainsKey("HolidayType") ? row["HolidayType"]?.ToString() : "Festival Holiday",
                        DateType = row.ContainsKey("DateType") ? row["DateType"]?.ToString() ?? "Single Date" : "Single Date",
                        StartDate = start,
                        EndDate = end ?? start,
                        AppliesTo = row.ContainsKey("AppliesTo") ? row["AppliesTo"]?.ToString() ?? "All Students & Staff" : "All Students & Staff",
                        Description = row.ContainsKey("Description") ? row["Description"]?.ToString() : "",
                        Status = row.ContainsKey("Status") ? row["Status"]?.ToString() ?? "Active" : "Active",
                        CampusId = campusId ?? 0,
                        AcademicYearId = academicYearId,
                        BoardId = boardId,
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow
                    });
                }
                rowIndex++;
            }

            if (!validateOnly && holidays.Any())
            {
                await _holidayRepository.CreateRangeAsync(holidays);
                _cache.RemoveByPrefix("lookup:holidays");
            }

            return new Dictionary<string, object>
            {
                { "success", true },
                { "message", "Processed successfully" },
                { "validRows", validCount },
                { "invalidRows", invalidCount },
                { "errors", errors }
            };
        }

        private static readonly Dictionary<string, string> GoogleHolidayCalendars = new(StringComparer.OrdinalIgnoreCase)
        {
            { "IN", "en.indian#holiday@group.v.calendar.google.com" },
            { "US", "en.usa#holiday@group.v.calendar.google.com" },
            { "GB", "en.uk#holiday@group.v.calendar.google.com" },
            { "AU", "en.australian#holiday@group.v.calendar.google.com" },
            { "CA", "en.canadian#holiday@group.v.calendar.google.com" },
            { "SG", "en.singapore#holiday@group.v.calendar.google.com" },
            { "AE", "en.ae#holiday@group.v.calendar.google.com" }
        };

        private static readonly HashSet<string> NationalHolidayKeywords = new(StringComparer.OrdinalIgnoreCase)
        {
            "republic day", "independence day", "gandhi jayanti", "mahatma gandhi", "new year", "christmas",
            "labour day", "may day", "ambedkar", "christmas day", "thanksgiving", "memorial day", "veterans day",
            "canada day", "anzac day", "australia day", "national day", "boxing day", "good friday"
        };

        public async Task<IEnumerable<PublicHolidayPreviewDto>> FetchPublicHolidaysPreviewAsync(FetchPublicHolidaysRequest request)
        {
            var countryCode = string.IsNullOrWhiteSpace(request.CountryCode) ? "IN" : request.CountryCode.Trim().ToUpperInvariant();
            var targetYear = request.Year ?? request.StartDate?.Year ?? DateTime.UtcNow.Year;
            var rangeStart = request.StartDate ?? new DateOnly(targetYear, 1, 1);
            var rangeEnd = request.EndDate ?? new DateOnly(targetYear, 12, 31);
            if (rangeEnd < rangeStart) (rangeStart, rangeEnd) = (rangeEnd, rangeStart);

            var yearsToQuery = new HashSet<int> { rangeStart.Year, rangeEnd.Year };
            var client = _httpClientFactory?.CreateClient() ?? new HttpClient();
            client.Timeout = TimeSpan.FromSeconds(15);

            var fetched = new List<PublicHolidayPreviewDto>();

            // 1. Primary source: Google Calendar Public Holidays (.ics)
            if (GoogleHolidayCalendars.TryGetValue(countryCode, out var calendarId))
            {
                try
                {
                    var icsUrl = $"https://calendar.google.com/calendar/ical/{Uri.EscapeDataString(calendarId)}/public/basic.ics";
                    var icsText = await client.GetStringAsync(icsUrl);
                    fetched.AddRange(ParseGoogleIcsHolidays(icsText, countryCode, request.State, rangeStart, rangeEnd));
                }
                catch
                {
                    // Fallback to Nager.Date below
                }
            }

            // 2. Fallback source: Nager.Date Public Holidays API
            if (fetched.Count == 0)
            {
                foreach (var yr in yearsToQuery)
                {
                    try
                    {
                        var nagerUrl = $"https://date.nager.at/api/v3/PublicHolidays/{yr}/{countryCode}";
                        var json = await client.GetStringAsync(nagerUrl);
                        using var doc = JsonDocument.Parse(json);
                        if (doc.RootElement.ValueKind == JsonValueKind.Array)
                        {
                            foreach (var el in doc.RootElement.EnumerateArray())
                            {
                                var dateStr = el.TryGetProperty("date", out var dProp) ? dProp.GetString() : null;
                                if (!DateOnly.TryParse(dateStr, out var date) || date < rangeStart || date > rangeEnd)
                                    continue;

                                if (!string.IsNullOrWhiteSpace(request.State) &&
                                    el.TryGetProperty("counties", out var countiesProp) &&
                                    countiesProp.ValueKind == JsonValueKind.Array &&
                                    countiesProp.GetArrayLength() > 0)
                                {
                                    var stateTrim = request.State.Trim();
                                    bool matchesState = false;
                                    foreach (var c in countiesProp.EnumerateArray())
                                    {
                                        var cv = c.GetString() ?? "";
                                        if (cv.Contains(stateTrim, StringComparison.OrdinalIgnoreCase))
                                        {
                                            matchesState = true;
                                            break;
                                        }
                                    }
                                    if (!matchesState) continue;
                                }

                                var rawName = el.TryGetProperty("name", out var nProp) ? nProp.GetString() : null;
                                var localName = el.TryGetProperty("localName", out var lProp) ? lProp.GetString() : null;
                                var name = NormalizeHolidayName(!string.IsNullOrWhiteSpace(rawName) ? rawName : localName);
                                if (string.IsNullOrWhiteSpace(name)) continue;

                                fetched.Add(new PublicHolidayPreviewDto
                                {
                                    HolidayName = name,
                                    HolidayType = InferHolidayType(name, null),
                                    StartDate = date,
                                    Description = $"{countryCode} Public Holiday (Nager.Date)",
                                    Source = "Nager.Date",
                                    CountryCode = countryCode,
                                    State = request.State
                                });
                            }
                        }
                    }
                    catch
                    {
                        // Ignore single-year fetch error
                    }
                }
            }

            // Deduplicate fetched list by (date, normalizedName)
            var distinct = fetched
                .GroupBy(h => (h.StartDate, h.HolidayName.ToLowerInvariant()))
                .Select(g => g.First())
                .OrderBy(h => h.StartDate)
                .ThenBy(h => h.HolidayName)
                .ToList();

            // Check against existing DB holidays for duplicate detection
            var (existingItems, _) = await _holidayRepository.GetPagedHolidaysAsync(new HolidayFilterRequest
            {
                CampusId = request.CampusId,
                AcademicYearId = request.AcademicYearId,
                Page = 1,
                PageSize = 500
            });
            var existingList = existingItems.ToList();

            foreach (var item in distinct)
            {
                var itemStart = item.StartDate.ToDateTime(TimeOnly.MinValue);
                item.IsDuplicate = existingList.Any(e =>
                    string.Equals(e.HolidayName?.Trim(), item.HolidayName, StringComparison.OrdinalIgnoreCase) &&
                    itemStart >= e.StartDate.Date &&
                    itemStart <= e.EndDate.Date);
            }

            return distinct;
        }

        public async Task<BulkImportPublicHolidaysResponse> ImportSelectedPublicHolidaysAsync(BulkImportPublicHolidaysRequest request)
        {
            if (request.Holidays == null || request.Holidays.Count == 0)
            {
                return new BulkImportPublicHolidaysResponse
                {
                    ImportedCount = 0,
                    SkippedDuplicatesCount = 0,
                    Message = "No holidays were selected for import."
                };
            }

            var appliesTo = string.IsNullOrWhiteSpace(request.AppliesTo) ? "All Students & Staff" : request.AppliesTo.Trim();
            var toCreate = new List<Holiday>();
            int skipped = 0;

            foreach (var item in request.Holidays)
            {
                var normalizedName = NormalizeHolidayName(item.HolidayName);
                if (string.IsNullOrWhiteSpace(normalizedName)) continue;

                var exists = await _holidayRepository.ExistsDuplicateAsync(
                    normalizedName,
                    item.StartDate,
                    item.StartDate,
                    null,
                    request.AcademicYearId,
                    request.CampusId);

                if (exists || toCreate.Any(x =>
                    string.Equals(x.HolidayName, normalizedName, StringComparison.OrdinalIgnoreCase) &&
                    DateOnly.FromDateTime(x.StartDate) == item.StartDate))
                {
                    skipped++;
                    continue;
                }

                toCreate.Add(new Holiday
                {
                    HolidayName = normalizedName,
                    HolidayType = string.IsNullOrWhiteSpace(item.HolidayType) ? "National Holiday" : item.HolidayType.Trim(),
                    AppliesTo = appliesTo,
                    DateType = "Single Day",
                    StartDate = item.StartDate.ToDateTime(TimeOnly.MinValue),
                    EndDate = item.StartDate.ToDateTime(TimeOnly.MinValue),
                    Status = "Active",
                    Description = string.IsNullOrWhiteSpace(item.Description) ? null : item.Description.Trim(),
                    CampusId = request.CampusId ?? 0,
                    AcademicYearId = request.AcademicYearId,
                    BoardId = request.BoardId,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });
            }

            if (toCreate.Count > 0)
            {
                await _holidayRepository.CreateRangeAsync(toCreate);
                _cache.RemoveByPrefix("lookup:holidays");
            }

            return new BulkImportPublicHolidaysResponse
            {
                ImportedCount = toCreate.Count,
                SkippedDuplicatesCount = skipped,
                Message = toCreate.Count > 0
                    ? $"Imported {toCreate.Count} holiday(s){(skipped > 0 ? $" ({skipped} duplicate(s) skipped)" : "")}."
                    : $"All {skipped} selected holiday(s) already exist."
            };
        }

        private static List<PublicHolidayPreviewDto> ParseGoogleIcsHolidays(
            string icsContent,
            string countryCode,
            string? state,
            DateOnly rangeStart,
            DateOnly rangeEnd)
        {
            var results = new List<PublicHolidayPreviewDto>();
            if (string.IsNullOrWhiteSpace(icsContent)) return results;

            // Unfold ICS continuation lines
            var unfolded = Regex.Replace(icsContent, @"\r?\n[ \t]", "");
            var lines = unfolded.Split(new[] { "\r\n", "\n" }, StringSplitOptions.None);

            bool inEvent = false;
            string? summary = null;
            string? description = null;
            DateOnly? startDate = null;

            foreach (var rawLine in lines)
            {
                var line = rawLine.Trim();
                if (line == "BEGIN:VEVENT")
                {
                    inEvent = true;
                    summary = null;
                    description = null;
                    startDate = null;
                    continue;
                }

                if (line == "END:VEVENT")
                {
                    if (inEvent && startDate.HasValue && !string.IsNullOrWhiteSpace(summary) &&
                        startDate.Value >= rangeStart && startDate.Value <= rangeEnd)
                    {
                        var cleanName = NormalizeHolidayName(UnescapeIcsText(summary));
                        var cleanDesc = UnescapeIcsText(description ?? string.Empty);

                        // If a specific Indian state is chosen and description notes regional observability, keep national + matching state
                        bool include = true;
                        if (!string.IsNullOrWhiteSpace(state) && !string.Equals(state.Trim(), "All", StringComparison.OrdinalIgnoreCase))
                        {
                            var isNational = cleanDesc.Contains("Public holiday", StringComparison.OrdinalIgnoreCase) ||
                                             NationalHolidayKeywords.Any(k => cleanName.Contains(k, StringComparison.OrdinalIgnoreCase));
                            var isObservanceOnly = cleanDesc.Contains("Observance", StringComparison.OrdinalIgnoreCase);
                            if (isObservanceOnly && !isNational && !cleanDesc.Contains(state.Trim(), StringComparison.OrdinalIgnoreCase))
                            {
                                // Keep major pan-India festivals unless explicitly scoped to another state
                                if (cleanDesc.Contains("Regional", StringComparison.OrdinalIgnoreCase) &&
                                    !cleanDesc.Contains(state.Trim(), StringComparison.OrdinalIgnoreCase))
                                {
                                    include = false;
                                }
                            }
                        }

                        if (include && !string.IsNullOrWhiteSpace(cleanName))
                        {
                            results.Add(new PublicHolidayPreviewDto
                            {
                                HolidayName = cleanName,
                                HolidayType = InferHolidayType(cleanName, cleanDesc),
                                StartDate = startDate.Value,
                                Description = string.IsNullOrWhiteSpace(cleanDesc) ? $"{countryCode} Public Holiday" : cleanDesc,
                                Source = "Google Calendar",
                                CountryCode = countryCode,
                                State = state
                            });
                        }
                    }

                    inEvent = false;
                    continue;
                }

                if (!inEvent) continue;

                if (line.StartsWith("DTSTART", StringComparison.OrdinalIgnoreCase))
                {
                    var colonIdx = line.IndexOf(':');
                    if (colonIdx >= 0)
                    {
                        var val = line.Substring(colonIdx + 1).Trim();
                        if (val.Length >= 8 && DateOnly.TryParseExact(val.Substring(0, 8), "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
                        {
                            startDate = parsed;
                        }
                    }
                }
                else if (line.StartsWith("SUMMARY:", StringComparison.OrdinalIgnoreCase))
                {
                    summary = line.Substring("SUMMARY:".Length).Trim();
                }
                else if (line.StartsWith("DESCRIPTION:", StringComparison.OrdinalIgnoreCase))
                {
                    description = line.Substring("DESCRIPTION:".Length).Trim();
                }
            }

            return results;
        }

        private static string UnescapeIcsText(string text)
        {
            if (string.IsNullOrEmpty(text)) return string.Empty;
            return text.Replace("\\n", " ").Replace("\\,", ",").Replace("\\;", ";").Replace("\\\\", "\\").Trim();
        }

        private static string InferHolidayType(string holidayName, string? description)
        {
            if (NationalHolidayKeywords.Any(k => holidayName.Contains(k, StringComparison.OrdinalIgnoreCase)))
                return "National Holiday";
            if (!string.IsNullOrWhiteSpace(description) && description.Contains("Public holiday", StringComparison.OrdinalIgnoreCase))
                return "National Holiday";
            return "Festival Holiday";
        }
    }
}
