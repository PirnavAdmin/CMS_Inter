using System;
using System.IdentityModel.Tokens.Jwt;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Middleware
{
    /// <summary>
    /// Resolves the active college database into ITenantContext for every incoming HTTP / SignalR request
    /// using JWT claims, explicit headers/query params, or Master UserTenantDirectory lookup on login.
    /// </summary>
    public class TenantResolutionMiddleware
    {
        private readonly RequestDelegate _next;
        private readonly ILogger<TenantResolutionMiddleware> _logger;

        public TenantResolutionMiddleware(RequestDelegate next, ILogger<TenantResolutionMiddleware> logger)
        {
            _next = next;
            _logger = logger;
        }

        public async Task InvokeAsync(
            HttpContext context,
            ITenantContext tenantContext,
            ITenantCatalogService catalog)
        {
            var path = context.Request.Path.Value ?? string.Empty;

            if (!catalog.IsMultiTenancyEnabled || IsBypassedStaticPath(path))
            {
                if (!IsBypassedStaticPath(path) && context.User?.Identity?.IsAuthenticated == true && !IsSuperAdminUser(context.User))
                {
                    int? singleDbCollegeId = TryGetClaimInt(context.User, "CollegeId") ?? TryGetClaimInt(context.User, "collegeId");
                    if (singleDbCollegeId.HasValue && singleDbCollegeId.Value > 0 && !await catalog.IsCollegeActiveAsync(singleDbCollegeId.Value, context.RequestAborted))
                    {
                        await WriteForbiddenAsync(context, "Your college account is currently inactive or suspended.");
                        return;
                    }
                }
                await _next(context);
                return;
            }

            if (!await catalog.IsMasterCatalogAvailableAsync(context.RequestAborted))
            {
                await _next(context);
                return;
            }

            var user = context.User;
            if (user?.Identity?.IsAuthenticated == true)
            {
                if (IsSuperAdminUser(user))
                {
                    int? targetCollegeId = TryExtractExplicitCollegeId(context);
                    if (targetCollegeId.HasValue && targetCollegeId.Value > 0 &&
                        !path.StartsWith("/api/v1/super-admin", StringComparison.OrdinalIgnoreCase))
                    {
                        var targetTenant = await catalog.GetTenantByCollegeIdAsync(targetCollegeId.Value, context.RequestAborted);
                        if (targetTenant != null)
                        {
                            tenantContext.SetTenant(targetTenant.CollegeId, targetTenant.CollegeCode, targetTenant.DatabaseName, targetTenant.ConnectionString);
                        }
                    }

                    tenantContext.SetSuperAdmin(targetCollegeId);
                    await _next(context);
                    return;
                }

                int? jwtCollegeId = TryGetClaimInt(user, "CollegeId") ?? TryGetClaimInt(user, "collegeId");
                if (jwtCollegeId.HasValue && jwtCollegeId.Value > 0)
                {
                    var tenant = await catalog.GetTenantByCollegeIdAsync(jwtCollegeId.Value, context.RequestAborted);
                    if (tenant != null)
                    {
                        if (!tenant.IsActive)
                        {
                            await WriteForbiddenAsync(context, "Your college account is currently inactive or suspended.");
                            return;
                        }

                        tenantContext.SetTenant(tenant.CollegeId, tenant.CollegeCode, tenant.DatabaseName, tenant.ConnectionString);
                    }
                    else if (!await catalog.IsCollegeActiveAsync(jwtCollegeId.Value, context.RequestAborted))
                    {
                        await WriteForbiddenAsync(context, "Your college account is currently inactive or suspended.");
                        return;
                    }
                    else if (!catalog.AllowDefaultFallback)
                    {
                        await WriteForbiddenAsync(context, "College tenant database is not provisioned.");
                        return;
                    }
                }
                else if (!catalog.AllowDefaultFallback)
                {
                    await WriteForbiddenAsync(context, "College tenant context is missing from authentication token.");
                    return;
                }

                await _next(context);
                return;
            }

            // Anonymous / Pre-authentication resolution
            var explicitCode = context.Request.Headers["X-College-Code"].FirstOrDefault()
                            ?? context.Request.Query["collegeCode"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(explicitCode))
            {
                var byCode = await catalog.GetTenantByCodeAsync(explicitCode, context.RequestAborted);
                if (byCode != null)
                {
                    if (!byCode.IsActive)
                    {
                        await WriteForbiddenAsync(context, "This college account is currently inactive.");
                        return;
                    }
                    tenantContext.SetTenant(byCode.CollegeId, byCode.CollegeCode, byCode.DatabaseName, byCode.ConnectionString);
                    await _next(context);
                    return;
                }
            }

            int? explicitCollegeId = TryExtractExplicitCollegeId(context);
            if (explicitCollegeId.HasValue && explicitCollegeId.Value > 0)
            {
                var byId = await catalog.GetTenantByCollegeIdAsync(explicitCollegeId.Value, context.RequestAborted);
                if (byId != null)
                {
                    if (!byId.IsActive)
                    {
                        await WriteForbiddenAsync(context, "This college account is currently inactive.");
                        return;
                    }
                    tenantContext.SetTenant(byId.CollegeId, byId.CollegeCode, byId.DatabaseName, byId.ConnectionString);
                    await _next(context);
                    return;
                }
            }

            if (path.StartsWith("/api/auth/refresh", StringComparison.OrdinalIgnoreCase))
            {
                await TryResolveFromRefreshRequestAsync(context, tenantContext, catalog);
                await _next(context);
                return;
            }

            if (IsAnonymousAuthLookupPath(path) && HttpMethods.IsPost(context.Request.Method))
            {
                bool blocked = await TryResolveFromAuthBodyAsync(context, tenantContext, catalog);
                if (blocked) return;
            }

            await _next(context);
        }

        private static bool IsBypassedStaticPath(string path)
        {
            return path.StartsWith("/swagger", StringComparison.OrdinalIgnoreCase)
                || path.StartsWith("/uploads", StringComparison.OrdinalIgnoreCase)
                || path.StartsWith("/health", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/", StringComparison.Ordinal);
        }

        private static bool IsAnonymousAuthLookupPath(string path)
        {
            return path.Equals("/api/auth/login", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/auth/forgot-password", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/auth/verify-otp", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/auth/reset-password", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/auth/register", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/admin/login", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/admin/forgot-password", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/admin/verify-otp", StringComparison.OrdinalIgnoreCase)
                || path.Equals("/api/admin/reset-password", StringComparison.OrdinalIgnoreCase);
        }

        private static bool IsSuperAdminUser(ClaimsPrincipal user)
        {
            return user.IsInRole("Super Admin")
                || user.IsInRole("SuperAdmin")
                || user.HasClaim(c => (c.Type == ClaimTypes.Role || c.Type == "role")
                    && (string.Equals(c.Value, "Super Admin", StringComparison.OrdinalIgnoreCase)
                     || string.Equals(c.Value, "SuperAdmin", StringComparison.OrdinalIgnoreCase)));
        }

        private static int? TryGetClaimInt(ClaimsPrincipal user, string claimType)
        {
            var val = user.FindFirst(claimType)?.Value;
            return int.TryParse(val, out int id) && id > 0 ? id : null;
        }

        private static int? TryExtractExplicitCollegeId(HttpContext context)
        {
            var raw = context.Request.Headers["X-College-Id"].FirstOrDefault()
                   ?? context.Request.Headers["X-Tenant-Id"].FirstOrDefault()
                   ?? context.Request.Query["collegeId"].FirstOrDefault();

            return int.TryParse(raw, out int id) && id > 0 ? id : null;
        }

        private async Task<bool> TryResolveFromAuthBodyAsync(
            HttpContext context,
            ITenantContext tenantContext,
            ITenantCatalogService catalog)
        {
            var body = await ReadBufferedJsonBodyAsync(context);
            if (string.IsNullOrWhiteSpace(body)) return false;

            try
            {
                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;

                if (TryGetJsonPropertyCaseInsensitive(root, "collegeCode", out var codeEl) &&
                    codeEl.ValueKind == JsonValueKind.String)
                {
                    var code = codeEl.GetString();
                    if (!string.IsNullOrWhiteSpace(code))
                    {
                        var byCode = await catalog.GetTenantByCodeAsync(code, context.RequestAborted);
                        if (byCode != null)
                        {
                            tenantContext.SetTenant(byCode.CollegeId, byCode.CollegeCode, byCode.DatabaseName, byCode.ConnectionString);
                            return false;
                        }
                    }
                }

                if (TryGetJsonPropertyCaseInsensitive(root, "collegeId", out var idEl) &&
                    idEl.ValueKind == JsonValueKind.Number && idEl.TryGetInt32(out int bodyCollegeId) && bodyCollegeId > 0)
                {
                    var byId = await catalog.GetTenantByCollegeIdAsync(bodyCollegeId, context.RequestAborted);
                    if (byId != null)
                    {
                        tenantContext.SetTenant(byId.CollegeId, byId.CollegeCode, byId.DatabaseName, byId.ConnectionString);
                        return false;
                    }
                }

                string? identifier = null;
                foreach (var propName in new[] { "emailOrMobile", "email", "username", "identifier" })
                {
                    if (TryGetJsonPropertyCaseInsensitive(root, propName, out var el) && el.ValueKind == JsonValueKind.String)
                    {
                        var candidate = el.GetString()?.Trim();
                        if (!string.IsNullOrWhiteSpace(candidate))
                        {
                            identifier = candidate;
                            break;
                        }
                    }
                }

                if (string.IsNullOrWhiteSpace(identifier)) return false;

                var matches = await catalog.LookupUserTenantsAsync(identifier, context.RequestAborted);
                if (matches.Count == 0)
                {
                    matches = await catalog.DiscoverAndSyncUserTenantsAsync(identifier, context.RequestAborted);
                }
                if (matches.Count == 0) return false;

                if (matches.Any(m => m.IsSuperAdmin))
                {
                    tenantContext.SetSuperAdmin();
                    return false;
                }

                var distinctCollegeIds = matches
                    .Select(m => m.CollegeId)
                    .Where(id => id > 0)
                    .Distinct()
                    .ToList();

                if (distinctCollegeIds.Count == 1)
                {
                    var tenant = await catalog.GetTenantByCollegeIdAsync(distinctCollegeIds[0], context.RequestAborted);
                    if (tenant != null)
                    {
                        tenantContext.SetTenant(tenant.CollegeId, tenant.CollegeCode, tenant.DatabaseName, tenant.ConnectionString);
                    }
                }
                else if (distinctCollegeIds.Count > 1)
                {
                    _logger.LogWarning("Ambiguous multi-tenant login identifier '{Identifier}' matched {Count} colleges.", identifier, distinctCollegeIds.Count);
                    context.Response.StatusCode = StatusCodes.Status409Conflict;
                    context.Response.ContentType = "application/json";
                    await context.Response.WriteAsync(JsonSerializer.Serialize(new
                    {
                        Status = false,
                        Message = "Multiple colleges matched this ID. Please sign in using your registered email address."
                    }));
                    return true;
                }
            }
            catch (JsonException)
            {
                // Let MVC model validation handle malformed JSON
            }

            return false;
        }

        private async Task TryResolveFromRefreshRequestAsync(
            HttpContext context,
            ITenantContext tenantContext,
            ITenantCatalogService catalog)
        {
            string? token = context.Request.Headers["Authorization"].FirstOrDefault();
            if (string.IsNullOrWhiteSpace(token) && HttpMethods.IsPost(context.Request.Method))
            {
                var body = await ReadBufferedJsonBodyAsync(context);
                if (!string.IsNullOrWhiteSpace(body))
                {
                    try
                    {
                        using var doc = JsonDocument.Parse(body);
                        if (TryGetJsonPropertyCaseInsensitive(doc.RootElement, "token", out var el) && el.ValueKind == JsonValueKind.String)
                        {
                            token = el.GetString();
                        }
                    }
                    catch (JsonException) { }
                }
            }

            if (string.IsNullOrWhiteSpace(token)) return;
            if (token.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                token = token.Substring("Bearer ".Length).Trim();
            }

            try
            {
                var handler = new JwtSecurityTokenHandler();
                if (!handler.CanReadToken(token)) return;
                var jwt = handler.ReadJwtToken(token);
                var collegeClaim = jwt.Claims.FirstOrDefault(c => c.Type == "CollegeId" || c.Type == "collegeId")?.Value;
                if (int.TryParse(collegeClaim, out int collegeId) && collegeId > 0)
                {
                    var tenant = await catalog.GetTenantByCollegeIdAsync(collegeId, context.RequestAborted);
                    if (tenant != null)
                    {
                        tenantContext.SetTenant(tenant.CollegeId, tenant.CollegeCode, tenant.DatabaseName, tenant.ConnectionString);
                    }
                }
            }
            catch
            {
                // Ignore invalid token here; AuthService will reject cleanly
            }
        }

        private static async Task<string?> ReadBufferedJsonBodyAsync(HttpContext context)
        {
            if (context.Request.ContentLength is > 65536) return null;
            if (context.Request.ContentType == null ||
                !context.Request.ContentType.Contains("application/json", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            context.Request.EnableBuffering();
            using var reader = new StreamReader(context.Request.Body, Encoding.UTF8, detectEncodingFromByteOrderMarks: false, leaveOpen: true);
            var body = await reader.ReadToEndAsync();
            context.Request.Body.Position = 0;
            return body;
        }

        private static bool TryGetJsonPropertyCaseInsensitive(JsonElement element, string name, out JsonElement value)
        {
            if (element.ValueKind == JsonValueKind.Object)
            {
                foreach (var prop in element.EnumerateObject())
                {
                    if (string.Equals(prop.Name, name, StringComparison.OrdinalIgnoreCase))
                    {
                        value = prop.Value;
                        return true;
                    }
                }
            }
            value = default;
            return false;
        }

        private static async Task WriteForbiddenAsync(HttpContext context, string message)
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            context.Response.ContentType = "application/json";
            await context.Response.WriteAsync(JsonSerializer.Serialize(new
            {
                Status = false,
                Message = message
            }));
        }
    }
}
