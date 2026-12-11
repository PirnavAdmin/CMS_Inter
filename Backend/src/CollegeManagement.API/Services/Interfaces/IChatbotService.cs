using System.Security.Claims;
using CollegeManagement.API.DTOs.Chatbot;

namespace CollegeManagement.API.Services.Interfaces;

public interface IChatbotService
{
    Task<ChatMessageResponseDto> ProcessMessageAsync(
        ChatMessageRequestDto request,
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default,
        Func<string, Task>? onChunk = null);

    ChatCapabilitiesResponseDto GetCapabilitiesForUser(ClaimsPrincipal user);

    Task<List<ChatSessionSummaryDto>> GetSessionsForUserAsync(
        ClaimsPrincipal user,
        int limit = 20,
        CancellationToken cancellationToken = default);

    Task<ChatHistoryResponseDto?> GetSessionHistoryAsync(
        string sessionId,
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default);
}
