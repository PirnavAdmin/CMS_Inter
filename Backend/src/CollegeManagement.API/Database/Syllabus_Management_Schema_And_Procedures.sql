-- =============================================================================
-- SYLLABUS MANAGEMENT MODULE - DATABASE SCHEMA & STORED PROCEDURES
-- Database: MySQL 8.0+ (utf8mb4_unicode_ci)
-- Matches CMS multi-tenant (CollegeId, CampusId) & academic hierarchy schema
-- =============================================================================

-- PART 1: CORE TABLES

CREATE TABLE IF NOT EXISTS `Syllabi` (
    `SyllabusId` INT NOT NULL AUTO_INCREMENT,
    `CollegeId` INT NOT NULL,
    `CampusId` INT NOT NULL,
    `BoardId` INT NOT NULL,
    `AcademicYearId` INT NOT NULL,
    `AcademicLevelId` INT NOT NULL,
    `GroupId` INT NOT NULL,
    `ProgramId` INT NOT NULL,
    `SubjectId` INT NOT NULL,
    `Title` VARCHAR(200) NOT NULL,
    `Version` VARCHAR(60) NOT NULL,
    `Description` VARCHAR(2000) NULL,
    `TextbookReference` VARCHAR(500) NULL,
    `PdfFileName` VARCHAR(255) NULL,
    `PdfFilePath` VARCHAR(500) NULL,
    `PdfFileSizeBytes` BIGINT NULL,
    `Status` VARCHAR(20) NOT NULL DEFAULT 'Draft',
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` INT NULL,
    `UpdatedBy` INT NULL,
    `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `UpdatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`SyllabusId`),
    KEY `IX_Syllabi_TenantContext` (`CollegeId`, `CampusId`, `BoardId`, `AcademicYearId`, `IsDeleted`),
    KEY `IX_Syllabi_AcademicFilter` (`CollegeId`, `CampusId`, `AcademicLevelId`, `GroupId`, `ProgramId`, `SubjectId`, `Status`, `IsDeleted`),
    KEY `IX_Syllabi_Status` (`Status`, `IsDeleted`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `SyllabusChapters` (
    `ChapterId` INT NOT NULL AUTO_INCREMENT,
    `SyllabusId` INT NOT NULL,
    `ChapterName` VARCHAR(200) NOT NULL,
    `Description` VARCHAR(1000) NULL,
    `EstimatedPeriods` INT NOT NULL DEFAULT 0,
    `SequenceNo` INT NOT NULL DEFAULT 1,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `UpdatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`ChapterId`),
    KEY `IX_SyllabusChapters_SyllabusId` (`SyllabusId`, `IsDeleted`, `SequenceNo`),
    CONSTRAINT `FK_SyllabusChapters_Syllabi` FOREIGN KEY (`SyllabusId`) REFERENCES `Syllabi` (`SyllabusId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `SyllabusTopics` (
    `TopicId` INT NOT NULL AUTO_INCREMENT,
    `ChapterId` INT NOT NULL,
    `SyllabusId` INT NOT NULL,
    `TopicName` VARCHAR(200) NOT NULL,
    `Description` VARCHAR(1000) NULL,
    `SequenceNo` INT NOT NULL DEFAULT 1,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `UpdatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`TopicId`),
    KEY `IX_SyllabusTopics_ChapterId` (`ChapterId`, `IsDeleted`, `SequenceNo`),
    KEY `IX_SyllabusTopics_SyllabusId` (`SyllabusId`, `IsDeleted`),
    CONSTRAINT `FK_SyllabusTopics_Chapters` FOREIGN KEY (`ChapterId`) REFERENCES `SyllabusChapters` (`ChapterId`) ON DELETE CASCADE,
    CONSTRAINT `FK_SyllabusTopics_Syllabi` FOREIGN KEY (`SyllabusId`) REFERENCES `Syllabi` (`SyllabusId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `SyllabusTeachingPlans` (
    `TeachingPlanId` INT NOT NULL AUTO_INCREMENT,
    `CollegeId` INT NOT NULL,
    `CampusId` INT NOT NULL,
    `SyllabusId` INT NOT NULL,
    `ChapterId` INT NOT NULL,
    `SectionId` INT NOT NULL,
    `FacultyStaffId` INT NOT NULL,
    `PlannedStartDate` DATE NOT NULL,
    `PlannedCompletionDate` DATE NOT NULL,
    `EstimatedPeriods` INT NOT NULL DEFAULT 0,
    `Remarks` VARCHAR(1000) NULL,
    `ChapterCompleted` TINYINT(1) NOT NULL DEFAULT 0,
    `ActualPeriods` INT NULL,
    `ActualCompletionDate` DATE NULL,
    `TeachingRemarks` VARCHAR(1000) NULL,
    `ProgressPercentage` INT NOT NULL DEFAULT 0,
    `Status` VARCHAR(20) NOT NULL DEFAULT 'Not Started',
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` INT NULL,
    `UpdatedBy` INT NULL,
    `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `UpdatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`TeachingPlanId`),
    KEY `IX_SyllabusPlans_TenantContext` (`CollegeId`, `CampusId`, `IsDeleted`),
    KEY `IX_SyllabusPlans_SyllabusChapterSection` (`SyllabusId`, `ChapterId`, `SectionId`, `IsDeleted`),
    KEY `IX_SyllabusPlans_Faculty` (`FacultyStaffId`, `IsDeleted`),
    KEY `IX_SyllabusPlans_StatusDue` (`CollegeId`, `CampusId`, `Status`, `PlannedCompletionDate`, `IsDeleted`),
    CONSTRAINT `FK_SyllabusPlans_Syllabi` FOREIGN KEY (`SyllabusId`) REFERENCES `Syllabi` (`SyllabusId`) ON DELETE CASCADE,
    CONSTRAINT `FK_SyllabusPlans_Chapters` FOREIGN KEY (`ChapterId`) REFERENCES `SyllabusChapters` (`ChapterId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `SyllabusTeachingPlanTopicProgress` (
    `ProgressId` INT NOT NULL AUTO_INCREMENT,
    `TeachingPlanId` INT NOT NULL,
    `TopicId` INT NOT NULL,
    `IsCompleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CompletedAt` DATETIME(6) NULL,
    `UpdatedBy` INT NULL,
    `UpdatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`ProgressId`),
    UNIQUE KEY `UQ_SyllabusPlanTopic` (`TeachingPlanId`, `TopicId`),
    KEY `IX_SyllabusPlanTopic_TopicId` (`TopicId`),
    CONSTRAINT `FK_SyllabusPlanTopic_Plan` FOREIGN KEY (`TeachingPlanId`) REFERENCES `SyllabusTeachingPlans` (`TeachingPlanId`) ON DELETE CASCADE,
    CONSTRAINT `FK_SyllabusPlanTopic_Topic` FOREIGN KEY (`TopicId`) REFERENCES `SyllabusTopics` (`TopicId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- PART 4: STORED PROCEDURES

DROP PROCEDURE IF EXISTS usp_Syllabus_GetList;
DELIMITER $$
CREATE PROCEDURE usp_Syllabus_GetList(
    IN p_CollegeId INT,
    IN p_CampusId INT,
    IN p_BoardId INT,
    IN p_AcademicYearId INT,
    IN p_AcademicLevelId INT,
    IN p_GroupId INT,
    IN p_ProgramId INT,
    IN p_SubjectId INT,
    IN p_Status VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Search VARCHAR(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_PageNumber INT,
    IN p_PageSize INT
)
BEGIN
    DECLARE v_Offset INT DEFAULT 0;
    DECLARE v_SearchPattern VARCHAR(160) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

    SET p_PageNumber = IFNULL(NULLIF(p_PageNumber, 0), 1);
    SET p_PageSize = IFNULL(NULLIF(p_PageSize, 0), 20);
    SET v_Offset = (p_PageNumber - 1) * p_PageSize;
    SET v_SearchPattern = CASE
        WHEN p_Search IS NULL OR TRIM(p_Search) = '' THEN NULL
        ELSE CONCAT('%', TRIM(p_Search), '%') COLLATE utf8mb4_unicode_ci
    END;

    SELECT
        s.SyllabusId,
        s.CollegeId,
        s.CampusId,
        s.BoardId,
        s.AcademicYearId,
        s.AcademicLevelId,
        al.LevelName AS AcademicLevelName,
        s.GroupId,
        g.GroupName,
        s.ProgramId,
        p.ProgramName,
        s.SubjectId,
        sub.SubjectName,
        sub.SubjectCode,
        s.Title,
        s.Version,
        s.Description,
        s.TextbookReference,
        s.PdfFileName,
        s.PdfFileSizeBytes,
        CASE WHEN s.PdfFilePath IS NOT NULL AND s.PdfFilePath <> '' THEN 1 ELSE 0 END AS HasPdf,
        s.Status,
        s.CreatedAt,
        s.UpdatedAt AS LastUpdated,
        (SELECT COUNT(*) FROM SyllabusChapters sc WHERE sc.SyllabusId = s.SyllabusId AND sc.IsDeleted = 0) AS ChapterCount,
        (SELECT COUNT(*) FROM SyllabusTopics st WHERE st.SyllabusId = s.SyllabusId AND st.IsDeleted = 0) AS TopicCount,
        (SELECT IFNULL(SUM(sc.EstimatedPeriods), 0) FROM SyllabusChapters sc WHERE sc.SyllabusId = s.SyllabusId AND sc.IsDeleted = 0) AS TotalEstimatedPeriods,
        (SELECT COUNT(*) FROM SyllabusTeachingPlans tp WHERE tp.SyllabusId = s.SyllabusId AND tp.IsDeleted = 0) AS TeachingPlanCount
    FROM Syllabi s
    INNER JOIN Subjects sub ON sub.SubjectId = s.SubjectId
    INNER JOIN AcademicLevels al ON al.AcademicLevelId = s.AcademicLevelId
    INNER JOIN `Groups` g ON g.GroupId = s.GroupId
    INNER JOIN Programs p ON p.ProgramId = s.ProgramId
    WHERE s.IsDeleted = 0
      AND s.CollegeId = p_CollegeId
      AND (p_CampusId IS NULL OR s.CampusId = p_CampusId)
      AND (p_BoardId IS NULL OR s.BoardId = p_BoardId)
      AND (p_AcademicYearId IS NULL OR s.AcademicYearId = p_AcademicYearId)
      AND (p_AcademicLevelId IS NULL OR s.AcademicLevelId = p_AcademicLevelId)
      AND (p_GroupId IS NULL OR s.GroupId = p_GroupId)
      AND (p_ProgramId IS NULL OR s.ProgramId = p_ProgramId)
      AND (p_SubjectId IS NULL OR s.SubjectId = p_SubjectId)
      AND (p_Status IS NULL OR p_Status COLLATE utf8mb4_unicode_ci = '' OR LOWER(s.Status) = LOWER(p_Status) COLLATE utf8mb4_unicode_ci)
      AND (
          v_SearchPattern IS NULL
          OR s.Title LIKE v_SearchPattern
          OR s.Version LIKE v_SearchPattern
          OR IFNULL(s.TextbookReference, '') LIKE v_SearchPattern
          OR sub.SubjectName LIKE v_SearchPattern
          OR sub.SubjectCode LIKE v_SearchPattern
          OR EXISTS (
              SELECT 1 FROM SyllabusChapters sc2
              WHERE sc2.SyllabusId = s.SyllabusId AND sc2.IsDeleted = 0 AND sc2.ChapterName LIKE v_SearchPattern
          )
      )
    ORDER BY s.UpdatedAt DESC, s.SyllabusId DESC
    LIMIT p_PageSize OFFSET v_Offset;
END$$
DELIMITER ;

DROP PROCEDURE IF EXISTS usp_Syllabus_GetOverviewStats;
DELIMITER $$
CREATE PROCEDURE usp_Syllabus_GetOverviewStats(
    IN p_CollegeId INT,
    IN p_CampusId INT,
    IN p_BoardId INT,
    IN p_AcademicYearId INT,
    IN p_AsOfDate DATE
)
BEGIN
    DECLARE v_AsOf DATE;
    SET v_AsOf = IFNULL(p_AsOfDate, UTC_DATE());

    SELECT
        (SELECT COUNT(DISTINCT s.SubjectId)
         FROM Syllabi s
         WHERE s.IsDeleted = 0 AND s.Status = 'Published'
           AND s.CollegeId = p_CollegeId
           AND (p_CampusId IS NULL OR s.CampusId = p_CampusId)
           AND (p_BoardId IS NULL OR s.BoardId = p_BoardId)
           AND (p_AcademicYearId IS NULL OR s.AcademicYearId = p_AcademicYearId)) AS TotalSubjects,
        (SELECT COUNT(*)
         FROM SyllabusChapters sc
         INNER JOIN Syllabi s ON s.SyllabusId = sc.SyllabusId
         WHERE sc.IsDeleted = 0 AND s.IsDeleted = 0 AND s.Status = 'Published'
           AND s.CollegeId = p_CollegeId
           AND (p_CampusId IS NULL OR s.CampusId = p_CampusId)
           AND (p_BoardId IS NULL OR s.BoardId = p_BoardId)
           AND (p_AcademicYearId IS NULL OR s.AcademicYearId = p_AcademicYearId)) AS TotalChapters,
        IFNULL(SUM(CASE WHEN tp.ProgressPercentage = 100 THEN 1 ELSE 0 END), 0) AS CompletedPlannedChapters,
        IFNULL(SUM(CASE WHEN tp.ProgressPercentage < 100 THEN 1 ELSE 0 END), 0) AS PendingPlannedChapters,
        IFNULL(SUM(CASE WHEN tp.ProgressPercentage < 100 AND tp.PlannedCompletionDate < v_AsOf THEN 1 ELSE 0 END), 0) AS DelayedTeachingPlans
    FROM SyllabusTeachingPlans tp
    INNER JOIN Syllabi s ON s.SyllabusId = tp.SyllabusId
    WHERE tp.IsDeleted = 0 AND s.IsDeleted = 0
      AND s.CollegeId = p_CollegeId
      AND (p_CampusId IS NULL OR s.CampusId = p_CampusId)
      AND (p_BoardId IS NULL OR s.BoardId = p_BoardId)
      AND (p_AcademicYearId IS NULL OR s.AcademicYearId = p_AcademicYearId);
END$$
DELIMITER ;
