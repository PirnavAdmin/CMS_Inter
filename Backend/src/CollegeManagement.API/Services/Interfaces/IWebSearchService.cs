using CollegeManagement.API.DTOs.Chatbot;

namespace CollegeManagement.API.Services.Interfaces;

public record WebSearchResultItem(
    string Title,
    string Url,
    string Source,
    string Snippet,
    string? PublishedDate);

public record WebSearchOutcome(
    bool Configured,
    bool Success,
    string Provider,
    List<WebSearchResultItem> Results,
    string? ErrorMessage = null);

public interface IWebSearchService
{
    bool IsConfigured();
    Task<WebSearchOutcome> SearchAsync(string query, bool newsOnly = false, CancellationToken cancellationToken = default);
    Task<string> FetchWebPageTextAsync(string url, CancellationToken cancellationToken = default);
}
