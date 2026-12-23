# RBAC Security & Bug Fixes — SQL Execution Runbook

This document contains the exact steps and notes for applying the **Roles & Permissions** database fixes **separately** against your MySQL database(s). No database connection was used during code changes.

## Script File

- [14_RBAC_Security_And_BugFixes.sql](../Backend/src/CollegeManagement.API/Database/Scripts/StoredProcedures/RoleModule/14_RBAC_Security_And_BugFixes.sql)
- Clean-install schema script also patched: [01_Unified_Roles_and_Permissions_Schema.sql](../Backend/src/CollegeManagement.API/Database/Scripts/StoredProcedures/RoleModule/01_Unified_Roles_and_Permissions_Schema.sql)

## Pre-Execution Checklist

1. **Take a backup** of: `Roles`, `Permissions`, `RolePermissions`, `UserPermissions`, `RoleModules`.
2. **Confirm target DB/tenant:** If running multi-tenant databases, execute the script against **every** tenant database (not only master).
3. **Preview HOD Delete rows** (Section 1 `SELECT`) before running the `DELETE`, so you know exactly what is removed.
4. **No special `DEFINER` privileges needed:** All procedures are created without `DEFINER="avnadmin"@"%"`.

## What the SQL Script Fixes

| Section | Fix |
|---|---|
| 1 | Removes unintended `Delete` grants given to **HOD** (`RoleId = 3`) on `Overview` and `Academic` modules (operator-precedence bug in script `01`). |
| 2 | Idempotently adds `Roles.PermissionsVersion` (`INT NOT NULL DEFAULT 1`) for future multi-instance cache invalidation. |
| 3 | Updates `sp_GetRoleCards` to count real `Users.RoleId` assignments instead of `LIKE '%HOD%'` / `LIKE '%Account%'` heuristics. |
| 4 | Fixes `sp_GetUserRoleAssignments` so campus filtering (`p_CampusId > 0`) no longer leaks campus-less records across campuses. |
| 5 | Recreates `sp_UpdateRolePermissions` with `utf8mb4_unicode_ci` collation fixes (prevents MySQL Error `1267`), View-dependency enforcement, clean `ScreenId=''` matching, and `PermissionsVersion` bump. |
| 6 | Recreates `sp_SaveUserPermissionOverrides` with `utf8mb4_unicode_ci` collation fixes, View-dependency enforcement, and symmetric `ScreenCode=''` handling. |
| 7 | Recreates `sp_CheckUserModuleAction` (same 3-parameter signature — backwards compatible with the API) with `utf8mb4_unicode_ci` collation safety, `u.IsActive = 1` check, and `Super Admin`-only bypass. |
| 8 | Adds `sp_CheckUserModuleScreenAction` (optional 4-parameter screen-aware procedure) ready for Phase 2 adoption once controllers supply `ScreenCode`. |
| 9 | Verification queries to confirm HOD cleanup, no duplicate role names, procedure definers, and real user counts. |

## Recommended Execution Order

1. Execute `14_RBAC_Security_And_BugFixes.sql` in MySQL Workbench / DBeaver / `mysql` CLI.
   > **Tip:** If your SQL client does not handle `DELIMITER //`, run the `DROP PROCEDURE` / `CREATE PROCEDURE` blocks using the client's stored-procedure runner or MySQL CLI.
2. Run the verification queries in **Section 9**.
   - Verify the HOD `Delete` query returns **0 rows**.
   - Verify no duplicate normalized `RoleName` entries exist.
   - Verify all 6 procedures exist without `avnadmin@%` as definer.
   - Spot-check `CALL sp_GetRoleCards(NULL, NULL, NULL, 0);`.
3. Restart/redeploy the updated Backend and Frontend builds.

## Important Compatibility Note

- The updated backend code is **backwards-compatible** with the existing stored procedure signatures (`sp_CheckUserModuleAction`, `sp_UpdateRolePermissions`, `sp_SaveUserPermissionOverrides`, `sp_GetRoleCards`, `sp_GetUserRoleAssignments`).
- **Exception to be aware of:** `sp_GetRoleCards` in Section 3 expects `p_IncludeInactive` (4 parameters), matching what [PermissionRepository.cs](../Backend/src/CollegeManagement.API/Repositories/Implementations/PermissionRepository.cs#L54) already passes (`p_CampusId`, `p_BoardId`, `p_AcademicYearId`, `p_IncludeInactive`).

## Summary of Companion Code Changes (Already Applied)

### Backend
- **Auth & Privilege Escalation:**
  - `AuthService.cs`: Removed hardcoded backdoor passwords and first-character case-flip check; removed email-substring `Super Admin` promotion in legacy JIT admin migration; restricted `POST /api/auth/register` to `Student` and `Parent`.
  - `AuthController.cs`: Restricted `GET /api/auth/users` to `Super Admin,Admin,Principal` and `GET /api/auth/user/{id}` to privileged roles or self.
  - `FineRuleController.cs`: Added `[Authorize]` + `[RequirePermission("fee-management", ...)]` + role restrictions on write endpoints.
- **Role Management Guards & Audit Logging:**
  - `RoleManagementController.cs` + `IRoleManagementService.cs` + `RoleManagementService.cs`: Enforced `actingIsSuperAdmin` on all `Super Admin` mutations (update, delete, modules, permissions, assign, remove, overrides, reset); protected `GET /api/v1/roles/{roleId}/modules`; stopped dropping action-only entries in `/my-permissions`; enforced `Add/Edit/Delete => View` on user overrides; fixed case-insensitive trimmed role rename check; added collision-safe `DepartmentCode` generation; added audit logging and SignalR events across all RBAC mutations.
- **Cache & Session Revocation:**
  - `Helpers/RbacCacheKeys.cs` (new): Shared cache key format for `Program.cs`, `RoleManagementService.cs`, and `RequirePermissionAttribute.cs`.
  - `Program.cs`: Fixed `user_active_status:{collegeId}:{userId}` cache key mismatch and added role-name drift check inside `OnTokenValidated` (invalidates old JWTs after role reassignment).
  - `RequirePermissionAttribute.cs`: Added versioned 60s `IMemoryCache` caching (bumped instantly on any RBAC mutation) and mapped state-transition `POST` routes (`/approve`, `/reject`, `/assign`, `/remove`, `/status`, `/sync`, etc.) to `edit`.
  - `UpdateUserStatusDto.cs` + `PermissionRepository.cs`: Included `CollegeId` in `UserStatusInfoDto` so deactivation invalidates the exact tenant cache key.

### Frontend
- `permissionUtils.jsx`: Removed duplicate `ADMIN` bypasses; prevented screen-scoped `create`/`edit`/`delete` grants from leaking into module-level permissions; removed silent empty-permission fallback grants for privileged modules (`payroll`, `settings`, `department-designation`).
- `rolesPermissions.service.js`: Stopped sending redundant `screenId: ""` summary rows when child screens exist; surfaced API errors cleanly instead of silently returning mock roles or full-CRUD fallback permissions.
- `ProtectedRoute.jsx`: Replaced broad `.includes("admin")` and department-name `"transport"` checks with explicit role-token matching.

## Manual Follow-Ups Recommended (Phase 2)

1. Remove or consolidate the stale duplicate directory `Frontend/src/features/rolesPermissions/`.
2. Connect `Frontend/src/modules/super-admin/SuperAdminAccess/AccessPage.jsx` to live RBAC API endpoints instead of static arrays.
3. Audit the remaining controllers that don't yet use `[RequirePermission]` and migrate them to screen-aware `sp_CheckUserModuleScreenAction`.
4. Ensure `Admin` bypass rules are unified (`Super Admin`-only vs locked `Admin` matrix) so UI toggles always match runtime behavior.
5. Check whether any existing non-student/non-parent accounts were created via `/api/auth/register` or whether `mukeshyedida1@gmail.com` needs a real password reset after removing the hardcoded fallback.
