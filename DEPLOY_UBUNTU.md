# Ubuntu database and app deployment

The SQL dump is a multi-database dump. It creates `cms_college_1`, `cms_college_8`, `collegemanagement`, and `cms_master`; it does not create a database named `cmsinter`. The master catalog maps college IDs 1 and 8 to the first two tenant databases. Keep these names when restoring. The root `.env` uses `cms_college_1` as the API default/fallback database and `cms_master` for tenant lookup.

## 1. Back up and restore

Copy `cmsinterdump.sql` to the Ubuntu server. If any of these databases already contain data, back them up before importing because this dump contains `DROP TABLE` statements.

```bash
sudo mysqldump --single-transaction --routines --triggers --events --databases cms_college_1 cms_college_8 collegemanagement cms_master > cms-before-restore.sql
sudo mysql < cmsinterdump.sql
```

Skip the backup command if these databases do not exist yet. Confirm the import:

```bash
sudo mysql -e "SHOW DATABASES;"
```

## 2. Fix the master catalog for Ubuntu

Check the MySQL table-name mode:

```bash
sudo mysql -NBe "SELECT @@lower_case_table_names;"
```

On Ubuntu's usual setting (`0`), MySQL table names are case sensitive. This dump stores the catalog tables in lowercase, while the API queries `Tenants`, `UserTenantDirectory`, and `TenantMigrationHistory` with uppercase names. Rename them once after restore:

```bash
sudo mysql <<'SQL'
RENAME TABLE
  cms_master.tenants TO cms_master.Tenants,
  cms_master.usertenantdirectory TO cms_master.UserTenantDirectory,
  cms_master.tenantmigrationhistory TO cms_master.TenantMigrationHistory;

UPDATE cms_master.Tenants
SET ConnectionString = ''
WHERE DatabaseName IN ('cms_college_1', 'cms_college_8');

SELECT CollegeId, CollegeCode, CollegeName, DatabaseName, IsActive
FROM cms_master.Tenants
ORDER BY CollegeId;
SQL
```

Clearing the saved tenant connection strings is required because the dump has old localhost/root values. The API rebuilds blank strings from `.env`, so it will use the server address and `cmsinteruser` credentials.

If `@@lower_case_table_names` returns `1`, skip the `RENAME TABLE` block. Table names are case insensitive in that configuration. Still run the `UPDATE` and `SELECT` statements separately.

## 3. Grant the app access

Open the MySQL admin shell:

```bash
sudo mysql
```

If the account does not already exist as `cmsinteruser` at host `%`, create it. Use the same password you put in `.env`:

```sql
CREATE USER IF NOT EXISTS 'cmsinteruser'@'%' IDENTIFIED BY 'SET_THIS_TO_THE_ENV_PASSWORD';
GRANT ALL PRIVILEGES ON cms_college_1.* TO 'cmsinteruser'@'%';
GRANT ALL PRIVILEGES ON cms_college_8.* TO 'cmsinteruser'@'%';
GRANT ALL PRIVILEGES ON collegemanagement.* TO 'cmsinteruser'@'%';
GRANT ALL PRIVILEGES ON cms_master.* TO 'cmsinteruser'@'%';
FLUSH PRIVILEGES;
```

If the user already exists only at a different host pattern, create the `%` entry above or grant privileges to the host pattern that matches the Docker connection. Restrict port 3306 to the application server in the cloud firewall; do not leave MySQL publicly open.

## 4. Configure and start the app

On the server, create the root `.env` from `.env.example`, set the MySQL password and a unique random `JWT_KEY`, then run from the project root:

```bash
docker compose up -d --build
```

Check tenant records and app logs:

```bash
sudo mysql -e "SELECT CollegeId, DatabaseName, IsActive FROM cms_master.Tenants;"
docker compose ps
docker compose logs --tail=150 backend
```

Allow inbound TCP 3000 and 5000 in the cloud firewall. Open `http://13.233.170.28:3000`.

The IP-based URLs use plain HTTP. Add a domain and TLS before using camera access, payment callbacks, or sending credentials over untrusted networks.