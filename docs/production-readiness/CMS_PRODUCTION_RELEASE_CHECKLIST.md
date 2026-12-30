# CMS Production Release Checklist (Phase 09 Closure)

- **Branch:** `release/cms-production-readiness`
- **Baseline Tag:** `cms-prod-readiness-baseline-af43595d` (`af43595d5ce640d186ff5bf33f893b7527cdc3eb`)
- **Confirmed Target Hosting:** Linux (Ubuntu/Debian) + Nginx reverse proxy + `systemd`

## Release Artifact Checksums (SHA256)
- `Backend/src/CollegeManagement.API/bin/PublishPhase09/CollegeManagement.API.dll`: `F1CBCA1742C6DF3DEEC41A19B194B7D080422BDE88E217E9E26DD1BF7E54E388`
- `Frontend/dist/index.html`: `07B6EC10B7C8C3800B2D9CF2EA629B33D9995A39DB0D016F3F5444F43BE5C69F`
- `Frontend/dist/assets/*.js` Total: `11,681.03 KB` (`index-oAu-AV5x.js`: `6,375.74 kB` / `1,542.79 kB` gzip)

## Readiness Gates
1. **Local Implementation Readiness:** **PASS** — Clean `PublishPhase09` + `Frontend/dist`, fail-closed JWT, webhook HMAC & concurrency verified, isolated MySQL backup/restore drill verified (`233` tables, `1,297` routines), `0` embedded secrets in app/dist.
2. **Staging Deployment Readiness:** **GO (Conditional on Env Secret Injection)** — Linux/Nginx/`systemd` configs prepared (`CMS_STAGING_DEPLOYMENT_LINUX_NGINX.md`). Run staging smoke tests + Lighthouse desktop/mobile after deploying.
3. **Production Deployment Readiness:** **BLOCKED** — Pending owner credential rotation (`CMS_OWNER_CREDENTIAL_ROTATION_AND_DB_CHECKLIST.md`), least-privilege MySQL user with `SslMode=Required`, DNS/SSL approval for `college.pupilscholar.com`, and explicit deployment approval.
4. **SMS Isolation & Scope:** **PASS** — No SMS modifications, no Docker, no UI redesign, no destructive DB operations, no GitHub push/merge.
