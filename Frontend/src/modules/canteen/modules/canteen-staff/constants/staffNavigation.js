/**
 * Canteen Staff Module Navigation Configuration
 */

export const STAFF_NAV_CONFIG = [
  {
    group: 'Overview',
    items: [
      {
        id: 'staff-dashboard',
        label: 'Dashboard',
        path: '/canteen-staff-dashboard',
        icon: 'LayoutDashboard',
        badge: null,
        description: "Today's queue, live kitchen metrics & order status summary",
      },
    ],
  },
  {
    group: 'Operations',
    items: [
      {
        id: 'order-board',
        label: 'Order Management',
        path: '/canteen-staff-dashboard/board',
        icon: 'ClipboardList',
        badge: 'Live',
        description: 'Visual order workflow, acceptance & stage transitions',
      },
      {
        id: 'kitchen-display',
        label: 'Kitchen Display (KDS)',
        path: '/canteen-staff-dashboard/kitchen',
        icon: 'Flame',
        badge: null,
        description: 'Touch-friendly cooking cards, prep timers & station routing',
      },
      {
        id: 'menu-management',
        label: 'Menu Management',
        path: '/canteen-staff-dashboard/menu',
        icon: 'UtensilsCrossed',
        badge: null,
        description: 'Configure menu items, dietary classifications, daily kitchen capacities & availability',
      },
    ],
  },
  {
    group: 'Inventory & Stock',
    items: [
      {
        id: 'inventory-overview',
        label: 'Inventory Management',
        path: '/canteen-staff-dashboard/inventory',
        icon: 'Boxes',
        badge: null,
        description: 'Canteen raw materials, ingredients & stock balance',
      },
      {
        id: 'expiry-tracking',
        label: 'Expiry Tracking',
        path: '/canteen-staff-dashboard/inventory/expiry',
        icon: 'AlertTriangle',
        badge: null,
        description: 'Track expiring batches, waste reporting & safety checks',
      },
    ],
  },
  {
    group: 'Workplace & HR',
    items: [
      {
        id: 'staff-attendance',
        label: 'Attendance',
        path: '/canteen-staff-dashboard/attendance',
        icon: 'CalendarCheck',
        badge: null,
        description: 'Daily biometric punch-in/out, shift summary & attendance history',
      },
      {
        id: 'staff-leave',
        label: 'Leave Management',
        path: '/canteen-staff-dashboard/leave',
        icon: 'CalendarOff',
        badge: null,
        description: 'Apply for leave, track approval status & leave balances',
      },
      {
        id: 'staff-reimbursement',
        label: 'Reimbursement',
        path: '/canteen-staff-dashboard/reimbursement',
        icon: 'ReceiptIndianRupee',
        badge: null,
        description: 'Submit expense bills, upload receipts & track payout status',
      },
      {
        id: 'staff-holidays',
        label: 'Holidays',
        path: '/canteen-staff-dashboard/holidays',
        icon: 'CalendarDays',
        badge: null,
        description: 'View upcoming holidays, holiday calendar & campus schedule',
      },
      {
        id: 'staff-academic-calendar',
        label: 'Academic Calendar',
        path: '/canteen-staff-dashboard/academic-calendar',
        icon: 'CalendarDays',
        badge: null,
        description: 'View published campus events, staff schedules & institutional holidays',
      },
    ],
  },
  {
    group: 'Account',
    items: [
      {
        id: 'staff-profile',
        label: 'My Profile',
        path: '/canteen-staff-dashboard/profile',
        icon: 'User',
        badge: null,
        description: 'Personal details, station assignment, shift & account identity',
      },
      {
        id: 'staff-settings',
        label: 'Settings',
        path: '/canteen-staff-dashboard/settings',
        icon: 'Settings',
        badge: null,
        description: 'Theme customization and password security management',
      },
    ],
  },
];

export const STAFF_APP_CONFIG = {
  institutionName: 'Canteen Staff Portal',
  portalName: 'Canteen Staff Portal'
};

export default STAFF_NAV_CONFIG;
