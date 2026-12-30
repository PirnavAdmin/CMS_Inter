# CMS File-Level Change Plan & Applied Changes

| Phase | File | Change Summary |
| --- | --- | --- |
| 01A | `Backend/src/CollegeManagement.API/Program.cs` | Removed hardcoded fallback JWT signing key; added >= 32-byte startup validation; added warning log in `OnTokenValidated` catch block |
| 01A | `Backend/src/CollegeManagement.API/Helpers/JwtTokenHelper.cs` | Removed hardcoded fallback JWT signing key in `GenerateToken` |
| 01A | `Backend/scratch_db/Program.cs`, `Backend/src/DBTest/{DeployPayrollSPs,DeployRoleModules,DeployRoles,TestAutoSchedule}.cs` | Replaced hardcoded Aiven/Hostinger DB credentials and fallback JWT key with `Environment.GetEnvironmentVariable(...)` |
| 01A | `Frontend/src/modules/auth/authStorage.js`, `Frontend/src/modules/auth/services/authService.js`, `Frontend/src/api/apiClient.js` | Removed 5 embedded `BACKEND_*_JWT` constants, `mock-`/`demo-` auto-upgrade, offline mock login bypasses, and dead `_adminRetry` |
| 01B | `Backend/src/CollegeManagement.API/Middleware/TenantResolutionMiddleware.cs` | Blocked non-SuperAdmin tokens missing `CollegeId` when `AllowDefaultFallback=false`; enforced `IsActive` on anonymous `X-College-Id` |
| 01B | `Backend/src/CollegeManagement.API/Controllers/V1/NonTeachingDepartmentController.cs` | Removed unsafe `CampusId=1` fallback; return `400` when campus context is missing |
| 01C | `Frontend/vite.config.js`, `Frontend/src/config/env.js` | Removed `mysql2`/`getMysqlPool()` (Aiven creds), `examCellShieldPlugin`, and hardcoded `ngrok` fallback URL |
| 01D | `Backend/src/CollegeManagement.API/Controllers/V1/Canteen/CanteenPaymentsController.cs` | Added fail-closed `X-Razorpay-Signature` HMAC-SHA256 verification; removed raw payload logging; restricted `campusId=0` fallback to Super Admin |
| 01D | `Backend/src/CollegeManagement.API/Program.cs` | Blocked anonymous static `/uploads` access to private document directories (`staff-documents`, `submissions`, `student-documents`, `certificates`, `kyc`, `reimbursements`, `offer-letters`) |
| 01D | `Backend/src/CollegeManagement.API/Helpers/AppUrlResolver.cs` | Added `App:ClientUrl` lookup and restricted LAN IP `:5173` fallback to `Development` |
| 02 | `Backend/src/CollegeManagement.API/appsettings.Production.template.json`, `Frontend/.env.example`, `Frontend/.env.production.example` | Created sanitized production templates; removed `ngrok` URL from `.env.example` |
| 03 | `Backend/src/CollegeManagement.API/Program.cs` | Removed duplicate `AddDistributedMemoryCache()` and `AddSession()` overwriting Redis |
| 05 | `Backend/src/CollegeManagement.API/Program.cs`, `TenantResolutionMiddleware.cs`, `docs/production-readiness/deploy/*` | Added `/health` & `/health/ready` endpoints; created systemd, Nginx, and IIS templates |
| 06 | `Frontend/vite.config.js` | Added `manualChunks` vendor bundle splitting (-427 KB gzip on entry chunk) |
