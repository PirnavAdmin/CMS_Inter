import { customerCanteenPath } from '@/modules/canteen/utils/canteenPortalPaths.js';
import { LayoutDashboard } from 'lucide-react';

export const CUSTOMER_NAV_GROUPS = [{
  group: 'MAIN MENU',
  items: [
    { id: 'dashboard', label: 'Dashboard', path: customerCanteenPath('dashboard'), icon: LayoutDashboard }
  ]
}];
