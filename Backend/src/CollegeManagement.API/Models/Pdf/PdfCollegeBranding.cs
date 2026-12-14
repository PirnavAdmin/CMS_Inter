namespace CollegeManagement.API.Models.Pdf;

/// <summary>
/// Authoritative institutional branding resolved for PDF generation.
/// Contains strictly the registered College Name and College Logo (no campus or contact metadata).
/// </summary>
public sealed class PdfCollegeBranding
{
    public int CollegeId { get; init; }
    public string CollegeName { get; init; } = string.Empty;
    public string? LogoUrl { get; init; }
    public byte[]? LogoBytes { get; init; }
    public string? LogoSvg { get; init; }

    public bool HasLogo => (LogoBytes is { Length: > 0 }) || !string.IsNullOrWhiteSpace(LogoSvg);
}
