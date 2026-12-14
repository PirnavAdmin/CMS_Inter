using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Models.Pdf;

namespace CollegeManagement.API.Services.Interfaces;

/// <summary>
/// Centralized service for resolving dynamic, tenant-isolated registered College Name and Logo for PDFs.
/// </summary>
public interface IPdfBrandingService
{
    /// <summary>
    /// Resolves authoritative college branding from the authenticated tenant context and/or record ownership.
    /// Rejects cross-tenant access and fails cleanly if the College Name cannot be resolved.
    /// </summary>
    Task<PdfCollegeBranding> ResolveAsync(int? collegeId = null, int? campusId = null, CancellationToken cancellationToken = default);
}
