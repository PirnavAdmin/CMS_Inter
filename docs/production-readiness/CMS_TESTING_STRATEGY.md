# CMS Testing Strategy

## 1. Test Environments
- **Database:** Local isolated MySQL `8.0.46` (`CollegeManagement`, `cms_master` with `cms_college_1` & `cms_college_8`). Never run tests against SMS production or shared Aiven/Hostinger DBs.
- **Backend Target:** Published ASP.NET Core 8 Release artifact (`bin\PublishPhase05\CollegeManagement.API.dll`).
- **Frontend Target:** Vite production bundle (`Frontend/dist`).

## 2. Test Layers
1. **Build & Static Security Verification:** `dotnet build -c Release`, `dotnet publish -c Release`, `vite build`, and static secret/token scans across backend & frontend.
2. **Public & Health Checks:** `/health`, `/health/ready`, `/api/v1/landing-page/public`, `/api/v1/canteen-payments/config`, `/api/v1/settings/templates/categories`.
3. **Authenticated Module Smoke & Tenant-Scoped API Regression:** Super Admin & tenant-scoped endpoints (`super-admin/colleges`, `students`, `staff`, `boards`, `groups`, `sections`, `examinations`, `certificates`, `reports/dashboard`, `settings/templates`).
4. **Security Gate Regression:** Unauthenticated requests (`401`), tampered JWTs (`401`), private `/uploads/*` directories (`403`), unsigned/invalid-signature payment webhooks (`401`), and missing campus context (`400`).
5. **Known Gaps:** No automated xUnit/NUnit or Playwright/Vitest suite exists in the repository; UI browser E2E across all 13 roles remains a manual/browser QA checklist item before go-live.
