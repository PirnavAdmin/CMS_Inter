using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Asp.Versioning;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Dapper;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Campus;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Controllers.V1
{
    /// <summary>
    /// API Controller for Multi-Campus & Branch Management endpoints.
    /// </summary>
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/campuses")]
    [Route("api/v1/campuses")]
    [Authorize]
    [Produces("application/json")]
    public class CampusController : ControllerBase
    {
        private readonly ICampusService _campusService;
        private readonly IJwtTokenHelper _jwtTokenHelper;
        private readonly AppDbContext _db;
        private readonly ILogger<CampusController> _logger;

        private readonly IRealtimeEventService? _realtimeEventService;
        private readonly ITenantSecurityService? _tenantSecurityService;
        private readonly CollegeManagement.API.Repositories.Interfaces.INumberSeriesRepository? _numberSeriesRepository;

        public CampusController(
            ICampusService campusService,
            IJwtTokenHelper jwtTokenHelper,
            AppDbContext db,
            ILogger<CampusController> logger,
            IRealtimeEventService? realtimeEventService = null,
            ITenantSecurityService? tenantSecurityService = null,
            CollegeManagement.API.Repositories.Interfaces.INumberSeriesRepository? numberSeriesRepository = null)
        {
            _campusService = campusService;
            _jwtTokenHelper = jwtTokenHelper;
            _db = db;
            _logger = logger;
            _realtimeEventService = realtimeEventService;
            _tenantSecurityService = tenantSecurityService;
            _numberSeriesRepository = numberSeriesRepository;
        }

        private int? GetScopedCollegeId()
        {
            if (User?.Identity?.IsAuthenticated == true)
            {
                if (User.IsInRole("Super Admin") || string.Equals(_jwtTokenHelper.GetRole(User), "Super Admin", System.StringComparison.OrdinalIgnoreCase))
                    return null;
                var collegeId = _jwtTokenHelper.GetCollegeId(User);
                if (collegeId.HasValue && collegeId.Value > 0) return collegeId.Value;
                var userId = _jwtTokenHelper.GetUserId(User);
                if (userId.HasValue && userId.Value > 0)
                {
                    var conn = _db.Database.GetDbConnection();
                    if (conn.State != System.Data.ConnectionState.Open) conn.Open();
                    var dbColId = Dapper.SqlMapper.QueryFirstOrDefault<int?>(conn, "SELECT CollegeId FROM Users WHERE UserId = @UserId;", new { UserId = userId.Value });
                    if (dbColId.HasValue && dbColId.Value > 0) return dbColId.Value;
                }
            }

            if (Request.Headers.TryGetValue("X-College-Id", out var hCollegeId) &&
                int.TryParse(hCollegeId, out var hId) && hId > 0)
            {
                return hId;
            }
            if (Request.Query.TryGetValue("collegeId", out var qCollegeId) &&
                int.TryParse(qCollegeId, out var qId) && qId > 0)
            {
                return qId;
            }
            return null;
        }

        private async Task<HashSet<int>?> GetOwnedCampusIdsAsync(int? collegeId, CancellationToken ct)
        {
            if (!collegeId.HasValue || collegeId.Value <= 0) return null;
            var conn = _db.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(ct);
            var ids = await conn.QueryAsync<int>(
                "SELECT CampusId FROM Campuses WHERE CollegeId = @CollegeId;",
                new { CollegeId = collegeId.Value });
            return new HashSet<int>(ids);
        }

        /// <summary>
        /// Retrieves all campuses with search and filtering.
        /// </summary>
        [HttpGet]
        [AllowAnonymous]
        [ProducesResponseType(typeof(IEnumerable<CampusDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetCampuses(
            [FromQuery] string? search = null,
            [FromQuery] bool? isActive = null,
            [FromQuery] int? boardId = null,
            CancellationToken cancellationToken = default)
        {
            _logger.LogInformation("Getting campuses (Search: {Search}, IsActive: {IsActive}, BoardId: {BoardId})", search, isActive, boardId);
            var result = await _campusService.GetAllCampusesAsync(search, isActive, boardId, cancellationToken);
            var ownedIds = await GetOwnedCampusIdsAsync(GetScopedCollegeId(), cancellationToken);
            if (ownedIds != null)
            {
                result = result.Where(c => ownedIds.Contains(c.CampusId)).ToList();
            }
            return Ok(result);
        }

        /// <summary>
        /// Retrieves lightweight active campuses for header branch selector dropdown.
        /// </summary>
        [HttpGet("active-header")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(IEnumerable<CampusHeaderDropdownDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetActiveHeaderCampuses(CancellationToken cancellationToken = default)
        {
            var result = await _campusService.GetActiveHeaderCampusesAsync(cancellationToken);
            var ownedIds = await GetOwnedCampusIdsAsync(GetScopedCollegeId(), cancellationToken);
            if (ownedIds != null)
            {
                result = result.Where(c => ownedIds.Contains(c.CampusId)).ToList();
            }
            return Ok(result);
        }

        /// <summary>
        /// Retrieves statistics for the Campus Configuration screen cards.
        /// </summary>
        [HttpGet("stats")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(CampusStatsDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetCampusStats(
            [FromQuery] int? selectedCampusId = null,
            CancellationToken cancellationToken = default)
        {
            var ownedIds = await GetOwnedCampusIdsAsync(GetScopedCollegeId(), cancellationToken);
            if (ownedIds != null)
            {
                var scopedCampuses = (await _campusService.GetAllCampusesAsync(null, null, null, cancellationToken))
                    .Where(c => ownedIds.Contains(c.CampusId))
                    .ToList();
                var active = scopedCampuses.Count(c => c.IsActive);
                var selected = selectedCampusId.HasValue
                    ? scopedCampuses.FirstOrDefault(c => c.CampusId == selectedCampusId.Value)
                    : scopedCampuses.FirstOrDefault(c => c.IsHQ) ?? scopedCampuses.FirstOrDefault();
                return Ok(new CampusStatsDto
                {
                    TotalCampuses = scopedCampuses.Count,
                    ActiveInHeader = active,
                    InactiveBranches = scopedCampuses.Count - active,
                    SelectedBranch = selected
                });
            }

            var stats = await _campusService.GetCampusStatsAsync(selectedCampusId, cancellationToken);
            return Ok(stats);
        }

        /// <summary>
        /// Retrieves single campus details by ID with affiliated boards.
        /// </summary>
        [HttpGet("{id:int}")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(CampusDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetCampusById(int id, CancellationToken cancellationToken = default)
        {
            var ownedIds = await GetOwnedCampusIdsAsync(GetScopedCollegeId(), cancellationToken);
            if (ownedIds != null && !ownedIds.Contains(id)) return Forbid();
            var result = await _campusService.GetCampusByIdAsync(id, cancellationToken);
            return Ok(result);
        }

        /// <summary>
        /// Retrieves boards affiliated with a specific campus branch.
        /// </summary>
        [HttpGet("{id:int}/boards")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(IEnumerable<AffiliatedBoardDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetCampusAffiliatedBoards(int id, CancellationToken cancellationToken = default)
        {
            var ownedIds = await GetOwnedCampusIdsAsync(GetScopedCollegeId(), cancellationToken);
            if (ownedIds != null && !ownedIds.Contains(id)) return Forbid();
            var result = await _campusService.GetAffiliatedBoardsByCampusIdAsync(id, cancellationToken);
            return Ok(result);
        }

        /// <summary>
        /// Creates a new campus branch with affiliated boards.
        /// </summary>
        [HttpPost]
        [Authorize(Roles = "Super Admin,Admin")]
        [ProducesResponseType(typeof(CampusDto), StatusCodes.Status201Created)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> CreateCampus([FromBody] CreateCampusDto dto, CancellationToken cancellationToken = default)
        {
            if (!ModelState.IsValid)
                return BadRequest(ModelState);

            var created = await _campusService.CreateCampusAsync(dto, cancellationToken);
            var scopedCollegeId = GetScopedCollegeId();
            if (scopedCollegeId.HasValue && scopedCollegeId.Value > 0 && created.CampusId > 0)
            {
                var conn = _db.Database.GetDbConnection();
                if (conn.State != System.Data.ConnectionState.Open) await conn.OpenAsync(cancellationToken);
                await conn.ExecuteAsync(
                    "UPDATE Campuses SET CollegeId = @CollegeId WHERE CampusId = @CampusId;",
                    new { CollegeId = scopedCollegeId.Value, CampusId = created.CampusId });
                created.CollegeId = scopedCollegeId.Value;
                _tenantSecurityService?.InvalidateCollegeCampusesCache(scopedCollegeId.Value);
                if (_numberSeriesRepository is CollegeManagement.API.Repositories.Implementations.NumberSeriesRepository nsRepo)
                {
                    await nsRepo.EnsureCollegeSeriesSeededAsync(scopedCollegeId.Value, created.CampusId);
                }
            }
            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Campus", "Created", created.CampusId);
            }
            return CreatedAtAction(nameof(GetCampusById), new { id = created.CampusId }, created);
        }

        /// <summary>
        /// Updates an existing campus branch details and affiliated boards.
        /// </summary>
        [HttpPut("{id:int}")]
        [Authorize(Roles = "Super Admin,Admin")]
        [ProducesResponseType(typeof(CampusDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> UpdateCampus(int id, [FromBody] UpdateCampusDto dto, CancellationToken cancellationToken = default)
        {
            var ownedIds = await GetOwnedCampusIdsAsync(GetScopedCollegeId(), cancellationToken);
            if (ownedIds != null && !ownedIds.Contains(id)) return Forbid();

            if (id != dto.CampusId)
                dto.CampusId = id;

            if (!ModelState.IsValid)
                return BadRequest(ModelState);

            var updated = await _campusService.UpdateCampusAsync(dto, cancellationToken);
            if (GetScopedCollegeId() is int uCid && uCid > 0) _tenantSecurityService?.InvalidateCollegeCampusesCache(uCid);
            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Campus", "Updated", id);
            }
            return Ok(updated);
        }

        /// <summary>
        /// Deletes or soft-deletes a campus branch (if no active students enrolled).
        /// </summary>
        [HttpDelete("{id:int}")]
        [Authorize(Roles = "Super Admin,Admin")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> DeleteCampus(int id, CancellationToken cancellationToken = default)
        {
            var ownedIds = await GetOwnedCampusIdsAsync(GetScopedCollegeId(), cancellationToken);
            if (ownedIds != null && !ownedIds.Contains(id)) return Forbid();
            var success = await _campusService.DeleteCampusAsync(id, cancellationToken);
            if (GetScopedCollegeId() is int dCid && dCid > 0) _tenantSecurityService?.InvalidateCollegeCampusesCache(dCid);
            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Campus", "Deleted", id);
            }
            return Ok(new { success, message = "Campus branch deleted successfully." });
        }

        /// <summary>
        /// Toggles the active status of a campus branch (displays in header selector).
        /// </summary>
        [HttpPatch("{id:int}/toggle-status")]
        [Authorize(Roles = "Super Admin,Admin")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> ToggleCampusStatus(int id, CancellationToken cancellationToken = default)
        {
            var ownedIds = await GetOwnedCampusIdsAsync(GetScopedCollegeId(), cancellationToken);
            if (ownedIds != null && !ownedIds.Contains(id)) return Forbid();
            var success = await _campusService.ToggleCampusStatusAsync(id, cancellationToken);
            if (GetScopedCollegeId() is int tCid && tCid > 0) _tenantSecurityService?.InvalidateCollegeCampusesCache(tCid);
            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Campus", "StatusToggled", id);
            }
            return Ok(new { success, message = "Campus status toggled successfully." });
        }
    }
}
