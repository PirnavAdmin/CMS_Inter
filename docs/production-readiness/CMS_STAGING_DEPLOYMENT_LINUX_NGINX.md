# CMS Staging Deployment Guide — Linux (Ubuntu/Debian) + Nginx + systemd

- **Confirmed Target Architecture:** Linux (Ubuntu/Debian) + Nginx reverse proxy + `systemd` (`Kestrel` on `127.0.0.1:5167`)
- **Proposed Subdomain:** `college.pupilscholar.com` (subject to DNS/SSL approval; SMS domain untouched)
- **Existing Templates:**
  - `docs/production-readiness/deploy/cms-api.service`
  - `docs/production-readiness/deploy/nginx-college.pupilscholar.com.conf`

## 1. Server Prerequisites
- .NET 8 ASP.NET Core Runtime (`dotnet-runtime-8.0`, `aspnetcore-runtime-8.0`)
- Nginx (`nginx`) + Certbot (`certbot python3-certbot-nginx`)
- MySQL 8.0 client/server connectivity (`SslMode=Required`)
- Dedicated directories:
  - `/opt/cms/api` (Backend `PublishPhase09` contents, `chown -R www-data:www-data /opt/cms/api`)
  - `/opt/cms/frontend/dist` (Frontend `dist/` contents, `chown -R www-data:www-data /opt/cms/frontend`)
  - `/opt/cms/uploads` (Private & public uploads, `chmod 750 /opt/cms/uploads`, `chown -R www-data:www-data /opt/cms/uploads`)
  - `/etc/cms/cms-api.env` (`chmod 600`, `chown root:www-data`)

## 2. Backend (`systemd`) & Frontend (`Nginx`) Setup
1. Copy `docs/production-readiness/deploy/cms-api.service` to `/etc/systemd/system/cms-api.service`, run `systemctl daemon-reload && systemctl enable --now cms-api`.
2. Copy `docs/production-readiness/deploy/nginx-college.pupilscholar.com.conf` to `/etc/nginx/sites-available/college.pupilscholar.com`, symlink to `sites-enabled/`, run `nginx -t && systemctl reload nginx`.
3. SignalR/WebSocket proxy is configured on `location /hubs/` with `Upgrade`, `Connection "upgrade"`, and `proxy_read_timeout 3600s`.

## 3. Health Checks, Logging, Backup & Rollback
- **Health:** `GET /health` and `GET /health/ready` via `http://127.0.0.1:5167` or `https://college.pupilscholar.com/health`.
- **Logs:** `journalctl -u cms-api -f` and Nginx `/var/log/nginx/access.log` / `error.log`.
- **Backup Before Deploy:** `mysqldump --single-transaction --routines --triggers --events <schema> > backup_$(date +%F_%H%M).sql`
- **Rollback:** Restore previous `/opt/cms/api` and `/opt/cms/frontend/dist` archive, run `systemctl restart cms-api`, and apply forward-recovery SQL if needed.

## 4. Staging Verification Gate (Run After Staging Deploy)
- Execute staging smoke tests across all 15 portals (including HOD/Faculty once onboarding induction is completed for the test account).
- Run Lighthouse CLI desktop and mobile audits against the staging URL.
