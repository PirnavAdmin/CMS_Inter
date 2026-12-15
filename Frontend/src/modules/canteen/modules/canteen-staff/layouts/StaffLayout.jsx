import React from 'react';
import { Outlet } from 'react-router-dom';
import { Boxes } from 'lucide-react';
import DashboardLayout from '@/shared/layouts/DashboardLayout/DashboardLayout.jsx';
import dashboardIcon from '@/assets/sidebar-3d/dashboard.png';
import subjectsIcon from '@/assets/sidebar-3d/subjects.png';
import attendanceIcon from '@/assets/dashboard-3d/mark-attendance.png';
import marksEvaluationIcon from '@/assets/sidebar-3d/marks-evaluation.png';
import timetableIcon from '@/assets/sidebar-3d/timetable.png';
import managementIconsSprite from '@/assets/sidebar-3d/management-icons-sprite.png';
import reimbursementIcon from '@/assets/sidebar-3d/reimbursement.svg';
import holidayManagementIcon from '@/assets/sidebar-3d/holiday-management.svg';
import staffIcon from '@/assets/dashboard-3d/teaching-staff.png';
import boardAcademicYearIcon from '@/assets/sidebar-3d/board-academic-year.png';
import { STAFF_NAV_CONFIG } from '../constants/staffNavigation';
import StaffOrderNotificationCard from '../components/StaffOrderNotificationCard';
import { CanteenNavbarOutletPill } from '../../../components/common/CanteenNavbarOutletPill';

const STAFF_ICON_MAP = {
  LayoutDashboard: dashboardIcon,
  ClipboardList: attendanceIcon,
  Flame: marksEvaluationIcon,
  UtensilsCrossed: subjectsIcon,
  Boxes,
  AlertTriangle: timetableIcon,
  CalendarCheck: { src: managementIconsSprite, position: '50% 0%' },
  CalendarOff: { src: managementIconsSprite, position: '100% 0%' },
  ReceiptIndianRupee: reimbursementIcon,
  CalendarDays: holidayManagementIcon,
  User: staffIcon,
  Settings: boardAcademicYearIcon,
};

const STAFF_MENU = STAFF_NAV_CONFIG.map((group) => ({
  section: group.group,
  items: group.items.map((item) => ({
    to: item.path,
    label: item.label,
    icon: STAFF_ICON_MAP[item.icon] || dashboardIcon,
  })),
}));

export const StaffLayout = () => {
  return (
    <DashboardLayout
      title="Canteen Staff Dashboard"
      subtitle="Orders, kitchen operations, and inventory"
      breadcrumb={[{ label: 'Campus Canteen' }, { label: 'Dashboard' }]}
      menuOverride={STAFF_MENU}
      profilePath="/canteen-staff-dashboard/profile"
      settingsPath="/canteen-staff-dashboard/settings"
      showBoardSelector={false}
      extraSelectorsSlot={<CanteenNavbarOutletPill allowSwitch />}
      hidePageHeader
    >
      <div className="canteen-staff-cms-content">
        <StaffOrderNotificationCard />
        <Outlet />
      </div>
    </DashboardLayout>
  );
};

export default StaffLayout;
