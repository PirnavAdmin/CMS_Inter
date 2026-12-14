namespace CollegeManagement.API.Settings;

/// <summary>
/// Configuration settings for the role-aware AI chatbot.
/// Bind from "ChatbotSettings" in appsettings.json or environment variables.
/// </summary>
public class ChatbotSettings
{
    public const string SectionName = "ChatbotSettings";

    public bool Enabled { get; set; } = true;
    public string Provider { get; set; } = "Gemini";
    public string GeminiApiKey { get; set; } = string.Empty;
    public string GeminiModel { get; set; } = "gemini-3.5-flash-lite";
    public string GeminiImageModel { get; set; } = "imagen-3.0-generate-002";
    public string GeminiBaseUrl { get; set; } = "https://generativelanguage.googleapis.com/v1beta";
    public int MaxOutputTokens { get; set; } = 1024;
    public double Temperature { get; set; } = 0.4;
    public int MaxHistoryMessages { get; set; } = 12;
    public int DailyImageGenerationLimit { get; set; } = 5;

    // External Web Search Provider ("Tavily" or "Brave")
    public string WebSearchProvider { get; set; } = "Tavily";
    public string WebSearchApiKey { get; set; } = string.Empty;
    public int WebSearchTimeoutSeconds { get; set; } = 10;
    public int MaxSearchResults { get; set; } = 5;
}
