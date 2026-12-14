using System;
using System.Net;
using CollegeManagement.API.Models.Pdf;
using QuestPDF.Fluent;
using QuestPDF.Infrastructure;

namespace CollegeManagement.API.Services.Exports;

public sealed class PdfBrandingHeaderOptions
{
    public float LogoMaxSize { get; init; } = 40f;
    public float FontSize { get; init; } = 16f;
    public string PrimaryColorHex { get; init; } = "#0F172A";
    public string BorderColorHex { get; init; } = "#CBD5E1";
    public float BottomPadding { get; init; } = 8f;
    public bool ShowBottomBorder { get; init; } = true;
    public bool UppercaseName { get; init; } = true;
    public bool CenterAlign { get; init; } = false;
    public string? RightBadgeTitle { get; init; }
    public string? RightBadgeSubtitle { get; init; }
    public string AccentColorHex { get; init; } = "#1E3A8A";
}

/// <summary>
/// Shared QuestPDF & HTML institutional branding header helper.
/// Displays ONLY the registered College Logo (when valid) and registered College Name —
/// never campus details, addresses, phones, emails, or hardcoded fallback colleges.
/// </summary>
public static class PdfBrandingHeaderHelper
{
    public static void ComposeHeader(
        IContainer container,
        PdfCollegeBranding branding,
        PdfBrandingHeaderOptions? options = null)
    {
        options ??= new PdfBrandingHeaderOptions();
        var displayName = options.UppercaseName
            ? branding.CollegeName.Trim().ToUpperInvariant()
            : branding.CollegeName.Trim();

        // Automatically scale down slightly for very long college names so text wraps cleanly without clipping
        float nameFontSize = options.FontSize;
        if (displayName.Length > 70)
        {
            nameFontSize = Math.Max(11f, options.FontSize - 4f);
        }
        else if (displayName.Length > 45)
        {
            nameFontSize = Math.Max(12f, options.FontSize - 2f);
        }

        container.Column(col =>
        {
            var rowContainer = col.Item().PaddingBottom(options.ShowBottomBorder ? options.BottomPadding : 0f);
            if (options.ShowBottomBorder)
            {
                rowContainer = rowContainer.BorderBottom(1.25f).BorderColor(options.BorderColorHex).PaddingBottom(options.BottomPadding);
            }

            rowContainer.Row(row =>
            {
                if (branding.HasLogo)
                {
                    row.AutoItem().AlignMiddle().PaddingRight(10).Element(logoContainer =>
                    {
                        var box = logoContainer
                            .MaxWidth(options.LogoMaxSize)
                            .MaxHeight(options.LogoMaxSize);

                        if (branding.LogoBytes is { Length: > 0 })
                        {
                            box.Image(branding.LogoBytes).FitArea();
                        }
                        else if (!string.IsNullOrWhiteSpace(branding.LogoSvg))
                        {
                            box.Svg(branding.LogoSvg).FitArea();
                        }
                    });
                }

                row.RelativeItem().AlignMiddle().Element(nameContainer =>
                {
                    if (options.CenterAlign && !branding.HasLogo && string.IsNullOrWhiteSpace(options.RightBadgeTitle))
                    {
                        nameContainer.AlignCenter()
                            .Text(displayName)
                            .Bold()
                            .FontSize(nameFontSize)
                            .FontColor(options.PrimaryColorHex);
                    }
                    else
                    {
                        var aligned = options.CenterAlign ? nameContainer.AlignCenter() : nameContainer;
                        aligned.Text(displayName)
                            .Bold()
                            .FontSize(nameFontSize)
                            .FontColor(options.PrimaryColorHex);
                    }
                });

                if (!string.IsNullOrWhiteSpace(options.RightBadgeTitle))
                {
                    row.AutoItem().AlignMiddle().PaddingLeft(12).Column(badge =>
                    {
                        badge.Item().AlignRight()
                            .Text(options.RightBadgeTitle!)
                            .Bold()
                            .FontSize(12)
                            .FontColor(options.AccentColorHex);

                        if (!string.IsNullOrWhiteSpace(options.RightBadgeSubtitle))
                        {
                            badge.Item().AlignRight()
                                .Text(options.RightBadgeSubtitle!)
                                .FontSize(8.5f)
                                .FontColor("#64748B");
                        }
                    });
                }
            });
        });
    }

    public static string? ToLogoDataUri(PdfCollegeBranding branding)
    {
        if (!string.IsNullOrWhiteSpace(branding.LogoSvg))
        {
            var b64 = Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(branding.LogoSvg));
            return $"data:image/svg+xml;base64,{b64}";
        }

        if (branding.LogoBytes is { Length: > 0 } bytes)
        {
            string mime = DetectRasterMimeType(bytes);
            return $"data:{mime};base64,{Convert.ToBase64String(bytes)}";
        }

        return null;
    }

    public static string BuildHtmlHeader(PdfCollegeBranding branding)
    {
        var encodedName = WebUtility.HtmlEncode(branding.CollegeName.Trim());
        var logoDataUri = ToLogoDataUri(branding);
        var logoImg = !string.IsNullOrWhiteSpace(logoDataUri)
            ? $"<img src=\"{logoDataUri}\" alt=\"{encodedName}\" style=\"max-height:52px;max-width:52px;width:auto;height:auto;object-fit:contain;display:block;flex-shrink:0;\" />"
            : string.Empty;

        return $@"<div style=""display:flex;align-items:center;justify-content:center;gap:12px;margin-bottom:10px;padding-bottom:10px;border-bottom:2px solid #0f172a;"">
            {logoImg}
            <div style=""font-size:20px;font-weight:700;letter-spacing:0.3px;color:#0f172a;text-align:center;line-height:1.25;word-break:break-word;"">{encodedName}</div>
        </div>";
    }

    private static string DetectRasterMimeType(byte[] bytes)
    {
        if (bytes.Length >= 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47)
            return "image/png";
        if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
            return "image/jpeg";
        if (bytes.Length >= 4 && bytes[0] == 0x47 && bytes[1] == 0x49 && bytes[2] == 0x46)
            return "image/gif";
        if (bytes.Length >= 12 && bytes[0] == 0x52 && bytes[1] == 0x49 && bytes[8] == 0x57 && bytes[9] == 0x45)
            return "image/webp";
        return "image/png";
    }
}
