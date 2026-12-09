using Asp.Versioning;
using CollegeManagement.API.DTOs.Chatbot;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/chatbot")]
[EnableCors("AllowFrontend")]
[Produces("application/json")]
[Authorize]
public class ChatbotController : ControllerBase
{
    private readonly IChatbotService _chatbotService;

    public ChatbotController(IChatbotService chatbotService)
    {
        _chatbotService = chatbotService;
    }

    /// <summary>
    /// Returns role-specific chatbot persona, welcome message, and quick-action prompts for the current authenticated user.
    /// </summary>
    [HttpGet("capabilities")]
    public ActionResult<ChatCapabilitiesResponseDto> GetCapabilities()
    {
        var capabilities = _chatbotService.GetCapabilitiesForUser(User);
        return Ok(new { Status = true, Data = capabilities });
    }

    /// <summary>
    /// Processes a user chat message using their verified JWT role and returns a reply plus optional UI control actions.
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

        var result = await _chatbotService.ProcessMessageAsync(request, User, cancellationToken);
        return Ok(new { Status = true, Data = result });
    }
}
