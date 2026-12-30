# CMS Final Performance Verification (Phase 09)

- **Frontend Build Command:** `vite build` (`0` errors, `22.50s`)
- **Backend Publish Command:** `dotnet publish -c Release` (`0` errors, `16` pre-existing warnings, `1m 29s`)

## Measurements

| Metric | Status | Measured Value |
| :--- | :--- | :--- |
| `Frontend/dist/assets/*.js` total size | **PASS** | `11,681.03 KB` |
| Main entry bundle (`index-oAu-AV5x.js`) | **PASS** | `6,375.74 kB` (`1,542.79 kB` gzip) |
| `notificationHubService-D9lUz1Jc.js` chunk | **PASS** | `67.20 kB` |
| `/health` response time (`PublishPhase09`) | **PASS** | `21.37 ms` |
| `/health/ready` response time (`PublishPhase09`) | **PASS** | `4.43 ms` |
| Lighthouse CLI desktop & mobile audit | **NOT TESTED** | Lighthouse CLI audit was not executed in this environment |
