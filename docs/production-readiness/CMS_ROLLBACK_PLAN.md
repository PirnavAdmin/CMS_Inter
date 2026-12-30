# CMS Rollback Plan

## 1. Application Rollback
1. Stop the active `cms-api` service (`systemctl stop cms-api` or IIS App Pool stop).
2. Restore the previous verified `publish/api` and `Frontend/dist` release directories.
3. Keep hardened production environment variables (`JwtSettings__Key`, `MultiTenancy__AllowDefaultFallback=false`, `PaymentGateway__WebhookSecret`) — **never** restore previously exposed credentials or insecure workarounds.
4. Start the service and verify `GET /health` (`200`) and `GET /health/ready` (`200`).

## 2. Database Rollback / Forward Recovery
- **Rule:** Never overwrite a live production database with an old backup after new student/fee/payment transactions have occurred.
- Prefer **forward-recovery** SQL scripts for any additive schema change.
- If an isolated backup restoration is required, restore to a separate schema first, verify row counts and stored procedures, and reconcile transactions before cutover.

## 3. Git Rollback (Local Release Branch)
- Baseline checkpoint tag: `cms-prod-readiness-baseline-af43595d` (`af43595d5ce640d186ff5bf33f893b7527cdc3eb`).
- Inspect changes with `git diff cms-prod-readiness-baseline-af43595d` before reverting any file.
