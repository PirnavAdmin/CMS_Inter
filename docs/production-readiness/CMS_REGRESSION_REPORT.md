# CMS Regression Verification Report (Phase 07)

- **Target:** `CollegeManagement.API` Release Publish (`bin\PublishPhase05\CollegeManagement.API.dll`) on `http://127.0.0.1:5198` + `Frontend/dist`
- **Database:** Local MySQL `8.0.46`
- **Result:** **20 / 20 Executed API Regression Checks PASSED**

| ID | Category | Endpoint | Expected | Observed | Latency | Status |
| --- | --- | --- | --- | --- | --- | --- |
| P01 | Health | `GET /health` | 200 | 200 | 53 ms | PASS |
| P02 | Health | `GET /health/ready` | 200 | 200 | 43 ms | PASS |
| P03 | Public | `GET /api/v1/landing-page/public` | 200 | 200 | 244 ms | PASS |
| P04 | Public | `GET /api/v1/canteen-payments/config` | 200 | 200 | 128 ms | PASS |
| P05 | Public | `GET /api/v1/settings/templates/categories` | 200 | 200 | 25 ms | PASS |
| F01 | Super Admin | `GET /api/v1/super-admin/colleges` | 200 | 200 | 343 ms | PASS |
| F02 | Student | `GET /api/v1/students?pageNumber=1&pageSize=5` | 200 | 200 | 146 ms | PASS |
| F03 | Staff | `GET /api/v1/staff?pageNumber=1&pageSize=5` | 200 | 200 | 623 ms | PASS |
| F04 | Academic | `GET /api/v1/boards?Status=true&PageNumber=1&PageSize=20` | 200 | 200 | 166 ms | PASS |
| F05 | Academic | `GET /api/v1/groups?CampusId=1` | 200 | 200 | 89 ms | PASS |
| F06 | Academic | `GET /api/v1/sections?CampusId=1` | 200 | 200 | 86 ms | PASS |
| F07 | Exams | `GET /api/v1/examinations?CampusId=1&BoardId=1` | 200 | 200 | 161 ms | PASS |
| F08 | Certificates | `GET /api/v1/certificates?pageNumber=1&pageSize=5` | 200 | 200 | 391 ms | PASS |
| F09 | Reports | `GET /api/v1/reports/dashboard?campusId=1` | 200 | 200 | 452 ms | PASS |
| F10 | Settings | `GET /api/v1/settings/templates?pageNumber=1&pageSize=5` | 200 | 200 | 84 ms | PASS |
| S01 | Security | `GET /api/v1/students` (no token) | 401 | 401 | 6 ms | PASS |
| S02 | Security | `GET /api/v1/students` (tampered JWT) | 401 | 401 | 6 ms | PASS |
| S03 | Security | `GET /uploads/staff-documents/test.pdf` | 403 | 403 | 4 ms | PASS |
| S04 | Security | `POST /api/v1/canteen-payments/webhook` (unsigned) | 401 | 401 | 52 ms | PASS |
| S05 | Security | `GET /api/v1/non-teaching/department-portal/data` (no token) | 401 | 401 | 4 ms | PASS |
