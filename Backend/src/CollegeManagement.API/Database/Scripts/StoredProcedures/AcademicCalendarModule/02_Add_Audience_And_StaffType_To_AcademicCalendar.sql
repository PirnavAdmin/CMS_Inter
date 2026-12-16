-- =============================================================================
-- 02_Add_Audience_And_StaffType_To_AcademicCalendar.sql
-- Adds target Audience ('Student', 'Staff', 'Both') and StaffType
-- ('All Staff', 'Teaching Staff', 'Non-Teaching Staff') columns to AcademicCalendarEvents.
-- Safe, idempotent migration across primary & tenant databases.
-- =============================================================================

SET @dbname = DATABASE();

-- 1. Add Audience column if missing
SET @col_audience = (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @dbname
      AND TABLE_NAME = 'AcademicCalendarEvents'
      AND COLUMN_NAME = 'Audience'
);
SET @sql = IF(
    @col_audience = 0,
    'ALTER TABLE `AcademicCalendarEvents` ADD COLUMN `Audience` VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT ''Both'' AFTER `Location`',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. Add StaffType column if missing
SET @col_stafftype = (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @dbname
      AND TABLE_NAME = 'AcademicCalendarEvents'
      AND COLUMN_NAME = 'StaffType'
);
SET @sql = IF(
    @col_stafftype = 0,
    'ALTER TABLE `AcademicCalendarEvents` ADD COLUMN `StaffType` VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL DEFAULT ''All Staff'' AFTER `Audience`',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. Backfill legacy rows cleanly
UPDATE `AcademicCalendarEvents`
SET `Audience` = 'Both'
WHERE `Audience` IS NULL OR TRIM(`Audience`) = '';

UPDATE `AcademicCalendarEvents`
SET `StaffType` = 'All Staff'
WHERE LOWER(TRIM(`Audience`)) COLLATE utf8mb4_unicode_ci IN ('staff', 'both')
  AND (`StaffType` IS NULL OR TRIM(`StaffType`) = '');

-- 4. Add composite index for audience & status queries if missing
SET @idx_audience = (
    SELECT COUNT(*)
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = @dbname
      AND TABLE_NAME = 'AcademicCalendarEvents'
      AND INDEX_NAME = 'IX_AcademicCalendar_Audience'
);
SET @sql = IF(
    @idx_audience = 0,
    'ALTER TABLE `AcademicCalendarEvents` ADD INDEX `IX_AcademicCalendar_Audience` (`IsDeleted`, `Status`, `Audience`, `StaffType`, `StartDate`, `EndDate`)',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
