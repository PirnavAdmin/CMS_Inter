/**
 * Canteen Staff Module Exports
 */

export { StaffLayout } from './layouts/StaffLayout';
export { StaffHeader } from './layouts/StaffHeader';
export { StaffSidebar } from './layouts/StaffSidebar';
export { StaffOrderNotificationCard } from './components/StaffOrderNotificationCard';

export { StaffDashboardPage } from './pages/StaffDashboardPage';
export { StaffOrderBoardPage } from './pages/StaffOrderBoardPage';
export { KitchenDisplayPage } from './pages/KitchenDisplayPage';
export { VerifyPickupPage } from './pages/VerifyPickupPage';
export { StaffInventoryPage } from './pages/StaffInventoryPage';
export { StaffStockDetailsPage } from './pages/StaffStockDetailsPage';
export { StaffExpiryTrackingPage } from './pages/StaffExpiryTrackingPage';
export { StaffStockAlertsPage } from './pages/StaffStockAlertsPage';
export { StaffStockRequestsPage } from './pages/StaffStockRequestsPage';
export { StaffStockRequestHistoryPage } from './pages/StaffStockRequestHistoryPage';
export { StaffProfilePage } from './pages/StaffProfilePage';
export { StaffAttendancePage } from './pages/StaffAttendancePage';
export { StaffLeavePage } from './pages/StaffLeavePage';
export { StaffReimbursementPage } from './pages/StaffReimbursementPage';
export { StaffHolidaysPage } from './pages/StaffHolidaysPage';
export { StaffSettingsPage } from './pages/StaffSettingsPage';

export { useStaffOrders } from './hooks/useStaffOrders';
export { useStaffOrderNotifications } from './hooks/useStaffOrderNotifications';
export { useStaffInventory } from './hooks/useStaffInventory';
export { staffOrderService } from './services/staffOrderService';
export { staffInventoryService } from './services/staffInventoryService';
