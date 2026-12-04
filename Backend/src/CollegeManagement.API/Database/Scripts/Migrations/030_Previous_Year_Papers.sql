-- Migration: Previous Year Examination Papers Module
-- Tables: PreviousYearPapers, PreviousYearPaperPrograms, PreviousYearPaperAcademicLevels, PreviousYearPaperFiles

CREATE TABLE IF NOT EXISTS `PreviousYearPapers` (
    `PaperRecordId` INT NOT NULL AUTO_INCREMENT,
    `CollegeId` INT NOT NULL,
    `CampusId` INT NULL,
    `BoardId` INT NULL,
    `AcademicYearId` INT NULL,
    `AcademicYearName` VARCHAR(100) NULL,
    `ExamCategory` VARCHAR(100) NOT NULL,
    `ExamCategoryType` VARCHAR(50) NOT NULL,
    `ExaminationYear` INT NOT NULL,
    `ExaminationName` VARCHAR(200) NOT NULL,
    `ExaminationCode` VARCHAR(50) NULL,
    `GroupId` INT NULL,
    `GroupName` VARCHAR(150) NULL,
    `SubjectId` INT NULL,
    `SubjectName` VARCHAR(200) NULL,
    `SubjectCode` VARCHAR(50) NULL,
    `BaseFileName` VARCHAR(200) NOT NULL,
    `UploadStatus` VARCHAR(30) NOT NULL DEFAULT 'Uploaded',
    `LastUploadedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `CreatedByUserId` INT NULL,
    `UpdatedByUserId` INT NULL,
    `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `UpdatedAt` DATETIME(6) NULL,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (`PaperRecordId`),
    KEY `IX_PYP_College_Deleted_Uploaded` (`CollegeId`, `IsDeleted`, `LastUploadedAt`),
    KEY `IX_PYP_College_Board_Year` (`CollegeId`, `BoardId`, `AcademicYearId`, `ExaminationYear`),
    KEY `IX_PYP_College_Group_Subject` (`CollegeId`, `GroupId`, `SubjectId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `PreviousYearPaperPrograms` (
    `Id` INT NOT NULL AUTO_INCREMENT,
    `PaperRecordId` INT NOT NULL,
    `ProgramId` INT NOT NULL,
    `ProgramName` VARCHAR(150) NOT NULL DEFAULT '',
    PRIMARY KEY (`Id`),
    KEY `IX_PYPPrograms_Record_Program` (`PaperRecordId`, `ProgramId`),
    CONSTRAINT `FK_PYPPrograms_PaperRecord` FOREIGN KEY (`PaperRecordId`) REFERENCES `PreviousYearPapers` (`PaperRecordId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `PreviousYearPaperAcademicLevels` (
    `Id` INT NOT NULL AUTO_INCREMENT,
    `PaperRecordId` INT NOT NULL,
    `AcademicLevelId` INT NOT NULL,
    `AcademicLevelName` VARCHAR(150) NOT NULL DEFAULT '',
    PRIMARY KEY (`Id`),
    KEY `IX_PYPLevels_Record_Level` (`PaperRecordId`, `AcademicLevelId`),
    CONSTRAINT `FK_PYPLevels_PaperRecord` FOREIGN KEY (`PaperRecordId`) REFERENCES `PreviousYearPapers` (`PaperRecordId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `PreviousYearPaperFiles` (
    `FileId` INT NOT NULL AUTO_INCREMENT,
    `PaperRecordId` INT NOT NULL,
    `CollegeId` INT NOT NULL,
    `FileName` VARCHAR(255) NOT NULL,
    `OriginalName` VARCHAR(255) NOT NULL,
    `StoredRelativePath` VARCHAR(500) NOT NULL,
    `MimeType` VARCHAR(100) NOT NULL DEFAULT 'application/pdf',
    `FileSizeBytes` BIGINT NOT NULL DEFAULT 0,
    `Sha256Hash` VARCHAR(64) NULL,
    `DisplayOrder` INT NOT NULL DEFAULT 0,
    `UploadedByUserId` INT NULL,
    `UploadedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    PRIMARY KEY (`FileId`),
    KEY `IX_PYPFiles_Record_Deleted` (`PaperRecordId`, `IsDeleted`),
    KEY `IX_PYPFiles_College_File` (`CollegeId`, `FileId`),
    CONSTRAINT `FK_PYPFiles_PaperRecord` FOREIGN KEY (`PaperRecordId`) REFERENCES `PreviousYearPapers` (`PaperRecordId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
