-- Additive RBAC alias fix for Number Series, Audit Logs, and Campus Transfers
-- Ensures RequirePermission attribute and sp_CheckUserModuleAction resolve consistently across all tenant DBs.
INSERT IGNORE INTO `ModuleKeyAliases` (`AliasKey`, `CanonicalSubModule`) VALUES
  ('number-series', 'Settings'),
  ('number_series', 'Settings'),
  ('audit-logs', 'Settings'),
  ('audit_logs', 'Settings'),
  ('campus-transfers', 'Promotion'),
  ('campus_transfers', 'Promotion');
