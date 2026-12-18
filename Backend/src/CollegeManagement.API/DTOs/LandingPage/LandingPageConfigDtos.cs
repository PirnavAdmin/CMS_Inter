using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace CollegeManagement.API.DTOs.LandingPage
{
    public class SocialLinkDto
    {
        public string Id { get; set; } = string.Empty;
        public string Platform { get; set; } = string.Empty;
        public string Url { get; set; } = string.Empty;
        public string Icon { get; set; } = "globe";
        public bool IsCustom { get; set; } = false;
        public bool IsActive { get; set; } = true;
    }

    public class LandingPageConfigDto
    {
        public int Id { get; set; }
        public int? CampusId { get; set; }
        public string CollegeName { get; set; } = "CMS Central";
        public string LandingBadge { get; set; } = "Built for Multi-Campus Intermediate & Degree Colleges";
        public string LandingHeadline { get; set; } = "One platform for every college branch, class, and fee desk.";
        public string LandingDescription { get; set; } = "Manage admissions, attendance, exams, fees, payroll, hostel, transport, library, and canteen together—without scattered spreadsheets or cross-campus data leaks.";
        public string FooterDescription { get; set; } = "Multi-college and multi-campus management software supporting MPC, BiPC, CEC, MEC, and HEC academic groups, fee ledgers, moderated exam workflows, and campus portals.";
        public string ContactAddress { get; set; } = string.Empty;
        public string ContactEmail { get; set; } = string.Empty;
        public string ContactPhone { get; set; } = string.Empty;
        public string OfficeHours { get; set; } = string.Empty;
        public List<SocialLinkDto> SocialLinks { get; set; } = new();
        public string? HeaderLogo { get; set; }
        public string? FooterLogo { get; set; }
        public string? HeroImage { get; set; }
        public string? DashboardLogo { get; set; }
        public string? HeaderBrandJson { get; set; }
        public DateTime UpdatedAt { get; set; }
    }

    public class SaveLandingPageConfigRequest : IValidatableObject
    {
        private static readonly Regex EmailRegex = new(@"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$", RegexOptions.Compiled);
        private static readonly Regex PhoneCharsRegex = new(@"^[+\d\s()-]+$", RegexOptions.Compiled);
        private static readonly Regex ImageUrlRegex = new(@"^(https?://[^\s]+|/[^\s]+|data:image/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+)$", RegexOptions.Compiled | RegexOptions.IgnoreCase);
        private static readonly HashSet<string> AllowedCustomTypes = new(StringComparer.OrdinalIgnoreCase) { "field", "message", "image" };

        public int? CampusId { get; set; }

        [StringLength(255)]
        public string? CollegeName { get; set; }

        [StringLength(255)]
        public string? LandingBadge { get; set; }

        [StringLength(500)]
        public string? LandingHeadline { get; set; }

        [StringLength(2000)]
        public string? LandingDescription { get; set; }

        [StringLength(1000)]
        public string? FooterDescription { get; set; }

        [StringLength(500)]
        public string? ContactAddress { get; set; }

        [StringLength(150)]
        public string? ContactEmail { get; set; }

        [StringLength(50)]
        public string? ContactPhone { get; set; }

        [StringLength(200)]
        public string? OfficeHours { get; set; }

        public List<SocialLinkDto>? SocialLinks { get; set; }

        [StringLength(500)]
        public string? HeaderLogo { get; set; }

        [StringLength(500)]
        public string? FooterLogo { get; set; }

        [StringLength(500)]
        public string? HeroImage { get; set; }

        [StringLength(500)]
        public string? DashboardLogo { get; set; }

        public bool? ResetDashboardLogo { get; set; }

        [StringLength(262144)]
        public string? HeaderBrandJson { get; set; }

        public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
        {
            if (!string.IsNullOrWhiteSpace(CollegeName) && CollegeName.Trim().Length < 2)
            {
                yield return new ValidationResult("Platform Brand Name must be at least 2 characters.", new[] { nameof(CollegeName) });
            }

            if (!string.IsNullOrWhiteSpace(ContactEmail) && !EmailRegex.IsMatch(ContactEmail.Trim()))
            {
                yield return new ValidationResult("Enter a valid Contact Email address.", new[] { nameof(ContactEmail) });
            }

            if (!string.IsNullOrWhiteSpace(ContactPhone))
            {
                var segments = ContactPhone.Split(new[] { '/', ',' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                if (segments.Length == 0 || !segments.All(IsValidPhoneSegment))
                {
                    yield return new ValidationResult("Contact Phone must contain valid 10 to 15 digit phone number(s).", new[] { nameof(ContactPhone) });
                }
            }

            foreach (var (propName, url) in new[]
            {
                (nameof(HeaderLogo), HeaderLogo),
                (nameof(FooterLogo), FooterLogo),
                (nameof(HeroImage), HeroImage),
                (nameof(DashboardLogo), DashboardLogo),
            })
            {
                if (!string.IsNullOrWhiteSpace(url) && !ImageUrlRegex.IsMatch(url.Trim()))
                {
                    yield return new ValidationResult($"{propName} must be a valid http(s), relative (/uploads/...), or data:image URL.", new[] { propName });
                }
            }

            if (!string.IsNullOrWhiteSpace(HeaderBrandJson))
            {
                foreach (var err in ValidateHeaderBrandJson(HeaderBrandJson))
                {
                    yield return err;
                }
            }
        }

        private static bool IsValidPhoneSegment(string segment)
        {
            if (string.IsNullOrWhiteSpace(segment) || !PhoneCharsRegex.IsMatch(segment)) return false;
            int digitCount = segment.Count(char.IsDigit);
            return digitCount >= 10 && digitCount <= 15;
        }

        private static string? GetOptionalString(JsonElement parent, string prop)
        {
            if (parent.ValueKind != JsonValueKind.Object) return null;
            if (!parent.TryGetProperty(prop, out var el) || el.ValueKind != JsonValueKind.String) return null;
            return el.GetString()?.Trim();
        }

        private static IEnumerable<ValidationResult> ValidateHeaderBrandJson(string rawJson)
        {
            JsonDocument doc;
            try
            {
                doc = JsonDocument.Parse(rawJson);
            }
            catch (JsonException)
            {
                return new[] { new ValidationResult("HeaderBrandJson must be valid JSON.", new[] { nameof(HeaderBrandJson) }) };
            }

            var results = new List<ValidationResult>();
            using (doc)
            {
                var root = doc.RootElement;
                if (root.ValueKind != JsonValueKind.Object)
                {
                    results.Add(new ValidationResult("HeaderBrandJson must be a JSON object.", new[] { nameof(HeaderBrandJson) }));
                    return results;
                }

                var brandName = GetOptionalString(root, "brandName");
                if (brandName != null && brandName.Length > 0 && (brandName.Length < 2 || brandName.Length > 80))
                    results.Add(new ValidationResult("Brand name must be between 2 and 80 characters.", new[] { nameof(HeaderBrandJson) }));

                var portalBtn = GetOptionalString(root, "portalButtonText");
                if (portalBtn != null && portalBtn.Length > 0 && (portalBtn.Length < 2 || portalBtn.Length > 30))
                    results.Add(new ValidationResult("Portal login button label must be between 2 and 30 characters.", new[] { nameof(HeaderBrandJson) }));

                var demoBtn = GetOptionalString(root, "demoButtonText");
                if (demoBtn != null && demoBtn.Length > 0 && (demoBtn.Length < 2 || demoBtn.Length > 40))
                    results.Add(new ValidationResult("Demo CTA label must be between 2 and 40 characters.", new[] { nameof(HeaderBrandJson) }));

                if (root.TryGetProperty("navLabels", out var navEl) && navEl.ValueKind == JsonValueKind.Object)
                {
                    foreach (var navProp in new[] { "overview", "modules", "specialties", "faq" })
                    {
                        var navLabel = GetOptionalString(navEl, navProp);
                        if (navLabel != null && navLabel.Length > 0 && (navLabel.Length < 2 || navLabel.Length > 30))
                            results.Add(new ValidationResult($"Navigation label '{navProp}' must be between 2 and 30 characters.", new[] { nameof(HeaderBrandJson) }));
                    }
                }

                if (root.TryGetProperty("hero", out var heroEl) && heroEl.ValueKind == JsonValueKind.Object)
                {
                    var orbImg = GetOptionalString(heroEl, "orbImageUrl");
                    if (!string.IsNullOrWhiteSpace(orbImg) && (orbImg.Length > 500 || !ImageUrlRegex.IsMatch(orbImg)))
                        results.Add(new ValidationResult("Hero orb image URL must be a valid image URL (max 500 chars).", new[] { nameof(HeaderBrandJson) }));

                    foreach (var (prop, maxLen) in new[]
                    {
                        ("orbBadgeTopTitle", 40),
                        ("orbBadgeTopSub", 50),
                        ("orbBadgeBottomTitle", 40),
                        ("orbBadgeBottomSub", 50)
                    })
                    {
                        var bVal = GetOptionalString(heroEl, prop);
                        if (bVal != null && bVal.Length > 0 && (bVal.Length < 2 || bVal.Length > maxLen))
                            results.Add(new ValidationResult($"Hero orb badge field '{prop}' must be between 2 and {maxLen} characters.", new[] { nameof(HeaderBrandJson) }));
                    }

                    if (heroEl.TryGetProperty("highlightsStrip", out var hlEl) && hlEl.ValueKind == JsonValueKind.Array)
                    {
                        int hlIdx = 0;
                        foreach (var hl in hlEl.EnumerateArray())
                        {
                            if (++hlIdx > 5)
                            {
                                results.Add(new ValidationResult("At most 5 highlights strip items are allowed.", new[] { nameof(HeaderBrandJson) }));
                                break;
                            }
                            var hTitle = GetOptionalString(hl, "title") ?? string.Empty;
                            var hSub = GetOptionalString(hl, "subtitle") ?? string.Empty;
                            if (hTitle.Length < 2 || hTitle.Length > 35)
                                results.Add(new ValidationResult($"Highlight #{hlIdx} title must be between 2 and 35 characters.", new[] { nameof(HeaderBrandJson) }));
                            if (hSub.Length < 2 || hSub.Length > 55)
                                results.Add(new ValidationResult($"Highlight #{hlIdx} subtitle must be between 2 and 55 characters.", new[] { nameof(HeaderBrandJson) }));
                        }
                    }
                }

                if (root.TryGetProperty("contact", out var contactEl) && contactEl.ValueKind == JsonValueKind.Object)
                {
                    var waNumber = GetOptionalString(contactEl, "whatsappNumber");
                    if (!string.IsNullOrWhiteSpace(waNumber))
                    {
                        if (!IsValidPhoneSegment(waNumber))
                            results.Add(new ValidationResult("WhatsApp number must contain 10 to 15 digits.", new[] { nameof(HeaderBrandJson) }));

                        var waMessage = GetOptionalString(contactEl, "whatsappMessage");
                        if (string.IsNullOrWhiteSpace(waMessage) || waMessage.Length < 5 || waMessage.Length > 300)
                            results.Add(new ValidationResult("WhatsApp greeting message must be between 5 and 300 characters when WhatsApp number is configured.", new[] { nameof(HeaderBrandJson) }));
                    }

                    var cEmail = GetOptionalString(contactEl, "email");
                    if (!string.IsNullOrWhiteSpace(cEmail) && !EmailRegex.IsMatch(cEmail))
                        results.Add(new ValidationResult("Contact email in landing config is invalid.", new[] { nameof(HeaderBrandJson) }));
                }

                if (root.TryGetProperty("faqs", out var faqsEl) && faqsEl.ValueKind == JsonValueKind.Array)
                {
                    int idx = 0;
                    foreach (var faq in faqsEl.EnumerateArray())
                    {
                        if (++idx > 25)
                        {
                            results.Add(new ValidationResult("At most 25 FAQs can be configured.", new[] { nameof(HeaderBrandJson) }));
                            break;
                        }
                        var q = GetOptionalString(faq, "question") ?? string.Empty;
                        var a = GetOptionalString(faq, "answer") ?? string.Empty;
                        if (q.Length < 5 || q.Length > 250)
                            results.Add(new ValidationResult($"FAQ #{idx} question must be between 5 and 250 characters.", new[] { nameof(HeaderBrandJson) }));
                        if (a.Length < 10 || a.Length > 1200)
                            results.Add(new ValidationResult($"FAQ #{idx} answer must be between 10 and 1200 characters.", new[] { nameof(HeaderBrandJson) }));
                    }
                }

                if (root.TryGetProperty("customItems", out var customEl) && customEl.ValueKind == JsonValueKind.Object)
                {
                    foreach (var section in customEl.EnumerateObject())
                    {
                        if (section.Value.ValueKind != JsonValueKind.Array) continue;
                        int idx = 0;
                        foreach (var item in section.Value.EnumerateArray())
                        {
                            idx++;
                            var type = GetOptionalString(item, "type") ?? "field";
                            var label = GetOptionalString(item, "label") ?? string.Empty;
                            var val = GetOptionalString(item, "value") ?? string.Empty;

                            if (!AllowedCustomTypes.Contains(type))
                                results.Add(new ValidationResult($"Custom item #{idx} in '{section.Name}' has invalid type '{type}'.", new[] { nameof(HeaderBrandJson) }));
                            if (label.Length < 2 || label.Length > 100)
                                results.Add(new ValidationResult($"Custom item #{idx} label in '{section.Name}' must be between 2 and 100 characters.", new[] { nameof(HeaderBrandJson) }));
                            if (string.Equals(type, "image", StringComparison.OrdinalIgnoreCase))
                            {
                                if (string.IsNullOrWhiteSpace(val) || val.Length > 500 || !ImageUrlRegex.IsMatch(val))
                                    results.Add(new ValidationResult($"Custom photo #{idx} in '{section.Name}' must have a valid image URL (max 500 chars).", new[] { nameof(HeaderBrandJson) }));
                            }
                            else if (string.Equals(type, "message", StringComparison.OrdinalIgnoreCase))
                            {
                                if (val.Length < 5 || val.Length > 1000)
                                    results.Add(new ValidationResult($"Custom message #{idx} in '{section.Name}' must be between 5 and 1000 characters.", new[] { nameof(HeaderBrandJson) }));
                            }
                            else
                            {
                                if (val.Length < 1 || val.Length > 250)
                                    results.Add(new ValidationResult($"Custom field #{idx} value in '{section.Name}' must be between 1 and 250 characters.", new[] { nameof(HeaderBrandJson) }));
                            }
                        }
                    }
                }
            }

            return results;
        }
    }
}
