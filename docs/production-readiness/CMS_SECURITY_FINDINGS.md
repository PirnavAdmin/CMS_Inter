# CMS Security Findings Register

| Finding ID | Severity | Phase | Root Cause | Affected Files | Implemented Remediation | Verification | Remaining Risk / Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SEC-01A-01 | Critical | 01A | Hardcoded fallback JWT signing key (`a_very_long_secure_secret_key_of_at_least_32_characters_long`) in startup and token helper | `Backend/src/CollegeManagement.API/Program.cs`, `Backend/src/CollegeManagement.API/Helpers/JwtTokenHelper.cs` | Removed fallback key; startup and `GenerateToken` now require `JwtSettings:Key` >= 32 bytes from configuration/env | `dotnet build` passed; static scan 0 matches | Rotate `JwtSettings:Key` via environment variables / User Secrets before production deployment |
| SEC-01A-02 | Critical | 01A | 5 long-lived backend JWTs embedded in frontend source and auto-swapped for `mock-`/`demo-` tokens | `Frontend/src/modules/auth/authStorage.js`, `Frontend/src/api/apiClient.js` | Removed all `BACKEND_*_JWT` constants, auto-upgrade branches, and dead `_adminRetry` header logic | `vite build` passed; static scan 0 matches | Users must authenticate via `/api/Auth/login` |
| SEC-01A-03 | High | 01A | Hardcoded Aiven & Hostinger database connection strings and passwords in utility projects | `Backend/scratch_db/Program.cs`, `Backend/src/DBTest/DeployPayrollSPs.cs`, `DeployRoleModules.cs`, `DeployRoles.cs`, `TestAutoSchedule.cs` | Replaced literal connection strings with `Environment.GetEnvironmentVariable("CMS_DB_CONNECTION_STRING")` | `dotnet build` passed; static scan 0 matches | **Credential Rotation Required:** Rotate previously committed Aiven & Hostinger DB passwords (tracked in git history) |
| SEC-01A-04 | Medium | 01A | Silent `catch` block in `JwtBearerEvents.OnTokenValidated` swallowed DB active-status check failures | `Backend/src/CollegeManagement.API/Program.cs` | Added structured warning logging via `ILoggerFactory` without logging tokens/credentials | `dotnet build` passed | Transient DB errors still preserve availability while surfacing alerts in logs |

## Credential Rotation Plan (Owner Action Required)
1. **Aiven MySQL & Hostinger MySQL (`scratch_db` / `DBTest`):** Rotate database user passwords previously committed in utility files.
2. **JWT Signing Key (`JwtSettings:Key`):** Generate a new 64+ character cryptographic secret per environment and inject via `JwtSettings__Key` environment variable (do not commit to `appsettings.json`).
3. **Production Deployment:** Ensure `appsettings.json` does not retain non-placeholder SMTP, Razorpay, Redis, or Gemini secrets (to be finalized in Phase 02).

## Phase 01B Findings

| Finding ID | Severity | Phase | Root Cause | Affected Files | Implemented Remediation | Verification | Remaining Risk / Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SEC-01B-01 | High | 01B | Authenticated non-SuperAdmin requests with missing `CollegeId` claim fell through `TenantResolutionMiddleware` without rejection when `AllowDefaultFallback=false`; anonymous `X-College-Id` resolution skipped `IsActive` check | `Backend/src/CollegeManagement.API/Middleware/TenantResolutionMiddleware.cs` | Added 403 block for missing `CollegeId` claim when `AllowDefaultFallback=false`, and enforced `byId.IsActive` check on anonymous `X-College-Id` resolution | `dotnet build` passed | Single-DB mode (`IsMultiTenancyEnabled=false`) preserves existing behavior |
| SEC-01B-02 | Medium | 01B | `NonTeachingDepartmentController.ResolveCampusId()` silently fell back to `CampusId = 1` when claim was missing | `Backend/src/CollegeManagement.API/Controllers/V1/NonTeachingDepartmentController.cs` | Changed fallback to `null` and returned 400 when campus context is missing | `dotnet build` passed | Prevents cross-campus data leakage to Campus 1 |
| SEC-01B-03 | Medium | 01B | `StaffController.GetStaffPhoto(int id)` is `[AllowAnonymous]` allowing unauthenticated photo enumeration by ID | `Backend/src/CollegeManagement.API/Controllers/V1/StaffController.cs` | Documented for coordinated frontend/backend upload-security remediation in Phase 01D (`<img>` tags currently request `/api/v1/staff/photo/{id}` without bearer headers) | Code inspection | Scheduled for Phase 01D |

## Phase 01C Findings

| Finding ID | Severity | Phase | Root Cause | Affected Files | Implemented Remediation | Verification | Remaining Risk / Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SEC-01C-01 | Critical | 01C | `Frontend/vite.config.js` (`getMysqlPool` in `examCellShieldPlugin`) embedded Aiven cloud MySQL credentials and bypassed authenticated backend APIs in dev server middleware | `Frontend/vite.config.js` | Verified backend `/api/v1/results/analytics` (`ResultsController.cs`) and all other module routes exist; removed `mysql2/promise`, `getMysqlPool()`, and `examCellShieldPlugin` | `vite build` passed; static scan 0 matches | Rotate previously committed Aiven DB password |
| SEC-01C-02 | Medium | 01C | Hardcoded `https://getting-iodize-mom.ngrok-free.dev` fallback in `Frontend/vite.config.js` and `Frontend/src/config/env.js` | `Frontend/vite.config.js`, `Frontend/src/config/env.js` | Replaced ngrok fallback with `http://localhost:5000` (dev only) and `""` (production, requiring `VITE_API_BASE_URL` or same-origin `/api`) | `vite build` passed; static scan 0 matches | Configure `VITE_API_BASE_URL` in production `.env` (Phase 02) |

## Phase 01D Findings

| Finding ID | Severity | Phase | Root Cause | Affected Files | Implemented Remediation | Verification | Remaining Risk / Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SEC-01D-01 | High | 01D | `CanteenPaymentsController.Webhook()` accepted unsigned payloads and logged raw webhook payloads; `GetStatus` fell back across all campuses (`campusId=0`) | `Backend/src/CollegeManagement.API/Controllers/V1/Canteen/CanteenPaymentsController.cs` | Enforced fail-closed `X-Razorpay-Signature` HMAC-SHA256 verification (`FixedTimeEquals`), removed raw payload logging, and restricted `campusId=0` fallback to `Super Admin` | `dotnet build` passed | Configure `Razorpay:WebhookSecret` in production env |
| SEC-01D-02 | High | 01D | `/uploads` static middleware only blocked `/uploads/offer-letters`, leaving private subdirectories (`staff-documents`, `submissions`, `student-documents`, `certificates`, `kyc`, `reimbursements`) directly servable | `Backend/src/CollegeManagement.API/Program.cs` | Blocked direct anonymous static serving for all private upload subdirectories with `403 Forbidden` | `dotnet build` passed | Authenticated controller download endpoints remain functional |
| SEC-01D-03 | Medium | 01D | `AppUrlResolver.GetFrontendBaseUrl()` fell back to `http://<LAN-IP>:5173` in production if `FrontendUrl`/`AppUrl` omitted, and did not read `App:ClientUrl` | `Backend/src/CollegeManagement.API/Helpers/AppUrlResolver.cs` | Added `App:ClientUrl` lookup and restricted LAN IP `:5173` fallback to `Development` only | `dotnet build` passed | Production requires `App:ClientUrl` or `PaymentGateway:BaseAppUrl` |

## Phase 01E Live Security Regression Results (`http://127.0.0.1:5199` against local MySQL)

| Test Case | Endpoint / Target | Expected | Observed | Status |
| --- | --- | --- | --- | --- |
| Public Landing | `GET /api/v1/landing-page/public` | `200` | `200` | PASS |
| Unauthenticated Admin | `GET /api/Admin` | `401` | `401` | PASS |
| Tampered JWT | `GET /api/Admin` (`Bearer invalid.jwt.token`) | `401` | `401` | PASS |
| Invalid Login | `POST /api/Auth/login` | `401` | `401` | PASS |
| Private Upload (`staff-documents`) | `GET /uploads/staff-documents/test.pdf` | `403` | `403` | PASS |
| Private Upload (`offer-letters`) | `GET /uploads/offer-letters/test.pdf` | `403` | `403` | PASS |
| Private Upload (`certificates`) | `GET /uploads/certificates/test.pdf` | `403` | `403` | PASS |
| Unsigned Canteen Webhook | `POST /api/v1/canteen-payments/webhook` | `401` | `401` | PASS |
| Invalid Sig Canteen Webhook | `POST /api/v1/canteen-payments/webhook` | `401` | `401` | PASS |
| Unauthenticated NonTeaching Portal | `GET /api/v1/non-teaching/department-portal/data` | `401` | `401` | PASS |
