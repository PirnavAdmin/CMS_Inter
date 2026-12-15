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

    Task<bool> SetSessionPinnedAsync(
        string sessionId,
        bool isPinned,
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default);

    Task<string?> RenameSessionAsync(
        string sessionId,
        string title,
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default);

    Task<bool> DeleteSessionAsync(
        string sessionId,
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default);

    Task<bool> DeleteMessageAsync(
        string sessionId,
        long messageId,
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default);

    Task<ImageQuotaResponseDto> GetImageQuotaAsync(
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default);

    Task<EnhanceImagePromptResponseDto> EnhanceImagePromptAsync(
        string prompt,
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default);

    Task<GenerateImageResponseDto> GenerateImagesAsync(
        GenerateImageRequestDto request,
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default);
}
