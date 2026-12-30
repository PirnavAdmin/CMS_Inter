# CMS Environment Configuration Guide

## 1. Backend Environment Variables (ASP.NET Core `.NET 8`)

In production (`ASPNETCORE_ENVIRONMENT=Production`), inject all secrets via OS/service environment variables (never commit real secrets to `appsettings.json` or `appsettings.Production.json`).

| Environment Variable | Required | Description |
| --- | --- | --- |
| `ASPNETCORE_ENVIRONMENT` | Yes | Set to `Production` on live servers, `Development` locally |
| `ConnectionStrings__DefaultConnection` | Yes | Default/legacy MySQL connection string (`SslMode=Required` in prod) |
| `ConnectionStrings__MasterConnection` | Yes | `cms_master` tenant catalog MySQL connection string |
| `JwtSettings__Key` | Yes | Cryptographic signing secret (**minimum 32 UTF-8 bytes**, 64+ chars recommended) |
| `JwtSettings__Issuer` | Yes | Expected JWT issuer (`CollegeManagementAPI`) |
| `JwtSettings__Audience` | Yes | Expected JWT audience (`CollegeManagementFrontend`) |
| `App__ClientUrl` | Yes | Public HTTPS frontend URL (used for CORS and `AppUrlResolver`) |
| `Cors__AllowedOrigins__0` | Yes | Allowed HTTPS origin(s) for browser CORS |
| `MultiTenancy__Enabled` | Yes | `true` for multi-tenant isolation |
| `MultiTenancy__AllowDefaultFallback` | Yes | `false` in production (prevents unresolved tenant fallback) |
| `EmailSettings__Password` | Optional | SMTP password for `FeePaymentEmailDispatcherWorker` |
| `PaymentGateway__KeyId` / `KeySecret` / `WebhookSecret` | Yes (if payments enabled) | Razorpay credentials and HMAC webhook secret |
| `Redis__ConnectionString` | Optional | Redis connection for SignalR backplane & distributed cache |
| `ChatbotSettings__GeminiApiKey` | Optional | Gemini API key for CampusAI |

Template file: [appsettings.Production.template.json](file:///c:/Users/gumma/Desktop/CMS_%20Inter/Backend/src/CollegeManagement.API/appsettings.Production.template.json)

## 2. Frontend Environment Variables (Vite / React 19)

> **Security Rule:** All `VITE_*` variables are bundled into client-side JavaScript. Never place secrets, private keys, or DB credentials in `.env*` files.

| Variable | Development (`.env.example`) | Production (`.env.production.example`) |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:5000` (or local API port) | `https://api.college.pupilscholar.com` (or `""` if same-origin reverse proxy) |
| `VITE_USE_DEV_PROXY` | `true` | `false` |
| `VITE_SIGNALR_SKIP_NEGOTIATION` | `false` | `false` |

Templates: [Frontend/.env.example](file:///c:/Users/gumma/Desktop/CMS_%20Inter/Frontend/.env.example), [Frontend/.env.production.example](file:///c:/Users/gumma/Desktop/CMS_%20Inter/Frontend/.env.production.example)

## 3. Configuration Validation Checklist
- [ ] `ASPNETCORE_ENVIRONMENT=Production` disables Swagger UI (`/swagger`) and enforces `RequireHttpsMetadata = true`.
- [ ] `JwtSettings__Key` is >= 32 bytes and unique per environment.
- [ ] `Cors__AllowedOrigins` and `App__ClientUrl` contain only trusted HTTPS origins (no localhost/ngrok).
- [ ] `MultiTenancy__AllowDefaultFallback=false` in production.
- [ ] `Frontend/.env.production` contains zero secrets and `VITE_USE_DEV_PROXY=false`.
