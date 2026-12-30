# CMS Baseline Functionality Checklist

## Verified Technology Stack (`release/cms-production-readiness` from `af43595d`)
- **Backend:** ASP.NET Core 8 (`net8.0`), EF Core 8.0.13, Pomelo.EntityFrameworkCore.MySql 8.0.2, Dapper 2.1.79, MySqlConnector 2.6.1, SignalR + StackExchangeRedis 8.0.34, QuestPDF, Razorpay, MailKit, Serilog, 107 controller files.
- **Frontend:** React 19.2.0, Vite 8.2.0, JavaScript (`pirnav-junior-college-cms`).
- **Database:** MySQL 8.0.46 (`CollegeManagement`: 237 tables, 1,297 SPs; `cms_master`: 3 tables, 2 active tenants `PJC` & `GPC08`).

## Baseline Module Coverage
1. **Authentication & RBAC:** JWT login (`/api/Auth/login`, `/api/Admin/login`), refresh tokens, OTP password reset, Super Admin / role-based permissions (`RequirePermission` / `ModuleKeyResolver`), active-college & active-user enforcement.
2. **Super Admin & Multi-Tenancy:** College management (`/api/v1/super-admin/colleges`), tenant resolution (`TenantResolutionMiddleware`), background job isolation (`TenantJobRunner`).
3. **Public & Landing:** SaaS Landing Page (`/api/v1/landing-page/public`), enquiries, privacy & terms routes.
4. **Academic & Student:** Boards, Academic Years, Groups, Subjects, Syllabus, Sections, Admissions, Student Management, Promotions, Campus Transfers, Attendance, Timetable.
5. **Examinations & Results:** Exam scheduling, auto-schedule, Marks Entry, Evaluations, Results & Analytics (`/api/v1/results/analytics`).
6. **Finance, Canteen & Operations:** Fee Management, Razorpay/UPI Fee & Canteen Payment Gateways, Payroll, Leave, Reimbursements, Certificates, Reports & Analytics, Templates, Offer Letters, Hostel, Transport, Library, Inventory, Notifications & CampusAI SignalR hubs.
