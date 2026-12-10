using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Serialization;
using CollegeManagement.API.DTOs.Chatbot;
using CollegeManagement.API.DTOs.Syllabus;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Settings;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CollegeManagement.API.Services.Implementations;

/// <summary>
/// Phase 2 Role-Aware AI Chatbot Service:
/// - Extracts verified UserId, StudentId, StaffId, CollegeId, and Role from JWT claims.
/// - Calls Gemini with multi-turn function calling for both UI navigation and live read-only CMS database queries.
/// - Includes a live-data + navigation fallback when Gemini API key is unconfigured or unavailable.
/// </summary>
public class ChatbotService : IChatbotService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IJwtTokenHelper _jwtTokenHelper;
    private readonly IServiceProvider _serviceProvider;
    private readonly ChatbotSettings _settings;
    private readonly ILogger<ChatbotService> _logger;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public ChatbotService(
        IHttpClientFactory httpClientFactory,
        IJwtTokenHelper jwtTokenHelper,
        IServiceProvider serviceProvider,
        IOptions<ChatbotSettings> settings,
        ILogger<ChatbotService> logger)
    {
        _httpClientFactory = httpClientFactory;
        _jwtTokenHelper = jwtTokenHelper;
        _serviceProvider = serviceProvider;
        _settings = settings.Value;
        _logger = logger;
    }

    public ChatCapabilitiesResponseDto GetCapabilitiesForUser(ClaimsPrincipal user)
    {
        var roleKey = ResolveRoleKey(user);
        var profile = GetRoleProfile(roleKey);
        return new ChatCapabilitiesResponseDto
        {
            Role = profile.DisplayName,
            PersonaTitle = profile.PersonaTitle,
            WelcomeMessage = profile.WelcomeMessage,
            AiConfigured = IsAiConfigured(),
            QuickActions = profile.QuickActions
        };
    }

    public async Task<ChatMessageResponseDto> ProcessMessageAsync(
        ChatMessageRequestDto request,
        ClaimsPrincipal user,
        CancellationToken cancellationToken = default)
    {
        var userContext = ExtractUserContext(user);
        var profile = GetRoleProfile(userContext.RoleKey);

        var sessionId = string.IsNullOrWhiteSpace(request.SessionId)
            ? Guid.NewGuid().ToString("N")
            : request.SessionId.Trim();

        if (!_settings.Enabled)
        {
            return new ChatMessageResponseDto
            {
                SessionId = sessionId,
                ResolvedRole = profile.DisplayName,
                UsedAiModel = false,
                Reply = "The chatbot assistant is currently disabled by your administrator.",
                Suggestions = profile.QuickActions
            };
        }

        if (!IsAiConfigured())
        {
            return await BuildFallbackResponseAsync(request.Message, sessionId, userContext, profile, cancellationToken: cancellationToken);
        }

        try
        {
            return await CallGeminiWithToolsAsync(request, sessionId, userContext, profile, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Gemini API call failed for role {Role}; falling back to live-data + navigation handler.", profile.DisplayName);
            return await BuildFallbackResponseAsync(request.Message, sessionId, userContext, profile, aiErrorOccurred: true, cancellationToken);
        }
    }

    private bool IsAiConfigured()
    {
        return !string.IsNullOrWhiteSpace(_settings.GeminiApiKey)
            && !_settings.GeminiApiKey.Contains("YOUR_GEMINI_API_KEY", StringComparison.OrdinalIgnoreCase);
    }

    private async Task<ChatMessageResponseDto> CallGeminiWithToolsAsync(
        ChatMessageRequestDto request,
        string sessionId,
        VerifiedUserContext userContext,
        RoleChatProfile profile,
        CancellationToken cancellationToken)
    {
        var systemPrompt = BuildSystemPrompt(userContext.UserName, profile, request.PageContext);
        var contents = new List<object>();

        if (request.History is { Count: > 0 })
        {
            var maxHistory = Math.Clamp(_settings.MaxHistoryMessages, 2, 20);
            foreach (var turn in request.History.TakeLast(maxHistory))
            {
                if (string.IsNullOrWhiteSpace(turn.Content)) continue;
                var geminiRole = string.Equals(turn.Role, "assistant", StringComparison.OrdinalIgnoreCase)
                    ? "model"
                    : "user";
                contents.Add(new
                {
                    role = geminiRole,
                    parts = new object[] { new { text = turn.Content } }
                });
            }
        }

        contents.Add(new
        {
            role = "user",
            parts = new object[] { new { text = request.Message } }
        });

        var toolDeclarations = BuildToolDeclarations(profile);
        var actions = new List<ChatActionDto>();
        var dataSourcesUsed = new List<string>();
        var finalTextParts = new List<string>();

        var client = _httpClientFactory.CreateClient("GeminiChatbot");
        var url = $"{_settings.GeminiBaseUrl.TrimEnd('/')}/models/{_settings.GeminiModel}:generateContent?key={Uri.EscapeDataString(_settings.GeminiApiKey)}";

        const int maxToolRounds = 3;
        for (var round = 0; round < maxToolRounds; round++)
        {
            var payload = new
            {
                systemInstruction = new
                {
                    parts = new[] { new { text = systemPrompt } }
                },
                contents,
                tools = new[] { new { functionDeclarations = toolDeclarations } },
                generationConfig = new
                {
                    temperature = _settings.Temperature,
                    maxOutputTokens = _settings.MaxOutputTokens
                }
            };

            using var response = await client.PostAsJsonAsync(url, payload, JsonOptions, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                var errBody = await response.Content.ReadAsStringAsync(cancellationToken);
                _logger.LogError("Gemini API returned {StatusCode}: {Body}", response.StatusCode, errBody);
                throw new HttpRequestException($"Gemini API error {(int)response.StatusCode}");
            }

            var json = await response.Content.ReadFromJsonAsync<JsonElement>(cancellationToken: cancellationToken);
            if (!json.TryGetProperty("candidates", out var candidates) || candidates.GetArrayLength() == 0)
            {
                break;
            }

            var first = candidates[0];
            if (!first.TryGetProperty("content", out var content) ||
                !content.TryGetProperty("parts", out var parts))
            {
                break;
            }

            var functionCalls = new List<JsonElement>();
            finalTextParts.Clear();

            foreach (var part in parts.EnumerateArray())
            {
                if (part.TryGetProperty("text", out var textEl))
                {
                    var text = textEl.GetString();
                    if (!string.IsNullOrWhiteSpace(text))
                    {
                        finalTextParts.Add(text);
                    }
                }

                if (part.TryGetProperty("functionCall", out var fnCall))
                {
                    functionCalls.Add(fnCall.Clone());
                }
            }

            if (functionCalls.Count == 0)
            {
                break;
            }

            // Preserve the model's function-call turn before sending tool responses
            contents.Add(JsonSerializer.Deserialize<object>(content.GetRawText())!);

            var toolResponseParts = new List<object>();
            foreach (var fnCall in functionCalls)
            {
                var fnName = fnCall.TryGetProperty("name", out var nEl) ? nEl.GetString() ?? "" : "";
                var args = fnCall.TryGetProperty("args", out var aEl) ? aEl : default;

                var toolResult = await ExecuteToolAsync(
                    fnName,
                    args,
                    userContext,
                    profile,
                    actions,
                    dataSourcesUsed,
                    cancellationToken);

                toolResponseParts.Add(new
                {
                    functionResponse = new
                    {
                        name = fnName,
                        response = toolResult
                    }
                });
            }

            contents.Add(new
            {
                role = "user",
                parts = toolResponseParts
            });
        }

        var reply = finalTextParts.Count > 0
            ? string.Join("\n\n", finalTextParts)
            : actions.Count > 0
                ? $"Done! Opened **{actions[0].Payload.GetValueOrDefault("label") ?? actions[0].Payload.GetValueOrDefault("route")}**."
                : "I processed your request. Let me know if you need anything else.";

        return new ChatMessageResponseDto
        {
            SessionId = sessionId,
            ResolvedRole = profile.DisplayName,
            UsedAiModel = true,
            DataSourcesUsed = dataSourcesUsed.Distinct().ToList(),
            Reply = reply,
            Actions = actions,
            Suggestions = profile.QuickActions
        };
    }

    private async Task<object> ExecuteToolAsync(
        string toolName,
        JsonElement args,
        VerifiedUserContext userContext,
        RoleChatProfile profile,
        List<ChatActionDto> actions,
        List<string> dataSourcesUsed,
        CancellationToken cancellationToken)
    {
        if (string.Equals(toolName, "navigate_to", StringComparison.OrdinalIgnoreCase))
        {
            var route = args.ValueKind == JsonValueKind.Object && args.TryGetProperty("route", out var rEl)
                ? rEl.GetString()?.Trim()
                : null;

            if (!string.IsNullOrWhiteSpace(route) && profile.AllowedRoutes.TryGetValue(route, out var routeLabel))
            {
                actions.Add(new ChatActionDto
                {
                    Type = "NAVIGATE",
                    Payload = new Dictionary<string, object?>
                    {
                        ["route"] = route,
                        ["label"] = routeLabel
                    }
                });
                return new { status = "navigated", route, label = routeLabel };
            }

            return new { status = "denied", error = "Route is not permitted for your role." };
        }

        if (!profile.AllowedDataTools.Contains(toolName))
        {
            return new { status = "denied", error = $"Tool '{toolName}' is not permitted for role {profile.DisplayName}." };
        }

        try
        {
            switch (toolName)
            {
                case "get_my_attendance":
                {
                    if (!userContext.StudentId.HasValue)
                        return new { status = "unavailable", message = "StudentId claim not found on current session." };

                    var attendanceService = _serviceProvider.GetService<IAttendanceService>();
                    if (attendanceService == null)
                        return new { status = "unavailable", message = "Attendance service is not registered." };

                    var data = await attendanceService.GetStudentSubjectAttendanceAsync(userContext.StudentId.Value, cancellationToken);
                    dataSourcesUsed.Add("Attendance");
                    return new { status = "ok", subjects = data };
                }

                case "get_my_timetable":
                {
                    if (!userContext.StudentId.HasValue)
                        return new { status = "unavailable", message = "StudentId claim not found on current session." };

                    var timetableService = _serviceProvider.GetService<ITimetableService>();
                    if (timetableService == null)
                        return new { status = "unavailable", message = "Timetable service is not registered." };

                    var data = await timetableService.GetStudentTimetableAsync(userContext.StudentId.Value);
                    dataSourcesUsed.Add("Timetable");
                    return new { status = "ok", slots = data };
                }

                case "get_my_fee_status":
                {
                    if (!userContext.StudentId.HasValue)
                        return new { status = "unavailable", message = "StudentId claim not found on current session." };

                    var feeService = _serviceProvider.GetService<IFeeService>();
                    if (feeService == null)
                        return new { status = "unavailable", message = "Fee service is not registered." };

                    var data = await feeService.GetStudentFeeDetailsByStudentAsync(userContext.StudentId.Value);
                    dataSourcesUsed.Add("Fees");
                    return new { status = "ok", feeDetails = data };
                }

                case "get_syllabus_topics":
                {
                    var syllabusService = _serviceProvider.GetService<ISyllabusService>();
                    if (syllabusService == null)
                        return new { status = "unavailable", message = "Syllabus service is not registered." };

                    var collegeId = userContext.CollegeId ?? 1;
                    var lookups = await syllabusService.GetLookupsAsync(collegeId, new SyllabusLookupFilterDto());
                    var subjectFilter = args.ValueKind == JsonValueKind.Object && args.TryGetProperty("subject", out var sEl)
                        ? sEl.GetString()?.Trim()
                        : null;

                    var syllabi = lookups.PublishedSyllabi.AsEnumerable();
                    if (!string.IsNullOrWhiteSpace(subjectFilter))
                    {
                        syllabi = syllabi.Where(s =>
                            s.SubjectName.Contains(subjectFilter, StringComparison.OrdinalIgnoreCase) ||
                            s.Title.Contains(subjectFilter, StringComparison.OrdinalIgnoreCase));
                    }

                    dataSourcesUsed.Add("Syllabus");
                    return new { status = "ok", syllabi = syllabi.Take(10).ToList() };
                }

                case "get_my_teaching_timetable":
                {
                    if (!userContext.StaffId.HasValue)
                        return new { status = "unavailable", message = "StaffId claim not found on current session." };

                    var timetableService = _serviceProvider.GetService<ITimetableService>();
                    if (timetableService == null)
                        return new { status = "unavailable", message = "Timetable service is not registered." };

                    var data = await timetableService.GetFacultyTimetableAsync(userContext.StaffId.Value, null, userContext.CollegeId);
                    dataSourcesUsed.Add("Faculty Timetable");
                    return new { status = "ok", slots = data };
                }

                case "get_my_exam_duties":
                {
                    if (!userContext.StaffId.HasValue)
                        return new { status = "unavailable", message = "StaffId claim not found on current session." };

                    var examService = _serviceProvider.GetService<IExaminationService>();
                    if (examService == null)
                        return new { status = "unavailable", message = "Examination service is not registered." };

                    var data = await examService.GetFacultyExamDutiesAsync(userContext.StaffId.Value, null, userContext.CollegeId);
                    dataSourcesUsed.Add("Exam Duties");
                    return new { status = "ok", duties = data };
                }

                case "get_upcoming_exams":
                {
                    var dashboardService = _serviceProvider.GetService<IDashboardService>();
                    if (dashboardService == null)
                        return new { status = "unavailable", message = "Dashboard service is not registered." };

                    var data = await dashboardService.GetUpcomingExaminationsAsync(null, null, userContext.CollegeId, cancellationToken);
                    dataSourcesUsed.Add("Examinations");
                    return new { status = "ok", exams = data };
                }

                case "get_upcoming_holidays":
                {
                    var dashboardService = _serviceProvider.GetService<IDashboardService>();
                    if (dashboardService == null)
                        return new { status = "unavailable", message = "Dashboard service is not registered." };

                    var data = await dashboardService.GetUpcomingHolidaysAsync(null, null, 10, userContext.CollegeId, cancellationToken);
                    dataSourcesUsed.Add("Holidays");
                    return new { status = "ok", holidays = data };
                }

                case "get_dashboard_summary":
                {
                    var dashboardService = _serviceProvider.GetService<IDashboardService>();
                    if (dashboardService == null)
                        return new { status = "unavailable", message = "Dashboard service is not registered." };

                    var summary = await dashboardService.GetSummaryAsync(null, null, null, userContext.CollegeId, cancellationToken);
                    var highlights = await dashboardService.GetTodaysHighlightsAsync(null, null, userContext.CollegeId, cancellationToken);
                    dataSourcesUsed.Add("Dashboard Summary");
                    return new { status = "ok", summary, highlights };
                }

                default:
                    return new { status = "unknown_tool" };
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Error executing chatbot tool {ToolName} for user {UserId}", toolName, userContext.UserId);
            return new { status = "error", message = "Could not retrieve data from the database right now." };
        }
    }

    private static List<object> BuildToolDeclarations(RoleChatProfile profile)
    {
        var routeList = string.Join(", ", profile.AllowedRoutes.Keys);
        var declarations = new List<object>
        {
            new
            {
                name = "navigate_to",
                description = $"Navigates the CMS application to one of the allowed routes for this user's role. Allowed routes: {routeList}",
                parameters = new
                {
                    type = "OBJECT",
                    properties = new
                    {
                        route = new { type = "STRING", description = "Exact route path from the allowed routes list." },
                        reason = new { type = "STRING", description = "Short explanation shown to the user." }
                    },
                    required = new[] { "route" }
                }
            }
        };

        var toolMetadata = new Dictionary<string, (string Description, object Parameters)>
        {
            ["get_my_attendance"] = (
                "Fetches the authenticated student's real subject-wise attendance percentage from the CMS database.",
                new { type = "OBJECT", properties = new { } }),
            ["get_my_timetable"] = (
                "Fetches the authenticated student's class timetable slots from the CMS database.",
                new { type = "OBJECT", properties = new { } }),
            ["get_my_fee_status"] = (
                "Fetches the authenticated student's fee details, paid amount, and pending dues from the CMS database.",
                new { type = "OBJECT", properties = new { } }),
            ["get_syllabus_topics"] = (
                "Fetches published syllabus titles and chapter lists from the CMS database so you can summarize topics accurately.",
                new
                {
                    type = "OBJECT",
                    properties = new
                    {
                        subject = new { type = "STRING", description = "Optional subject name filter (e.g., Physics, Chemistry)." }
                    }
                }),
            ["get_my_teaching_timetable"] = (
                "Fetches the authenticated faculty member's teaching timetable slots from the CMS database.",
                new { type = "OBJECT", properties = new { } }),
            ["get_my_exam_duties"] = (
                "Fetches the authenticated faculty member's assigned examination invigilation duties.",
                new { type = "OBJECT", properties = new { } }),
            ["get_upcoming_exams"] = (
                "Fetches upcoming scheduled examinations from the CMS database.",
                new { type = "OBJECT", properties = new { } }),
            ["get_upcoming_holidays"] = (
                "Fetches upcoming college holidays from the academic calendar.",
                new { type = "OBJECT", properties = new { } }),
            ["get_dashboard_summary"] = (
                "Fetches real-time campus operational KPIs and today's highlights for administrators.",
                new { type = "OBJECT", properties = new { } })
        };

        foreach (var toolName in profile.AllowedDataTools)
        {
            if (toolMetadata.TryGetValue(toolName, out var meta))
            {
                declarations.Add(new
                {
                    name = toolName,
                    description = meta.Description,
                    parameters = meta.Parameters
                });
            }
        }

        return declarations;
    }

    private static string BuildSystemPrompt(string userName, RoleChatProfile profile, ChatPageContextDto? pageContext)
    {
        var routesFormatted = string.Join("\n", profile.AllowedRoutes.Select(kv => $"- `{kv.Key}`: {kv.Value}"));
        var contextLine = pageContext == null
            ? "Current page: Unknown"
            : $"Current page route: {pageContext.CurrentRoute ?? "/"} | Title: {pageContext.PageTitle ?? "N/A"} | Subject: {pageContext.SubjectName ?? "N/A"} | Topic: {pageContext.TopicTitle ?? "N/A"}";

        return $"""
            You are the Pirnav Junior College CMS Assistant.
            Authenticated User: {userName}
            Verified Role: {profile.DisplayName}
            {contextLine}

            Role Instructions:
            {profile.SystemInstructions}

            Data & Application Control Rules:
            - Use the provided database read tools whenever the user asks about their live attendance, timetable, exams, fees, holidays, syllabus chapters, or dashboard metrics.
            - Never fabricate student marks, attendance numbers, or fee balances—always call the tool first.
            - When the user asks to open, view, or go to a module/page, call `navigate_to` with an exact route from Allowed Routes below.
            - NEVER invent routes outside Allowed Routes.

            Allowed Routes for {profile.DisplayName}:
            {routesFormatted}
            """;
    }

    private async Task<ChatMessageResponseDto> BuildFallbackResponseAsync(
        string message,
        string sessionId,
        VerifiedUserContext userContext,
        RoleChatProfile profile,
        bool aiErrorOccurred = false,
        CancellationToken cancellationToken = default)
    {
        var lower = message.Trim().ToLowerInvariant();
        var actions = new List<ChatActionDto>();
        var dataSourcesUsed = new List<string>();

        // Phase 2 live-data fallback triggers even when Gemini API key is not set
        string? matchedTool = null;
        if (lower.Contains("attendance") && profile.AllowedDataTools.Contains("get_my_attendance"))
            matchedTool = "get_my_attendance";
        else if ((lower.Contains("timetable") || lower.Contains("schedule")) && profile.AllowedDataTools.Contains("get_my_timetable"))
            matchedTool = "get_my_timetable";
        else if ((lower.Contains("timetable") || lower.Contains("schedule")) && profile.AllowedDataTools.Contains("get_my_teaching_timetable"))
            matchedTool = "get_my_teaching_timetable";
        else if (lower.Contains("fee") && profile.AllowedDataTools.Contains("get_my_fee_status"))
            matchedTool = "get_my_fee_status";
        else if (lower.Contains("exam") && profile.AllowedDataTools.Contains("get_upcoming_exams"))
            matchedTool = "get_upcoming_exams";
        else if (lower.Contains("holiday") && profile.AllowedDataTools.Contains("get_upcoming_holidays"))
            matchedTool = "get_upcoming_holidays";
        else if ((lower.Contains("summary") || lower.Contains("kpi") || lower.Contains("stats")) && profile.AllowedDataTools.Contains("get_dashboard_summary"))
            matchedTool = "get_dashboard_summary";
        else if ((lower.Contains("syllabus") || lower.Contains("chapter")) && profile.AllowedDataTools.Contains("get_syllabus_topics"))
            matchedTool = "get_syllabus_topics";

        if (matchedTool != null)
        {
            var dataResult = await ExecuteToolAsync(matchedTool, default, userContext, profile, actions, dataSourcesUsed, cancellationToken);
            var serialized = JsonSerializer.Serialize(dataResult, JsonOptions);
            return new ChatMessageResponseDto
            {
                SessionId = sessionId,
                ResolvedRole = profile.DisplayName,
                UsedAiModel = false,
                DataSourcesUsed = dataSourcesUsed,
                Reply = $"Here is your live **{string.Join(", ", dataSourcesUsed)}** data from the CMS:\n\n```json\n{serialized}\n```",
                Actions = actions,
                Suggestions = profile.QuickActions
            };
        }

        // Rule-based navigation matching
        foreach (var (route, label) in profile.AllowedRoutes)
        {
            var keywords = label.ToLowerInvariant().Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (keywords.Any(k => k.Length > 3 && lower.Contains(k)))
            {
                actions.Add(new ChatActionDto
                {
                    Type = "NAVIGATE",
                    Payload = new Dictionary<string, object?>
                    {
                        ["route"] = route,
                        ["label"] = label
                    }
                });

                return new ChatMessageResponseDto
                {
                    SessionId = sessionId,
                    ResolvedRole = profile.DisplayName,
                    UsedAiModel = false,
                    Reply = $"Navigating you to **{label}** (`{route}`).",
                    Actions = actions,
                    Suggestions = profile.QuickActions
                };
            }
        }

        var statusNote = aiErrorOccurred
            ? "The AI service is temporarily unreachable right now."
            : "The Gemini API key is not configured yet in `appsettings.json` (`ChatbotSettings:GeminiApiKey`).";

        var routeHelp = string.Join(", ", profile.AllowedRoutes.Values.Take(5));
        return new ChatMessageResponseDto
        {
            SessionId = sessionId,
            ResolvedRole = profile.DisplayName,
            UsedAiModel = false,
            Reply = $"{statusNote}\n\nAs your **{profile.PersonaTitle}**, I can still fetch live CMS data (attendance, timetable, exams, holidays) or navigate to: **{routeHelp}**.",
            Actions = actions,
            Suggestions = profile.QuickActions
        };
    }

    private VerifiedUserContext ExtractUserContext(ClaimsPrincipal user)
    {
        return new VerifiedUserContext(
            UserId: _jwtTokenHelper.GetUserId(user),
            StudentId: _jwtTokenHelper.GetStudentId(user),
            StaffId: _jwtTokenHelper.GetStaffId(user),
            CollegeId: _jwtTokenHelper.GetCollegeId(user),
            UserName: user.FindFirstValue(ClaimTypes.Name) ?? user.FindFirstValue("unique_name") ?? "User",
            RoleKey: ResolveRoleKey(user));
    }

    private string ResolveRoleKey(ClaimsPrincipal user)
    {
        var rawRole = (_jwtTokenHelper.GetRole(user) ?? string.Empty).Trim().ToLowerInvariant();
        if (rawRole.Contains("student")) return "student";
        if (rawRole.Contains("parent")) return "parent";
        if (rawRole.Contains("teacher") || rawRole.Contains("faculty") || rawRole.Contains("lecturer")) return "faculty";
        if (rawRole.Contains("super")) return "admin";
        if (rawRole.Contains("admin") || rawRole.Contains("principal")) return "admin";
        return "general";
    }

    private static RoleChatProfile GetRoleProfile(string roleKey) => roleKey switch
    {
        "student" => new RoleChatProfile(
            DisplayName: "Student",
            PersonaTitle: "Student Study & Campus Assistant",
            WelcomeMessage: "Hi! I can check your live attendance, timetable, exams, and fees, summarize topics, clear doubts, or navigate your portal.",
            SystemInstructions: """
                - Act as a friendly, encouraging academic tutor and campus guide.
                - Summarize topics with clear bullet points, key formulas, and short takeaways.
                - Clear doubts step-by-step; encourage understanding instead of giving bare answers.
                - Use live CMS tools when the student asks about their attendance, timetable, fees, syllabus chapters, upcoming exams, or holidays.
                """,
            AllowedRoutes: new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["/student-dashboard"] = "Student Dashboard",
                ["/student-dashboard/timetable"] = "Class Timetable",
                ["/student-dashboard/attendance"] = "My Attendance",
                ["/student-dashboard/examinations"] = "Examinations Schedule",
                ["/student-dashboard/question-papers"] = "Question Papers",
                ["/student-dashboard/results"] = "Exam Results",
                ["/student-dashboard/fees"] = "Fee Details",
                ["/student-dashboard/holidays"] = "College Holidays",
                ["/student-dashboard/certificates"] = "Certificates",
                ["/student-dashboard/profile"] = "Student Profile"
            },
            AllowedDataTools: new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "get_my_attendance",
                "get_my_timetable",
                "get_my_fee_status",
                "get_syllabus_topics",
                "get_upcoming_exams",
                "get_upcoming_holidays"
            },
            QuickActions: new List<ChatQuickActionDto>
            {
                new() { Label = "My live attendance", Prompt = "Show my current subject-wise attendance percentage" },
                new() { Label = "My timetable", Prompt = "Show my class timetable" },
                new() { Label = "Upcoming exams", Prompt = "What are my upcoming exams?" },
                new() { Label = "Summarize a topic", Prompt = "Can you summarize the key concepts of Newton's Laws of Motion in simple bullet points?" }
            }),

        "faculty" => new RoleChatProfile(
            DisplayName: "Faculty",
            PersonaTitle: "Faculty Teaching Assistant",
            WelcomeMessage: "Hello! I can fetch your teaching timetable and exam duties, draft lesson plans/quizzes, or open attendance and marks entry.",
            SystemInstructions: """
                - Act as an efficient, professional teaching assistant for junior college faculty.
                - Help prepare lecture outlines, revision notes, and practice MCQs/short questions.
                - Use live CMS tools when asked about teaching timetable, exam duties, or holidays.
                """,
            AllowedRoutes: new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["/faculty-dashboard"] = "Faculty Dashboard",
                ["/faculty-dashboard/timetable"] = "Teaching Timetable",
                ["/faculty-dashboard/classes"] = "My Classes",
                ["/faculty-dashboard/attendance"] = "Student Attendance",
                ["/faculty-dashboard/marks"] = "Marks Entry",
                ["/faculty-dashboard/exam-duties"] = "Exam Duties",
                ["/faculty-dashboard/leave"] = "Leave Management",
                ["/faculty-dashboard/payslips"] = "Payslips"
            },
            AllowedDataTools: new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "get_my_teaching_timetable",
                "get_my_exam_duties",
                "get_syllabus_topics",
                "get_upcoming_holidays"
            },
            QuickActions: new List<ChatQuickActionDto>
            {
                new() { Label = "My teaching timetable", Prompt = "Show my teaching timetable" },
                new() { Label = "My exam duties", Prompt = "Check my upcoming exam invigilation duties" },
                new() { Label = "Draft a 5-MCQ quiz", Prompt = "Create 5 multiple-choice practice questions with answers on Thermodynamics." },
                new() { Label = "Mark attendance", Prompt = "Open student attendance page" }
            }),

        "parent" => new RoleChatProfile(
            DisplayName: "Parent",
            PersonaTitle: "Parent Portal Assistant",
            WelcomeMessage: "Welcome! I can check upcoming college exams and holidays, or navigate you to your child's attendance, results, and fee payments.",
            SystemInstructions: """
                - Act as a clear, supportive advisor for parents.
                - Help parents check upcoming exams/holidays and navigate to attendance, academics, fees, and announcements.
                """,
            AllowedRoutes: new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["/parent-dashboard"] = "Parent Dashboard",
                ["/parent-dashboard/attendance"] = "Child Attendance",
                ["/parent-dashboard/academics"] = "Academics & Results",
                ["/parent-dashboard/examinations"] = "Examinations",
                ["/parent-dashboard/fees"] = "Fee Payments",
                ["/parent-dashboard/timetable"] = "Timetable",
                ["/parent-dashboard/announcements"] = "Announcements"
            },
            AllowedDataTools: new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "get_upcoming_exams",
                "get_upcoming_holidays"
            },
            QuickActions: new List<ChatQuickActionDto>
            {
                new() { Label = "Upcoming exams", Prompt = "What are the upcoming exams?" },
                new() { Label = "View attendance", Prompt = "Open attendance page" },
                new() { Label = "Check fees", Prompt = "Go to fee payments" }
            }),

        "admin" => new RoleChatProfile(
            DisplayName: "Admin",
            PersonaTitle: "CMS Operations Assistant",
            WelcomeMessage: "Hello Admin! I can summarize live campus KPIs, check upcoming exams/holidays, draft notices, or navigate to any CMS module.",
            SystemInstructions: """
                - Act as a concise, analytical administrative operations assistant.
                - Use `get_dashboard_summary` when asked for campus stats, attendance overview, or today's highlights.
                - Help draft official student/parent circulars and navigate CMS modules.
                """,
            AllowedRoutes: new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["/admin-dashboard"] = "Admin Dashboard",
                ["/admin-dashboard/students"] = "Student Management",
                ["/admin-dashboard/faculty"] = "Faculty Management",
                ["/admin-dashboard/attendance"] = "Attendance",
                ["/admin-dashboard/examinations"] = "Examinations",
                ["/admin-dashboard/marks-entry"] = "Marks Entry",
                ["/admin-dashboard/results"] = "Results",
                ["/admin-dashboard/fees"] = "Fee Management",
                ["/admin-dashboard/reports"] = "Reports & Analytics",
                ["/admin-dashboard/settings"] = "Settings"
            },
            AllowedDataTools: new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "get_dashboard_summary",
                "get_upcoming_exams",
                "get_upcoming_holidays",
                "get_syllabus_topics"
            },
            QuickActions: new List<ChatQuickActionDto>
            {
                new() { Label = "Live campus summary", Prompt = "Give me today's campus dashboard summary" },
                new() { Label = "Upcoming exams", Prompt = "List upcoming examinations" },
                new() { Label = "Draft notice", Prompt = "Draft a short circular announcing mid-term exam dates next Monday." },
                new() { Label = "Open students", Prompt = "Go to student management" }
            }),

        _ => new RoleChatProfile(
            DisplayName: "Staff",
            PersonaTitle: "CMS Assistant",
            WelcomeMessage: "Hello! How can I help you navigate or use the CMS today?",
            SystemInstructions: "Provide clear, helpful guidance and CMS assistance within the user's permissions.",
            AllowedRoutes: new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["/"] = "Home"
            },
            AllowedDataTools: new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "get_upcoming_holidays"
            },
            QuickActions: new List<ChatQuickActionDto>
            {
                new() { Label = "Upcoming holidays", Prompt = "Show upcoming college holidays" },
                new() { Label = "How can you help?", Prompt = "What can you help me with in this application?" }
            })
    };

    private sealed record VerifiedUserContext(
        int? UserId,
        int? StudentId,
        int? StaffId,
        int? CollegeId,
        string UserName,
        string RoleKey);

    private sealed record RoleChatProfile(
        string DisplayName,
        string PersonaTitle,
        string WelcomeMessage,
        string SystemInstructions,
        Dictionary<string, string> AllowedRoutes,
        HashSet<string> AllowedDataTools,
        List<ChatQuickActionDto> QuickActions);
}
