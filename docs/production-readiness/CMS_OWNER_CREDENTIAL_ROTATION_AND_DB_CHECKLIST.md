# CMS Owner-Action Checklist — Credential Rotation & Production DB Preparation

> **Status:** External Release Blockers (Do NOT rotate shared credentials or modify production DB accounts without owner execution/authorization).

## 1. Previously Exposed Credentials Requiring Rotation
1. **MySQL Database Credentials (Aiven / Hostinger):** Rotate all database user passwords previously committed in Git history (`scratch_db`, `DBTest`, `vite.config.js`).
2. **JWT Signing Keys:** Generate a fresh cryptographically random 64-byte `JwtSettings__Key` per environment (staging & production). Never reuse development keys.
3. **SMTP Credentials (`SmtpSettings__Password`):** Rotate SMTP app password / relay secret and inject via environment variables only.
4. **Third-Party API Keys (`Gemini__ApiKey`, etc.):** Rotate any previously committed AI/third-party keys and restrict by quota/referrer where supported.
5. **Razorpay Secrets (`PaymentGateway__KeySecret`, `PaymentGateway__WebhookSecret`, `Razorpay__WebhookSecret`):** Rotate live Razorpay API & webhook secrets and configure per-campus secrets securely.

## 2. Production Secret Injection (`/etc/cms/cms-api.env`, `chmod 600`, owner `root:www-data`)
- `ASPNETCORE_ENVIRONMENT=Production`
- `JwtSettings__Key=<64-byte-random-secret>`
- `JwtSettings__Issuer=CollegeManagementAPI`
- `JwtSettings__Audience=CollegeManagementClient`
- `ConnectionStrings__DefaultConnection=<least-privilege MySQL DSN with SslMode=Required>`
- `ConnectionStrings__MasterConnection=<least-privilege MySQL DSN with SslMode=Required>`
- `Cors__AllowedOrigins__0=https://college.pupilscholar.com`
- `App__ClientUrl=https://college.pupilscholar.com`
- `PaymentGateway__WebhookSecret=<live-webhook-secret>`
- `Razorpay__WebhookSecret=<live-webhook-secret>`

## 3. Least-Privilege MySQL Account & TLS Setup
- Create a dedicated MySQL user (e.g., `cms_app@'<app-host>'`) with **only** `SELECT, INSERT, UPDATE, DELETE, EXECUTE` on `cms_master` and `cms_college_*` (no `SUPER`, `FILE`, `SHUTDOWN`, `PROCESS`, or `GRANT OPTION`).
- Require TLS in MySQL (`REQUIRE SSL` on the user and `SslMode=Required` / `SslMode=VerifyFull` with CA cert in connection strings).
- Verify old exposed credentials fail authentication (`ERROR 1045 (28000)`) after rotation.
