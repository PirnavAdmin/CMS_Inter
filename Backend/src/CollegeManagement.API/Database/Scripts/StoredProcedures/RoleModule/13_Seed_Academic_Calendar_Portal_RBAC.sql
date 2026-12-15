-- ====================================================================================
-- 13_Seed_Academic_Calendar_Portal_RBAC.sql
-- Idempotent RBAC Migration for User-Side Academic Calendar Portals
-- 1. Upsert all portal Academic Calendar ModuleKeyAliases (matches ModuleKeyResolver.cs)
-- 2. Ensure RoleModules include holiday-management for all portal roles
-- 3. Grant Holiday Management module-level View permission to user portal roles
-- ====================================================================================

-- 1. Upsert Academic Calendar ModuleKeyAliases
INSERT INTO `ModuleKeyAliases` (`AliasKey`, `CanonicalSubModule`, `CategoryLabel`, `DisplayOrder`) VALUES
('academic-calendar', 'Holiday Management', 'Academic', 7),
('academic_calendar', 'Holiday Management', 'Academic', 7),
('parent-academic-calendar', 'Holiday Management', 'Academic', 7),
('warden-academic-calendar', 'Holiday Management', 'Academic', 7),
('accountant-academic-calendar', 'Holiday Management', 'Academic', 7),
('exam-cell-academic-calendar', 'Holiday Management', 'Academic', 7),
('driver-academic-calendar', 'Holiday Management', 'Academic', 7),
('inventory-academic-calendar', 'Holiday Management', 'Academic', 7),
('receptionist-academic-calendar', 'Holiday Management', 'Academic', 7),
('transport-manager-academic-calendar', 'Holiday Management', 'Academic', 7),
('canteen-manager-academic-calendar', 'Holiday Management', 'Academic', 7),
('cashier-academic-calendar', 'Holiday Management', 'Academic', 7),
('canteen-staff-academic-calendar', 'Holiday Management', 'Academic', 7)
ON DUPLICATE KEY UPDATE
    `CanonicalSubModule` = VALUES(`CanonicalSubModule`),
    `CategoryLabel` = VALUES(`CategoryLabel`),
    `DisplayOrder` = VALUES(`DisplayOrder`);

-- 2. Ensure RoleModules include holiday-management for all portal roles
INSERT IGNORE INTO `RoleModules` (`RoleId`, `ModuleKey`, `SubModule`, `CreatedAt`)
SELECT r.RoleId, 'holiday-management', 'Holiday Management', UTC_TIMESTAMP()
FROM `Roles` r
WHERE LOWER(TRIM(r.RoleName)) COLLATE utf8mb4_unicode_ci IN (
    'super admin',
    'admin',
    'principal',
    'hod',
    'dean',
    'faculty',
    'student',
    'parent',
    'accountant',
    'examination cell',
    'library / librarian',
    'librarian',
    'hostel warden',
    'placement officer',
    'driver',
    'attendant',
    'inventory manager',
    'transport manager',
    'receptionist',
    'canteen manager',
    'canteen admin',
    'canteen chef',
    'canteen staff',
    'cashier'
);

-- 3. Grant module-level View permission on Holiday Management (academic.holidays.view)
INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`, `AssignedAt`)
SELECT r.RoleId, p.PermissionId, UTC_TIMESTAMP()
FROM `Roles` r
INNER JOIN `Permissions` p ON LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci = 'holiday management'
    AND LOWER(p.Action) COLLATE utf8mb4_unicode_ci = 'view'
    AND COALESCE(p.ScreenCode, '') = ''
WHERE LOWER(TRIM(r.RoleName)) COLLATE utf8mb4_unicode_ci IN (
    'super admin',
    'admin',
    'principal',
    'hod',
    'dean',
    'faculty',
    'student',
    'parent',
    'accountant',
    'examination cell',
    'library / librarian',
    'librarian',
    'hostel warden',
    'placement officer',
    'driver',
    'attendant',
    'inventory manager',
    'transport manager',
    'receptionist',
    'canteen manager',
    'canteen admin',
    'canteen chef',
    'canteen staff',
    'cashier'
);
