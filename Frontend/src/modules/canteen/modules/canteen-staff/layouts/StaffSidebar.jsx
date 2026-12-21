import React, { useState } from 'react';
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
  ChevronDown,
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
  const [openGroups, setOpenGroups] = useState({});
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
          {(() => {
            const dashItem = STAFF_NAV_CONFIG.flatMap((g) => g.items || []).find((item) => item.id === 'dashboard' || item.label?.toLowerCase() === 'dashboard');
            if (!dashItem) return null;
            const DashIcon = ICON_MAP[dashItem.icon] || LayoutDashboard;
            return (
              <NavLink
                to={dashItem.path}
                end
                onClick={onClose}
                className={`${styles.navItem} ${activeItem?.id === dashItem.id ? styles.navItemActive : ''}`}
                title={dashItem.description}
                style={{ marginTop: 4 }}
              >
                <DashIcon className={styles.navIcon} />
                <span style={{ flex: 1 }}>{dashItem.label}</span>
              </NavLink>
            );
          })()}
          {STAFF_NAV_CONFIG.map((group) => {
            const groupItems = (group.items || []).filter((item) => item.id !== 'dashboard' && item.label?.toLowerCase() !== 'dashboard');
            if (groupItems.length === 0) return null;
            const hasActive = groupItems.some((item) => activeItem?.id === item.id);
            const isGroupOpen = openGroups[group.group] !== undefined ? openGroups[group.group] : hasActive;
            return (
            <div key={group.group} className={styles.navGroup}>
              <button
                type="button"
                className={styles.navGroupLabel}
                aria-expanded={isGroupOpen}
                onClick={() => setOpenGroups((prev) => ({ ...prev, [group.group]: !isGroupOpen }))}
                style={{
                  width: '100%',
                  background: 'none',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  textAlign: 'left',
                  paddingRight: 8,
                }}
              >
                <span>{group.group}</span>
                <ChevronDown size={13} style={{ transform: isGroupOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease' }} />
              </button>
              <div
                style={{
                  display: 'grid',
                  gridTemplateRows: isGroupOpen ? '1fr' : '0fr',
                  opacity: isGroupOpen ? 1 : 0,
                  transition: 'grid-template-rows 0.22s ease, opacity 0.18s ease',
                }}
              >
                <div style={{ overflow: 'hidden', minHeight: 0 }}>
              {groupItems.map((item) => {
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
              </div>
            </div>
            );
          })}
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
