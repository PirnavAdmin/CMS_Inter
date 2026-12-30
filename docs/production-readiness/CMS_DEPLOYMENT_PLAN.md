# CMS Independent Server Deployment Plan

## 1. Scope & Isolation
- Deploys **CMS** independently (e.g. proposed subdomain `college.pupilscholar.com`) without touching the existing **SMS** production server, SMS database, or SMS DNS.
- Non-containerized deployment (Docker/Compose is deferred).

## 2. Server Prerequisites
- .NET 8 ASP.NET Core Runtime (`8.0.x`)
- MySQL `8.0.x` (least-privilege app user with `SslMode=Required`)
- Reverse Proxy: **Nginx** (Linux) or **IIS + URL Rewrite + ARR** (Windows Server)
- SSL Certificate (Let's Encrypt / managed TLS) for `college.pupilscholar.com`
- Writable persistent storage for `wwwroot/uploads` & `Uploads/` + log rotation (`Logs/`)

## 3. Backend Deployment (ASP.NET Core Release)
1. Publish Release build:
   ```powershell
   dotnet publish Backend/src/CollegeManagement.API/CollegeManagement.API.csproj -c Release -o ./publish/api
   ```
2. Configure environment variables per [CMS_ENVIRONMENT_CONFIGURATION.md](file:///c:/Users/gumma/Desktop/CMS_%20Inter/docs/production-readiness/CMS_ENVIRONMENT_CONFIGURATION.md) (`ASPNETCORE_ENVIRONMENT=Production`, `JwtSettings__Key`, `ConnectionStrings__*`, `Cors__AllowedOrigins__0`, `App__ClientUrl`, `MultiTenancy__AllowDefaultFallback=false`).
3. Bind Kestrel strictly to `http://127.0.0.1:5167` behind the reverse proxy (never expose Kestrel port directly to the internet).
4. Install service using [cms-api.service](file:///c:/Users/gumma/Desktop/CMS_%20Inter/docs/production-readiness/deploy/cms-api.service) (Linux) or Windows Service / IIS in-process hosting.

## 4. Frontend Deployment (Vite Static Bundle)
1. Build with production `.env` (`VITE_USE_DEV_PROXY=false`):
   ```powershell
   npm --prefix Frontend run build
   ```
2. Serve `Frontend/dist/` via Nginx ([nginx-college.pupilscholar.com.conf](file:///c:/Users/gumma/Desktop/CMS_%20Inter/docs/production-readiness/deploy/nginx-college.pupilscholar.com.conf)) or IIS ([iis-web.config](file:///c:/Users/gumma/Desktop/CMS_%20Inter/docs/production-readiness/deploy/iis-web.config)) with SPA fallback to `/index.html` and WebSocket upgrade for `/hubs/`.

## 5. Health Check Verification
- Liveness: `GET /health` → `200 OK` (`{"status":"Healthy"}`)
- DB Readiness: `GET /health/ready` → `200 OK` (`{"status":"Ready","database":"Connected"}`)
