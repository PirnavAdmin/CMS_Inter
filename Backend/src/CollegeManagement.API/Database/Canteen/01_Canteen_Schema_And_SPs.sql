-- ==============================================================================
-- 01_Canteen_Schema_And_SPs.sql
-- Unified Canteen Management Schema, Stored Procedures, Roles & Permissions
-- Target Database: CollegeManagement (CMS Unified MySQL Database)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- PART 1: CANTEEN CORE TABLES (All prefixed with Canteen* to avoid collisions)
-- ------------------------------------------------------------------------------

-- 1. CanteenOutlets
CREATE TABLE IF NOT EXISTS `CanteenOutlets` (
    `OutletId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `Code` VARCHAR(20) NOT NULL,
    `Name` VARCHAR(100) NOT NULL,
    `Location` VARCHAR(200) NULL,
    `OpenTime` VARCHAR(10) NOT NULL DEFAULT '08:00',
    `CloseTime` VARCHAR(10) NOT NULL DEFAULT '16:30',
    `FssaiLicenseNo` VARCHAR(50) NULL,
    `FssaiValidTill` DATE NULL,
    `ContactNumber` VARCHAR(20) NULL,
    `Status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `IsOrderAcceptanceEnabled` TINYINT(1) NOT NULL DEFAULT 1,
    `WorkingDays` TEXT NULL,
    `AdminContactJson` TEXT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_canteen_outlet_campus_code` (`CampusId`, `Code`),
    INDEX `idx_canteen_outlets_tenant` (`CollegeId`, `CampusId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. CanteenOutletSettings
CREATE TABLE IF NOT EXISTS `CanteenOutletSettings` (
    `SettingId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `OutletId` INT NOT NULL,
    `AutoExpireUnpaidMinutes` INT NOT NULL DEFAULT 10,
    `PickupHoldMinutes` INT NOT NULL DEFAULT 30,
    `CancellationPolicy` VARCHAR(50) NOT NULL DEFAULT 'UntilAccepted',
    `AllowUpi` TINYINT(1) NOT NULL DEFAULT 1,
    `AllowCards` TINYINT(1) NOT NULL DEFAULT 1,
    `AllowWallet` TINYINT(1) NOT NULL DEFAULT 1,
    `AllowCash` TINYINT(1) NOT NULL DEFAULT 1,
    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_canteen_outlet_settings` (`OutletId`),
    CONSTRAINT `fk_canteen_outlet_settings` FOREIGN KEY (`OutletId`) REFERENCES `CanteenOutlets` (`OutletId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. CanteenStaffAssignments (Links CMS Users to Canteen Outlets)
CREATE TABLE IF NOT EXISTS `CanteenStaffAssignments` (
    `AssignmentId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `UserId` INT NOT NULL,
    `OutletId` INT NOT NULL,
    `Role` VARCHAR(50) NOT NULL DEFAULT 'Cashier',
    `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
    `AssignedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_canteen_staff_user` (`UserId`),
    INDEX `idx_canteen_staff_outlet` (`OutletId`),
    INDEX `idx_canteen_staff_tenant` (`CollegeId`, `CampusId`),
    CONSTRAINT `fk_canteen_staff_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE CASCADE,
    CONSTRAINT `fk_canteen_staff_outlet` FOREIGN KEY (`OutletId`) REFERENCES `CanteenOutlets` (`OutletId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. CanteenCategories
CREATE TABLE IF NOT EXISTS `CanteenCategories` (
    `CategoryId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `Name` VARCHAR(100) NOT NULL,
    `Description` TEXT NULL,
    `DisplayOrder` INT NOT NULL DEFAULT 1,
    `Status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_canteen_campus_cat_name` (`CampusId`, `Name`),
    INDEX `idx_canteen_cat_tenant` (`CollegeId`, `CampusId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. CanteenMenuItems
CREATE TABLE IF NOT EXISTS `CanteenMenuItems` (
    `MenuItemId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `OutletId` INT NOT NULL,
    `CategoryId` INT NOT NULL,
    `Code` VARCHAR(30) NOT NULL,
    `Name` VARCHAR(150) NOT NULL,
    `Description` TEXT NULL,
    `FoodType` VARCHAR(20) NOT NULL DEFAULT 'Veg',
    `Price` DECIMAL(10,2) NOT NULL,
    `DiscountPercent` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    `DailyCapacity` INT NOT NULL DEFAULT 100,
    `RemainingCapacity` INT NOT NULL DEFAULT 100,
    `ExtraCapacityToday` INT NOT NULL DEFAULT 0,
    `LastResetDate` DATE NULL,
    `Availability` VARCHAR(20) NOT NULL DEFAULT 'Available',
    `Status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `PublicationStatus` VARCHAR(20) NOT NULL DEFAULT 'Published',
    `ServingSize` VARCHAR(50) NULL,
    `Calories` VARCHAR(50) NULL,
    `ImageUrl` LONGTEXT NULL,
    `AllergensJson` TEXT NULL,
    `WorkingDaysJson` TEXT NULL,
    `StartTime` VARCHAR(10) NULL,
    `EndTime` VARCHAR(10) NULL,
    `HistoricalOrderCount` INT NOT NULL DEFAULT 0,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_canteen_campus_menu_code` (`CampusId`, `Code`),
    INDEX `idx_canteen_menu_tenant` (`CollegeId`, `CampusId`),
    CONSTRAINT `fk_canteen_menu_outlet` FOREIGN KEY (`OutletId`) REFERENCES `CanteenOutlets` (`OutletId`),
    CONSTRAINT `fk_canteen_menu_category` FOREIGN KEY (`CategoryId`) REFERENCES `CanteenCategories` (`CategoryId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. CanteenMenuItemVariants & CanteenMenuItemAddons
CREATE TABLE IF NOT EXISTS `CanteenMenuItemVariants` (
    `VariantId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `MenuItemId` INT NOT NULL,
    `Name` VARCHAR(100) NOT NULL,
    `Price` DECIMAL(10,2) NOT NULL,
    CONSTRAINT `fk_canteen_variant_menu` FOREIGN KEY (`MenuItemId`) REFERENCES `CanteenMenuItems` (`MenuItemId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenMenuItemAddons` (
    `AddonId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `MenuItemId` INT NOT NULL,
    `Name` VARCHAR(100) NOT NULL,
    `Price` DECIMAL(10,2) NOT NULL,
    CONSTRAINT `fk_canteen_addon_menu` FOREIGN KEY (`MenuItemId`) REFERENCES `CanteenMenuItems` (`MenuItemId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. CanteenSlots
CREATE TABLE IF NOT EXISTS `CanteenSlots` (
    `SlotId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `OutletId` INT NOT NULL,
    `Session` VARCHAR(30) NOT NULL DEFAULT 'Lunch',
    `Date` DATE NOT NULL,
    `StartTime` VARCHAR(20) NOT NULL,
    `EndTime` VARCHAR(20) NOT NULL,
    `MaxCapacity` INT NOT NULL DEFAULT 50,
    `BookedOrders` INT NOT NULL DEFAULT 0,
    `Status` VARCHAR(30) NOT NULL DEFAULT 'Open',
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT `fk_canteen_slot_outlet` FOREIGN KEY (`OutletId`) REFERENCES `CanteenOutlets` (`OutletId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. CanteenOrders, OrderItems, OrderTimelines & PaymentTransactions
CREATE TABLE IF NOT EXISTS `CanteenOrders` (
    `OrderId` VARCHAR(50) NOT NULL PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `OutletId` INT NOT NULL,
    `UserId` INT NULL,
    `SlotId` INT NULL,
    `Token` VARCHAR(20) NOT NULL,
    `CustomerName` VARCHAR(100) NOT NULL,
    `CustomerRole` VARCHAR(30) NOT NULL DEFAULT 'Student',
    `RollNo` VARCHAR(50) NULL,
    `Department` VARCHAR(100) NULL,
    `CustomerPhone` VARCHAR(20) NULL,
    `CustomerEmail` VARCHAR(100) NULL,
    `Subtotal` DECIMAL(10,2) NOT NULL,
    `TaxAmount` DECIMAL(10,2) NOT NULL,
    `PackagingFee` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    `TotalAmount` DECIMAL(10,2) NOT NULL,
    `Status` VARCHAR(30) NOT NULL DEFAULT 'Placed',
    `CancellationReason` TEXT NULL,
    `Notes` VARCHAR(500) NULL,
    `OrderDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_canteen_orders_tenant` (`CollegeId`, `CampusId`),
    INDEX `idx_canteen_orders_user` (`UserId`),
    INDEX `idx_canteen_orders_status` (`Status`),
    INDEX `idx_canteen_orders_date` (`OrderDate`),
    INDEX `idx_canteen_orders_token` (`Token`),
    CONSTRAINT `fk_canteen_order_outlet` FOREIGN KEY (`OutletId`) REFERENCES `CanteenOutlets` (`OutletId`),
    CONSTRAINT `fk_canteen_order_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenOrderItems` (
    `OrderItemId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `OrderId` VARCHAR(50) NOT NULL,
    `MenuItemId` INT NOT NULL,
    `ItemName` VARCHAR(150) NOT NULL,
    `VariantName` VARCHAR(100) NULL,
    `UnitPrice` DECIMAL(10,2) NOT NULL,
    `Quantity` INT NOT NULL DEFAULT 1,
    `TotalPrice` DECIMAL(10,2) NOT NULL,
    CONSTRAINT `fk_canteen_order_item_order` FOREIGN KEY (`OrderId`) REFERENCES `CanteenOrders` (`OrderId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenOrderTimelines` (
    `TimelineId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `OrderId` VARCHAR(50) NOT NULL,
    `Status` VARCHAR(30) NOT NULL,
    `Note` VARCHAR(500) NULL,
    `Timestamp` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT `fk_canteen_order_timeline_order` FOREIGN KEY (`OrderId`) REFERENCES `CanteenOrders` (`OrderId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenPaymentTransactions` (
    `TransactionId` VARCHAR(60) NOT NULL PRIMARY KEY,
    `OrderId` VARCHAR(50) NOT NULL,
    `Method` VARCHAR(30) NOT NULL DEFAULT 'UPI',
    `Status` VARCHAR(20) NOT NULL DEFAULT 'Paid',
    `Amount` DECIMAL(10,2) NOT NULL,
    `PaidAt` DATETIME NULL,
    CONSTRAINT `fk_canteen_payment_order` FOREIGN KEY (`OrderId`) REFERENCES `CanteenOrders` (`OrderId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8B. CanteenWallets, Top-Up Requests & Ledger Transactions
CREATE TABLE IF NOT EXISTS `CanteenWallets` (
    `WalletId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `UserId` INT NOT NULL,
    `Balance` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `TotalCredited` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `TotalDebited` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `Status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `UpdatedByUserId` INT NULL,
    UNIQUE KEY `uq_canteen_wallet_campus_user` (`CampusId`, `UserId`),
    INDEX `idx_canteen_wallets_tenant` (`CollegeId`, `CampusId`),
    CONSTRAINT `fk_canteen_wallet_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenWalletTopUpRequests` (
    `TopUpRequestId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `RequestCode` VARCHAR(40) NOT NULL,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `WalletId` INT NOT NULL,
    `UserId` INT NOT NULL,
    `Amount` DECIMAL(12,2) NOT NULL,
    `UtrNumber` VARCHAR(30) NOT NULL,
    `ActiveUtrLock` VARCHAR(30) GENERATED ALWAYS AS (CASE WHEN `Status` IN ('Pending', 'Approved') THEN `UtrNumber` ELSE NULL END) STORED,
    `PaymentMode` VARCHAR(30) NOT NULL DEFAULT 'UPI',
    `ProofFileName` VARCHAR(255) NULL,
    `ProofStoragePath` VARCHAR(500) NULL,
    `ProofContentType` VARCHAR(100) NULL,
    `Status` VARCHAR(30) NOT NULL DEFAULT 'Pending',
    `Remarks` VARCHAR(300) NULL,
    `SubmittedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `ReviewedByUserId` INT NULL,
    `ReviewedByName` VARCHAR(150) NULL,
    `ReviewedByRole` VARCHAR(60) NULL,
    `ReviewedAt` DATETIME NULL,
    `RejectionReason` VARCHAR(300) NULL,
    UNIQUE KEY `uq_canteen_wallet_topup_code` (`RequestCode`),
    UNIQUE KEY `uq_canteen_wallet_topup_active_utr` (`CampusId`, `ActiveUtrLock`),
    INDEX `idx_canteen_wallet_topup_status` (`CampusId`, `Status`, `SubmittedAt`),
    INDEX `idx_canteen_wallet_topup_user` (`UserId`, `SubmittedAt`),
    CONSTRAINT `fk_canteen_wallet_topup_wallet` FOREIGN KEY (`WalletId`) REFERENCES `CanteenWallets` (`WalletId`) ON DELETE CASCADE,
    CONSTRAINT `fk_canteen_wallet_topup_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenWalletTransactions` (
    `TransactionId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `TransactionCode` VARCHAR(45) NOT NULL,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `WalletId` INT NOT NULL,
    `UserId` INT NOT NULL,
    `TransactionType` VARCHAR(10) NOT NULL,
    `Category` VARCHAR(30) NOT NULL,
    `Amount` DECIMAL(12,2) NOT NULL,
    `BalanceBefore` DECIMAL(12,2) NOT NULL,
    `BalanceAfter` DECIMAL(12,2) NOT NULL,
    `UsedFor` VARCHAR(300) NOT NULL,
    `ReferenceType` VARCHAR(40) NULL,
    `ReferenceId` VARCHAR(64) NULL,
    `UtrNumber` VARCHAR(30) NULL,
    `PerformedByUserId` INT NULL,
    `PerformedByName` VARCHAR(150) NULL,
    `PerformedByRole` VARCHAR(60) NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_canteen_wallet_txn_code` (`TransactionCode`),
    UNIQUE KEY `uq_canteen_wallet_txn_ref` (`ReferenceType`, `ReferenceId`, `Category`),
    INDEX `idx_canteen_wallet_txn_wallet` (`WalletId`, `CreatedAt`),
    INDEX `idx_canteen_wallet_txn_user` (`UserId`, `CreatedAt`),
    CONSTRAINT `fk_canteen_wallet_txn_wallet` FOREIGN KEY (`WalletId`) REFERENCES `CanteenWallets` (`WalletId`) ON DELETE CASCADE,
    CONSTRAINT `fk_canteen_wallet_txn_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. CanteenWarehouses & Kitchen Inventory (Separate from CMS Asset Inventory)
CREATE TABLE IF NOT EXISTS `CanteenWarehouses` (
    `WarehouseId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `Code` VARCHAR(30) NOT NULL DEFAULT 'WH-CENTRAL',
    `Name` VARCHAR(100) NOT NULL DEFAULT 'Central Procurement Warehouse',
    `Location` VARCHAR(200) NULL DEFAULT 'Campus Central Logistics Block, Ground Floor',
    `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_canteen_warehouse_code` (`CampusId`, `Code`),
    INDEX `idx_canteen_warehouse_tenant` (`CollegeId`, `CampusId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenInventoryItems` (
    `ItemId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `OutletId` INT NULL,
    `WarehouseId` INT NULL,
    `StoreType` VARCHAR(30) NOT NULL DEFAULT 'KitchenOutlet',
    `IngredientName` VARCHAR(100) NOT NULL,
    `Category` VARCHAR(50) NOT NULL DEFAULT 'Groceries',
    `AvailableQuantity` DECIMAL(10,2) NOT NULL DEFAULT 0,
    `Unit` VARCHAR(20) NOT NULL DEFAULT 'kg',
    `ReorderLevel` DECIMAL(10,2) NOT NULL DEFAULT 10,
    `CostPerUnit` DECIMAL(10,2) NOT NULL DEFAULT 0,
    `BatchNumber` VARCHAR(50) NULL,
    `ExpiryDate` DATE NULL,
    `Status` VARCHAR(30) NOT NULL DEFAULT 'In Stock',
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_canteen_inv_tenant` (`CollegeId`, `CampusId`),
    INDEX `idx_canteen_inv_outlet_ing` (`OutletId`, `IngredientName`),
    CONSTRAINT `fk_canteen_inv_outlet` FOREIGN KEY (`OutletId`) REFERENCES `CanteenOutlets` (`OutletId`) ON DELETE SET NULL,
    CONSTRAINT `fk_canteen_inv_warehouse` FOREIGN KEY (`WarehouseId`) REFERENCES `CanteenWarehouses` (`WarehouseId`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenStockMovements` (
    `MovementId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `ItemId` INT NOT NULL,
    `OutletId` INT NULL,
    `WarehouseId` INT NULL,
    `MovementType` VARCHAR(30) NOT NULL,
    `Quantity` DECIMAL(10,2) NOT NULL,
    `BatchNumber` VARCHAR(50) NULL,
    `ExpiryDate` DATE NULL,
    `Reference` VARCHAR(50) NULL,
    `Reason` VARCHAR(500) NOT NULL,
    `PerformedBy` VARCHAR(100) NOT NULL,
    `DateTime` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT `fk_canteen_movement_item` FOREIGN KEY (`ItemId`) REFERENCES `CanteenInventoryItems` (`ItemId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenStockRequests` (
    `RequestId` VARCHAR(50) NOT NULL PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `OutletId` INT NOT NULL,
    `SourceOutletId` INT NULL,
    `WarehouseId` INT NULL,
    `ItemId` INT NULL,
    `ItemCode` VARCHAR(50) NULL,
    `ItemName` VARCHAR(100) NOT NULL,
    `Category` VARCHAR(50) NOT NULL DEFAULT 'Groceries',
    `RequestedQuantity` DECIMAL(10,2) NOT NULL,
    `IssuedQuantity` DECIMAL(10,2) NULL,
    `Unit` VARCHAR(20) NOT NULL DEFAULT 'kg',
    `Urgency` VARCHAR(20) NOT NULL DEFAULT 'Normal',
    `Status` VARCHAR(30) NOT NULL DEFAULT 'Pending Review',
    `Notes` TEXT NULL,
    `AdminNotes` TEXT NULL,
    `RejectionReason` TEXT NULL,
    `RequiredByDate` DATE NULL,
    `RequestedBy` VARCHAR(100) NOT NULL,
    `DispatchedBy` VARCHAR(100) NULL,
    `ReceivedBy` VARCHAR(100) NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `DispatchedAt` DATETIME NULL,
    `ReceivedAt` DATETIME NULL,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_canteen_stockreq_tenant` (`CollegeId`, `CampusId`),
    CONSTRAINT `fk_canteen_stockreq_outlet` FOREIGN KEY (`OutletId`) REFERENCES `CanteenOutlets` (`OutletId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenSuppliers` (
    `SupplierId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `Name` VARCHAR(100) NOT NULL,
    `ContactPerson` VARCHAR(100) NULL,
    `Phone` VARCHAR(20) NULL,
    `Email` VARCHAR(100) NULL,
    `Address` VARCHAR(255) NULL,
    `SuppliedCategories` VARCHAR(255) NULL,
    `Gstin` VARCHAR(50) NULL,
    `FssaiNumber` VARCHAR(50) NULL,
    `Status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_canteen_supplier_tenant` (`CollegeId`, `CampusId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenPurchaseOrders` (
    `PurchaseOrderId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `OutletId` INT NULL,
    `WarehouseId` INT NULL,
    `PoNumber` VARCHAR(50) NOT NULL,
    `SupplierId` INT NULL,
    `SupplierName` VARCHAR(100) NULL,
    `OrderDate` DATE NOT NULL,
    `ExpectedDelivery` DATE NULL,
    `TotalAmount` DECIMAL(10,2) NOT NULL DEFAULT 0,
    `Status` VARCHAR(30) NOT NULL DEFAULT 'Submitted',
    `ItemsJson` TEXT NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `UpdatedAt` DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_canteen_po_tenant` (`CollegeId`, `CampusId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. CanteenFeedbackTickets & CanteenFeedbackHistories
CREATE TABLE IF NOT EXISTS `CanteenFeedbackTickets` (
    `TicketId` VARCHAR(50) NOT NULL PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `OutletId` INT NOT NULL,
    `UserId` INT NULL,
    `CustomerName` VARCHAR(100) NOT NULL,
    `CustomerRole` VARCHAR(50) NULL,
    `CustomerEmail` VARCHAR(100) NULL,
    `OrderId` VARCHAR(50) NULL,
    `OrderToken` VARCHAR(20) NULL,
    `Rating` INT NOT NULL DEFAULT 5,
    `ComplaintCategory` VARCHAR(100) NOT NULL DEFAULT 'Food Quality & Taste',
    `Comments` TEXT NOT NULL,
    `Status` VARCHAR(30) NOT NULL DEFAULT 'New',
    `ResolutionNotes` TEXT NULL,
    `ResolvedBy` VARCHAR(100) NULL,
    `ResolvedAt` DATETIME NULL,
    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX `idx_canteen_fb_tenant` (`CollegeId`, `CampusId`),
    CONSTRAINT `fk_canteen_fb_outlet` FOREIGN KEY (`OutletId`) REFERENCES `CanteenOutlets` (`OutletId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `CanteenFeedbackHistories` (
    `HistoryId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `TicketId` VARCHAR(50) NOT NULL,
    `Status` VARCHAR(30) NOT NULL,
    `Note` VARCHAR(500) NULL,
    `Timestamp` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT `fk_canteen_fb_history_ticket` FOREIGN KEY (`TicketId`) REFERENCES `CanteenFeedbackTickets` (`TicketId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. CanteenSettings (Separate from CMS System Settings)
CREATE TABLE IF NOT EXISTS `CanteenSettings` (
    `SettingId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `CollegeId` INT NOT NULL DEFAULT 1,
    `CampusId` INT NOT NULL DEFAULT 1,
    `Category` VARCHAR(50) NOT NULL,
    `SettingKey` VARCHAR(100) NOT NULL,
    `SettingValueJson` TEXT NOT NULL,
    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_canteen_campus_cat_key` (`CampusId`, `Category`, `SettingKey`),
    INDEX `idx_canteen_settings_tenant` (`CollegeId`, `CampusId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------------------
-- PART 2: INITIAL BASELINE SEEDS (Warehouse, Default Outlet, Categories)
-- ------------------------------------------------------------------------------

INSERT INTO `CanteenWarehouses` (`CollegeId`, `CampusId`, `Code`, `Name`, `Location`, `IsActive`, `CreatedAt`)
SELECT 1, 1, 'WH-CENTRAL', 'Central Procurement Warehouse (Admin Master Store)', 'Campus Central Logistics Block, Ground Floor', 1, UTC_TIMESTAMP()
WHERE NOT EXISTS (SELECT 1 FROM `CanteenWarehouses` WHERE `CampusId` = 1 AND `Code` = 'WH-CENTRAL');

INSERT INTO `CanteenOutlets` (`CollegeId`, `CampusId`, `Code`, `Name`, `Location`, `OpenTime`, `CloseTime`, `FssaiLicenseNo`, `ContactNumber`, `Status`, `IsOrderAcceptanceEnabled`, `WorkingDays`, `CreatedAt`)
SELECT 1, 1, 'MC-01', 'Main Canteen', 'Campus Central Building, Ground Floor', '08:00', '16:30', '10022044000123', '+91 40 2345 6789', 'Active', 1, 'Monday,Tuesday,Wednesday,Thursday,Friday,Saturday', UTC_TIMESTAMP()
WHERE NOT EXISTS (SELECT 1 FROM `CanteenOutlets` WHERE `CampusId` = 1 AND `Code` = 'MC-01');

INSERT INTO `CanteenOutletSettings` (`OutletId`, `AutoExpireUnpaidMinutes`, `PickupHoldMinutes`, `CancellationPolicy`, `AllowUpi`, `AllowCards`, `AllowWallet`, `AllowCash`)
SELECT o.`OutletId`, 10, 30, 'UntilAccepted', 1, 1, 1, 1
FROM `CanteenOutlets` o
WHERE o.`CampusId` = 1 AND o.`Code` = 'MC-01'
  AND NOT EXISTS (SELECT 1 FROM `CanteenOutletSettings` s WHERE s.`OutletId` = o.`OutletId`);

INSERT INTO `CanteenCategories` (`CollegeId`, `CampusId`, `Name`, `Description`, `DisplayOrder`, `Status`, `CreatedAt`)
SELECT 1, 1, 'Breakfast & Morning Specials', 'Fresh morning items: Idli, Vada, Poha, Sandwiches and Parathas', 1, 'Active', UTC_TIMESTAMP()
WHERE NOT EXISTS (SELECT 1 FROM `CanteenCategories` WHERE `CampusId` = 1 AND `Name` = 'Breakfast & Morning Specials');

INSERT INTO `CanteenCategories` (`CollegeId`, `CampusId`, `Name`, `Description`, `DisplayOrder`, `Status`, `CreatedAt`)
SELECT 1, 1, 'South Indian Tiffin & Dosas', 'Crispy Masala Dosas, Uttapams, and traditional sambar-chutney combos', 2, 'Active', UTC_TIMESTAMP()
WHERE NOT EXISTS (SELECT 1 FROM `CanteenCategories` WHERE `CampusId` = 1 AND `Name` = 'South Indian Tiffin & Dosas');

INSERT INTO `CanteenCategories` (`CollegeId`, `CampusId`, `Name`, `Description`, `DisplayOrder`, `Status`, `CreatedAt`)
SELECT 1, 1, 'Executive Lunch & Thali Meals', 'Wholesome North & South Indian meals, mini-thalis, dal, rice, roti', 3, 'Active', UTC_TIMESTAMP()
WHERE NOT EXISTS (SELECT 1 FROM `CanteenCategories` WHERE `CampusId` = 1 AND `Name` = 'Executive Lunch & Thali Meals');

INSERT INTO `CanteenCategories` (`CollegeId`, `CampusId`, `Name`, `Description`, `DisplayOrder`, `Status`, `CreatedAt`)
SELECT 1, 1, 'Quick Snacks & Chaat', 'Evening tea-time snacks: Samosa, Kachori, Pav Bhaji and rolls', 4, 'Active', UTC_TIMESTAMP()
WHERE NOT EXISTS (SELECT 1 FROM `CanteenCategories` WHERE `CampusId` = 1 AND `Name` = 'Quick Snacks & Chaat');

INSERT INTO `CanteenCategories` (`CollegeId`, `CampusId`, `Name`, `Description`, `DisplayOrder`, `Status`, `CreatedAt`)
SELECT 1, 1, 'Hot & Cold Beverages', 'Filter coffee, masala chai, fresh fruit juices and lassi', 5, 'Active', UTC_TIMESTAMP()
WHERE NOT EXISTS (SELECT 1 FROM `CanteenCategories` WHERE `CampusId` = 1 AND `Name` = 'Hot & Cold Beverages');

-- ------------------------------------------------------------------------------
-- PART 3: CANTEEN ROLES, PERMISSIONS & ROLEMODULES SEEDING
-- ------------------------------------------------------------------------------

-- 1. Insert Canteen Roles safely (idempotent)
INSERT INTO `Roles` (`RoleCode`, `RoleName`, `Description`, `StaffType`, `Scope`, `IsSystemRole`, `IsActive`)
SELECT 'CANTEEN_MANAGER', 'Canteen Manager', 'Full administrative control over canteen outlets, menu, kitchen inventory, orders, and reports', 'Non-Teaching', 'COLLEGE', 0, 1
WHERE NOT EXISTS (SELECT 1 FROM `Roles` WHERE `RoleName` IN ('Canteen Manager', 'Canteen Admin'));

INSERT INTO `Roles` (`RoleCode`, `RoleName`, `Description`, `StaffType`, `Scope`, `IsSystemRole`, `IsActive`)
SELECT 'CANTEEN_STAFF', 'Canteen Chef', 'Kitchen preparation queue, order readiness updates, and ingredient stock requests', 'Non-Teaching', 'COLLEGE', 0, 1
WHERE NOT EXISTS (SELECT 1 FROM `Roles` WHERE `RoleName` IN ('Canteen Chef', 'Canteen Staff'));

INSERT INTO `Roles` (`RoleCode`, `RoleName`, `Description`, `StaffType`, `Scope`, `IsSystemRole`, `IsActive`)
SELECT 'CASHIER', 'Cashier', 'Canteen POS billing, payment verification, order acceptance, and counter settlement', 'Non-Teaching', 'COLLEGE', 0, 1
WHERE NOT EXISTS (SELECT 1 FROM `Roles` WHERE `RoleName` = 'Cashier');

-- 2. Insert Canteen Permissions Matrix
INSERT IGNORE INTO `Permissions` (`Module`, `SubModule`, `Screen`, `ScreenCode`, `Action`, `PermissionCode`, `DisplayName`, `CategoryLabel`, `DisplayOrder`) VALUES
-- Canteen Management (Admin)
('Canteen', 'Canteen Management', 'Canteen Dashboard', 'canteen-dashboard', 'View', 'canteen.dashboard.view', 'View Canteen Dashboard', 'Canteen', 600),
('Canteen', 'Canteen Management', 'Canteen Outlets', 'canteen-outlets', 'View', 'canteen.outlets.view', 'View Canteen Outlets', 'Canteen', 601),
('Canteen', 'Canteen Management', 'Canteen Outlets', 'canteen-outlets', 'Add', 'canteen.outlets.add', 'Create Canteen Outlets', 'Canteen', 602),
('Canteen', 'Canteen Management', 'Canteen Outlets', 'canteen-outlets', 'Edit', 'canteen.outlets.edit', 'Edit Canteen Outlets', 'Canteen', 603),
('Canteen', 'Canteen Management', 'Canteen Outlets', 'canteen-outlets', 'Delete', 'canteen.outlets.delete', 'Delete Canteen Outlets', 'Canteen', 604),
('Canteen', 'Canteen Management', 'Canteen Categories', 'canteen-categories', 'View', 'canteen.categories.view', 'View Food Categories', 'Canteen', 605),
('Canteen', 'Canteen Management', 'Canteen Categories', 'canteen-categories', 'Add', 'canteen.categories.add', 'Create Food Categories', 'Canteen', 606),
('Canteen', 'Canteen Management', 'Canteen Categories', 'canteen-categories', 'Edit', 'canteen.categories.edit', 'Edit Food Categories', 'Canteen', 607),
('Canteen', 'Canteen Management', 'Canteen Categories', 'canteen-categories', 'Delete', 'canteen.categories.delete', 'Delete Food Categories', 'Canteen', 608),
('Canteen', 'Canteen Management', 'Canteen Menu', 'canteen-menu', 'View', 'canteen.menu.view', 'View Canteen Menu Items', 'Canteen', 610),
('Canteen', 'Canteen Management', 'Canteen Menu', 'canteen-menu', 'Add', 'canteen.menu.add', 'Add Menu Items', 'Canteen', 611),
('Canteen', 'Canteen Management', 'Canteen Menu', 'canteen-menu', 'Edit', 'canteen.menu.edit', 'Edit Menu Items & Daily Capacity', 'Canteen', 612),
('Canteen', 'Canteen Management', 'Canteen Menu', 'canteen-menu', 'Delete', 'canteen.menu.delete', 'Delete Menu Items', 'Canteen', 613),
('Canteen', 'Canteen Management', 'Canteen Inventory', 'canteen-inventory', 'View', 'canteen.inventory.view', 'View Kitchen Inventory & Stock', 'Canteen', 620),
('Canteen', 'Canteen Management', 'Canteen Inventory', 'canteen-inventory', 'Add', 'canteen.inventory.add', 'Add Kitchen Stock & Purchase Orders', 'Canteen', 621),
('Canteen', 'Canteen Management', 'Canteen Inventory', 'canteen-inventory', 'Edit', 'canteen.inventory.edit', 'Dispatch Stock & Manage Suppliers', 'Canteen', 622),
('Canteen', 'Canteen Management', 'Canteen Inventory', 'canteen-inventory', 'Delete', 'canteen.inventory.delete', 'Remove Kitchen Suppliers', 'Canteen', 623),
('Canteen', 'Canteen Management', 'Canteen Orders', 'canteen-orders', 'View', 'canteen.orders.view', 'View Canteen Orders', 'Canteen', 630),
('Canteen', 'Canteen Management', 'Canteen Orders', 'canteen-orders', 'Add', 'canteen.orders.add', 'Place Canteen Orders', 'Canteen', 631),
('Canteen', 'Canteen Management', 'Canteen Orders', 'canteen-orders', 'Edit', 'canteen.orders.edit', 'Update Order Status & Refunds', 'Canteen', 632),
('Canteen', 'Canteen Management', 'Canteen Orders', 'canteen-orders', 'Delete', 'canteen.orders.delete', 'Cancel Canteen Orders', 'Canteen', 633),
('Canteen', 'Canteen Management', 'Canteen Reports', 'canteen-reports', 'View', 'canteen.reports.view', 'View Canteen Sales Reports', 'Canteen', 640),
('Canteen', 'Canteen Management', 'Canteen Feedback', 'canteen-feedback', 'View', 'canteen.feedback.view', 'View Canteen Feedback', 'Canteen', 645),
('Canteen', 'Canteen Management', 'Canteen Feedback', 'canteen-feedback', 'Add', 'canteen.feedback.add', 'Submit Canteen Feedback', 'Canteen', 646),
('Canteen', 'Canteen Management', 'Canteen Feedback', 'canteen-feedback', 'Edit', 'canteen.feedback.edit', 'Resolve Feedback Tickets', 'Canteen', 647),
('Canteen', 'Canteen Management', 'Canteen Settings', 'canteen-settings', 'View', 'canteen.settings.view', 'View Canteen Settings', 'Canteen', 650),
('Canteen', 'Canteen Management', 'Canteen Settings', 'canteen-settings', 'Edit', 'canteen.settings.edit', 'Modify Canteen Rules & Payments', 'Canteen', 651),
('Canteen', 'Canteen Management', 'Canteen Wallets', 'canteen-wallets', 'View', 'canteen.wallets.view', 'View Canteen Wallets & Balances', 'Canteen', 652),
('Canteen', 'Canteen Management', 'Canteen Wallets', 'canteen-wallets', 'Add', 'canteen.wallets.add', 'Top Up & Credit Canteen Wallets', 'Canteen', 653),
('Canteen', 'Canteen Management', 'Canteen Wallets', 'canteen-wallets', 'Edit', 'canteen.wallets.edit', 'Verify & Adjust Canteen Wallets', 'Canteen', 654),
-- POS & Kitchen Operations
('Canteen', 'Canteen POS', 'Cashier POS Terminal', 'canteen-pos', 'View', 'canteen.pos.view', 'Access Cashier POS Terminal', 'Canteen', 660),
('Canteen', 'Canteen POS', 'Cashier POS Terminal', 'canteen-pos', 'Add', 'canteen.pos.add', 'Create Walk-in POS Orders', 'Canteen', 661),
('Canteen', 'Canteen POS', 'Cashier POS Terminal', 'canteen-pos', 'Edit', 'canteen.pos.edit', 'Verify Payments & Accept Orders', 'Canteen', 662),
('Canteen', 'Canteen Kitchen', 'Kitchen Display Queue', 'canteen-kitchen', 'View', 'canteen.kitchen.view', 'View Kitchen Preparation Queue', 'Canteen', 670),
('Canteen', 'Canteen Kitchen', 'Kitchen Display Queue', 'canteen-kitchen', 'Add', 'canteen.kitchen.add', 'Submit Kitchen Stock Requests', 'Canteen', 671),
('Canteen', 'Canteen Kitchen', 'Kitchen Display Queue', 'canteen-kitchen', 'Edit', 'canteen.kitchen.edit', 'Mark Orders Preparing / Ready', 'Canteen', 672),
-- Customer Self-Service (Student / Faculty)
('Canteen', 'Canteen Ordering', 'Browse Menu & Order Food', 'canteen-ordering', 'View', 'canteen.ordering.view', 'Browse Canteen Menu & Track Orders', 'Canteen', 680),
('Canteen', 'Canteen Ordering', 'Browse Menu & Order Food', 'canteen-ordering', 'Add', 'canteen.ordering.add', 'Place Food Orders Online', 'Canteen', 681);

-- 3. Grant RolePermissions
-- Super Admin (1), Admin (2), Canteen Admin: all Canteen permissions
INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`)
SELECT r.`RoleId`, p.`PermissionId`
FROM `Roles` r
CROSS JOIN `Permissions` p
WHERE r.`RoleName` IN ('Super Admin', 'Admin', 'Canteen Manager', 'Canteen Admin')
  AND p.`Module` = 'Canteen';

-- Canteen Manager / Canteen Admin: Assign Staff (staff-management) + HR & Self Service
INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`)
SELECT r.`RoleId`, p.`PermissionId`
FROM `Roles` r
CROSS JOIN `Permissions` p
WHERE r.`RoleName` IN ('Canteen Manager', 'Canteen Admin')
  AND p.`PermissionCode` IN (
    'staff.management.view', 'staff.management.add', 'staff.management.edit', 'staff.management.delete',
    'staff.records.nonteaching.view', 'staff.records.nonteaching.add', 'staff.records.nonteaching.edit', 'staff.records.nonteaching.delete',
    'staff.records.onboarding.view', 'staff.records.onboarding.add', 'staff.records.onboarding.edit', 'staff.records.onboarding.delete',
    'staff.records.profile.view', 'staff.records.profile.add', 'staff.records.profile.edit', 'staff.records.profile.delete',
    'staff.attendance.my.view', 'staff.attendance.my.add',
    'staff.leave.apply.view', 'staff.leave.apply.add', 'staff.leave.apply.edit',
    'staff.reimbursement.submit.view', 'staff.reimbursement.submit.add'
  );

-- Principal (15): View Canteen Management + Ordering
INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`)
SELECT r.`RoleId`, p.`PermissionId`
FROM `Roles` r
CROSS JOIN `Permissions` p
WHERE r.`RoleName` = 'Principal'
  AND p.`Module` = 'Canteen'
  AND (p.`Action` = 'View' OR p.`SubModule` = 'Canteen Ordering');

-- Cashier: Canteen POS + Orders + Menu View + Reports View + Feedback View
INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`)
SELECT r.`RoleId`, p.`PermissionId`
FROM `Roles` r
CROSS JOIN `Permissions` p
WHERE r.`RoleName` = 'Cashier'
  AND p.`Module` = 'Canteen'
  AND p.`PermissionCode` IN (
    'canteen.dashboard.view', 'canteen.menu.view', 'canteen.categories.view', 'canteen.outlets.view',
    'canteen.orders.view', 'canteen.orders.add', 'canteen.orders.edit', 'canteen.orders.delete',
    'canteen.reports.view', 'canteen.pos.view', 'canteen.pos.add', 'canteen.pos.edit',
    'canteen.feedback.view'
  );

-- Canteen Chef: Kitchen Display Queue + Orders + Inventory + Menu Management (assigned outlet)
INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`)
SELECT r.`RoleId`, p.`PermissionId`
FROM `Roles` r
CROSS JOIN `Permissions` p
WHERE r.`RoleName` IN ('Canteen Chef', 'Canteen Staff')
  AND p.`Module` = 'Canteen'
  AND p.`PermissionCode` IN (
    'canteen.dashboard.view',
    'canteen.menu.view', 'canteen.menu.add', 'canteen.menu.edit', 'canteen.menu.delete',
    'canteen.categories.view', 'canteen.outlets.view',
    'canteen.orders.view', 'canteen.orders.add', 'canteen.orders.edit',
    'canteen.inventory.view', 'canteen.inventory.add', 'canteen.inventory.edit',
    'canteen.kitchen.view', 'canteen.kitchen.add', 'canteen.kitchen.edit'
  );

-- Canteen Chef: Workplace & HR Self-Service + Profile
INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`)
SELECT r.`RoleId`, p.`PermissionId`
FROM `Roles` r
CROSS JOIN `Permissions` p
WHERE r.`RoleName` IN ('Canteen Chef', 'Canteen Staff')
  AND p.`PermissionCode` IN (
    'staff.attendance.my.view', 'staff.attendance.my.add',
    'staff.leave.apply.view', 'staff.leave.apply.add', 'staff.leave.apply.edit',
    'staff.reimbursement.submit.view', 'staff.reimbursement.submit.add',
    'academic.holidays.view', 'academic.holidays.calendar.view',
    'overview.profile.view', 'overview.profile.edit',
    'staff.records.profile.view', 'staff.records.profile.edit'
  );

INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`)
SELECT r.`RoleId`, p.`PermissionId`
FROM `Roles` r
CROSS JOIN `Permissions` p
WHERE r.`RoleName` IN ('Canteen Chef', 'Canteen Staff')
  AND LOWER(p.`SubModule`) = 'settings'
  AND LOWER(p.`Action`) IN ('view', 'edit')
  AND COALESCE(p.`ScreenCode`, '') = '';

-- Student (5) & Faculty (4): Ordering + Feedback
INSERT IGNORE INTO `RolePermissions` (`RoleId`, `PermissionId`)
SELECT r.`RoleId`, p.`PermissionId`
FROM `Roles` r
CROSS JOIN `Permissions` p
WHERE r.`RoleName` IN ('Student', 'Faculty')
  AND p.`Module` = 'Canteen'
  AND p.`PermissionCode` IN (
    'canteen.ordering.view', 'canteen.ordering.add',
    'canteen.menu.view', 'canteen.categories.view', 'canteen.outlets.view',
    'canteen.orders.view', 'canteen.orders.add', 'canteen.orders.delete',
    'canteen.feedback.view', 'canteen.feedback.add'
  );

-- 4. Grant RoleModules (Sidebar/Portal Access Matrix)
INSERT IGNORE INTO `RoleModules` (`RoleId`, `ModuleKey`, `SubModule`, `CreatedAt`)
SELECT r.`RoleId`, 'canteen-management', 'Canteen Management', UTC_TIMESTAMP()
FROM `Roles` r
WHERE r.`RoleName` IN ('Super Admin', 'Admin', 'Principal', 'Canteen Manager', 'Canteen Admin', 'Canteen Chef', 'Canteen Staff');

INSERT IGNORE INTO `RoleModules` (`RoleId`, `ModuleKey`, `SubModule`, `CreatedAt`)
SELECT r.`RoleId`, 'canteen-pos', 'Canteen POS', UTC_TIMESTAMP()
FROM `Roles` r
WHERE r.`RoleName` IN ('Super Admin', 'Admin', 'Canteen Manager', 'Canteen Admin', 'Cashier');

INSERT IGNORE INTO `RoleModules` (`RoleId`, `ModuleKey`, `SubModule`, `CreatedAt`)
SELECT r.`RoleId`, 'canteen-kitchen', 'Canteen Kitchen', UTC_TIMESTAMP()
FROM `Roles` r
WHERE r.`RoleName` IN ('Super Admin', 'Admin', 'Canteen Manager', 'Canteen Admin', 'Canteen Chef', 'Canteen Staff');

INSERT IGNORE INTO `RoleModules` (`RoleId`, `ModuleKey`, `SubModule`, `CreatedAt`)
SELECT r.`RoleId`, 'canteen-ordering', 'Canteen Ordering', UTC_TIMESTAMP()
FROM `Roles` r
WHERE r.`RoleName` IN ('Student', 'Faculty', 'Admin', 'Principal');

INSERT IGNORE INTO `RoleModules` (`RoleId`, `ModuleKey`, `SubModule`, `CreatedAt`)
SELECT r.`RoleId`, 'dashboard', 'Dashboard', UTC_TIMESTAMP()
FROM `Roles` r
WHERE r.`RoleName` IN ('Canteen Manager', 'Canteen Admin', 'Canteen Chef', 'Canteen Staff', 'Cashier');

INSERT IGNORE INTO `RoleModules` (`RoleId`, `ModuleKey`, `SubModule`, `CreatedAt`)
SELECT r.`RoleId`, 'staff-management', 'Assign Staff', UTC_TIMESTAMP()
FROM `Roles` r
WHERE r.`RoleName` IN ('Canteen Manager', 'Canteen Admin');

INSERT IGNORE INTO `RoleModules` (`RoleId`, `ModuleKey`, `SubModule`, `CreatedAt`)
SELECT r.`RoleId`, 'canteen-wallets', 'Canteen Wallets', UTC_TIMESTAMP()
FROM `Roles` r
WHERE r.`RoleName` IN ('Super Admin', 'Admin', 'Canteen Manager', 'Canteen Admin', 'Cashier');

INSERT IGNORE INTO `RoleModules` (`RoleId`, `ModuleKey`, `SubModule`, `CreatedAt`)
SELECT r.`RoleId`, m.`ModuleKey`, m.`SubModule`, UTC_TIMESTAMP()
FROM `Roles` r
CROSS JOIN (
    SELECT 'staff-attendance' AS `ModuleKey`, 'Staff Attendance' AS `SubModule`
    UNION ALL SELECT 'staff-leave-management', 'Staff Leave Management'
    UNION ALL SELECT 'staff-reimbursements', 'Staff Reimbursements'
    UNION ALL SELECT 'holiday-management', 'Holiday Management'
    UNION ALL SELECT 'my-profile', 'My Profile'
    UNION ALL SELECT 'settings', 'Settings'
) m
WHERE r.`RoleName` IN ('Canteen Chef', 'Canteen Staff');

-- ------------------------------------------------------------------------------
-- PART 4: CANTEEN STORED PROCEDURES (All prefixed with sp_Canteen_*)
-- ------------------------------------------------------------------------------

DROP PROCEDURE IF EXISTS `sp_Canteen_GetDashboardSummary`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetDashboardSummary`(
    IN p_CampusId INT,
    IN p_OutletId INT
)
BEGIN
    SELECT 
        COUNT(1) AS TotalOrders,
        COALESCE(SUM(CASE WHEN DATE(CONVERT_TZ(OrderDate, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')) AND Status != 'Cancelled' THEN 1 ELSE 0 END), 0) AS TodayOrders,
        COALESCE(SUM(CASE WHEN DATE(CONVERT_TZ(OrderDate, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')) AND Status != 'Cancelled' THEN TotalAmount ELSE 0 END), 0) AS TodayRevenue,
        COALESCE(SUM(CASE WHEN Status != 'Cancelled' THEN TotalAmount ELSE 0 END), 0) AS TotalSales,
        COALESCE(SUM(CASE WHEN Status IN ('Placed', 'Accepted', 'Preparing', 'Ready for Pickup') THEN 1 ELSE 0 END), 0) AS ActiveOrders,
        COALESCE(SUM(CASE WHEN Status = 'Placed' THEN 1 ELSE 0 END), 0) AS PendingOrders,
        COALESCE(SUM(CASE WHEN Status = 'Accepted' THEN 1 ELSE 0 END), 0) AS AcceptedOrders,
        COALESCE(SUM(CASE WHEN Status = 'Preparing' THEN 1 ELSE 0 END), 0) AS PreparingOrders,
        COALESCE(SUM(CASE WHEN Status = 'Ready for Pickup' THEN 1 ELSE 0 END), 0) AS ReadyForPickup,
        COALESCE(SUM(CASE WHEN Status IN ('Completed', 'Collected') THEN 1 ELSE 0 END), 0) AS CompletedOrders,
        COALESCE(SUM(CASE WHEN Status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS CancelledOrders,
        (SELECT COUNT(1) FROM `CanteenOutlets` WHERE `CampusId` = p_CampusId AND `Status` = 'Active') AS ActiveOutlets
    FROM `CanteenOrders`
    WHERE `CampusId` = p_CampusId
      AND (p_OutletId IS NULL OR p_OutletId <= 0 OR `OutletId` = p_OutletId);
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetHourlySales`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetHourlySales`(
    IN p_CampusId INT,
    IN p_OutletId INT
)
BEGIN
    SELECT 
        DATE_FORMAT(CONVERT_TZ(OrderDate, '+00:00', '+05:30'), '%H:00') AS Hour,
        COALESCE(SUM(TotalAmount), 0) AS Sales,
        COUNT(1) AS Orders
    FROM `CanteenOrders`
    WHERE `CampusId` = p_CampusId
      AND DATE(CONVERT_TZ(OrderDate, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))
      AND `Status` != 'Cancelled'
      AND (p_OutletId IS NULL OR p_OutletId <= 0 OR `OutletId` = p_OutletId)
    GROUP BY DATE_FORMAT(CONVERT_TZ(OrderDate, '+00:00', '+05:30'), '%H:00')
    ORDER BY Hour ASC;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetLiveOrders`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetLiveOrders`(
    IN p_CampusId INT,
    IN p_OutletId INT
)
BEGIN
    SELECT 
        o.OrderId,
        o.OrderId AS Id,
        o.Token,
        o.CustomerName,
        o.CustomerName AS Customer,
        o.CustomerRole,
        co.Name AS OutletName,
        co.Code AS OutletCode,
        (SELECT COUNT(1) FROM `CanteenOrderItems` oi WHERE oi.OrderId = o.OrderId) AS ItemCount,
        o.TotalAmount,
        o.TotalAmount AS Total,
        o.Status,
        o.OrderDate,
        COALESCE((SELECT pt.Status FROM `CanteenPaymentTransactions` pt WHERE pt.OrderId = o.OrderId ORDER BY pt.PaidAt DESC LIMIT 1), 'Pending') AS PaymentStatus,
        COALESCE((SELECT pt.Method FROM `CanteenPaymentTransactions` pt WHERE pt.OrderId = o.OrderId ORDER BY pt.PaidAt DESC LIMIT 1), '') AS PaymentMethod,
        CONCAT(TIMESTAMPDIFF(MINUTE, o.OrderDate, UTC_TIMESTAMP()), 'm') AS ElapsedTime,
        CONCAT(TIMESTAMPDIFF(MINUTE, o.OrderDate, UTC_TIMESTAMP()), 'm') AS Slot,
        DATE_FORMAT(CONVERT_TZ(o.OrderDate, '+00:00', '+05:30'), '%h:%i %p') AS OrderTime
    FROM `CanteenOrders` o
    INNER JOIN `CanteenOutlets` co ON o.OutletId = co.OutletId
    WHERE o.CampusId = p_CampusId
      AND o.Status IN ('Placed', 'Accepted', 'Preparing', 'Ready for Pickup', 'Ready')
      AND (p_OutletId IS NULL OR p_OutletId <= 0 OR o.OutletId = p_OutletId)
    ORDER BY 
        CASE o.Status
            WHEN 'Preparing' THEN 1
            WHEN 'Ready for Pickup' THEN 2
            WHEN 'Ready' THEN 2
            WHEN 'Accepted' THEN 3
            WHEN 'Placed' THEN 4
            ELSE 5
        END,
        o.OrderDate DESC
    LIMIT 20;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetLiveOrderItems`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetLiveOrderItems`(
    IN p_OrderIds TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    SELECT 
        OrderId,
        ItemName AS Name,
        Quantity AS Qty,
        UnitPrice AS Price
    FROM `CanteenOrderItems`
    WHERE FIND_IN_SET(OrderId, p_OrderIds) > 0;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetTopSellingItems`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetTopSellingItems`(
    IN p_CampusId INT,
    IN p_OutletId INT
)
BEGIN
    SELECT 
        mi.MenuItemId AS Id,
        mi.Code,
        mi.Name,
        cat.Name AS Category,
        mi.FoodType,
        COALESCE(SUM(oi.Quantity), 0) AS Count,
        COALESCE(SUM(oi.Quantity), 0) AS QtySold,
        COALESCE(SUM(oi.TotalPrice), 0) AS Revenue
    FROM `CanteenOrderItems` oi
    INNER JOIN `CanteenOrders` o ON oi.OrderId = o.OrderId
    INNER JOIN `CanteenMenuItems` mi ON oi.MenuItemId = mi.MenuItemId
    INNER JOIN `CanteenCategories` cat ON mi.CategoryId = cat.CategoryId
    WHERE o.CampusId = p_CampusId
      AND o.Status != 'Cancelled'
      AND (p_OutletId IS NULL OR p_OutletId <= 0 OR o.OutletId = p_OutletId)
    GROUP BY mi.MenuItemId, mi.Code, mi.Name, cat.Name, mi.FoodType
    ORDER BY QtySold DESC
    LIMIT 5;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetStockAlerts`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetStockAlerts`(
    IN p_CampusId INT,
    IN p_OutletId INT
)
BEGIN
    SELECT 
        i.ItemId AS Id,
        i.ItemId,
        i.OutletId,
        COALESCE(co.Name, 'Central Warehouse') AS Outlet,
        COALESCE(co.Name, 'Central Warehouse') AS OutletName,
        i.IngredientName AS Ingredient,
        i.IngredientName,
        i.AvailableQuantity,
        CONCAT(i.AvailableQuantity, ' ', i.Unit) AS Available,
        i.Unit,
        i.ReorderLevel,
        CASE 
            WHEN i.ExpiryDate IS NOT NULL AND i.ExpiryDate < CURDATE() THEN 'Expired'
            WHEN i.AvailableQuantity <= 0 THEN 'Out of Stock'
            WHEN i.AvailableQuantity <= i.ReorderLevel THEN 'Low Stock'
            ELSE COALESCE(i.Status, 'Low Stock')
        END AS Status
    FROM `CanteenInventoryItems` i
    LEFT JOIN `CanteenOutlets` co ON i.OutletId = co.OutletId
    WHERE i.CampusId = p_CampusId
      AND (p_OutletId IS NULL OR p_OutletId <= 0 OR i.OutletId = p_OutletId)
      AND (i.AvailableQuantity <= i.ReorderLevel OR i.Status IN ('Low Stock', 'Out of Stock', 'Expired') OR (i.ExpiryDate IS NOT NULL AND i.ExpiryDate <= CURDATE()))
    ORDER BY i.AvailableQuantity ASC
    LIMIT 20;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetOutletSales`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetOutletSales`(
    IN p_CampusId INT
)
BEGIN
    SELECT 
        co.OutletId,
        co.Name,
        co.Name AS OutletName,
        COUNT(o.OrderId) AS Orders,
        COALESCE(SUM(o.TotalAmount), 0) AS Revenue,
        COALESCE(SUM(o.Subtotal), 0) AS GrossSales,
        COALESCE(SUM(o.TotalAmount), 0) AS NetSales,
        100 AS Percentage
    FROM `CanteenOutlets` co
    LEFT JOIN `CanteenOrders` o ON co.OutletId = o.OutletId
                       AND DATE(CONVERT_TZ(o.OrderDate, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))
                       AND o.Status != 'Cancelled'
    WHERE co.CampusId = p_CampusId
    GROUP BY co.OutletId, co.Name
    ORDER BY NetSales DESC;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetReportItemWise`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetReportItemWise`(
    IN p_CampusId INT,
    IN p_OutletId INT,
    IN p_StartDate DATETIME,
    IN p_EndDate DATETIME,
    IN p_PaymentMethod VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    SELECT 
        mi.Code AS itemCode,
        mi.Name AS name,
        cat.Name AS category,
        mi.Price AS unitPrice,
        COALESCE(SUM(oi.Quantity), 0) AS qtySold,
        COALESCE(SUM(oi.TotalPrice), 0) AS totalRevenue
    FROM `CanteenOrderItems` oi
    INNER JOIN `CanteenOrders` o ON oi.OrderId = o.OrderId
    INNER JOIN `CanteenMenuItems` mi ON oi.MenuItemId = mi.MenuItemId
    INNER JOIN `CanteenCategories` cat ON mi.CategoryId = cat.CategoryId
    WHERE o.CampusId = p_CampusId
      AND o.Status != 'Cancelled'
      AND (p_OutletId IS NULL OR p_OutletId <= 0 OR o.OutletId = p_OutletId)
      AND (p_StartDate IS NULL OR o.OrderDate >= p_StartDate)
      AND (p_EndDate IS NULL OR o.OrderDate <= p_EndDate)
      AND (p_PaymentMethod IS NULL OR p_PaymentMethod = '' OR UPPER(p_PaymentMethod) = 'ALL'
           OR EXISTS (
               SELECT 1 FROM `CanteenPaymentTransactions` pt
               WHERE pt.OrderId = o.OrderId
                 AND (
                     LOWER(pt.Method) = LOWER(p_PaymentMethod)
                     OR (LOWER(p_PaymentMethod) IN ('counter cash', 'cash', 'cash on counter') AND LOWER(pt.Method) LIKE '%cash%')
                     OR (LOWER(p_PaymentMethod) IN ('upi', 'upi dynamic qr', 'upi fast pay') AND LOWER(pt.Method) LIKE '%upi%')
                     OR (LOWER(p_PaymentMethod) IN ('campus wallet', 'wallet') AND LOWER(pt.Method) LIKE '%wallet%')
                     OR (LOWER(p_PaymentMethod) IN ('card / net banking', 'card', 'net banking') AND (LOWER(pt.Method) LIKE '%card%' OR LOWER(pt.Method) LIKE '%net%'))
                 )
           ))
    GROUP BY mi.Code, mi.Name, cat.Name, mi.Price
    ORDER BY qtySold DESC;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetReportSalesSummary`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetReportSalesSummary`(
    IN p_CampusId INT,
    IN p_OutletId INT,
    IN p_StartDate DATETIME,
    IN p_EndDate DATETIME,
    IN p_PaymentMethod VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    SELECT 
        DATE_FORMAT(CONVERT_TZ(o.OrderDate, '+00:00', '+05:30'), '%Y-%m-%d') AS date,
        co.Name AS outlet,
        COUNT(o.OrderId) AS orders,
        COALESCE(SUM(o.Subtotal), 0) AS grossSales,
        COALESCE(SUM(o.TaxAmount), 0) AS tax,
        COALESCE(SUM(o.TotalAmount), 0) AS netSales
    FROM `CanteenOrders` o
    INNER JOIN `CanteenOutlets` co ON o.OutletId = co.OutletId
    WHERE o.CampusId = p_CampusId
      AND o.Status != 'Cancelled'
      AND (p_OutletId IS NULL OR p_OutletId <= 0 OR o.OutletId = p_OutletId)
      AND (p_StartDate IS NULL OR o.OrderDate >= p_StartDate)
      AND (p_EndDate IS NULL OR o.OrderDate <= p_EndDate)
      AND (p_PaymentMethod IS NULL OR p_PaymentMethod = '' OR UPPER(p_PaymentMethod) = 'ALL'
           OR EXISTS (
               SELECT 1 FROM `CanteenPaymentTransactions` pt
               WHERE pt.OrderId = o.OrderId
                 AND (
                     LOWER(pt.Method) = LOWER(p_PaymentMethod)
                     OR (LOWER(p_PaymentMethod) IN ('counter cash', 'cash', 'cash on counter') AND LOWER(pt.Method) LIKE '%cash%')
                     OR (LOWER(p_PaymentMethod) IN ('upi', 'upi dynamic qr', 'upi fast pay') AND LOWER(pt.Method) LIKE '%upi%')
                     OR (LOWER(p_PaymentMethod) IN ('campus wallet', 'wallet') AND LOWER(pt.Method) LIKE '%wallet%')
                     OR (LOWER(p_PaymentMethod) IN ('card / net banking', 'card', 'net banking') AND (LOWER(pt.Method) LIKE '%card%' OR LOWER(pt.Method) LIKE '%net%'))
                 )
           ))
    GROUP BY DATE_FORMAT(CONVERT_TZ(o.OrderDate, '+00:00', '+05:30'), '%Y-%m-%d'), co.Name
    ORDER BY date DESC, grossSales DESC;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetCategoryDependencyCounts`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetCategoryDependencyCounts`(
    IN p_CategoryId INT
)
BEGIN
    SELECT 
        (SELECT COUNT(1) FROM `CanteenMenuItems` WHERE CategoryId = p_CategoryId) AS LinkedItemCount,
        (SELECT COUNT(1) FROM `CanteenOrderItems` oi
         INNER JOIN `CanteenMenuItems` mi ON oi.MenuItemId = mi.MenuItemId
         WHERE mi.CategoryId = p_CategoryId) AS HistoricalOrderCount;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetBatchCategoryDependencyCounts`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetBatchCategoryDependencyCounts`(
    IN p_CampusId INT
)
BEGIN
    SELECT 
        c.CategoryId,
        COUNT(DISTINCT mi.MenuItemId) AS LinkedItemCount,
        COUNT(DISTINCT oi.OrderItemId) AS HistoricalOrderCount
    FROM `CanteenCategories` c
    LEFT JOIN `CanteenMenuItems` mi ON mi.CategoryId = c.CategoryId
    LEFT JOIN `CanteenOrderItems` oi ON oi.MenuItemId = mi.MenuItemId
    WHERE c.CampusId = p_CampusId
    GROUP BY c.CategoryId;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetMenuItemHistoricalOrderCount`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetMenuItemHistoricalOrderCount`(
    IN p_MenuItemId INT
)
BEGIN
    SELECT COUNT(1) AS OrderCount
    FROM `CanteenOrderItems`
    WHERE MenuItemId = p_MenuItemId;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GenerateNextDailyToken`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GenerateNextDailyToken`(
    IN p_OutletId INT,
    IN p_OrderDate DATE
)
BEGIN
    SELECT CONCAT(
        'T-',
        GREATEST(
            100,
            COALESCE(MAX(CAST(SUBSTRING_INDEX(Token, '-', -1) AS UNSIGNED)), 100)
        ) + 1
    ) AS NextToken
    FROM `CanteenOrders`
    WHERE OutletId = p_OutletId
      AND (
          DATE(CONVERT_TZ(OrderDate, '+00:00', '+05:30')) = p_OrderDate
          OR Status IN ('Placed', 'Accepted', 'Preparing', 'Ready for Pickup', 'Ready')
      );
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetCanteenOutletStats`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetCanteenOutletStats`(
    IN p_CampusId INT
)
BEGIN
    SELECT 
        COUNT(*) AS TotalOutlets,
        COALESCE(SUM(CASE WHEN Status = 'Active' THEN 1 ELSE 0 END), 0) AS ActiveOutlets,
        COALESCE(SUM(CASE WHEN Status != 'Active' THEN 1 ELSE 0 END), 0) AS InactiveOutlets,
        (SELECT COUNT(1) FROM `CanteenMenuItems` WHERE CampusId = p_CampusId) AS TotalMenuItems,
        (SELECT COUNT(1) FROM `CanteenOrders` WHERE CampusId = p_CampusId AND DATE(CONVERT_TZ(OrderDate, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))) AS OrdersToday,
        (SELECT COALESCE(SUM(TotalAmount), 0) FROM `CanteenOrders` WHERE CampusId = p_CampusId AND Status != 'Cancelled' AND DATE(CONVERT_TZ(OrderDate, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))) AS RevenueToday
    FROM `CanteenOutlets`
    WHERE CampusId = p_CampusId;
END $$
DELIMITER ;

-- Suppliers & Purchase Orders SPs
DROP PROCEDURE IF EXISTS `sp_Canteen_GetSuppliers`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetSuppliers`(IN p_CampusId INT)
BEGIN
    SELECT SupplierId, CollegeId, CampusId, Name, ContactPerson, Phone, Email, Address, SuppliedCategories, Gstin, FssaiNumber, Status, CreatedAt
    FROM `CanteenSuppliers`
    WHERE CampusId = p_CampusId
    ORDER BY Name ASC;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetSupplierById`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetSupplierById`(IN p_SupplierId INT, IN p_CampusId INT)
BEGIN
    SELECT SupplierId, CollegeId, CampusId, Name, ContactPerson, Phone, Email, Address, SuppliedCategories, Gstin, FssaiNumber, Status, CreatedAt
    FROM `CanteenSuppliers`
    WHERE SupplierId = p_SupplierId AND CampusId = p_CampusId
    LIMIT 1;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_CreateSupplier`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_CreateSupplier`(
    IN p_CampusId INT,
    IN p_Name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_ContactPerson VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Phone VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Email VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Address VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_SuppliedCategories VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Status VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    INSERT INTO `CanteenSuppliers` (CampusId, Name, ContactPerson, Phone, Email, Address, SuppliedCategories, Status, CreatedAt)
    VALUES (p_CampusId, p_Name, p_ContactPerson, p_Phone, p_Email, p_Address, p_SuppliedCategories, COALESCE(p_Status, 'Active'), UTC_TIMESTAMP());

    SELECT SupplierId, CollegeId, CampusId, Name, ContactPerson, Phone, Email, Address, SuppliedCategories, Gstin, FssaiNumber, Status, CreatedAt
    FROM `CanteenSuppliers`
    WHERE SupplierId = LAST_INSERT_ID();
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_UpdateSupplier`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_UpdateSupplier`(
    IN p_SupplierId INT,
    IN p_CampusId INT,
    IN p_Name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_ContactPerson VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Phone VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Email VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Address VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_SuppliedCategories VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Gstin VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_FssaiNumber VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Status VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    UPDATE `CanteenSuppliers`
    SET Name = p_Name,
        ContactPerson = p_ContactPerson,
        Phone = p_Phone,
        Email = p_Email,
        Address = p_Address,
        SuppliedCategories = p_SuppliedCategories,
        Gstin = CASE WHEN p_Gstin IS NOT NULL THEN p_Gstin ELSE Gstin END,
        FssaiNumber = CASE WHEN p_FssaiNumber IS NOT NULL THEN p_FssaiNumber ELSE FssaiNumber END,
        Status = COALESCE(p_Status, Status)
    WHERE SupplierId = p_SupplierId AND CampusId = p_CampusId;

    SELECT SupplierId, CollegeId, CampusId, Name, ContactPerson, Phone, Email, Address, SuppliedCategories, Gstin, FssaiNumber, Status, CreatedAt
    FROM `CanteenSuppliers`
    WHERE SupplierId = p_SupplierId AND CampusId = p_CampusId
    LIMIT 1;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_DeleteSupplier`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_DeleteSupplier`(IN p_SupplierId INT, IN p_CampusId INT)
BEGIN
    DECLARE v_PoCount INT DEFAULT 0;
    SELECT COUNT(1) INTO v_PoCount FROM `CanteenPurchaseOrders` WHERE SupplierId = p_SupplierId AND CampusId = p_CampusId;
    IF v_PoCount > 0 THEN
        UPDATE `CanteenSuppliers` SET Status = 'Inactive' WHERE SupplierId = p_SupplierId AND CampusId = p_CampusId;
        SELECT 1 AS Success, 'SOFT_DELETED' AS ActionTaken, v_PoCount AS LinkedPOCount;
    ELSE
        DELETE FROM `CanteenSuppliers` WHERE SupplierId = p_SupplierId AND CampusId = p_CampusId;
        SELECT 1 AS Success, 'HARD_DELETED' AS ActionTaken, 0 AS LinkedPOCount;
    END IF;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_ToggleSupplierStatus`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_ToggleSupplierStatus`(IN p_SupplierId INT, IN p_CampusId INT, IN p_Status VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci)
BEGIN
    UPDATE `CanteenSuppliers` SET Status = p_Status WHERE SupplierId = p_SupplierId AND CampusId = p_CampusId;
    SELECT SupplierId, CollegeId, CampusId, Name, ContactPerson, Phone, Email, Address, SuppliedCategories, Gstin, FssaiNumber, Status, CreatedAt
    FROM `CanteenSuppliers` WHERE SupplierId = p_SupplierId AND CampusId = p_CampusId LIMIT 1;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_CreatePurchaseOrder`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_CreatePurchaseOrder`(
    IN p_CampusId INT,
    IN p_OutletId INT,
    IN p_PoNumber VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_SupplierId INT,
    IN p_SupplierName VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_OrderDate DATE,
    IN p_ExpectedDelivery DATE,
    IN p_TotalAmount DECIMAL(10,2),
    IN p_Status VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_ItemsJson TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    INSERT INTO `CanteenPurchaseOrders` (CampusId, OutletId, PoNumber, SupplierId, SupplierName, OrderDate, ExpectedDelivery, TotalAmount, Status, ItemsJson, CreatedAt)
    VALUES (p_CampusId, p_OutletId, p_PoNumber, p_SupplierId, p_SupplierName, COALESCE(p_OrderDate, CURRENT_DATE), p_ExpectedDelivery, p_TotalAmount, COALESCE(p_Status, 'Submitted'), p_ItemsJson, UTC_TIMESTAMP());

    SELECT po.*, COALESCE(po.SupplierName, s.Name, 'Institutional Vendor') AS SupplierName
    FROM `CanteenPurchaseOrders` po
    LEFT JOIN `CanteenSuppliers` s ON po.SupplierId = s.SupplierId
    WHERE po.PurchaseOrderId = LAST_INSERT_ID();
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_UpdatePurchaseOrderStatus`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_UpdatePurchaseOrderStatus`(IN p_PurchaseOrderId INT, IN p_Status VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci)
BEGIN
    UPDATE `CanteenPurchaseOrders` SET Status = p_Status, UpdatedAt = UTC_TIMESTAMP() WHERE PurchaseOrderId = p_PurchaseOrderId;
    SELECT po.*, COALESCE(po.SupplierName, s.Name, 'Institutional Vendor') AS SupplierName
    FROM `CanteenPurchaseOrders` po
    LEFT JOIN `CanteenSuppliers` s ON po.SupplierId = s.SupplierId
    WHERE po.PurchaseOrderId = p_PurchaseOrderId;
END $$
DELIMITER ;

-- Kitchen Inventory SPs
DROP PROCEDURE IF EXISTS `sp_Canteen_AddInventoryItem`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_AddInventoryItem`(
    IN p_CampusId INT,
    IN p_OutletId INT,
    IN p_IngredientName VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Category VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_AvailableQuantity DECIMAL(10,2),
    IN p_Unit VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_ReorderLevel DECIMAL(10,2),
    IN p_CostPerUnit DECIMAL(10,2),
    IN p_BatchNumber VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_ExpiryDate DATE,
    IN p_Status VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    INSERT INTO `CanteenInventoryItems` (CampusId, OutletId, StoreType, IngredientName, Category, AvailableQuantity, Unit, ReorderLevel, CostPerUnit, BatchNumber, ExpiryDate, Status, CreatedAt)
    VALUES (p_CampusId, p_OutletId, CASE WHEN p_OutletId IS NULL THEN 'CentralWarehouse' ELSE 'KitchenOutlet' END, p_IngredientName, COALESCE(p_Category, 'Groceries'), p_AvailableQuantity, COALESCE(p_Unit, 'kg'), COALESCE(p_ReorderLevel, 10.00), COALESCE(p_CostPerUnit, 0.00), p_BatchNumber, p_ExpiryDate, COALESCE(p_Status, 'In Stock'), UTC_TIMESTAMP());

    SELECT * FROM `CanteenInventoryItems` WHERE ItemId = LAST_INSERT_ID();
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_UpdateInventoryItem`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_UpdateInventoryItem`(
    IN p_ItemId INT,
    IN p_AvailableQuantity DECIMAL(10,2),
    IN p_CostPerUnit DECIMAL(10,2),
    IN p_Status VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    UPDATE `CanteenInventoryItems`
    SET AvailableQuantity = p_AvailableQuantity,
        CostPerUnit = CASE WHEN p_CostPerUnit > 0 THEN p_CostPerUnit ELSE CostPerUnit END,
        Status = p_Status,
        UpdatedAt = UTC_TIMESTAMP()
    WHERE ItemId = p_ItemId;

    SELECT * FROM `CanteenInventoryItems` WHERE ItemId = p_ItemId;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_AddStockMovement`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_AddStockMovement`(
    IN p_ItemId INT,
    IN p_MovementType VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Quantity DECIMAL(10,2),
    IN p_BatchNumber VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_ExpiryDate DATE,
    IN p_Reference VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Reason VARCHAR(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_PerformedBy VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    INSERT INTO `CanteenStockMovements` (ItemId, MovementType, Quantity, BatchNumber, ExpiryDate, Reference, Reason, PerformedBy, DateTime)
    VALUES (p_ItemId, p_MovementType, p_Quantity, p_BatchNumber, p_ExpiryDate, p_Reference, p_Reason, COALESCE(p_PerformedBy, 'Campus Inventory Incharge'), UTC_TIMESTAMP());

    SELECT * FROM `CanteenStockMovements` WHERE MovementId = LAST_INSERT_ID();
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetStockLedger`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetStockLedger`(IN p_CampusId INT, IN p_OutletId INT)
BEGIN
    SELECT 
        sm.MovementId,
        sm.MovementId AS Id,
        sm.ItemId,
        sm.ItemId AS IngredientId,
        sm.MovementType,
        sm.Quantity,
        sm.BatchNumber,
        sm.ExpiryDate,
        sm.Reference,
        sm.Reason,
        sm.PerformedBy,
        sm.DateTime,
        i.ItemId,
        i.IngredientName,
        i.Unit
    FROM `CanteenStockMovements` sm
    INNER JOIN `CanteenInventoryItems` i ON sm.ItemId = i.ItemId
    WHERE i.CampusId = p_CampusId
      AND (p_OutletId IS NULL OR p_OutletId <= 0 OR i.OutletId = p_OutletId)
    ORDER BY sm.DateTime DESC;
END $$
DELIMITER ;

-- Menu SPs
DROP PROCEDURE IF EXISTS `sp_Canteen_GetAllMenuItems`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetAllMenuItems`(
    IN p_CampusId INT,
    IN p_OutletId INT,
    IN p_CategoryId INT,
    IN p_FoodType VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Status VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_SearchTerm VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    UPDATE `CanteenMenuItems`
    SET RemainingCapacity = DailyCapacity,
        Availability = CASE WHEN Availability = 'SoldOut' THEN 'Available' ELSE Availability END,
        LastResetDate = CURRENT_DATE(),
        UpdatedAt = UTC_TIMESTAMP()
    WHERE (p_CampusId IS NULL OR p_CampusId = 0 OR CampusId = p_CampusId)
      AND (LastResetDate IS NULL OR LastResetDate < CURRENT_DATE());

    SELECT 
        m.*,
        c.CategoryId,
        c.Name,
        co.OutletId,
        co.Name
    FROM `CanteenMenuItems` m
    LEFT JOIN `CanteenCategories` c ON m.CategoryId = c.CategoryId
    LEFT JOIN `CanteenOutlets` co ON m.OutletId = co.OutletId
    WHERE m.CampusId = p_CampusId
      AND (p_OutletId IS NULL OR p_OutletId <= 0 OR m.OutletId = p_OutletId)
      AND (p_CategoryId IS NULL OR p_CategoryId <= 0 OR m.CategoryId = p_CategoryId)
      AND (p_FoodType IS NULL OR p_FoodType = '' OR p_FoodType = 'ALL' OR m.FoodType = p_FoodType)
      AND (p_Status IS NULL OR p_Status = '' OR p_Status = 'ALL' OR m.Status = p_Status)
      AND (p_SearchTerm IS NULL OR p_SearchTerm = '' OR LOWER(m.Name) LIKE CONCAT('%', LOWER(p_SearchTerm), '%') OR LOWER(m.Code) LIKE CONCAT('%', LOWER(p_SearchTerm), '%'))
    ORDER BY m.Code ASC, m.MenuItemId ASC;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_GetMenuItemById`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_GetMenuItemById`(IN p_MenuItemId INT, IN p_CampusId INT)
BEGIN
    UPDATE `CanteenMenuItems`
    SET RemainingCapacity = DailyCapacity,
        Availability = CASE WHEN Availability = 'SoldOut' THEN 'Available' ELSE Availability END,
        LastResetDate = CURRENT_DATE(),
        UpdatedAt = UTC_TIMESTAMP()
    WHERE MenuItemId = p_MenuItemId AND CampusId = p_CampusId
      AND (LastResetDate IS NULL OR LastResetDate < CURRENT_DATE());

    SELECT m.*, co.Name AS OutletName, c.Name AS CategoryName
    FROM `CanteenMenuItems` m
    LEFT JOIN `CanteenCategories` c ON m.CategoryId = c.CategoryId
    LEFT JOIN `CanteenOutlets` co ON m.OutletId = co.OutletId
    WHERE m.MenuItemId = p_MenuItemId AND m.CampusId = p_CampusId
    LIMIT 1;

    SELECT VariantId, MenuItemId, Name, Price FROM `CanteenMenuItemVariants` WHERE MenuItemId = p_MenuItemId;
    SELECT AddonId, MenuItemId, Name, Price FROM `CanteenMenuItemAddons` WHERE MenuItemId = p_MenuItemId;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_DeleteMenuItem`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_DeleteMenuItem`(IN p_MenuItemId INT, IN p_CampusId INT)
BEGIN
    DELETE FROM `CanteenMenuItems` WHERE MenuItemId = p_MenuItemId AND CampusId = p_CampusId;
    SELECT ROW_COUNT() AS DeletedRows;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_ClearMenuItemVariants`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_ClearMenuItemVariants`(IN p_MenuItemId INT)
BEGIN
    DELETE FROM `CanteenMenuItemVariants` WHERE MenuItemId = p_MenuItemId;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_AddMenuItemVariant`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_AddMenuItemVariant`(IN p_MenuItemId INT, IN p_Name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci, IN p_Price DECIMAL(10,2))
BEGIN
    INSERT INTO `CanteenMenuItemVariants` (MenuItemId, Name, Price) VALUES (p_MenuItemId, p_Name, p_Price);
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_ClearMenuItemAddons`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_ClearMenuItemAddons`(IN p_MenuItemId INT)
BEGIN
    DELETE FROM `CanteenMenuItemAddons` WHERE MenuItemId = p_MenuItemId;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_AddMenuItemAddon`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_AddMenuItemAddon`(IN p_MenuItemId INT, IN p_Name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci, IN p_Price DECIMAL(10,2))
BEGIN
    INSERT INTO `CanteenMenuItemAddons` (MenuItemId, Name, Price) VALUES (p_MenuItemId, p_Name, p_Price);
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_ResetDailyMenuCapacity`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_ResetDailyMenuCapacity`(IN p_CampusId INT, IN p_Force BOOLEAN)
BEGIN
    UPDATE `CanteenMenuItems`
    SET RemainingCapacity = DailyCapacity,
        Availability = CASE WHEN Availability = 'SoldOut' THEN 'Available' ELSE Availability END,
        LastResetDate = CURRENT_DATE(),
        UpdatedAt = UTC_TIMESTAMP()
    WHERE (p_CampusId IS NULL OR p_CampusId = 0 OR CampusId = p_CampusId)
      AND (p_Force = TRUE OR LastResetDate IS NULL OR LastResetDate < CURRENT_DATE());

    SELECT ROW_COUNT() AS ResetCount;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_DeductMenuItemCapacity`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_DeductMenuItemCapacity`(IN p_MenuItemId INT, IN p_Quantity INT)
BEGIN
    UPDATE `CanteenMenuItems`
    SET RemainingCapacity = DailyCapacity,
        Availability = CASE WHEN Availability = 'SoldOut' THEN 'Available' ELSE Availability END,
        LastResetDate = CURRENT_DATE(),
        UpdatedAt = UTC_TIMESTAMP()
    WHERE MenuItemId = p_MenuItemId
      AND (LastResetDate IS NULL OR LastResetDate < CURRENT_DATE());

    UPDATE `CanteenMenuItems`
    SET RemainingCapacity = GREATEST(0, RemainingCapacity - p_Quantity),
        HistoricalOrderCount = HistoricalOrderCount + p_Quantity,
        Availability = CASE WHEN (RemainingCapacity - p_Quantity) <= 0 THEN 'SoldOut' ELSE Availability END,
        UpdatedAt = UTC_TIMESTAMP()
    WHERE MenuItemId = p_MenuItemId;

    SELECT MenuItemId, DailyCapacity, RemainingCapacity, Availability, HistoricalOrderCount
    FROM `CanteenMenuItems` WHERE MenuItemId = p_MenuItemId;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_RestoreMenuItemCapacity`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_RestoreMenuItemCapacity`(IN p_MenuItemId INT, IN p_Quantity INT)
BEGIN
    UPDATE `CanteenMenuItems`
    SET RemainingCapacity = LEAST(DailyCapacity, RemainingCapacity + p_Quantity),
        HistoricalOrderCount = GREATEST(0, HistoricalOrderCount - p_Quantity),
        Availability = CASE WHEN Availability = 'SoldOut' AND (RemainingCapacity + p_Quantity) > 0 THEN 'Available' ELSE Availability END,
        UpdatedAt = UTC_TIMESTAMP()
    WHERE MenuItemId = p_MenuItemId;

    SELECT MenuItemId, DailyCapacity, RemainingCapacity, Availability, HistoricalOrderCount
    FROM `CanteenMenuItems` WHERE MenuItemId = p_MenuItemId;
END $$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_Canteen_UpdateOrderStatus`;
DELIMITER $$
CREATE PROCEDURE `sp_Canteen_UpdateOrderStatus`(
    IN p_OrderId VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_Status VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    IN p_CancellationReason TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
)
BEGIN
    UPDATE `CanteenOrders`
    SET Status = p_Status,
        CancellationReason = CASE WHEN p_CancellationReason IS NOT NULL THEN p_CancellationReason ELSE CancellationReason END,
        UpdatedAt = UTC_TIMESTAMP()
    WHERE OrderId = p_OrderId;

    INSERT INTO `CanteenOrderTimelines` (OrderId, Status, Note, Timestamp)
    VALUES (p_OrderId, p_Status, CONCAT('Order status transitioned to ', p_Status), UTC_TIMESTAMP());

    SELECT OrderId, CampusId, OutletId, Status, CancellationReason, UpdatedAt
    FROM `CanteenOrders`
    WHERE OrderId = p_OrderId;
END $$
DELIMITER ;
