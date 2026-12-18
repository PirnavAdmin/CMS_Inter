-- ====================================================================================
-- 14_Add_GeneralNonTeaching_Remove_Receptionist.sql
-- 1. Create 'General Non-Teaching' role if missing
-- 2. Reassign any Users on 'Receptionist' to 'General Non-Teaching'
-- 3. Seed RoleModules & baseline RolePermissions for 'General Non-Teaching'
-- 4. Remove 'Receptionist' RolePermissions, RoleModules, and Role
-- ====================================================================================

INSERT INTO `Roles` (`RoleCode`, `RoleName`, `Description`, `StaffType`, `Scope`, `IsSystemRole`, `IsActive`, `CreatedAt`)
SELECT
    'GENERAL_NON_TEACHING',
    'General Non-Teaching',
    'General non-teaching staff portal access for attendance, leave, tasks, payslips, canteen wallet, academic calendar, announcements, and department portal.',
    'Non-Teaching',
    'COLLEGE',
    1,
    1,
    UTC_TIMESTAMP()
WHERE NOT EXISTS (
    SELECT 1 FROM `Roles` WHERE LOWER(`RoleName`) IN ('general non-teaching', 'non-teaching') OR `RoleCode` = 'GENERAL_NON_TEACHING'
);

SET @genNonTeachingRoleId = (
    SELECT `RoleId`
    FROM `Roles`
    WHERE LOWER(`RoleName`) IN ('general non-teaching', 'non-teaching') OR `RoleCode` = 'GENERAL_NON_TEACHING'
    ORDER BY `RoleId`
    LIMIT 1
);

SET @receptionistRoleId = (
    SELECT `RoleId`
    FROM `Roles`
    WHERE LOWER(`RoleName`) = 'receptionist'
    LIMIT 1
);

-- Reassign any users from Receptionist to General Non-Teaching before deleting Receptionist
UPDATE `Users`
SET `RoleId` = @genNonTeachingRoleId,
    `UpdatedAt` = UTC_TIMESTAMP()
WHERE @receptionistRoleId IS NOT NULL
  AND @genNonTeachingRoleId IS NOT NULL
  AND `RoleId` = @receptionistRoleId;

-- Ensure Non-Teaching Academic Calendar alias exists
INSERT INTO `ModuleKeyAliases` (`AliasKey`, `CanonicalSubModule`, `CategoryLabel`, `DisplayOrder`) VALUES
('non-teaching-academic-calendar', 'Holiday Management', 'Academic', 14),
('non-teaching-canteen-wallet', 'Dashboard', 'Overview', 1)
ON DUPLICATE KEY UPDATE
    `CanonicalSubModule` = VALUES(`CanonicalSubModule`),
    `CategoryLabel` = VALUES(`CategoryLabel`),
    `DisplayOrder` = VALUES(`DisplayOrder`);

-- Seed RoleModules for General Non-Teaching
INSERT IGNORE INTO `RoleModules` (`RoleId`, `ModuleKey`, `SubModule`, `CreatedAt`)
SELECT @genNonTeachingRoleId, m.ModuleKey, m.SubModule, UTC_TIMESTAMP()
FROM (
    SELECT 'dashboard' AS ModuleKey, 'Dashboard' AS SubModule
    UNION ALL SELECT 'my-profile', 'My Profile'
    UNION ALL SELECT 'staff-attendance', 'Staff Attendance'
    UNION ALL SELECT 'staff-leave-management', 'Staff Leave Management'
    UNION ALL SELECT 'payroll', 'Payroll'
    UNION ALL SELECT 'holiday-management', 'Holiday Management'
    UNION ALL SELECT 'reports-analytics', 'Reports & Analytics'
    UNION ALL SELECT 'enquiry-management', 'Enquiry Management'
    UNION ALL SELECT 'department-designation', 'Department & Designation'
    UNION ALL SELECT 'settings', 'Settings'
) m
WHERE @genNonTeachingRoleId IS NOT NULL;

-- Seed baseline RolePermissions for General Non-Teaching when unseeded
SET @genExistingPermCount = (
    SELECT COUNT(*)
    FROM `RolePermissions`
    WHERE `RoleId` = @genNonTeachingRoleId
);

INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`, `AssignedAt`)
SELECT @genNonTeachingRoleId, p.PermissionId, UTC_TIMESTAMP()
FROM `Permissions` p
WHERE @genNonTeachingRoleId IS NOT NULL
  AND @genExistingPermCount = 0
  AND (
      (
          COALESCE(p.ScreenCode, '') = ''
          AND LOWER(p.Action) = 'view'
          AND LOWER(p.SubModule) IN (
              'dashboard',
              'my profile',
              'staff attendance',
              'staff leave management',
              'payroll',
              'holiday management',
              'reports & analytics',
              'enquiry management',
              'department & designation',
              'settings'
          )
      )
      OR (
          COALESCE(p.ScreenCode, '') = ''
          AND LOWER(p.SubModule) IN ('staff attendance', 'staff leave management')
          AND LOWER(p.Action) = 'add'
      )
      OR (
          COALESCE(p.ScreenCode, '') = ''
          AND LOWER(p.SubModule) = 'my profile'
          AND LOWER(p.Action) = 'edit'
      )
      OR (
          COALESCE(p.ScreenCode, '') = ''
          AND LOWER(p.SubModule) = 'enquiry management'
          AND LOWER(p.Action) IN ('add', 'edit')
      )
  );

-- Delete Receptionist RolePermissions, RoleModules, and Role
DELETE FROM `RolePermissions`
WHERE @receptionistRoleId IS NOT NULL
  AND `RoleId` = @receptionistRoleId;

DELETE FROM `RoleModules`
WHERE @receptionistRoleId IS NOT NULL
  AND `RoleId` = @receptionistRoleId;

DELETE FROM `Roles`
WHERE @receptionistRoleId IS NOT NULL
  AND `RoleId` = @receptionistRoleId;
