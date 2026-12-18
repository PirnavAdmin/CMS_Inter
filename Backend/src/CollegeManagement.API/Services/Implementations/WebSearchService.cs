using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Settings;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace CollegeManagement.API.Services.Implementations;

public class WebSearchService : IWebSearchService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ChatbotSettings _settings;
    private readonly IMemoryCache _memoryCache;
    private readonly ILogger<WebSearchService> _logger;

    private static readonly Regex HtmlTagRegex = new("<[^>]+>", RegexOptions.Compiled);
    private static readonly Regex ScriptStyleRegex = new("<(script|style|noscript)[^>]*>[\\s\\S]*?</\\1>", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Regex WhitespaceRegex = new("\\s+", RegexOptions.Compiled);

    public WebSearchService(
        IHttpClientFactory httpClientFactory,
        IOptions<ChatbotSettings> settings,
        IMemoryCache memoryCache,
        ILogger<WebSearchService> logger)
    {
        _httpClientFactory = httpClientFactory;
        _settings = settings.Value;
        _memoryCache = memoryCache;
        _logger = logger;
    }

    public bool IsConfigured()
    {
        // Always available: uses Tavily/Brave when an API key is configured,
        // and falls back to zero-key DuckDuckGo HTML search otherwise.
        return true;
    }

    private bool HasPaidSearchKey()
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
        var provider = HasPaidSearchKey()
            ? (string.IsNullOrWhiteSpace(_settings.WebSearchProvider) ? "Tavily" : _settings.WebSearchProvider.Trim())
            : "DuckDuckGo";

        var cleanedQuery = (query ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(cleanedQuery))
        {
            return new WebSearchOutcome(true, false, provider, new List<WebSearchResultItem>(), "Search query cannot be empty.");
        }

        var cacheKey = $"cms:websearch:{provider}:{newsOnly}:{cleanedQuery.ToLowerInvariant()}";
        if (_memoryCache.TryGetValue(cacheKey, out WebSearchOutcome? cachedOutcome) && cachedOutcome != null)
        {
            return cachedOutcome;
        }

        var timeoutSec = Math.Clamp(_settings.WebSearchTimeoutSeconds, 3, 25);
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        cts.CancelAfter(TimeSpan.FromSeconds(timeoutSec));

        try
        {
            WebSearchOutcome outcome;
            if (HasPaidSearchKey())
            {
                outcome = provider.Equals("Brave", StringComparison.OrdinalIgnoreCase)
                    ? await SearchBraveAsync(cleanedQuery, newsOnly, cts.Token)
                    : await SearchTavilyAsync(cleanedQuery, newsOnly, cts.Token);
            }
            else
            {
                outcome = await SearchDuckDuckGoAsync(cleanedQuery, newsOnly, cts.Token);
            }

            if (outcome.Success && outcome.Results.Count > 0)
            {
                _memoryCache.Set(cacheKey, outcome, TimeSpan.FromMinutes(3));
            }
            return outcome;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Web search failed for provider {Provider}.", provider);
            return new WebSearchOutcome(true, false, provider, new List<WebSearchResultItem>(), "Web search request timed out or failed.");
        }
    }

    private async Task<WebSearchOutcome> SearchDuckDuckGoAsync(string query, bool newsOnly, CancellationToken ct)
    {
        var client = _httpClientFactory.CreateClient("WebSearchClient");
        var maxResults = Math.Clamp(_settings.MaxSearchResults, 1, 8);
        var effectiveQuery = newsOnly ? $"{query} latest news" : query;
        var url = $"https://html.duckduckgo.com/html/?q={Uri.EscapeDataString(effectiveQuery)}";

        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        req.Headers.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36");
        req.Headers.AcceptLanguage.ParseAdd("en-US,en;q=0.9");

        using var resp = await client.SendAsync(req, ct);
        if (!resp.IsSuccessStatusCode)
        {
            return new WebSearchOutcome(true, false, "DuckDuckGo", new List<WebSearchResultItem>(), $"Web search returned HTTP {(int)resp.StatusCode}.");
        }

        var html = await resp.Content.ReadAsStringAsync(ct);
        var list = new List<WebSearchResultItem>();

        var blockMatches = Regex.Matches(
            html,
            @"<a[^>]*class=""[^""]*result__a[^""]*""[^>]*href=""(?<href>[^""]+)""[^>]*>(?<title>[\s\S]*?)</a>[\s\S]*?(?:<a[^>]*class=""[^""]*result__snippet[^""]*""[^>]*>(?<snippet>[\s\S]*?)</a>|<div[^>]*class=""[^""]*result__snippet[^""]*""[^>]*>(?<snippet>[\s\S]*?)</div>)",
            RegexOptions.IgnoreCase);

        foreach (Match m in blockMatches)
        {
            if (list.Count >= maxResults) break;

            var rawHref = WebUtility.HtmlDecode(m.Groups["href"].Value).Trim();
            var resolvedUrl = ExtractDuckDuckGoTargetUrl(rawHref);
            if (!Uri.TryCreate(resolvedUrl, UriKind.Absolute, out var parsedUri) ||
                (parsedUri.Scheme != Uri.UriSchemeHttps && parsedUri.Scheme != Uri.UriSchemeHttp))
            {
                continue;
            }

            var title = CleanHtmlText(m.Groups["title"].Value);
            var snippet = CleanHtmlText(m.Groups["snippet"].Value);
            if (string.IsNullOrWhiteSpace(title) || string.IsNullOrWhiteSpace(snippet)) continue;

            list.Add(new WebSearchResultItem(
                Title: title,
                Url: resolvedUrl,
                Source: parsedUri.Host,
                Snippet: snippet,
                PublishedDate: null));
        }

        // Prioritize authoritative educational & official documentation domains
        var ranked = list
            .OrderByDescending(r => ScoreEducationalDomain(r.Source))
            .ToList();

        return new WebSearchOutcome(true, ranked.Count > 0, "DuckDuckGo", ranked, ranked.Count == 0 ? "No public web results matched your query." : null);
    }

    private static int ScoreEducationalDomain(string host)
    {
        var h = (host ?? string.Empty).ToLowerInvariant();
        if (h.EndsWith(".edu", StringComparison.Ordinal) ||
            h.EndsWith(".edu.in", StringComparison.Ordinal) ||
            h.EndsWith(".ac.in", StringComparison.Ordinal) ||
            h.EndsWith(".gov.in", StringComparison.Ordinal) ||
            h.Contains("ncert.", StringComparison.Ordinal) ||
            h.Contains("khanacademy.", StringComparison.Ordinal))
            return 3;

        if (h.Contains("wikipedia.org", StringComparison.Ordinal) ||
            h.Contains("britannica.com", StringComparison.Ordinal) ||
            h.Contains("geeksforgeeks.org", StringComparison.Ordinal) ||
            h.Contains("developer.mozilla.org", StringComparison.Ordinal) ||
            h.Contains("learn.microsoft.com", StringComparison.Ordinal) ||
            h.Contains("arxiv.org", StringComparison.Ordinal))
            return 2;

        return 0;
    }

    private static string ExtractDuckDuckGoTargetUrl(string rawHref)
    {
        if (rawHref.StartsWith("//", StringComparison.Ordinal))
        {
            rawHref = "https:" + rawHref;
        }

        if (Uri.TryCreate(rawHref, UriKind.Absolute, out var uri) &&
            uri.Host.Contains("duckduckgo.com", StringComparison.OrdinalIgnoreCase))
        {
            var queryParts = uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries);
            foreach (var part in queryParts)
            {
                if (part.StartsWith("uddg=", StringComparison.OrdinalIgnoreCase))
                {
                    return Uri.UnescapeDataString(part[5..]);
                }
            }
        }

        return rawHref;
    }

    private static string CleanHtmlText(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        var noTags = HtmlTagRegex.Replace(raw, " ");
        return WhitespaceRegex.Replace(WebUtility.HtmlDecode(noTags), " ").Trim();
    }

    private async Task<WebSearchOutcome> SearchTavilyAsync(string query, bool newsOnly, CancellationToken ct)
    {
        var client = _httpClientFactory.CreateClient("WebSearchClient");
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
        var client = _httpClientFactory.CreateClient("WebSearchClient");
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

            var client = _httpClientFactory.CreateClient("WebSearchClient");
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(4));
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
