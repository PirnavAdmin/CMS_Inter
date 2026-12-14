import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Utensils,
  UtensilsCrossed,
  X,
  LayoutDashboard,
  ClipboardList,
  Flame,
  Boxes,
  AlertTriangle,
  CalendarCheck,
  CalendarOff,
  ReceiptIndianRupee,
  CalendarDays,
  User,
  Settings,
} from 'lucide-react';
import styles from '../../../styles/layout.module.css';
import { STAFF_NAV_CONFIG, STAFF_APP_CONFIG } from '../constants/staffNavigation';
import { useStaffOutlet } from '../hooks/useStaffOutlet';
import { useAuth } from '../../../app/providers/AuthProvider';

const ICON_MAP = {
  LayoutDashboard,
  ClipboardList,
  Flame,
  UtensilsCrossed,
  Package: Boxes,
  Boxes,
  AlertTriangle,
  CalendarCheck,
  CalendarOff,
  ReceiptIndianRupee,
  CalendarDays,
  User,
  Settings,
};

export const StaffSidebar = ({ isOpen, onClose }) => {
  const { pathname } = useLocation();
  const { activeOutletName, selectedOutletObj, outletsLoading } = useStaffOutlet();
  const { user } = useAuth();
  const brandTitle = user?.collegeName || STAFF_APP_CONFIG.institutionName;
  const outletStatus = selectedOutletObj?.status || (outletsLoading ? 'Connecting...' : 'Online');
  const normalizedPathname = pathname.replace(/\/+$/, '') || '/';
  const activeItem = STAFF_NAV_CONFIG
    .flatMap((group) => group.items || [])
    .filter((item) => {
      const itemPath = item.path.replace(/\/+$/, '') || '/';
      return normalizedPathname === itemPath || normalizedPathname.startsWith(`${itemPath}/`);
    })
    .sort((first, second) => second.path.length - first.path.length)[0];

  return (
    <>
      {isOpen && <div className={styles.backdrop} onClick={onClose} />}

      <aside className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ''}`} aria-label="Staff Navigation">
        {/* Brand Header matching Admin Sidebar */}
        <div className={styles.sidebarHeader}>
          <div className={styles.brandLogo}>
            <Utensils size={18} />
          </div>
          <div className={styles.brandInfo}>
            <span className={styles.brandTitle} title={brandTitle}>
              {brandTitle}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={styles.mobileMenuBtn}
            style={{ marginLeft: 'auto' }}
            title="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation links matching Admin Sidebar */}
        <nav className={styles.sidebarNav}>
          {STAFF_NAV_CONFIG.filter((group) => group.items && group.items.length > 0).map((group) => (
            <div key={group.group} className={styles.navGroup}>
              <div className={styles.navGroupLabel}>{group.group}</div>
              {group.items.map((item) => {
                const IconComponent = ICON_MAP[item.icon] || ClipboardList;

                return (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    end
                    onClick={onClose}
                    className={`${styles.navItem} ${activeItem?.id === item.id ? styles.navItemActive : ''}`}
                    title={item.description}
                  >
                    <IconComponent className={styles.navIcon} />
                    <span style={{ flex: 1 }}>{item.label}</span>
                    {item.badge && (
                      <span style={{
                        fontSize: '10px',
                        padding: '1px 6px',
                        borderRadius: 'var(--border-radius-full)',
                        fontWeight: 700,
                        backgroundColor: 'var(--color-success)',
                        color: '#ffffff'
                      }}>
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Live Outlet Footer */}
        <div className={styles.sidebarFooter}>
          <div className={styles.institutionBadge}>
            <span className={styles.institutionName}>
              {activeOutletName || (outletsLoading ? 'Loading outlet...' : 'Canteen Operations')}
            </span>
            <span className={styles.institutionStatus}>
              <span className={styles.statusDot} />
              {selectedOutletObj?.code ? `${selectedOutletObj.code} • ${outletStatus}` : outletStatus}
            </span>
          </div>
        </div>
      </aside>
    </>
  );
};

export default StaffSidebar;
