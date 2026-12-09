using System.Security.Claims;
using CollegeManagement.API.DTOs.Chatbot;

namespace CollegeManagement.API.Services.Interfaces;

public interface IChatbotService
{
    Task<ChatMessageResponseDto> ProcessMessageAsync(
        ChatMessageRequestDto request,
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default);

    ChatCapabilitiesResponseDto GetCapabilitiesForUser(ClaimsPrincipal user);
}
