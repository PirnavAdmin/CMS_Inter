using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Chatbot;

[Table("ChatMessages")]
public class ChatMessage
{
    [Key]
    public long ChatMessageId { get; set; }

    [Required]
    public int ChatSessionId { get; set; }

    [ForeignKey(nameof(ChatSessionId))]
    public ChatSession? ChatSession { get; set; }

    [Required]
    [MaxLength(20)]
    public string Role { get; set; } = "user"; // "user" | "assistant"

    [Required]
    public string Content { get; set; } = string.Empty;

    public bool UsedAiModel { get; set; }

    public string? DataSourcesJson { get; set; }

    public string? ActionsJson { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
