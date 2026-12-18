import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Utensils,
  X,
  LayoutDashboard,
  UtensilsCrossed,
  ShoppingBag,
  Clock,
  Boxes,
  BarChart3,
  MessageSquareWarning,
  Store,
  Layers,
  Settings,
  ChevronDown
} from 'lucide-react';
import styles from '../../styles/layout.module.css';
import { APP_CONFIG, ADMIN_NAV_CONFIG } from '../../constants/navigation';
import { useAuth } from '../../hooks/useAuth';

// Icon mapping registry
const ICON_MAP = {
  LayoutDashboard,
  UtensilsCrossed,
  ShoppingBag,
  Clock,
  Boxes,
  BarChart3,
  MessageSquareWarning,
  Store,
  Layers,
  Settings
};

export const Sidebar = ({ isOpen, onClose }) => {
  const { hasPermission } = useAuth();
  const { pathname } = useLocation();
  const [openGroups, setOpenGroups] = useState({});

  return (
    <>
      {isOpen && <div className={styles.backdrop} onClick={onClose} />}

      <aside className={`${styles.sidebar} ${isOpen ? styles.sidebarOpen : ''}`} aria-label="Main Navigation">
        <div className={styles.sidebarHeader}>
          <div className={styles.brandLogo}>
            <Utensils size={18} />
          </div>
          <div className={styles.brandInfo}>
            <span className={styles.brandTitle} title={APP_CONFIG.institutionName}>
              {APP_CONFIG.institutionName}
            </span>
          </div>
          <button
            onClick={onClose}
            className={styles.mobileMenuBtn}
            style={{ marginLeft: 'auto' }}
            title="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className={styles.sidebarNav}>
          {(() => {
            const dashItem = ADMIN_NAV_CONFIG.flatMap((g) => g.items || [])
              .find((item) => (item.id === 'dashboard' || item.label?.toLowerCase() === 'dashboard') && hasPermission(item.permission));
            if (!dashItem) return null;
            const DashIcon = ICON_MAP[dashItem.icon] || LayoutDashboard;
            return (
              <NavLink
                to={dashItem.path}
                end
                onClick={onClose}
                className={({ isActive }) =>
                  `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
                }
                title={dashItem.description}
                style={{ marginTop: 4 }}
              >
                <DashIcon className={styles.navIcon} />
                <span>{dashItem.label}</span>
              </NavLink>
            );
          })()}
          {ADMIN_NAV_CONFIG.map((group) => {
            // Filter items based on authenticated role permissions
            const visibleItems = group.items.filter(
              (item) => hasPermission(item.permission) && item.id !== 'dashboard' && item.label?.toLowerCase() !== 'dashboard'
            );
            if (visibleItems.length === 0) return null;
            const hasActive = visibleItems.some((item) => pathname === item.path || pathname.startsWith(`${item.path}/`));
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
                {visibleItems.map((item) => {
                  const IconComponent = ICON_MAP[item.icon] || Store;

                  return (
                    <NavLink
                      key={item.id}
                      to={item.path}
                      onClick={onClose}
                      className={({ isActive }) =>
                        `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
                      }
                      title={item.description}
                    >
                      <IconComponent className={styles.navIcon} />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>
      </aside>
    </>
  );
};

export default Sidebar;
