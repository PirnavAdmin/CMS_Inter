# CMS Database Migration Plan

1. **Pre-Migration Backup:**
   Run `mysqldump --single-transaction --routines --triggers --events` for `cms_master` and every active tenant database (`cms_college_*`, `CollegeManagement`) and verify backup file size/integrity before any change.
2. **Additive Schema Rules:**
   - Apply version-controlled SQL scripts in sequence (`Backend/src/CollegeManagement.API/Database/`).
   - Never run `DROP TABLE`, `TRUNCATE TABLE`, or destructive `ALTER` statements on production databases.
   - Maintain backward compatibility so the previous application build can still read existing columns if a quick app rollback is needed.
3. **Tenant Synchronization:**
   - When deploying new tenant schema changes, test on an isolated staging/local database first, then apply per tenant and record status in `cms_master.tenantmigrationhistory`.
