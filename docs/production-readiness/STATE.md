# CMS Production Readiness — State Tracker

- **Current Phase:** Phase 09 Closure & Staging Preparation (`COMPLETED — Awaiting Approval`)
- **Target Hosting Architecture:** Linux (Ubuntu/Debian) + Nginx + `systemd` (`college.pupilscholar.com` proposed)
- **Active Blockers (Production Gate):**
  - Owner rotation of previously committed Aiven/Hostinger DB, JWT, SMTP, Razorpay, and third-party credentials.
  - Least-privilege MySQL user with `SslMode=Required` + `/etc/cms/cms-api.env` secret injection.
  - Staging smoke tests + Lighthouse audit + DNS/SSL approval.
- **Current Git Branch & Baseline:** `release/cms-production-readiness` (baseline tag `cms-prod-readiness-baseline-af43595d` at `af43595d5ce640d186ff5bf33f893b7527cdc3eb`)
- **Final Verified Build Checksums:**
  - `PublishPhase09/CollegeManagement.API.dll`: `F1CBCA1742C6DF3DEEC41A19B194B7D080422BDE88E217E9E26DD1BF7E54E388`
  - `Frontend/dist/index.html`: `07B6EC10B7C8C3800B2D9CF2EA629B33D9995A39DB0D016F3F5444F43BE5C69F`
- **Next Required Action:** Review final staging readiness report and approve staging deployment / Git commit (do NOT push, merge to `main`, or deploy to production without explicit approval).
