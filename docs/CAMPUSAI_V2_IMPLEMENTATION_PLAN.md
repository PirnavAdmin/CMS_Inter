# CampusAI v2 — Dynamic, Command-Driven & Web-Grounded Implementation Plan

This document outlines the root-cause fixes and full implementation plan to upgrade **CampusAI** in **CMS Central** based on your requirements:
1. Clear, message-specific responses.
2. Zero hardcoded/boilerplate replies.
3. Full role-scoped application control driven **strictly by user commands**.
4. Automatic web search + analysis for anything beyond CMS Central.
5. High-value UX, security, and intelligence improvements.

---

## 1. Root-Cause Diagnosis (Why You Saw Repeated Canned Messages)

Based on inspection of `Backend/src/CollegeManagement.API/appsettings.json`, `ChatbotService.cs`, and `WebSearchService.cs`:

1. **AI Model & Web Search Keys Are Unconfigured (`appsettings.json` lines 107, 113):**
   - `ChatbotSettings:GeminiApiKey` is `"YOUR_GEMINI_API_KEY"` and `WebSearchApiKey` is `"YOUR_TAVILY_OR_BRAVE_API_KEY"`.
   - Because `IsAiConfigured()` returns `false`, `ChatbotService.ProcessMessageAsync` skips `CallGeminiWithToolsAsync` completely and enters the hardcoded fallback `BuildLiveAssistantResponseAsync`.
2. **Hardcoded Boilerplate & Rigid Keyword Matching (`ChatbotService.cs` lines 2140–2345, 2548–2573):**
   - `FindBestMatchingRoute` uses exact word matching, so `"open attendence"` (typo) scored `0` and failed to navigate.
   - Queries like `"who is absent today"` had no admin absentee-list tool wired (`AllowedDataTools` only exposed summary counts), so it fell through to the generic hardcoded `"I hear you — regarding ..."` template.
   - `TryAnswerProjectArchitectureQuestion` and `FormatToolResultAsMarkdown` rely on hardcoded text templates instead of letting the LLM generate natural responses.

---

## 2. Target Architecture

```text
User Command (Text / Voice / Active Screen Context)
   │
   ▼
Frontend (ChatbotWidget + PageContextBridge)
   │  Sends: message, sessionId, activeRoute, activeFilters (campus/year/section)
   ▼
Backend: ChatbotController [Authorize]
   │  Extracts verified UserId, Role, StudentId, StaffId, CampusId from JWT
   ▼
ChatbotService (LLM-First Orchestrator — NO hardcoded replies)
   ├──► Intent 1: CMS Data Query (e.g., "who is absent today")
   │      └─► Calls role-allowed C# read tools (DB / Services) ─► LLM summarizes clearly
   │
   ├──► Intent 2: Explicit App Control Command (e.g., "open attendence", "export defaulters")
   │      └─► Fuzzy + RBAC-validated action tool ─► Returns UI Action(s) to execute
   │      └─► Write commands (e.g., "publish notice") ─► Returns CONFIRM_ACTION card first
   │
   └──► Intent 3: Beyond CMS Central (e.g., "latest CBSE exam circular", "explain osmosis")
          └─► Automatically invokes Web Search + Fetch Webpage ─► LLM analyzes & answers
```

---

## 3. Detailed Implementation Plan

### Phase 1 — Remove Hardcoded Messages & Activate True LLM Intelligence
**Goal:** Every reply is dynamically generated for the exact user message.

1. **Configure API Keys Securely:**
   - Store `ChatbotSettings:GeminiApiKey` via `dotnet user-secrets` (dev) and environment variables (prod).
   - Add a startup/health indicator (`GET /api/v1/chatbot/capabilities` -> `aiConfigured: true/false`) so the UI clearly shows if the AI engine is offline instead of sending fake canned answers.
2. **Eliminate Boilerplate Fallback Trees (`ChatbotService.cs`):**
   - Remove the generic `"I hear you — regarding ..."` template and large hardcoded workflow strings (`TryAnswerProjectArchitectureQuestion`).
   - Keep **only** a small deterministic command parser for unambiguous navigation/data commands when the external LLM is temporarily unreachable, and otherwise return a clear, honest service-status message (`"CampusAI is temporarily unavailable..."`).
3. **Dynamic Persona & Context Prompting:**
   - Pass only:
     - Verified role + permissions list.
     - Current page route + active filters (`CampusId`, `AcademicYearId`, `SectionId`, `SubjectId`) from Frontend `PageContext`.
     - Strict formatting rules: answer the exact question directly, concisely, and never invent records.

---

### Phase 2 — Fix Missing Live Data Tools (e.g., `"who is absent today"`)
**Goal:** Every role can query real, live, granular CMS records relevant to their portal.

1. **Add Missing Role-Scoped Read Tools in `ChatbotService.cs`:**
   - **Admin / Principal / Faculty:**
     - `get_todays_absentees(date?, sectionId?, type = "students" | "staff")`: Queries `IAttendanceService` / `IDashboardService.GetStudentsAttendanceTodayAsync` & `GetStaffAttendanceTodayAsync` + section-level absent student list.
     - `get_attendance_defaulters(thresholdPercent = 75, sectionId?)`: Queries `IAttendanceService.GetAttendanceDefaultersAsync`.
     - `get_pending_leave_approvals()`: Queries `ILeaveManagementService` for pending staff/student leaves.
     - `get_fee_collection_summary(dateRange?)`: Queries `IFeeService` / `IDashboardService`.
   - **Student:** `get_my_attendance`, `get_my_timetable`, `get_my_results`, `get_my_fee_status`, `get_syllabus_topics`, `get_upcoming_exams`.
   - **Parent:** `get_ward_attendance`, `get_ward_results`, `get_ward_fees` (strictly verified against parent-student mapping in DB).
   - **Other Portals (Exam Cell, Warden, Transport, Canteen, Inventory, Accountant):** Wire each portal's existing service read methods into dedicated tools.
2. **LLM Synthesis Over Raw JSON:**
   - Pass structured JSON from the C# tool back to Gemini in the multi-turn loop so Gemini writes a clean, human-readable summary (e.g., *"Today (11 Dec), 14 students are absent across MPC-1A and BiPC-2B..."*) with a follow-up navigation chip if useful.

---

### Phase 3 — Overall Application Control (Strictly on User Commands Only)
**Goal:** Control every module, tab, filter, modal, and export across the app, strictly matching user intent and role RBAC.

1. **Enforce Command-Only Execution Rules:**
   - In the system prompt and tool descriptions:
     - **Rule:** *"ONLY invoke `navigate_to`, `open_modal`, `apply_filter`, or `prepare_write_action` when the user gives an explicit command (e.g., 'open...', 'go to...', 'filter by...', 'create...', 'export...'). Never trigger UI actions on informational questions."*
2. **Typo-Tolerant Route & Module Registry:**
   - Upgrade `FindBestMatchingRoute` with **Levenshtein / Damerau-Levenshtein fuzzy matching** (edit distance <= 2) + synonym aliases (e.g., `"attendence"` -> `"attendance"`, `"fees"` -> `"fee management"`, `"marks"` -> `"marks entry"`).
   - Sync the route & module catalog with Frontend RBAC (`useEffectivePermissions`) so the chatbot never tries to open a route the user lacks permission for.
3. **Expand Frontend Action Bus (`useChatActions.js` + Portal Listeners):**
   - `NAVIGATE`: Navigate to any role-permitted route + optional query/tab (`?tab=defaulters`).
   - `OPEN_MODAL`: Dispatch typed window/store events (`OPEN_APPLY_LEAVE`, `OPEN_CREATE_NOTICE`, `OPEN_ADD_STUDENT`, `OPEN_MARK_ATTENDANCE`, `OPEN_PAY_FEE`).
   - `APPLY_FILTER`: Update active page filters (date, section, subject, status = `absent`).
   - `EXPORT_DATA`: Trigger PDF/Excel export on the active module when commanded (e.g., *"export today's absentees as Excel"*).
   - `CONFIRM_ACTION`: Mandatory inline **Confirm / Cancel** card in `ChatbotWidget.jsx` for all write/state-changing commands (publishing notices, approving leave, marking attendance, creating fees).

---

### Phase 4 — Automatic Web Search & Analysis for Beyond-App Queries
**Goal:** Seamless web research without requiring the user to toggle anything manually.

1. **Zero-Config Google Search Grounding OR Multi-Provider `WebSearchService`:**
   - **Option A (Recommended — Zero extra API key):** Enable Gemini's native `google_search` grounding tool for out-of-scope queries, or combine it with `WebSearchService`.
   - **Option B (Explicit Tavily/Brave + Webpage Fetch):** Configure `ChatbotSettings:WebSearchApiKey` and keep `search_web` + `fetch_webpage` tools.
2. **Automatic Intent Classification in LLM Prompt:**
   - Instruct Gemini:
     - If the query is about **CMS Central records or app actions** -> use CMS tools only (never search the web for internal college data).
     - If the query is **beyond the application** (general knowledge, CBSE/State board syllabus updates, scholarship news, math/physics concepts, coding, current events) -> **automatically** invoke `search_web`, read top URLs via `fetch_webpage` when deeper detail is needed, analyze the sources, and present a clear, structured response with clickable citations.

---

## 4. Recommended Suggestions to Include

1. **Active-Screen Context Bridge:** Automatically attach the user's currently selected `Campus`, `AcademicYear`, `Section`, or `StudentId` from React Context (`AcademicContext`, `CampusContext`) into `pageContext` so commands like *"who is absent in this class?"* work without typing the class name again.
2. **Voice Command Normalization:** Clean up speech-to-text transcripts (common misspellings like `"attendence"`, `"timetable"`, `"hall ticket"`) before matching or sending to the LLM.
3. **Actionable Result Cards:** When returning lists (e.g., absent students or defaulters), render clickable mini-chips (`View Profile`, `Open Attendance Register`) directly under the message.
4. **Role-Scoped Quick Suggestions (Dynamic):** After every answer, let the LLM return 2–3 context-aware follow-up chips relevant to the conversation instead of static quick-action buttons.
5. **Audit Trail & Rate Limiting:**
   - Log every chatbot-triggered write confirmation (`UserId`, `Role`, `ToolName`, `Timestamp`) into `AuditLogs`.
   - Enforce per-user rate limiting (e.g., 20 requests/min) and daily token quotas per role.
6. **Streaming Responses (`SignalR`):** Use the existing SignalR infrastructure so long explanations and web-search analyses stream word-by-word instead of waiting for the full response.

---

## 5. Execution Checklist (Next Files to Update)

| Order | File | Change |
| :--- | :--- | :--- |
| 1 | `Backend/.../appsettings.json` / User Secrets | Set valid `GeminiApiKey` (and `WebSearchApiKey` or enable Gemini Search Grounding). |
| 2 | `Backend/.../Services/Implementations/ChatbotService.cs` | Remove hardcoded boilerplate & workflow essays; add `get_todays_absentees`, `get_attendance_defaulters`, `get_pending_leave_approvals`; add Levenshtein fuzzy matching; enforce command-only prompt rules; auto-invoke web search for out-of-scope queries. |
| 3 | `Backend/.../Services/Implementations/WebSearchService.cs` | Add optional free/fallback search or Gemini Search Grounding integration + clean error reporting. |
| 4 | `Frontend/src/components/chatbot/ChatbotWidget.jsx` | Pass active `CampusContext` / `AcademicContext` in `pageContext`; render clickable action/citation/confirmation cards cleanly. |
| 5 | `Frontend/src/components/chatbot/useChatActions.js` | Support `NAVIGATE` (with query/tab), `OPEN_MODAL`, `APPLY_FILTER`, `EXPORT_DATA`, and `CONFIRM_ACTION`. |
| 6 | Module Pages (Attendance, Leave, Notices, Fees) | Subscribe to `cms:chatbot-modal` and `cms:chatbot-filter` events so commands control the screen live. |
