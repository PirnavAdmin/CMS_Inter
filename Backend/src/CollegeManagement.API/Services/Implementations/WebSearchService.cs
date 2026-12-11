using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Settings;
using Microsoft.Extensions.Options;

namespace CollegeManagement.API.Services.Implementations;

public class WebSearchService : IWebSearchService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ChatbotSettings _settings;
    private readonly ILogger<WebSearchService> _logger;

    private static readonly Regex HtmlTagRegex = new("<[^>]+>", RegexOptions.Compiled);
    private static readonly Regex ScriptStyleRegex = new("<(script|style|noscript)[^>]*>[\\s\\S]*?</\\1>", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Regex WhitespaceRegex = new("\\s+", RegexOptions.Compiled);

    public WebSearchService(
        IHttpClientFactory httpClientFactory,
        IOptions<ChatbotSettings> settings,
        ILogger<WebSearchService> logger)
    {
        _httpClientFactory = httpClientFactory;
        _settings = settings.Value;
        _logger = logger;
    }

    public bool IsConfigured()
    {
        var key = (_settings.WebSearchApiKey ?? string.Empty).Trim();
        return !string.IsNullOrWhiteSpace(key)
               && !key.StartsWith("YOUR_", StringComparison.OrdinalIgnoreCase);
    }

    public async Task<WebSearchOutcome> SearchAsync(
        string query,
        bool newsOnly = false,
        CancellationToken cancellationToken = default)
    {
        var provider = string.IsNullOrWhiteSpace(_settings.WebSearchProvider)
            ? "Tavily"
            : _settings.WebSearchProvider.Trim();

        if (!IsConfigured())
        {
            return new WebSearchOutcome(
                Configured: false,
                Success: false,
                Provider: provider,
                Results: new List<WebSearchResultItem>(),
                ErrorMessage: "Web Search API key (ChatbotSettings:WebSearchApiKey) is not configured.");
        }

        var cleanedQuery = (query ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(cleanedQuery))
        {
            return new WebSearchOutcome(true, false, provider, new List<WebSearchResultItem>(), "Search query cannot be empty.");
        }

        var timeoutSec = Math.Clamp(_settings.WebSearchTimeoutSeconds, 3, 25);
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        cts.CancelAfter(TimeSpan.FromSeconds(timeoutSec));

        try
        {
            if (provider.Equals("Brave", StringComparison.OrdinalIgnoreCase))
            {
                return await SearchBraveAsync(cleanedQuery, newsOnly, cts.Token);
            }

            return await SearchTavilyAsync(cleanedQuery, newsOnly, cts.Token);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Web search failed for provider {Provider}.", provider);
            return new WebSearchOutcome(true, false, provider, new List<WebSearchResultItem>(), "Web search request timed out or failed.");
        }
    }

    private async Task<WebSearchOutcome> SearchTavilyAsync(string query, bool newsOnly, CancellationToken ct)
    {
        var client = _httpClientFactory.CreateClient();
        var maxResults = Math.Clamp(_settings.MaxSearchResults, 1, 8);
        var payload = new
        {
            api_key = _settings.WebSearchApiKey.Trim(),
            query,
            topic = newsOnly ? "news" : "general",
            search_depth = "advanced",
            max_results = maxResults,
            include_answer = false,
            include_raw_content = false
        };

        using var req = new HttpRequestMessage(HttpMethod.Post, "https://api.tavily.com/search")
        {
            Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json")
        };

        using var resp = await client.SendAsync(req, ct);
        var jsonText = await resp.Content.ReadAsStringAsync(ct);
        if (!resp.IsSuccessStatusCode)
        {
            return new WebSearchOutcome(true, false, "Tavily", new List<WebSearchResultItem>(), $"Tavily search returned {(int)resp.StatusCode}.");
        }

        var list = new List<WebSearchResultItem>();
        using var doc = JsonDocument.Parse(jsonText);
        if (doc.RootElement.TryGetProperty("results", out var results) && results.ValueKind == JsonValueKind.Array)
        {
            foreach (var r in results.EnumerateArray())
            {
                var url = r.TryGetProperty("url", out var u) ? u.GetString() ?? "" : "";
                var title = r.TryGetProperty("title", out var t) ? t.GetString() ?? url : url;
                var content = r.TryGetProperty("content", out var c) ? c.GetString() ?? "" : "";
                var pubDate = r.TryGetProperty("published_date", out var p) ? p.GetString() : null;
                var host = Uri.TryCreate(url, UriKind.Absolute, out var uri) ? uri.Host : "web";
                if (!string.IsNullOrWhiteSpace(url))
                {
                    list.Add(new WebSearchResultItem(title, url, host, content, pubDate));
                }
            }
        }

        return new WebSearchOutcome(true, true, "Tavily", list);
    }

    private async Task<WebSearchOutcome> SearchBraveAsync(string query, bool newsOnly, CancellationToken ct)
    {
        var client = _httpClientFactory.CreateClient();
        var maxResults = Math.Clamp(_settings.MaxSearchResults, 1, 8);
        var endpoint = newsOnly
            ? $"https://api.search.brave.com/res/v1/news/search?q={Uri.EscapeDataString(query)}&count={maxResults}"
            : $"https://api.search.brave.com/res/v1/web/search?q={Uri.EscapeDataString(query)}&count={maxResults}";

        using var req = new HttpRequestMessage(HttpMethod.Get, endpoint);
        req.Headers.Add("X-Subscription-Token", _settings.WebSearchApiKey.Trim());
        req.Headers.Add("Accept", "application/json");

        using var resp = await client.SendAsync(req, ct);
        var jsonText = await resp.Content.ReadAsStringAsync(ct);
        if (!resp.IsSuccessStatusCode)
        {
            return new WebSearchOutcome(true, false, "Brave", new List<WebSearchResultItem>(), $"Brave search returned {(int)resp.StatusCode}.");
        }

        var list = new List<WebSearchResultItem>();
        using var doc = JsonDocument.Parse(jsonText);
        JsonElement resultsArray = default;
        if (newsOnly && doc.RootElement.TryGetProperty("results", out var newsArr))
        {
            resultsArray = newsArr;
        }
        else if (doc.RootElement.TryGetProperty("web", out var webObj) && webObj.TryGetProperty("results", out var webArr))
        {
            resultsArray = webArr;
        }

        if (resultsArray.ValueKind == JsonValueKind.Array)
        {
            foreach (var r in resultsArray.EnumerateArray())
            {
                var url = r.TryGetProperty("url", out var u) ? u.GetString() ?? "" : "";
                var title = r.TryGetProperty("title", out var t) ? t.GetString() ?? url : url;
                var desc = r.TryGetProperty("description", out var d) ? d.GetString() ?? "" : "";
                var pubDate = r.TryGetProperty("age", out var a) ? a.GetString() : null;
                var host = Uri.TryCreate(url, UriKind.Absolute, out var uri) ? uri.Host : "web";
                if (!string.IsNullOrWhiteSpace(url))
                {
                    list.Add(new WebSearchResultItem(title, url, host, desc, pubDate));
                }
            }
        }

        return new WebSearchOutcome(true, true, "Brave", list);
    }

    public async Task<string> FetchWebPageTextAsync(string url, CancellationToken cancellationToken = default)
    {
        if (!Uri.TryCreate((url ?? string.Empty).Trim(), UriKind.Absolute, out var uri) ||
            uri.Scheme != Uri.UriSchemeHttps)
        {
            return "Only public HTTPS URLs can be fetched.";
        }

        if (uri.IsLoopback || uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase))
        {
            return "Access to internal or loopback addresses is blocked.";
        }

        try
        {
            var addresses = await Dns.GetHostAddressesAsync(uri.Host, cancellationToken);
            foreach (var ip in addresses)
            {
                if (IPAddress.IsLoopback(ip) || IsPrivateOrLinkLocal(ip))
                {
                    return "Access to private network addresses is blocked.";
                }
            }

            var client = _httpClientFactory.CreateClient();
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(8));
            using var req = new HttpRequestMessage(HttpMethod.Get, uri);
            req.Headers.UserAgent.ParseAdd("CMSCentralAssistant/1.0");

            using var resp = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, cts.Token);
            if (!resp.IsSuccessStatusCode)
            {
                return $"Could not fetch page (HTTP {(int)resp.StatusCode}).";
            }

            var html = await resp.Content.ReadAsStringAsync(cts.Token);
            var noScripts = ScriptStyleRegex.Replace(html, " ");
            var plain = WebUtility.HtmlDecode(HtmlTagRegex.Replace(noScripts, " "));
            var normalized = WhitespaceRegex.Replace(plain, " ").Trim();
            return normalized.Length > 4500 ? normalized[..4500] : normalized;
        }
        catch
        {
            return "Unable to retrieve page content within timeout.";
        }
    }

    private static bool IsPrivateOrLinkLocal(IPAddress ip)
    {
        if (ip.AddressFamily == AddressFamily.InterNetwork)
        {
            var bytes = ip.GetAddressBytes();
            return bytes[0] == 10
                   || (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31)
                   || (bytes[0] == 192 && bytes[1] == 168)
                   || (bytes[0] == 169 && bytes[1] == 254)
                   || bytes[0] == 127;
        }
        return ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal;
    }
}
