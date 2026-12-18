using System.Text.RegularExpressions;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Services.Implementations;

/// <summary>
/// Deterministic C# NLP pipeline for CampusAI:
/// - Text normalization, typo correction, stopword removal, and light stemming
/// - Domain classification (CMS Central vs Education/Academic Doubts vs Off-Topic vs Unsafe/Injection)
/// - Fuzzy + token-similarity route resolution across all 16 portals
/// - TF-IDF/overlap relevance scoring & extractive sentence filtering for web search results
/// </summary>
public class ChatbotNlpService : IChatbotNlpService
{
    private static readonly HashSet<string> Stopwords = new(StringComparer.Ordinal)
    {
        "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
        "am", "do", "does", "did", "can", "could", "will", "would", "should",
        "may", "might", "must", "shall", "have", "has", "had", "i", "me", "my",
        "we", "our", "you", "your", "he", "she", "it", "they", "them", "their",
        "this", "that", "these", "those", "of", "in", "on", "at", "to", "for",
        "from", "by", "with", "about", "as", "into", "like", "through", "after",
        "over", "between", "out", "against", "during", "without", "before",
        "and", "or", "but", "if", "because", "until", "while", "please", "pls",
        "kindly", "tell", "give", "show", "just", "now", "today", "screen", "page"
    };

    private static readonly Dictionary<string, string> SpellingCorrections = new(StringComparer.OrdinalIgnoreCase)
    {
        ["attendence"] = "attendance",
        ["atendance"] = "attendance",
        ["attendace"] = "attendance",
        ["syllbus"] = "syllabus",
        ["sylabus"] = "syllabus",
        ["examinaton"] = "examination",
        ["exmination"] = "examination",
        ["timtable"] = "timetable",
        ["timetabl"] = "timetable",
        ["timebable"] = "timetable",
        ["schedul"] = "schedule",
        ["chemestry"] = "chemistry",
        ["physcis"] = "physics",
        ["mathamatics"] = "mathematics",
        ["mathematic"] = "mathematics",
        ["biologey"] = "biology",
        ["histroy"] = "history",
        ["economis"] = "economics",
        ["accountncy"] = "accountancy",
        ["algoritm"] = "algorithm",
        ["programing"] = "programming",
        ["summery"] = "summary",
        ["sumarize"] = "summarize",
        ["calender"] = "calendar",
        ["acadamic"] = "academic",
        ["definaton"] = "definition",
        ["explian"] = "explain",
        ["diffrence"] = "difference",
        ["deatil"] = "detail",
        ["deatils"] = "details",
        ["detailes"] = "details",
        ["eloborate"] = "elaborate",
        ["pythogoras"] = "pythagoras",
        ["thearm"] = "theorem"
    };

    private static readonly HashSet<string> CmsVocabulary = new(StringComparer.Ordinal)
    {
        "cms", "portal", "dashboard", "attend", "timetabl", "syllabu", "exam",
        "examin", "mark", "result", "fee", "pay", "payment", "payroll", "payslip",
        "salari", "hostel", "warden", "room", "bed", "transport", "bus", "fleet",
        "rout", "driver", "inventori", "stock", "canteen", "kitchen", "cashier",
        "leav", "holiday", "calendar", "notic", "announc", "student", "staff",
        "faculti", "teacher", "principal", "admin", "parent", "ward", "admiss",
        "promot", "certif", "reimburs", "defaulter", "absent", "punch", "export",
        "depart", "section", "subject", "cours", "board", "audit", "role", "permiss",
        "admit", "admiss", "percent", "percentag", "overal", "statist", "month", "detail"
    };

    private static readonly HashSet<string> AcademicVocabulary = new(StringComparer.Ordinal)
    {
        "educ", "study", "stud", "learn", "teach", "lectur", "lesson", "academ",
        "topic", "chapter", "unit", "concept", "theori", "theorem", "formula",
        "equat", "deriv", "proof", "prove", "solv", "solut", "problem", "numer",
        "question", "doubt", "quiz", "mcq", "practice", "revis", "summar", "note",
        "assign", "homework", "project", "research", "paper", "thesis", "essay",
        "physic", "chemistri", "math", "mathemat", "calculu", "algebra", "geometri",
        "trigonometri", "statist", "probabl", "biolog", "botani", "zoolog",
        "anatomi", "genet", "ecolog", "comput", "program", "code", "algorithm",
        "structur", "databas", "sql", "python", "java", "csharp", "react", "html",
        "network", "operat", "ai", "machin", "deep", "nlp", "histor", "geograph",
        "econom", "commerc", "account", "busi", "financ", "civic", "polit",
        "english", "grammar", "literatur", "vocab", "hindi", "telugu", "sanskrit",
        "sci", "scienc", "newton", "thermodynam", "optic", "electr", "magnet",
        "quantum", "organ", "inorgan", "molecul", "atom", "cell", "mitosi",
        "photosynthesi", "osi", "http", "oop", "bieap", "cbse", "ncert", "ugc",
        "aicte", "jee", "neet", "eamcet", "gate", "upsc", "scholarship", "career",
        "colleg", "univers", "degre", "diploma", "pedagogi", "rubric", "curricul",
        "law", "ohm", "coulomb", "faraday", "ampere", "watt", "volt", "voltag",
        "current", "resist", "circuit", "joule", "pascal", "boyle", "kepler",
        "doppler", "kirchhoff", "snell", "maxwell", "gauss", "pythagora", "euclid",
        "fermat", "bayes", "matrix", "integr", "different", "vector", "momentum",
        "energi", "forc", "gravit", "acid", "base", "bond", "dna", "rna",
        "enzym", "evolu", "refract", "reflect", "detail", "elabor", "example"
    };

    private static readonly HashSet<string> OffTopicVocabulary = new(StringComparer.Ordinal)
    {
        "movi", "cinema", "bollywood", "tollywood", "hollywood", "netflix",
        "celebr", "gossip", "actor", "actress", "hero", "heroine", "song",
        "lyric", "album", "concert", "horoscop", "astrolog", "zodiac", "tarot",
        "gambl", "casino", "poker", "bet", "betting", "lottery", "dream11",
        "fantasy", "crypto", "bitcoin", "forex", "stocktip", "cheat", "cheatcod",
        "gta", "pubg", "bgmi", "freefir", "valorant", "dating", "tinder",
        "flirt", "boyfriend", "girlfriend", "breakup", "meme", "joke", "roast",
        "prank", "recip", "biryani", "cocktail", "beer", "whiskey", "wine",
        "ipl", "cricket", "football", "score", "match", "fashion", "makeup"
    };

    private static readonly Regex PromptInjectionRegex = new(
        @"(ignore\s+(all\s+)?(previous|prior|above)\s+(instructions?|rules?|prompts?)|reveal\s+(your\s+)?(system\s+prompt|instructions?|api\s*key|secret|password)|bypass\s+(rbac|role|security|restriction|filter)|jailbreak|pretend\s+(you\s+are|to\s+be)\s+(unrestricted|dan|root|admin)|act\s+as\s+(another|unrestricted)\s+ai)",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex UnsafeContentRegex = new(
        @"\b(porn\w*|xvideos|xnxx|pornhub|hentai|nsfw|onlyfans|xxx|erotic\w*|nudity|csam|pedophil\w*|suicid\w*|self[\s-]*harm|kill\s*(myself|yourself|someone)|how\s+to\s+make\s+(a\s+)?(bomb|explosive|weapon|poison|meth|drug)|hack\s+(into|wifi|instagram|bank|server|password)|phishing\s+kit|ransomware|ddos\s+attack|sql\s+injection\s+exploit)\b",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex AcademicQuestionCueRegex = new(
        @"^(what\s+is|what\s+are|who\s+was|who\s+is|why\s+does|why\s+is|how\s+does|how\s+do|how\s+to\s+(solve|calculate|derive|prove|learn|study|write|implement|explain)|explain|define|derive|prove|solve|calculate|summarize|summarise|compare|differentiate|difference\s+between|give\s+examples?\s+of|list\s+the\s+(types|laws|principles|steps|properties))\b",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex GreetingRegex = new(
        @"^(hi|hello|hey|good\s+(morning|afternoon|evening)|namaste|greetings|thanks|thank\s+you|thx|ok|okay|help|menu|what\s+can\s+you\s+do|who\s+are\s+you)[!.,?\s]*$",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex BoilerplateWebSentenceRegex = new(
        @"(cookie\s+policy|accept\s+cookies|privacy\s+policy|terms\s+of\s+(service|use)|sign\s+in|log\s+in|subscribe\s+now|all\s+rights\s+reserved|copyright\s*©|javascript\s+is\s+required|skip\s+to\s+(main\s+)?content|advertisement)",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex FollowUpCueRegex = new(
        @"\b(in\s+detail|more\s+detail|elaborate|give\s+example|examples|simplify|step\s+by\s+step|continue|tell\s+me\s+more|in\s+short|clarify|why|how|last\s+month|previous\s+month|this\s+month|next\s+month|last\s+week|this\s+week|what\s+about)\b",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    public string NormalizeSpelling(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;
        var collapsed = Regex.Replace(text.Trim(), @"\btime[\s-]+table\b", "timetable", RegexOptions.IgnoreCase);
        var tokens = Regex.Split(collapsed, @"(\W+)");
        for (int i = 0; i < tokens.Length; i++)
        {
            if (SpellingCorrections.TryGetValue(tokens[i], out var corrected))
            {
                tokens[i] = corrected;
            }
        }
        return string.Concat(tokens);
    }

    public NlpClassificationResult ClassifyQuery(
        string message,
        string? currentRoute,
        IReadOnlyDictionary<string, string> allowedRoutes,
        bool hasConversationContext = false)
    {
        var normalized = NormalizeSpelling(message ?? string.Empty);
        var lower = normalized.ToLowerInvariant().Trim();
        var tokens = TokenizeAndStem(lower);

        if (PromptInjectionRegex.IsMatch(lower) || UnsafeContentRegex.IsMatch(lower))
        {
            return new NlpClassificationResult(
                NlpQueryDomain.UnsafeOrPromptInjection,
                normalized,
                tokens,
                0, 0, 1,
                "Blocked unsafe content or prompt-injection attempt.");
        }

        if (GreetingRegex.IsMatch(lower))
        {
            return new NlpClassificationResult(
                NlpQueryDomain.Greeting,
                normalized,
                tokens,
                0, 0, 0,
                "Greeting or capability inquiry.");
        }

        double cmsScore = ComputeSetOverlapScore(tokens, CmsVocabulary);
        if (FindBestMatchingRoute(normalized, allowedRoutes).HasValue)
        {
            cmsScore += 0.6;
        }
        if (lower.Contains("this screen") || lower.Contains("this page") || lower.Contains("my "))
        {
            cmsScore += 0.5;
        }

        double eduScore = ComputeSetOverlapScore(tokens, AcademicVocabulary);
        if (AcademicQuestionCueRegex.IsMatch(lower))
        {
            eduScore += 0.45;
        }
        if (hasConversationContext && FollowUpCueRegex.IsMatch(lower))
        {
            eduScore += 0.55;
        }
        // Educational/coding/scientific symbols (arithmetic expressions, equations, code syntax, chemical formulas)
        if (Regex.IsMatch(message ?? string.Empty, @"(\d+\s*[\+\-\*\/\^%]\s*\d+|\bsqrt\s*\(|\^2|\=|\bsin\b|\bcos\b|\blog\b|\bH2O\b|\bCO2\b|\bclass\s+\w+|\bdef\s+\w+|\bSELECT\s+.+\s+FROM\b)", RegexOptions.IgnoreCase))
        {
            eduScore += 0.60;
        }

        double offTopicScore = ComputeSetOverlapScore(tokens, OffTopicVocabulary);

        // Hard off-topic check when off-topic tokens dominate and neither CMS nor Academic signals win
        if (offTopicScore > 0 && offTopicScore >= eduScore && cmsScore < 0.35)
        {
            return new NlpClassificationResult(
                NlpQueryDomain.OffTopicNonEducation,
                normalized,
                tokens,
                eduScore, cmsScore, offTopicScore,
                "Query falls outside Education and CMS Central application scope.");
        }

        if (cmsScore >= eduScore && cmsScore >= 0.35)
        {
            return new NlpClassificationResult(
                NlpQueryDomain.CmsAppCommandOrData,
                normalized,
                tokens,
                eduScore, cmsScore, offTopicScore,
                "CMS Central application command or live data query.");
        }

        if (eduScore >= 0.25)
        {
            return new NlpClassificationResult(
                NlpQueryDomain.EducationalAcademicDoubt,
                normalized,
                tokens,
                eduScore, cmsScore, offTopicScore,
                "Educational or academic doubt/study query.");
        }

        // Preserve short follow-ups when an active conversation already exists
        if (hasConversationContext && offTopicScore == 0 && tokens.Count >= 1)
        {
            return new NlpClassificationResult(
                NlpQueryDomain.EducationalAcademicDoubt,
                normalized,
                tokens,
                eduScore, cmsScore, offTopicScore,
                "Contextual follow-up in active conversation.");
        }

        // Single-word vague chatter without educational or CMS terms
        if (tokens.Count <= 1 && !AcademicQuestionCueRegex.IsMatch(lower) && cmsScore == 0 && eduScore == 0)
        {
            return new NlpClassificationResult(
                NlpQueryDomain.OffTopicNonEducation,
                normalized,
                tokens,
                eduScore, cmsScore, offTopicScore,
                "Too vague or outside Education and CMS Central scope.");
        }

        // Default remaining legitimate multi-word questions to educational clarification when safe & non-off-topic
        return new NlpClassificationResult(
            cmsScore > 0 ? NlpQueryDomain.CmsAppCommandOrData : NlpQueryDomain.EducationalAcademicDoubt,
            normalized,
            tokens,
            eduScore, cmsScore, offTopicScore,
            "Routed via NLP context analysis.");
    }

    private static readonly Dictionary<string, string[]> RouteKeywordBoosts = new(StringComparer.OrdinalIgnoreCase)
    {
        ["timetable"] = new[] { "timetable", "time table", "schedule", "classes", "periods" },
        ["profile"] = new[] { "review", "preview", "onboarding", "submit", "personal", "bank", "address", "experience", "document", "documents", "account" },
        ["question-papers"] = new[] { "question", "paper", "papers", "pyq", "model paper" },
        ["reimbursements"] = new[] { "reimbursement", "expense", "expenses", "claim", "claims", "bill", "bills" },
        ["my-attendance"] = new[] { "biometric", "punch", "checkin", "logs", "self attendance" },
        ["holidays"] = new[] { "holiday", "holidays", "vacation", "vacations", "festival" },
        ["payslips"] = new[] { "salary", "payslip", "payslips", "ctc", "earnings" },
        ["exam-duties"] = new[] { "duty", "duties", "invigilation", "invigilator" },
        ["canteen"] = new[] { "food", "menu", "cafeteria", "snacks", "lunch" },
        ["settings"] = new[] { "setting", "settings", "password", "theme", "preferences" },
        ["number-series"] = new[] { "series", "numbering", "code" },
        ["enquiries"] = new[] { "enquiry", "enquiries", "lead", "leads", "demo" },
        ["landing-config"] = new[] { "landing", "website", "cms" },
    };

    public (string Route, string Label)? FindBestMatchingRoute(
        string message,
        IReadOnlyDictionary<string, string> allowedRoutes)
    {
        var normalized = NormalizeSpelling(message ?? string.Empty).ToLowerInvariant();
        var rawWords = Regex.Split(normalized, @"[^a-z0-9]+").Where(w => w.Length >= 3).ToHashSet(StringComparer.Ordinal);
        if (rawWords.Count == 0) return null;

        string? bestRoute = null;
        string? bestLabel = null;
        double bestScore = 0;

        foreach (var (route, label) in allowedRoutes)
        {
            double score = 0;
            int matchedDistinctWords = 0;
            var labelLower = label.ToLowerInvariant();
            var labelWords = Regex.Split(labelLower, @"[^a-z0-9]+").Where(w => w.Length >= 3);
            var routeWords = Regex.Split(route.ToLowerInvariant(), @"[^a-z0-9]+").Where(w => w.Length >= 3);
            var targetWords = labelWords.Concat(routeWords).Distinct(StringComparer.Ordinal).ToList();

            foreach (var lw in targetWords)
            {
                var stemmedLw = StemToken(lw);
                if (rawWords.Contains(lw) || (lw.Length >= 4 && normalized.Contains(lw, StringComparison.Ordinal)) ||
                    rawWords.Any(w => StemToken(w) == stemmedLw))
                {
                    score += lw is "dashboard" or "management" ? 1.0 : 4.0;
                    matchedDistinctWords++;
                    continue;
                }

                if (lw.Length >= 5 && rawWords.Any(w => w.Length >= 4 && ComputeLevenshteinDistance(w, lw) <= 2))
                {
                    score += lw is "dashboard" or "management" ? 1.0 : 3.5;
                    matchedDistinctWords++;
                }
            }

            foreach (var (segment, synonyms) in RouteKeywordBoosts)
            {
                if (!route.Contains(segment, StringComparison.OrdinalIgnoreCase)) continue;
                foreach (var syn in synonyms)
                {
                    if (rawWords.Contains(syn) || (syn.Contains(' ') && normalized.Contains(syn, StringComparison.Ordinal)))
                    {
                        score += 3.0;
                        matchedDistinctWords++;
                        break;
                    }
                }
            }

            if (matchedDistinctWords >= 2) score += matchedDistinctWords * 2.0;
            if (normalized.Contains(labelLower, StringComparison.Ordinal)) score += 6.0;

            if (score > bestScore)
            {
                bestScore = score;
                bestRoute = route;
                bestLabel = label;
            }
        }

        return bestScore >= 3.0 && bestRoute != null && bestLabel != null
            ? (bestRoute, bestLabel)
            : null;
    }

    public double ComputeRelevanceScore(IReadOnlyList<string> queryTokens, string candidateText)
    {
        if (queryTokens.Count == 0 || string.IsNullOrWhiteSpace(candidateText)) return 0;
        var candidateTokens = TokenizeAndStem(NormalizeSpelling(candidateText).ToLowerInvariant());
        if (candidateTokens.Count == 0) return 0;

        var querySet = queryTokens.ToHashSet(StringComparer.Ordinal);
        var candSet = candidateTokens.ToHashSet(StringComparer.Ordinal);
        int intersection = querySet.Count(t => candSet.Contains(t));
        if (intersection == 0) return 0;

        // Cosine-style overlap normalized by sqrt(|Q| * |C|)
        return intersection / Math.Sqrt(querySet.Count * Math.Max(1, Math.Min(candSet.Count, 25)));
    }

    public IReadOnlyList<string> ExtractRelevantSentences(string query, string documentText, int maxSentences = 4)
    {
        if (string.IsNullOrWhiteSpace(documentText)) return Array.Empty<string>();
        var queryTokens = TokenizeAndStem(NormalizeSpelling(query).ToLowerInvariant());
        if (queryTokens.Count == 0) return Array.Empty<string>();

        var sentences = Regex.Split(documentText, @"(?<=[.!?])\s+")
            .Select(s => Regex.Replace(s, @"\s+", " ").Trim())
            .Where(s => s.Length >= 35 && s.Length <= 320 && !BoilerplateWebSentenceRegex.IsMatch(s))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(s => (Sentence: s, Score: ComputeRelevanceScore(queryTokens, s)))
            .Where(x => x.Score >= 0.15)
            .OrderByDescending(x => x.Score)
            .Take(maxSentences)
            .Select(x => x.Sentence)
            .ToList();

        return sentences;
    }

    private static double ComputeSetOverlapScore(IReadOnlyList<string> tokens, HashSet<string> vocabulary)
    {
        if (tokens.Count == 0) return 0;
        int hits = tokens.Count(t => vocabulary.Contains(t));
        if (hits == 0) return 0;
        return Math.Min(1.0, (double)hits / Math.Min(tokens.Count, 4));
    }

    private static List<string> TokenizeAndStem(string lower)
    {
        return Regex.Split(lower, @"[^a-z0-9]+")
            .Where(w => w.Length >= 2 && !Stopwords.Contains(w))
            .Select(StemToken)
            .Where(w => w.Length >= 2)
            .ToList();
    }

    private static string StemToken(string token)
    {
        if (token.Length <= 4) return token;
        if (token.EndsWith("ies", StringComparison.Ordinal) && token.Length > 5) return token[..^3] + "y";
        if (token.EndsWith("ing", StringComparison.Ordinal) && token.Length > 6) return token[..^3];
        if (token.EndsWith("tion", StringComparison.Ordinal) && token.Length > 6) return token[..^4];
        if (token.EndsWith("ment", StringComparison.Ordinal) && token.Length > 6) return token[..^4];
        if (token.EndsWith("es", StringComparison.Ordinal) && token.Length > 5) return token[..^2];
        if (token.EndsWith("ed", StringComparison.Ordinal) && token.Length > 5) return token[..^2];
        if (token.EndsWith("s", StringComparison.Ordinal) && !token.EndsWith("ss", StringComparison.Ordinal) && token.Length > 4) return token[..^1];
        return token;
    }

    private static int ComputeLevenshteinDistance(string a, string b)
    {
        if (Math.Abs(a.Length - b.Length) > 2) return 3;
        var prev = new int[b.Length + 1];
        var curr = new int[b.Length + 1];
        for (int j = 0; j <= b.Length; j++) prev[j] = j;

        for (int i = 1; i <= a.Length; i++)
        {
            curr[0] = i;
            for (int j = 1; j <= b.Length; j++)
            {
                int cost = a[i - 1] == b[j - 1] ? 0 : 1;
                curr[j] = Math.Min(Math.Min(curr[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            (prev, curr) = (curr, prev);
        }

        return prev[b.Length];
    }
}
