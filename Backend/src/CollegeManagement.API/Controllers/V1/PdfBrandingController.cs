using System.Threading;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.Services.Exports;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/settings/college-branding")]
[EnableCors("AllowFrontend")]
[Authorize]
[CollegeManagement.API.Filters.RequirePermission("settings")]
[Produces("application/json")]
public class PdfBrandingController : ControllerBase
{
    private readonly IPdfBrandingService _pdfBrandingService;

    public PdfBrandingController(IPdfBrandingService pdfBrandingService)
    {
        _pdfBrandingService = pdfBrandingService;
    }

    /// <summary>
    /// Returns the authoritative registered College Name and College Logo for PDF/print branding.
    /// Non-SuperAdmin callers are strictly scoped to their authenticated tenant/campus ownership.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetCollegeBranding(
        [FromQuery] int? collegeId = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var branding = await _pdfBrandingService.ResolveAsync(collegeId, campusId, ct);
        var logoDataUri = PdfBrandingHeaderHelper.ToLogoDataUri(branding);

        return Ok(new
        {
            success = true,
            status = true,
            data = new
            {
                collegeId = branding.CollegeId,
                collegeName = branding.CollegeName,
                logoUrl = branding.LogoUrl,
                logoDataUri,
                hasLogo = branding.HasLogo
            }
        });
    }
}
