using Asp.Versioning;
using CollegeManagement.API.DTOs.Chatbot;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace CollegeManagement.API.Controllers.V1;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/chatbot")]
[EnableCors("AllowFrontend")]
[Produces("application/json")]
[Authorize]
[EnableRateLimiting("ChatbotUserPolicy")]
public class ChatbotController : ControllerBase
{
    private readonly IChatbotService _chatbotService;

    public ChatbotController(IChatbotService chatbotService)
    {
        _chatbotService = chatbotService;
    }

    /// <summary>
    /// Returns portal-specific assistant persona, welcome message, and quick-action prompts for the authenticated user.
    /// </summary>
    [HttpGet("capabilities")]
    public ActionResult<ChatCapabilitiesResponseDto> GetCapabilities()
    {
        var capabilities = _chatbotService.GetCapabilitiesForUser(User);
        return Ok(new { Status = true, Data = capabilities });
    }

    /// <summary>
    /// Lists persisted chat sessions owned strictly by the authenticated user.
    /// </summary>
    [HttpGet("sessions")]
    public async Task<IActionResult> GetSessions(
        [FromQuery] int limit = 20,
        CancellationToken cancellationToken = default)
    {
        var sessions = await _chatbotService.GetSessionsForUserAsync(User, limit, cancellationToken);
        return Ok(new { Status = true, Data = sessions });
    }

    /// <summary>
    /// Retrieves persisted messages for a specific session owned strictly by the authenticated user.
    /// </summary>
    [HttpGet("history")]
    public async Task<IActionResult> GetHistory(
        [FromQuery] string sessionId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(sessionId) || sessionId.Trim().Length > 64)
        {
            return BadRequest(new { Status = false, Message = "A valid sessionId query parameter is required." });
        }

        var history = await _chatbotService.GetSessionHistoryAsync(sessionId, User, cancellationToken);
        if (history == null)
        {
            return NotFound(new { Status = false, Message = "Chat session not found." });
        }

        return Ok(new { Status = true, Data = history });
    }

    /// <summary>
    /// Processes a user chat message using verified JWT claims and returns an accurate reply plus optional UI actions.
    /// </summary>
    [HttpPost("message")]
    public async Task<IActionResult> SendMessage(
        [FromBody] ChatMessageRequestDto request,
        CancellationToken cancellationToken)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var hasAttachments = request?.Attachments is { Count: > 0 };
        if (request == null || (string.IsNullOrWhiteSpace(request.Message) && !hasAttachments))
        {
            return BadRequest(new { Status = false, Message = "Message cannot be empty." });
        }

        request.Message = (request.Message ?? string.Empty).Trim();
        var result = await _chatbotService.ProcessMessageAsync(request, User, cancellationToken);
        return Ok(new { Status = true, Data = result });
    }
}
