namespace CollegeManagement.API.Services.Interfaces;

public enum NlpQueryDomain
{
    Greeting = 0,
    CmsAppCommandOrData = 1,
    EducationalAcademicDoubt = 2,
    OffTopicNonEducation = 3,
    UnsafeOrPromptInjection = 4
}

public sealed record NlpClassificationResult(
    NlpQueryDomain Domain,
    string NormalizedQuery,
    IReadOnlyList<string> StemmedTokens,
    double EducationScore,
    double CmsScore,
    double OffTopicScore,
    string? Reason);

public interface IChatbotNlpService
{
    NlpClassificationResult ClassifyQuery(
        string message,
        string? currentRoute,
        IReadOnlyDictionary<string, string> allowedRoutes,
        bool hasConversationContext = false);

    (string Route, string Label)? FindBestMatchingRoute(
        string message,
        IReadOnlyDictionary<string, string> allowedRoutes);

    double ComputeRelevanceScore(
        IReadOnlyList<string> queryTokens,
        string candidateText);

    IReadOnlyList<string> ExtractRelevantSentences(
        string query,
        string documentText,
        int maxSentences = 4);

    string NormalizeSpelling(string text);
}
