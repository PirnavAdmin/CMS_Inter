import NotificationBell from '@/components/common/NotificationBell.jsx';
import { SkeletonPage } from "@/shared/components/Skeleton.jsx";
import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { LogOut, Menu, X } from "lucide-react";
import CampusBrandImage from "@/shared/components/CampusBrandImage.jsx";
import logo from "@/assets/pirnav-colleges-logo.png";
import ThreeDIcon from "@/components/common/ThreeDIcon.jsx";
import { inventoryLogout } from "../data/inventorySession.js";
import { useInventory } from "../InventoryDataContext.jsx";
import { useEffectivePermissions } from "@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js";

const menu = [
  ["", "Dashboard", "dashboard", "dashboard"],
  ["items", "Items", "inventory", "inventory-management"],
  ["stock-in", "Stock In", "stock-in", "inventory-management"],
  ["stock-out", "Stock Out", "stock-out", "inventory-management"],
  ["suppliers", "Suppliers", "suppliers", "inventory-management"],
  ["categories", "Categories", "categories", "inventory-management"],
  ["orders", "Purchase Orders", "orders", "inventory-management"],
  ["returns", "Returns", "returns", "inventory-management"],
  ["reports", "Reports", "reports-analytics", "inventory-management"],
  ["leave", "Leave Management", "staff-leave", "staff-leave-management"],
  ["payslips", "My Payslips", "payroll", "payroll"],
  ["academic-calendar", "Academic Calendar", "timetable"],
  ["notifications", "Notifications", "notifications", "dashboard"],
  ["profile", "Profile", "staff", "profile"],
  ["settings", "Settings", "settings", "settings"],
];

export default function InventoryLayout({ children }) {
  const [open, setOpen] = useState(false);
  const { state, message, dismiss, errors, loading } = useInventory();
  const navigate = useNavigate();
  const unread =
    (state.preferences.lowStock
      ? state.items.filter(
          (i) =>
            i.status === "Active" &&
            i.quantity < i.minStock &&
            !state.readNotifications.includes(i.id),
        ).length
      : 0) +
    (state.preferences.orderUpdates
      ? state.orders.filter(
          (o) => o.status === "Pending" && !state.readNotifications.includes(o.id),
        ).length
      : 0);

  const { canView, loading: permsLoading, permissions } = useEffectivePermissions();
  // Personal self-service items stay accessible to authenticated Inventory staff
  // (backend endpoints continue enforcing real data-level authorization).
  const SELF_SERVICE_PATHS = new Set(["", "leave", "payslips", "academic-calendar", "notifications", "profile"]);
  const visibleMenu = menu.filter(([path, , , moduleKey]) => {
    if (SELF_SERVICE_PATHS.has(path) || !moduleKey || moduleKey === "dashboard") return true;
    if (permsLoading && (!Array.isArray(permissions) || permissions.length === 0)) return false;
    return canView(moduleKey);
  });

  return (
    <div className="ip-shell">
      {open && (
        <button
          className="ip-backdrop"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={`ip-sidebar ${open ? "is-open" : ""}`}>
        <div className="ip-brand">
          <CampusBrandImage slot="dashboardLogo" alt="Pirnav College" />
          <button className="ip-mobile" aria-label="Close menu" onClick={() => setOpen(false)}>
            <X />
          </button>
        </div>
        <div className="ip-portal">
          <ThreeDIcon name="inventory" size={24} />
          <div>
            <strong>INVENTORY PORTAL</strong>
            <small>Stores & Asset Management</small>
          </div>
        </div>
        <nav aria-label="Inventory navigation">
          {visibleMenu.map(([path, label, iconName]) => (
            <NavLink
              key={label}
              end
              to={`/inventory-dashboard${path ? `/${path}` : ""}`}
              onClick={() => setOpen(false)}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              <ThreeDIcon name={iconName} size={20} className="ip-nav-3d-icon" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="ip-sidebar-foot">
          <strong>{state.profile.name}</strong>
          <small>{state.profile.employeeId} · Store Manager</small>
          <button
            onClick={() => {
              inventoryLogout();
              navigate("/login", { replace: true });
            }}
          >
            <LogOut size={18} />
            Sign Out
          </button>
        </div>
      </aside>
      <div className="ip-workspace">
        <header className="ip-topbar">
          <button className="ip-mobile" aria-label="Open menu" onClick={() => setOpen(true)}>
            <Menu />
          </button>
          <strong>
            Pirnav College <span>/ Inventory Management</span>
          </strong>
          <div className="ip-topbar-right">
            <span className="ip-date">
              {new Date().toLocaleDateString("en-IN", {
                timeZone: "Asia/Kolkata",
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
            <NotificationBell />
            <NavLink to="/inventory-dashboard/profile" className="ip-user">
              <span>IM</span>
              <div>
                <strong>{state.profile.name}</strong>
                <small>Inventory Manager</small>
              </div>
            </NavLink>
          </div>
        </header>
        <main className="ip-content">
          <div className="ip-demo">
            Inventory portal · Connected to the college inventory server
          </div>
          {message && (
            <div className="ip-toast" role="status">
              {message}
              <button aria-label="Dismiss message" onClick={dismiss}>
                <X size={16} />
              </button>
            </div>
          )}
          {loading && <SkeletonPage variant="dashboard" columns={4} rows={4} />}
          {Object.entries(errors).map(([service, error]) => (
            <p key={service} className="ip-error" role="alert">
              {service}: {error}
            </p>
          ))}
          <div style={{ display: loading ? "none" : "contents" }}>{children}</div>
        </main>
      </div>
    </div>
  );
}
