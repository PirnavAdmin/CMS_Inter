-- ====================================================================================
-- 14_RBAC_Security_And_BugFixes.sql
-- Pirnav College Management System — Roles & Permissions Security & Bug Fix Migration
--
-- Safe to run multiple times (idempotent). No hardcoded DEFINER.
-- Consistent utf8mb4_unicode_ci collation across all comparisons (prevents Error 1267).
-- Keeps existing stored procedure parameter signatures 100% compatible with the API.
--
-- NOTE: Back up RolePermissions, UserPermissions, RoleModules, and Roles before running.
-- ====================================================================================

-- ------------------------------------------------------------------------------------
-- 1. PREVIEW & FIX: Remove unintended HOD (RoleId=3) Delete grants on Overview/Academic
--    caused by operator-precedence bug (missing parentheses around OR in script 01).
-- ------------------------------------------------------------------------------------
-- Preview rows that will be removed:
SELECT rp.RolePermissionId, r.RoleName, p.Module, p.SubModule, p.Action, p.PermissionCode
FROM `RolePermissions` rp
INNER JOIN `Roles` r ON r.RoleId = rp.RoleId
INNER JOIN `Permissions` p ON p.PermissionId = rp.PermissionId
WHERE rp.RoleId = 3
  AND p.Module IN ('Overview', 'Academic')
  AND p.Action = 'Delete';

DELETE rp
FROM `RolePermissions` rp
INNER JOIN `Permissions` p ON p.PermissionId = rp.PermissionId
WHERE rp.RoleId = 3
  AND p.Module IN ('Overview', 'Academic')
  AND p.Action = 'Delete';

-- ------------------------------------------------------------------------------------
-- 2. OPTIONAL SCHEMA HYGIENE: Add PermissionsVersion column on Roles (idempotent)
--    Supports persistent multi-instance cache invalidation in future releases.
-- ------------------------------------------------------------------------------------
SET @dbname = DATABASE();

SET @precheck = (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @dbname
      AND TABLE_NAME = 'Roles'
      AND COLUMN_NAME = 'PermissionsVersion'
);
SET @sql = IF(
    @precheck = 0,
    'ALTER TABLE `Roles` ADD COLUMN `PermissionsVersion` INT NOT NULL DEFAULT 1 AFTER `IsActive`;',
    'SELECT ''Roles.PermissionsVersion already exists'' AS Info;'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------------------------------
-- 3. FIX: sp_GetRoleCards
--    Replaces brittle RoleId 1..12 LIKE heuristics with real Users.RoleId counts.
--    Preserves exact parameters and output columns (includes optional StaffType/etc.).
-- ------------------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_GetRoleCards`;
DELIMITER //
CREATE PROCEDURE `sp_GetRoleCards`(
    IN p_CampusId INT,
    IN p_BoardId INT,
    IN p_AcademicYearId INT,
    IN p_IncludeInactive TINYINT(1)
)
BEGIN
    SELECT
        r.RoleId,
        r.RoleName,
        COALESCE(r.Description, '') AS Description,
        COALESCE(r.StaffType, 'Both') AS StaffType,
        r.IsSystemRole,
        r.IsActive,
        (
            SELECT COUNT(DISTINCT u.UserId)
            FROM `Users` u
            LEFT JOIN `Staff` st ON st.Id = u.StaffId
            LEFT JOIN `Students` stu ON stu.StudentId = u.StudentId
            WHERE u.RoleId = r.RoleId
              AND u.IsActive = 1
              AND (
                  p_CampusId IS NULL OR p_CampusId = 0
                  OR st.CampusId = p_CampusId
                  OR stu.CampusId = p_CampusId
              )
              AND (
                  p_BoardId IS NULL OR p_BoardId = 0
                  OR st.BoardId = p_BoardId
                  OR stu.BoardId = p_BoardId
              )
              AND (
                  p_AcademicYearId IS NULL OR p_AcademicYearId = 0
                  OR stu.StudentId IS NULL
                  OR stu.AcademicYearId = p_AcademicYearId
              )
        ) AS UserCount,
        (
            SELECT COUNT(DISTINCT rp.PermissionId)
            FROM `RolePermissions` rp
            WHERE rp.RoleId = r.RoleId
        ) AS PermissionsCount,
        r.CreatedAt,
        r.UpdatedAt
    FROM `Roles` r
    WHERE (p_IncludeInactive = 1 OR r.IsActive = 1)
    ORDER BY r.RoleId ASC;
END //
DELIMITER ;

-- ------------------------------------------------------------------------------------
-- 4. FIX: sp_GetUserRoleAssignments
--    Prevents campus-less records from leaking across campuses when p_CampusId > 0.
--    Note: Super Admin / global users (CollegeId IS NULL) remain visible only when
--    no campus filter is applied (p_CampusId IS NULL OR p_CampusId = 0).
-- ------------------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_GetUserRoleAssignments`;
DELIMITER //
CREATE PROCEDURE `sp_GetUserRoleAssignments`(
    IN p_Search VARCHAR(100),
    IN p_RoleId INT,
    IN p_UserType VARCHAR(50),
    IN p_CampusId INT,
    IN p_BoardId INT,
    IN p_AcademicYearId INT,
    IN p_PageNumber INT,
    IN p_PageSize INT,
    IN p_CollegeId INT
)
BEGIN
    DECLARE v_Offset INT DEFAULT 0;
    IF p_PageNumber IS NULL OR p_PageNumber < 1 THEN SET p_PageNumber = 1; END IF;
    IF p_PageSize IS NULL OR p_PageSize < 1 THEN SET p_PageSize = 10; END IF;
    SET v_Offset = (p_PageNumber - 1) * p_PageSize;

    -- Result Set 1: Total Records
    SELECT COUNT(DISTINCT u.UserId) AS TotalCount
    FROM `Users` u
    LEFT JOIN `Roles` r ON r.RoleId = u.RoleId
    LEFT JOIN `Staff` st ON st.Id = u.StaffId
    LEFT JOIN `Students` stu ON stu.StudentId = u.StudentId
    LEFT JOIN `Departments` d ON d.DepartmentId = st.DepartmentId
    LEFT JOIN `Designations` des ON des.Id = st.DesignationId
    WHERE (p_CollegeId IS NULL OR p_CollegeId = 0 OR u.CollegeId = p_CollegeId)
      AND (p_RoleId IS NULL OR p_RoleId = 0 OR u.RoleId = p_RoleId)
      AND (p_CampusId IS NULL OR p_CampusId = 0 OR st.CampusId = p_CampusId OR stu.CampusId = p_CampusId)
      AND (p_BoardId IS NULL OR p_BoardId = 0 OR st.BoardId = p_BoardId OR stu.BoardId = p_BoardId)
      AND (p_AcademicYearId IS NULL OR p_AcademicYearId = 0 OR stu.StudentId IS NULL OR stu.AcademicYearId = p_AcademicYearId)
      AND (
          p_UserType IS NULL OR p_UserType = '' OR LOWER(p_UserType) = 'all'
          OR CASE
              WHEN stu.StudentId IS NOT NULL THEN 'Student'
              WHEN st.StaffType = 'Non-Teaching' THEN 'Operational'
              WHEN st.StaffType = 'Teaching' THEN 'Faculty'
              WHEN u.AdminId IS NOT NULL THEN 'Staff'
              ELSE 'Staff'
          END = p_UserType
      )
      AND (
          p_Search IS NULL OR p_Search = ''
          OR u.FullName LIKE CONCAT('%', p_Search, '%')
          OR u.Email LIKE CONCAT('%', p_Search, '%')
          OR COALESCE(st.EmployeeId, stu.AdmissionNo, CONCAT('USR-', LPAD(u.UserId, 3, '0'))) LIKE CONCAT('%', p_Search, '%')
          OR r.RoleName LIKE CONCAT('%', p_Search, '%')
          OR COALESCE(d.DepartmentName, '') LIKE CONCAT('%', p_Search, '%')
          OR COALESCE(st.Designation, des.Name, '') LIKE CONCAT('%', p_Search, '%')
      );

    -- Result Set 2: Paginated Rows
    SELECT
        u.UserId,
        u.FullName,
        u.FullName AS Name,
        COALESCE(st.EmployeeId, stu.AdmissionNo, CONCAT('ADM-', LPAD(u.UserId, 3, '0'))) AS UserCode,
        CASE
            WHEN stu.StudentId IS NOT NULL THEN 'Student'
            WHEN st.StaffType = 'Non-Teaching' THEN 'Operational'
            WHEN st.StaffType = 'Teaching' THEN 'Faculty'
            WHEN u.AdminId IS NOT NULL THEN 'Staff'
            ELSE 'Staff'
        END AS UserType,
        COALESCE(d.DepartmentName, 'Administration') AS Department,
        COALESCE(st.Designation, des.Name, IF(stu.StudentId IS NOT NULL, 'Student', 'Administrator')) AS Designation,
        r.RoleId,
        COALESCE(r.RoleName, 'Unassigned') AS RoleName,
        CASE WHEN u.IsActive = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        (SELECT COUNT(*) FROM `UserPermissions` up WHERE up.UserId = u.UserId) AS OverridesCount
    FROM `Users` u
    LEFT JOIN `Roles` r ON r.RoleId = u.RoleId
    LEFT JOIN `Staff` st ON st.Id = u.StaffId
    LEFT JOIN `Students` stu ON stu.StudentId = u.StudentId
    LEFT JOIN `Departments` d ON d.DepartmentId = st.DepartmentId
    LEFT JOIN `Designations` des ON des.Id = st.DesignationId
    WHERE (p_CollegeId IS NULL OR p_CollegeId = 0 OR u.CollegeId = p_CollegeId)
      AND (p_RoleId IS NULL OR p_RoleId = 0 OR u.RoleId = p_RoleId)
      AND (p_CampusId IS NULL OR p_CampusId = 0 OR st.CampusId = p_CampusId OR stu.CampusId = p_CampusId)
      AND (p_BoardId IS NULL OR p_BoardId = 0 OR st.BoardId = p_BoardId OR stu.BoardId = p_BoardId)
      AND (p_AcademicYearId IS NULL OR p_AcademicYearId = 0 OR stu.StudentId IS NULL OR stu.AcademicYearId = p_AcademicYearId)
      AND (
          p_UserType IS NULL OR p_UserType = '' OR LOWER(p_UserType) = 'all'
          OR CASE
              WHEN stu.StudentId IS NOT NULL THEN 'Student'
              WHEN st.StaffType = 'Non-Teaching' THEN 'Operational'
              WHEN st.StaffType = 'Teaching' THEN 'Faculty'
              WHEN u.AdminId IS NOT NULL THEN 'Staff'
              ELSE 'Staff'
          END = p_UserType
      )
      AND (
          p_Search IS NULL OR p_Search = ''
          OR u.FullName LIKE CONCAT('%', p_Search, '%')
          OR u.Email LIKE CONCAT('%', p_Search, '%')
          OR COALESCE(st.EmployeeId, stu.AdmissionNo, CONCAT('USR-', LPAD(u.UserId, 3, '0'))) LIKE CONCAT('%', p_Search, '%')
          OR r.RoleName LIKE CONCAT('%', p_Search, '%')
          OR COALESCE(d.DepartmentName, '') LIKE CONCAT('%', p_Search, '%')
          OR COALESCE(st.Designation, des.Name, '') LIKE CONCAT('%', p_Search, '%')
      )
    ORDER BY CASE WHEN u.StudentId IS NULL THEN 0 ELSE 1 END, u.UserId ASC
    LIMIT p_PageSize OFFSET v_Offset;
END //
DELIMITER ;

-- ------------------------------------------------------------------------------------
-- 5. FIX: sp_UpdateRolePermissions
--    - Removes hardcoded DEFINER="avnadmin"@"%"
--    - Fixes Error 1267 with explicit utf8mb4_unicode_ci collation everywhere
--    - Enforces View dependency (Add/Edit/Delete => View)
--    - Allows ScreenId='' updates to match module-level OR all child rows cleanly
--    - Increments Roles.PermissionsVersion
-- ------------------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_UpdateRolePermissions`;
DELIMITER //
CREATE PROCEDURE `sp_UpdateRolePermissions`(
    IN p_RoleId INT,
    IN p_PermissionsJson LONGTEXT
)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    IF NOT EXISTS (SELECT 1 FROM `Roles` WHERE `RoleId` = p_RoleId) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Role was not found.';
    END IF;

    START TRANSACTION;

    DROP TEMPORARY TABLE IF EXISTS tmp_module_raw;
    CREATE TEMPORARY TABLE tmp_module_raw (
        RawSubModule VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
        ScreenId VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
        CanView TINYINT(1),
        CanAdd TINYINT(1),
        CanEdit TINYINT(1),
        CanDelete TINYINT(1)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    INSERT INTO tmp_module_raw (RawSubModule, ScreenId, CanView, CanAdd, CanEdit, CanDelete)
    SELECT
        TRIM(jt.SubModule) COLLATE utf8mb4_unicode_ci,
        TRIM(COALESCE(jt.ScreenId, '')) COLLATE utf8mb4_unicode_ci,
        IF(jt.CanAdd = 1 OR jt.CanEdit = 1 OR jt.CanDelete = 1, 1, IF(jt.CanView = 1, 1, 0)),
        IF(jt.CanAdd = 1, 1, 0),
        IF(jt.CanEdit = 1, 1, 0),
        IF(jt.CanDelete = 1, 1, 0)
    FROM JSON_TABLE(
        p_PermissionsJson,
        '$[*]' COLUMNS(
            SubModule VARCHAR(100) PATH '$.SubModule',
            ScreenId VARCHAR(100) PATH '$.ScreenId',
            CanView INT PATH '$.CanView',
            CanAdd INT PATH '$.CanAdd',
            CanEdit INT PATH '$.CanEdit',
            CanDelete INT PATH '$.CanDelete'
        )
    ) jt;

    DROP TEMPORARY TABLE IF EXISTS tmp_module_updates;
    CREATE TEMPORARY TABLE tmp_module_updates (
        SubModule VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
        ScreenId VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
        CanView TINYINT(1),
        CanAdd TINYINT(1),
        CanEdit TINYINT(1),
        CanDelete TINYINT(1)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    INSERT INTO tmp_module_updates (SubModule, ScreenId, CanView, CanAdd, CanEdit, CanDelete)
    SELECT
        COALESCE(mka.CanonicalSubModule COLLATE utf8mb4_unicode_ci, r.RawSubModule COLLATE utf8mb4_unicode_ci),
        r.ScreenId,
        MAX(r.CanView),
        MAX(r.CanAdd),
        MAX(r.CanEdit),
        MAX(r.CanDelete)
    FROM tmp_module_raw r
    LEFT JOIN `ModuleKeyAliases` mka
        ON LOWER(mka.AliasKey) COLLATE utf8mb4_unicode_ci = LOWER(r.RawSubModule) COLLATE utf8mb4_unicode_ci
    GROUP BY COALESCE(mka.CanonicalSubModule COLLATE utf8mb4_unicode_ci, r.RawSubModule COLLATE utf8mb4_unicode_ci), r.ScreenId;

    -- Delete existing grants for the targeted submodules & screens
    DELETE rp
    FROM `RolePermissions` rp
    INNER JOIN `Permissions` p ON p.PermissionId = rp.PermissionId
    INNER JOIN tmp_module_updates t
        ON LOWER(t.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci
        AND (
            t.ScreenId = ''
            OR LOWER(t.ScreenId) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.ScreenCode, '')) COLLATE utf8mb4_unicode_ci
            OR LOWER(t.ScreenId) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.Screen, '')) COLLATE utf8mb4_unicode_ci
        )
    WHERE rp.RoleId = p_RoleId;

    -- Insert enabled grants
    INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`, `AssignedAt`)
    SELECT p_RoleId, p.PermissionId, UTC_TIMESTAMP()
    FROM `Permissions` p
    INNER JOIN tmp_module_updates t
        ON LOWER(t.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci
        AND (
            t.ScreenId = ''
            OR LOWER(t.ScreenId) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.ScreenCode, '')) COLLATE utf8mb4_unicode_ci
            OR LOWER(t.ScreenId) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.Screen, '')) COLLATE utf8mb4_unicode_ci
        )
    WHERE (
          (LOWER(p.Action) COLLATE utf8mb4_unicode_ci = 'view'   AND t.CanView = 1)
       OR (LOWER(p.Action) COLLATE utf8mb4_unicode_ci = 'add'    AND t.CanAdd = 1)
       OR (LOWER(p.Action) COLLATE utf8mb4_unicode_ci = 'edit'   AND t.CanEdit = 1)
       OR (LOWER(p.Action) COLLATE utf8mb4_unicode_ci = 'delete' AND t.CanDelete = 1)
    );

    -- Sync newly granted submodules into RoleModules
    INSERT IGNORE INTO `RoleModules` (`RoleId`, `SubModule`, `ModuleKey`, `CreatedAt`)
    SELECT DISTINCT
        p_RoleId,
        p.SubModule,
        LOWER(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(p.SubModule), '&', ''), '/', '-'), '  ', ' '), ' ', '-')),
        UTC_TIMESTAMP()
    FROM tmp_module_updates t
    INNER JOIN `Permissions` p
        ON LOWER(t.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci
    WHERE t.CanView = 1 OR t.CanAdd = 1 OR t.CanEdit = 1 OR t.CanDelete = 1;

    -- Remove RoleModules rows if all permissions for that submodule were revoked
    DELETE rm
    FROM `RoleModules` rm
    WHERE rm.RoleId = p_RoleId
      AND EXISTS (
          SELECT 1
          FROM tmp_module_updates t
          WHERE LOWER(t.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(rm.SubModule) COLLATE utf8mb4_unicode_ci
      )
      AND NOT EXISTS (
          SELECT 1
          FROM `RolePermissions` rp
          INNER JOIN `Permissions` p ON p.PermissionId = rp.PermissionId
          WHERE rp.RoleId = p_RoleId
            AND LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(rm.SubModule) COLLATE utf8mb4_unicode_ci
      );

    UPDATE `Roles`
    SET `UpdatedAt` = UTC_TIMESTAMP(),
        `PermissionsVersion` = `PermissionsVersion` + 1
    WHERE `RoleId` = p_RoleId;

    DROP TEMPORARY TABLE IF EXISTS tmp_module_raw;
    DROP TEMPORARY TABLE IF EXISTS tmp_module_updates;

    COMMIT;
END //
DELIMITER ;

-- ------------------------------------------------------------------------------------
-- 6. FIX: sp_SaveUserPermissionOverrides
--    - Removes hardcoded DEFINER
--    - Explicit utf8mb4_unicode_ci collation everywhere
--    - Enforces View dependency (Add/Edit/Delete => View)
--    - Symmetric ScreenCode='' handling (both grant and revoke apply consistently)
-- ------------------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_SaveUserPermissionOverrides`;
DELIMITER //
CREATE PROCEDURE `sp_SaveUserPermissionOverrides`(
    IN p_UserId INT,
    IN p_OverridesJson JSON,
    IN p_AdminUserId INT,
    IN p_Notes VARCHAR(255)
)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    IF NOT EXISTS (SELECT 1 FROM `Users` WHERE `UserId` = p_UserId) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'User was not found.';
    END IF;

    START TRANSACTION;

    DROP TEMPORARY TABLE IF EXISTS tmp_user_overrides;
    CREATE TEMPORARY TABLE tmp_user_overrides (
        SubModule VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
        ScreenCode VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
        CanView TINYINT(1),
        CanAdd TINYINT(1),
        CanEdit TINYINT(1),
        CanDelete TINYINT(1)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

    INSERT INTO tmp_user_overrides (SubModule, ScreenCode, CanView, CanAdd, CanEdit, CanDelete)
    SELECT
        COALESCE(mka.CanonicalSubModule COLLATE utf8mb4_unicode_ci, TRIM(jt.SubModule) COLLATE utf8mb4_unicode_ci),
        TRIM(COALESCE(NULLIF(jt.ScreenCode, ''), COALESCE(jt.ScreenId, ''))) COLLATE utf8mb4_unicode_ci,
        IF(jt.CanAdd = 1 OR jt.CanEdit = 1 OR jt.CanDelete = 1, 1, IF(jt.CanView = 1, 1, 0)),
        IF(jt.CanAdd = 1, 1, 0),
        IF(jt.CanEdit = 1, 1, 0),
        IF(jt.CanDelete = 1, 1, 0)
    FROM JSON_TABLE(
        p_OverridesJson,
        '$[*]' COLUMNS(
            SubModule VARCHAR(100) PATH '$.SubModule',
            ScreenCode VARCHAR(100) PATH '$.ScreenCode',
            ScreenId VARCHAR(100) PATH '$.ScreenId',
            CanView INT PATH '$.CanView',
            CanAdd INT PATH '$.CanAdd',
            CanEdit INT PATH '$.CanEdit',
            CanDelete INT PATH '$.CanDelete'
        )
    ) jt
    LEFT JOIN `ModuleKeyAliases` mka
        ON LOWER(mka.AliasKey) COLLATE utf8mb4_unicode_ci = LOWER(TRIM(jt.SubModule)) COLLATE utf8mb4_unicode_ci;

    -- Upsert View
    INSERT INTO `UserPermissions` (`UserId`, `PermissionId`, `IsGranted`, `AssignedAt`, `AssignedByUserId`, `Notes`)
    SELECT p_UserId, p.PermissionId, t.CanView, UTC_TIMESTAMP(), p_AdminUserId, COALESCE(p_Notes, 'Manual override')
    FROM `Permissions` p
    INNER JOIN tmp_user_overrides t
        ON LOWER(t.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci
        AND (
            t.ScreenCode = ''
            OR LOWER(t.ScreenCode) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.ScreenCode, '')) COLLATE utf8mb4_unicode_ci
            OR LOWER(t.ScreenCode) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.Screen, '')) COLLATE utf8mb4_unicode_ci
        )
    WHERE LOWER(p.Action) COLLATE utf8mb4_unicode_ci = 'view'
    ON DUPLICATE KEY UPDATE
        `IsGranted` = VALUES(`IsGranted`),
        `AssignedAt` = UTC_TIMESTAMP(),
        `AssignedByUserId` = VALUES(`AssignedByUserId`),
        `Notes` = VALUES(`Notes`);

    -- Upsert Add
    INSERT INTO `UserPermissions` (`UserId`, `PermissionId`, `IsGranted`, `AssignedAt`, `AssignedByUserId`, `Notes`)
    SELECT p_UserId, p.PermissionId, t.CanAdd, UTC_TIMESTAMP(), p_AdminUserId, COALESCE(p_Notes, 'Manual override')
    FROM `Permissions` p
    INNER JOIN tmp_user_overrides t
        ON LOWER(t.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci
        AND (
            t.ScreenCode = ''
            OR LOWER(t.ScreenCode) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.ScreenCode, '')) COLLATE utf8mb4_unicode_ci
            OR LOWER(t.ScreenCode) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.Screen, '')) COLLATE utf8mb4_unicode_ci
        )
    WHERE LOWER(p.Action) COLLATE utf8mb4_unicode_ci = 'add'
    ON DUPLICATE KEY UPDATE
        `IsGranted` = VALUES(`IsGranted`),
        `AssignedAt` = UTC_TIMESTAMP(),
        `AssignedByUserId` = VALUES(`AssignedByUserId`),
        `Notes` = VALUES(`Notes`);

    -- Upsert Edit
    INSERT INTO `UserPermissions` (`UserId`, `PermissionId`, `IsGranted`, `AssignedAt`, `AssignedByUserId`, `Notes`)
    SELECT p_UserId, p.PermissionId, t.CanEdit, UTC_TIMESTAMP(), p_AdminUserId, COALESCE(p_Notes, 'Manual override')
    FROM `Permissions` p
    INNER JOIN tmp_user_overrides t
        ON LOWER(t.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci
        AND (
            t.ScreenCode = ''
            OR LOWER(t.ScreenCode) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.ScreenCode, '')) COLLATE utf8mb4_unicode_ci
            OR LOWER(t.ScreenCode) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.Screen, '')) COLLATE utf8mb4_unicode_ci
        )
    WHERE LOWER(p.Action) COLLATE utf8mb4_unicode_ci = 'edit'
    ON DUPLICATE KEY UPDATE
        `IsGranted` = VALUES(`IsGranted`),
        `AssignedAt` = UTC_TIMESTAMP(),
        `AssignedByUserId` = VALUES(`AssignedByUserId`),
        `Notes` = VALUES(`Notes`);

    -- Upsert Delete
    INSERT INTO `UserPermissions` (`UserId`, `PermissionId`, `IsGranted`, `AssignedAt`, `AssignedByUserId`, `Notes`)
    SELECT p_UserId, p.PermissionId, t.CanDelete, UTC_TIMESTAMP(), p_AdminUserId, COALESCE(p_Notes, 'Manual override')
    FROM `Permissions` p
    INNER JOIN tmp_user_overrides t
        ON LOWER(t.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci
        AND (
            t.ScreenCode = ''
            OR LOWER(t.ScreenCode) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.ScreenCode, '')) COLLATE utf8mb4_unicode_ci
            OR LOWER(t.ScreenCode) COLLATE utf8mb4_unicode_ci = LOWER(COALESCE(p.Screen, '')) COLLATE utf8mb4_unicode_ci
        )
    WHERE LOWER(p.Action) COLLATE utf8mb4_unicode_ci = 'delete'
    ON DUPLICATE KEY UPDATE
        `IsGranted` = VALUES(`IsGranted`),
        `AssignedAt` = UTC_TIMESTAMP(),
        `AssignedByUserId` = VALUES(`AssignedByUserId`),
        `Notes` = VALUES(`Notes`);

    DROP TEMPORARY TABLE IF EXISTS tmp_user_overrides;

    COMMIT;
END //
DELIMITER ;

-- ------------------------------------------------------------------------------------
-- 7. FIX: sp_CheckUserModuleAction (backwards-compatible 3-param signature)
--    - Removes hardcoded DEFINER
--    - Explicit utf8mb4_unicode_ci collation everywhere
--    - Consistent Super Admin bypass (RoleName = 'Super Admin' OR RoleId = 1);
--      Admin (RoleId=2) now respects RolePermissions & UserPermissions unless overridden.
--    - Note: Keep 3 params so existing API code works immediately before V2 adoption.
-- ------------------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_CheckUserModuleAction`;
DELIMITER //
CREATE PROCEDURE `sp_CheckUserModuleAction`(
    IN p_UserId INT,
    IN p_ModuleIdentifier VARCHAR(100),
    IN p_Action VARCHAR(50)
)
BEGIN
    DECLARE v_NormAction VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    DECLARE v_Result INT DEFAULT 0;
    DECLARE v_TargetModule VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    DECLARE v_CleanInput VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

    SET v_CleanInput = LOWER(TRIM(COALESCE(p_ModuleIdentifier, ''))) COLLATE utf8mb4_unicode_ci;

    SET v_NormAction = CASE LOWER(TRIM(COALESCE(p_Action, 'view'))) COLLATE utf8mb4_unicode_ci
        WHEN 'create' THEN 'Add'
        WHEN 'add' THEN 'Add'
        WHEN 'edit' THEN 'Edit'
        WHEN 'update' THEN 'Edit'
        WHEN 'delete' THEN 'Delete'
        ELSE 'View'
    END;

    -- Resolve alias to canonical SubModule
    SELECT CanonicalSubModule COLLATE utf8mb4_unicode_ci INTO v_TargetModule
    FROM `ModuleKeyAliases`
    WHERE LOWER(AliasKey) COLLATE utf8mb4_unicode_ci = v_CleanInput
    LIMIT 1;

    IF v_TargetModule IS NULL OR v_TargetModule = '' THEN
        SET v_TargetModule = TRIM(COALESCE(p_ModuleIdentifier, '')) COLLATE utf8mb4_unicode_ci;
    END IF;

    -- Super Admin unrestricted bypass; all other roles checked via UserPermissions -> RolePermissions
    SELECT
        COALESCE(MAX(CASE
            WHEN u.RoleId = 1 OR LOWER(COALESCE(r.RoleName, '')) COLLATE utf8mb4_unicode_ci = 'super admin' THEN 1
            WHEN up.IsGranted IS NOT NULL THEN up.IsGranted
            WHEN rp.PermissionId IS NOT NULL THEN 1
            ELSE 0
        END), 0) INTO v_Result
    FROM `Users` u
    LEFT JOIN `Roles` r ON r.RoleId = u.RoleId
    INNER JOIN `Permissions` p ON (
        LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(v_TargetModule) COLLATE utf8mb4_unicode_ci
        OR LOWER(p.Module) COLLATE utf8mb4_unicode_ci = LOWER(v_TargetModule) COLLATE utf8mb4_unicode_ci
        OR LOWER(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(p.SubModule), '&', ''), '/', '-'), '  ', ' '), ' ', '-')) COLLATE utf8mb4_unicode_ci = LOWER(v_TargetModule) COLLATE utf8mb4_unicode_ci
    ) AND LOWER(p.Action) COLLATE utf8mb4_unicode_ci = LOWER(v_NormAction) COLLATE utf8mb4_unicode_ci
    LEFT JOIN `RolePermissions` rp ON rp.PermissionId = p.PermissionId AND rp.RoleId = u.RoleId
    LEFT JOIN `UserPermissions` up ON up.PermissionId = p.PermissionId AND up.UserId = u.UserId
    WHERE u.UserId = p_UserId
      AND u.IsActive = 1
      AND (
          u.RoleId = 1
          OR LOWER(COALESCE(r.RoleName, '')) COLLATE utf8mb4_unicode_ci = 'super admin'
          OR up.IsGranted = 1
          OR (up.IsGranted IS NULL AND rp.PermissionId IS NOT NULL)
      );

    -- Enforce View requirement for Add / Edit / Delete
    IF v_Result = 1 AND v_NormAction <> 'View' THEN
        IF NOT EXISTS (
            SELECT 1
            FROM `Users` u
            LEFT JOIN `Roles` r ON r.RoleId = u.RoleId
            INNER JOIN `Permissions` p ON (
                LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(v_TargetModule) COLLATE utf8mb4_unicode_ci
                OR LOWER(p.Module) COLLATE utf8mb4_unicode_ci = LOWER(v_TargetModule) COLLATE utf8mb4_unicode_ci
                OR LOWER(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(p.SubModule), '&', ''), '/', '-'), '  ', ' '), ' ', '-')) COLLATE utf8mb4_unicode_ci = LOWER(v_TargetModule) COLLATE utf8mb4_unicode_ci
            ) AND LOWER(p.Action) COLLATE utf8mb4_unicode_ci = 'view'
            LEFT JOIN `RolePermissions` rp ON rp.PermissionId = p.PermissionId AND rp.RoleId = u.RoleId
            LEFT JOIN `UserPermissions` up ON up.PermissionId = p.PermissionId AND up.UserId = u.UserId
            WHERE u.UserId = p_UserId
              AND u.IsActive = 1
              AND (
                  u.RoleId = 1
                  OR LOWER(COALESCE(r.RoleName, '')) COLLATE utf8mb4_unicode_ci = 'super admin'
                  OR up.IsGranted = 1
                  OR (up.IsGranted IS NULL AND rp.PermissionId IS NOT NULL)
              )
        ) THEN
            SET v_Result = 0;
        END IF;
    END IF;

    SELECT COALESCE(v_Result, 0) AS HasPermission;
END //
DELIMITER ;

-- ------------------------------------------------------------------------------------
-- 8. OPTIONAL: Screen-aware sp_CheckUserModuleScreenAction (ready for Phase 2 adoption)
--    Once backend controllers pass ScreenCode, switch PermissionRepository to call this.
-- ------------------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_CheckUserModuleScreenAction`;
DELIMITER //
CREATE PROCEDURE `sp_CheckUserModuleScreenAction`(
    IN p_UserId INT,
    IN p_ModuleIdentifier VARCHAR(100),
    IN p_ScreenCode VARCHAR(100),
    IN p_Action VARCHAR(50)
)
BEGIN
    DECLARE v_NormAction VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    DECLARE v_Result INT DEFAULT 0;
    DECLARE v_TargetModule VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    DECLARE v_CleanInput VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    DECLARE v_CleanScreen VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

    SET v_CleanInput = LOWER(TRIM(COALESCE(p_ModuleIdentifier, ''))) COLLATE utf8mb4_unicode_ci;
    SET v_CleanScreen = LOWER(TRIM(COALESCE(p_ScreenCode, ''))) COLLATE utf8mb4_unicode_ci;

    SET v_NormAction = CASE LOWER(TRIM(COALESCE(p_Action, 'view'))) COLLATE utf8mb4_unicode_ci
        WHEN 'create' THEN 'Add'
        WHEN 'add' THEN 'Add'
        WHEN 'edit' THEN 'Edit'
        WHEN 'update' THEN 'Edit'
        WHEN 'delete' THEN 'Delete'
        ELSE 'View'
    END;

    SELECT CanonicalSubModule COLLATE utf8mb4_unicode_ci INTO v_TargetModule
    FROM `ModuleKeyAliases`
    WHERE LOWER(AliasKey) COLLATE utf8mb4_unicode_ci = v_CleanInput
    LIMIT 1;

    IF v_TargetModule IS NULL OR v_TargetModule = '' THEN
        SET v_TargetModule = TRIM(COALESCE(p_ModuleIdentifier, '')) COLLATE utf8mb4_unicode_ci;
    END IF;

    SELECT
        COALESCE(MAX(CASE
            WHEN u.RoleId = 1 OR LOWER(COALESCE(r.RoleName, '')) COLLATE utf8mb4_unicode_ci = 'super admin' THEN 1
            WHEN up.IsGranted IS NOT NULL THEN up.IsGranted
            WHEN rp.PermissionId IS NOT NULL THEN 1
            ELSE 0
        END), 0) INTO v_Result
    FROM `Users` u
    LEFT JOIN `Roles` r ON r.RoleId = u.RoleId
    INNER JOIN `Permissions` p ON (
        LOWER(p.SubModule) COLLATE utf8mb4_unicode_ci = LOWER(v_TargetModule) COLLATE utf8mb4_unicode_ci
        OR LOWER(p.Module) COLLATE utf8mb4_unicode_ci = LOWER(v_TargetModule) COLLATE utf8mb4_unicode_ci
        OR LOWER(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(p.SubModule), '&', ''), '/', '-'), '  ', ' '), ' ', '-')) COLLATE utf8mb4_unicode_ci = LOWER(v_TargetModule) COLLATE utf8mb4_unicode_ci
    )
    AND (
        v_CleanScreen = ''
        OR LOWER(COALESCE(p.ScreenCode, '')) COLLATE utf8mb4_unicode_ci = v_CleanScreen
        OR LOWER(COALESCE(p.Screen, '')) COLLATE utf8mb4_unicode_ci = v_CleanScreen
    )
    AND LOWER(p.Action) COLLATE utf8mb4_unicode_ci = LOWER(v_NormAction) COLLATE utf8mb4_unicode_ci
    LEFT JOIN `RolePermissions` rp ON rp.PermissionId = p.PermissionId AND rp.RoleId = u.RoleId
    LEFT JOIN `UserPermissions` up ON up.PermissionId = p.PermissionId AND up.UserId = u.UserId
    WHERE u.UserId = p_UserId
      AND u.IsActive = 1
      AND (
          u.RoleId = 1
          OR LOWER(COALESCE(r.RoleName, '')) COLLATE utf8mb4_unicode_ci = 'super admin'
          OR up.IsGranted = 1
          OR (up.IsGranted IS NULL AND rp.PermissionId IS NOT NULL)
      );

    SELECT COALESCE(v_Result, 0) AS HasPermission;
END //
DELIMITER ;

-- ------------------------------------------------------------------------------------
-- 9. VERIFICATION QUERIES (run after executing sections 1-8)
-- ------------------------------------------------------------------------------------
-- Confirm HOD has no Delete permissions left on Overview/Academic (expect 0 rows):
SELECT r.RoleName, p.Module, p.SubModule, p.Action
FROM `RolePermissions` rp
INNER JOIN `Roles` r ON r.RoleId = rp.RoleId
INNER JOIN `Permissions` p ON p.PermissionId = rp.PermissionId
WHERE rp.RoleId = 3 AND p.Module IN ('Overview', 'Academic') AND p.Action = 'Delete';

-- Check for duplicate RoleNames (case-insensitive, trimmed):
SELECT LOWER(TRIM(RoleName)) AS NormalizedName, COUNT(*) AS Cnt
FROM `Roles`
GROUP BY LOWER(TRIM(RoleName))
HAVING COUNT(*) > 1;

-- Verify procedure definitions exist without avnadmin definer:
SELECT ROUTINE_NAME, DEFINER, LAST_ALTERED
FROM information_schema.ROUTINES
WHERE ROUTINE_SCHEMA = DATABASE()
  AND ROUTINE_NAME IN (
      'sp_GetRoleCards',
      'sp_GetUserRoleAssignments',
      'sp_UpdateRolePermissions',
      'sp_SaveUserPermissionOverrides',
      'sp_CheckUserModuleAction',
      'sp_CheckUserModuleScreenAction'
  )
ORDER BY ROUTINE_NAME;

-- Spot-check role cards match real Users.RoleId counts:
CALL sp_GetRoleCards(NULL, NULL, NULL, 0);
