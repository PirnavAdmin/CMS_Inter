# Role-Aware Chatbot — Implementation Status & Teammate Handoff (Up to Phase 2 Complete)

## 1. Completed Scope (Phase 1 + Phase 2)

### Phase 1: Role-Aware AI Assistant & App Navigation
- **`Backend/src/CollegeManagement.API/Settings/ChatbotSettings.cs`**: Configuration model (`Enabled`, `Provider`, `GeminiApiKey`, `GeminiModel`, `MaxOutputTokens`, `Temperature`, `MaxHistoryMessages`).
- **`Backend/src/CollegeManagement.API/DTOs/Chatbot/ChatDtos.cs`**: Request/Response DTOs (`ChatMessageRequestDto`, `ChatMessageResponseDto`, `ChatPageContextDto`, `ChatActionDto`, `ChatCapabilitiesResponseDto`).
- **`Backend/src/CollegeManagement.API/Controllers/V1/ChatbotController.cs`**:
  - `GET /api/v1/chatbot/capabilities` — Returns role persona, welcome message, AI configuration status, and quick actions.
  - `POST /api/v1/chatbot/message` — Processes chat messages with verified JWT claims + conversation history + `pageContext`.
- **`Frontend/src/api/apiEndpoints.js` & `Frontend/src/api/chatbotApi.js`**: Frontend API service with graceful offline fallback.
- **`Frontend/src/components/chatbot/ChatbotWidget.jsx` & `ChatbotWidget.css`**: Floating CMS Assistant button & drawer with role badge, quick-action chips, live data pills, navigation pills, and automatic reset on role/user switch.
- **`Frontend/src/components/chatbot/useChatActions.js`**: Executes `NAVIGATE` and `OPEN_MODAL` UI control actions.
- **`Frontend/src/app/App.jsx`**: Mounted `<ChatbotWidget />` globally (hidden on public/auth routes).

### Phase 2: Live Read-Only CMS Database Tool Calling
Implemented in **`Backend/src/CollegeManagement.API/Services/Implementations/ChatbotService.cs`** using a multi-turn Gemini function-calling loop (up to 3 rounds) plus live-data fallback when `GeminiApiKey` is not yet configured:
- **Student Tools (scoped to JWT `StudentId` & `CollegeId`)**:
  - `get_my_attendance` → `IAttendanceService.GetStudentSubjectAttendanceAsync`
  - `get_my_timetable` → `ITimetableService.GetStudentTimetableAsync`
  - `get_my_fee_status` → `IFeeService.GetStudentFeeDetailsByStudentAsync`
  - `get_syllabus_topics` → `ISyllabusService.GetLookupsAsync`
  - `get_upcoming_exams` → `IDashboardService.GetUpcomingExaminationsAsync`
  - `get_upcoming_holidays` → `IDashboardService.GetUpcomingHolidaysAsync`
- **Faculty Tools (scoped to JWT `StaffId` & `CollegeId`)**:
  - `get_my_teaching_timetable` → `ITimetableService.GetFacultyTimetableAsync`
  - `get_my_exam_duties` → `IExaminationService.GetFacultyExamDutiesAsync`
  - `get_syllabus_topics`, `get_upcoming_holidays`
- **Parent Tools**:
  - `get_upcoming_exams`, `get_upcoming_holidays`
- **Admin Tools (scoped to JWT `CollegeId`)**:
  - `get_dashboard_summary` → `IDashboardService.GetSummaryAsync` + `GetTodaysHighlightsAsync`
  - `get_upcoming_exams`, `get_upcoming_holidays`, `get_syllabus_topics`

### How to Run & Test
1. Set your Gemini API key in `Backend/src/CollegeManagement.API/appsettings.json` under `ChatbotSettings:GeminiApiKey` (or via `dotnet user-secrets`).
2. Start the Backend API and Frontend Vite dev server, log in as any role, and click **CMS Assistant** in the bottom-right corner.

---

## 2. Remaining Implementation Plan (For Teammate — Phase 3 & Hardening)

### Step A: Persistent Chat History in MySQL
1. Add `ChatSession` and `ChatMessage` EF Core entities in `Backend/src/CollegeManagement.API/Models/Chatbot/`.
2. Add `DbSet<ChatSession>` and `DbSet<ChatMessage>` to `AppDbContext.cs` and create a database migration.
3. Add `GET /api/v1/chatbot/sessions` and `GET /api/v1/chatbot/history?sessionId=...` endpoints in `ChatbotController.cs` (filtered strictly by `UserId == currentUserId`).

### Step B: Deeper Application Control & Write-Action Confirmations (Phase 3)
1. **Modal & Table Filter Actions:** Extend `useChatActions.js` to dispatch `OPEN_MODAL` and `APPLY_FILTER` events listened to by specific pages (e.g., opening the Leave Request modal pre-filled with dates, or filtering Attendance by subject).
2. **Confirmation Gate for Write Operations:** For state-changing actions (e.g., applying for leave, publishing a notice), return `{ type: "CONFIRM_ACTION", payload: { summary, endpoint, method, body } }` and render an inline **Confirm / Cancel** card inside `ChatbotWidget.jsx` before executing.
3. **Parent Child-Specific Tools:** Resolve the authenticated parent's linked `StudentId`s from the DB and expose `get_ward_attendance` and `get_ward_fees`.

### Step C: UX & Production Hardening
1. **Rich Markdown Rendering:** Install `react-markdown` + `remark-gfm` in `Frontend/` to replace the lightweight formatter in `ChatbotWidget.jsx` for tables and nested lists.
2. **Rate Limiting:** Add an ASP.NET Core fixed-window/sliding-window rate limiter on `ChatbotController` (e.g., 20 requests/minute per `UserId`).
3. **SignalR Streaming (Optional):** Stream Gemini responses token-by-token via a `ChatbotHub` for long topic summaries.
4. **RAG on Uploaded Study Materials (Optional):** Index uploaded syllabus PDFs/notes using embeddings for full textbook/lecture-note Q&A.
