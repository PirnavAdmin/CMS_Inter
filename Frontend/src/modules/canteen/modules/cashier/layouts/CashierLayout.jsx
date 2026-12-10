import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  ChevronDown,
  ClipboardList,
  LayoutDashboard,
  Menu,
  ReceiptText,
  X,
  LogOut,
  BarChart3,
  User,
  CalendarCheck2,
  CalendarOff,
  Wallet,
  CalendarDays,
  Sun,
  Moon,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useTheme } from '../../../app/providers/ThemeProvider';
import { useCanteensContext } from '../../../app/providers/CanteenProvider';
import { NotificationDropdown } from '../../../components/common/NotificationDropdown';
import '../styles/cashier.css';
import '../styles/cashierLayout.css';

const nav = [
  ['Dashboard', 'dashboard', LayoutDashboard],
  ['Order Management', 'orders', ClipboardList],
  ['Wallets', 'wallets', Wallet],
  ['Reports', 'reports', BarChart3]
];

const hrNav = [
  ['My Profile', 'profile', User],
  ['My Attendance', 'my-attendance', CalendarCheck2],
  ['Staff Leave', 'leave', CalendarOff],
  ['Reimbursements', 'reimbursements', Wallet],
  ['Holidays', 'holidays', CalendarDays],
];

export default function CashierLayout() {
  const [open, setOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { myAssignedOutlet, myAssignedOutletLoaded } = useCanteensContext();
  const assignedOutletName = myAssignedOutletLoaded
    ? (myAssignedOutlet?.name || 'Not Assigned')
    : (user?.outletName || user?.assignedOutletName || user?.assignedOutlet?.name || 'Not Assigned');
  const navigate = useNavigate();
  const location = useLocation();

  const isDashboard = location.pathname.replace(/\/$/, '') === '/cashier-dashboard';

  const leave = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="cashier-shell">
      {open && (
        <button
          className="cashier-backdrop"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={`cashier-sidebar ${open ? 'open' : ''}`}>
        <div className="cashier-brand">
          <ReceiptText />
          <span>
            Canteen Management
            <br />
            System
          </span>
          <button onClick={() => setOpen(false)}>
            <X />
          </button>
        </div>
        <nav>
          <div className="cashier-nav-section">Campus Canteen</div>
          {nav.map(([label, path, Icon]) => (
            <NavLink
              key={path}
              end={path === 'dashboard'}
              to={path === 'dashboard' ? '/cashier-dashboard' : `/cashier-dashboard/${path}`}
              onClick={() => setOpen(false)}
            >
              <Icon size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
          <div className="cashier-nav-section">HR &amp; Self Service</div>
          {hrNav.map(([label, path, Icon]) => (
            <NavLink
              key={path}
              to={`/cashier-dashboard/${path}`}
              onClick={() => setOpen(false)}
            >
              <Icon size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <section className="cashier-main">
        <header className="cashier-header">
          <button className="cashier-menu" onClick={() => setOpen(true)}>
            <Menu />
          </button>
          <button
            type="button"
            className="cashier-canteen"
            aria-label="Assigned canteen"
          >
            {assignedOutletName}
          </button>
          {!isDashboard && (
            <label className="cashier-search">
              <span>⌕</span>
              <input
                placeholder="Search orders, items, or bill number…"
                aria-label="Search cashier portal"
              />
            </label>
          )}
          <button
            type="button"
            className="cashier-theme-btn"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {isDark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <NotificationDropdown align="right" />
          <div className="cashier-profile">
            <button
              className="cashier-user"
              onClick={() => setProfileOpen((v) => !v)}
              aria-expanded={profileOpen}
              aria-haspopup="menu"
            >
              <span>
                {(user?.fullName || 'Cashier')
                  .split(' ')
                  .map((x) => x[0])
                  .join('')
                  .slice(0, 2)}
              </span>
              <div>
                <b>{user?.fullName || 'Cashier'}</b>
                <small>Cashier</small>
              </div>
              <ChevronDown size={16} />
            </button>
            {profileOpen && (
              <div className="cashier-profile-menu" role="menu">
                <div>
                  <b>{user?.fullName || 'Cashier'}</b>
                  <small>Cashier · {assignedOutletName}</small>
                </div>
                <Link
                  to="/cashier-dashboard/profile"
                  className="cashier-profile-link"
                  role="menuitem"
                  onClick={() => setProfileOpen(false)}
                >
                  <User size={16} /> My Profile
                </Link>
                <button onClick={leave}>
                  <LogOut size={16} /> Sign Out
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="cashier-content">
          <Outlet />
        </main>
      </section>
    </div>
  );
}