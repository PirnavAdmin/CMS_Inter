using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Certificate;
using CollegeManagement.API.Hubs;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.SignalR;

namespace CollegeManagement.API.Services;

public class CertificateService : ICertificateService
{
    private readonly ICertificateRepository _repository;
    private readonly INumberSeriesService _numberSeriesService;
    private readonly ITemplateService _templateService;
    private readonly ICertificateExportService? _exportService;
    private readonly ICertificateDocumentStorageService? _storageService;
    private readonly IFeeService? _feeService;
    private readonly IHubContext<NotificationHub>? _hubContext;
    private readonly IPdfBrandingService? _pdfBrandingService;
    private readonly Microsoft.Extensions.Logging.ILogger<CertificateService>? _logger;

    public CertificateService(
        ICertificateRepository repository, 
        INumberSeriesService numberSeriesService,
        ITemplateService templateService,
        ICertificateExportService? exportService = null,
        ICertificateDocumentStorageService? storageService = null,
        IFeeService? feeService = null,
        IHubContext<NotificationHub>? hubContext = null,
        Microsoft.Extensions.Logging.ILogger<CertificateService>? logger = null,
        IPdfBrandingService? pdfBrandingService = null)
    {
        _repository = repository;
        _numberSeriesService = numberSeriesService;
        _templateService = templateService;
        _exportService = exportService;
        _storageService = storageService;
        _feeService = feeService;
        _hubContext = hubContext;
        _logger = logger;
        _pdfBrandingService = pdfBrandingService;
    }

    private async Task BroadcastCertificateEventAsync(string eventType, int? campusId = null, bool includeStudents = false, CancellationToken ct = default, int? studentId = null, int? collegeId = null)
    {
        if (_hubContext == null) return;
        try
        {
            var groups = new List<string>();
            var handlerRoles = new[] { "admin", "principal", "exam_cell" };

            if (campusId.HasValue && campusId.Value > 0)
            {
                foreach (var role in handlerRoles)
                {
                    groups.Add($"Campus_{campusId.Value}_Role_{role}");
                }
            }
            if (collegeId.HasValue && collegeId.Value > 0)
            {
                foreach (var role in handlerRoles)
                {
                    groups.Add($"College_{collegeId.Value}_Role_{role}");
                }
            }
            else if (!campusId.HasValue || campusId.Value <= 0)
            {
                // Fallback only to College_1 certificate handler topics when campus/college wasn't supplied (never Super Admin or Faculty)
                foreach (var role in handlerRoles)
                {
                    groups.Add($"College_1_Role_{role}");
                }
            }

            if (includeStudents && studentId.HasValue && studentId.Value > 0)
            {
                groups.Add($"Student_{studentId.Value}");
            }

            if (groups.Count > 0)
            {
                await _hubContext.Clients.Groups(groups.Distinct().ToList()).SendAsync("DomainDataChanged", new
                {
                    module = "Certificates",
                    type = eventType,
                    campusId,
                    studentId
                }, ct);
            }
        }
        catch { }
    }

    private static bool HasManualFeeOverride(CertificateResponseDto? cert)
    {
        if (cert == null) return false;
        if (!string.IsNullOrWhiteSpace(cert.FeeExemptionReason)) return true;
        if (string.Equals(cert.FeeClearanceStatus, "Principal Permitted", StringComparison.OrdinalIgnoreCase)) return true;
        if (string.Equals(cert.FeeClearanceStatus, "Exempted", StringComparison.OrdinalIgnoreCase)) return true;
        return !string.IsNullOrWhiteSpace(cert.Remarks)
            && (cert.Remarks.Contains("[Principal Permission Granted:", StringComparison.OrdinalIgnoreCase)
                || cert.Remarks.Contains("[Fee Clearance: Cleared", StringComparison.OrdinalIgnoreCase));
    }

    private async Task EnrichFeeStatusAsync(IEnumerable<CertificateResponseDto> certs, CancellationToken ct)
    {
        if (_feeService == null) return;
        var list = certs?.Where(c => c != null && c.StudentId > 0 && !HasManualFeeOverride(c)).ToList();
        if (list == null || list.Count == 0) return;

        var distinctStudentIds = list.Select(c => c.StudentId).Distinct().ToList();
        var balanceByStudent = new Dictionary<int, decimal>();

        try
        {
            if (distinctStudentIds.Count == 1)
            {
                var singleId = distinctStudentIds[0];
                var single = await _feeService.GetStudentFeeDetailsByStudentAsync(singleId);
                if (single != null)
                {
                    balanceByStudent[singleId] = single.OutstandingBalance;
                }
            }
            else
            {
                var bulkDetails = await _feeService.GetBulkStudentFeeDetailsAsync(distinctStudentIds);
                foreach (var kvp in bulkDetails)
                {
                    if (kvp.Value != null)
                    {
                        balanceByStudent[kvp.Key] = kvp.Value.OutstandingBalance;
                    }
                }
            }
        }
        catch (Exception ex)
        {
            _logger?.LogWarning(ex, "[CertificateService.EnrichFeeStatusAsync] Bulk fee lookup failed for {Count} students", distinctStudentIds.Count);
        }

        foreach (var cert in list)
        {
            if (balanceByStudent.TryGetValue(cert.StudentId, out var due))
            {
                cert.FeeDueAmount = due;
                cert.FeeClearanceStatus = due > 0 ? "Dues Pending" : "Cleared";
            }
        }
    }

    public async Task<IReadOnlyList<CertificateResponseDto>> GetAllAsync(
        string? search = null,
        string? status = null,
        string? certificateType = null,
        int? campusId = null,
        int? boardId = null,
        int? academicYearId = null,
        CancellationToken ct = default)
    {
        var items = await _repository.GetAllAsync(search, status, certificateType, campusId, boardId, academicYearId, ct);
        await EnrichFeeStatusAsync(items, ct);
        return items;
    }

    public async Task<CertificateResponseDto?> GetByIdAsync(
        int id,
        CancellationToken ct = default)
    {
        if (id <= 0) return null;
        var cert = await _repository.GetByIdAsync(id, ct);
        if (cert != null)
        {
            await EnrichFeeStatusAsync(new[] { cert }, ct);
        }
        return cert;
    }

    public async Task<CertificatePreviewResponseDto?> GetPreviewAsync(
        int id,
        CancellationToken ct = default)
    {
        if (id <= 0) return null;
        var preview = await _repository.GetPreviewAsync(id, ct);
        if (preview == null) return null;

        string? admissionNo = null;
        if (preview.DataPayload.TryGetValue("admission_no", out var adm)) admissionNo = adm;
        else if (preview.DataPayload.TryGetValue("AdmissionNo", out var admNo)) admissionNo = admNo;

        int? previewCampusId = preview.DataPayload.TryGetValue("campus_id", out var cidStr) && int.TryParse(cidStr, out var parsedCid) && parsedCid > 0
            ? parsedCid
            : null;
        int? previewCollegeId = preview.DataPayload.TryGetValue("college_id", out var colStr) && int.TryParse(colStr, out var parsedCol) && parsedCol > 0
            ? parsedCol
            : null;

        var renderRequest = new CollegeManagement.API.DTOs.Settings.RenderCertificateTemplateRequestDto
        {
            TemplateCode = preview.TemplateCode,
            AdmissionNo = admissionNo,
            CertificateNo = preview.CertificateNumber,
            IssueDate = preview.IssueDate,
            Purpose = preview.Purpose,
            Remarks = preview.Remarks,
            IssuedBy = preview.IssuedBy,
            Conduct = preview.DataPayload.TryGetValue("conduct_rating", out var cnd) ? cnd : null
        };

        try
        {
            var rendered = await _templateService.RenderTemplateAsync(renderRequest, previewCampusId, ct, previewCollegeId);
            if (rendered != null && !string.IsNullOrWhiteSpace(rendered.RenderedHtml))
            {
                preview.HtmlContent = rendered.RenderedHtml;
                foreach (var kvp in rendered.AppliedPlaceholders)
                {
                    var key = kvp.Key.Trim('{', '}', ' ');
                    if (!string.IsNullOrWhiteSpace(key) && !string.IsNullOrWhiteSpace(kvp.Value))
                    {
                        preview.DataPayload[key] = kvp.Value;
                    }
                }
            }
        }
        catch (Exception ex)
        {
            _logger?.LogWarning(ex, "[CertificateService.GetPreviewAsync] Failed to render template via service: {Message}", ex.Message);
        }

        return preview;
    }

    public async Task<CertificateWorkflowStatsDto> GetWorkflowStatsAsync(
        int? campusId = null,
        CancellationToken ct = default)
    {
        return await _repository.GetWorkflowStatsAsync(campusId, ct);
    }

    public async Task<IReadOnlyList<StudentCertificateDropdownDto>> GetStudentsDropdownAsync(
        int? campusId = null,
        int? boardId = null,
        int? academicYearId = null,
        CancellationToken ct = default)
    {
        return await _repository.GetStudentsDropdownAsync(campusId, boardId, academicYearId, ct);
    }

    public async Task<CertificateResponseDto?> GenerateAsync(
        GenerateCertificateRequestDto request,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        if (string.IsNullOrWhiteSpace(request.AdmissionNo))
            throw new ArgumentException("Admission number is required.");

        if (string.IsNullOrWhiteSpace(request.CertificateType))
            throw new ArgumentException("Certificate type is required.");

        if (string.IsNullOrWhiteSpace(request.Purpose))
            throw new ArgumentException("Purpose is required.");

        var student = await _repository.GetStudentForGenerationAsync(request.AdmissionNo.Trim(), ct);

        if (student == null)
            throw new InvalidOperationException($"Student with AdmissionNo '{request.AdmissionNo}' not found.");

        request.CampusId ??= student.CampusId;
        int? targetCampusId = request.CampusId ?? student.CampusId;
        int? generatedSequenceNumber = null;

        if (string.IsNullOrWhiteSpace(request.CertificateNo))
        {
            var reqDto = new CollegeManagement.API.DTOs.Settings.GenerateNumberSeriesRequestDto
            {
                CampusId = targetCampusId,
                BoardId = student.BoardId,
                Board = student.BoardId?.ToString(),
                AcademicYearId = student.AcademicYearId,
                AcademicYear = student.AcademicYearId?.ToString(),
                Cert = request.CertificateType?.Trim()
            };

            var generatedDto = await _numberSeriesService.GenerateNextNumberAsync("CERTIFICATE_NUMBER", reqDto, targetCampusId);
            if (generatedDto != null && !string.IsNullOrWhiteSpace(generatedDto.GeneratedNumber))
            {
                request.CertificateNo = generatedDto.GeneratedNumber;
                generatedSequenceNumber = generatedDto.SequenceNumber;
            }
            else
            {
                // Pipeline 5: Strict atomic sequence lock. Eliminate silent random GUID fallback.
                throw new InvalidOperationException("Certificate number series 'CERTIFICATE_NUMBER' could not be generated. Please ensure the sequence configuration is initialized.");
            }
        }

        CertificateResponseDto? generatedCert;
        try
        {
            generatedCert = await _repository.GenerateAsync(request, ct);
        }
        catch
        {
            if (generatedSequenceNumber.HasValue)
            {
                try { await _numberSeriesService.RollbackSequenceIfMatchesAsync("CERTIFICATE_NUMBER", generatedSequenceNumber.Value, targetCampusId); } catch { }
            }
            throw;
        }
        if (generatedCert != null)
        {
            // --- Permanent Server-Side Document Generation & File Path Persistence ---
            if (_storageService != null && _exportService != null)
            {
                try
                {
                    var preview = await GetPreviewAsync(generatedCert.CertificateId, ct);
                    if (preview == null)
                    {
                        preview = _exportService.BuildPreviewFallback(generatedCert);
                    }

                    int? certCollegeId = preview.DataPayload.TryGetValue("college_id", out var colStr) && int.TryParse(colStr, out var cid) && cid > 0 ? cid : null;
                    int? certCampusId = generatedCert.CampusId ?? (preview.DataPayload.TryGetValue("campus_id", out var campStr) && int.TryParse(campStr, out var cpid) && cpid > 0 ? cpid : null);
                    var branding = _pdfBrandingService != null
                        ? await _pdfBrandingService.ResolveAsync(certCollegeId, certCampusId, ct)
                        : null;

                    var pdfBytes = _exportService.GenerateCertificatePdf(preview, null, branding);
                    var (relPath, fullPath, size) = await _storageService.SaveCertificateDocumentAsync(
                        generatedCert.CertificateNumber, 
                        pdfBytes, 
                        ct);

                    var generatedBy = "Admin";
                    await _repository.UpdateCertificateFileAsync(
                        generatedCert.CertificateId, 
                        relPath, 
                        $"{generatedCert.CertificateNumber}.pdf", 
                        "application/pdf", 
                        size, 
                        generatedBy, 
                        ct);

                    generatedCert.FilePath = relPath;
                    generatedCert.FileName = $"{generatedCert.CertificateNumber}.pdf";
                    generatedCert.FileType = "application/pdf";
                    generatedCert.FileSize = size;
                    generatedCert.GeneratedBy = generatedBy;
                    generatedCert.GeneratedAt = DateTime.UtcNow;
                }
                catch (Exception ex)
                {
                    _logger?.LogError(ex, "[CertificateService.GenerateAsync] Failed to render and save permanent certificate document for {CertNo}: {Message}", 
                        generatedCert.CertificateNumber, ex.Message);
                }
            }

            if (_feeService != null && student.StudentId > 0)
            {
                try
                {
                    var feeDetails = await _feeService.GetStudentFeeDetailsByStudentAsync(student.StudentId);
                    if (feeDetails != null)
                    {
                        var due = feeDetails.OutstandingBalance;
                        var clearanceStatus = due > 0 ? "Dues Pending" : "Cleared";
                        generatedCert.FeeClearanceStatus = clearanceStatus;
                        generatedCert.FeeDueAmount = due;
                        await _repository.UpdateFeeClearanceAsync(generatedCert.CertificateId, new CertificateFeeClearanceRequestDto
                        {
                            Status = clearanceStatus,
                            DueAmount = due,
                            ClearedBy = "Fee System Verification"
                        }, ct);
                    }
                }
                catch (Exception ex)
                {
                    _logger?.LogWarning(ex, "[CertificateService.GenerateAsync] Could not fetch student fee details for student {StudentId}", student.StudentId);
                }
            }

            await BroadcastCertificateEventAsync("NEW_CERTIFICATE_REQUEST", request.CampusId, false, ct);
        }
        return generatedCert;
    }

    public async Task<CertificateResponseDto?> GenerateAsync(
        GenerateCertificateDto request,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        return await _repository.GenerateAsync(request, ct);
    }

    public async Task<CertificateResponseDto?> GenerateAsync(
        string certificateType,
        GenerateCertificateRequestDto request,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        request.CertificateType = !string.IsNullOrWhiteSpace(certificateType) 
            ? certificateType 
            : request.CertificateType;

        return await GenerateAsync(request, ct);
    }

    public async Task<CertificateResponseDto?> UpdateByAdmissionNoAsync(
        UpdateCertificateDto request,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        return await _repository.UpdateByAdmissionNoAsync(request, ct);
    }

    public async Task<IReadOnlyList<CertificateResponseDto>> GetHistoryAsync(
        string? admissionNo,
        CancellationToken ct = default)
    {
        var items = await _repository.GetHistoryAsync(admissionNo, ct);
        await EnrichFeeStatusAsync(items, ct);
        return items;
    }

    public async Task<CertificateResponseDto?> VerifyAsync(
        string certificateNo,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(certificateNo))
            throw new ArgumentException("Certificate number is required.");

        return await _repository.VerifyAsync(certificateNo.Trim(), ct);
    }

    public async Task<PublicCertificateVerificationDto?> VerifyPublicAsync(
        string certificateNo,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(certificateNo))
            throw new ArgumentException("Certificate number is required.");

        var cert = await _repository.VerifyAsync(certificateNo.Trim(), ct);
        if (cert == null) return null;

        string maskedName = MaskStudentName(cert.StudentName);
        var issueDate = cert.IssueDate != default ? cert.IssueDate : DateTime.UtcNow;

        // Deterministic verification hash (SHA256 of certificateNo + issueDate + type)
        using var sha = System.Security.Cryptography.SHA256.Create();
        var hashBytes = sha.ComputeHash(System.Text.Encoding.UTF8.GetBytes($"{cert.CertificateNumber}:{issueDate:yyyy-MM-dd}:{cert.CertificateType}"));
        var verificationHash = Convert.ToHexString(hashBytes)[..16];

        return new PublicCertificateVerificationDto
        {
            CertificateNumber = cert.CertificateNumber,
            StudentNameMasked = maskedName,
            CertificateType = cert.CertificateType,
            IssueDate = issueDate,
            IssuingInstitution = !string.IsNullOrWhiteSpace(cert.BoardName) ? cert.BoardName : "College Management System",
            ValidityStatus = string.Equals(cert.Status, "Cancelled", StringComparison.OrdinalIgnoreCase) ? "Cancelled" : "Valid",
            VerificationHash = verificationHash
        };
    }

    private static string MaskStudentName(string? fullName)
    {
        if (string.IsNullOrWhiteSpace(fullName)) return "****";
        var parts = fullName.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var maskedParts = parts.Select(p =>
        {
            if (p.Length <= 2) return p[0] + "*";
            return p[0] + new string('*', Math.Max(1, p.Length - 2)) + p[^1];
        });
        return string.Join(" ", maskedParts);
    }

    public async Task<CertificateResponseDto?> ReissueAsync(
        ReissueCertificateDto request,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        return await _repository.ReissueAsync(request, ct);
    }

    public async Task<bool> MoveStatusAsync(
        int id,
        string status,
        string? issuedBy = null,
        CancellationToken ct = default)
    {
        if (id <= 0 || string.IsNullOrWhiteSpace(status))
            return false;

        if (status.Equals("Issued", StringComparison.OrdinalIgnoreCase))
        {
            var cert = await GetByIdAsync(id, ct);
            if (cert != null && !HasManualFeeOverride(cert) && cert.FeeDueAmount.GetValueOrDefault() > 0)
            {
                throw new InvalidOperationException($"Cannot issue certificate {cert.CertificateNumber}. Student {cert.StudentName} (Admission No: {cert.AdmissionNo}) has pending fee dues of ₹{cert.FeeDueAmount.GetValueOrDefault():N2}. Fee clearance or Principal Permission is required.");
            }
        }

        var existingCert = await _repository.GetByIdAsync(id, ct);
        var moveResult = await _repository.MoveStatusAsync(id, status, issuedBy, ct);
        if (moveResult)
        {
            await BroadcastCertificateEventAsync(
                "CERTIFICATE_STATUS_UPDATED",
                existingCert?.CampusId,
                true,
                ct,
                existingCert?.StudentId);
        }
        return moveResult;
    }

    public async Task<int> BulkReviewAsync(
        string reviewedBy,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var count = await _repository.BulkReviewAsync(reviewedBy, campusId, ct);
        if (count > 0)
        {
            await BroadcastCertificateEventAsync("CERTIFICATE_STATUS_UPDATED", campusId, true, ct);
        }
        return count;
    }

    public async Task<int> BulkApproveAsync(
        string approvedBy,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var count = await _repository.BulkApproveAsync(approvedBy, campusId, ct);
        if (count > 0)
        {
            await BroadcastCertificateEventAsync("CERTIFICATE_STATUS_UPDATED", campusId, true, ct);
        }
        return count;
    }

    public async Task<int> BulkIssueAsync(
        string issuedBy,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var approvedCerts = await GetAllAsync(status: "Approved", campusId: campusId, ct: ct);
        if (approvedCerts.Count == 0)
        {
            return 0;
        }

        int issuedCount = 0;
        var blocked = new List<CertificateResponseDto>();

        foreach (var cert in approvedCerts)
        {
            if (ct.IsCancellationRequested) break;
            if (!HasManualFeeOverride(cert) && cert.FeeDueAmount.GetValueOrDefault() > 0)
            {
                blocked.Add(cert);
                continue;
            }

            if (await _repository.MoveStatusAsync(cert.CertificateId, "Issued", issuedBy, ct))
            {
                issuedCount++;
            }
        }

        if (issuedCount > 0)
        {
            await BroadcastCertificateEventAsync("CERTIFICATE_STATUS_UPDATED", campusId, true, ct);
        }
        else if (blocked.Count > 0)
        {
            var first = blocked[0];
            throw new InvalidOperationException(
                $"Cannot bulk issue {blocked.Count} approved certificate(s) due to pending fee dues (e.g., {first.StudentName} owes ₹{first.FeeDueAmount.GetValueOrDefault():N2}). Fee clearance or Principal Permission is required before issuing.");
        }

        return issuedCount;
    }

    public async Task<bool> UpdateFeeClearanceAsync(
        int id,
        CertificateFeeClearanceRequestDto request,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        return await _repository.UpdateFeeClearanceAsync(id, request, ct);
    }

    public async Task<bool> GrantFeeExemptionAsync(
        int id,
        CertificateFeeClearanceRequestDto request,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        return await _repository.GrantFeeExemptionAsync(id, request, ct);
    }

    public async Task<IReadOnlyList<CertificateResponseDto>> BulkGenerateAsync(
        BulkGenerateCertificateRequestDto request,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.AdmissionNos == null || !request.AdmissionNos.Any())
            return new List<CertificateResponseDto>();

        var results = new List<CertificateResponseDto>();
        Exception? lastError = null;
        int? firstCampusId = null;

        foreach (var admissionNo in request.AdmissionNos
            .Where(a => !string.IsNullOrWhiteSpace(a))
            .Select(a => a.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase))
        {
            if (ct.IsCancellationRequested) break;

            var singleReq = new GenerateCertificateRequestDto
            {
                AdmissionNo = admissionNo,
                CertificateType = request.CertificateType,
                Purpose = request.Purpose,
                RequestDate = request.RequestDate ?? DateTime.UtcNow,
                Remarks = request.Remarks
            };

            try
            {
                var created = await GenerateAsync(singleReq, ct);
                if (created != null)
                {
                    firstCampusId ??= created.CampusId;
                    results.Add(created);
                }
            }
            catch (Exception ex)
            {
                lastError = ex;
                _logger?.LogError(ex, "[CertificateService.BulkGenerateAsync] Error for {AdmissionNo}: {Message}", admissionNo, ex.Message);
            }
        }

        if (results.Count == 0 && lastError != null)
        {
            throw lastError;
        }

        if (results.Count > 0)
        {
            await BroadcastCertificateEventAsync("NEW_CERTIFICATE_REQUEST", firstCampusId, false, ct);
        }

        return results;
    }

    public async Task<IReadOnlyList<BulkEligibleStudentDto>> GetBulkEligibleStudentsAsync(
        int? academicYearId,
        int? boardId,
        int? groupId,
        int? sectionId,
        string? search,
        int? campusId = null,
        CancellationToken ct = default)
    {
        return await _repository.GetBulkEligibleStudentsAsync(academicYearId, boardId, groupId, sectionId, search, campusId, ct);
    }

    public async Task<bool> CancelAsync(
        int id,
        CancellationToken ct = default)
    {
        if (id <= 0) return false;
        return await _repository.CancelAsync(id, ct);
    }

    public async Task<bool> DeleteAsync(
        int id,
        CancellationToken ct = default)
    {
        if (id <= 0) return false;
        return await _repository.DeleteAsync(id, ct);
    }

    // =========================================================================
    // GET OR GENERATE DOCUMENT (Retrieves from Server Storage or Self-Heals)
    // =========================================================================
    public async Task<(byte[] content, string fileName, string contentType)> GetOrGenerateDocumentAsync(
        int id,
        CancellationToken ct = default)
    {
        if (id <= 0) throw new ArgumentException("Invalid certificate ID", nameof(id));

        var cert = await _repository.GetByIdAsync(id, ct);
        if (cert == null) throw new KeyNotFoundException($"Certificate #{id} not found.");

        var fileName = !string.IsNullOrWhiteSpace(cert.FileName) 
            ? cert.FileName 
            : $"{cert.CertificateNumber}.pdf";

        // 1. If physical file exists on permanent server storage, stream directly
        if (_storageService != null && !string.IsNullOrWhiteSpace(cert.FilePath) && _storageService.DocumentExists(cert.FilePath))
        {
            var bytes = await _storageService.GetCertificateDocumentAsync(cert.FilePath, ct);
            if (bytes != null && bytes.Length > 0)
            {
                return (bytes, fileName, cert.FileType ?? "application/pdf");
            }
        }

        // 2. Self-Healing: Generate PDF, persist to storage, and update database record
        if (_exportService == null)
        {
            throw new InvalidOperationException("Certificate export service is not available.");
        }

        var preview = await GetPreviewAsync(id, ct);
        if (preview == null)
        {
            preview = _exportService.BuildPreviewFallback(cert);
        }

        int? certCollegeId = preview.DataPayload.TryGetValue("college_id", out var colStr) && int.TryParse(colStr, out var cid) && cid > 0 ? cid : null;
        int? certCampusId = cert.CampusId ?? (preview.DataPayload.TryGetValue("campus_id", out var campStr) && int.TryParse(campStr, out var cpid) && cpid > 0 ? cpid : null);
        var branding = _pdfBrandingService != null
            ? await _pdfBrandingService.ResolveAsync(certCollegeId, certCampusId, ct)
            : null;

        var generatedBytes = _exportService.GenerateCertificatePdf(preview, null, branding);

        if (_storageService != null)
        {
            try
            {
                var (relPath, fullPath, size) = await _storageService.SaveCertificateDocumentAsync(
                    cert.CertificateNumber, 
                    generatedBytes, 
                    ct);

                await _repository.UpdateCertificateFileAsync(
                    cert.CertificateId, 
                    relPath, 
                    fileName, 
                    "application/pdf", 
                    size, 
                    cert.GeneratedBy ?? "Admin", 
                    ct);
            }
            catch (Exception ex)
            {
                _logger?.LogError(ex, "[CertificateService.GetOrGenerateDocumentAsync] Error saving document to storage for #{CertId}: {Message}", id, ex.Message);
            }
        }

        return (generatedBytes, fileName, "application/pdf");
    }
}
