using System;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Threading.Tasks;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Repositories.Interfaces;
using System.Linq;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Filters
{
    /// <summary>
    /// Attribute to enforce declarative User -> Role -> Module -> Action authorization.
    /// Returns HTTP 403 Forbidden (not 500) if the user or their role lacks permission.
    /// </summary>
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true, Inherited = true)]
    public class RequirePermissionAttribute : TypeFilterAttribute
    {
        public RequirePermissionAttribute(string module, string action = "auto", string? screenCode = null)
            : base(typeof(RequirePermissionFilter))
        {
            Arguments = new object[] { module, action, screenCode ?? string.Empty };
        }
    }

    /// <summary>
    /// Attribute to bypass RequirePermission authorization checks for specific actions within a protected controller.
    /// </summary>
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false, Inherited = true)]
    public class BypassPermissionAttribute : Attribute
    {
    }

    public class RequirePermissionFilter : IAsyncAuthorizationFilter
    {
        private readonly string _module;
        private readonly string _action;
        private readonly string? _screenCode;
        private readonly IPermissionRepository _permissionRepository;
        private readonly ILogger<RequirePermissionFilter> _logger;
        private readonly IMemoryCache? _memoryCache;

        [Microsoft.Extensions.DependencyInjection.ActivatorUtilitiesConstructor]
        public RequirePermissionFilter(
            string module,
            string action,
            string? screenCode,
            IPermissionRepository permissionRepository,
            ILogger<RequirePermissionFilter> logger,
            IMemoryCache? memoryCache = null)
        {
            _module = module ?? throw new ArgumentNullException(nameof(module));
            _action = string.IsNullOrWhiteSpace(action) ? "auto" : action;
            _screenCode = string.IsNullOrWhiteSpace(screenCode) ? null : screenCode.Trim();
            _permissionRepository = permissionRepository ?? throw new ArgumentNullException(nameof(permissionRepository));
            _logger = logger ?? throw new ArgumentNullException(nameof(logger));
            _memoryCache = memoryCache;
        }

        public RequirePermissionFilter(
            string module,
            string action,
            IPermissionRepository permissionRepository,
            ILogger<RequirePermissionFilter> logger,
            IMemoryCache? memoryCache = null)
            : this(module, action, null, permissionRepository, logger, memoryCache)
        {
        }

        public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
        {
            // AllowAnonymous or BypassPermission check
            if (context.ActionDescriptor.EndpointMetadata.OfType<Microsoft.AspNetCore.Authorization.IAllowAnonymous>().Any()
                || context.ActionDescriptor.EndpointMetadata.OfType<BypassPermissionAttribute>().Any())
            {
                return;
            }

            // 1. Check if user is authenticated
            if (context.HttpContext.User?.Identity?.IsAuthenticated != true)
            {
                context.Result = new ObjectResult(new
                {
                    statusCode = StatusCodes.Status401Unauthorized,
                    success = false,
                    message = "Authentication required to access this resource."
                })
                {
                    StatusCode = StatusCodes.Status401Unauthorized
                };
                return;
            }

            // 2. Unrestricted bypass for platform Super Admin only (aligned with sp_CheckUserModuleAction)
            if (context.HttpContext.User.IsInRole("Super Admin")
                || context.HttpContext.User.IsInRole("SuperAdmin")
                || context.HttpContext.User.HasClaim(c => (c.Type == ClaimTypes.Role || c.Type == "role")
                    && (c.Value == "Super Admin" || c.Value == "SuperAdmin")))
            {
                return;
            }

            // 3. Extract User ID
            var userIdClaim = context.HttpContext.User.FindFirst("UserId")
                           ?? context.HttpContext.User.FindFirst(ClaimTypes.NameIdentifier)
                           ?? context.HttpContext.User.FindFirst(JwtRegisteredClaimNames.Sub)
                           ?? context.HttpContext.User.FindFirst("sub");

            if (userIdClaim == null || !int.TryParse(userIdClaim.Value, out int userId) || userId <= 0)
            {
                context.Result = new ObjectResult(new
                {
                    statusCode = StatusCodes.Status401Unauthorized,
                    success = false,
                    message = "User session does not contain a valid user identifier."
                })
                {
                    StatusCode = StatusCodes.Status401Unauthorized
                };
                return;
            }

            // 4. Resolve action: if "auto", map based on HTTP method and path
            string resolvedAction = _action;
            if (string.IsNullOrWhiteSpace(resolvedAction) || resolvedAction.Equals("auto", StringComparison.OrdinalIgnoreCase))
            {
                var httpMethod = context.HttpContext.Request.Method.ToUpperInvariant();
                var path = context.HttpContext.Request.Path.Value?.ToLowerInvariant() ?? "";

                // Endpoints that use POST for searching/filtering/exporting/readiness are viewing operations;
                // state-transition POST endpoints map to edit rather than create.
                if (httpMethod == "POST" && (path.EndsWith("/search") || path.EndsWith("/filter") || path.EndsWith("/export") || path.EndsWith("/dropdown") || path.EndsWith("/readiness") || path.EndsWith("/preview")))
                {
                    resolvedAction = "view";
                }
                else if (httpMethod == "POST" && (path.EndsWith("/approve") || path.EndsWith("/reject") || path.EndsWith("/verify") || path.EndsWith("/lock") || path.EndsWith("/unlock") || path.EndsWith("/publish") || path.EndsWith("/unpublish") || path.EndsWith("/assign") || path.EndsWith("/remove") || path.EndsWith("/status") || path.EndsWith("/sync")))
                {
                    resolvedAction = "edit";
                }
                else
                {
                    resolvedAction = httpMethod switch
                    {
                        "GET" or "HEAD" => "view",
                        "POST" => "create",
                        "PUT" or "PATCH" => "edit",
                        "DELETE" => "delete",
                        _ => "view"
                    };
                }
            }

            try
            {
                // 5. Verify permission with short-TTL versioned cache: User -> Role -> RoleModules -> Permissions (with User Overrides)
                var collegeIdClaim = context.HttpContext.User.FindFirst("CollegeId") ?? context.HttpContext.User.FindFirst("collegeId");
                int collegeId = int.TryParse(collegeIdClaim?.Value, out int cid) ? cid : 0;
                long permVersion = RbacCacheKeys.GetPermissionVersion(_memoryCache);
                string cacheKey = RbacCacheKeys.PermissionCheck(collegeId, userId, _module, resolvedAction, permVersion, _screenCode);

                bool hasPermission;
                if (_memoryCache != null && _memoryCache.TryGetValue(cacheKey, out bool cachedPermission))
                {
                    hasPermission = cachedPermission;
                }
                else
                {
                    hasPermission = await _permissionRepository.HasModulePermissionAsync(userId, _module, resolvedAction, _screenCode);
                    _memoryCache?.Set(cacheKey, hasPermission, TimeSpan.FromSeconds(60));
                }

                if (!hasPermission)
                {
                    _logger.LogWarning("Forbidden: User {UserId} denied '{Action}' on module '{Module}'.", userId, resolvedAction, _module);
                    context.Result = new ObjectResult(new
                    {
                        statusCode = StatusCodes.Status403Forbidden,
                        success = false,
                        message = $"Access denied. You do not have '{resolvedAction}' permission for module '{_module}'.",
                        module = _module,
                        action = resolvedAction
                    })
                    {
                        StatusCode = StatusCodes.Status403Forbidden
                    };
                    return;
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Database or repository error while checking module permission for user {UserId} on module {Module}.", userId, _module);
                context.Result = new ObjectResult(new
                {
                    statusCode = StatusCodes.Status500InternalServerError,
                    success = false,
                    message = "An error occurred while verifying access permissions."
                })
                {
                    StatusCode = StatusCodes.Status500InternalServerError
                };
            }
        }
    }
}
