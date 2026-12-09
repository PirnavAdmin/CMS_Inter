using System.ComponentModel.DataAnnotations;

namespace CollegeManagement.API.DTOs.Chatbot;

public class ChatMessageRequestDto
{
    [Required]
    [MaxLength(4000)]
    public string Message { get; set; } = string.Empty;

    public string? SessionId { get; set; }

    public ChatPageContextDto? PageContext { get; set; }

    public List<ChatTurnDto>? History { get; set; }
}

public class ChatPageContextDto
{
    public string? CurrentRoute { get; set; }
    public string? PageTitle { get; set; }
    public string? SubjectName { get; set; }
    public string? TopicTitle { get; set; }
}

public class ChatTurnDto
{
    public string Role { get; set; } = "user"; // "user" or "assistant"
    public string Content { get; set; } = string.Empty;
}

public class ChatMessageResponseDto
{
    public string SessionId { get; set; } = string.Empty;
    public string Reply { get; set; } = string.Empty;
    public string ResolvedRole { get; set; } = string.Empty;
    public bool UsedAiModel { get; set; }
    public List<string> DataSourcesUsed { get; set; } = new();
    public List<ChatActionDto> Actions { get; set; } = new();
    public List<ChatQuickActionDto> Suggestions { get; set; } = new();
}

public class ChatActionDto
{
    public string Type { get; set; } = string.Empty; // e.g., "NAVIGATE", "OPEN_MODAL"
    public Dictionary<string, object?> Payload { get; set; } = new();
}

public class ChatQuickActionDto
{
    public string Label { get; set; } = string.Empty;
    public string Prompt { get; set; } = string.Empty;
}

public class ChatCapabilitiesResponseDto
{
    public string Role { get; set; } = string.Empty;
    public string PersonaTitle { get; set; } = string.Empty;
    public string WelcomeMessage { get; set; } = string.Empty;
    public bool AiConfigured { get; set; }
    public List<ChatQuickActionDto> QuickActions { get; set; } = new();
}
