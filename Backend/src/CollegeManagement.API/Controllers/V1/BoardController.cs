using CollegeManagement.API.DTOs.Realtime;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Board.Requests;
using CollegeManagement.API.DTOs.Board.Responses;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;
using System.Security.Claims;
using Dapper;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Controllers.V1
{
    /// <summary>
    /// API controller for academic Board module endpoints, handling routing and REST conventions.
    /// </summary>
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/boards")]
    [Authorize]
    [CollegeManagement.API.Filters.RequirePermission("board-academic-year")]
    [Produces("application/json")]
    public class BoardController : ControllerBase
    {
        private readonly IBoardService _boardService;
        private readonly ILogger<BoardController> _logger;
        private readonly AppDbContext _db;
        private readonly IJwtTokenHelper _jwtTokenHelper;
        private readonly IRealtimeEventService? _realtimeEventService;

        /// <summary>
        /// Initializes a new instance of the <see cref="BoardController"/> class.
        /// </summary>
        /// <param name="boardService">The board service dependency.</param>
        /// <param name="logger">The controller logger dependency.</param>
        /// <param name="db">The database context.</param>
        /// <param name="jwtTokenHelper">The JWT token helper.</param>
        /// <param name="realtimeEventService">Optional real-time event publisher service.</param>
        public BoardController(
            IBoardService boardService,
            ILogger<BoardController> logger,
            AppDbContext db,
            IJwtTokenHelper jwtTokenHelper,
            IRealtimeEventService? realtimeEventService = null)
        {
            _boardService = boardService;
            _logger = logger;
            _db = db;
            _jwtTokenHelper = jwtTokenHelper;
            _realtimeEventService = realtimeEventService;
        }

        private void PublishBoardChange(string action, int? campusId = null, string? entityId = null)
        {
            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Boards",
                    Action = action,
                    CampusId = campusId,
                    EntityId = entityId
                });
            }
        }

        private async Task<HashSet<int>?> GetTenantOwnedBoardIdsAsync()
        {
            if (User?.Identity?.IsAuthenticated != true) return null;
            var role = _jwtTokenHelper.GetRole(User);
            if (User.IsInRole("Super Admin") || string.Equals(role, "Super Admin", System.StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            var collegeId = _jwtTokenHelper.GetCollegeId(User);
            if (!collegeId.HasValue || collegeId.Value <= 1)
            {
                return null;
            }

            var conn = _db.Database.GetDbConnection();
            if (conn.State != ConnectionState.Open)
            {
                await conn.OpenAsync();
            }

            var boardIds = await conn.QueryAsync<int>(
                @"SELECT DISTINCT cb.BoardId
                  FROM CampusBoards cb
                  INNER JOIN Campuses c ON cb.CampusId = c.CampusId
                  WHERE c.CollegeId = @CollegeId AND cb.IsActive = 1 AND c.IsActive = 1
                  UNION
                  SELECT DISTINCT b.BoardId
                  FROM Boards b
                  WHERE b.CollegeId = @CollegeId;",
                new { CollegeId = collegeId.Value });

            return new HashSet<int>(boardIds);
        }

        /// <summary>
        /// Searches academic boards based on criteria.
        /// </summary>
        /// <param name="request">The search filter and pagination criteria.</param>
        /// <returns>A paged result of matching academic boards.</returns>
        /// <response code="200">Boards searched successfully.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet]
        [CollegeManagement.API.Filters.BypassPermission]
        [ProducesResponseType(typeof(PagedResult<BoardListResponse>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<PagedResult<BoardListResponse>>> SearchBoards([FromQuery] BoardSearchRequest request)
        {
            _logger.LogInformation("Searching boards with criteria.");
            var ownedBoards = await GetTenantOwnedBoardIdsAsync();
            if (ownedBoards != null && ownedBoards.Count == 0)
            {
                return Ok(new PagedResult<BoardListResponse>
                {
                    Items = new List<BoardListResponse>(),
                    TotalCount = 0,
                    PageNumber = request.PageNumber,
                    PageSize = request.PageSize
                });
            }

            if (ownedBoards != null)
            {
                int pageNumber = request.PageNumber <= 0 ? 1 : request.PageNumber;
                int pageSize = request.PageSize <= 0 ? 10 : request.PageSize;
                request.PageNumber = 1;
                request.PageSize = 100;
                var allResults = await _boardService.SearchBoardsAsync(request);
                var filteredAll = allResults.Items.Where(b => ownedBoards.Contains(b.BoardId)).ToList();
                var pagedItems = filteredAll
                    .Skip((pageNumber - 1) * pageSize)
                    .Take(pageSize)
                    .ToList();

                return Ok(new PagedResult<BoardListResponse>
                {
                    Items = pagedItems,
                    TotalCount = filteredAll.Count,
                    PageNumber = pageNumber,
                    PageSize = pageSize
                });
            }

            var results = await _boardService.SearchBoardsAsync(request);
            return Ok(results);
        }

        /// <summary>
        /// Retrieves all active academic boards.
        /// </summary>
        /// <returns>A list of active academic boards.</returns>
        /// <response code="200">Active boards retrieved successfully.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("active")]
        [CollegeManagement.API.Filters.BypassPermission]
        [ProducesResponseType(typeof(IEnumerable<BoardListResponse>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<IEnumerable<BoardListResponse>>> GetActiveBoards()
        {
            _logger.LogInformation("Retrieving all active boards.");
            var ownedBoards = await GetTenantOwnedBoardIdsAsync();
            if (ownedBoards != null && ownedBoards.Count == 0)
            {
                return Ok(new List<BoardListResponse>());
            }

            var searchRequest = new BoardSearchRequest
            {
                Status = true,
                PageNumber = 1,
                PageSize = 100
            };
            var results = await _boardService.SearchBoardsAsync(searchRequest);
            var items = ownedBoards != null
                ? results.Items.Where(b => ownedBoards.Contains(b.BoardId)).ToList()
                : results.Items;
            return Ok(items);
        }

        /// <summary>
        /// Retrieves an academic board details by its identifier.
        /// </summary>
        /// <param name="boardId">The unique identifier of the board.</param>
        /// <returns>The detailed board information.</returns>
        /// <response code="200">Board retrieved successfully.</response>
        /// <response code="404">Board not found.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("{boardId:int}")]
        [CollegeManagement.API.Filters.BypassPermission]
        [ProducesResponseType(typeof(BoardResponse), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<BoardResponse>> GetBoardById(int boardId)
        {
            _logger.LogInformation("Retrieving board with ID: {BoardId}", boardId);
            var ownedBoards = await GetTenantOwnedBoardIdsAsync();
            if (ownedBoards != null && !ownedBoards.Contains(boardId))
            {
                return NotFound();
            }

            var board = await _boardService.GetBoardByIdAsync(boardId);
            if (board == null)
            {
                return NotFound();
            }
            return Ok(board);
        }

        /// <summary>
        /// Creates a new academic board.
        /// </summary>
        /// <param name="request">The board information parameters.</param>
        /// <returns>The newly created board.</returns>
        /// <response code="201">Board created successfully.</response>
        /// <response code="400">Invalid board creation data.</response>
        /// <response code="409">Board code conflict occurred.</response>
        /// <response code="500">Internal server error.</response>
        [HttpPost]
        [ProducesResponseType(typeof(BoardResponse), StatusCodes.Status201Created)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<BoardResponse>> CreateBoard([FromBody] CreateBoardRequest request)
        {
            _logger.LogInformation("Creating board with code: {BoardCode}", request.BoardCode);
            var userName = User.FindFirst(ClaimTypes.Name)?.Value ?? "System";
            var collegeId = _jwtTokenHelper.GetCollegeId(User);
            int? campusId = null;
            if (int.TryParse(User.FindFirst("CampusId")?.Value, out var cid) && cid > 0)
            {
                campusId = cid;
            }
            else if (Request.Headers.TryGetValue("X-Campus-Id", out var hVal) && int.TryParse(hVal.FirstOrDefault(), out var hCid) && hCid > 0)
            {
                campusId = hCid;
            }
            var createdBoard = await _boardService.CreateBoardAsync(request, userName, collegeId, campusId);
            PublishBoardChange("Created", campusId, createdBoard.BoardId.ToString());
            return CreatedAtAction(
                nameof(GetBoardById),
                new
                {
                    version = HttpContext.GetRequestedApiVersion()?.ToString(),
                    boardId = createdBoard.BoardId
                },
                createdBoard);
        }

        /// <summary>
        /// Updates an existing academic board.
        /// </summary>
        /// <param name="boardId">The unique identifier of the board to update.</param>
        /// <param name="request">The updated board configuration values.</param>
        /// <returns>The updated board details.</returns>
        /// <response code="200">Board updated successfully.</response>
        /// <response code="400">Invalid board update data.</response>
        /// <response code="404">Board not found.</response>
        /// <response code="500">Internal server error.</response>
        [HttpPut("{boardId:int}")]
        [ProducesResponseType(typeof(BoardResponse), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<BoardResponse>> UpdateBoard(int boardId, [FromBody] UpdateBoardRequest request)
        {
            _logger.LogInformation("Updating board with ID: {BoardId}", boardId);
            var userName = User.FindFirst(ClaimTypes.Name)?.Value ?? "System";
            var updatedBoard = await _boardService.UpdateBoardAsync(boardId, request, userName);
            PublishBoardChange("Updated", entityId: boardId.ToString());
            return Ok(updatedBoard);
        }

        /// <summary>
        /// Soft deletes a specific academic board.
        /// </summary>
        /// <param name="boardId">The unique identifier of the board.</param>
        /// <param name="rowVersion">The expected row version of the board.</param>
        /// <returns>No content if successful.</returns>
        /// <response code="204">Board soft deleted successfully.</response>
        /// <response code="404">Board not found.</response>
        /// <response code="409">Board concurrency conflict.</response>
        /// <response code="500">Internal server error.</response>
        [HttpDelete("{boardId:int}")]
        [ProducesResponseType(StatusCodes.Status204NoContent)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<IActionResult> DeleteBoard(int boardId, [FromQuery] uint rowVersion)
        {
            _logger.LogInformation("Deleting board with ID: {BoardId} using RowVersion: {RowVersion}", boardId, rowVersion);
            await _boardService.DeleteBoardAsync(boardId, rowVersion);
            PublishBoardChange("Deleted", entityId: boardId.ToString());
            return NoContent();
        }

        /// <summary>
        /// Changes the active status of an academic board.
        /// </summary>
        /// <param name="boardId">The unique identifier of the board.</param>
        /// <param name="request">The target status update details.</param>
        /// <returns>Ok if successful.</returns>
        /// <response code="200">Board status changed successfully.</response>
        /// <response code="400">Invalid status configuration data.</response>
        /// <response code="404">Board not found.</response>
        /// <response code="409">Board concurrency conflict.</response>
        /// <response code="500">Internal server error.</response>
        [HttpPatch("{boardId:int}/status")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<IActionResult> ChangeStatus(int boardId, [FromBody] ChangeBoardStatusRequest request)
        {
            _logger.LogInformation("Changing status of board ID: {BoardId}", boardId);
            var userName = User.FindFirst(ClaimTypes.Name)?.Value ?? "System";
            await _boardService.ChangeBoardStatusAsync(boardId, request, userName);
            return Ok();
        }

        /// <summary>
        /// Retrieves high-level analytics summary metrics for the Board module.
        /// </summary>
        /// <returns>The board dashboard summary metrics.</returns>
        /// <response code="200">Summary metrics retrieved successfully.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("summary")]
        [ProducesResponseType(typeof(BoardSummaryResponse), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<BoardSummaryResponse>> GetSummary()
        {
            _logger.LogInformation("Retrieving board dashboard summary.");
            var summary = await _boardService.GetDashboardSummaryAsync();
            return Ok(summary);
        }

        /// <summary>
        /// Exports the filtered boards as a CSV file.
        /// </summary>
        /// <param name="request">The export filters.</param>
        /// <returns>The generated CSV file download.</returns>
        /// <response code="200">CSV file downloaded successfully.</response>
        /// <response code="400">Invalid filter parameters.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("export/csv")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<IActionResult> ExportToCsv([FromQuery] BoardExportRequest request)
        {
            _logger.LogInformation("Exporting boards to CSV format.");
            var userName = User.FindFirst(ClaimTypes.Name)?.Value ?? "System";
            var fileBytes = await _boardService.ExportToCsvAsync(request, userName);
            var fileName = $"boards-{DateTime.UtcNow:yyyyMMdd-HHmmss}.csv";
            return File(fileBytes, "text/csv", fileName);
        }

        /// <summary>
        /// Exports the filtered boards as an Excel workbook.
        /// </summary>
        /// <param name="request">The export filters.</param>
        /// <returns>The generated Excel file download.</returns>
        /// <response code="200">Excel file downloaded successfully.</response>
        /// <response code="400">Invalid filter parameters.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("export/excel")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<IActionResult> ExportToExcel([FromQuery] BoardExportRequest request)
        {
            _logger.LogInformation("Exporting boards to Excel format.");
            var userName = User.FindFirst(ClaimTypes.Name)?.Value ?? "System";
            var fileBytes = await _boardService.ExportToExcelAsync(request, userName);
            var fileName = $"boards-{DateTime.UtcNow:yyyyMMdd-HHmmss}.xlsx";
            const string excelMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            return File(fileBytes, excelMime, fileName);
        }

        /// <summary>
        /// Exports the filtered boards as a PDF report.
        /// </summary>
        /// <param name="request">The export filters.</param>
        /// <returns>The generated PDF file download.</returns>
        /// <response code="200">PDF file downloaded successfully.</response>
        /// <response code="400">Invalid filter parameters.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("export/pdf")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<IActionResult> ExportToPdf([FromQuery] BoardExportRequest request)
        {
            _logger.LogInformation("Exporting boards to PDF format.");
            var userName = User.FindFirst(ClaimTypes.Name)?.Value ?? "System";
            var fileBytes = await _boardService.ExportToPdfAsync(request, userName);
            var fileName = $"boards-{DateTime.UtcNow:yyyyMMdd-HHmmss}.pdf";
            return File(fileBytes, "application/pdf", fileName);
        }

        /// <summary>
        /// Retrieves active countries for board association.
        /// </summary>
        /// <returns>A list of active countries.</returns>
        /// <response code="200">Countries retrieved successfully.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("countries")]
        [ProducesResponseType(typeof(IEnumerable<CountryResponse>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<IEnumerable<CountryResponse>>> GetCountries()
        {
            var countries = await _boardService.GetCountriesAsync();
            return Ok(countries);
        }

        /// <summary>
        /// Retrieves all static master data (Countries, Academic Patterns, Academic Levels, Grading Systems) for the Add/Edit Board screen.
        /// </summary>
        /// <returns>The aggregated master data.</returns>
        /// <response code="200">Form data retrieved successfully.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("form-data")]
        [ProducesResponseType(typeof(BoardFormDataResponse), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<BoardFormDataResponse>> GetFormData()
        {
            _logger.LogInformation("Retrieving board form data.");
            var formData = await _boardService.GetFormDataAsync();
            return Ok(formData);
        }

        /// <summary>
        /// Retrieves active states filtered by country identifier.
        /// </summary>
        /// <param name="countryId">The country identifier to filter states.</param>
        /// <returns>A list of states.</returns>
        /// <response code="200">States retrieved successfully.</response>
        /// <response code="400">Invalid country identifier.</response>
        /// <response code="404">Country or states not found.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("states/{countryId:int}")]
        [ProducesResponseType(typeof(IEnumerable<StateResponse>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<IEnumerable<StateResponse>>> GetStates(int countryId)
        {
            if (countryId <= 0)
            {
                throw new Exceptions.ValidationException("Country ID must be greater than 0.");
            }
            var states = await _boardService.GetStatesAsync(countryId);
            return Ok(states);
        }

        /// <summary>
        /// Retrieves active academic levels, optionally filtered by boardId.
        /// </summary>
        /// <param name="boardId">Optional BoardId filter.</param>
        /// <param name="boardIdRoute">Optional BoardId from route.</param>
        /// <returns>A list of academic levels.</returns>
        /// <response code="200">Academic levels retrieved successfully.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("academic-levels")]
        [HttpGet("{boardId:int}/academic-levels")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(IEnumerable<AcademicLevelResponse>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<IEnumerable<AcademicLevelResponse>>> GetAcademicLevels([FromQuery] int? boardId = null, [FromRoute(Name = "boardId")] int? boardIdRoute = null)
        {
            int? filterBoardId = boardIdRoute ?? boardId;
            var levels = await _boardService.GetAcademicLevelsAsync(filterBoardId);
            return Ok(levels);
        }

        /// <summary>
        /// Retrieves active grading systems.
        /// </summary>
        /// <returns>A list of grading systems.</returns>
        /// <response code="200">Grading systems retrieved successfully.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("grading-systems")]
        [ProducesResponseType(typeof(IEnumerable<GradingSystemResponse>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<IEnumerable<GradingSystemResponse>>> GetGradingSystems()
        {
            var systems = await _boardService.GetGradingSystemsAsync();
            return Ok(systems);
        }

        /// <summary>
        /// Validates board code availability.
        /// </summary>
        /// <param name="request">The validation parameter details.</param>
        /// <returns>The validation response status.</returns>
        /// <response code="200">Validation completed successfully.</response>
        /// <response code="400">Invalid validation request parameter values.</response>
        /// <response code="500">Internal server error.</response>
        [HttpPost("validate-board-code")]
        [ProducesResponseType(typeof(ValidateBoardCodeResponse), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<ValidateBoardCodeResponse>> ValidateBoardCode([FromBody] ValidateBoardCodeRequest request)
        {
            var collegeId = _jwtTokenHelper.GetCollegeId(User);
            var result = await _boardService.ValidateBoardCodeAsync(request, collegeId);
            return Ok(result);
        }

        /// <summary>
        /// Retrieves the change log history of audit logs for a specific Board.
        /// </summary>
        /// <param name="boardId">The Board identifier.</param>
        /// <param name="pageNumber">The page number for pagination (starts at 1).</param>
        /// <param name="pageSize">The number of records per page (1 to 100).</param>
        /// <returns>A paginated list of board audit entries.</returns>
        /// <response code="200">History retrieved successfully.</response>
        /// <response code="400">Invalid validation parameters.</response>
        /// <response code="404">Board not found.</response>
        /// <response code="500">Internal server error.</response>
        [HttpGet("{boardId:int}/history")]
        [ProducesResponseType(typeof(PagedResult<BoardHistoryResponse>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<PagedResult<BoardHistoryResponse>>> GetBoardHistory(
            int boardId,
            [FromQuery] int pageNumber = 1,
            [FromQuery] int pageSize = 10)
        {
            _logger.LogInformation("Retrieving history for board ID: {BoardId}", boardId);
            var history = await _boardService.GetBoardHistoryAsync(boardId, pageNumber, pageSize);
            return Ok(history);
        }
    }
}