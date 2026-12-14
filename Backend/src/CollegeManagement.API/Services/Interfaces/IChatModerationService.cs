namespace CollegeManagement.API.Services.Interfaces;

public interface IChatModerationService
{
    string RestrictionMessage { get; }
    Task<bool> IsSafeAsync(string? text, CancellationToken cancellationToken = default);
    Task<bool> AreImagesSafeAsync(IEnumerable<(string MimeType, string Base64Data)> images, CancellationToken cancellationToken = default);
}
