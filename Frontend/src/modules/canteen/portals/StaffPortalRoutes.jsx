import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CanteenProviders } from '../app/providers/CanteenProviders';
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

export default function StaffPortalRoutes() {
  return (
    <CanteenProviders>
      <Routes>
        <Route element={<StaffLayout />}>
          <Route index element={<StaffDashboardPage />} />
          <Route path="dashboard" element={<Navigate to="/canteen-staff-dashboard" replace />} />
          <Route path="board" element={<StaffOrderBoardPage />} />
          <Route path="order-board" element={<Navigate to="/canteen-staff-dashboard/board" replace />} />
          <Route path="kitchen" element={<KitchenDisplayPage />} />
          <Route path="kitchen-display" element={<Navigate to="/canteen-staff-dashboard/kitchen" replace />} />
          <Route path="verify" element={<VerifyPickupPage />} />
          <Route path="verify-pickup" element={<Navigate to="/canteen-staff-dashboard/verify" replace />} />
          <Route path="inventory" element={<StaffInventoryPage />} />
          <Route path="inventory/expiry" element={<StaffExpiryTrackingPage />} />
          <Route path="inventory/alerts" element={<Navigate to="/canteen-staff-dashboard/alerts" replace />} />
          <Route path="inventory/:itemId" element={<StaffStockDetailsPage />} />
          <Route path="expiry" element={<Navigate to="/canteen-staff-dashboard/inventory/expiry" replace />} />
          <Route path="alerts" element={<StaffStockAlertsPage />} />
          <Route path="stock-requests" element={<StaffStockRequestsPage />} />
          <Route path="stock-requests/history" element={<StaffStockRequestHistoryPage />} />
          <Route path="attendance" element={<StaffAttendancePage />} />
          <Route path="leave" element={<StaffLeavePage />} />
          <Route path="reimbursement" element={<StaffReimbursementPage />} />
          <Route path="holidays" element={<StaffHolidaysPage />} />
          <Route path="profile" element={<StaffProfilePage />} />
          <Route path="settings" element={<StaffSettingsPage />} />
          <Route path="*" element={<Navigate to="/canteen-staff-dashboard" replace />} />
        </Route>
      </Routes>
    </CanteenProviders>
  );
}
