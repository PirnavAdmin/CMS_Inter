import React, { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CanteenProviders } from '../app/providers/CanteenProviders';
import { AssignedOutletGuard } from '../components/common/AssignedOutletGuard';
import {
  StaffLayout,
  StaffDashboardPage,
  StaffOrderBoardPage,
  KitchenDisplayPage,
  VerifyPickupPage,
  StaffInventoryPage,
  StaffStockDetailsPage,
  StaffExpiryTrackingPage,
  StaffStockAlertsPage,
  StaffStockRequestsPage,
  StaffStockRequestHistoryPage,
  StaffProfilePage,
  StaffAttendancePage,
  StaffLeavePage,
  StaffReimbursementPage,
  StaffHolidaysPage,
  StaffSettingsPage,
} from '../modules/canteen-staff';

import StaffPortalAcademicCalendar from '@/shared/components/ReadOnlyAcademicCalendar/StaffPortalAcademicCalendar.jsx';
const MenuListPage = lazy(() => import('../modules/admin/menu/pages/MenuListPage'));

export default function StaffPortalRoutes() {
  return (
    <CanteenProviders>
      <Routes>
        <Route element={<StaffLayout />}>
          <Route index element={<StaffDashboardPage />} />
          <Route path="dashboard" element={<Navigate to="/canteen-staff-dashboard" replace />} />
          <Route path="board" element={<AssignedOutletGuard dashboardPath="/canteen-staff-dashboard"><StaffOrderBoardPage /></AssignedOutletGuard>} />
          <Route path="order-board" element={<Navigate to="/canteen-staff-dashboard/board" replace />} />
          <Route path="kitchen" element={<AssignedOutletGuard dashboardPath="/canteen-staff-dashboard"><KitchenDisplayPage /></AssignedOutletGuard>} />
          <Route path="kitchen-display" element={<Navigate to="/canteen-staff-dashboard/kitchen" replace />} />
          <Route path="menu" element={<AssignedOutletGuard dashboardPath="/canteen-staff-dashboard"><MenuListPage /></AssignedOutletGuard>} />
          <Route path="verify" element={<AssignedOutletGuard dashboardPath="/canteen-staff-dashboard"><VerifyPickupPage /></AssignedOutletGuard>} />
          <Route path="verify-pickup" element={<Navigate to="/canteen-staff-dashboard/verify" replace />} />
          <Route path="inventory" element={<AssignedOutletGuard dashboardPath="/canteen-staff-dashboard"><StaffInventoryPage /></AssignedOutletGuard>} />
          <Route path="inventory/expiry" element={<AssignedOutletGuard dashboardPath="/canteen-staff-dashboard"><StaffExpiryTrackingPage /></AssignedOutletGuard>} />
          <Route path="inventory/alerts" element={<Navigate to="/canteen-staff-dashboard/alerts" replace />} />
          <Route path="inventory/:itemId" element={<AssignedOutletGuard dashboardPath="/canteen-staff-dashboard"><StaffStockDetailsPage /></AssignedOutletGuard>} />
          <Route path="expiry" element={<Navigate to="/canteen-staff-dashboard/inventory/expiry" replace />} />
          <Route path="alerts" element={<AssignedOutletGuard dashboardPath="/canteen-staff-dashboard"><StaffStockAlertsPage /></AssignedOutletGuard>} />
          <Route path="stock-requests" element={<AssignedOutletGuard dashboardPath="/canteen-staff-dashboard"><StaffStockRequestsPage /></AssignedOutletGuard>} />
          <Route path="stock-requests/history" element={<AssignedOutletGuard dashboardPath="/canteen-staff-dashboard"><StaffStockRequestHistoryPage /></AssignedOutletGuard>} />
          <Route path="attendance" element={<StaffAttendancePage />} />
          <Route path="leave" element={<StaffLeavePage />} />
          <Route path="reimbursement" element={<StaffReimbursementPage />} />
          <Route path="holidays" element={<StaffHolidaysPage />} />
          <Route path="academic-calendar" element={<StaffPortalAcademicCalendar />} />
          <Route path="profile" element={<StaffProfilePage />} />
          <Route path="settings" element={<StaffSettingsPage />} />
          <Route path="*" element={<Navigate to="/canteen-staff-dashboard" replace />} />
        </Route>
      </Routes>
    </CanteenProviders>
  );
}
