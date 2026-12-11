using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Chatbot;

[Table("ChatSessions")]
public class ChatSession
{
    [Key]
    public int ChatSessionId { get; set; }

    [Required]
    [MaxLength(64)]
    public string SessionKey { get; set; } = string.Empty;

    [Required]
    public int UserId { get; set; }

    public int? CollegeId { get; set; }

    [MaxLength(50)]
    public string ResolvedRole { get; set; } = "User";

    [MaxLength(160)]
    public string Title { get; set; } = "New Conversation";

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime LastMessageAt { get; set; } = DateTime.UtcNow;

    public bool IsActive { get; set; } = true;

    public bool IsPinned { get; set; } = false;

    public DateTime? PinnedAt { get; set; }

    public ICollection<ChatMessage> Messages { get; set; } = new List<ChatMessage>();
}
