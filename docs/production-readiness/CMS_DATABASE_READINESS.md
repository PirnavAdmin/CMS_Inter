# CMS Database & Tenant Readiness Report

## 1. Verified MySQL Architecture (Local Baseline)
- **Engine:** MySQL `8.0.46` (compatible with `Pomelo.EntityFrameworkCore.MySql 8.0.2`, `MySqlConnector 2.6.1`, `Dapper 2.1.79`).
- **Default / Tenant Schema (`CollegeManagement`):** 237 tables, 1,297 stored procedures.
- **Master Catalog Schema (`cms_master`):** 3 tables, 0 stored procedures:
  - `tenants` (2 rows): `CollegeId=1` (`PJC`, `cms_college_1`, `IsActive=1`) and `CollegeId=8` (`GPC08`, `cms_college_8`, `IsActive=1`).
  - `usertenantdirectory` (539 rows): maps email/phone identifiers to `CollegeId` / `UserId` / `IsSuperAdmin`.
  - `tenantmigrationhistory` (15 rows).

## 2. Connection Pooling, TLS & Database User Permissions
- **DefaultConnection:** `Pooling=true`, `MinimumPoolSize=2`, `MaximumPoolSize=50`, `SslMode=Preferred` (local).
- **MasterConnection:** `Pooling=true`, `MinimumPoolSize=1`, `MaximumPoolSize=15`, `SslMode=Preferred` (local).
- **Grants Audit Finding:** Local development connects as `root@localhost` (`ALL PRIVILEGES ... WITH GRANT OPTION`). **Production Requirement:** Provision a dedicated least-privilege MySQL user restricted to `SELECT, INSERT, UPDATE, DELETE, EXECUTE` on `cms_master` and `cms_college_*` schemas only (no `SUPER`, `FILE`, `SHUTDOWN`, or `GRANT OPTION`), with `SslMode=Required`.

## 3. Caching & Redis Readiness Fix (Phase 03)
- **Root Cause:** `Program.cs` registered `AddStackExchangeRedisCache` when `Redis:Enabled=true` (lines 96–100), then unconditionally called `AddDistributedMemoryCache()` and a second `AddSession(...)` at lines 252–258, overriding Redis in production.
- **Remediation:** Removed the duplicate `AddDistributedMemoryCache()` and duplicate `AddSession()` calls in `Program.cs`, preserving `AddMemoryCache()` for local in-memory caching and `AddStackExchangeRedisCache` + Redis SignalR backplane when `Redis:Enabled=true`.

## 4. Tenant Isolation & Background Worker Safety
- `TenantResolutionMiddleware` resolves tenant DB connections from `ITenantCatalogService` (`cms_master`), blocks inactive colleges (`403 Forbidden`), and blocks unresolved non-SuperAdmin tokens when `MultiTenancy:AllowDefaultFallback=false`.
- `TenantJobRunner` iterates active tenants, creates an isolated DI scope per tenant, and sets `ITenantContext` before running background worker cycles (`ExamAutoCompletionWorker`, `FeeBackgroundHostedService`, `NotificationHistoryCleanupWorker`, `FeePaymentEmailDispatcherWorker`, `DailyCanteenMenuCapacityResetWorker`).

## 5. SQL Safety, Indexes & Execution Plans
- Scanned `Repositories/` and `Services/` for `FromSqlRaw`, `ExecuteSqlRaw`, and interpolated `MySqlCommand($"...")`:
  - `AdminService.cs` uses positional EF Core parameterization (`{0}`, `{1}`).
  - `ChatbotService.cs` uses static DDL (`ChatImageUsages`, `ChatSessions`) with no user input.
  - `TenantProvisioningService.cs` uses `SHOW CREATE TABLE/VIEW/PROCEDURE/TRIGGER` for schema cloning from catalog-verified database names.
- **Index & `EXPLAIN` Verification (`CollegeManagement`):**
  - `Users` (197 rows): indexed on `Email`, `StudentId`, `StaffId`, `AdminId`, `(CollegeId, RoleId, IsActive)`.
  - `Students` (82 rows): indexed on `CampusId`, `AcademicYearId`, `BoardId`, `GroupId`, `SectionId`, `RollNo`, `(IsActive, AcademicYearId, BoardId)`. `EXPLAIN` on `CampusId=1 AND AcademicYearId=1` uses `IX_Students_AcademicYearId` (`type=ref`, `rows=1`).
  - `FeePayments` (32 rows), `Examinations` (28 rows), `Results` (470 rows): all have composite and foreign-key indexes.
  - `Staffs` (134 rows): `SHOW INDEX` returned empty — candidate for index review in Phase 06 if staff queries grow.

## 6. Backup & Recovery Plan
- **Verified Tooling:** `C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe`.
- **Backup Before Deployment:** Take a consistent logical backup (`mysqldump --single-transaction --routines --triggers --events`) of `cms_master`, `cms_college_1`, `cms_college_8`, and `CollegeManagement` before applying any schema change.
- **Non-Destructive Migrations:** Apply additive SQL scripts only; never `DROP`/`TRUNCATE` production tables or auto-run destructive startup migrations.
- **Recovery:** Restore into an isolated verification DB first to validate row counts and stored procedures before promoting; use forward-recovery SQL scripts if new transactions have occurred.
