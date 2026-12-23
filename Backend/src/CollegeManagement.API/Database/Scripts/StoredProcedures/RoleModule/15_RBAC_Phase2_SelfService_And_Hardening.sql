-- ====================================================================================
-- 15_RBAC_Phase2_SelfService_And_Hardening.sql
-- Pirnav College Management System — Phase 2 Self-Service Split & RBAC Seeding
-- Safe to run multiple times (idempotent). No hardcoded DEFINER.
-- ====================================================================================

-- ------------------------------------------------------------------------------------
-- 1. Seed canonical self-service Permissions (separate from Admin Payroll / HR / Calendar)
-- ------------------------------------------------------------------------------------
INSERT IGNORE INTO `Permissions` (`PermissionCode`, `Module`, `SubModule`, `Screen`, `ScreenCode`, `Action`, `DisplayName`, `CategoryLabel`, `DisplayOrder`)
VALUES
('overview.my_profile.view',      'Overview', 'My Profile',               'My Profile',               'my-profile',     'View',   'View My Profile',          'Overview', 95),
('overview.my_profile.edit',      'Overview', 'My Profile',               'My Profile',               'my-profile',     'Edit',   'Edit My Profile',          'Overview', 95),
('staff.my_attendance.view',      'Staff',    'My Attendance',            'My Attendance',            'my-attendance',  'View',   'View My Attendance',       'Staff',    26),
('staff.my_leave.view',           'Staff',    'My Leave',                 'My Leave',                 'my-leave',       'View',   'View My Leave',            'Staff',    27),
('staff.my_leave.create',         'Staff',    'My Leave',                 'My Leave',                 'my-leave',       'Add',    'Apply for My Leave',       'Staff',    27),
('finance.my_payslips.view',      'Finance',  'My Payslips',              'My Payslips',              'my-payslips',    'View',   'View My Payslips',         'Finance',  42),
('academic.calendar_view.view',   'Academic', 'Academic Calendar (View)', 'Academic Calendar (View)', 'calendar-view',  'View',   'View Academic Calendar',   'Academic', 18),
('academic.holidays_view.view',   'Academic', 'Holidays (View)',          'Holidays (View)',          'holidays-view',  'View',   'View College Holidays',    'Academic', 19);

-- ------------------------------------------------------------------------------------
-- 2. Split self-service ModuleKeyAliases away from full Admin modules
-- ------------------------------------------------------------------------------------
INSERT INTO `ModuleKeyAliases` (`AliasKey`, `CanonicalSubModule`, `CategoryLabel`, `DisplayOrder`)
VALUES
('profile',                    'My Profile',               'Overview', 95),
('my-profile',                 'My Profile',               'Overview', 95),
('driver-profile',             'My Profile',               'Overview', 95),
('accountant-profile',         'My Profile',               'Overview', 95),
('exam-cell-profile',          'My Profile',               'Overview', 95),
('inventory-profile',          'My Profile',               'Overview', 95),
('my-attendance',              'My Attendance',            'Staff',    26),
('warden-my-attendance',       'My Attendance',            'Staff',    26),
('driver-my-attendance',       'My Attendance',            'Staff',    26),
('accountant-my-attendance',   'My Attendance',            'Staff',    26),
('exam-cell-my-attendance',    'My Attendance',            'Staff',    26),
('my-leave',                   'My Leave',                 'Staff',    27),
('staff-leave-self',           'My Leave',                 'Staff',    27),
('my-payslips',                'My Payslips',              'Finance',  42),
('driver-my-payslips',         'My Payslips',              'Finance',  42),
('inventory-my-payslips',      'My Payslips',              'Finance',  42),
('academic-calendar-view',     'Academic Calendar (View)', 'Academic', 18),
('holidays-view',              'Holidays (View)',          'Academic', 19)
ON DUPLICATE KEY UPDATE
    `CanonicalSubModule` = VALUES(`CanonicalSubModule`),
    `CategoryLabel`      = VALUES(`CategoryLabel`),
    `DisplayOrder`       = VALUES(`DisplayOrder`);

-- ------------------------------------------------------------------------------------
-- 3. Grant self-service permissions to all Staff / Portal roles (including Role 16 Inventory Manager,
--    Role 7 Accountant, Role 8 Exam Cell, Role 10 Hostel Warden, Role 12 Driver, Role 29/30 Non-Teaching)
-- ------------------------------------------------------------------------------------
INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`, `AssignedAt`)
SELECT r.RoleId, p.PermissionId, NOW()
FROM `Roles` r
INNER JOIN `Permissions` p ON p.PermissionCode IN (
    'overview.my_profile.view',
    'overview.my_profile.edit',
    'staff.my_attendance.view',
    'staff.my_leave.view',
    'staff.my_leave.create',
    'finance.my_payslips.view',
    'academic.calendar_view.view',
    'academic.holidays_view.view'
)
WHERE r.RoleId IN (1, 2, 3, 4, 7, 8, 10, 12, 14, 15, 16, 18, 26, 27, 28, 29, 30)
   OR LOWER(r.RoleName) COLLATE utf8mb4_unicode_ci LIKE '%non-teaching%'
   OR LOWER(r.RoleName) COLLATE utf8mb4_unicode_ci LIKE '%inventory%'
   OR LOWER(r.RoleName) COLLATE utf8mb4_unicode_ci LIKE '%warden%'
   OR LOWER(r.RoleName) COLLATE utf8mb4_unicode_ci LIKE '%driver%'
   OR LOWER(r.RoleName) COLLATE utf8mb4_unicode_ci LIKE '%accountant%'
   OR LOWER(r.RoleName) COLLATE utf8mb4_unicode_ci LIKE '%exam%';

INSERT IGNORE INTO `RoleModules` (`RoleId`, `SubModule`, `ModuleKey`, `CreatedAt`)
SELECT DISTINCT rp.RoleId, p.SubModule, p.ScreenCode, NOW()
FROM `RolePermissions` rp
INNER JOIN `Permissions` p ON p.PermissionId = rp.PermissionId
WHERE p.PermissionCode IN (
    'overview.my_profile.view',
    'staff.my_attendance.view',
    'staff.my_leave.view',
    'finance.my_payslips.view',
    'academic.calendar_view.view',
    'academic.holidays_view.view'
);

-- ------------------------------------------------------------------------------------
-- 4. Provision / repair Users account for NTS001 (Harish Kumar, StaffId=1122) if Staff exists
-- ------------------------------------------------------------------------------------
SET @ntsRoleId := (
    SELECT `RoleId` FROM `Roles`
    WHERE LOWER(`RoleName`) COLLATE utf8mb4_unicode_ci IN ('general non-teaching', 'non-teaching', 'non-teaching staff')
    ORDER BY `RoleId` LIMIT 1
);

UPDATE `Staff`
SET `RoleId` = @ntsRoleId
WHERE `Id` = 1122 AND `EmployeeId` = 'NTS001' AND `RoleId` IS NULL AND @ntsRoleId IS NOT NULL;

INSERT INTO `Users` (`FullName`, `Email`, `PasswordHash`, `PhoneNumber`, `RoleId`, `CollegeId`, `StudentId`, `StaffId`, `AdminId`, `IsFirstLogin`, `IsActive`, `CreatedAt`, `UpdatedAt`)
SELECT
    CONCAT(s.`FirstName`, ' ', s.`LastName`),
    LOWER(s.`Email`),
    '$2a$11$.h2Wd.cUucBsI8IFS731kefH2Qjw9ElIWYH7Dz/omsUPHCbqnxTvW',
    COALESCE(s.`Mobile`, '9876543299'),
    COALESCE(s.`RoleId`, @ntsRoleId),
    1,
    NULL,
    s.`Id`,
    NULL,
    0,
    1,
    UTC_TIMESTAMP(),
    UTC_TIMESTAMP()
FROM `Staff` s
WHERE s.`Id` = 1122
  AND s.`EmployeeId` = 'NTS001'
  AND s.`IsDeleted` = 0
  AND @ntsRoleId IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM `Users` u WHERE LOWER(u.`Email`) = LOWER(s.`Email`) OR u.`StaffId` = s.`Id`
  );
