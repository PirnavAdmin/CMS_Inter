import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import StaffSidebar from './StaffSidebar';
import StaffHeader from './StaffHeader';
import StaffOrderNotificationCard from '../components/StaffOrderNotificationCard';
import styles from '../../../styles/layout.module.css';

export const StaffLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={styles.layoutContainer}>
      {/* Floating Accepted Order Notification Card across all Canteen Staff pages */}
      <StaffOrderNotificationCard />

      {/* Sidebar Navigation */}
      <StaffSidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {/* Main Content Area matching Admin layout */}
      <div className={styles.mainWrapper}>
        <StaffHeader onOpenSidebar={() => setSidebarOpen(true)} />
        <main className={styles.contentArea}>
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default StaffLayout;
