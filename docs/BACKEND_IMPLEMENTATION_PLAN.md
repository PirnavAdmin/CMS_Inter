# Backend Implementation Plan — Roles, Permissions & Live Test Fixes

This document is a ready-to-execute handoff for the backend developer based on:
1. Full static code review of Auth & RBAC (`.NET 8 API` + MySQL stored procedures).
2. Live end-to-end portal testing across all roles (`http://localhost:5173`).

> **Note:** Several critical backend code fixes were already pushed in commit **`05a72667`**. Please pull `origin/main`, run `dotnet build`, and execute the remaining items below. **Do not commit DB connection strings.**

---

## 1. Immediate Verification & Database Migration (P0)

### 1.1 Pull & Build Backend
```bash
git pull origin main
dotnet build Backend/src/CollegeManagement.API/CollegeManagement.API.csproj
```
Verify commit `05a72667` builds cleanly (no `dotnet` SDK was available on the frontend test machine).

### 1.2 Execute SQL Migration Script (All Tenant DBs)
Follow [RBAC_SECURITY_FIXES_SQL_RUNBOOK.md](./RBAC_SECURITY_FIXES_SQL_RUNBOOK.md) and execute:
- `Backend/src/CollegeManagement.API/Database/Scripts/StoredProcedures/RoleModule/14_RBAC_Security_And_BugFixes.sql`

This script:
- Removes unintended **HOD** (`RoleId = 3`) `Delete` permissions on `Overview` and `Academic` modules.
- Adds `Roles.PermissionsVersion` (idempotent).
- Fixes `sp_GetRoleCards` to count real `Users.RoleId` assignments instead of `LIKE` heuristics.
- Fixes `sp_GetUserRoleAssignments` campus filter so campus-less users stop leaking across campuses.
- Recreates `sp_UpdateRolePermissions`, `sp_SaveUserPermissionOverrides`, and `sp_CheckUserModuleAction` with `utf8mb4_unicode_ci` collation fixes (prevents MySQL Error `1267`), View-dependency enforcement, `u.IsActive = 1`, no hardcoded `DEFINER="avnadmin"@"%"`, and `Super Admin`-only bypass.
- Adds optional 4-parameter screen-aware `sp_CheckUserModuleScreenAction` for Phase 2.

---

## 2. Live Bugs Discovered During Browser Testing (P0 / P1)

### 2.1 CRITICAL — Non-Teaching (`NTS001`) gets `403 Forbidden` on 10 own-portal endpoints
During live testing on `NTS001`, login succeeded (`200 OK`) and landed on `/non-teaching-dashboard`, **but every one of these calls returned `403 Forbidden`**:
- `GET /api/v1/roles/my-permissions` (**note:** this endpoint only requires `[Authorize]`!)
- `GET /api/v1/notifications?page=1&pageSize=50&unreadOnly=true`
- `GET /api/v1/canteen-wallets/me`
- `GET /api/v1/staff/1122`
- `GET /api/v1/staff/me`
- `GET /api/v1/staff-tasks/my`
- `GET /api/v1/staff-attendance/my-today`
- `GET /api/v1/staff-attendance/leave/my-history`
- `GET /api/v1/leave-categories`
- `GET /api/v1/staff-attendance/my-history?period=month`

**What to investigate & fix:**
1. Decode the JWT returned for `NTS001` at `POST /api/Auth/login` — verify `UserId`, `Role`, `CollegeId`, `StaffId` claims are populated and valid.
2. Check whether a global middleware/filter (e.g., tenant middleware, profile-completion gate, or `[Authorize]` role policy) is returning `403` before reaching `RoleManagementController.GetMyPermissions()`.
3. Confirm `Users`, `Staff`, and `Roles` rows for `NTS001` match (`IsActive = 1`, valid `RoleId`, valid `CollegeId`).
4. Ensure all **personal self-service endpoints** (`/my-permissions`, `/staff/me`, `/staff-attendance/my-*`, `/leave/my-*`, `/staff-tasks/my`, `/notifications`, `/canteen-wallets/me`, `/leave-categories`) allow **any authenticated active staff user** to access their **own** data without requiring admin module permissions.

### 2.2 HIGH — Principal (`narayanaminchala472@gmail.com`) missing campus assignment
- Login succeeded (`200 OK`), landed on `/principal-dashboard`.
- Dashboard displayed: `"Your assigned campus is not available. Dashboard data cannot be loaded."`
- **Fix:** Verify `Staff.CampusId` and `StaffCampusAssignments` rows for `narayanaminchala472@gmail.com`, and verify `AuthService.LoginAsync` returns `AssignedCampusIds` / `campusId` consistently.

### 2.3 MEDIUM — Inventory Manager (`2000032037cse@gmail.com`) missing self-service DB grants
- Login succeeded with `Inventory@123` (`Ndb8@kx!JgEReW` failed with `401`).
- `/api/v1/roles/my-permissions` did not include `View` grants for `profile`, `staff-leave-management`, `payroll` (own payslips), or `settings`.
- **Fix:** Seed self-service grants for `Inventory Manager`, `Non-Teaching`, `Hostel Warden`, `Driver`, `Exam Cell`, and `Accountant` roles (and split self-service permission keys from admin module keys — see Section 3.1).

### 2.4 MEDIUM — Warden initial load aborted requests
- On `/warden-dashboard`, 5 initial calls returned `net::ERR_ABORTED`:
  - `GET /api/v1/hostel/outpass-leave`
  - `GET /api/v1/hostel/transfer-vacate`
  - `GET /api/v1/hostel/attendance`
  - `GET /api/v1/hostel/fees`
  - `GET /api/v1/hostel/reports/students`
- **Fix:** Verify backend response time / query indexes on these 5 hostel endpoints (and confirm no timeout/cancellation issue under concurrent initial dashboard load).

### 2.5 Test Credentials Returning `401 Invalid Email or Password`
Confirm whether these accounts exist, are active, or had passwords rotated:
- `mukeshyedida@gmail.com` (`Admin`) — note: old code previously had a hardcoded fallback for `mukeshyedida1@gmail.com` which was removed for security in `05a72667`.
- `naveenponnapula0@gmail.com` (`Parent`) — `e2e.parent@pirnav.com` worked.
- `anusha987r@gmail.com` (`Exam Cell`) — `e2e.examcell@pirnav.com` worked.
- `penetirajesh123@gmail.com` (`Driver`).
- `dyavanapellinikhitha@gmail.com` (`Student`) — `codex31053105@gmail.com` worked.
- `2000032037cse@gmail.com` (`Inventory Manager`) — `Ndb8@kx!JgEReW` failed; `Inventory@123` worked.

---

## 3. RBAC Architecture Upgrades (P1 / P2)

### 3.1 Split Self-Service Permission Keys from Admin Module Keys
Currently, `ModuleKeyAliases` (`06_Role_Sidebar_Module_Key_Resolution.sql`) maps personal employee screens onto **full admin modules**:
- `driver-my-payslips`, `inventory-my-payslips` → `Payroll`
- `profile`, `driver-profile`, `accountant-profile`, `exam-cell-profile`, `inventory-profile` → `Dashboard`
- `parent-children` → `Student Management`
- `parent-fees-payments` → `Fee Management`
- `warden-my-attendance`, `driver-my-attendance`, `accountant-my-attendance`, `exam-cell-my-attendance` → `Staff Attendance`

**Action:**
1. Create dedicated canonical `SubModule` / `ScreenCode` entries for self-service views: `My Profile`, `My Attendance`, `My Leave`, `My Payslips`, `Holidays (View)`, `Academic Calendar (View)`.
2. Enforce **ownership scoping** in controllers/services (a user calling `/my-payslips` or `/staff/me` only ever reads rows where `UserId = currentUserId` or `StaffId = currentStaffId`).
3. Keep `Payroll`, `Staff Attendance`, `Staff Leave Approvals`, and `Holiday Management` strictly for admin/HR management roles.

### 3.2 Adopt Screen-Aware Authorization (`sp_CheckUserModuleScreenAction`)
- Update `IPermissionRepository.HasModulePermissionAsync` and `[RequirePermission(module, action, screen)]` to pass `ScreenCode` to `sp_CheckUserModuleScreenAction` (already created by script `14`).
- This closes the `MAX()` bug where `Edit` on 1 low-risk screen inside a `SubModule` passes `Edit` checks for every sibling screen in that `SubModule`.

### 3.3 Unify Admin Bypass Rules
Currently, bypasses disagree across layers:
- `RequirePermissionFilter.cs` (lines 80-88) bypasses **`Super Admin`, `Admin`, AND `Principal`**.
- SQL `sp_CheckUserModuleAction` (`14`) bypasses **`Super Admin` only**.
- Frontend `permissionUtils.jsx` bypasses `Super Admin` & `Admin` (and `Principal` does NOT bypass `/admin-dashboard/settings/roles-permissions`).

**Action:** Update `RequirePermissionFilter.cs` so only **`Super Admin`** bypasses DB checks (or explicitly document & lock `Admin`/`Principal` rows in the UI so toggles match runtime behavior).

### 3.4 Migrate Remaining Controllers to `[RequirePermission]`
- Currently only **32 of 107** controllers use `[RequirePermission]` (`54` use `[Authorize(Roles = ...)]`, rest use bare `[Authorize]`).
- Audit and migrate remaining write/sensitive controllers (and keep intentional `[AllowAnonymous]` endpoints like `LocationController` documented).

### 3.5 Multi-Tenant Ownership Enforcement in `PermissionRepository`
- Only `GetUserRoleAssignmentsAsync` currently filters by `collegeId`.
- Add `CollegeId` ownership checks to `GetRoleCardsAsync`, `GetRoleMembersAsync`, `GetUserRoleDetailsAsync`, `UpdateRolePermissionsAsync`, `AssignUserRoleAsync`, `RemoveUserRoleAsync`, `SaveUserPermissionOverridesAsync`, and `ResetUserPermissionOverridesAsync`.

### 3.6 Wire Super Admin Access Control Endpoints
- `Frontend/src/modules/super-admin/SuperAdminAccess/AccessPage.jsx` currently renders a hardcoded static roles list and mock scope matrix.
- Expose live platform-scoped RBAC API endpoints under `/api/v1/super-admin/roles*` so the Super Admin Access page can read/manage real data.

### 3.7 Persistent Multi-Instance Cache Invalidation & Automated Tests
- Use `Roles.PermissionsVersion` (added by script `14`) or Redis if scaling beyond 1 API instance (`RbacCacheKeys` currently uses in-process `IMemoryCache`).
- Expand `Backend/src/CollegeManagement.API/Tests/AuthorizationHarmonizationTester.cs` with automated regression tests covering:
  - Self-registration role allowlist (`Student`/`Parent` only)
  - `Admin` → `Super Admin` escalation blocked on all mutation endpoints
  - Screen-level isolation (`Edit` on screen A denied on screen B)
  - Instant JWT rejection on user deactivation and role reassignment
  - Cross-tenant isolation across colleges
  - `NTS001` non-teaching self-service endpoint access (`200 OK` on `/my-permissions` and own `/staff/me`)

---

## 4. Acceptance Checklist for Backend Sign-Off
- [ ] `dotnet build` succeeds with 0 errors on latest `main`
- [ ] `14_RBAC_Security_And_BugFixes.sql` executed on all tenant DBs + Section 9 verification queries pass
- [ ] `NTS001` returns `200 OK` (not `403`) on `/api/v1/roles/my-permissions` and all own self-service endpoints
- [ ] `Principal` (`narayanaminchala472@gmail.com`) has a valid campus assignment and dashboard loads without warning
- [ ] `GET /api/v1/roles/cards` returns `403` for all non-Admin/non-Super-Admin roles and `200` for `Admin` / `Super Admin`
- [ ] All stale/401 test accounts verified or passwords reset
- [ ] `GET /api/auth/users` returns `403` for Student/Parent/Faculty/Driver
- [ ] `POST /api/auth/register` rejects `role: "Admin"` and `role: "Super Admin"`
- [ ] `POST/PUT/DELETE /api/v1/fee-setup/fine-rules` returns `401` unauthenticated and `403` for unauthorized roles
