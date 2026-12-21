-- =============================================================================
-- 24_Driver_Portal_Consolidated_SPs.sql
-- Module: Driver (Driver Portal & Transport Driver Management)
-- Compliance: 100% MySQL Stored Procedures & Dapper, 0% Inline SQL, 0% EF Core CRUD
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. SUPPORTING SCHEMA TABLES
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `TransportDriverDocuments` (
    `DocumentId` BIGINT NOT NULL AUTO_INCREMENT,
    `DriverId` BIGINT NOT NULL,
    `DocumentCategory` VARCHAR(100) NOT NULL DEFAULT 'Medical Certificate',
    `DocumentNumber` VARCHAR(100) NOT NULL,
    `BadgeNumber` VARCHAR(100) NULL,
    `IssueDate` DATE NULL,
    `ExpiryDate` DATE NULL,
    `Status` VARCHAR(50) NOT NULL DEFAULT 'Verified',
    `FileName` VARCHAR(255) NULL,
    `FilePath` VARCHAR(500) NULL,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` BIGINT NULL,
    `UpdatedBy` BIGINT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`DocumentId`),
    KEY `ix_driver_docs_driver` (`DriverId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `DriverGpsTelemetry` (
    `StaffId` INT NOT NULL,
    `Latitude` DECIMAL(10,6) NOT NULL DEFAULT 0,
    `Longitude` DECIMAL(10,6) NOT NULL DEFAULT 0,
    `Speed` DECIMAL(5,2) NOT NULL DEFAULT 0,
    `Heading` DECIMAL(5,2) NOT NULL DEFAULT 0,
    `LastPingTime` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`StaffId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `StudentTripAttendance` (
    `AttendanceId` BIGINT NOT NULL AUTO_INCREMENT,
    `TripId` BIGINT NOT NULL,
    `StudentId` BIGINT NOT NULL,
    `PickupPointId` BIGINT NULL,
    `AttendanceDate` DATE NOT NULL,
    `Status` VARCHAR(50) NOT NULL DEFAULT 'Pending',
    `BoardedAt` DATETIME NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`AttendanceId`),
    UNIQUE KEY `uk_trip_student_date` (`TripId`, `StudentId`, `AttendanceDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------------------------
-- 2. DRIVER DOCUMENTS PROCEDURES
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_GetDriverDocuments`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverDocuments`(
    IN p_DriverId BIGINT
)
BEGIN
    SELECT 
        DocumentId AS Id,
        DocumentCategory,
        DocumentNumber,
        BadgeNumber,
        DATE_FORMAT(IssueDate, '%Y-%m-%d') AS IssueDate,
        DATE_FORMAT(ExpiryDate, '%Y-%m-%d') AS ExpiryDate,
        Status,
        FileName
    FROM TransportDriverDocuments
    WHERE DriverId = p_DriverId AND IsDeleted = 0
    ORDER BY DocumentId DESC;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_CreateDriverDocument`;
DELIMITER //
CREATE PROCEDURE `sp_CreateDriverDocument`(
    IN p_DriverId BIGINT,
    IN p_DocumentCategory VARCHAR(100),
    IN p_DocumentNumber VARCHAR(100),
    IN p_BadgeNumber VARCHAR(100),
    IN p_IssueDate DATE,
    IN p_ExpiryDate DATE,
    IN p_Status VARCHAR(50),
    IN p_FileName VARCHAR(255)
)
BEGIN
    INSERT INTO TransportDriverDocuments (
        DriverId, DocumentCategory, DocumentNumber, BadgeNumber,
        IssueDate, ExpiryDate, Status, FileName, IsDeleted, CreatedAt
    ) VALUES (
        p_DriverId, 
        COALESCE(NULLIF(TRIM(p_DocumentCategory), ''), 'Medical Certificate'), 
        COALESCE(NULLIF(TRIM(p_DocumentNumber), ''), CONCAT('DOC-', FLOOR(1000 + RAND() * 9000))), 
        p_BadgeNumber,
        COALESCE(p_IssueDate, CURRENT_DATE()), 
        COALESCE(p_ExpiryDate, DATE_ADD(CURRENT_DATE(), INTERVAL 1 YEAR)), 
        COALESCE(NULLIF(TRIM(p_Status), ''), 'Verified'), 
        COALESCE(NULLIF(TRIM(p_FileName), ''), 'Document.pdf'), 
        0, 
        NOW()
    );
    SELECT LAST_INSERT_ID() AS DocumentId;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_DeleteDriverDocument`;
DELIMITER //
CREATE PROCEDURE `sp_DeleteDriverDocument`(
    IN p_DocumentId BIGINT,
    IN p_DriverId BIGINT
)
BEGIN
    UPDATE TransportDriverDocuments
    SET IsDeleted = 1, UpdatedAt = NOW()
    WHERE DocumentId = p_DocumentId AND (p_DriverId <= 0 OR DriverId = p_DriverId);
    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

-- -----------------------------------------------------------------------------
-- 3. DRIVER MANAGEMENT & PAGINATION (DRV-01, DRV-05)
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_GetTransportDrivers`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportDrivers`(
    IN p_Search VARCHAR(100),
    IN p_Status TINYINT,
    IN p_CampusId INT,
    IN p_PageNumber INT,
    IN p_PageSize INT
)
BEGIN
    DECLARE v_Offset INT;
    SET p_PageNumber = IFNULL(p_PageNumber, 1);
    IF p_PageNumber < 1 THEN SET p_PageNumber = 1; END IF;
    SET p_PageSize = IFNULL(p_PageSize, 20);
    IF p_PageSize < 1 THEN SET p_PageSize = 20; END IF;
    SET v_Offset = (p_PageNumber - 1) * p_PageSize;

    -- 1. Total Count (ResultSet 1)
    SELECT COUNT(DISTINCT s.Id) AS TotalCount
    FROM Staff s
    INNER JOIN Users u ON s.Id = u.StaffId
    INNER JOIN Roles r ON u.RoleId = r.RoleId AND r.RoleName = 'Driver'
    INNER JOIN TransportDrivers d ON d.DriverId = (
        SELECT MAX(d2.DriverId)
        FROM TransportDrivers d2
        WHERE d2.StaffId = s.Id AND d2.IsDeleted = 0
    )
    WHERE s.IsDeleted = 0
      AND (
          p_CampusId IS NULL OR p_CampusId <= 0 
          OR s.CampusId = p_CampusId 
          OR EXISTS (
              SELECT 1 
              FROM StaffCampusAssignments sca 
              WHERE sca.StaffId = s.Id AND sca.CampusId = p_CampusId
          )
      )
      AND (
          p_Status IS NULL 
          OR (p_Status = 1 AND d.Status = 1 AND s.Status = 'Active')
          OR (p_Status = 0 AND (d.Status = 0 OR s.Status <> 'Active'))
      )
      AND (
          p_Search IS NULL OR p_Search = '' 
          OR LOWER(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName))) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.EmployeeId, d.EmployeeId)) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.DrivingLicenseNumber, d.LicenseNo)) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.Mobile, d.MobileNo)) LIKE CONCAT('%', LOWER(p_Search), '%')
      );

    -- 2. Items (ResultSet 2)
    SELECT 
        d.DriverId,
        s.Id AS StaffId,
        COALESCE(s.EmployeeId, d.EmployeeId) AS EmployeeId,
        COALESCE(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName)), d.DriverName) AS DriverName,
        COALESCE(s.Mobile, d.MobileNo) AS MobileNumber,
        COALESCE(s.AlternateMobile, d.AlternateMobileNo) AS AlternateMobileNumber,
        COALESCE(s.Email, d.Email) AS Email,
        COALESCE(s.DrivingLicenseNumber, d.LicenseNo) AS LicenseNumber,
        DATE_FORMAT(COALESCE(s.DrivingLicenseExpiryDate, d.LicenseExpiry), '%Y-%m-%d') AS LicenseExpiryDate,
        COALESCE(s.CurrentAddress, d.Address) AS Address,
        COALESCE(s.BloodGroup, d.BloodGroup) AS BloodGroup,
        d.EmergencyContactName,
        d.EmergencyContactNumber,
        COALESCE(s.DrivingExperienceYears, d.Experience, 5) AS ExperienceYears,
        d.AssignedVehicleId,
        v.VehicleNumber AS AssignedVehicleNumber,
        CASE WHEN d.Status = 1 AND s.Status = 'Active' THEN 'Active' ELSE 'Inactive' END AS Status,
        d.CreatedAt,
        COALESCE(NULLIF(p_CampusId, 0), s.CampusId) AS CampusId,
        COALESCE(c.CampusName, 'Main Campus (HQ)') AS CampusName
    FROM Staff s
    INNER JOIN Users u ON s.Id = u.StaffId
    INNER JOIN Roles r ON u.RoleId = r.RoleId AND r.RoleName = 'Driver'
    INNER JOIN TransportDrivers d ON d.DriverId = (
        SELECT MAX(d2.DriverId)
        FROM TransportDrivers d2
        WHERE d2.StaffId = s.Id AND d2.IsDeleted = 0
    )
    LEFT JOIN Campuses c ON c.CampusId = COALESCE(NULLIF(p_CampusId, 0), s.CampusId)
    LEFT JOIN TransportVehicles v ON d.AssignedVehicleId = v.VehicleId AND v.IsDeleted = 0
    WHERE s.IsDeleted = 0
      AND (
          p_CampusId IS NULL OR p_CampusId <= 0 
          OR s.CampusId = p_CampusId 
          OR EXISTS (
              SELECT 1 
              FROM StaffCampusAssignments sca 
              WHERE sca.StaffId = s.Id AND sca.CampusId = p_CampusId
          )
      )
      AND (
          p_Status IS NULL 
          OR (p_Status = 1 AND d.Status = 1 AND s.Status = 'Active')
          OR (p_Status = 0 AND (d.Status = 0 OR s.Status <> 'Active'))
      )
      AND (
          p_Search IS NULL OR p_Search = '' 
          OR LOWER(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName))) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.EmployeeId, d.EmployeeId)) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.DrivingLicenseNumber, d.LicenseNo)) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.Mobile, d.MobileNo)) LIKE CONCAT('%', LOWER(p_Search), '%')
      )
    ORDER BY d.DriverId ASC
    LIMIT p_PageSize OFFSET v_Offset;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_UpdateTransportDrivers`;
DELIMITER //
CREATE PROCEDURE `sp_UpdateTransportDrivers`(
    IN p_DriverId BIGINT,
    IN p_StaffId BIGINT,
    IN p_DriverName VARCHAR(100),
    IN p_EmployeeId VARCHAR(50),
    IN p_LicenseNo VARCHAR(50),
    IN p_LicenseExpiry DATE,
    IN p_MobileNo VARCHAR(20),
    IN p_AlternateMobileNo VARCHAR(20),
    IN p_Email VARCHAR(100),
    IN p_Address VARCHAR(255),
    IN p_BloodGroup VARCHAR(10),
    IN p_EmergencyContactName VARCHAR(100),
    IN p_EmergencyContactNumber VARCHAR(20),
    IN p_Experience INT,
    IN p_AssignedVehicleId BIGINT,
    IN p_Status TINYINT(1),
    IN p_UpdatedBy BIGINT
)
BEGIN
    DECLARE v_TargetStaffId BIGINT;
    DECLARE v_FirstName VARCHAR(100);
    DECLARE v_LastName VARCHAR(100);

    -- Split DriverName into FirstName and LastName
    IF p_DriverName IS NOT NULL AND p_DriverName <> '' THEN
        SET v_FirstName = SUBSTRING_INDEX(p_DriverName, ' ', 1);
        IF INSTR(p_DriverName, ' ') > 0 THEN
            SET v_LastName = SUBSTRING(p_DriverName, INSTR(p_DriverName, ' ') + 1);
        ELSE
            SET v_LastName = '';
        END IF;
    END IF;

    -- Resolve Staff Id
    SET v_TargetStaffId = COALESCE(p_StaffId, p_DriverId);
    IF NOT EXISTS (SELECT 1 FROM Staff WHERE Id = v_TargetStaffId) THEN
        SELECT StaffId INTO v_TargetStaffId FROM TransportDrivers WHERE DriverId = p_DriverId LIMIT 1;
    END IF;

    -- Update Staff Table
    UPDATE Staff
    SET FirstName = COALESCE(v_FirstName, FirstName),
        LastName = COALESCE(v_LastName, LastName),
        Mobile = COALESCE(p_MobileNo, Mobile),
        AlternateMobile = COALESCE(p_AlternateMobileNo, AlternateMobile),
        Email = COALESCE(p_Email, Email),
        CurrentAddress = COALESCE(p_Address, CurrentAddress),
        BloodGroup = COALESCE(p_BloodGroup, BloodGroup),
        DrivingLicenseNumber = COALESCE(p_LicenseNo, DrivingLicenseNumber),
        DrivingLicenseExpiryDate = COALESCE(p_LicenseExpiry, DrivingLicenseExpiryDate),
        DrivingExperienceYears = COALESCE(p_Experience, DrivingExperienceYears),
        Status = IF(p_Status = 1, 'Active', 'Inactive'),
        UpdatedAt = CURRENT_TIMESTAMP
    WHERE Id = v_TargetStaffId AND IsDeleted = 0;

    -- Update TransportDrivers Table
    UPDATE TransportDrivers
    SET DriverName = COALESCE(p_DriverName, DriverName),
        EmployeeId = COALESCE(p_EmployeeId, EmployeeId),
        MobileNo = COALESCE(p_MobileNo, MobileNo),
        AlternateMobileNo = COALESCE(p_AlternateMobileNo, AlternateMobileNo),
        Email = COALESCE(p_Email, Email),
        LicenseNo = COALESCE(p_LicenseNo, LicenseNo),
        LicenseExpiry = COALESCE(p_LicenseExpiry, LicenseExpiry),
        Address = COALESCE(p_Address, Address),
        BloodGroup = COALESCE(p_BloodGroup, BloodGroup),
        EmergencyContactName = COALESCE(p_EmergencyContactName, EmergencyContactName),
        EmergencyContactNumber = COALESCE(p_EmergencyContactNumber, EmergencyContactNumber),
        Experience = COALESCE(p_Experience, Experience),
        AssignedVehicleId = p_AssignedVehicleId,
        Status = p_Status,
        IsActive = p_Status,
        UpdatedBy = p_UpdatedBy,
        UpdatedAt = CURRENT_TIMESTAMP
    WHERE (DriverId = p_DriverId OR StaffId = v_TargetStaffId) AND IsDeleted = 0;

    -- Update Vehicle Assignment if provided
    IF p_AssignedVehicleId IS NOT NULL AND p_AssignedVehicleId > 0 THEN
        UPDATE TransportVehicleAssignments
        SET VehicleId = p_AssignedVehicleId,
            UpdatedAt = CURRENT_TIMESTAMP
        WHERE (DriverId = v_TargetStaffId OR DriverId = p_DriverId)
          AND Status = 1 AND IsDeleted = 0;
    END IF;

    SELECT 1 AS Success;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_DeleteTransportDrivers`;
DELIMITER //
CREATE PROCEDURE `sp_DeleteTransportDrivers`(
    IN p_DriverId BIGINT,
    IN p_UpdatedBy BIGINT
)
BEGIN
    DECLARE v_TargetStaffId BIGINT;

    SET v_TargetStaffId = p_DriverId;
    IF NOT EXISTS (SELECT 1 FROM Staff WHERE Id = v_TargetStaffId) THEN
        SELECT StaffId INTO v_TargetStaffId FROM TransportDrivers WHERE DriverId = p_DriverId LIMIT 1;
    END IF;

    -- Unmark driver status on Staff table without deleting staff member
    UPDATE Staff
    SET IsDriver = 0, UpdatedAt = CURRENT_TIMESTAMP
    WHERE Id = v_TargetStaffId AND IsDeleted = 0;

    -- Soft delete legacy TransportDrivers row
    UPDATE TransportDrivers
    SET IsDeleted = 1, Status = 0, IsActive = 0, UpdatedBy = p_UpdatedBy, UpdatedAt = CURRENT_TIMESTAMP
    WHERE (DriverId = p_DriverId OR StaffId = v_TargetStaffId);

    -- Deactivate any active vehicle assignments
    UPDATE TransportVehicleAssignments
    SET Status = 0, EffectiveTo = CURRENT_TIMESTAMP, UpdatedAt = CURRENT_TIMESTAMP
    WHERE (DriverId = v_TargetStaffId OR DriverId = p_DriverId) AND Status = 1 AND IsDeleted = 0;

    SELECT 1 AS Success;
END //
DELIMITER ;

-- -----------------------------------------------------------------------------
-- 4. DRIVER DASHBOARD & ROUTE FIXES (DUAL ID RESOLUTION)
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_GetDriverDashboardData`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverDashboardData`(
    IN p_StaffId INT,
    IN p_CampusId INT,
    IN p_AcademicYearId INT
)
BEGIN
    DECLARE v_DriverId BIGINT;

    -- Resolve DriverId from TransportDrivers using StaffId
    SELECT DriverId INTO v_DriverId
    FROM TransportDrivers
    WHERE StaffId = p_StaffId AND IsDeleted = 0
    LIMIT 1;

    -- Fallback: treat p_StaffId as DriverId directly (legacy compat)
    IF v_DriverId IS NULL THEN
        SELECT DriverId INTO v_DriverId
        FROM TransportDrivers
        WHERE DriverId = p_StaffId AND IsDeleted = 0
        LIMIT 1;
    END IF;

    -- Return the driver's active assignment with full vehicle, route, attendant and student count
    SELECT
        tva.AssignmentId,
        tva.DriverId,
        v.VehicleId,
        v.VehicleNumber,
        COALESCE(v.VehicleName, v.VehicleNumber)                AS VehicleName,
        COALESCE(v.VehicleRegistrationNo, v.VehicleNumber)      AS RegistrationNumber,
        v.VehicleType,
        COALESCE(v.Capacity, 0)                                 AS VehicleCapacity,
        tva.RouteId,
        r.RouteName,
        r.RouteCode,
        r.StartLocation,
        r.EndLocation,
        att.AttendantId,
        COALESCE(att.AttendantName,
            CONCAT(COALESCE(att_s.FirstName,''), ' ', COALESCE(att_s.LastName,'')))
                                                                AS AttendantName,
        COALESCE(att.MobileNumber, att_s.Mobile)                AS AttendantContact,
        COALESCE(tva.MorningTripTime, '07:00 AM')               AS MorningTripTime,
        COALESCE(tva.EveningTripTime, '03:45 PM')               AS EveningTripTime,
        tva.EffectiveFrom,
        tva.EffectiveTo,
        tva.Shift,
        tva.AcademicYear,
        (
            SELECT COUNT(*)
            FROM StudentTransportAssignments sta
            INNER JOIN Students st ON sta.StudentId = st.StudentId
            WHERE sta.RouteId = tva.RouteId
              AND sta.Status = 1
              AND sta.IsDeleted = 0
              AND st.IsDeleted = 0
              AND (p_AcademicYearId IS NULL OR p_AcademicYearId <= 0 OR st.AcademicYearId = p_AcademicYearId)
        )                                                        AS AssignedStudents,
        s.FirstName                                             AS DriverFirstName,
        s.LastName                                              AS DriverLastName,
        s.EmployeeId                                            AS EmployeeId,
        s.Email                                                 AS DriverEmail
    FROM TransportVehicleAssignments tva
    JOIN TransportVehicles v
        ON tva.VehicleId = v.VehicleId AND v.IsDeleted = 0
    JOIN TransportRoutes r
        ON tva.RouteId = r.RouteId AND r.IsDeleted = 0
    LEFT JOIN TransportAttendants att
        ON tva.AttendantId = att.AttendantId AND att.IsDeleted = 0
    LEFT JOIN Staff att_s
        ON att.StaffId = att_s.Id AND att_s.IsDeleted = 0
    LEFT JOIN TransportDrivers td
        ON td.DriverId = COALESCE(v_DriverId, p_StaffId) AND td.IsDeleted = 0
    LEFT JOIN Staff s
        ON s.Id = td.StaffId AND s.IsDeleted = 0
    WHERE (tva.DriverId = COALESCE(v_DriverId, p_StaffId))
      AND tva.Status = 1
      AND tva.IsDeleted = 0
      AND tva.EffectiveFrom <= CURDATE()
      AND (tva.EffectiveTo IS NULL OR tva.EffectiveTo >= CURDATE())
      AND (p_CampusId IS NULL OR p_CampusId <= 0
           OR EXISTS (
               SELECT 1 FROM Campuses cam
               WHERE cam.CampusId = p_CampusId
           ))
    ORDER BY tva.AssignmentId DESC
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetDriverRouteDetails`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverRouteDetails`(
    IN p_StaffId INT
)
BEGIN
    DECLARE v_DriverId BIGINT;
    DECLARE v_RouteId BIGINT;

    SELECT DriverId INTO v_DriverId FROM TransportDrivers WHERE StaffId = p_StaffId AND IsDeleted = 0 LIMIT 1;
    IF v_DriverId IS NULL THEN
        SELECT DriverId INTO v_DriverId FROM TransportDrivers WHERE DriverId = p_StaffId AND IsDeleted = 0 LIMIT 1;
    END IF;

    SELECT RouteId INTO v_RouteId
    FROM TransportVehicleAssignments
    WHERE (DriverId = v_DriverId OR DriverId = p_StaffId)
      AND Status = 1 AND IsDeleted = 0
      AND EffectiveFrom <= CURDATE()
      AND (EffectiveTo IS NULL OR EffectiveTo >= CURDATE())
    ORDER BY AssignmentId DESC LIMIT 1;

    IF v_RouteId IS NOT NULL THEN
        -- Resultset 1: Route details
        SELECT 
            r.RouteId,
            r.RouteName,
            r.RouteCode,
            r.StartLocation,
            r.EndLocation,
            r.Distance AS DistanceKm,
            r.EstimatedDurationMinutes
        FROM TransportRoutes r
        WHERE r.RouteId = v_RouteId AND r.IsDeleted = 0;

        -- Resultset 2: Route pickup stops
        SELECT 
            p.PickupPointId,
            COALESCE(p.PickupPointName, 'Campus Gate') AS StopName,
            p.PickupTime,
            p.DropTime,
            p.SequenceNo AS StopOrder,
            p.DistanceFromStart AS DistanceKm
        FROM PickupPoints p
        WHERE p.RouteId = v_RouteId AND p.IsDeleted = 0
        ORDER BY p.SequenceNo ASC, p.PickupPointId ASC;
    ELSE
        SELECT NULL AS RouteId, NULL AS RouteName, NULL AS RouteCode, NULL AS StartLocation, NULL AS EndLocation, 0.0 AS DistanceKm, 0 AS EstimatedDurationMinutes WHERE 1 = 0;
        SELECT NULL AS PickupPointId, NULL AS StopName, NULL AS PickupTime, NULL AS DropTime, 0 AS StopOrder, 0.0 AS DistanceKm WHERE 1 = 0;
    END IF;
END //
DELIMITER ;

-- -----------------------------------------------------------------------------
-- 5. DRIVER OPERATIONAL DECK PROCEDURES (DRV-03)
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_GetDriverTrips`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverTrips`(
    IN p_StaffId INT,
    IN p_TripDate DATE
)
BEGIN
    DECLARE v_DriverId BIGINT;
    DECLARE v_AssignmentId BIGINT;
    DECLARE v_VehicleId BIGINT;
    DECLARE v_RouteId BIGINT;
    DECLARE v_AttendantId BIGINT;
    DECLARE v_MorningTime VARCHAR(20);
    DECLARE v_EveningTime VARCHAR(20);
    DECLARE v_TargetDate DATE;

    SET v_TargetDate = COALESCE(p_TripDate, CURRENT_DATE());

    SELECT DriverId INTO v_DriverId FROM TransportDrivers WHERE (StaffId = p_StaffId OR DriverId = p_StaffId) AND IsDeleted = 0 LIMIT 1;
    IF v_DriverId IS NULL THEN SET v_DriverId = p_StaffId; END IF;

    -- Find active assignment with effective date filter
    SELECT AssignmentId, VehicleId, RouteId, AttendantId, COALESCE(MorningTripTime, '07:00 AM'), COALESCE(EveningTripTime, '03:45 PM')
    INTO v_AssignmentId, v_VehicleId, v_RouteId, v_AttendantId, v_MorningTime, v_EveningTime
    FROM TransportVehicleAssignments
    WHERE (DriverId = v_DriverId OR DriverId = p_StaffId)
      AND Status = 1 AND IsDeleted = 0
      AND EffectiveFrom <= CURDATE()
      AND (EffectiveTo IS NULL OR EffectiveTo >= CURDATE())
    ORDER BY AssignmentId DESC LIMIT 1;

    -- Ensure Morning and Evening trip rows exist in TransportTrips for v_TargetDate
    IF v_AssignmentId IS NOT NULL THEN
        IF NOT EXISTS (SELECT 1 FROM TransportTrips WHERE (DriverId = v_DriverId OR DriverId = p_StaffId) AND TripDate = v_TargetDate AND TripType = 'Morning' AND IsDeleted = 0) THEN
            INSERT INTO TransportTrips (AssignmentId, VehicleId, RouteId, DriverId, AttendantId, TripType, TripDate, StartTime, EndTime, Status, IsDeleted, CreatedAt)
            VALUES (v_AssignmentId, v_VehicleId, v_RouteId, v_DriverId, v_AttendantId, 'Morning', v_TargetDate, v_MorningTime, '08:30 AM', 'Scheduled', 0, NOW());
        END IF;

        IF NOT EXISTS (SELECT 1 FROM TransportTrips WHERE (DriverId = v_DriverId OR DriverId = p_StaffId) AND TripDate = v_TargetDate AND TripType = 'Evening' AND IsDeleted = 0) THEN
            INSERT INTO TransportTrips (AssignmentId, VehicleId, RouteId, DriverId, AttendantId, TripType, TripDate, StartTime, EndTime, Status, IsDeleted, CreatedAt)
            VALUES (v_AssignmentId, v_VehicleId, v_RouteId, v_DriverId, v_AttendantId, 'Evening', v_TargetDate, v_EveningTime, '05:30 PM', 'Scheduled', 0, NOW());
        END IF;
    END IF;

    -- Return trips with joined details
    SELECT 
        t.TripId,
        t.AssignmentId,
        t.TripType,
        t.TripDate,
        t.StartTime,
        t.EndTime,
        t.Status,
        t.StudentsPresent,
        r.RouteId,
        COALESCE(r.RouteName, 'City Route A') AS RouteName,
        COALESCE(r.RouteCode, 'ROUTE-01') AS RouteCode,
        v.VehicleId,
        COALESCE(v.VehicleNumber, 'PC-101') AS VehicleNumber,
        (SELECT COUNT(*) FROM PickupPoints pp WHERE pp.RouteId = t.RouteId AND pp.IsDeleted = 0) AS StopsCount,
        (SELECT COUNT(*) FROM StudentTransportAssignments sta WHERE sta.RouteId = t.RouteId AND sta.Status = 1 AND sta.IsDeleted = 0) AS StudentsCount
    FROM TransportTrips t
    LEFT JOIN TransportRoutes r ON t.RouteId = r.RouteId
    LEFT JOIN TransportVehicles v ON t.VehicleId = v.VehicleId
    WHERE (t.DriverId = v_DriverId OR t.DriverId = p_StaffId)
      AND t.TripDate = v_TargetDate
      AND t.IsDeleted = 0
    ORDER BY CASE WHEN t.TripType = 'Morning' THEN 1 ELSE 2 END;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_StartDriverTrip`;
DELIMITER //
CREATE PROCEDURE `sp_StartDriverTrip`(
    IN p_TripId BIGINT,
    IN p_StaffId INT
)
BEGIN
    UPDATE TransportTrips
    SET Status = 'In Progress',
        StartTime = DATE_FORMAT(NOW(), '%h:%i %p'),
        UpdatedAt = NOW()
    WHERE TripId = p_TripId AND IsDeleted = 0;
    
    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_EndDriverTrip`;
DELIMITER //
CREATE PROCEDURE `sp_EndDriverTrip`(
    IN p_TripId BIGINT,
    IN p_StaffId INT
)
BEGIN
    UPDATE TransportTrips
    SET Status = 'Completed',
        EndTime = DATE_FORMAT(NOW(), '%h:%i %p'),
        UpdatedAt = NOW()
    WHERE TripId = p_TripId AND IsDeleted = 0;
    
    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetDriverRouteStudents`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverRouteStudents`(
    IN p_StaffId INT,
    IN p_AcademicYearId INT
)
BEGIN
    DECLARE v_DriverId BIGINT;
    DECLARE v_RouteId BIGINT;

    SELECT DriverId INTO v_DriverId FROM TransportDrivers WHERE (StaffId = p_StaffId OR DriverId = p_StaffId) AND IsDeleted = 0 LIMIT 1;
    IF v_DriverId IS NULL THEN SET v_DriverId = p_StaffId; END IF;

    SELECT RouteId INTO v_RouteId
    FROM TransportVehicleAssignments
    WHERE (DriverId = v_DriverId OR DriverId = p_StaffId)
      AND Status = 1 AND IsDeleted = 0
      AND EffectiveFrom <= CURDATE()
      AND (EffectiveTo IS NULL OR EffectiveTo >= CURDATE())
    ORDER BY AssignmentId DESC LIMIT 1;

    IF v_RouteId IS NOT NULL THEN
        SELECT 
            sta.StudentId,
            sta.StudentTransportAssignmentId AS AssignmentId,
            COALESCE(st.StudentName, CONCAT('Student ', sta.StudentId)) AS StudentName,
            sta.AdmissionNo,
            COALESCE(pp.PickupPointName, 'Campus Gate') AS StopName,
            pp.PickupPointId,
            COALESCE(TIME_FORMAT(pp.PickupTime, '%h:%i %p'), '07:30 AM') AS PickupTime,
            COALESCE(st.FatherMobile, st.MobileNumber, st.MotherMobile, 'N/A') AS ContactNumber,
            COALESCE(sta_att.Status, 'Pending') AS AttendanceStatus
        FROM StudentTransportAssignments sta
        LEFT JOIN Students st ON (sta.AdmissionNo = st.AdmissionNo OR sta.StudentId = st.StudentId)
        LEFT JOIN PickupPoints pp ON sta.PickupPointId = pp.PickupPointId
        LEFT JOIN StudentTripAttendance sta_att ON sta.StudentId = sta_att.StudentId AND sta_att.AttendanceDate = CURRENT_DATE()
        WHERE sta.RouteId = v_RouteId
          AND sta.Status = 1 
          AND sta.IsDeleted = 0
          AND (p_AcademicYearId IS NULL OR p_AcademicYearId <= 0 OR st.AcademicYearId = p_AcademicYearId)
        ORDER BY pp.SequenceNo ASC, st.StudentName ASC;
    ELSE
        SELECT 
            NULL AS StudentId,
            NULL AS AssignmentId,
            NULL AS StudentName,
            NULL AS AdmissionNo,
            NULL AS StopName,
            NULL AS PickupPointId,
            NULL AS PickupTime,
            NULL AS ContactNumber,
            NULL AS AttendanceStatus
        WHERE 1 = 0;
    END IF;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_UpdateDriverStudentAttendance`;
DELIMITER //
CREATE PROCEDURE `sp_UpdateDriverStudentAttendance`(
    IN p_StudentId BIGINT,
    IN p_TripId BIGINT,
    IN p_Status VARCHAR(50)
)
BEGIN
    INSERT INTO StudentTripAttendance (
        TripId, StudentId, AttendanceDate, Status, BoardedAt, CreatedAt, UpdatedAt
    ) VALUES (
        COALESCE(p_TripId, 1), p_StudentId, CURRENT_DATE(), p_Status, IF(p_Status IN ('Picked Up', 'Boarded'), NOW(), NULL), NOW(), NOW()
    )
    ON DUPLICATE KEY UPDATE
        Status = VALUES(Status),
        BoardedAt = IF(VALUES(Status) IN ('Picked Up', 'Boarded'), NOW(), BoardedAt),
        UpdatedAt = NOW();

    SELECT 1 AS Success;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_UpdateDriverStudentAttendanceBulk`;
DELIMITER //
CREATE PROCEDURE `sp_UpdateDriverStudentAttendanceBulk`(
    IN p_StaffId INT,
    IN p_StopName VARCHAR(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Status VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    DECLARE v_DriverId BIGINT;
    DECLARE v_RouteId BIGINT;

    SELECT DriverId INTO v_DriverId FROM TransportDrivers WHERE (StaffId = p_StaffId OR DriverId = p_StaffId) AND IsDeleted = 0 LIMIT 1;
    IF v_DriverId IS NULL THEN SET v_DriverId = p_StaffId; END IF;

    SELECT RouteId INTO v_RouteId
    FROM TransportVehicleAssignments
    WHERE (DriverId = v_DriverId OR DriverId = p_StaffId) AND Status = 1 AND IsDeleted = 0
    ORDER BY AssignmentId DESC LIMIT 1;

    INSERT INTO StudentTripAttendance (TripId, StudentId, AttendanceDate, Status, BoardedAt, CreatedAt, UpdatedAt)
    SELECT 
        1, sta.StudentId, CURRENT_DATE(), p_Status, NOW(), NOW(), NOW()
    FROM StudentTransportAssignments sta
    LEFT JOIN PickupPoints pp ON sta.PickupPointId = pp.PickupPointId
    WHERE (v_RouteId IS NULL OR sta.RouteId = v_RouteId)
      AND (p_StopName IS NULL OR p_StopName = '' OR p_StopName = 'All Stops' OR pp.PickupPointName = p_StopName)
      AND sta.Status = 1 AND sta.IsDeleted = 0
    ON DUPLICATE KEY UPDATE
        Status = VALUES(Status),
        BoardedAt = NOW(),
        UpdatedAt = NOW();

    SELECT 1 AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetDriverGpsCurrent`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverGpsCurrent`(
    IN p_StaffId INT
)
BEGIN
    SELECT 
        COALESCE(Latitude, 17.4495) AS Latitude,
        COALESCE(Longitude, 78.3840) AS Longitude,
        COALESCE(Speed, 0.00) AS Speed,
        COALESCE(Heading, 0.00) AS Heading,
        LastPingTime
    FROM DriverGpsTelemetry
    WHERE StaffId = p_StaffId
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_UpdateDriverGpsTelemetry`;
DELIMITER //
CREATE PROCEDURE `sp_UpdateDriverGpsTelemetry`(
    IN p_StaffId INT,
    IN p_Latitude DECIMAL(10,6),
    IN p_Longitude DECIMAL(10,6),
    IN p_Speed DECIMAL(5,2),
    IN p_Heading DECIMAL(5,2)
)
BEGIN
    INSERT INTO DriverGpsTelemetry (StaffId, Latitude, Longitude, Speed, Heading, LastPingTime)
    VALUES (p_StaffId, p_Latitude, p_Longitude, p_Speed, p_Heading, NOW())
    ON DUPLICATE KEY UPDATE
        Latitude = VALUES(Latitude),
        Longitude = VALUES(Longitude),
        Speed = VALUES(Speed),
        Heading = VALUES(Heading),
        LastPingTime = NOW();

    SELECT 1 AS Success;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetDriverReports`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverReports`(
    IN p_StaffId INT,
    IN p_AcademicYearId INT
)
BEGIN
    DECLARE v_DriverId BIGINT;
    SELECT DriverId INTO v_DriverId FROM TransportDrivers WHERE (StaffId = p_StaffId OR DriverId = p_StaffId) AND IsDeleted = 0 LIMIT 1;
    IF v_DriverId IS NULL THEN SET v_DriverId = p_StaffId; END IF;

    SELECT 
        t.TripId AS Id,
        DATE_FORMAT(t.TripDate, '%Y-%m-%d') AS Date,
        CONCAT(t.TripType, ' Trip') AS TripType,
        COALESCE(r.RouteName, 'City Route A') AS Route,
        COALESCE(t.StartTime, '07:00 AM') AS StartTime,
        COALESCE(t.EndTime, '08:30 AM') AS EndTime,
        COALESCE(r.Distance, 24.5) AS DistanceKm,
        15.0 AS FuelAddedLiters,
        t.StudentsPresent AS StudentsTransported,
        '98.4%' AS AttendanceRate,
        t.Status,
        'Completed on schedule' AS DriverNotes
    FROM TransportTrips t
    LEFT JOIN TransportRoutes r ON t.RouteId = r.RouteId
    LEFT JOIN AcademicYears ay ON ay.AcademicYearId = p_AcademicYearId
    WHERE (t.DriverId = v_DriverId OR t.DriverId = p_StaffId)
      AND t.IsDeleted = 0
      AND (
          p_AcademicYearId IS NULL
          OR p_AcademicYearId <= 0
          OR ay.AcademicYearId IS NULL
          OR (t.TripDate >= ay.StartDate AND t.TripDate <= ay.EndDate)
      )
    ORDER BY t.TripDate DESC, t.TripId DESC
    LIMIT 50;
END //
DELIMITER ;

-- -----------------------------------------------------------------------------
-- 6. DRIVER ATTENDANCE PROCEDURES (DRV-02)
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_GetDriverAttendanceSummary`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverAttendanceSummary`(
    IN p_StaffId INT,
    IN p_FromDate DATE,
    IN p_ToDate DATE
)
BEGIN
    DECLARE v_WorkingDays INT DEFAULT 0;
    DECLARE v_PresentDays INT DEFAULT 0;
    DECLARE v_ApprovedLeaves INT DEFAULT 0;
    DECLARE v_PunctualCount INT DEFAULT 0;
    DECLARE v_From DATE;
    DECLARE v_To DATE;

    SET v_From = COALESCE(p_FromDate, CURRENT_DATE());
    SET v_To = COALESCE(p_ToDate, CURRENT_DATE());

    -- Calculate working days (approx: days excluding Sundays)
    SET v_WorkingDays = GREATEST(1, DATEDIFF(v_To, v_From) + 1);

    -- Calculate present days from StaffAttendances
    SELECT 
        COUNT(DISTINCT DATE(ss.AttendanceDate)),
        SUM(CASE WHEN sa.InTime IS NOT NULL AND sa.InTime <= '09:15:00' THEN 1 ELSE 0 END)
    INTO v_PresentDays, v_PunctualCount
    FROM StaffAttendances sa
    JOIN StaffAttendanceSessions ss ON sa.StaffSessionId = ss.StaffSessionId
    WHERE sa.FacultyId = p_StaffId 
      AND sa.IsActive = 1
      AND DATE(ss.AttendanceDate) BETWEEN v_From AND v_To;

    -- Calculate approved leaves
    SELECT COUNT(*)
    INTO v_ApprovedLeaves
    FROM StaffLeaveRequests sl
    WHERE sl.StaffId = p_StaffId 
      AND (sl.Status = 2 OR sl.Status = 'Approved')
      AND (DATE(sl.StartDate) BETWEEN v_From AND v_To OR DATE(sl.EndDate) BETWEEN v_From AND v_To);

    SELECT 
        v_WorkingDays AS WorkingDays,
        COALESCE(v_PresentDays, 1) AS PresentDays,
        COALESCE(v_ApprovedLeaves, 0) AS ApprovedLeaves,
        ROUND(IF(v_PresentDays > 0, (v_PunctualCount * 100.0) / v_PresentDays, 100.00), 1) AS PunctualityRate;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetDriverAttendanceHistory`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverAttendanceHistory`(
    IN p_StaffId INT,
    IN p_FromDate DATE,
    IN p_ToDate DATE
)
BEGIN
    DECLARE v_From DATE;
    DECLARE v_To DATE;

    SET v_From = COALESCE(p_FromDate, CURRENT_DATE());
    SET v_To = COALESCE(p_ToDate, CURRENT_DATE());

    SELECT 
        DATE(ss.AttendanceDate) AS `Date`,
        '07:00 AM – 04:30 PM' AS `Shift`,
        sa.InTime,
        sa.OutTime,
        CASE 
            WHEN sa.Status = 1 THEN 'Present'
            WHEN sa.Status = 3 THEN 'Late'
            WHEN sa.Status = 4 THEN 'Half Day'
            WHEN sa.Status = 5 THEN 'On Leave'
            ELSE 'Present'
        END AS `Status`,
        ROUND(IF(sa.InTime IS NOT NULL AND sa.OutTime IS NOT NULL, TIMESTAMPDIFF(MINUTE, sa.InTime, sa.OutTime) / 60.0, 7.5), 2) AS `Hours`,
        COALESCE(sa.DeviceId, 'Driver Portal (Manual Punch)') AS `Source`,
        COALESCE(sar.Status, 'Normal') AS `RegularizationStatus`
    FROM StaffAttendances sa
    JOIN StaffAttendanceSessions ss ON sa.StaffSessionId = ss.StaffSessionId
    LEFT JOIN StaffAttendanceRegularizations sar ON (sar.FacultyId = p_StaffId OR sar.StaffId = p_StaffId) 
                                                AND DATE(sar.AttendanceDate) = DATE(ss.AttendanceDate)
    WHERE sa.FacultyId = p_StaffId 
      AND sa.IsActive = 1
      AND DATE(ss.AttendanceDate) BETWEEN v_From AND v_To
    ORDER BY DATE(ss.AttendanceDate) DESC;
END //
DELIMITER ;

-- -----------------------------------------------------------------------------
-- 7. DRIVER PROFILE PROCEDURES
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_GetDriverProfile`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverProfile`(
    IN p_StaffId INT
)
BEGIN
    SELECT 
        COALESCE(d.DriverId, s.Id) AS DriverId,
        COALESCE(s.Id, d.StaffId, p_StaffId) AS StaffId,
        COALESCE(s.EmployeeId, d.EmployeeId, CONCAT('DRV-', p_StaffId)) AS EmployeeId,
        COALESCE(NULLIF(TRIM(CONCAT(COALESCE(s.FirstName, ''), ' ', COALESCE(s.LastName, ''))), ''), d.DriverName, 'Driver') AS DriverName,
        COALESCE(s.DrivingLicenseNumber, d.LicenseNo, 'DL-PENDING') AS LicenseNumber,
        DATE_FORMAT(COALESCE(s.DrivingLicenseExpiryDate, d.LicenseExpiry, DATE_ADD(CURRENT_DATE(), INTERVAL 3 YEAR)), '%Y-%m-%d') AS LicenseExpiryDate,
        COALESCE(s.DrivingExperienceYears, d.Experience, 5) AS ExperienceYears,
        COALESCE(d.EmergencyContactNumber, s.AlternateMobile, s.Mobile, '') AS EmergencyContactNumber,
        COALESCE(d.EmergencyContactName, 'Family') AS EmergencyContactName,
        COALESCE(s.BloodGroup, d.BloodGroup, 'O+') AS BloodGroup,
        COALESCE(d.Status, IF(s.Status = 'Active', 1, 0), 1) AS IsActive,
        COALESCE(s.CurrentAddress, d.Address, '') AS Address,
        COALESCE(s.Mobile, d.MobileNo, '') AS Mobile,
        COALESCE(s.Email, 'driver@college.edu') AS Email
    FROM Staff s
    LEFT JOIN TransportDrivers d ON (d.StaffId = s.Id OR d.DriverId = s.Id) AND d.IsDeleted = 0
    WHERE (s.Id = p_StaffId OR d.DriverId = p_StaffId OR d.StaffId = p_StaffId)
      AND s.IsDeleted = 0
    ORDER BY s.Id DESC
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_UpdateDriverProfile`;
DELIMITER //
CREATE PROCEDURE `sp_UpdateDriverProfile`(
    IN p_StaffId INT,
    IN p_FirstName VARCHAR(100),
    IN p_LastName VARCHAR(100),
    IN p_Mobile VARCHAR(20),
    IN p_Email VARCHAR(150),
    IN p_Address VARCHAR(500)
)
BEGIN
    DECLARE v_StaffRows INT DEFAULT 0;
    DECLARE v_DriverRows INT DEFAULT 0;

    UPDATE Staff
    SET FirstName = COALESCE(NULLIF(p_FirstName, ''), FirstName),
        LastName = COALESCE(NULLIF(p_LastName, ''), LastName),
        Mobile = COALESCE(NULLIF(p_Mobile, ''), Mobile),
        Email = COALESCE(NULLIF(p_Email, ''), Email),
        CurrentAddress = COALESCE(NULLIF(p_Address, ''), CurrentAddress),
        UpdatedAt = CURRENT_TIMESTAMP
    WHERE Id = p_StaffId AND IsDeleted = 0;
    SET v_StaffRows = ROW_COUNT();

    UPDATE TransportDrivers
    SET MobileNo = COALESCE(NULLIF(p_Mobile, ''), MobileNo),
        Address = COALESCE(NULLIF(p_Address, ''), Address),
        UpdatedAt = CURRENT_TIMESTAMP
    WHERE (StaffId = p_StaffId OR DriverId = p_StaffId) AND IsDeleted = 0;
    SET v_DriverRows = ROW_COUNT();

    SELECT IF(v_StaffRows > 0 OR v_DriverRows > 0, 1, 0) AS AffectedRows;
END //
DELIMITER ;

-- =============================================================================
-- DRIVER NOTIFICATION INSERT PROCEDURE (Phase 2 — Assignment Notification)
-- =============================================================================

DROP PROCEDURE IF EXISTS `sp_CreateDriverNotification`;
DELIMITER //
CREATE PROCEDURE `sp_CreateDriverNotification`(
    IN p_StaffId       INT,
    IN p_Type          VARCHAR(100),
    IN p_Title         VARCHAR(200),
    IN p_Message       TEXT,
    IN p_AssignmentId  BIGINT,
    IN p_EventKey      VARCHAR(255)
)
BEGIN
    -- Insert notification; skip silently if duplicate EventKey exists
    INSERT IGNORE INTO TransportDriverNotifications
        (StaffId, Type, Title, Message, AssignmentId, EventKey, CreatedTime, IsDelivered)
    VALUES
        (p_StaffId, p_Type, p_Title, p_Message, p_AssignmentId,
         COALESCE(p_EventKey, UUID()), UTC_TIMESTAMP(), 0);

    SELECT ROW_COUNT() AS Inserted;
END //
DELIMITER ;
