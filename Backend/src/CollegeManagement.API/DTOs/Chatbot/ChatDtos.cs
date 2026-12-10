using System.ComponentModel.DataAnnotations;

namespace CollegeManagement.API.DTOs.Chatbot;

public class ChatMessageRequestDto
{
    [MaxLength(4000)]
    public string Message { get; set; } = string.Empty;

    public string? SessionId { get; set; }

    public ChatPageContextDto? PageContext { get; set; }

    public List<ChatTurnDto>? History { get; set; }

    public List<ChatAttachmentDto>? Attachments { get; set; }
}

public class ChatAttachmentDto
{
    [MaxLength(160)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(80)]
    public string ContentType { get; set; } = string.Empty;

    public long SizeBytes { get; set; }

    [MaxLength(12000)]
    public string? TextContent { get; set; }

    [MaxLength(2_200_000)]
    public string? ImageBase64 { get; set; }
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
    public string Type { get; set; } = string.Empty; // e.g., "NAVIGATE", "OPEN_MODAL", "APPLY_FILTER", "CONFIRM_ACTION"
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

public class ChatSessionSummaryDto
{
    public string SessionId { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string ResolvedRole { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime LastMessageAt { get; set; }
    public int MessageCount { get; set; }
}

public class ChatHistoryMessageDto
{
    public long MessageId { get; set; }
    public string Role { get; set; } = "user";
    public string Content { get; set; } = string.Empty;
    public bool UsedAiModel { get; set; }
    public List<string> DataSourcesUsed { get; set; } = new();
    public List<ChatActionDto> Actions { get; set; } = new();
    public DateTime CreatedAt { get; set; }
}

public class ChatHistoryResponseDto
{
    public string SessionId { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public List<ChatHistoryMessageDto> Messages { get; set; } = new();
}
