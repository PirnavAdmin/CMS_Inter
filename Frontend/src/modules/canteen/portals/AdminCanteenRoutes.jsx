import React, { lazy, Suspense } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import DashboardLayout from '@/shared/layouts/DashboardLayout/DashboardLayout.jsx';
import { CanteenProviders } from '../app/providers/CanteenProviders';

const DashboardPage = lazy(() => import('../modules/admin/dashboard/pages/DashboardPage'));
const MenuListPage = lazy(() => import('../modules/admin/menu/pages/MenuListPage'));
const OrderListPage = lazy(() => import('../modules/admin/orders/pages/OrderListPage'));
const InventoryPage = lazy(() => import('../modules/admin/inventory/pages/InventoryPage'));
const ReportsPage = lazy(() => import('../modules/admin/reports/pages/ReportsPage'));
const FeedbackPage = lazy(() => import('../modules/admin/feedback/pages/FeedbackPage'));
const CanteenListPage = lazy(() => import('../modules/admin/outlets/pages/CanteenListPage'));
const AddCanteenPage = lazy(() => import('../modules/admin/outlets/pages/AddCanteenPage'));
const EditCanteenPage = lazy(() => import('../modules/admin/outlets/pages/EditCanteenPage'));
const CanteenDetailsPage = lazy(() => import('../modules/admin/outlets/pages/CanteenDetailsPage'));
const CategoryListPage = lazy(() => import('../modules/admin/categories/pages/CategoryListPage'));
const AddCategoryPage = lazy(() => import('../modules/admin/categories/pages/AddCategoryPage'));
const EditCategoryPage = lazy(() => import('../modules/admin/categories/pages/EditCategoryPage'));
const CategoryDetailsPage = lazy(() => import('../modules/admin/categories/pages/CategoryDetailsPage'));
const SettingsPage = lazy(() => import('../modules/admin/settings/pages/SettingsPage'));

const ADMIN_CANTEEN_TABS = [
  { label: 'Dashboard', to: '/admin-dashboard/canteen', end: true },
  { label: 'Menu', to: '/admin-dashboard/canteen/menu' },
  { label: 'Orders', to: '/admin-dashboard/canteen/orders' },
  { label: 'Inventory', to: '/admin-dashboard/canteen/inventory' },
  { label: 'Outlets', to: '/admin-dashboard/canteen/outlets' },
  { label: 'Categories', to: '/admin-dashboard/canteen/categories' },
  { label: 'Reports', to: '/admin-dashboard/canteen/reports' },
  { label: 'Feedback', to: '/admin-dashboard/canteen/feedback' },
  { label: 'Settings', to: '/admin-dashboard/canteen/settings' },
];

export default function AdminCanteenRoutes() {
  return (
    <DashboardLayout
      title="Canteen Management"
      subtitle="Outlets, Menus, Orders, Inventory & Reports"
      breadcrumb={[{ label: 'Campus Services' }, { label: 'Canteen Management' }]}
    >
      <CanteenProviders embedded>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
          <nav
            aria-label="Canteen sections"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              padding: '8px',
              borderRadius: '12px',
              background: 'var(--bg-surface, #ffffff)',
              border: '1px solid var(--border-color, #e2e8f0)',
              boxShadow: 'var(--shadow-xs)',
            }}
          >
            {ADMIN_CANTEEN_TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                style={({ isActive }) => ({
                  padding: '7px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                  textDecoration: 'none',
                  background: isActive ? 'var(--cms-primary, var(--color-accent, #2563eb))' : 'transparent',
                  color: isActive ? '#ffffff' : 'var(--text-secondary, #475569)',
                  transition: 'all 150ms ease',
                })}
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>

          <Suspense fallback={<div style={{ padding: '24px' }}>Loading Canteen module...</div>}>
            <Routes>
              <Route index element={<DashboardPage />} />
              <Route path="dashboard" element={<Navigate to="/admin-dashboard/canteen" replace />} />
              <Route path="menu" element={<MenuListPage />} />
              <Route path="orders" element={<OrderListPage />} />
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="feedback" element={<FeedbackPage />} />
              <Route path="outlets" element={<CanteenListPage />} />
              <Route path="outlets/create" element={<AddCanteenPage />} />
              <Route path="outlets/:id" element={<CanteenDetailsPage />} />
              <Route path="outlets/:id/edit" element={<EditCanteenPage />} />
              <Route path="categories" element={<CategoryListPage />} />
              <Route path="categories/create" element={<AddCategoryPage />} />
              <Route path="categories/:id" element={<CategoryDetailsPage />} />
              <Route path="categories/:id/edit" element={<EditCategoryPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/admin-dashboard/canteen" replace />} />
            </Routes>
          </Suspense>
        </div>
      </CanteenProviders>
    </DashboardLayout>
  );
}
