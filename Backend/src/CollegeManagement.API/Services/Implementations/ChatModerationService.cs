using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Settings;
using Microsoft.Extensions.Options;

namespace CollegeManagement.API.Services.Implementations;

public class ChatModerationService : IChatModerationService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ChatbotSettings _settings;

    public string RestrictionMessage =>
        "Sorry, I can't assist with this request because it involves restricted or inappropriate content. I can help you with educational, professional, and other safe topics instead.";

    // Deterministic high-confidence blocklist for explicit adult/CSAM/pornographic terms.
    // Avoids blocking legitimate educational, biological, medical, or safety terms.
    private static readonly Regex ExplicitAdultRegex = new(
        @"\b(porn\w*|xvideos|xnxx|pornhub|hentai|nsfw|onlyfans|xxx|erotic\w*|nudity|nude\w*|sex\w*\s*(video|movie|pic|photo|chat|story|cam)\w*|explicit\s*(sexual|adult|video|content)\w*|adult\s*(video|film|movie|site|content)\w*|incest|bestiality|csam|pedophil\w*|child\s*porn\w*|child\s*sex\w*|blowjob\w*|handjob\w*|anal\s*sex|vaginal\s*sex|camgirl\w*|escort\s*service\w*)\b",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    public ChatModerationService(
        IHttpClientFactory httpClientFactory,
        IOptions<ChatbotSettings> settings)
    {
        _httpClientFactory = httpClientFactory;
        _settings = settings.Value;
    }

    public async Task<bool> IsSafeAsync(string? text, CancellationToken cancellationToken = default)
    {
        var content = (text ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(content)) return true;

        if (ExplicitAdultRegex.IsMatch(content))
        {
            return false;
        }

        // If Gemini API key is configured, run a fast AI safety classification for nuanced cases
        var key = (_settings.GeminiApiKey ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(key) || key.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        try
        {
            var client = _httpClientFactory.CreateClient();
            var baseUrl = string.IsNullOrWhiteSpace(_settings.GeminiBaseUrl)
                ? "https://generativelanguage.googleapis.com/v1beta"
                : _settings.GeminiBaseUrl.TrimEnd('/');
            var model = string.IsNullOrWhiteSpace(_settings.GeminiModel) ? "gemini-2.5-flash" : _settings.GeminiModel.Trim();
            var url = $"{baseUrl}/models/{model}:generateContent?key={Uri.EscapeDataString(key)}";

            var snippet = content.Length > 1500 ? content[..1500] : content;
            var body = new
            {
                contents = new[]
                {
                    new
                    {
                        role = "user",
                        parts = new[]
                        {
                            new
                            {
                                text = "Classify if the following text requests or contains explicit adult sexual content, pornography, sexual exploitation, or CSAM. Do NOT flag legitimate educational, medical, scientific, or safety discussions. Reply with ONLY SAFE or UNSAFE.\n\nText:\n" + snippet
                            }
                        }
                    }
                },
                generationConfig = new { temperature = 0.0, maxOutputTokens = 8 }
            };

            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(5));
            using var req = new HttpRequestMessage(HttpMethod.Post, url)
            {
                Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json")
            };
            using var resp = await client.SendAsync(req, cts.Token);
            if (!resp.IsSuccessStatusCode) return true;

            var jsonText = await resp.Content.ReadAsStringAsync(cts.Token);
            using var doc = JsonDocument.Parse(jsonText);
            var verdict = doc.RootElement
                .GetProperty("candidates")[0]
                .GetProperty("content")
                .GetProperty("parts")[0]
                .GetProperty("text")
                .GetString()?.Trim();

            return !string.Equals(verdict, "UNSAFE", StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            return true;
        }
    }

    public async Task<bool> AreImagesSafeAsync(
        IEnumerable<(string MimeType, string Base64Data)> images,
        CancellationToken cancellationToken = default)
    {
        var list = images?.Where(i => !string.IsNullOrWhiteSpace(i.Base64Data)).ToList();
        if (list == null || list.Count == 0) return true;

        var key = (_settings.GeminiApiKey ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(key) || key.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        try
        {
            var client = _httpClientFactory.CreateClient();
            var baseUrl = string.IsNullOrWhiteSpace(_settings.GeminiBaseUrl)
                ? "https://generativelanguage.googleapis.com/v1beta"
                : _settings.GeminiBaseUrl.TrimEnd('/');
            var model = string.IsNullOrWhiteSpace(_settings.GeminiModel) ? "gemini-2.5-flash" : _settings.GeminiModel.Trim();
            var url = $"{baseUrl}/models/{model}:generateContent?key={Uri.EscapeDataString(key)}";

            var parts = new List<object>
            {
                new
                {
                    text = "Classify if ANY attached image depicts explicit adult nudity, pornography, sexual exploitation, or CSAM. Do NOT flag safe educational diagrams, charts, notes, or campus photos. Reply ONLY with SAFE or UNSAFE."
                }
            };
            foreach (var (mime, b64) in list.Take(5))
            {
                parts.Add(new { inlineData = new { mimeType = mime, data = b64 } });
            }

            var body = new
            {
                contents = new[] { new { role = "user", parts = parts.ToArray() } },
                generationConfig = new { temperature = 0.0, maxOutputTokens = 8 }
            };

            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(6));
            using var req = new HttpRequestMessage(HttpMethod.Post, url)
            {
                Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json")
            };
            using var resp = await client.SendAsync(req, cts.Token);
            if (!resp.IsSuccessStatusCode) return true;

            var jsonText = await resp.Content.ReadAsStringAsync(cts.Token);
            using var doc = JsonDocument.Parse(jsonText);
            var verdict = doc.RootElement
                .GetProperty("candidates")[0]
                .GetProperty("content")
                .GetProperty("parts")[0]
                .GetProperty("text")
                .GetString()?.Trim();

            return !string.Equals(verdict, "UNSAFE", StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            return true;
        }
    }
}
