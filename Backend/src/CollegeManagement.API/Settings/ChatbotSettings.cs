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
    public string GeminiModel { get; set; } = "gemini-2.5-flash";
    public string GeminiBaseUrl { get; set; } = "https://generativelanguage.googleapis.com/v1beta";
    public int MaxOutputTokens { get; set; } = 1024;
    public double Temperature { get; set; } = 0.4;
    public int MaxHistoryMessages { get; set; } = 12;
}
