-- =============================================================================
-- MODULE 6: TRANSPORTATION MANAGEMENT CANONICAL STORED PROCEDURES
-- 100% STORED PROCEDURES - 0% INLINE SQL - 0% EF CORE BUSINESS CRUD
-- NON-DESTRUCTIVE EXECUTION: CREATE TABLE IF NOT EXISTS & DROP PROCEDURE IF EXISTS
-- =============================================================================

-- =============================================================================
-- MODULE: TRANSPORTATION MANAGEMENT COMPLETE SCHEMA & STORED PROCEDURES
-- DATABASE: u819242402_CLM_System
-- 100% NON-DESTRUCTIVE - SAFE TO EXECUTE IN MYSQL WORKBENCH
-- =============================================================================



SET FOREIGN_KEY_CHECKS = 0;
SET SQL_SAFE_UPDATES = 0;

-- -----------------------------------------------------------------------------
-- 1. TABLE DEFINITIONS
-- -----------------------------------------------------------------------------

-- 1.1 TransportRoutes
CREATE TABLE IF NOT EXISTS `TransportRoutes` (
    `RouteId` BIGINT NOT NULL AUTO_INCREMENT,
    `RouteCode` VARCHAR(50) NOT NULL,
    `RouteName` VARCHAR(150) NOT NULL,
    `StartLocation` VARCHAR(150) NULL,
    `EndLocation` VARCHAR(150) NULL,
    `Distance` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    `EstimatedDurationMinutes` INT NOT NULL DEFAULT 30,
    `DefaultMonthlyFee` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    `MinRangeKm` DECIMAL(10,2) NOT NULL DEFAULT 5.00,
    `NonAcBaseFare` DECIMAL(10,2) NOT NULL DEFAULT 1000.00,
    `NonAcRatePerKm` DECIMAL(10,2) NOT NULL DEFAULT 100.00,
    `AcBaseFare` DECIMAL(10,2) NOT NULL DEFAULT 1200.00,
    `AcRatePerKm` DECIMAL(10,2) NOT NULL DEFAULT 150.00,
    `Description` VARCHAR(500) NULL,
    `StartLatitude` DECIMAL(10,8) NULL DEFAULT NULL,
    `StartLongitude` DECIMAL(11,8) NULL DEFAULT NULL,
    `EndLatitude` DECIMAL(10,8) NULL DEFAULT NULL,
    `EndLongitude` DECIMAL(11,8) NULL DEFAULT NULL,
    `RouteGeometryJson` LONGTEXT NULL DEFAULT NULL,
    `Status` TINYINT(1) NOT NULL DEFAULT 1,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` BIGINT NULL,
    `UpdatedBy` BIGINT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`RouteId`),
    UNIQUE KEY `ux_transport_routes_code` (`RouteCode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1.2 PickupPoints
CREATE TABLE IF NOT EXISTS `PickupPoints` (
    `PickupPointId` BIGINT NOT NULL AUTO_INCREMENT,
    `RouteId` BIGINT NOT NULL,
    `StopName` VARCHAR(150) NOT NULL,
    `StopAddress` VARCHAR(250) NULL,
    `StopOrder` INT NOT NULL DEFAULT 1,
    `PickupTime` TIME NOT NULL DEFAULT '07:30:00',
    `DropTime` TIME NOT NULL DEFAULT '16:15:00',
    `DistanceFromSchool` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    `MonthlyFee` DECIMAL(10,2) NOT NULL DEFAULT 1200.00,
    `Status` TINYINT(1) NOT NULL DEFAULT 1,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` BIGINT NULL,
    `UpdatedBy` BIGINT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`PickupPointId`),
    KEY `ix_pickup_route_id` (`RouteId`),
    KEY `ix_pickup_order` (`RouteId`, `StopOrder`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1.3 TransportVehicles
CREATE TABLE IF NOT EXISTS `TransportVehicles` (
    `VehicleId` BIGINT NOT NULL AUTO_INCREMENT,
    `VehicleNumber` VARCHAR(50) NOT NULL,
    `VehicleRegistrationNo` VARCHAR(50) NOT NULL,
    `VehicleName` VARCHAR(100) NULL,
    `VehicleType` VARCHAR(50) NOT NULL DEFAULT 'Bus',
    `Make` VARCHAR(100) NULL,
    `Model` VARCHAR(100) NULL,
    `ChassisNumber` VARCHAR(100) NULL,
    `EngineNumber` VARCHAR(100) NULL,
    `GpsDeviceId` VARCHAR(100) NULL,
    `InsuranceNumber` VARCHAR(100) NULL,
    `InsuranceExpiry` DATE NULL,
    `PollutionExpiry` DATE NULL,
    `FitnessExpiry` DATE NULL,
    `Capacity` INT NOT NULL DEFAULT 40,
    `IsAC` TINYINT(1) NOT NULL DEFAULT 1,
    `Status` TINYINT(1) NOT NULL DEFAULT 1,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` BIGINT NULL,
    `UpdatedBy` BIGINT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`VehicleId`),
    UNIQUE KEY `ux_transport_vehicles_number` (`VehicleNumber`),
    UNIQUE KEY `ux_transport_vehicles_reg` (`VehicleRegistrationNo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1.4 TransportDrivers
CREATE TABLE IF NOT EXISTS `TransportDrivers` (
    `DriverId` BIGINT NOT NULL AUTO_INCREMENT,
    `DriverName` VARCHAR(100) NOT NULL,
    `EmployeeId` VARCHAR(50) NOT NULL,
    `LicenseNo` VARCHAR(50) NOT NULL,
    `LicenseExpiry` DATE NULL,
    `MobileNo` VARCHAR(20) NOT NULL,
    `AlternateMobileNo` VARCHAR(20) NULL,
    `Email` VARCHAR(100) NULL,
    `Address` VARCHAR(255) NULL,
    `BloodGroup` VARCHAR(10) NULL,
    `EmergencyContactName` VARCHAR(100) NULL,
    `EmergencyContactNumber` VARCHAR(20) NULL,
    `AssignedVehicleId` BIGINT NULL,
    `Status` TINYINT(1) NOT NULL DEFAULT 1,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` BIGINT NULL,
    `UpdatedBy` BIGINT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`DriverId`),
    UNIQUE KEY `ux_transport_drivers_license` (`LicenseNo`),
    KEY `ix_transport_drivers_mobile` (`MobileNo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1.5 TransportAttendants
CREATE TABLE IF NOT EXISTS `TransportAttendants` (
    `AttendantId` BIGINT NOT NULL AUTO_INCREMENT,
    `EmployeeId` VARCHAR(50) NOT NULL,
    `AttendantName` VARCHAR(100) NOT NULL,
    `MobileNumber` VARCHAR(20) NOT NULL,
    `AlternateMobileNumber` VARCHAR(20) NULL,
    `Gender` VARCHAR(20) NOT NULL DEFAULT 'Female',
    `BranchName` VARCHAR(100) NULL,
    `Address` VARCHAR(255) NULL,
    `BloodGroup` VARCHAR(10) NULL,
    `EmergencyContactName` VARCHAR(100) NULL,
    `EmergencyContactNumber` VARCHAR(20) NULL,
    `AssignedVehicleId` BIGINT NULL,
    `Status` TINYINT(1) NOT NULL DEFAULT 1,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` BIGINT NULL,
    `UpdatedBy` BIGINT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`AttendantId`),
    KEY `ix_transport_attendant_emp` (`EmployeeId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1.6 TransportVehicleAssignments
CREATE TABLE IF NOT EXISTS `TransportVehicleAssignments` (
    `AssignmentId` BIGINT NOT NULL AUTO_INCREMENT,
    `RouteId` BIGINT NOT NULL,
    `VehicleId` BIGINT NOT NULL,
    `DriverId` BIGINT NOT NULL,
    `AttendantId` BIGINT NULL,
    `EffectiveFrom` DATETIME NOT NULL,
    `EffectiveTo` DATETIME NULL,
    `Shift` VARCHAR(20) NOT NULL DEFAULT 'Morning',
    `MorningTripTime` VARCHAR(20) NULL,
    `EveningTripTime` VARCHAR(20) NULL,
    `Remarks` VARCHAR(255) NULL,
    `Status` TINYINT(1) NOT NULL DEFAULT 1,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` BIGINT NULL,
    `UpdatedBy` BIGINT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`AssignmentId`),
    KEY `ix_tva_route` (`RouteId`),
    KEY `ix_tva_vehicle` (`VehicleId`),
    KEY `ix_tva_driver` (`DriverId`),
    KEY `ix_tva_attendant` (`AttendantId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1.7 StudentTransportAssignments
CREATE TABLE IF NOT EXISTS `StudentTransportAssignments` (
    `StudentTransportAssignmentId` BIGINT NOT NULL AUTO_INCREMENT,
    `StudentId` BIGINT NULL,
    `AdmissionNo` VARCHAR(50) NOT NULL,
    `RouteId` BIGINT NOT NULL,
    `PickupPointId` BIGINT NOT NULL,
    `VehicleAssignmentId` BIGINT NOT NULL,
    `EffectiveFrom` DATETIME NOT NULL,
    `EffectiveTo` DATETIME NULL,
    `TransportType` VARCHAR(20) NOT NULL DEFAULT 'Both',
    `Remarks` VARCHAR(255) NULL,
    `Status` TINYINT(1) NOT NULL DEFAULT 1,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` BIGINT NULL,
    `UpdatedBy` BIGINT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`StudentTransportAssignmentId`),
    KEY `ix_sta_admission` (`AdmissionNo`),
    KEY `ix_sta_route` (`RouteId`),
    KEY `ix_sta_pickup` (`PickupPointId`),
    KEY `ix_sta_assignment` (`VehicleAssignmentId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1.7b Idempotent schema migration & backfill for StudentTransportAssignments
DROP PROCEDURE IF EXISTS `sp_EnsureStudentTransportSchema`;
DELIMITER //
CREATE PROCEDURE `sp_EnsureStudentTransportSchema`()
BEGIN
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'StudentId') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `StudentId` INT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'AdmissionNo') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `AdmissionNo` VARCHAR(50) COLLATE utf8mb4_unicode_ci NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'PickupPointId') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `PickupPointId` BIGINT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'VehicleAssignmentId') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `VehicleAssignmentId` INT NULL;
    ELSE
        ALTER TABLE `StudentTransportAssignments` MODIFY COLUMN `VehicleAssignmentId` INT NULL DEFAULT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'EffectiveFrom') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `EffectiveFrom` DATETIME NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'EffectiveTo') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `EffectiveTo` DATETIME NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'StartDate') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `StartDate` DATE NULL DEFAULT NULL;
    ELSE
        ALTER TABLE `StudentTransportAssignments` MODIFY COLUMN `StartDate` DATE NULL DEFAULT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'EndDate') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `EndDate` DATE NULL DEFAULT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'TransportType') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `TransportType` VARCHAR(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Both';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'Remarks') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `Remarks` VARCHAR(255) COLLATE utf8mb4_unicode_ci NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'Status') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `Status` TINYINT(1) NOT NULL DEFAULT 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'IsActive') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `IsActive` TINYINT(1) NOT NULL DEFAULT 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'IsDeleted') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'CampusId') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `CampusId` INT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'CollegeId') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `CollegeId` INT NOT NULL DEFAULT 1;
    ELSE
        ALTER TABLE `StudentTransportAssignments` MODIFY COLUMN `CollegeId` INT NOT NULL DEFAULT 1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'BoardId') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `BoardId` INT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'CreatedBy') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `CreatedBy` BIGINT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'UpdatedBy') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `UpdatedBy` BIGINT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'CreatedAt') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'StudentTransportAssignments' AND COLUMN_NAME = 'UpdatedAt') THEN
        ALTER TABLE `StudentTransportAssignments` ADD COLUMN `UpdatedAt` DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6);
    END IF;

    -- Repair legacy/partial StudentTransportAssignments rows (missing AdmissionNo, CampusId, CollegeId, EffectiveFrom, VehicleAssignmentId)
    UPDATE `StudentTransportAssignments` sta
    LEFT JOIN `Students` s ON sta.`StudentId` = s.`StudentId`
    LEFT JOIN `TransportRoutes` tr ON sta.`RouteId` = tr.`RouteId`
    LEFT JOIN `Campuses` c_stu ON s.`CampusId` = c_stu.`CampusId`
    LEFT JOIN `Campuses` c_rt ON tr.`CampusId` = c_rt.`CampusId`
    SET
        sta.`AdmissionNo` = COALESCE(NULLIF(TRIM(sta.`AdmissionNo`), ''), s.`AdmissionNo`),
        sta.`CampusId` = COALESCE(NULLIF(sta.`CampusId`, 0), s.`CampusId`, tr.`CampusId`),
        sta.`CollegeId` = COALESCE(c_stu.`CollegeId`, tr.`CollegeId`, c_rt.`CollegeId`, sta.`CollegeId`, 1),
        sta.`EffectiveFrom` = COALESCE(sta.`EffectiveFrom`, CAST(sta.`StartDate` AS DATETIME), sta.`CreatedAt`, NOW()),
        sta.`StartDate` = COALESCE(sta.`StartDate`, DATE(sta.`EffectiveFrom`), DATE(sta.`CreatedAt`), CURRENT_DATE),
        sta.`Status` = COALESCE(sta.`Status`, sta.`IsActive`, 1),
        sta.`IsActive` = COALESCE(sta.`Status`, sta.`IsActive`, 1),
        sta.`IsDeleted` = COALESCE(sta.`IsDeleted`, 0),
        sta.`VehicleAssignmentId` = COALESCE(
            NULLIF(sta.`VehicleAssignmentId`, 0),
            (SELECT tva.`AssignmentId`
             FROM `TransportVehicleAssignments` tva
             WHERE tva.`RouteId` = sta.`RouteId`
               AND tva.`IsDeleted` = 0
               AND tva.`Status` = 1
             ORDER BY tva.`AssignmentId` DESC
             LIMIT 1)
        )
    WHERE sta.`IsDeleted` = 0
      AND (
          sta.`AdmissionNo` IS NULL OR TRIM(sta.`AdmissionNo`) = ''
          OR sta.`CampusId` IS NULL OR sta.`CampusId` = 0
          OR sta.`CollegeId` != COALESCE(c_stu.`CollegeId`, tr.`CollegeId`, c_rt.`CollegeId`, sta.`CollegeId`, 1)
          OR sta.`EffectiveFrom` IS NULL
          OR sta.`StartDate` IS NULL
          OR sta.`VehicleAssignmentId` IS NULL OR sta.`VehicleAssignmentId` = 0
      );

    -- Idempotently backfill active non-residential transport students missing an active StudentTransportAssignments row
    INSERT INTO `StudentTransportAssignments` (
        `StudentId`, `AdmissionNo`, `RouteId`, `PickupPointId`, `VehicleAssignmentId`,
        `StartDate`, `EffectiveFrom`, `TransportType`, `Status`, `IsActive`, `IsDeleted`,
        `CampusId`, `CollegeId`, `CreatedAt`
    )
    SELECT
        s.`StudentId`,
        s.`AdmissionNo`,
        s.`RouteId`,
        CASE
            WHEN s.`PickupPointId` IS NOT NULL AND EXISTS (
                SELECT 1 FROM `PickupPoints` pp WHERE pp.`PickupPointId` = s.`PickupPointId` AND pp.`IsDeleted` = 0
            ) THEN s.`PickupPointId`
            ELSE NULL
        END,
        (SELECT tva.`AssignmentId`
         FROM `TransportVehicleAssignments` tva
         WHERE tva.`RouteId` = s.`RouteId`
           AND tva.`IsDeleted` = 0
           AND tva.`Status` = 1
         ORDER BY tva.`AssignmentId` DESC
         LIMIT 1),
        CURRENT_DATE,
        COALESCE(s.`UpdatedAt`, s.`CreatedAt`, CURRENT_TIMESTAMP),
        'Both',
        1,
        1,
        0,
        COALESCE(s.`CampusId`, tr.`CampusId`),
        COALESCE(c.`CollegeId`, tr.`CollegeId`, 1),
        CURRENT_TIMESTAMP(6)
    FROM `Students` s
    INNER JOIN `TransportRoutes` tr ON s.`RouteId` = tr.`RouteId` AND tr.`IsDeleted` = 0
    LEFT JOIN `Campuses` c ON COALESCE(s.`CampusId`, tr.`CampusId`) = c.`CampusId`
    WHERE s.`IsActive` = 1
      AND s.`TransportRequired` = 1
      AND s.`RouteId` IS NOT NULL
      AND COALESCE(s.`StudentType`, '') NOT IN ('Residential', 'Hosteller')
      AND (s.`HostelId` IS NULL OR s.`HostelId` <= 0)
      AND NOT EXISTS (
          SELECT 1
          FROM `StudentTransportAssignments` sta
          WHERE sta.`IsDeleted` = 0
            AND (sta.`Status` = 1 OR sta.`IsActive` = 1)
            AND (
                sta.`StudentId` = s.`StudentId`
                OR (sta.`AdmissionNo` = (s.`AdmissionNo` COLLATE utf8mb4_unicode_ci)
                    AND (sta.`CampusId` IS NULL OR sta.`CampusId` = s.`CampusId`))
            )
      );

    -- Deactivate superseded duplicate active open-ended rows for the same student (keep latest)
    UPDATE `StudentTransportAssignments` old_sta
    INNER JOIN (
        SELECT `StudentId`, MAX(`StudentTransportAssignmentId`) AS LatestId
        FROM `StudentTransportAssignments`
        WHERE `IsDeleted` = 0 AND (`Status` = 1 OR `IsActive` = 1) AND `StudentId` IS NOT NULL AND `EffectiveTo` IS NULL
        GROUP BY `StudentId`
        HAVING COUNT(*) > 1
    ) dup ON dup.`StudentId` = old_sta.`StudentId` AND old_sta.`StudentTransportAssignmentId` < dup.`LatestId`
    SET old_sta.`Status` = 0,
        old_sta.`IsActive` = 0,
        old_sta.`EffectiveTo` = COALESCE(old_sta.`EffectiveTo`, NOW()),
        old_sta.`EndDate` = COALESCE(old_sta.`EndDate`, CURRENT_DATE),
        old_sta.`UpdatedAt` = NOW()
    WHERE old_sta.`IsDeleted` = 0
      AND (old_sta.`Status` = 1 OR old_sta.`IsActive` = 1)
      AND old_sta.`EffectiveTo` IS NULL;
END //
DELIMITER ;
CALL `sp_EnsureStudentTransportSchema`();
DROP PROCEDURE IF EXISTS `sp_EnsureStudentTransportSchema` //

-- 1.8 VehicleMaintenances
CREATE TABLE IF NOT EXISTS `VehicleMaintenances` (
    `MaintenanceId` BIGINT NOT NULL AUTO_INCREMENT,
    `VehicleId` BIGINT NOT NULL,
    `ServiceType` VARCHAR(150) NOT NULL,
    `ServiceDate` DATE NOT NULL,
    `Cost` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `VendorCenter` VARCHAR(150) NULL,
    `NextServiceDue` DATE NULL,
    `Remarks` VARCHAR(500) NULL,
    `Status` TINYINT(1) NOT NULL DEFAULT 1,
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` BIGINT NULL,
    `UpdatedBy` BIGINT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`MaintenanceId`),
    KEY `ix_vm_vehicle` (`VehicleId`),
    KEY `ix_vm_servicedate` (`ServiceDate`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 1.9 TransportTrips (Daily Trip Movement)
CREATE TABLE IF NOT EXISTS `TransportTrips` (
    `TripId` BIGINT NOT NULL AUTO_INCREMENT,
    `AssignmentId` BIGINT NULL,
    `VehicleId` BIGINT NOT NULL,
    `RouteId` BIGINT NOT NULL,
    `DriverId` BIGINT NOT NULL,
    `AttendantId` BIGINT NULL,
    `TripType` VARCHAR(20) NOT NULL DEFAULT 'Morning',
    `TripDate` DATE NOT NULL,
    `StartTime` VARCHAR(20) NULL,
    `EndTime` VARCHAR(20) NULL,
    `StudentsPresent` INT NOT NULL DEFAULT 0,
    `Status` VARCHAR(30) NOT NULL DEFAULT 'Scheduled',
    `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
    `CreatedBy` BIGINT NULL,
    `UpdatedBy` BIGINT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`TripId`),
    KEY `ix_trip_assignment` (`AssignmentId`),
    KEY `ix_trip_date` (`TripDate`),
    KEY `ix_trip_vehicle` (`VehicleId`),
    KEY `ix_trip_route` (`RouteId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


-- -----------------------------------------------------------------------------
-- 2. STORED PROCEDURES: ROUTE MANAGEMENT
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_GetTransportRoutes`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportRoutes`(
    IN p_Search VARCHAR(100),
    IN p_Status TINYINT(1),
    IN p_BusType VARCHAR(20),
    IN p_CampusId INT
)
BEGIN
    SELECT 
        r.RouteId,
        r.RouteCode,
        r.RouteName,
        r.StartLocation,
        r.EndLocation,
        r.Distance AS DistanceKm,
        r.EstimatedDurationMinutes,
        r.DefaultMonthlyFee,
        r.MinRangeKm,
        r.NonAcBaseFare,
        r.NonAcRatePerKm,
        r.AcBaseFare,
        r.AcRatePerKm,
        r.Description,
        r.Status,
        CASE WHEN r.Status = 1 THEN 'Active' ELSE 'Inactive' END AS StatusText,
        r.StartLatitude,
        r.StartLongitude,
        r.EndLatitude,
        r.EndLongitude,
        r.RouteGeometryJson AS RouteGeometry,
        (SELECT COUNT(*) FROM PickupPoints p WHERE p.RouteId = r.RouteId AND p.IsDeleted = 0) AS PickupPointCount,
        a.VehicleId,
        v.VehicleNumber,
        a.DriverId,
        d.DriverName,
        v.IsAC AS IsAc,
        CASE 
            WHEN v.IsAC = 1 THEN 'AC' 
            WHEN v.IsAC = 0 THEN 'Non-AC' 
            ELSE NULL 
        END AS BusType,
        r.CampusId,
        c.CampusName
    FROM TransportRoutes r
    LEFT JOIN Campuses c ON r.CampusId = c.CampusId
    LEFT JOIN TransportVehicleAssignments a ON r.RouteId = a.RouteId AND a.IsDeleted = 0 AND a.Status = 1
    LEFT JOIN TransportVehicles v ON a.VehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN TransportDrivers d ON a.DriverId = d.DriverId AND d.IsDeleted = 0
    WHERE r.IsDeleted = 0
      AND (p_Status IS NULL OR r.Status = p_Status)
      AND (p_CampusId IS NULL OR r.CampusId = p_CampusId)
      AND (
          p_BusType IS NULL OR p_BusType = ''
          OR (LOWER(p_BusType) IN ('ac', '1') AND (v.IsAC = 1 OR (v.IsAC IS NULL AND r.AcBaseFare > 0)))
          OR (LOWER(p_BusType) IN ('non-ac', 'nonac', 'non_ac', '0') AND (v.IsAC = 0 OR (v.IsAC IS NULL AND r.NonAcBaseFare > 0)))
      )
      AND (p_Search IS NULL OR p_Search = '' 
           OR LOWER(r.RouteCode) LIKE CONCAT('%', LOWER(p_Search), '%')
           OR LOWER(r.RouteName) LIKE CONCAT('%', LOWER(p_Search), '%')
           OR LOWER(r.StartLocation) LIKE CONCAT('%', LOWER(p_Search), '%')
           OR LOWER(r.EndLocation) LIKE CONCAT('%', LOWER(p_Search), '%'))
    ORDER BY r.RouteName ASC;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetTransportRouteById`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportRouteById`(
    IN p_Id BIGINT
)
BEGIN
    SELECT 
        r.RouteId,
        r.RouteCode,
        r.RouteName,
        r.StartLocation,
        r.EndLocation,
        r.Distance AS DistanceKm,
        r.EstimatedDurationMinutes,
        r.DefaultMonthlyFee,
        r.MinRangeKm,
        r.NonAcBaseFare,
        r.NonAcRatePerKm,
        r.AcBaseFare,
        r.AcRatePerKm,
        r.Description,
        CASE WHEN r.Status = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        CASE WHEN r.Status = 1 THEN 'Active' ELSE 'Inactive' END AS StatusText,
        r.Status AS IsActive,
        r.StartLatitude,
        r.StartLongitude,
        r.EndLatitude,
        r.EndLongitude,
        r.RouteGeometryJson AS RouteGeometry,
        (SELECT COUNT(*) FROM PickupPoints p WHERE p.RouteId = r.RouteId AND p.IsDeleted = 0) AS PickupPointCount,
        a.VehicleId,
        v.VehicleNumber,
        a.DriverId,
        d.DriverName
    FROM TransportRoutes r
    LEFT JOIN TransportVehicleAssignments a ON r.RouteId = a.RouteId AND a.IsDeleted = 0 AND a.Status = 1
    LEFT JOIN TransportVehicles v ON a.VehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN TransportDrivers d ON a.DriverId = d.DriverId AND d.IsDeleted = 0
    WHERE r.RouteId = p_Id AND r.IsDeleted = 0
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_CreateTransportRoute`;
DELIMITER //
CREATE PROCEDURE `sp_CreateTransportRoute`(
    IN p_RouteCode VARCHAR(50),
    IN p_RouteName VARCHAR(150),
    IN p_StartLocation VARCHAR(150),
    IN p_EndLocation VARCHAR(150),
    IN p_Distance DECIMAL(10,2),
    IN p_EstimatedDurationMinutes INT,
    IN p_DefaultMonthlyFee DECIMAL(10,2),
    IN p_MinRangeKm DECIMAL(10,2),
    IN p_NonAcBaseFare DECIMAL(10,2),
    IN p_NonAcRatePerKm DECIMAL(10,2),
    IN p_AcBaseFare DECIMAL(10,2),
    IN p_AcRatePerKm DECIMAL(10,2),
    IN p_Description VARCHAR(500),
    IN p_Status TINYINT(1),
    IN p_CreatedBy BIGINT,
    IN p_CampusId INT,
    IN p_StartLatitude DECIMAL(10,8),
    IN p_StartLongitude DECIMAL(11,8),
    IN p_EndLatitude DECIMAL(10,8),
    IN p_EndLongitude DECIMAL(11,8),
    IN p_RouteGeometryJson LONGTEXT
)
BEGIN
    DECLARE v_RouteNum VARCHAR(50);
    DECLARE v_CampusId INT;
    DECLARE v_CollegeId INT;

    SET v_RouteNum = COALESCE(NULLIF(p_RouteCode, ''), CONCAT('R-', UUID_SHORT()));
    SET v_CampusId = COALESCE(NULLIF(p_CampusId, 0), 1);
    SET v_CollegeId = COALESCE(
        (SELECT `CollegeId` FROM `Campuses` WHERE `CampusId` = v_CampusId LIMIT 1),
        1
    );

    INSERT INTO `TransportRoutes` (
        `RouteCode`, `RouteNumber`, `RouteName`, `StartLocation`, `EndLocation`, `Distance`,
        `EstimatedDurationMinutes`, `DefaultMonthlyFee`, `MinRangeKm`, `NonAcBaseFare`, `NonAcRatePerKm`,
        `AcBaseFare`, `AcRatePerKm`, `Description`, `Status`, `IsActive`, `IsDeleted`, `CreatedBy`, `CreatedAt`, `CampusId`, `CollegeId`,
        `StartLatitude`, `StartLongitude`, `EndLatitude`, `EndLongitude`, `RouteGeometryJson`
    ) VALUES (
        p_RouteCode, v_RouteNum, p_RouteName, p_StartLocation, p_EndLocation, COALESCE(p_Distance, 0.00),
        COALESCE(p_EstimatedDurationMinutes, 30), COALESCE(p_DefaultMonthlyFee, 0.00), COALESCE(p_MinRangeKm, 5.00),
        COALESCE(p_NonAcBaseFare, 1000.00), COALESCE(p_NonAcRatePerKm, 100.00), COALESCE(p_AcBaseFare, 1200.00),
        COALESCE(p_AcRatePerKm, 150.00), p_Description, COALESCE(p_Status, 1), COALESCE(p_Status, 1), 0, p_CreatedBy, NOW(), v_CampusId, v_CollegeId,
        p_StartLatitude, p_StartLongitude, p_EndLatitude, p_EndLongitude, p_RouteGeometryJson
    );
    SELECT LAST_INSERT_ID() AS RouteId;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_UpdateTransportRoute`;
DELIMITER //
CREATE PROCEDURE `sp_UpdateTransportRoute`(
    IN p_RouteId BIGINT,
    IN p_RouteCode VARCHAR(50),
    IN p_RouteName VARCHAR(150),
    IN p_StartLocation VARCHAR(150),
    IN p_EndLocation VARCHAR(150),
    IN p_Distance DECIMAL(10,2),
    IN p_EstimatedDurationMinutes INT,
    IN p_DefaultMonthlyFee DECIMAL(10,2),
    IN p_MinRangeKm DECIMAL(10,2),
    IN p_NonAcBaseFare DECIMAL(10,2),
    IN p_NonAcRatePerKm DECIMAL(10,2),
    IN p_AcBaseFare DECIMAL(10,2),
    IN p_AcRatePerKm DECIMAL(10,2),
    IN p_Description VARCHAR(500),
    IN p_Status TINYINT(1),
    IN p_UpdatedBy BIGINT,
    IN p_CampusId INT,
    IN p_StartLatitude DECIMAL(10,8),
    IN p_StartLongitude DECIMAL(11,8),
    IN p_EndLatitude DECIMAL(10,8),
    IN p_EndLongitude DECIMAL(11,8),
    IN p_RouteGeometryJson LONGTEXT
)
BEGIN
    DECLARE v_CollegeId INT DEFAULT NULL;

    IF p_CampusId IS NOT NULL AND p_CampusId > 0 THEN
        SET v_CollegeId = (SELECT `CollegeId` FROM `Campuses` WHERE `CampusId` = p_CampusId LIMIT 1);
    END IF;

    UPDATE `TransportRoutes`
    SET 
        `RouteCode` = COALESCE(p_RouteCode, `RouteCode`),
        `RouteNumber` = COALESCE(p_RouteCode, `RouteNumber`),
        `RouteName` = COALESCE(p_RouteName, `RouteName`),
        `StartLocation` = p_StartLocation,
        `EndLocation` = p_EndLocation,
        `Distance` = COALESCE(p_Distance, `Distance`),
        `EstimatedDurationMinutes` = COALESCE(p_EstimatedDurationMinutes, `EstimatedDurationMinutes`),
        `DefaultMonthlyFee` = COALESCE(p_DefaultMonthlyFee, `DefaultMonthlyFee`),
        `MinRangeKm` = COALESCE(p_MinRangeKm, `MinRangeKm`),
        `NonAcBaseFare` = COALESCE(p_NonAcBaseFare, `NonAcBaseFare`),
        `NonAcRatePerKm` = COALESCE(p_NonAcRatePerKm, `NonAcRatePerKm`),
        `AcBaseFare` = COALESCE(p_AcBaseFare, `AcBaseFare`),
        `AcRatePerKm` = COALESCE(p_AcRatePerKm, `AcRatePerKm`),
        `Description` = p_Description,
        `Status` = COALESCE(p_Status, `Status`),
        `IsActive` = COALESCE(p_Status, `IsActive`),
        `CampusId` = CASE WHEN p_CampusId IS NOT NULL AND p_CampusId > 0 THEN p_CampusId ELSE `CampusId` END,
        `CollegeId` = COALESCE(v_CollegeId, `CollegeId`),
        `StartLatitude` = COALESCE(p_StartLatitude, `StartLatitude`),
        `StartLongitude` = COALESCE(p_StartLongitude, `StartLongitude`),
        `EndLatitude` = COALESCE(p_EndLatitude, `EndLatitude`),
        `EndLongitude` = COALESCE(p_EndLongitude, `EndLongitude`),
        `RouteGeometryJson` = COALESCE(p_RouteGeometryJson, `RouteGeometryJson`),
        `UpdatedBy` = p_UpdatedBy,
        `UpdatedAt` = NOW()
    WHERE `RouteId` = p_RouteId AND `IsDeleted` = 0;
    
    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_DeleteTransportRoute`;
DELIMITER //
CREATE PROCEDURE `sp_DeleteTransportRoute`(
    IN p_RouteId BIGINT,
    IN p_UpdatedBy BIGINT
)
BEGIN
    UPDATE `TransportRoutes`
    SET `IsDeleted` = 1, `UpdatedBy` = p_UpdatedBy, `UpdatedAt` = NOW()
    WHERE `RouteId` = p_RouteId AND `IsDeleted` = 0;
    
    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetTransportRouteLookup`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportRouteLookup`(
    IN p_Search VARCHAR(100),
    IN p_Limit INT
)
BEGIN
    SET p_Limit = IFNULL(p_Limit, 100);
    SELECT 
        `RouteId`,
        `RouteCode`,
        `RouteName`,
        `StartLocation`,
        `EndLocation`,
        `Distance` AS DistanceKm,
        `DefaultMonthlyFee`
    FROM `TransportRoutes`
    WHERE `IsDeleted` = 0 AND `Status` = 1
      AND (p_Search IS NULL OR p_Search = '' 
           OR LOWER(`RouteCode`) LIKE CONCAT('%', LOWER(p_Search), '%')
           OR LOWER(`RouteName`) LIKE CONCAT('%', LOWER(p_Search), '%'))
    ORDER BY `RouteName` ASC
    LIMIT p_Limit;
END //
DELIMITER ;


-- -----------------------------------------------------------------------------
-- 3. STORED PROCEDURES: PICKUP POINTS
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_GetPickupPoints`;
DELIMITER //
CREATE PROCEDURE `sp_GetPickupPoints`(
    IN p_RouteId BIGINT,
    IN p_Search VARCHAR(100),
    IN p_Status TINYINT(1),
    IN p_CampusId INT
)
BEGIN
    SELECT 
        p.PickupPointId,
        p.RouteId,
        r.RouteName,
        r.RouteCode,
        COALESCE(NULLIF(p.PickupPointName, ''), p.StopName) AS PickupPointName,
        p.StopAddress AS Landmark,
        p.StopOrder AS SequenceNo,
        p.PickupTime,
        p.DropTime,
        p.DistanceFromSchool AS DistanceFromStart,
        p.MonthlyFee,
        p.Status,
        CASE WHEN p.Status = 1 THEN 'Active' ELSE 'Inactive' END AS StatusText
    FROM PickupPoints p
    LEFT JOIN TransportRoutes r ON p.RouteId = r.RouteId
    WHERE p.IsDeleted = 0
      AND (r.IsDeleted = 0 OR r.IsDeleted IS NULL)
      AND (p_RouteId IS NULL OR p.RouteId = p_RouteId)
      AND (p_Status IS NULL OR p.Status = p_Status)
      AND (p_CampusId IS NULL OR r.CampusId = p_CampusId)
      AND (p_Search IS NULL OR p_Search = '' 
           OR LOWER(p.StopName) LIKE CONCAT('%', LOWER(p_Search), '%')
           OR LOWER(p.StopAddress) LIKE CONCAT('%', LOWER(p_Search), '%')
           OR LOWER(r.RouteName) LIKE CONCAT('%', LOWER(p_Search), '%'))
    ORDER BY p.RouteId ASC, p.StopOrder ASC;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetPickupPointById`;
DELIMITER //
CREATE PROCEDURE `sp_GetPickupPointById`(
    IN p_Id BIGINT
)
BEGIN
    SELECT 
        p.PickupPointId,
        p.RouteId,
        r.RouteName,
        r.RouteCode,
        p.StopName AS PickupPointName,
        p.StopAddress AS Landmark,
        p.StopOrder AS SequenceNo,
        p.PickupTime,
        p.DropTime,
        p.DistanceFromSchool AS DistanceFromStart,
        p.MonthlyFee,
        p.Status,
        CASE WHEN p.Status = 1 THEN 'Active' ELSE 'Inactive' END AS StatusText
    FROM PickupPoints p
    LEFT JOIN TransportRoutes r ON p.RouteId = r.RouteId
    WHERE p.PickupPointId = p_Id AND p.IsDeleted = 0
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_CreatePickupPoints`;
DELIMITER //
CREATE PROCEDURE `sp_CreatePickupPoints`(
    IN p_RouteId BIGINT,
    IN p_StopName VARCHAR(150),
    IN p_StopAddress VARCHAR(250),
    IN p_StopOrder INT,
    IN p_PickupTime TIME,
    IN p_DropTime TIME,
    IN p_DistanceFromSchool DECIMAL(10,2),
    IN p_MonthlyFee DECIMAL(10,2),
    IN p_Description VARCHAR(255),
    IN p_Time TIME,
    IN p_Status TINYINT(1),
    IN p_IsActive TINYINT(1),
    IN p_CreatedBy BIGINT,
    IN p_UpdatedBy BIGINT,
    IN p_CampusId INT
)
BEGIN
    IF p_CampusId IS NULL THEN
        SELECT CampusId INTO p_CampusId FROM TransportRoutes WHERE RouteId = p_RouteId LIMIT 1;
    END IF;

    INSERT INTO `PickupPoints` (
        `RouteId`, `StopName`, `StopAddress`, `StopOrder`, `PickupTime`, `DropTime`,
        `DistanceFromSchool`, `MonthlyFee`, `Status`, `IsDeleted`, `CreatedBy`, `CreatedAt`,
        `PickupPointName`, `Landmark`, `SequenceNo`, `DistanceFromStart`, `DistanceKm`, `CampusId`
    ) VALUES (
        p_RouteId, p_StopName, p_StopAddress, COALESCE(p_StopOrder, 1),
        COALESCE(p_PickupTime, '07:30:00'), COALESCE(p_DropTime, '16:15:00'),
        COALESCE(p_DistanceFromSchool, 0.00), COALESCE(p_MonthlyFee, 1200.00),
        COALESCE(p_Status, 1), 0, p_CreatedBy, NOW(),
        p_StopName, p_StopAddress, COALESCE(p_StopOrder, 1), COALESCE(p_DistanceFromSchool, 0.00), COALESCE(p_DistanceFromSchool, 0.00),
        p_CampusId
    );
    SELECT LAST_INSERT_ID() AS PickupPointId;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_UpdatePickupPoints`;
DELIMITER //
CREATE PROCEDURE `sp_UpdatePickupPoints`(
    IN p_Id BIGINT,
    IN p_RouteId BIGINT,
    IN p_StopName VARCHAR(150),
    IN p_StopAddress VARCHAR(250),
    IN p_StopOrder INT,
    IN p_PickupTime TIME,
    IN p_DropTime TIME,
    IN p_DistanceFromSchool DECIMAL(10,2),
    IN p_MonthlyFee DECIMAL(10,2),
    IN p_Description VARCHAR(255),
    IN p_Time TIME,
    IN p_Status TINYINT(1),
    IN p_IsActive TINYINT(1),
    IN p_CreatedBy BIGINT,
    IN p_UpdatedBy BIGINT,
    IN p_CampusId INT
)
BEGIN
    IF p_CampusId IS NULL AND p_RouteId IS NOT NULL THEN
        SELECT CampusId INTO p_CampusId FROM TransportRoutes WHERE RouteId = p_RouteId LIMIT 1;
    END IF;

    UPDATE `PickupPoints`
    SET 
        `RouteId` = COALESCE(p_RouteId, `RouteId`),
        `StopName` = COALESCE(p_StopName, `StopName`),
        `PickupPointName` = COALESCE(p_StopName, `PickupPointName`, `StopName`),
        `StopAddress` = p_StopAddress,
        `Landmark` = p_StopAddress,
        `StopOrder` = COALESCE(p_StopOrder, `StopOrder`),
        `SequenceNo` = COALESCE(p_StopOrder, `SequenceNo`),
        `PickupTime` = COALESCE(p_PickupTime, `PickupTime`),
        `DropTime` = COALESCE(p_DropTime, `DropTime`),
        `DistanceFromSchool` = COALESCE(p_DistanceFromSchool, `DistanceFromSchool`),
        `DistanceFromStart` = COALESCE(p_DistanceFromSchool, `DistanceFromStart`),
        `DistanceKm` = COALESCE(p_DistanceFromSchool, `DistanceKm`),
        `MonthlyFee` = COALESCE(p_MonthlyFee, `MonthlyFee`),
        `Description` = COALESCE(p_Description, `Description`),
        `Status` = COALESCE(p_Status, `Status`),
        `IsActive` = COALESCE(p_IsActive, `IsActive`),
        `CampusId` = COALESCE(p_CampusId, `CampusId`),
        `UpdatedBy` = p_UpdatedBy,
        `UpdatedAt` = NOW()
    WHERE `PickupPointId` = p_Id AND `IsDeleted` = 0;

    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_DeletePickupPoints`;
DELIMITER //
CREATE PROCEDURE `sp_DeletePickupPoints`(
    IN p_Id BIGINT,
    IN p_UpdatedBy BIGINT
)
BEGIN
    UPDATE `PickupPoints`
    SET `IsDeleted` = 1, `UpdatedBy` = p_UpdatedBy, `UpdatedAt` = NOW()
    WHERE `PickupPointId` = p_Id AND `IsDeleted` = 0;
    
    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetPickupPointLookup`;
DELIMITER //
CREATE PROCEDURE `sp_GetPickupPointLookup`(
    IN p_RouteId BIGINT
)
BEGIN
    SELECT 
        `PickupPointId`,
        `RouteId`,
        `StopName` AS PickupPointName,
        `StopOrder` AS SequenceNo,
        `PickupTime`,
        `DropTime`,
        `DistanceFromSchool` AS DistanceKm,
        `MonthlyFee`
    FROM `PickupPoints`
    WHERE `IsDeleted` = 0 AND `Status` = 1
      AND (p_RouteId IS NULL OR `RouteId` = p_RouteId)
    ORDER BY `StopOrder` ASC;
END //
DROP PROCEDURE IF EXISTS `sp_CheckPickupPointExists`;
DELIMITER //
CREATE PROCEDURE `sp_CheckPickupPointExists`(
    IN p_RouteId BIGINT,
    IN p_StopName VARCHAR(100),
    IN p_ExcludeId BIGINT
)
BEGIN
    SELECT COUNT(*) AS CountValue
    FROM `PickupPoints`
    WHERE `IsDeleted` = 0 AND `RouteId` = p_RouteId
      AND LOWER(`StopName`) = LOWER(p_StopName)
      AND (p_ExcludeId IS NULL OR `PickupPointId` != p_ExcludeId);
END //
DELIMITER ;

-- -----------------------------------------------------------------------------
-- 4. STORED PROCEDURES: VEHICLE MANAGEMENT
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_GetTransportVehicles`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportVehicles`(
    IN p_Search VARCHAR(100),
    IN p_VehicleType VARCHAR(50),
    IN p_Status TINYINT(1),
    IN p_CampusId INT,
    IN p_CollegeId INT
)
BEGIN
    SELECT 
        v.`VehicleId`,
        v.`CollegeId`,
        v.`VehicleNumber`,
        COALESCE(v.`VehicleRegistrationNo`, v.`VehicleNumber`) AS RegistrationNumber,
        COALESCE(v.`VehicleName`, v.`VehicleNumber`) AS VehicleName,
        v.`VehicleType`,
        v.`Make` AS Manufacturer,
        v.`Model`,
        v.`ChassisNumber`,
        v.`EngineNumber`,
        v.`GpsDeviceId`,
        v.`InsuranceNumber`,
        v.`InsuranceExpiry`,
        v.`PollutionExpiry`,
        v.`FitnessExpiry`,
        v.`Capacity`,
        v.`IsAC`,
        CASE WHEN v.`Status` = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        v.`CreatedAt`,
        v.`CampusId`,
        c.`CampusName`
    FROM `TransportVehicles` v
    LEFT JOIN `Campuses` c ON v.`CampusId` = c.`CampusId`
    WHERE v.`IsDeleted` = 0
      AND (p_CollegeId IS NULL OR p_CollegeId <= 0 OR v.`CollegeId` = p_CollegeId)
      AND (
          p_CampusId IS NULL OR p_CampusId <= 0 
          OR v.`CampusId` = p_CampusId
      )
      AND (
          p_Status IS NULL 
          OR (p_Status = 1 AND v.`Status` = 1)
          OR (p_Status = 0 AND v.`Status` = 0)
      )
      AND (
          p_VehicleType IS NULL OR p_VehicleType = '' 
          OR LOWER(v.`VehicleType`) = LOWER(p_VehicleType COLLATE utf8mb4_unicode_ci)
      )
      AND (
          p_Search IS NULL OR p_Search = ''
          OR LOWER(v.`VehicleNumber`) LIKE CONCAT('%', LOWER(p_Search COLLATE utf8mb4_unicode_ci), '%')
          OR LOWER(COALESCE(v.`VehicleRegistrationNo`, '')) LIKE CONCAT('%', LOWER(p_Search COLLATE utf8mb4_unicode_ci), '%')
          OR LOWER(COALESCE(v.`VehicleName`, '')) LIKE CONCAT('%', LOWER(p_Search COLLATE utf8mb4_unicode_ci), '%')
          OR LOWER(COALESCE(v.`VehicleType`, '')) LIKE CONCAT('%', LOWER(p_Search COLLATE utf8mb4_unicode_ci), '%')
          OR LOWER(COALESCE(v.`GpsDeviceId`, '')) LIKE CONCAT('%', LOWER(p_Search COLLATE utf8mb4_unicode_ci), '%')
      )
    ORDER BY v.`VehicleNumber` ASC;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetTransportVehiclesById`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportVehiclesById`(
    IN p_Id BIGINT
)
BEGIN
    SELECT 
        v.`VehicleId`,
        v.`VehicleNumber`,
        COALESCE(v.`VehicleRegistrationNo`, v.`VehicleNumber`) AS RegistrationNumber,
        COALESCE(v.`VehicleName`, v.`VehicleNumber`) AS VehicleName,
        v.`VehicleType`,
        v.`Make` AS Manufacturer,
        v.`Model`,
        v.`ChassisNumber`,
        v.`EngineNumber`,
        v.`GpsDeviceId`,
        v.`InsuranceNumber`,
        v.`InsuranceExpiry`,
        v.`PollutionExpiry`,
        v.`FitnessExpiry`,
        v.`Capacity`,
        v.`IsAC`,
        CASE WHEN v.`Status` = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        v.`CreatedAt`,
        v.`CampusId`,
        c.`CampusName`
    FROM `TransportVehicles` v
    LEFT JOIN `Campuses` c ON v.`CampusId` = c.`CampusId`
    WHERE v.`VehicleId` = p_Id AND v.`IsDeleted` = 0
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetTransportVehicleByIdOrNumber`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportVehicleByIdOrNumber`(
    IN p_SearchId BIGINT,
    IN p_SearchStr VARCHAR(100)
)
BEGIN
    SELECT 
        v.`VehicleId`,
        v.`VehicleNumber`,
        COALESCE(v.`VehicleRegistrationNo`, v.`VehicleNumber`) AS RegistrationNumber,
        COALESCE(v.`VehicleName`, v.`VehicleNumber`) AS VehicleName,
        v.`VehicleType`,
        v.`Make` AS Manufacturer,
        v.`Model`,
        v.`ChassisNumber`,
        v.`EngineNumber`,
        v.`GpsDeviceId`,
        v.`InsuranceNumber`,
        v.`InsuranceExpiry`,
        v.`PollutionExpiry`,
        v.`FitnessExpiry`,
        v.`Capacity`,
        v.`IsAC`,
        CASE WHEN v.`Status` = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        v.`CreatedAt`,
        v.`CampusId`,
        c.`CampusName`
    FROM `TransportVehicles` v
    LEFT JOIN `Campuses` c ON v.`CampusId` = c.`CampusId`
    WHERE v.`IsDeleted` = 0
      AND (v.`VehicleId` = p_SearchId OR LOWER(v.`VehicleNumber`) = LOWER(p_SearchStr) OR LOWER(v.`VehicleRegistrationNo`) = LOWER(p_SearchStr))
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_CreateTransportVehicles`;
DELIMITER //
CREATE PROCEDURE `sp_CreateTransportVehicles`(
    IN p_VehicleNumber VARCHAR(50),
    IN p_VehicleType VARCHAR(50),
    IN p_Capacity INT,
    IN p_IsActive TINYINT(1),
    IN p_VehicleRegistrationNo VARCHAR(50),
    IN p_MaximumCapacity INT,
    IN p_Make VARCHAR(100),
    IN p_Model VARCHAR(100),
    IN p_YearOfManufacture INT,
    IN p_ChassisNumber VARCHAR(100),
    IN p_EngineNumber VARCHAR(100),
    IN p_InsuranceExpiry DATE,
    IN p_FitnessExpiry DATE,
    IN p_PollutionExpiry DATE,
    IN p_GpsDeviceId VARCHAR(100),
    IN p_IsAC TINYINT(1),
    IN p_InsuranceNumber VARCHAR(100),
    IN p_CreatedBy BIGINT,
    IN p_UpdatedBy BIGINT,
    IN p_CampusId INT
)
BEGIN
    INSERT INTO `TransportVehicles` (
        `VehicleNumber`, `VehicleRegistrationNo`, `VehicleName`, `VehicleType`,
        `Make`, `Model`, `ChassisNumber`, `EngineNumber`, `GpsDeviceId`, `InsuranceNumber`,
        `InsuranceExpiry`, `PollutionExpiry`, `FitnessExpiry`, `Capacity`, `IsAC`,
        `Status`, `IsDeleted`, `CreatedBy`, `CreatedAt`, `CampusId`
    ) VALUES (
        p_VehicleNumber, COALESCE(p_VehicleRegistrationNo, p_VehicleNumber), p_VehicleNumber, COALESCE(p_VehicleType, 'Bus'),
        p_Make, p_Model, p_ChassisNumber, p_EngineNumber, p_GpsDeviceId, p_InsuranceNumber,
        p_InsuranceExpiry, p_PollutionExpiry, p_FitnessExpiry, COALESCE(p_Capacity, 40), COALESCE(p_IsAC, 1),
        COALESCE(p_IsActive, 1), 0, p_CreatedBy, NOW(), p_CampusId
    );
    SELECT LAST_INSERT_ID() AS VehicleId;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_UpdateTransportVehicles`;
DELIMITER //
CREATE PROCEDURE `sp_UpdateTransportVehicles`(
    IN p_Id BIGINT,
    IN p_VehicleNumber VARCHAR(50),
    IN p_VehicleType VARCHAR(50),
    IN p_Capacity INT,
    IN p_IsActive TINYINT(1),
    IN p_VehicleRegistrationNo VARCHAR(50),
    IN p_MaximumCapacity INT,
    IN p_Make VARCHAR(100),
    IN p_Model VARCHAR(100),
    IN p_YearOfManufacture INT,
    IN p_ChassisNumber VARCHAR(100),
    IN p_EngineNumber VARCHAR(100),
    IN p_InsuranceExpiry DATE,
    IN p_FitnessExpiry DATE,
    IN p_PollutionExpiry DATE,
    IN p_GpsDeviceId VARCHAR(100),
    IN p_IsAC TINYINT(1),
    IN p_InsuranceNumber VARCHAR(100),
    IN p_CreatedBy BIGINT,
    IN p_UpdatedBy BIGINT,
    IN p_CampusId INT
)
BEGIN
    DECLARE v_CollegeId INT DEFAULT NULL;

    IF p_CampusId IS NOT NULL AND p_CampusId > 0 THEN
        SET v_CollegeId = (SELECT `CollegeId` FROM `Campuses` WHERE `CampusId` = p_CampusId LIMIT 1);
    END IF;

    UPDATE `TransportVehicles`
    SET 
        `VehicleNumber` = COALESCE(p_VehicleNumber, `VehicleNumber`),
        `VehicleRegistrationNo` = COALESCE(p_VehicleRegistrationNo, `VehicleRegistrationNo`),
        `VehicleType` = COALESCE(p_VehicleType, `VehicleType`),
        `Make` = p_Make,
        `Model` = p_Model,
        `ChassisNumber` = p_ChassisNumber,
        `EngineNumber` = p_EngineNumber,
        `GpsDeviceId` = p_GpsDeviceId,
        `InsuranceNumber` = p_InsuranceNumber,
        `InsuranceExpiry` = p_InsuranceExpiry,
        `PollutionExpiry` = p_PollutionExpiry,
        `FitnessExpiry` = p_FitnessExpiry,
        `Capacity` = COALESCE(p_Capacity, `Capacity`),
        `IsAC` = COALESCE(p_IsAC, `IsAC`),
        `Status` = COALESCE(p_IsActive, `Status`),
        `CampusId` = CASE 
            WHEN p_CampusId IS NOT NULL AND p_CampusId > 0 THEN p_CampusId 
            ELSE `CampusId` 
        END,
        `CollegeId` = COALESCE(v_CollegeId, `CollegeId`),
        `UpdatedBy` = p_UpdatedBy,
        `UpdatedAt` = NOW()
    WHERE `VehicleId` = p_Id AND `IsDeleted` = 0;
    
    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_DeleteTransportVehicles`;
DELIMITER //
CREATE PROCEDURE `sp_DeleteTransportVehicles`(
    IN p_Id BIGINT,
    IN p_UpdatedBy BIGINT
)
BEGIN
    UPDATE `TransportVehicles`
    SET `IsDeleted` = 1, `UpdatedBy` = p_UpdatedBy, `UpdatedAt` = NOW()
    WHERE `VehicleId` = p_Id AND `IsDeleted` = 0;
    
    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetTransportVehicleLookup`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportVehicleLookup`()
BEGIN
    SELECT 
        `VehicleId`,
        `VehicleNumber`,
        `VehicleRegistrationNo` AS RegistrationNumber,
        `VehicleType`,
        `Capacity`,
        `IsAC`,
        `GpsDeviceId`
    FROM `TransportVehicles`
    WHERE `IsDeleted` = 0 AND `Status` = 1
    ORDER BY `VehicleNumber` ASC;
END //
DELIMITER ;


-- -----------------------------------------------------------------------------
-- 5. STORED PROCEDURES: DRIVER MANAGEMENT & STAFF SYNCHRONIZATION
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS sp_SyncTransportDriverFromStaff;
DELIMITER //
CREATE PROCEDURE sp_SyncTransportDriverFromStaff(
    IN p_StaffId INT,
    IN p_IsDriverRole TINYINT(1)
)
BEGIN
    DECLARE v_ExistingDriverId BIGINT DEFAULT NULL;
    DECLARE v_DriverName VARCHAR(200);
    DECLARE v_EmployeeId VARCHAR(50);
    DECLARE v_Mobile VARCHAR(20);
    DECLARE v_AlternateMobile VARCHAR(20);
    DECLARE v_Email VARCHAR(150);
    DECLARE v_LicenseNo VARCHAR(100);
    DECLARE v_LicenseExpiry DATE;
    DECLARE v_Experience INT;
    DECLARE v_Address VARCHAR(255);
    DECLARE v_BloodGroup VARCHAR(10);

    -- Find existing TransportDrivers profile for this StaffId
    SELECT DriverId INTO v_ExistingDriverId 
    FROM TransportDrivers 
    WHERE StaffId = p_StaffId 
    ORDER BY DriverId DESC 
    LIMIT 1;

    IF p_IsDriverRole = 1 THEN
        -- Fetch current staff details
        SELECT 
            TRIM(CONCAT(FirstName, ' ', LastName)),
            EmployeeId,
            Mobile,
            COALESCE(AlternateMobile, ''),
            COALESCE(Email, ''),
            COALESCE(DrivingLicenseNumber, ''),
            DrivingLicenseExpiryDate,
            COALESCE(DrivingExperienceYears, 5),
            COALESCE(CurrentAddress, ''),
            COALESCE(BloodGroup, '')
        INTO 
            v_DriverName,
            v_EmployeeId,
            v_Mobile,
            v_AlternateMobile,
            v_Email,
            v_LicenseNo,
            v_LicenseExpiry,
            v_Experience,
            v_Address,
            v_BloodGroup
        FROM Staff
        WHERE Id = p_StaffId
        LIMIT 1;

        -- Update Staff.IsDriver = 1
        UPDATE Staff 
        SET IsDriver = 1, UpdatedAt = UTC_TIMESTAMP() 
        WHERE Id = p_StaffId;

        IF v_ExistingDriverId IS NOT NULL THEN
            -- Reactivate and sync existing profile
            UPDATE TransportDrivers
            SET 
                DriverName = v_DriverName,
                EmployeeId = v_EmployeeId,
                MobileNo = v_Mobile,
                AlternateMobileNo = v_AlternateMobile,
                Email = v_Email,
                LicenseNo = COALESCE(NULLIF(TRIM(v_LicenseNo), ''), LicenseNo, ''),
                LicenseExpiry = COALESCE(v_LicenseExpiry, LicenseExpiry),
                Experience = COALESCE(v_Experience, Experience, 5),
                Address = COALESCE(NULLIF(TRIM(v_Address), ''), Address, ''),
                BloodGroup = COALESCE(NULLIF(TRIM(v_BloodGroup), ''), BloodGroup, ''),
                Status = 1,
                IsActive = 1,
                IsDeleted = 0,
                UpdatedAt = UTC_TIMESTAMP()
            WHERE DriverId = v_ExistingDriverId;

            -- Soft delete any older duplicates for this staff member
            UPDATE TransportDrivers
            SET IsDeleted = 1, Status = 0, IsActive = 0, UpdatedAt = UTC_TIMESTAMP()
            WHERE StaffId = p_StaffId AND DriverId <> v_ExistingDriverId;

            SELECT v_ExistingDriverId AS DriverId;
        ELSE
            -- Insert new TransportDrivers profile
            INSERT INTO TransportDrivers (
                StaffId,
                DriverName,
                EmployeeId,
                MobileNo,
                AlternateMobileNo,
                Email,
                LicenseNo,
                LicenseExpiry,
                Experience,
                Address,
                BloodGroup,
                Status,
                IsActive,
                IsDeleted,
                CreatedAt,
                UpdatedAt
            ) VALUES (
                p_StaffId,
                v_DriverName,
                v_EmployeeId,
                v_Mobile,
                v_AlternateMobile,
                v_Email,
                v_LicenseNo,
                v_LicenseExpiry,
                v_Experience,
                v_Address,
                v_BloodGroup,
                1,
                1,
                0,
                UTC_TIMESTAMP(),
                UTC_TIMESTAMP()
            );

            SELECT LAST_INSERT_ID() AS DriverId;
        END IF;
    ELSE
        -- Staff role changed away from Driver: preserve assignment history, soft-delete transport driver profile
        UPDATE Staff 
        SET IsDriver = 0, UpdatedAt = UTC_TIMESTAMP() 
        WHERE Id = p_StaffId;

        UPDATE TransportDrivers 
        SET IsDeleted = 1, Status = 0, IsActive = 0, UpdatedAt = UTC_TIMESTAMP() 
        WHERE StaffId = p_StaffId;

        SELECT 0 AS DriverId;
    END IF;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS sp_GetTransportDrivers;
DELIMITER //
CREATE PROCEDURE sp_GetTransportDrivers(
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
    INNER JOIN Users u ON s.Id = u.StaffId AND u.IsDeleted = 0
    INNER JOIN Roles r ON u.RoleId = r.RoleId AND r.RoleName = 'Driver'
    INNER JOIN TransportDrivers d ON d.DriverId = (
        SELECT MAX(d2.DriverId) 
        FROM TransportDrivers d2 
        WHERE d2.StaffId = s.Id AND d2.IsDeleted = 0
    )
    LEFT JOIN TransportVehicles v ON d.AssignedVehicleId = v.VehicleId AND v.IsDeleted = 0
    WHERE s.IsDeleted = 0
      AND (p_CampusId IS NULL OR p_CampusId <= 0 OR s.CampusId = p_CampusId OR EXISTS (SELECT 1 FROM StaffCampusAssignments sca WHERE sca.StaffId = s.Id AND sca.CampusId = p_CampusId))
      AND (p_Status IS NULL OR d.Status = p_Status)
      AND (
          p_Search IS NULL OR p_Search = '' 
          OR LOWER(COALESCE(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName)), d.DriverName)) LIKE CONCAT('%', LOWER(p_Search), '%')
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
        CASE WHEN d.Status = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        s.CampusId,
        c.CampusName
    FROM Staff s
    INNER JOIN Users u ON s.Id = u.StaffId AND u.IsDeleted = 0
    INNER JOIN Roles r ON u.RoleId = r.RoleId AND r.RoleName = 'Driver'
    INNER JOIN TransportDrivers d ON d.DriverId = (
        SELECT MAX(d2.DriverId) 
        FROM TransportDrivers d2 
        WHERE d2.StaffId = s.Id AND d2.IsDeleted = 0
    )
    LEFT JOIN TransportVehicles v ON d.AssignedVehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN Campuses c ON s.CampusId = c.CampusId
    WHERE s.IsDeleted = 0
      AND (p_CampusId IS NULL OR p_CampusId <= 0 OR s.CampusId = p_CampusId OR EXISTS (SELECT 1 FROM StaffCampusAssignments sca WHERE sca.StaffId = s.Id AND sca.CampusId = p_CampusId))
      AND (p_Status IS NULL OR d.Status = p_Status)
      AND (
          p_Search IS NULL OR p_Search = '' 
          OR LOWER(COALESCE(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName)), d.DriverName)) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.EmployeeId, d.EmployeeId)) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.DrivingLicenseNumber, d.LicenseNo)) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.Mobile, d.MobileNo)) LIKE CONCAT('%', LOWER(p_Search), '%')
      )
    ORDER BY d.DriverId ASC
    LIMIT p_PageSize OFFSET v_Offset;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS sp_GetTransportDriversById;
DELIMITER //
CREATE PROCEDURE sp_GetTransportDriversById(
    IN p_Id BIGINT
)
BEGIN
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
        CASE WHEN d.Status = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        s.CampusId,
        c.CampusName
    FROM Staff s
    INNER JOIN Users u ON s.Id = u.StaffId AND u.IsDeleted = 0
    INNER JOIN Roles r ON u.RoleId = r.RoleId AND r.RoleName = 'Driver'
    INNER JOIN TransportDrivers d ON d.DriverId = (
        SELECT MAX(d2.DriverId) 
        FROM TransportDrivers d2 
        WHERE d2.StaffId = s.Id AND d2.IsDeleted = 0
    )
    LEFT JOIN TransportVehicles v ON d.AssignedVehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN Campuses c ON s.CampusId = c.CampusId
    WHERE (d.DriverId = p_Id OR s.Id = p_Id)
      AND s.IsDeleted = 0
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetTransportDriverByIdOrNumber`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportDriverByIdOrNumber`(
    IN p_SearchId BIGINT,
    IN p_SearchStr VARCHAR(100)
)
BEGIN
    SELECT 
        `DriverId`, `DriverName`, `EmployeeId`,
        `MobileNo` AS MobileNumber, `AlternateMobileNo` AS AlternateMobileNumber,
        `Email`, `LicenseNo` AS LicenceNumber, `LicenseExpiry` AS LicenceExpiry,
        `Address`, `BloodGroup`, `EmergencyContactName`, `EmergencyContactNumber`,
        CASE WHEN `Status` = 1 THEN 'Active' ELSE 'Inactive' END AS Status
    FROM `TransportDrivers`
    WHERE `IsDeleted` = 0
      AND (`DriverId` = p_SearchId OR `StaffId` = p_SearchId OR LOWER(`LicenseNo`) = LOWER(p_SearchStr) OR LOWER(`DriverName`) = LOWER(p_SearchStr) OR LOWER(`MobileNo`) = LOWER(p_SearchStr))
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetTransportAttendantByIdOrName`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportAttendantByIdOrName`(
    IN p_SearchId BIGINT,
    IN p_SearchStr VARCHAR(100)
)
BEGIN
    SELECT 
        a.`AttendantId`, a.`EmployeeId`, a.`AttendantName`, a.`MobileNumber`,
        a.`Gender`, a.`BranchName`, a.`AlternateMobileNumber`, a.`Address`,
        a.`BloodGroup`, a.`EmergencyContactName`, a.`EmergencyContactNumber`,
        a.`AssignedVehicleId`, v.`VehicleNumber` AS AssignedVehicleNumber,
        CASE WHEN a.`Status` = 1 THEN 'Active' ELSE 'Inactive' END AS Status
    FROM `TransportAttendants` a
    LEFT JOIN `TransportVehicles` v ON a.`AssignedVehicleId` = v.`VehicleId` AND v.`IsDeleted` = 0
    WHERE a.`IsDeleted` = 0
      AND (a.`AttendantId` = p_SearchId OR LOWER(a.`AttendantName`) = LOWER(p_SearchStr) OR LOWER(a.`MobileNumber`) = LOWER(p_SearchStr))
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_CheckTransportVehicleAssigned`;
DELIMITER //
CREATE PROCEDURE `sp_CheckTransportVehicleAssigned`(
    IN p_VehicleId BIGINT,
    IN p_EffectiveFrom DATETIME,
    IN p_EffectiveTo DATETIME,
    IN p_ExcludeAssignmentId BIGINT
)
BEGIN
    SELECT COUNT(*) AS CountValue
    FROM `TransportVehicleAssignments`
    WHERE `IsDeleted` = 0 AND `Status` = 1 AND `VehicleId` = p_VehicleId
      AND (p_ExcludeAssignmentId IS NULL OR `AssignmentId` != p_ExcludeAssignmentId)
      AND (`EffectiveTo` IS NULL OR `EffectiveTo` >= p_EffectiveFrom)
      AND (p_EffectiveTo IS NULL OR `EffectiveFrom` <= p_EffectiveTo);
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_CheckTransportDriverAssigned`;
DELIMITER //
CREATE PROCEDURE `sp_CheckTransportDriverAssigned`(
    IN p_DriverId BIGINT,
    IN p_EffectiveFrom DATETIME,
    IN p_EffectiveTo DATETIME,
    IN p_ExcludeAssignmentId BIGINT
)
BEGIN
    SELECT COUNT(*) AS CountValue
    FROM `TransportVehicleAssignments`
    WHERE `IsDeleted` = 0 AND `Status` = 1 AND `DriverId` = p_DriverId
      AND (p_ExcludeAssignmentId IS NULL OR `AssignmentId` != p_ExcludeAssignmentId)
      AND (`EffectiveTo` IS NULL OR `EffectiveTo` >= p_EffectiveFrom)
      AND (p_EffectiveTo IS NULL OR `EffectiveFrom` <= p_EffectiveTo);
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetStudentTransportAssignments`;
DELIMITER //
CREATE PROCEDURE `sp_GetStudentTransportAssignments`(
    IN p_AdmissionNo VARCHAR(50),
    IN p_RouteId BIGINT,
    IN p_PickupPointId BIGINT,
    IN p_VehicleAssignmentId BIGINT,
    IN p_TransportType VARCHAR(20),
    IN p_Status TINYINT(1),
    IN p_Search VARCHAR(100),
    IN p_CampusId INT,
    IN p_CollegeId INT
)
BEGIN
    SELECT 
        s.StudentTransportAssignmentId AS AssignmentId,
        s.StudentId,
        COALESCE(NULLIF(TRIM(s.AdmissionNo), ''), st.AdmissionNo) AS AdmissionNo,
        st.StudentName,
        s.RouteId,
        r.RouteName,
        s.PickupPointId,
        COALESCE(p.StopName, p.PickupPointName) AS PickupPointName,
        p.MonthlyFee,
        COALESCE(NULLIF(s.VehicleAssignmentId, 0), va.AssignmentId, 0) AS VehicleAssignmentId,
        va.VehicleId,
        v.VehicleNumber,
        COALESCE(CONCAT(TRIM(s_drv.FirstName), ' ', TRIM(s_drv.LastName)), drv.DriverName) AS DriverName,
        COALESCE(s.EffectiveFrom, CAST(s.StartDate AS DATETIME), s.CreatedAt) AS EffectiveFrom,
        COALESCE(s.EffectiveTo, CAST(s.EndDate AS DATETIME)) AS EffectiveTo,
        s.TransportType,
        s.Status,
        CASE WHEN s.Status = 1 THEN 'Active' ELSE 'Inactive' END AS StatusText,
        s.Remarks,
        s.CollegeId,
        s.CampusId,
        s.CreatedBy,
        s.UpdatedBy,
        s.CreatedAt,
        s.UpdatedAt
    FROM `StudentTransportAssignments` s
    LEFT JOIN `Students` st ON st.`IsActive` = 1 AND st.`StudentId` = COALESCE(
        NULLIF(s.`StudentId`, 0),
        (SELECT s2.`StudentId`
         FROM `Students` s2
         WHERE s2.`AdmissionNo` = (s.`AdmissionNo` COLLATE utf8mb4_unicode_ci)
           AND s2.`IsActive` = 1
           AND (s.`CampusId` IS NULL OR s2.`CampusId` = s.`CampusId`)
         ORDER BY s2.`StudentId` DESC
         LIMIT 1)
    )
    LEFT JOIN `TransportRoutes` r ON s.`RouteId` = r.`RouteId`
    LEFT JOIN `PickupPoints` p ON s.`PickupPointId` = p.`PickupPointId`
    LEFT JOIN `TransportVehicleAssignments` va ON va.`AssignmentId` = COALESCE(
        NULLIF(s.`VehicleAssignmentId`, 0),
        (SELECT tva2.`AssignmentId`
         FROM `TransportVehicleAssignments` tva2
         WHERE tva2.`RouteId` = s.`RouteId`
           AND tva2.`IsDeleted` = 0
           AND tva2.`Status` = 1
         ORDER BY tva2.`AssignmentId` DESC
         LIMIT 1)
    )
    LEFT JOIN `TransportVehicles` v ON va.`VehicleId` = v.`VehicleId` AND v.`IsDeleted` = 0
    LEFT JOIN `TransportDrivers` drv ON va.`DriverId` = drv.`DriverId` AND drv.`IsDeleted` = 0
    LEFT JOIN `Staff` s_drv ON (drv.`StaffId` = s_drv.`Id` OR va.`DriverId` = s_drv.`Id`) AND s_drv.`IsDeleted` = 0
    WHERE s.`IsDeleted` = 0
      AND (p_CollegeId IS NULL OR p_CollegeId <= 0 OR s.`CollegeId` = p_CollegeId)
      AND (p_CampusId IS NULL OR p_CampusId <= 0 OR s.`CampusId` = p_CampusId)
      AND (p_AdmissionNo IS NULL OR p_AdmissionNo = '' OR COALESCE(NULLIF(TRIM(s.`AdmissionNo`), ''), st.`AdmissionNo`) = (p_AdmissionNo COLLATE utf8mb4_unicode_ci))
      AND (p_RouteId IS NULL OR p_RouteId <= 0 OR s.`RouteId` = p_RouteId)
      AND (p_PickupPointId IS NULL OR p_PickupPointId <= 0 OR s.`PickupPointId` = p_PickupPointId)
      AND (p_VehicleAssignmentId IS NULL OR p_VehicleAssignmentId <= 0 OR COALESCE(NULLIF(s.`VehicleAssignmentId`, 0), va.`AssignmentId`) = p_VehicleAssignmentId)
      AND (p_TransportType IS NULL OR p_TransportType = '' OR s.`TransportType` = (p_TransportType COLLATE utf8mb4_unicode_ci))
      AND (p_Status IS NULL OR s.`Status` = p_Status)
      AND (p_Search IS NULL OR p_Search = ''
           OR LOWER(COALESCE(s.`AdmissionNo`, st.`AdmissionNo`, '')) LIKE CONCAT('%', LOWER(p_Search COLLATE utf8mb4_unicode_ci), '%')
           OR LOWER(COALESCE(st.`StudentName`, '')) LIKE CONCAT('%', LOWER(p_Search COLLATE utf8mb4_unicode_ci), '%')
           OR LOWER(COALESCE(r.`RouteName`, '')) LIKE CONCAT('%', LOWER(p_Search COLLATE utf8mb4_unicode_ci), '%')
           OR LOWER(COALESCE(p.`StopName`, p.`PickupPointName`, '')) LIKE CONCAT('%', LOWER(p_Search COLLATE utf8mb4_unicode_ci), '%')
           OR LOWER(COALESCE(v.`VehicleNumber`, '')) LIKE CONCAT('%', LOWER(p_Search COLLATE utf8mb4_unicode_ci), '%'))
    ORDER BY COALESCE(s.`EffectiveFrom`, CAST(s.`StartDate` AS DATETIME), s.`CreatedAt`) DESC, s.`StudentTransportAssignmentId` DESC;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetStudentTransportAssignmentById`;
DELIMITER //
CREATE PROCEDURE `sp_GetStudentTransportAssignmentById`(
    IN p_Id BIGINT,
    IN p_CollegeId INT
)
BEGIN
    SELECT 
        s.StudentTransportAssignmentId AS AssignmentId,
        s.StudentId,
        COALESCE(NULLIF(TRIM(s.AdmissionNo), ''), st.AdmissionNo) AS AdmissionNo,
        st.StudentName,
        s.RouteId,
        r.RouteName,
        s.PickupPointId,
        COALESCE(p.StopName, p.PickupPointName) AS PickupPointName,
        p.MonthlyFee,
        COALESCE(NULLIF(s.VehicleAssignmentId, 0), va.AssignmentId, 0) AS VehicleAssignmentId,
        va.VehicleId,
        v.VehicleNumber,
        COALESCE(CONCAT(TRIM(s_drv.FirstName), ' ', TRIM(s_drv.LastName)), drv.DriverName) AS DriverName,
        COALESCE(s.EffectiveFrom, CAST(s.StartDate AS DATETIME), s.CreatedAt) AS EffectiveFrom,
        COALESCE(s.EffectiveTo, CAST(s.EndDate AS DATETIME)) AS EffectiveTo,
        s.TransportType,
        s.Status,
        CASE WHEN s.Status = 1 THEN 'Active' ELSE 'Inactive' END AS StatusText,
        s.Remarks,
        s.CollegeId,
        s.CampusId,
        s.CreatedBy,
        s.UpdatedBy,
        s.CreatedAt,
        s.UpdatedAt
    FROM `StudentTransportAssignments` s
    LEFT JOIN `Students` st ON st.`IsActive` = 1 AND st.`StudentId` = COALESCE(
        NULLIF(s.`StudentId`, 0),
        (SELECT s2.`StudentId`
         FROM `Students` s2
         WHERE s2.`AdmissionNo` = (s.`AdmissionNo` COLLATE utf8mb4_unicode_ci)
           AND s2.`IsActive` = 1
           AND (s.`CampusId` IS NULL OR s2.`CampusId` = s.`CampusId`)
         ORDER BY s2.`StudentId` DESC
         LIMIT 1)
    )
    LEFT JOIN `TransportRoutes` r ON s.`RouteId` = r.`RouteId`
    LEFT JOIN `PickupPoints` p ON s.`PickupPointId` = p.`PickupPointId`
    LEFT JOIN `TransportVehicleAssignments` va ON va.`AssignmentId` = COALESCE(
        NULLIF(s.`VehicleAssignmentId`, 0),
        (SELECT tva2.`AssignmentId`
         FROM `TransportVehicleAssignments` tva2
         WHERE tva2.`RouteId` = s.`RouteId`
           AND tva2.`IsDeleted` = 0
           AND tva2.`Status` = 1
         ORDER BY tva2.`AssignmentId` DESC
         LIMIT 1)
    )
    LEFT JOIN `TransportVehicles` v ON va.`VehicleId` = v.`VehicleId` AND v.`IsDeleted` = 0
    LEFT JOIN `TransportDrivers` drv ON va.`DriverId` = drv.`DriverId` AND drv.`IsDeleted` = 0
    LEFT JOIN `Staff` s_drv ON (drv.`StaffId` = s_drv.`Id` OR va.`DriverId` = s_drv.`Id`) AND s_drv.`IsDeleted` = 0
    WHERE s.`StudentTransportAssignmentId` = p_Id
      AND s.`IsDeleted` = 0
      AND (p_CollegeId IS NULL OR p_CollegeId <= 0 OR s.`CollegeId` = p_CollegeId)
    LIMIT 1;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_CreateStudentTransportAssignments`;
DELIMITER //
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
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_UpdateStudentTransportAssignments`;
DELIMITER //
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
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_DeleteStudentTransportAssignments`;
DELIMITER //
CREATE PROCEDURE `sp_DeleteStudentTransportAssignments`(
    IN p_Id BIGINT,
    IN p_UpdatedBy BIGINT,
    IN p_CollegeId INT
)
BEGIN
    UPDATE `StudentTransportAssignments`
    SET `IsDeleted` = 1, `Status` = 0, `IsActive` = 0, `UpdatedBy` = p_UpdatedBy, `UpdatedAt` = NOW()
    WHERE `StudentTransportAssignmentId` = p_Id AND `IsDeleted` = 0
      AND (p_CollegeId IS NULL OR p_CollegeId <= 0 OR `CollegeId` = p_CollegeId);

    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_CheckStudentTransportOverlapping`;
DELIMITER //
CREATE PROCEDURE `sp_CheckStudentTransportOverlapping`(
    IN p_AdmissionNo VARCHAR(50),
    IN p_EffectiveFrom DATETIME,
    IN p_EffectiveTo DATETIME,
    IN p_ExcludeAssignmentId BIGINT,
    IN p_CollegeId INT
)
BEGIN
    SELECT COUNT(*) AS CountValue
    FROM `StudentTransportAssignments`
    WHERE `IsDeleted` = 0 AND `Status` = 1 AND `AdmissionNo` = (p_AdmissionNo COLLATE utf8mb4_unicode_ci)
      AND (p_CollegeId IS NULL OR p_CollegeId <= 0 OR `CollegeId` = p_CollegeId)
      AND (p_ExcludeAssignmentId IS NULL OR `StudentTransportAssignmentId` != p_ExcludeAssignmentId)
      AND (COALESCE(`EffectiveTo`, CAST(`EndDate` AS DATETIME)) IS NULL OR COALESCE(`EffectiveTo`, CAST(`EndDate` AS DATETIME)) >= p_EffectiveFrom)
      AND (p_EffectiveTo IS NULL OR COALESCE(`EffectiveFrom`, CAST(`StartDate` AS DATETIME), `CreatedAt`) <= p_EffectiveTo);
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetStudentTransportAssignmentLookup`;
DELIMITER //
CREATE PROCEDURE `sp_GetStudentTransportAssignmentLookup`(
    IN p_CampusId INT,
    IN p_CollegeId INT
)
BEGIN
    SELECT 
        `StudentTransportAssignmentId` AS AssignmentId,
        `AdmissionNo`
    FROM `StudentTransportAssignments`
    WHERE `IsDeleted` = 0 AND `Status` = 1
      AND (p_CollegeId IS NULL OR p_CollegeId <= 0 OR `CollegeId` = p_CollegeId)
      AND (p_CampusId IS NULL OR p_CampusId <= 0 OR `CampusId` = p_CampusId)
    ORDER BY `AdmissionNo` ASC;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetVehicleMaintenanceLookup`;
DELIMITER //
CREATE PROCEDURE `sp_GetVehicleMaintenanceLookup`()
BEGIN
    SELECT 
        `MaintenanceId`,
        `ServiceType`
    FROM `VehicleMaintenances`
    WHERE `IsDeleted` = 0 AND `Status` = 1
    ORDER BY `MaintenanceId` DESC;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetTransportOperationDetails`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportOperationDetails`(
    IN p_AssignmentId BIGINT
)
BEGIN
    SELECT 
        a.AssignmentId,
        a.VehicleId,
        v.VehicleNumber,
        v.VehicleRegistrationNo AS RegistrationNumber,
        v.Capacity,
        a.RouteId,
        r.RouteName,
        r.Distance AS TotalRouteDistanceKm,
        d.DriverId,
        d.DriverName,
        d.MobileNo AS DriverMobile,
        a.AttendantId,
        COALESCE(att.AttendantName, 'Unassigned') AS AttendantName,
        COALESCE(att.MobileNumber, 'N/A') AS AttendantMobile,
        COALESCE(a.MorningTripTime, '07:00 AM') AS MorningTripTime,
        COALESCE(a.EveningTripTime, '03:45 PM') AS EveningTripTime,
        a.EffectiveFrom,
        CASE WHEN a.Status = 1 THEN 'Completed' ELSE 'Inactive' END AS Status,
        (SELECT COUNT(*) FROM StudentTransportAssignments sta WHERE sta.VehicleAssignmentId = a.AssignmentId AND sta.IsDeleted = 0) AS AssignedStudentsCount,
        (SELECT COUNT(*) FROM StudentTransportAssignments sta WHERE sta.VehicleAssignmentId = a.AssignmentId AND sta.IsDeleted = 0) AS TotalStudents,
        (SELECT COUNT(*) FROM PickupPoints pp WHERE pp.RouteId = a.RouteId AND pp.IsDeleted = 0) AS PickupPointsCount
    FROM TransportVehicleAssignments a
    LEFT JOIN TransportVehicles v ON a.VehicleId = v.VehicleId
    LEFT JOIN TransportDrivers d ON a.DriverId = d.DriverId
    LEFT JOIN TransportAttendants att ON a.AttendantId = att.AttendantId
    LEFT JOIN TransportRoutes r ON a.RouteId = r.RouteId
    WHERE a.AssignmentId = p_AssignmentId AND a.IsDeleted = 0
    LIMIT 1;

    -- Stops sequence
    SELECT 
        pp.PickupPointId AS StepNo,
        pp.StopName,
        COALESCE(pp.DistanceFromSchool, pp.DistanceFromStart, pp.DistanceKm, 0.00) AS DistanceKm,
        TIME_FORMAT(pp.PickupTime, '%h:%i %p') AS ScheduledTime,
        'Active Stop' AS BoardingAlightingInfo,
        pp.Status AS IsActive,
        'Stop' AS `Type`
    FROM PickupPoints pp
    JOIN TransportVehicleAssignments a ON pp.RouteId = a.RouteId
    WHERE a.AssignmentId = p_AssignmentId AND pp.IsDeleted = 0
    ORDER BY pp.PickupPointId ASC;

    -- Students list
    SELECT 
        sta.StudentId,
        sta.AdmissionNo,
        COALESCE(st.StudentName, 'Student') AS StudentName,
        'Class 1-A' AS ClassSec,
        'Male' AS Gender,
        COALESCE(pp.StopName, 'Campus Stop') AS PickupPointName,
        COALESCE(a.MorningTripTime, '07:00 AM') AS MorningPickupTime,
        COALESCE(a.EveningTripTime, '03:45 PM') AS EveningDropTime,
        'Guardian' AS ParentName,
        '9876543210' AS ParentMobile
    FROM StudentTransportAssignments sta
    JOIN TransportVehicleAssignments a ON sta.VehicleAssignmentId = a.AssignmentId
    LEFT JOIN Students st ON sta.AdmissionNo = st.AdmissionNo
    LEFT JOIN PickupPoints pp ON sta.PickupPointId = pp.PickupPointId
    WHERE a.AssignmentId = p_AssignmentId AND sta.IsDeleted = 0
    ORDER BY st.StudentName ASC;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetStudentTransportDetails`;
DELIMITER //
CREATE PROCEDURE `sp_GetStudentTransportDetails`(
    IN p_StudentId BIGINT
)
BEGIN
    SELECT 
        s.StudentId,
        s.StudentName,
        'Intermediate 2nd Year - MPC' AS AcademicLevel,
        s.AdmissionNo,
        'Non-Residential' AS StudentType,
        0 AS IsHosteller,
        1 AS HasTransportAccess,
        'Student is assigned to campus transport facilities.' AS Message,
        1 AS RfidBoarded,
        'Boarded (07:22 AM via RFID)' AS RfidBoardingStatus,
        '6 Mins' AS EtaMinutes,
        r.RouteCode AS RouteNumber,
        r.RouteName,
        COALESCE(pp.StopName, pp.PickupPointName) AS PickupStop,
        TIME_FORMAT(pp.PickupTime, '%h:%i %p') AS MorningPickupTime,
        TIME_FORMAT(pp.DropTime, '%h:%i %p') AS EveningDropTime,
        v.VehicleNumber AS BusNumber,
        v.VehicleRegistrationNo AS RegistrationNumber,
        COALESCE(CONCAT(TRIM(s_drv.FirstName), ' ', TRIM(s_drv.LastName)), d.DriverName) AS DriverName,
        COALESCE(s_drv.Mobile, d.MobileNo) AS DriverPhone,
        COALESCE(CONCAT(TRIM(s_att.FirstName), ' ', TRIM(s_att.LastName)), att.AttendantName) AS AttendantName,
        COALESCE(s_att.Mobile, att.MobileNumber) AS AttendantPhone,
        'Live GPS Active' AS GpsStatus
    FROM Students s
    JOIN StudentTransportAssignments sta ON (s.StudentId = sta.StudentId OR (s.AdmissionNo = sta.AdmissionNo COLLATE utf8mb4_unicode_ci AND (sta.CampusId IS NULL OR sta.CampusId = s.CampusId))) AND sta.IsDeleted = 0 AND sta.Status = 1
    JOIN TransportRoutes r ON sta.RouteId = r.RouteId AND r.IsDeleted = 0
    LEFT JOIN PickupPoints pp ON sta.PickupPointId = pp.PickupPointId AND pp.IsDeleted = 0
    LEFT JOIN TransportVehicleAssignments tva ON tva.AssignmentId = COALESCE(
        NULLIF(sta.VehicleAssignmentId, 0),
        (SELECT tva2.AssignmentId
         FROM TransportVehicleAssignments tva2
         WHERE tva2.RouteId = sta.RouteId AND tva2.IsDeleted = 0 AND tva2.Status = 1
         ORDER BY tva2.AssignmentId DESC
         LIMIT 1)
    ) AND tva.IsDeleted = 0
    LEFT JOIN TransportVehicles v ON tva.VehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN TransportDrivers d ON tva.DriverId = d.DriverId AND d.IsDeleted = 0
    LEFT JOIN Staff s_drv ON (d.StaffId = s_drv.Id OR tva.DriverId = s_drv.Id) AND s_drv.IsDeleted = 0
    LEFT JOIN TransportAttendants att ON tva.AttendantId = att.AttendantId AND att.IsDeleted = 0
    LEFT JOIN Staff s_att ON (att.StaffId = s_att.Id OR tva.AttendantId = s_att.Id) AND s_att.IsDeleted = 0
    WHERE s.StudentId = p_StudentId AND s.IsActive = 1
    LIMIT 1;
END //
DELIMITER ;

SET FOREIGN_KEY_CHECKS = 1;
SET SQL_SAFE_UPDATES = 1;

-- =============================================================================
-- SCRIPT COMPLETE
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 13. ADDITIONAL CANONICAL STORED PROCEDURES (VALIDATION & SELF-SERVICE)
-- -----------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_CheckTransportRouteCodeExists`;
DELIMITER //
CREATE PROCEDURE `sp_CheckTransportRouteCodeExists`(
    IN p_RouteCode VARCHAR(50),
    IN p_ExcludeId BIGINT
)
BEGIN
    SELECT COUNT(*) 
    FROM TransportRoutes 
    WHERE RouteCode = p_RouteCode 
      AND IsDeleted = 0 
      AND (p_ExcludeId IS NULL OR RouteId != p_ExcludeId);
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_CheckTransportRouteNameExists`;
DELIMITER //
CREATE PROCEDURE `sp_CheckTransportRouteNameExists`(
    IN p_RouteName VARCHAR(150),
    IN p_ExcludeId BIGINT
)
BEGIN
    SELECT COUNT(*) 
    FROM TransportRoutes 
    WHERE RouteName = p_RouteName 
      AND IsDeleted = 0 
      AND (p_ExcludeId IS NULL OR RouteId != p_ExcludeId);
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_CheckPickupPointSequenceExists`;
DELIMITER //
CREATE PROCEDURE `sp_CheckPickupPointSequenceExists`(
    IN p_RouteId BIGINT,
    IN p_SequenceNo INT,
    IN p_ExcludeId BIGINT
)
BEGIN
    SELECT COUNT(*) 
    FROM PickupPoints 
    WHERE RouteId = p_RouteId 
      AND StopOrder = p_SequenceNo 
      AND IsDeleted = 0 
      AND (p_ExcludeId IS NULL OR PickupPointId != p_ExcludeId);
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetDriverSettings`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverSettings`(
    IN p_StaffId INT
)
BEGIN
    -- 1. Profile information from Staff
    SELECT 
        s.Id AS StaffId,
        CONCAT(s.FirstName, CASE WHEN s.LastName IS NOT NULL AND s.LastName != '' THEN CONCAT(' ', s.LastName) ELSE '' END) AS FullName,
        s.EmployeeId,
        COALESCE(d.DepartmentName, 'Not available') AS Department,
        COALESCE(des.Name, s.Designation, 'Driver') AS Designation,
        s.Mobile,
        COALESCE(s.Email, '') AS PersonalEmail,
        COALESCE(s.CurrentAddress, '') AS Address
    FROM Staff s
    LEFT JOIN Departments d ON s.DepartmentId = d.DepartmentId
    LEFT JOIN Designations des ON s.DesignationId = des.Id
    WHERE s.Id = p_StaffId AND s.IsDeleted = 0
    LIMIT 1;

    -- 2. Preferences from DriverPreferences
    SELECT 
        COALESCE(p.EmailAttendanceAlerts, 1) AS EmailAttendanceAlerts,
        COALESCE(p.SmsUrgentAlerts, 0) AS SmsUrgentAlerts,
        COALESCE(p.TripReminders, 1) AS TripReminders,
        COALESCE(p.AutoLogoutMinutes, 30) AS AutoLogoutMinutes
    FROM DriverPreferences p
    WHERE p.StaffId = p_StaffId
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
    UPDATE Staff
    SET FirstName = p_FirstName,
        LastName = p_LastName,
        Mobile = p_Mobile,
        Email = p_Email,
        CurrentAddress = p_Address,
        UpdatedAt = CURRENT_TIMESTAMP
    WHERE Id = p_StaffId AND IsDeleted = 0;
    
    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_SaveDriverPreferences`;
DELIMITER //
CREATE PROCEDURE `sp_SaveDriverPreferences`(
    IN p_StaffId INT,
    IN p_EmailAttendanceAlerts BOOLEAN,
    IN p_SmsUrgentAlerts BOOLEAN,
    IN p_TripReminders BOOLEAN,
    IN p_AutoLogoutMinutes INT
)
BEGIN
    INSERT INTO DriverPreferences (
        StaffId, EmailAttendanceAlerts, SmsUrgentAlerts, TripReminders, AutoLogoutMinutes, CreatedAtUtc, UpdatedAtUtc
    ) VALUES (
        p_StaffId, p_EmailAttendanceAlerts, p_SmsUrgentAlerts, p_TripReminders, p_AutoLogoutMinutes, UTC_TIMESTAMP(), UTC_TIMESTAMP()
    )
    ON DUPLICATE KEY UPDATE
        EmailAttendanceAlerts = VALUES(EmailAttendanceAlerts),
        SmsUrgentAlerts = VALUES(SmsUrgentAlerts),
        TripReminders = VALUES(TripReminders),
        AutoLogoutMinutes = VALUES(AutoLogoutMinutes),
        UpdatedAtUtc = UTC_TIMESTAMP();

    SELECT 1 AS Success;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetDriverNotifications`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverNotifications`(
    IN p_StaffId INT
)
BEGIN
    SELECT 
        NotificationId,
        StaffId,
        Title,
        Message,
        COALESCE(Type, 'General') AS NotificationType,
        ReadTime,
        CreatedTime
    FROM TransportDriverNotifications
    WHERE StaffId = p_StaffId
    ORDER BY CreatedTime DESC;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_MarkDriverNotificationsRead`;
DELIMITER //
CREATE PROCEDURE `sp_MarkDriverNotificationsRead`(
    IN p_StaffId INT
)
BEGIN
    UPDATE TransportDriverNotifications
    SET ReadTime = UTC_TIMESTAMP()
    WHERE StaffId = p_StaffId AND ReadTime IS NULL;
    
    SELECT ROW_COUNT() AS AffectedRows;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetDriverDashboardData`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverDashboardData`(
    IN p_StaffId INT
)
BEGIN
    DECLARE v_DriverId BIGINT;
    SELECT DriverId INTO v_DriverId FROM TransportDrivers WHERE StaffId = p_StaffId AND IsDeleted = 0 LIMIT 1;
    
    IF v_DriverId IS NULL THEN
        SELECT DriverId INTO v_DriverId FROM TransportDrivers WHERE DriverId = p_StaffId AND IsDeleted = 0 LIMIT 1;
    END IF;

    SELECT 
        tva.AssignmentId,
        v.VehicleId,
        v.VehicleNumber,
        v.VehicleRegistrationNo AS RegistrationNumber,
        v.VehicleType,
        v.Capacity,
        tva.EffectiveFrom AS AssignedDate,
        r.RouteId,
        r.RouteName,
        r.RouteCode,
        r.StartLocation,
        r.EndLocation,
        att.AttendantId,
        att.AttendantName,
        att.MobileNumber AS ContactNumber
    FROM TransportVehicleAssignments tva
    JOIN TransportVehicles v ON tva.VehicleId = v.VehicleId AND v.IsDeleted = 0
    JOIN TransportRoutes r ON tva.RouteId = r.RouteId AND r.IsDeleted = 0
    LEFT JOIN TransportAttendants att ON tva.AttendantId = att.AttendantId AND att.IsDeleted = 0
    WHERE tva.DriverId = v_DriverId 
      AND tva.Status = 1 
      AND tva.IsDeleted = 0
      AND tva.EffectiveFrom <= CURRENT_TIMESTAMP 
      AND (tva.EffectiveTo IS NULL OR tva.EffectiveTo >= CURRENT_TIMESTAMP)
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
    WHERE DriverId = v_DriverId AND Status = 1 AND IsDeleted = 0
      AND EffectiveFrom <= CURRENT_TIMESTAMP AND (EffectiveTo IS NULL OR EffectiveTo >= CURRENT_TIMESTAMP)
    ORDER BY AssignmentId DESC LIMIT 1;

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
        p.StopName,
        p.PickupTime,
        p.DropTime,
        p.StopOrder,
        p.DistanceFromSchool AS DistanceKm
    FROM PickupPoints p
    WHERE p.RouteId = v_RouteId AND p.IsDeleted = 0
    ORDER BY p.StopOrder ASC, p.PickupPointId ASC;
END //
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_GetDriverProfile`;
DELIMITER //
CREATE PROCEDURE `sp_GetDriverProfile`(
    IN p_StaffId INT
)
BEGIN
    SELECT 
        d.DriverId,
        COALESCE(d.StaffId, s.Id) AS StaffId,
        COALESCE(s.EmployeeId, d.EmployeeId) AS EmployeeId,
        COALESCE(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName)), d.DriverName) AS DriverName,
        COALESCE(s.DrivingLicenseNumber, d.LicenseNo) AS LicenseNumber,
        DATE_FORMAT(COALESCE(s.DrivingLicenseExpiryDate, d.LicenseExpiry), '%Y-%m-%d') AS LicenseExpiryDate,
        COALESCE(s.DrivingExperienceYears, d.Experience, 5) AS ExperienceYears,
        d.EmergencyContactNumber,
        COALESCE(s.BloodGroup, d.BloodGroup) AS BloodGroup,
        d.Status AS IsActive,
        COALESCE(s.CurrentAddress, d.Address) AS Address,
        COALESCE(s.Mobile, d.MobileNo) AS Mobile
    FROM TransportDrivers d
    LEFT JOIN Staff s ON d.StaffId = s.Id AND s.IsDeleted = 0
    WHERE (d.StaffId = p_StaffId OR d.DriverId = p_StaffId) AND d.IsDeleted = 0
    LIMIT 1;
END //
DELIMITER ;


-- =============================================================================
-- Migration Script: 27_Transport_Attendant_Staff_Sync_SPs.sql
-- Description: Automatic Staff -> Transport Attendant synchronization, idempotent backfill,
--              and campus-isolated attendant querying.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PROCEDURE: sp_SyncTransportAttendantFromStaff
-- -----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_SyncTransportAttendantFromStaff`;
DELIMITER //
CREATE PROCEDURE `sp_SyncTransportAttendantFromStaff`(
    IN p_StaffId INT,
    IN p_IsAttendantRole TINYINT(1)
)
BEGIN
    DECLARE v_ExistingAttendantId BIGINT DEFAULT NULL;
    DECLARE v_AttendantName VARCHAR(200);
    DECLARE v_EmployeeId VARCHAR(50);
    DECLARE v_Mobile VARCHAR(20);
    DECLARE v_AlternateMobile VARCHAR(20);
    DECLARE v_Gender VARCHAR(20);
    DECLARE v_Address VARCHAR(255);
    DECLARE v_BloodGroup VARCHAR(10);
    DECLARE v_CampusId INT;
    DECLARE v_CampusName VARCHAR(100);

    -- Find existing TransportAttendants profile for this StaffId
    SELECT AttendantId INTO v_ExistingAttendantId 
    FROM TransportAttendants 
    WHERE StaffId = p_StaffId 
    ORDER BY AttendantId DESC 
    LIMIT 1;

    -- If not found by StaffId, try matching by EmployeeId
    IF v_ExistingAttendantId IS NULL THEN
        SELECT a.AttendantId INTO v_ExistingAttendantId
        FROM TransportAttendants a
        INNER JOIN Staff s ON s.Id = p_StaffId
        WHERE a.EmployeeId = s.EmployeeId
        ORDER BY a.AttendantId DESC
        LIMIT 1;
    END IF;

    IF p_IsAttendantRole = 1 THEN
        -- Fetch current staff details
        SELECT 
            TRIM(CONCAT(FirstName, ' ', LastName)),
            EmployeeId,
            Mobile,
            COALESCE(AlternateMobile, ''),
            COALESCE(Gender, 'Female'),
            COALESCE(CurrentAddress, ''),
            COALESCE(BloodGroup, ''),
            CampusId
        INTO 
            v_AttendantName,
            v_EmployeeId,
            v_Mobile,
            v_AlternateMobile,
            v_Gender,
            v_Address,
            v_BloodGroup,
            v_CampusId
        FROM Staff
        WHERE Id = p_StaffId
        LIMIT 1;

        -- Resolve Campus Name
        SELECT CampusName INTO v_CampusName
        FROM Campuses
        WHERE CampusId = v_CampusId
        LIMIT 1;

        IF v_ExistingAttendantId IS NOT NULL THEN
            -- Reactivate and sync existing profile
            UPDATE TransportAttendants
            SET 
                StaffId = p_StaffId,
                AttendantName = v_AttendantName,
                EmployeeId = v_EmployeeId,
                MobileNumber = v_Mobile,
                AlternateMobileNumber = v_AlternateMobile,
                Gender = COALESCE(v_Gender, Gender, 'Female'),
                BranchName = COALESCE(v_CampusName, BranchName),
                Address = COALESCE(NULLIF(TRIM(v_Address), ''), Address, ''),
                BloodGroup = COALESCE(NULLIF(TRIM(v_BloodGroup), ''), BloodGroup, ''),
                Status = 1,
                IsActive = 1,
                IsDeleted = 0,
                UpdatedAt = UTC_TIMESTAMP()
            WHERE AttendantId = v_ExistingAttendantId;

            -- Soft delete any older duplicates for this staff member
            UPDATE TransportAttendants
            SET IsDeleted = 1, Status = 0, IsActive = 0, UpdatedAt = UTC_TIMESTAMP()
            WHERE StaffId = p_StaffId AND AttendantId <> v_ExistingAttendantId;

            SELECT v_ExistingAttendantId AS AttendantId;
        ELSE
            -- Insert new TransportAttendants profile
            INSERT INTO TransportAttendants (
                StaffId,
                EmployeeId,
                AttendantName,
                MobileNumber,
                AlternateMobileNumber,
                Gender,
                BranchName,
                Address,
                BloodGroup,
                Status,
                IsActive,
                IsDeleted,
                CreatedAt,
                UpdatedAt
            ) VALUES (
                p_StaffId,
                v_EmployeeId,
                v_AttendantName,
                v_Mobile,
                v_AlternateMobile,
                v_Gender,
                COALESCE(v_CampusName, 'Main Campus (HQ)'),
                v_Address,
                v_BloodGroup,
                1,
                1,
                0,
                UTC_TIMESTAMP(),
                UTC_TIMESTAMP()
            );

            SELECT LAST_INSERT_ID() AS AttendantId;
        END IF;
    ELSE
        -- Staff role changed away from Attendant: preserve assignment history, soft-delete transport attendant profile
        UPDATE TransportAttendants 
        SET IsDeleted = 1, Status = 0, IsActive = 0, UpdatedAt = UTC_TIMESTAMP() 
        WHERE StaffId = p_StaffId;

        SELECT 0 AS AttendantId;
    END IF;
END //
DELIMITER ;

-- -----------------------------------------------------------------------------
-- 2. PROCEDURE: sp_GetTransportAttendants
-- -----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_GetTransportAttendants`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportAttendants`(
    IN p_Search VARCHAR(100),
    IN p_Status TINYINT,
    IN p_CampusId INT
)
BEGIN
    -- Return eligible Attendant staff members linked to TransportAttendants
    SELECT 
        a.AttendantId,
        s.Id AS StaffId,
        COALESCE(s.EmployeeId, a.EmployeeId) AS EmployeeId,
        COALESCE(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName)), a.AttendantName) AS AttendantName,
        COALESCE(s.Mobile, a.MobileNumber) AS MobileNumber,
        COALESCE(s.AlternateMobile, a.AlternateMobileNumber) AS AlternateMobileNumber,
        COALESCE(s.Gender, a.Gender, 'Female') AS Gender,
        COALESCE(c.CampusName, a.BranchName) AS BranchName,
        COALESCE(s.CurrentAddress, a.Address) AS Address,
        COALESCE(s.BloodGroup, a.BloodGroup) AS BloodGroup,
        a.EmergencyContactName,
        a.EmergencyContactNumber,
        a.AssignedVehicleId,
        v.VehicleNumber AS AssignedVehicleNumber,
        CASE WHEN a.Status = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        COALESCE(s.CampusId, 1) AS CampusId,
        COALESCE(c.CampusName, a.BranchName, 'Main Campus (HQ)') AS CampusName,
        a.CreatedAt
    FROM Staff s
    INNER JOIN Users u ON s.Id = u.StaffId AND (u.IsActive = 1 OR u.IsActive IS NULL)
    INNER JOIN Roles r ON u.RoleId = r.RoleId AND r.RoleName IN ('Attendant', 'Bus Attendant')
    INNER JOIN TransportAttendants a ON a.AttendantId = (
        SELECT MAX(a2.AttendantId) 
        FROM TransportAttendants a2 
        WHERE (a2.StaffId = s.Id OR (a2.StaffId IS NULL AND a2.EmployeeId = s.EmployeeId)) AND a2.IsDeleted = 0
    )
    LEFT JOIN TransportVehicles v ON a.AssignedVehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN Campuses c ON s.CampusId = c.CampusId
    WHERE s.IsDeleted = 0
      AND (p_CampusId IS NULL OR p_CampusId <= 0 OR s.CampusId = p_CampusId OR EXISTS (SELECT 1 FROM StaffCampusAssignments sca WHERE sca.StaffId = s.Id AND sca.CampusId = p_CampusId))
      AND (p_Status IS NULL OR a.Status = p_Status)
      AND (
          p_Search IS NULL OR p_Search = '' 
          OR LOWER(COALESCE(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName)), a.AttendantName)) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.EmployeeId, a.EmployeeId)) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(COALESCE(s.Mobile, a.MobileNumber)) LIKE CONCAT('%', LOWER(p_Search), '%')
      )

    UNION ALL

    -- Include any legacy attendants created directly without StaffId
    SELECT 
        a.AttendantId,
        a.StaffId,
        a.EmployeeId,
        a.AttendantName,
        a.MobileNumber,
        a.AlternateMobileNumber,
        COALESCE(a.Gender, 'Female') AS Gender,
        a.BranchName,
        a.Address,
        a.BloodGroup,
        a.EmergencyContactName,
        a.EmergencyContactNumber,
        a.AssignedVehicleId,
        v.VehicleNumber AS AssignedVehicleNumber,
        CASE WHEN a.Status = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        COALESCE(c.CampusId, 1) AS CampusId,
        COALESCE(c.CampusName, a.BranchName, 'Main Campus (HQ)') AS CampusName,
        a.CreatedAt
    FROM TransportAttendants a
    LEFT JOIN TransportVehicles v ON a.AssignedVehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN Campuses c ON a.BranchName = c.CampusName
    WHERE a.IsDeleted = 0 
      AND a.StaffId IS NULL
      AND NOT EXISTS (
          SELECT 1 FROM Staff s2 
          INNER JOIN Users u2 ON s2.Id = u2.StaffId AND (u2.IsActive = 1 OR u2.IsActive IS NULL)
          INNER JOIN Roles r2 ON u2.RoleId = r2.RoleId AND r2.RoleName IN ('Attendant', 'Bus Attendant')
          WHERE s2.EmployeeId = a.EmployeeId
      )
      AND (p_CampusId IS NULL OR p_CampusId <= 0 OR c.CampusId = p_CampusId)
      AND (p_Status IS NULL OR a.Status = p_Status)
      AND (
          p_Search IS NULL OR p_Search = '' 
          OR LOWER(a.AttendantName) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(a.EmployeeId) LIKE CONCAT('%', LOWER(p_Search), '%')
          OR LOWER(a.MobileNumber) LIKE CONCAT('%', LOWER(p_Search), '%')
      )
    ORDER BY AttendantId ASC;
END //
DELIMITER ;

-- -----------------------------------------------------------------------------
-- 3. PROCEDURE: sp_GetTransportAttendantById
-- -----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_GetTransportAttendantById`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportAttendantById`(
    IN p_Id BIGINT
)
BEGIN
    SELECT 
        a.AttendantId,
        COALESCE(a.StaffId, s.Id) AS StaffId,
        COALESCE(s.EmployeeId, a.EmployeeId) AS EmployeeId,
        COALESCE(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName)), a.AttendantName) AS AttendantName,
        COALESCE(s.Mobile, a.MobileNumber) AS MobileNumber,
        COALESCE(s.AlternateMobile, a.AlternateMobileNumber) AS AlternateMobileNumber,
        COALESCE(s.Gender, a.Gender, 'Female') AS Gender,
        COALESCE(c.CampusName, a.BranchName) AS BranchName,
        COALESCE(s.CurrentAddress, a.Address) AS Address,
        COALESCE(s.BloodGroup, a.BloodGroup) AS BloodGroup,
        a.EmergencyContactName,
        a.EmergencyContactNumber,
        a.AssignedVehicleId,
        v.VehicleNumber AS AssignedVehicleNumber,
        CASE WHEN a.Status = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        COALESCE(s.CampusId, c.CampusId, 1) AS CampusId,
        COALESCE(c.CampusName, a.BranchName, 'Main Campus (HQ)') AS CampusName,
        a.CreatedAt
    FROM TransportAttendants a
    LEFT JOIN Staff s ON (a.StaffId = s.Id OR a.EmployeeId = s.EmployeeId) AND s.IsDeleted = 0
    LEFT JOIN TransportVehicles v ON a.AssignedVehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN Campuses c ON COALESCE(s.CampusId, 1) = c.CampusId
    WHERE (a.AttendantId = p_Id OR a.StaffId = p_Id OR s.Id = p_Id)
      AND a.IsDeleted = 0
    ORDER BY a.AttendantId DESC
    LIMIT 1;
END //
DELIMITER ;

-- -----------------------------------------------------------------------------
-- 4. PROCEDURE: sp_GetTransportAttendantByIdOrName
-- -----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_GetTransportAttendantByIdOrName`;
DELIMITER //
CREATE PROCEDURE `sp_GetTransportAttendantByIdOrName`(
    IN p_SearchId BIGINT,
    IN p_SearchStr VARCHAR(100)
)
BEGIN
    SELECT 
        a.AttendantId,
        COALESCE(a.StaffId, s.Id) AS StaffId,
        COALESCE(s.EmployeeId, a.EmployeeId) AS EmployeeId,
        COALESCE(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName)), a.AttendantName) AS AttendantName,
        COALESCE(s.Mobile, a.MobileNumber) AS MobileNumber,
        COALESCE(s.AlternateMobile, a.AlternateMobileNumber) AS AlternateMobileNumber,
        COALESCE(s.Gender, a.Gender, 'Female') AS Gender,
        COALESCE(c.CampusName, a.BranchName) AS BranchName,
        COALESCE(s.CurrentAddress, a.Address) AS Address,
        COALESCE(s.BloodGroup, a.BloodGroup) AS BloodGroup,
        a.EmergencyContactName,
        a.EmergencyContactNumber,
        a.AssignedVehicleId,
        v.VehicleNumber AS AssignedVehicleNumber,
        CASE WHEN a.Status = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        COALESCE(s.CampusId, c.CampusId, 1) AS CampusId,
        COALESCE(c.CampusName, a.BranchName, 'Main Campus (HQ)') AS CampusName,
        a.CreatedAt
    FROM TransportAttendants a
    LEFT JOIN Staff s ON (a.StaffId = s.Id OR a.EmployeeId = s.EmployeeId) AND s.IsDeleted = 0
    LEFT JOIN TransportVehicles v ON a.AssignedVehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN Campuses c ON COALESCE(s.CampusId, 1) = c.CampusId
    WHERE a.IsDeleted = 0
      AND (
          a.AttendantId = p_SearchId 
          OR a.StaffId = p_SearchId 
          OR s.Id = p_SearchId 
          OR LOWER(a.AttendantName) = LOWER(p_SearchStr) 
          OR LOWER(s.EmployeeId) = LOWER(p_SearchStr)
          OR LOWER(a.EmployeeId) = LOWER(p_SearchStr)
          OR LOWER(a.MobileNumber) = LOWER(p_SearchStr)
      )
    ORDER BY a.AttendantId DESC
    LIMIT 1;
END //
DELIMITER ;


-- =============================================================================
-- Migration 28: Transport Driver Staff Synchronization and Listing SPs (Canonical)
-- =============================================================================

DELIMITER //

DROP PROCEDURE IF EXISTS `sp_SyncTransportDriverFromStaff`//
CREATE PROCEDURE `sp_SyncTransportDriverFromStaff`(
    IN p_StaffId INT,
    IN p_IsDriverRole TINYINT(1)
)
BEGIN
    DECLARE v_ExistingDriverId BIGINT DEFAULT NULL;
    DECLARE v_DriverName VARCHAR(200);
    DECLARE v_EmployeeId VARCHAR(50);
    DECLARE v_Mobile VARCHAR(20);
    DECLARE v_AlternateMobile VARCHAR(20);
    DECLARE v_Email VARCHAR(150);
    DECLARE v_LicenseNo VARCHAR(100);
    DECLARE v_LicenseExpiry DATE;
    DECLARE v_Experience INT;
    DECLARE v_Address VARCHAR(255);
    DECLARE v_BloodGroup VARCHAR(10);
    DECLARE v_AssignedVehicleId BIGINT DEFAULT NULL;

    -- Fetch current staff details
    SELECT 
        TRIM(CONCAT(COALESCE(FirstName, ''), ' ', COALESCE(LastName, ''))),
        EmployeeId,
        Mobile,
        NULLIF(TRIM(AlternateMobile), ''),
        NULLIF(TRIM(Email), ''),
        NULLIF(TRIM(DrivingLicenseNumber), ''),
        DrivingLicenseExpiryDate,
        COALESCE(DrivingExperienceYears, 0),
        NULLIF(TRIM(CurrentAddress), ''),
        NULLIF(TRIM(BloodGroup), '')
    INTO 
        v_DriverName,
        v_EmployeeId,
        v_Mobile,
        v_AlternateMobile,
        v_Email,
        v_LicenseNo,
        v_LicenseExpiry,
        v_Experience,
        v_Address,
        v_BloodGroup
    FROM Staff
    WHERE Id = p_StaffId
    LIMIT 1;

    -- Find existing TransportDrivers profile by StaffId OR EmployeeId
    SELECT DriverId, AssignedVehicleId 
    INTO v_ExistingDriverId, v_AssignedVehicleId
    FROM TransportDrivers 
    WHERE (StaffId = p_StaffId OR (EmployeeId = v_EmployeeId AND v_EmployeeId IS NOT NULL AND v_EmployeeId <> ''))
    ORDER BY (StaffId = p_StaffId) DESC, DriverId DESC 
    LIMIT 1;

    IF p_IsDriverRole = 1 THEN
        -- Mark Staff.IsDriver = 1
        UPDATE Staff 
        SET IsDriver = 1, UpdatedAt = UTC_TIMESTAMP() 
        WHERE Id = p_StaffId;

        IF v_ExistingDriverId IS NOT NULL THEN
            -- Reactivate and sync existing record
            UPDATE TransportDrivers
            SET 
                StaffId = p_StaffId,
                DriverName = v_DriverName,
                EmployeeId = v_EmployeeId,
                MobileNo = v_Mobile,
                AlternateMobileNo = COALESCE(v_AlternateMobile, AlternateMobileNo),
                Email = COALESCE(v_Email, Email),
                LicenseNo = COALESCE(v_LicenseNo, LicenseNo),
                LicenseExpiry = COALESCE(v_LicenseExpiry, LicenseExpiry),
                Experience = COALESCE(v_Experience, Experience, 0),
                Address = COALESCE(v_Address, Address),
                BloodGroup = COALESCE(v_BloodGroup, BloodGroup),
                Status = 1,
                IsActive = 1,
                IsDeleted = 0,
                UpdatedAt = UTC_TIMESTAMP()
            WHERE DriverId = v_ExistingDriverId;

            -- Deduplicate: soft delete any older duplicates for this staff member
            UPDATE TransportDrivers
            SET IsDeleted = 1, Status = 0, IsActive = 0, UpdatedAt = UTC_TIMESTAMP()
            WHERE (StaffId = p_StaffId OR (EmployeeId = v_EmployeeId AND v_EmployeeId IS NOT NULL AND v_EmployeeId <> '')) AND DriverId <> v_ExistingDriverId;

            SELECT v_ExistingDriverId AS DriverId;
        ELSE
            -- Insert new TransportDrivers profile
            INSERT INTO TransportDrivers (
                StaffId, DriverName, EmployeeId, MobileNo, AlternateMobileNo, Email,
                LicenseNo, LicenseExpiry, Address, BloodGroup, EmergencyContactName,
                EmergencyContactNumber, Experience, Status, IsActive, IsDeleted, CreatedAt
            ) VALUES (
                p_StaffId, v_DriverName, v_EmployeeId, v_Mobile, v_AlternateMobile, v_Email,
                v_LicenseNo, v_LicenseExpiry, v_Address, v_BloodGroup, '',
                '', v_Experience, 1, 1, 0, UTC_TIMESTAMP()
            );

            SELECT LAST_INSERT_ID() AS DriverId;
        END IF;

    ELSE
        -- Staff is no longer active driver
        UPDATE Staff 
        SET IsDriver = 0, UpdatedAt = UTC_TIMESTAMP() 
        WHERE Id = p_StaffId;

        IF v_ExistingDriverId IS NOT NULL THEN
            -- Check for vehicle assignments before changing status or deleting
            IF v_AssignedVehicleId IS NOT NULL AND v_AssignedVehicleId > 0 THEN
                -- Do NOT delete or deactivate assigned driver automatically
                UPDATE TransportDrivers 
                SET StaffId = p_StaffId, UpdatedAt = UTC_TIMESTAMP() 
                WHERE DriverId = v_ExistingDriverId;
            ELSEIF EXISTS (
                SELECT 1 FROM TransportVehicleAssignments 
                WHERE DriverId = v_ExistingDriverId AND IsDeleted = 0 AND (Status = 'Active' OR Status = 1)
            ) THEN
                -- Do NOT delete or deactivate assigned driver automatically
                UPDATE TransportDrivers 
                SET StaffId = p_StaffId, UpdatedAt = UTC_TIMESTAMP() 
                WHERE DriverId = v_ExistingDriverId;
            ELSE
                -- Safely deactivate unassigned driver
                UPDATE TransportDrivers
                SET Status = 0, IsActive = 0, UpdatedAt = UTC_TIMESTAMP()
                WHERE DriverId = v_ExistingDriverId;
            END IF;
        END IF;

        SELECT 0 AS DriverId;
    END IF;
END//

DROP PROCEDURE IF EXISTS `sp_GetTransportDrivers`//
CREATE PROCEDURE `sp_GetTransportDrivers`(
    IN p_Search VARCHAR(100),
    IN p_Status TINYINT,
    IN p_CampusId INT,
    IN p_PageNumber INT,
    IN p_PageSize INT
)
BEGIN
    DECLARE v_PageNumber INT;
    DECLARE v_PageSize INT;
    DECLARE v_Offset INT;

    SET v_PageNumber = COALESCE(p_PageNumber, 1);
    IF v_PageNumber < 1 THEN SET v_PageNumber = 1; END IF;

    SET v_PageSize = COALESCE(p_PageSize, 20);
    IF v_PageSize < 1 THEN SET v_PageSize = 20; END IF;

    SET v_Offset = (v_PageNumber - 1) * v_PageSize;

    -- Result Set 1: TotalCount
    SELECT COUNT(*) AS TotalCount
    FROM (
        SELECT 
            COALESCE(d.DriverId, s.Id) AS DriverId,
            s.Id AS StaffId,
            COALESCE(s.EmployeeId, d.EmployeeId) AS EmployeeId,
            COALESCE(CONCAT(TRIM(s.FirstName), ' ', TRIM(s.LastName)), d.DriverName) AS DriverName,
            COALESCE(s.Mobile, d.MobileNo) AS MobileNumber,
            COALESCE(s.DrivingLicenseNumber, d.LicenseNo) AS LicenseNumber,
            COALESCE(s.CampusId, 1) AS CampusId,
            s.Id AS CampusCheckStaffId,
            COALESCE(d.Status, 1) AS Status
        FROM Staff s
        LEFT JOIN TransportDrivers d ON (d.StaffId = s.Id OR (d.EmployeeId = s.EmployeeId AND d.EmployeeId IS NOT NULL AND d.EmployeeId <> '')) AND d.IsDeleted = 0
        LEFT JOIN Departments dept ON s.DepartmentId = dept.DepartmentId
        LEFT JOIN Designations desig ON s.DesignationId = desig.Id
        LEFT JOIN Users u ON s.Id = u.StaffId AND (u.IsActive = 1 OR u.IsActive IS NULL)
        LEFT JOIN Roles r ON u.RoleId = r.RoleId
        WHERE s.IsDeleted = 0
          AND (s.Status = 'Active' OR (s.Status IS NULL AND COALESCE(d.Status, 1) = 1))
          AND (
              s.IsDriver = 1
              OR d.DriverId IS NOT NULL
              OR LOWER(COALESCE(desig.Name, s.Designation, '')) LIKE '%driver%'
              OR (LOWER(COALESCE(dept.DepartmentName, '')) LIKE '%transport%' AND LOWER(COALESCE(desig.Name, s.Designation, '')) LIKE '%driver%')
              OR r.RoleName = 'Driver'
          )
          AND (
              (r.RoleName IS NULL OR r.RoleName <> 'Transport Manager' OR s.IsDriver = 1)
              AND LOWER(COALESCE(desig.Name, s.Designation, '')) NOT LIKE '%transport manager%'
          )

        UNION ALL

        SELECT 
            d.DriverId,
            d.StaffId,
            d.EmployeeId,
            d.DriverName,
            d.MobileNo AS MobileNumber,
            d.LicenseNo AS LicenseNumber,
            1 AS CampusId,
            NULL AS CampusCheckStaffId,
            COALESCE(d.Status, 1) AS Status
        FROM TransportDrivers d
        WHERE d.IsDeleted = 0
          AND (d.StaffId IS NULL OR NOT EXISTS (SELECT 1 FROM Staff s2 WHERE s2.Id = d.StaffId AND s2.IsDeleted = 0))
          AND (d.EmployeeId IS NULL OR d.EmployeeId = '' OR NOT EXISTS (SELECT 1 FROM Staff s3 WHERE s3.EmployeeId = d.EmployeeId AND s3.IsDeleted = 0))
    ) drv
    WHERE (
        p_CampusId IS NULL OR p_CampusId <= 0 
        OR drv.CampusId = p_CampusId 
        OR (drv.CampusCheckStaffId IS NOT NULL AND EXISTS (
            SELECT 1 FROM StaffCampusAssignments sca 
            WHERE sca.StaffId = drv.CampusCheckStaffId AND sca.CampusId = p_CampusId AND (sca.IsActive = 1 OR sca.IsActive IS NULL)
        ))
    )
    AND (
        p_Status IS NULL 
        OR (p_Status = 1 AND drv.Status = 1) 
        OR (p_Status = 0 AND drv.Status = 0)
    )
    AND (
        p_Search IS NULL OR p_Search = ''
        OR LOWER(COALESCE(drv.DriverName, '')) LIKE CONCAT('%', LOWER(p_Search), '%')
        OR LOWER(COALESCE(drv.EmployeeId, '')) LIKE CONCAT('%', LOWER(p_Search), '%')
        OR LOWER(COALESCE(drv.LicenseNumber, '')) LIKE CONCAT('%', LOWER(p_Search), '%')
        OR LOWER(COALESCE(drv.MobileNumber, '')) LIKE CONCAT('%', LOWER(p_Search), '%')
    );

    -- Result Set 2: Paged Items
    SELECT 
        drv.Id,
        drv.DriverId,
        drv.StaffId,
        drv.EmployeeId,
        drv.DriverName,
        drv.MobileNumber,
        drv.AlternateMobileNumber,
        drv.Email,
        drv.LicenseNumber,
        drv.LicenseExpiryDate,
        drv.Address,
        drv.BloodGroup,
        drv.EmergencyContactName,
        drv.EmergencyContactNumber,
        drv.ExperienceYears,
        drv.AssignedVehicleId,
        v.VehicleNumber AS AssignedVehicleNumber,
        CASE WHEN drv.Status = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        drv.CreatedAt,
        drv.CampusId,
        c.CampusName
    FROM (
        SELECT 
            COALESCE(d.DriverId, s.Id) AS Id,
            COALESCE(d.DriverId, s.Id) AS DriverId,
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
            COALESCE(s.DrivingExperienceYears, d.Experience, 0) AS ExperienceYears,
            d.AssignedVehicleId,
            d.CreatedAt,
            COALESCE(s.CampusId, 1) AS CampusId,
            s.Id AS CampusCheckStaffId,
            COALESCE(d.Status, 1) AS Status
        FROM Staff s
        LEFT JOIN TransportDrivers d ON (d.StaffId = s.Id OR (d.EmployeeId = s.EmployeeId AND d.EmployeeId IS NOT NULL AND d.EmployeeId <> '')) AND d.IsDeleted = 0
        LEFT JOIN Departments dept ON s.DepartmentId = dept.DepartmentId
        LEFT JOIN Designations desig ON s.DesignationId = desig.Id
        LEFT JOIN Users u ON s.Id = u.StaffId AND (u.IsActive = 1 OR u.IsActive IS NULL)
        LEFT JOIN Roles r ON u.RoleId = r.RoleId
        WHERE s.IsDeleted = 0
          AND (s.Status = 'Active' OR (s.Status IS NULL AND COALESCE(d.Status, 1) = 1))
          AND (
              s.IsDriver = 1
              OR d.DriverId IS NOT NULL
              OR LOWER(COALESCE(desig.Name, s.Designation, '')) LIKE '%driver%'
              OR (LOWER(COALESCE(dept.DepartmentName, '')) LIKE '%transport%' AND LOWER(COALESCE(desig.Name, s.Designation, '')) LIKE '%driver%')
              OR r.RoleName = 'Driver'
          )
          AND (
              (r.RoleName IS NULL OR r.RoleName <> 'Transport Manager' OR s.IsDriver = 1)
              AND LOWER(COALESCE(desig.Name, s.Designation, '')) NOT LIKE '%transport manager%'
          )

        UNION ALL

        SELECT 
            d.DriverId AS Id,
            d.DriverId,
            d.StaffId,
            d.EmployeeId,
            d.DriverName,
            d.MobileNo AS MobileNumber,
            d.AlternateMobileNo AS AlternateMobileNumber,
            d.Email,
            d.LicenseNo AS LicenseNumber,
            DATE_FORMAT(d.LicenseExpiry, '%Y-%m-%d') AS LicenseExpiryDate,
            d.Address,
            d.BloodGroup,
            d.EmergencyContactName,
            d.EmergencyContactNumber,
            COALESCE(d.Experience, 0) AS ExperienceYears,
            d.AssignedVehicleId,
            d.CreatedAt,
            1 AS CampusId,
            NULL AS CampusCheckStaffId,
            COALESCE(d.Status, 1) AS Status
        FROM TransportDrivers d
        WHERE d.IsDeleted = 0
          AND (d.StaffId IS NULL OR NOT EXISTS (SELECT 1 FROM Staff s2 WHERE s2.Id = d.StaffId AND s2.IsDeleted = 0))
          AND (d.EmployeeId IS NULL OR d.EmployeeId = '' OR NOT EXISTS (SELECT 1 FROM Staff s3 WHERE s3.EmployeeId = d.EmployeeId AND s3.IsDeleted = 0))
    ) drv
    LEFT JOIN TransportVehicles v ON drv.AssignedVehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN Campuses c ON drv.CampusId = c.CampusId
    WHERE (
        p_CampusId IS NULL OR p_CampusId <= 0 
        OR drv.CampusId = p_CampusId 
        OR (drv.CampusCheckStaffId IS NOT NULL AND EXISTS (
            SELECT 1 FROM StaffCampusAssignments sca 
            WHERE sca.StaffId = drv.CampusCheckStaffId AND sca.CampusId = p_CampusId AND (sca.IsActive = 1 OR sca.IsActive IS NULL)
        ))
    )
    AND (
        p_Status IS NULL 
        OR (p_Status = 1 AND drv.Status = 1) 
        OR (p_Status = 0 AND drv.Status = 0)
    )
    AND (
        p_Search IS NULL OR p_Search = ''
        OR LOWER(COALESCE(drv.DriverName, '')) LIKE CONCAT('%', LOWER(p_Search), '%')
        OR LOWER(COALESCE(drv.EmployeeId, '')) LIKE CONCAT('%', LOWER(p_Search), '%')
        OR LOWER(COALESCE(drv.LicenseNumber, '')) LIKE CONCAT('%', LOWER(p_Search), '%')
        OR LOWER(COALESCE(drv.MobileNumber, '')) LIKE CONCAT('%', LOWER(p_Search), '%')
    )
    ORDER BY drv.DriverId ASC
    LIMIT v_PageSize OFFSET v_Offset;
END//

DROP PROCEDURE IF EXISTS `sp_GetTransportDriversById`//
CREATE PROCEDURE `sp_GetTransportDriversById`(
    IN p_Id BIGINT
)
BEGIN
    SELECT 
        drv.Id,
        drv.DriverId,
        drv.StaffId,
        drv.EmployeeId,
        drv.DriverName,
        drv.MobileNumber,
        drv.AlternateMobileNumber,
        drv.Email,
        drv.LicenseNumber,
        drv.LicenseExpiryDate,
        drv.Address,
        drv.BloodGroup,
        drv.EmergencyContactName,
        drv.EmergencyContactNumber,
        drv.ExperienceYears,
        drv.AssignedVehicleId,
        v.VehicleNumber AS AssignedVehicleNumber,
        CASE WHEN drv.Status = 1 THEN 'Active' ELSE 'Inactive' END AS Status,
        drv.CreatedAt,
        drv.CampusId,
        c.CampusName
    FROM (
        SELECT 
            COALESCE(d.DriverId, s.Id) AS Id,
            COALESCE(d.DriverId, s.Id) AS DriverId,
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
            COALESCE(s.DrivingExperienceYears, d.Experience, 0) AS ExperienceYears,
            d.AssignedVehicleId,
            d.CreatedAt,
            COALESCE(s.CampusId, 1) AS CampusId,
            COALESCE(d.Status, 1) AS Status
        FROM Staff s
        LEFT JOIN TransportDrivers d ON (d.StaffId = s.Id OR (d.EmployeeId = s.EmployeeId AND d.EmployeeId IS NOT NULL AND d.EmployeeId <> '')) AND d.IsDeleted = 0
        WHERE s.IsDeleted = 0 AND (s.Id = p_Id OR d.DriverId = p_Id)

        UNION ALL

        SELECT 
            d.DriverId AS Id,
            d.DriverId,
            d.StaffId,
            d.EmployeeId,
            d.DriverName,
            d.MobileNo AS MobileNumber,
            d.AlternateMobileNo AS AlternateMobileNumber,
            d.Email,
            d.LicenseNo AS LicenseNumber,
            DATE_FORMAT(d.LicenseExpiry, '%Y-%m-%d') AS LicenseExpiryDate,
            d.Address,
            d.BloodGroup,
            d.EmergencyContactName,
            d.EmergencyContactNumber,
            COALESCE(d.Experience, 0) AS ExperienceYears,
            d.AssignedVehicleId,
            d.CreatedAt,
            1 AS CampusId,
            COALESCE(d.Status, 1) AS Status
        FROM TransportDrivers d
        WHERE d.IsDeleted = 0 AND d.DriverId = p_Id
          AND (d.StaffId IS NULL OR NOT EXISTS (SELECT 1 FROM Staff s2 WHERE s2.Id = d.StaffId AND s2.IsDeleted = 0))
    ) drv
    LEFT JOIN TransportVehicles v ON drv.AssignedVehicleId = v.VehicleId AND v.IsDeleted = 0
    LEFT JOIN Campuses c ON drv.CampusId = c.CampusId
    LIMIT 1;
END//

DELIMITER ;
