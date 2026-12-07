import React, { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CanteenProviders } from '../app/providers/CanteenProviders';
import CashierLayout from '../modules/cashier/layouts/CashierLayout';
import CashierDashboardPage from '../modules/cashier/pages/CashierDashboardPage';
import CashierReportsPage from '../modules/cashier/pages/CashierReportsPage';

const OrderListPage = lazy(() => import('../modules/admin/orders/pages/OrderListPage'));
const WalletManagementPage = lazy(() => import('../modules/admin/wallets/pages/WalletManagementPage'));

export default function CashierPortalRoutes() {
  return (
    <CanteenProviders>
      <Suspense fallback={<div style={{ padding: '24px' }}>Loading Cashier POS...</div>}>
        <Routes>
          <Route element={<CashierLayout />}>
            <Route index element={<CashierDashboardPage />} />
            <Route path="dashboard" element={<Navigate to="/cashier-dashboard" replace />} />
            <Route path="pos" element={<Navigate to="/cashier-dashboard" replace />} />
            <Route path="orders" element={<OrderListPage cashierMode />} />
            <Route path="wallets" element={<WalletManagementPage cashierMode />} />
            <Route path="reports" element={<CashierReportsPage />} />
            <Route path="*" element={<Navigate to="/cashier-dashboard" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </CanteenProviders>
  );
}
