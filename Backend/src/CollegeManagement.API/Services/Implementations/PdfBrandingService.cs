using System;
using System.Collections.Generic;
using System.Data;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Claims;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Models.Pdf;
using CollegeManagement.API.Services.Interfaces;
using Dapper;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using MySqlConnector;

namespace CollegeManagement.API.Services.Implementations;

public sealed class PdfBrandingService : IPdfBrandingService
{
    private const int MaxLogoBytes = 5 * 1024 * 1024; // 5 MB safety cap
    private static readonly Regex DataUriRegex = new(
        @"^data:(?<mime>[a-zA-Z0-9.+/-]+)(?:;charset=[^;,]+)?(?:(?<base64>;base64))?,(?<data>[\s\S]+)$",
        RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private readonly DatabaseContext _dbContext;
    private readonly ITenantContext _tenantContext;
    private readonly ITenantCatalogService _tenantCatalog;
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly IWebHostEnvironment _env;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;
    private readonly ILogger<PdfBrandingService> _logger;

    public PdfBrandingService(
        DatabaseContext dbContext,
        ITenantContext tenantContext,
        ITenantCatalogService tenantCatalog,
        IHttpContextAccessor httpContextAccessor,
        IWebHostEnvironment env,
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        ILogger<PdfBrandingService> logger)
    {
        _dbContext = dbContext;
        _tenantContext = tenantContext;
        _tenantCatalog = tenantCatalog;
        _httpContextAccessor = httpContextAccessor;
        _env = env;
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _logger = logger;
    }

    public async Task<PdfCollegeBranding> ResolveAsync(
        int? collegeId = null,
        int? campusId = null,
        CancellationToken cancellationToken = default)
    {
        var user = _httpContextAccessor.HttpContext?.User;
        bool isSuperAdmin = IsSuperAdminUser(user);
        int? authenticatedCollegeId = GetAuthenticatedCollegeId(user, isSuperAdmin);

        if (!isSuperAdmin && collegeId.HasValue && collegeId.Value > 0 &&
            authenticatedCollegeId.HasValue && authenticatedCollegeId.Value > 0 &&
            collegeId.Value != authenticatedCollegeId.Value)
        {
            throw new ForbiddenException("Cross-tenant PDF export is not permitted.");
        }

        int? effectiveCollegeId = null;

        if (campusId == 999999999)
        {
            campusId = null;
        }

        if (!isSuperAdmin)
        {
            if (campusId.HasValue && campusId.Value > 0)
            {
                using var conn = _dbContext.CreateConnection();
                var campusCollegeId = await TryGetCampusCollegeIdAsync(conn, campusId.Value, cancellationToken);
                if (campusCollegeId.HasValue && campusCollegeId.Value > 0)
                {
                    if (authenticatedCollegeId.HasValue && authenticatedCollegeId.Value > 0 &&
                        campusCollegeId.Value != authenticatedCollegeId.Value)
                    {
                        throw new ForbiddenException("Cross-tenant campus PDF export is not permitted.");
                    }

                    effectiveCollegeId = authenticatedCollegeId ?? campusCollegeId;
                }
            }

            effectiveCollegeId ??= authenticatedCollegeId ?? (collegeId is > 0 ? collegeId : null);

            if (!effectiveCollegeId.HasValue || effectiveCollegeId.Value <= 0)
            {
                using var conn = _dbContext.CreateConnection();
                effectiveCollegeId = await TryGetSingleActiveCollegeIdAsync(conn, cancellationToken);
            }
        }
        else
        {
            if (collegeId.HasValue && collegeId.Value > 0)
            {
                effectiveCollegeId = collegeId.Value;
            }
            else if (campusId.HasValue && campusId.Value > 0)
            {
                using var conn = _dbContext.CreateConnection();
                effectiveCollegeId = await TryGetCampusCollegeIdAsync(conn, campusId.Value, cancellationToken);
            }

            if (!effectiveCollegeId.HasValue || effectiveCollegeId.Value <= 0)
            {
                effectiveCollegeId = _tenantContext.CollegeId is > 0 ? _tenantContext.CollegeId : null;
            }

            if ((!effectiveCollegeId.HasValue || effectiveCollegeId.Value <= 0) && !_tenantCatalog.IsMultiTenancyEnabled)
            {
                using var conn = _dbContext.CreateConnection();
                effectiveCollegeId = await TryGetSingleActiveCollegeIdAsync(conn, cancellationToken);
            }
        }

        if (!effectiveCollegeId.HasValue || effectiveCollegeId.Value <= 0)
        {
            throw new NotFoundException("Registered college identity could not be resolved for PDF generation.");
        }

        var collegeRow = await QueryAuthoritativeCollegeAsync(effectiveCollegeId.Value, cancellationToken);
        var resolvedName = collegeRow?.CollegeName?.Trim();

        if (string.IsNullOrWhiteSpace(resolvedName))
        {
            throw new NotFoundException($"Registered college name could not be resolved for College ID {effectiveCollegeId.Value}.");
        }

        var logoUrl = string.IsNullOrWhiteSpace(collegeRow?.LogoUrl) ? null : collegeRow!.LogoUrl!.Trim();
        var (logoBytes, logoSvg) = await TryLoadLogoAsync(logoUrl, cancellationToken);

        return new PdfCollegeBranding
        {
            CollegeId = collegeRow!.CollegeId > 0 ? collegeRow.CollegeId : effectiveCollegeId.Value,
            CollegeName = resolvedName,
            LogoUrl = logoUrl,
            LogoBytes = logoBytes,
            LogoSvg = logoSvg
        };
    }

    private async Task<CollegeRow?> QueryAuthoritativeCollegeAsync(int targetCollegeId, CancellationToken ct)
    {
        const string sqlById = @"
            SELECT CollegeId, CollegeName, LogoUrl
            FROM Colleges
            WHERE CollegeId = @CollegeId AND IsDeleted = 0
            LIMIT 1;";

        if (_tenantCatalog.IsMultiTenancyEnabled)
        {
            var tenant = await _tenantCatalog.GetTenantByCollegeIdAsync(targetCollegeId, ct);
            if (tenant != null && !string.IsNullOrWhiteSpace(tenant.ConnectionString))
            {
                await using var tenantConn = new MySqlConnection(tenant.ConnectionString);
                var row = await tenantConn.QueryFirstOrDefaultAsync<CollegeRow>(
                    new CommandDefinition(sqlById, new { CollegeId = targetCollegeId }, cancellationToken: ct));

                if (row != null && !string.IsNullOrWhiteSpace(row.CollegeName))
                {
                    if (string.IsNullOrWhiteSpace(row.LogoUrl))
                    {
                        var masterRow = await QueryDefaultConnectionCollegeAsync(targetCollegeId, ct);
                        if (masterRow != null && !string.IsNullOrWhiteSpace(masterRow.LogoUrl))
                        {
                            row = new CollegeRow
                            {
                                CollegeId = row.CollegeId,
                                CollegeName = row.CollegeName,
                                LogoUrl = masterRow.LogoUrl
                            };
                        }
                    }

                    return row;
                }

                // Fallback inside this specific isolated tenant DB when CollegeId in cloned table differs
                const string tenantSingleSql = @"
                    SELECT CollegeId, CollegeName, LogoUrl
                    FROM Colleges
                    WHERE IsDeleted = 0
                    ORDER BY CASE WHEN Status = 'Active' THEN 0 ELSE 1 END, CollegeId ASC
                    LIMIT 1;";
                var isolatedRow = await tenantConn.QueryFirstOrDefaultAsync<CollegeRow>(
                    new CommandDefinition(tenantSingleSql, cancellationToken: ct));
                if (isolatedRow != null && !string.IsNullOrWhiteSpace(isolatedRow.CollegeName))
                {
                    return isolatedRow;
                }
            }
        }

        using (var activeConn = _dbContext.CreateConnection())
        {
            var activeRow = await activeConn.QueryFirstOrDefaultAsync<CollegeRow>(
                new CommandDefinition(sqlById, new { CollegeId = targetCollegeId }, cancellationToken: ct));
            if (activeRow != null && !string.IsNullOrWhiteSpace(activeRow.CollegeName))
            {
                return activeRow;
            }
        }

        return await QueryDefaultConnectionCollegeAsync(targetCollegeId, ct);
    }

    private async Task<CollegeRow?> QueryDefaultConnectionCollegeAsync(int targetCollegeId, CancellationToken ct)
    {
        var defaultConnStr = _configuration.GetConnectionString("DefaultConnection");
        if (string.IsNullOrWhiteSpace(defaultConnStr))
        {
            return null;
        }

        const string sql = @"
            SELECT CollegeId, CollegeName, LogoUrl
            FROM Colleges
            WHERE CollegeId = @CollegeId AND IsDeleted = 0
            LIMIT 1;";

        await using var conn = new MySqlConnection(defaultConnStr);
        return await conn.QueryFirstOrDefaultAsync<CollegeRow>(
            new CommandDefinition(sql, new { CollegeId = targetCollegeId }, cancellationToken: ct));
    }

    private static async Task<int?> TryGetCampusCollegeIdAsync(IDbConnection conn, int campusId, CancellationToken ct)
    {
        return await conn.QueryFirstOrDefaultAsync<int?>(
            new CommandDefinition(
                "SELECT CollegeId FROM Campuses WHERE CampusId = @CampusId LIMIT 1;",
                new { CampusId = campusId },
                cancellationToken: ct));
    }

    private static async Task<int?> TryGetSingleActiveCollegeIdAsync(IDbConnection conn, CancellationToken ct)
    {
        return await conn.QueryFirstOrDefaultAsync<int?>(
            new CommandDefinition(
                "SELECT CollegeId FROM Colleges WHERE IsDeleted = 0 AND Status = 'Active' ORDER BY CollegeId ASC LIMIT 1;",
                cancellationToken: ct));
    }

    private bool IsSuperAdminUser(ClaimsPrincipal? user)
    {
        if (_tenantContext.IsSuperAdmin)
        {
            return true;
        }

        if (user?.Identity?.IsAuthenticated != true)
        {
            return false;
        }

        return user.IsInRole("Super Admin")
            || user.IsInRole("SuperAdmin")
            || user.Claims.Any(c =>
                (c.Type == ClaimTypes.Role || c.Type == "role") &&
                (string.Equals(c.Value, "Super Admin", StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(c.Value, "SuperAdmin", StringComparison.OrdinalIgnoreCase)));
    }

    private int? GetAuthenticatedCollegeId(ClaimsPrincipal? user, bool isSuperAdmin)
    {
        if (user?.Identity?.IsAuthenticated == true && !isSuperAdmin)
        {
            var claimVal = user.FindFirst("CollegeId")?.Value ?? user.FindFirst("collegeId")?.Value;
            if (int.TryParse(claimVal, out int claimCollegeId) && claimCollegeId > 0)
            {
                return claimCollegeId;
            }
        }

        if (_tenantContext.CollegeId.HasValue && _tenantContext.CollegeId.Value > 0 && !isSuperAdmin)
        {
            return _tenantContext.CollegeId.Value;
        }

        return null;
    }

    private async Task<(byte[]? Bytes, string? Svg)> TryLoadLogoAsync(string? logoUrl, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(logoUrl))
        {
            return (null, null);
        }

        try
        {
            // 1. Inline data URI
            if (logoUrl.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
            {
                return ParseDataUriLogo(logoUrl);
            }

            // 2. Inline raw SVG string
            if (logoUrl.TrimStart().StartsWith("<svg", StringComparison.OrdinalIgnoreCase))
            {
                return IsValidSvg(logoUrl) ? (null, logoUrl) : (null, null);
            }

            // 3. HTTP(S) URL — check if local/same-host path exists first, otherwise fetch safely
            if (Uri.TryCreate(logoUrl, UriKind.Absolute, out var uri) &&
                (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
            {
                var localFromUri = TryResolveLocalFile(uri.AbsolutePath);
                if (localFromUri != null)
                {
                    return await ReadLocalImageFileAsync(localFromUri, ct);
                }

                return await FetchRemoteLogoAsync(uri, ct);
            }

            // 4. Relative filesystem path (e.g., /uploads/colleges/logo.png)
            var localPath = TryResolveLocalFile(logoUrl);
            if (localPath != null)
            {
                return await ReadLocalImageFileAsync(localPath, ct);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to load registered college logo '{LogoUrl}'. Rendering text-only college header.", logoUrl);
        }

        return (null, null);
    }

    private static (byte[]? Bytes, string? Svg) ParseDataUriLogo(string dataUri)
    {
        var match = DataUriRegex.Match(dataUri.Trim());
        if (!match.Success)
        {
            return (null, null);
        }

        var mime = match.Groups["mime"].Value.ToLowerInvariant();
        var isBase64 = match.Groups["base64"].Success;
        var payload = match.Groups["data"].Value.Trim();

        if (!mime.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
        {
            return (null, null);
        }

        if (mime == "image/svg+xml")
        {
            string svgText = isBase64
                ? Encoding.UTF8.GetString(Convert.FromBase64String(payload))
                : Uri.UnescapeDataString(payload);
            return IsValidSvg(svgText) ? (null, svgText) : (null, null);
        }

        if (!isBase64)
        {
            return (null, null);
        }

        byte[] raw = Convert.FromBase64String(payload);
        if (raw.Length == 0 || raw.Length > MaxLogoBytes)
        {
            return (null, null);
        }

        return IsValidRasterImage(raw) ? (raw, null) : (null, null);
    }

    private string? TryResolveLocalFile(string rawPath)
    {
        if (string.IsNullOrWhiteSpace(rawPath))
        {
            return null;
        }

        var clean = rawPath.Split('?', '#')[0].Trim();
        if (clean.StartsWith("~/", StringComparison.Ordinal))
        {
            clean = clean[2..];
        }
        clean = clean.TrimStart('/', '\\').Replace('/', Path.DirectorySeparatorChar);
        if (string.IsNullOrWhiteSpace(clean))
        {
            return null;
        }

        var candidateRoots = new List<string>();
        if (!string.IsNullOrWhiteSpace(_env.WebRootPath))
        {
            candidateRoots.Add(_env.WebRootPath);
        }
        if (!string.IsNullOrWhiteSpace(_env.ContentRootPath))
        {
            candidateRoots.Add(Path.Combine(_env.ContentRootPath, "wwwroot"));
            candidateRoots.Add(_env.ContentRootPath);
        }
        candidateRoots.Add(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "wwwroot"));
        candidateRoots.Add(AppDomain.CurrentDomain.BaseDirectory);

        foreach (var root in candidateRoots.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            if (string.IsNullOrWhiteSpace(root) || !Directory.Exists(root))
            {
                continue;
            }

            string fullRoot = Path.GetFullPath(root);
            if (!fullRoot.EndsWith(Path.DirectorySeparatorChar))
            {
                fullRoot += Path.DirectorySeparatorChar;
            }

            string candidate = Path.GetFullPath(Path.Combine(root, clean));
            if (candidate.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase) && File.Exists(candidate))
            {
                return candidate;
            }
        }

        return null;
    }

    private static async Task<(byte[]? Bytes, string? Svg)> ReadLocalImageFileAsync(string fullPath, CancellationToken ct)
    {
        var info = new FileInfo(fullPath);
        if (!info.Exists || info.Length == 0 || info.Length > MaxLogoBytes)
        {
            return (null, null);
        }

        if (fullPath.EndsWith(".svg", StringComparison.OrdinalIgnoreCase))
        {
            var svg = await File.ReadAllTextAsync(fullPath, ct);
            return IsValidSvg(svg) ? (null, svg) : (null, null);
        }

        var bytes = await File.ReadAllBytesAsync(fullPath, ct);
        return IsValidRasterImage(bytes) ? (bytes, null) : (null, null);
    }

    private async Task<(byte[]? Bytes, string? Svg)> FetchRemoteLogoAsync(Uri uri, CancellationToken ct)
    {
        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(5);

        using var req = new HttpRequestMessage(HttpMethod.Get, uri);
        using var resp = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
        if (!resp.IsSuccessStatusCode)
        {
            return (null, null);
        }

        if (resp.Content.Headers.ContentLength is > MaxLogoBytes)
        {
            return (null, null);
        }

        var contentType = resp.Content.Headers.ContentType?.MediaType ?? string.Empty;
        if (!string.IsNullOrWhiteSpace(contentType) &&
            !contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
        {
            return (null, null);
        }

        var bytes = await resp.Content.ReadAsByteArrayAsync(ct);
        if (bytes.Length == 0 || bytes.Length > MaxLogoBytes)
        {
            return (null, null);
        }

        if (contentType.Equals("image/svg+xml", StringComparison.OrdinalIgnoreCase) ||
            uri.AbsolutePath.EndsWith(".svg", StringComparison.OrdinalIgnoreCase))
        {
            var svgText = Encoding.UTF8.GetString(bytes);
            return IsValidSvg(svgText) ? (null, svgText) : (null, null);
        }

        return IsValidRasterImage(bytes) ? (bytes, null) : (null, null);
    }

    private static bool IsValidSvg(string? text)
    {
        return !string.IsNullOrWhiteSpace(text) &&
               text.Contains("<svg", StringComparison.OrdinalIgnoreCase) &&
               text.Contains("</svg>", StringComparison.OrdinalIgnoreCase);
    }

    private static bool IsValidRasterImage(byte[] bytes)
    {
        if (bytes.Length < 4)
        {
            return false;
        }

        // PNG
        if (bytes.Length >= 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47)
        {
            return true;
        }
        // JPEG
        if (bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
        {
            return true;
        }
        // GIF
        if (bytes[0] == 0x47 && bytes[1] == 0x49 && bytes[2] == 0x46 && bytes[3] == 0x38)
        {
            return true;
        }
        // BMP
        if (bytes[0] == 0x42 && bytes[1] == 0x4D)
        {
            return true;
        }
        // WEBP (RIFF....WEBP)
        if (bytes.Length >= 12 &&
            bytes[0] == 0x52 && bytes[1] == 0x49 && bytes[2] == 0x46 && bytes[3] == 0x46 &&
            bytes[8] == 0x57 && bytes[9] == 0x45 && bytes[10] == 0x42 && bytes[11] == 0x50)
        {
            return true;
        }

        return false;
    }

    private sealed class CollegeRow
    {
        public int CollegeId { get; init; }
        public string? CollegeName { get; init; }
        public string? LogoUrl { get; init; }
    }
}
