using System.Collections.Generic;
using System.Threading;
using CollegeManagement.API.DTOs.Certificate;
using CollegeManagement.API.Models.Pdf;

namespace CollegeManagement.API.Services.Interfaces;

public interface ICertificateExportService
{
    byte[] GenerateCertificatePdf(CertificatePreviewResponseDto preview, string? signaturePath = null, PdfCollegeBranding? branding = null);
    byte[] GenerateBulkCertificatesPdf(IReadOnlyList<CertificateResponseDto> certificates, CancellationToken ct = default, PdfCollegeBranding? branding = null);
    byte[] ExportCertificatesCsv(IReadOnlyList<CertificateResponseDto> certificates);
    CertificatePreviewResponseDto BuildPreviewFallback(CertificateResponseDto cert);
}
