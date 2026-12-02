-- ============================================================================
-- 36_Transport_Validation_And_SP_Fixes.sql
-- Fixes stored procedure bugs and aligns database-level checks with
-- Backend transport validations without breaking existing records.
-- ============================================================================

-- 1. Fix sp_CheckPickupPointExists (Id -> PickupPointId, IsDeleted = 0)
DROP PROCEDURE IF EXISTS `sp_CheckPickupPointExists`;
DELIMITER $$
CREATE PROCEDURE `sp_CheckPickupPointExists`(
    IN p_RouteId   BIGINT,
    IN p_StopName  VARCHAR(255),
    IN p_ExcludeId BIGINT,
    IN p_CollegeId INT
)
BEGIN
    SELECT COUNT(1)
    FROM `PickupPoints`
    WHERE `RouteId` = p_RouteId
      AND `IsDeleted` = 0
      AND LOWER(TRIM(COALESCE(`StopName`, `PickupPointName`, '') COLLATE utf8mb4_unicode_ci)) = LOWER(TRIM(p_StopName COLLATE utf8mb4_unicode_ci))
      AND (p_ExcludeId IS NULL OR `PickupPointId` != p_ExcludeId)
      AND (p_CollegeId IS NULL OR p_CollegeId <= 0 OR `CollegeId` = p_CollegeId);
END$$
DELIMITER ;

-- 2. Fix sp_CheckPickupPointSequenceExists (Id -> PickupPointId, IsDeleted = 0, StopOrder/SequenceNo)
DROP PROCEDURE IF EXISTS `sp_CheckPickupPointSequenceExists`;
DELIMITER $$
CREATE PROCEDURE `sp_CheckPickupPointSequenceExists`(
    IN p_RouteId    BIGINT,
    IN p_SequenceNo INT,
    IN p_ExcludeId  BIGINT,
    IN p_CollegeId  INT
)
BEGIN
    SELECT COUNT(1)
    FROM `PickupPoints`
    WHERE `RouteId` = p_RouteId
      AND `IsDeleted` = 0
      AND COALESCE(`SequenceNo`, `StopOrder`) = p_SequenceNo
      AND (p_ExcludeId IS NULL OR `PickupPointId` != p_ExcludeId)
      AND (p_CollegeId IS NULL OR p_CollegeId <= 0 OR `CollegeId` = p_CollegeId);
END$$
DELIMITER ;

-- 3. Fix sp_CreateTransportVehicleAssignments
--    - Remove silent auto-deactivation of active vehicle assignments
--    - Accept p_UpdatedBy matching TransportVehicleAssignmentRepository.CreateAsync
DROP PROCEDURE IF EXISTS `sp_CreateTransportVehicleAssignments`;
DELIMITER $$
CREATE PROCEDURE `sp_CreateTransportVehicleAssignments`(
    IN p_RouteId BIGINT,
    IN p_VehicleId BIGINT,
    IN p_DriverId BIGINT,
    IN p_AttendantId BIGINT,
    IN p_EffectiveFrom DATETIME,
    IN p_EffectiveTo DATETIME,
    IN p_Shift VARCHAR(50),
    IN p_MorningTripTime VARCHAR(20),
    IN p_EveningTripTime VARCHAR(20),
    IN p_Remarks VARCHAR(255),
    IN p_Status TINYINT(1),
    IN p_IsActive TINYINT(1),
    IN p_CreatedBy BIGINT,
    IN p_UpdatedBy BIGINT,
    IN p_CampusId INT,
    IN p_CollegeId INT
)
BEGIN
    DECLARE v_EffectiveFrom DATETIME;
    DECLARE v_CampusId INT;
    DECLARE v_CollegeId INT;

    SET v_EffectiveFrom = COALESCE(p_EffectiveFrom, NOW());

    SET v_CampusId = COALESCE(
        NULLIF(p_CampusId, 0),
        (SELECT `CampusId` FROM `TransportRoutes` WHERE `RouteId` = p_RouteId LIMIT 1),
        (SELECT `CampusId` FROM `TransportVehicles` WHERE `VehicleId` = p_VehicleId LIMIT 1),
        1
    );

    SET v_CollegeId = COALESCE(
        NULLIF(p_CollegeId, 0),
        (SELECT `CollegeId` FROM `TransportVehicles` WHERE `VehicleId` = p_VehicleId LIMIT 1),
        (SELECT `CollegeId` FROM `Campuses` WHERE `CampusId` = v_CampusId LIMIT 1),
        1
    );

    INSERT INTO `TransportVehicleAssignments` (
        `RouteId`, `VehicleId`, `DriverId`, `AttendantId`, `CampusId`, `CollegeId`,
        `EffectiveFrom`, `EffectiveTo`, `Shift`, `MorningTripTime`, `EveningTripTime`,
        `Remarks`, `Status`, `IsActive`, `IsDeleted`, `CreatedBy`, `UpdatedBy`, `CreatedAt`
    ) VALUES (
        p_RouteId, p_VehicleId, p_DriverId, p_AttendantId, v_CampusId, v_CollegeId,
        v_EffectiveFrom, p_EffectiveTo, COALESCE(NULLIF(TRIM(p_Shift), ''), 'Morning'),
        p_MorningTripTime, p_EveningTripTime,
        p_Remarks, COALESCE(p_Status, 1), COALESCE(p_IsActive, 1), 0, p_CreatedBy, p_UpdatedBy, NOW()
    );

    SELECT LAST_INSERT_ID() AS AssignmentId;
END$$
DELIMITER ;

-- 4. Fix sp_UpdateTransportVehicleAssignments (WHERE AssignmentId = p_Id instead of Id)
DROP PROCEDURE IF EXISTS `sp_UpdateTransportVehicleAssignments`;
DELIMITER $$
CREATE PROCEDURE `sp_UpdateTransportVehicleAssignments`(
    IN p_Id BIGINT,
    IN p_RouteId BIGINT,
    IN p_VehicleId BIGINT,
    IN p_DriverId BIGINT,
    IN p_AttendantId BIGINT,
    IN p_EffectiveFrom DATETIME,
    IN p_EffectiveTo DATETIME,
    IN p_Shift VARCHAR(50),
    IN p_MorningTripTime VARCHAR(20),
    IN p_EveningTripTime VARCHAR(20),
    IN p_Remarks VARCHAR(255),
    IN p_Status TINYINT(1),
    IN p_IsActive TINYINT(1),
    IN p_CreatedBy BIGINT,
    IN p_UpdatedBy BIGINT,
    IN p_CollegeId INT
)
BEGIN
    UPDATE `TransportVehicleAssignments`
    SET
        `RouteId` = COALESCE(NULLIF(p_RouteId, 0), `RouteId`),
        `VehicleId` = COALESCE(NULLIF(p_VehicleId, 0), `VehicleId`),
        `DriverId` = COALESCE(NULLIF(p_DriverId, 0), `DriverId`),
        `AttendantId` = p_AttendantId,
        `EffectiveFrom` = COALESCE(p_EffectiveFrom, `EffectiveFrom`),
        `EffectiveTo` = p_EffectiveTo,
        `Shift` = COALESCE(NULLIF(TRIM(p_Shift), ''), `Shift`),
        `MorningTripTime` = p_MorningTripTime,
        `EveningTripTime` = p_EveningTripTime,
        `Remarks` = p_Remarks,
        `Status` = COALESCE(p_Status, `Status`),
        `IsActive` = COALESCE(p_IsActive, `IsActive`),
        `UpdatedBy` = p_UpdatedBy,
        `UpdatedAt` = NOW()
    WHERE `AssignmentId` = p_Id
      AND `IsDeleted` = 0
      AND (p_CollegeId IS NULL OR p_CollegeId <= 0 OR `CollegeId` = p_CollegeId);

    SELECT ROW_COUNT() AS AffectedRows;
END$$
DELIMITER ;

-- 5. Fix sp_CreateStudentTransportAssignments
--    - Remove s.IsDeleted = 0 (Students table uses IsActive = 1)
--    - Populate mandatory StartDate, CampusId, CollegeId, and optional VehicleAssignmentId
DROP PROCEDURE IF EXISTS `sp_CreateStudentTransportAssignments`;
DELIMITER $$
CREATE PROCEDURE `sp_CreateStudentTransportAssignments`(
    IN p_AdmissionNo VARCHAR(50),
    IN p_RouteId BIGINT,
    IN p_PickupPointId BIGINT,
    IN p_VehicleAssignmentId BIGINT,
    IN p_EffectiveFrom DATETIME,
    IN p_EffectiveTo DATETIME,
    IN p_TransportType VARCHAR(20),
    IN p_Remarks VARCHAR(255),
    IN p_Status TINYINT(1),
    IN p_IsDeleted TINYINT(1),
    IN p_CreatedBy BIGINT,
    IN p_UpdatedBy BIGINT,
    IN p_CampusId INT,
    IN p_CollegeId INT
)
BEGIN
    DECLARE v_StudentId BIGINT DEFAULT NULL;
    DECLARE v_CampusId INT DEFAULT NULL;
    DECLARE v_CollegeId INT DEFAULT NULL;
    DECLARE v_EffectiveFrom DATETIME;
    DECLARE v_VehicleAssignmentId BIGINT DEFAULT NULL;

    SET v_EffectiveFrom = COALESCE(p_EffectiveFrom, NOW());

    SET v_CampusId = COALESCE(
        NULLIF(p_CampusId, 0),
        (SELECT `CampusId` FROM `TransportRoutes` WHERE `RouteId` = p_RouteId LIMIT 1)
    );

    SET v_CollegeId = COALESCE(
        NULLIF(p_CollegeId, 0),
        (SELECT `CollegeId` FROM `Campuses` WHERE `CampusId` = v_CampusId LIMIT 1),
        (SELECT `CollegeId` FROM `TransportRoutes` WHERE `RouteId` = p_RouteId LIMIT 1)
    );

    SELECT s.`StudentId`, COALESCE(s.`CampusId`, v_CampusId)
    INTO v_StudentId, v_CampusId
    FROM `Students` s
    LEFT JOIN `Campuses` c ON s.`CampusId` = c.`CampusId`
    WHERE s.`AdmissionNo` = (p_AdmissionNo COLLATE utf8mb4_unicode_ci)
      AND s.`IsActive` = 1
      AND (v_CollegeId IS NULL OR v_CollegeId <= 0 OR c.`CollegeId` = v_CollegeId)
      AND (v_CampusId IS NULL OR v_CampusId <= 0 OR s.`CampusId` = v_CampusId)
    ORDER BY s.`StudentId` DESC
    LIMIT 1;

    IF v_StudentId IS NULL THEN
        SELECT s.`StudentId`, COALESCE(s.`CampusId`, v_CampusId)
        INTO v_StudentId, v_CampusId
        FROM `Students` s
        LEFT JOIN `Campuses` c ON s.`CampusId` = c.`CampusId`
        WHERE s.`AdmissionNo` = (p_AdmissionNo COLLATE utf8mb4_unicode_ci)
          AND s.`IsActive` = 1
          AND (v_CollegeId IS NULL OR v_CollegeId <= 0 OR c.`CollegeId` = v_CollegeId)
        ORDER BY s.`StudentId` DESC
        LIMIT 1;
    END IF;

    IF v_StudentId IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Active student not found for the specified admission number.';
    END IF;

    SET v_CollegeId = COALESCE(
        (SELECT `CollegeId` FROM `Campuses` WHERE `CampusId` = v_CampusId LIMIT 1),
        v_CollegeId,
        1
    );

    SET v_VehicleAssignmentId = NULLIF(p_VehicleAssignmentId, 0);
    IF v_VehicleAssignmentId IS NULL AND p_RouteId IS NOT NULL AND p_RouteId > 0 THEN
        SELECT tva.`AssignmentId`
        INTO v_VehicleAssignmentId
        FROM `TransportVehicleAssignments` tva
        WHERE tva.`RouteId` = p_RouteId
          AND tva.`IsDeleted` = 0
          AND tva.`Status` = 1
        ORDER BY tva.`AssignmentId` DESC
        LIMIT 1;
    END IF;

    INSERT INTO `StudentTransportAssignments` (
        `StudentId`, `AdmissionNo`, `RouteId`, `PickupPointId`, `VehicleAssignmentId`,
        `StartDate`, `EndDate`, `EffectiveFrom`, `EffectiveTo`, `TransportType`, `Remarks`, `Status`,
        `IsActive`, `IsDeleted`, `CreatedBy`, `UpdatedBy`, `CreatedAt`, `CampusId`, `CollegeId`
    ) VALUES (
        v_StudentId, p_AdmissionNo, p_RouteId, p_PickupPointId, v_VehicleAssignmentId,
        DATE(v_EffectiveFrom), DATE(p_EffectiveTo), v_EffectiveFrom, p_EffectiveTo,
        COALESCE(NULLIF(TRIM(p_TransportType), ''), 'Both'),
        p_Remarks, COALESCE(p_Status, 1), COALESCE(p_Status, 1), 0,
        p_CreatedBy, p_UpdatedBy, NOW(), v_CampusId, v_CollegeId
    );
    SELECT LAST_INSERT_ID() AS StudentTransportAssignmentId;
END$$
DELIMITER ;

-- 6. Fix sp_UpdateStudentTransportAssignments (sync StartDate/EndDate, VehicleAssignmentId, and IsActive)
DROP PROCEDURE IF EXISTS `sp_UpdateStudentTransportAssignments`;
DELIMITER $$
CREATE PROCEDURE `sp_UpdateStudentTransportAssignments`(
    IN p_Id BIGINT,
    IN p_AdmissionNo VARCHAR(50),
    IN p_RouteId BIGINT,
    IN p_PickupPointId BIGINT,
    IN p_VehicleAssignmentId BIGINT,
    IN p_EffectiveFrom DATETIME,
    IN p_EffectiveTo DATETIME,
    IN p_TransportType VARCHAR(20),
    IN p_Remarks VARCHAR(255),
    IN p_Status TINYINT(1),
    IN p_IsDeleted TINYINT(1),
    IN p_CreatedBy BIGINT,
    IN p_UpdatedBy BIGINT,
    IN p_CollegeId INT
)
BEGIN
    UPDATE `StudentTransportAssignments`
    SET
        `AdmissionNo` = COALESCE(NULLIF(TRIM(p_AdmissionNo), ''), `AdmissionNo`),
        `VehicleAssignmentId` = CASE
            WHEN p_VehicleAssignmentId IS NOT NULL AND p_VehicleAssignmentId > 0 THEN p_VehicleAssignmentId
            WHEN p_RouteId IS NOT NULL AND p_RouteId > 0 AND p_RouteId != `RouteId` THEN NULL
            ELSE `VehicleAssignmentId`
        END,
        `RouteId` = CASE WHEN p_RouteId IS NOT NULL AND p_RouteId > 0 THEN p_RouteId ELSE `RouteId` END,
        `PickupPointId` = CASE WHEN p_PickupPointId IS NOT NULL AND p_PickupPointId > 0 THEN p_PickupPointId ELSE `PickupPointId` END,
        `EffectiveFrom` = COALESCE(p_EffectiveFrom, `EffectiveFrom`),
        `EffectiveTo` = p_EffectiveTo,
        `StartDate` = COALESCE(DATE(p_EffectiveFrom), `StartDate`),
        `EndDate` = DATE(p_EffectiveTo),
        `TransportType` = COALESCE(NULLIF(TRIM(p_TransportType), ''), `TransportType`),
        `Remarks` = p_Remarks,
        `Status` = COALESCE(p_Status, `Status`),
        `IsActive` = COALESCE(p_Status, `IsActive`),
        `UpdatedBy` = p_UpdatedBy,
        `UpdatedAt` = NOW()
    WHERE `StudentTransportAssignmentId` = p_Id
      AND `IsDeleted` = 0
      AND (p_CollegeId IS NULL OR p_CollegeId <= 0 OR `CollegeId` = p_CollegeId);

    SELECT ROW_COUNT() AS AffectedRows;
END$$
DELIMITER ;

-- 7. Fix sp_UpdateTransportDrivers (align all 17 params and persist all driver fields)
DROP PROCEDURE IF EXISTS `sp_UpdateTransportDrivers`;
DELIMITER $$
CREATE PROCEDURE `sp_UpdateTransportDrivers`(
    IN p_Id BIGINT,
    IN p_DriverName VARCHAR(100),
    IN p_EmployeeId VARCHAR(50),
    IN p_MobileNumber VARCHAR(20),
    IN p_AlternateMobileNumber VARCHAR(20),
    IN p_Email VARCHAR(100),
    IN p_LicenceNumber VARCHAR(50),
    IN p_LicenceExpiry DATE,
    IN p_Address VARCHAR(255),
    IN p_BloodGroup VARCHAR(10),
    IN p_EmergencyContactName VARCHAR(100),
    IN p_EmergencyContactNumber VARCHAR(20),
    IN p_Experience INT,
    IN p_AssignedVehicleId BIGINT,
    IN p_Status TINYINT(1),
    IN p_CreatedBy BIGINT,
    IN p_UpdatedBy BIGINT
)
BEGIN
    UPDATE `TransportDrivers`
    SET
        `DriverName` = COALESCE(NULLIF(TRIM(p_DriverName), ''), `DriverName`),
        `MobileNo` = COALESCE(NULLIF(TRIM(p_MobileNumber), ''), `MobileNo`),
        `AlternateMobileNo` = COALESCE(p_AlternateMobileNumber, `AlternateMobileNo`),
        `Email` = COALESCE(p_Email, `Email`),
        `LicenseNo` = COALESCE(NULLIF(TRIM(p_LicenceNumber), ''), `LicenseNo`),
        `LicenseExpiry` = COALESCE(p_LicenceExpiry, `LicenseExpiry`),
        `Address` = COALESCE(p_Address, `Address`),
        `BloodGroup` = COALESCE(p_BloodGroup, `BloodGroup`),
        `EmergencyContactName` = COALESCE(p_EmergencyContactName, `EmergencyContactName`),
        `EmergencyContactNumber` = COALESCE(p_EmergencyContactNumber, `EmergencyContactNumber`),
        `Experience` = COALESCE(p_Experience, `Experience`),
        `AssignedVehicleId` = p_AssignedVehicleId,
        `Status` = COALESCE(p_Status, `Status`),
        `IsActive` = COALESCE(p_Status, `IsActive`),
        `UpdatedBy` = p_UpdatedBy,
        `UpdatedAt` = NOW()
    WHERE (`DriverId` = p_Id OR `StaffId` = p_Id)
      AND `IsDeleted` = 0;

    SELECT ROW_COUNT() AS AffectedRows;
END$$
DELIMITER ;

-- 8. Fix sp_StartDriverTrip and sp_EndDriverTrip (ownership, status transitions, no duplicate running trip)
DROP PROCEDURE IF EXISTS `sp_StartDriverTrip`;
DELIMITER $$
CREATE PROCEDURE `sp_StartDriverTrip`(
    IN p_TripId BIGINT,
    IN p_StaffId INT
)
BEGIN
    DECLARE v_VehicleId BIGINT DEFAULT NULL;
    DECLARE v_DriverId BIGINT DEFAULT NULL;
    DECLARE v_Status VARCHAR(50) DEFAULT NULL;
    DECLARE v_TripDate DATE DEFAULT NULL;
    DECLARE v_DriverRecordId BIGINT DEFAULT NULL;

    SELECT `DriverId` INTO v_DriverRecordId
    FROM `TransportDrivers`
    WHERE `StaffId` = p_StaffId AND `IsDeleted` = 0
    LIMIT 1;

    SELECT `VehicleId`, `DriverId`, `Status`, `TripDate`
    INTO v_VehicleId, v_DriverId, v_Status, v_TripDate
    FROM `TransportTrips`
    WHERE `TripId` = p_TripId AND `IsDeleted` = 0
    LIMIT 1;

    IF v_VehicleId IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Trip not found.';
    END IF;

    IF v_DriverId != p_StaffId AND (v_DriverRecordId IS NULL OR v_DriverId != v_DriverRecordId) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Access denied: Trip is not assigned to this driver.';
    END IF;

    IF LOWER(COALESCE(v_Status, '')) NOT IN ('scheduled', 'delayed') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only Scheduled or Delayed trips can be started.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM `TransportTrips`
        WHERE `IsDeleted` = 0
          AND `TripId` != p_TripId
          AND `TripDate` = v_TripDate
          AND LOWER(`Status`) IN ('running', 'in progress')
          AND (`VehicleId` = v_VehicleId OR `DriverId` IN (p_StaffId, COALESCE(v_DriverRecordId, -1)))
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Another trip is already running for this vehicle or driver.';
    END IF;

    UPDATE `TransportTrips`
    SET `Status` = 'Running',
        `StartTime` = COALESCE(NULLIF(TRIM(`StartTime`), ''), DATE_FORMAT(NOW(), '%h:%i %p')),
        `UpdatedAt` = NOW()
    WHERE `TripId` = p_TripId AND `IsDeleted` = 0;

    SELECT ROW_COUNT() AS AffectedRows;
END$$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_EndDriverTrip`;
DELIMITER $$
CREATE PROCEDURE `sp_EndDriverTrip`(
    IN p_TripId BIGINT,
    IN p_StaffId INT
)
BEGIN
    DECLARE v_DriverId BIGINT DEFAULT NULL;
    DECLARE v_Status VARCHAR(50) DEFAULT NULL;
    DECLARE v_DriverRecordId BIGINT DEFAULT NULL;

    SELECT `DriverId` INTO v_DriverRecordId
    FROM `TransportDrivers`
    WHERE `StaffId` = p_StaffId AND `IsDeleted` = 0
    LIMIT 1;

    SELECT `DriverId`, `Status`
    INTO v_DriverId, v_Status
    FROM `TransportTrips`
    WHERE `TripId` = p_TripId AND `IsDeleted` = 0
    LIMIT 1;

    IF v_DriverId IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Trip not found.';
    END IF;

    IF v_DriverId != p_StaffId AND (v_DriverRecordId IS NULL OR v_DriverId != v_DriverRecordId) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Access denied: Trip is not assigned to this driver.';
    END IF;

    IF LOWER(COALESCE(v_Status, '')) NOT IN ('running', 'in progress', 'delayed') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only Running, In Progress, or Delayed trips can be ended.';
    END IF;

    UPDATE `TransportTrips`
    SET `Status` = 'Completed',
        `EndTime` = COALESCE(NULLIF(TRIM(`EndTime`), ''), DATE_FORMAT(NOW(), '%h:%i %p')),
        `UpdatedAt` = NOW()
    WHERE `TripId` = p_TripId AND `IsDeleted` = 0;

    SELECT ROW_COUNT() AS AffectedRows;
END$$
DELIMITER ;

-- 9. Fix sp_CreateStaffLeaveRequest (remove random staff fallback, reject overlapping leave)
DROP PROCEDURE IF EXISTS `sp_CreateStaffLeaveRequest`;
DELIMITER $$
CREATE PROCEDURE `sp_CreateStaffLeaveRequest`(
    IN p_StaffId INT,
    IN p_LeaveType TINYINT,
    IN p_LeaveCategoryId INT,
    IN p_StartDate DATE,
    IN p_EndDate DATE,
    IN p_Reason VARCHAR(1000),
    IN p_DepartmentId INT,
    IN p_AcademicYearId INT,
    IN p_UserId INT
)
BEGIN
    DECLARE v_StaffId INT DEFAULT NULL;
    DECLARE v_DepartmentId INT DEFAULT NULL;
    DECLARE v_AcademicYearId INT DEFAULT NULL;
    DECLARE v_LeaveCategoryId INT DEFAULT NULL;
    DECLARE v_UserId INT DEFAULT NULL;
    DECLARE v_RequestedDays DECIMAL(5,2);
    DECLARE v_RemainingDays DECIMAL(5,2);
    DECLARE v_NewId INT DEFAULT 0;

    IF p_StartDate IS NULL OR p_EndDate IS NULL OR p_EndDate < p_StartDate THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid leave start or end date.';
    END IF;

    SET v_RequestedDays = CAST((DATEDIFF(p_EndDate, p_StartDate) + 1) AS DECIMAL(5,2));

    SELECT `Id`, `DepartmentId` INTO v_StaffId, v_DepartmentId
    FROM `Staff`
    WHERE `Id` = p_StaffId AND `IsDeleted` = 0
    LIMIT 1;

    IF v_StaffId IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Active staff record not found for leave request.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM `StaffLeaveRequests`
        WHERE `StaffId` = v_StaffId
          AND `Status` IN (1, 2)
          AND `StartDate` <= p_EndDate
          AND `EndDate` >= p_StartDate
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Leave dates overlap an existing Pending or Approved leave request.';
    END IF;

    IF p_DepartmentId IS NOT NULL AND p_DepartmentId > 0 THEN
        IF EXISTS (SELECT 1 FROM `Departments` WHERE `DepartmentId` = p_DepartmentId) THEN
            SET v_DepartmentId = p_DepartmentId;
        END IF;
    END IF;

    IF p_AcademicYearId IS NOT NULL AND p_AcademicYearId > 0 THEN
        SELECT `AcademicYearId` INTO v_AcademicYearId
        FROM `AcademicYears`
        WHERE `AcademicYearId` = p_AcademicYearId
        LIMIT 1;
    END IF;

    IF v_AcademicYearId IS NULL THEN
        SELECT `AcademicYearId` INTO v_AcademicYearId
        FROM `AcademicYears`
        WHERE `IsActive` = 1
        ORDER BY `AcademicYearId` DESC
        LIMIT 1;
    END IF;

    IF p_LeaveCategoryId IS NOT NULL AND p_LeaveCategoryId > 0 THEN
        SELECT `LeaveCategoryId` INTO v_LeaveCategoryId
        FROM `LeaveCategories`
        WHERE `LeaveCategoryId` = p_LeaveCategoryId AND `IsActive` = 1
        LIMIT 1;
    END IF;

    IF p_UserId IS NOT NULL AND p_UserId > 0 THEN
        SELECT `UserId` INTO v_UserId
        FROM `Users`
        WHERE `UserId` = p_UserId
        LIMIT 1;
    END IF;

    SELECT `RemainingDays` INTO v_RemainingDays
    FROM `StaffLeaveBalances`
    WHERE `StaffId` = v_StaffId
      AND ((v_LeaveCategoryId IS NOT NULL AND `LeaveCategoryId` = v_LeaveCategoryId) OR `LeaveType` = p_LeaveType)
      AND (v_AcademicYearId IS NULL OR `AcademicYearId` = v_AcademicYearId)
    LIMIT 1;

    IF v_RemainingDays IS NOT NULL AND v_RemainingDays < v_RequestedDays THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Insufficient leave balance for the requested duration.';
    END IF;

    INSERT INTO `StaffLeaveRequests` (
        `StaffId`, `LeaveType`, `LeaveCategoryId`, `StartDate`, `EndDate`, `Reason`,
        `DepartmentId`, `AcademicYearId`, `Status`, `ApprovedByUserId`, `ApprovedAt`,
        `RejectionReason`, `IsActive`, `CreatedByUserId`, `CreatedAt`
    ) VALUES (
        v_StaffId, p_LeaveType, v_LeaveCategoryId, p_StartDate, p_EndDate, TRIM(COALESCE(p_Reason, '')),
        v_DepartmentId, v_AcademicYearId, 1, NULL, NULL,
        NULL, 1, v_UserId, UTC_TIMESTAMP()
    );

    SET v_NewId = LAST_INSERT_ID();
    SELECT * FROM `StaffLeaveRequests` WHERE `StaffLeaveRequestId` = v_NewId;
END$$
DELIMITER ;
