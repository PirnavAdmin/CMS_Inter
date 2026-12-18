import CampusBrandImage from "@/shared/components/CampusBrandImage.jsx";
import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import logo from "@/assets/pirnav-colleges-logo.png";
import ThreeDIcon from "@/components/common/ThreeDIcon.jsx";
import { getAuthUser } from "@/modules/auth/authStorage.js";
import { can, ACTIONS } from "@/modules/admin/AdminRolesPermissions/permissionUtils.jsx";

const groups = [
  ["ACCOUNTANT PORTAL", [["Dashboard", "", "dashboard", "dashboard"]]],
  ["FINANCE", [
    ["Fee Management", "fees", "fee-management", "fee-management", "fee-structure"],
    ["Payment History", "payments", "fee", "fee-management", "fee-collection"],
    ["Payroll", "payroll", "payroll", "payroll"],
    ["Reimbursements", "reimbursement", "reimbursement", "reimbursement"],
    ["Attendance Impact", "payroll/attendance-impact", "staff-attendance", "payroll", "attendance-impact"],
    ["Financial Reports", "reports", "reports-analytics", "reports-analytics"],
  ]],
  ["ACCOUNT", [
    ["Academic Calendar", "academic-calendar", "timetable"],
    ["My Profile", "profile", "staff", "profile"],
    ["Settings", "settings", "settings", "settings"],
  ]],
];

export default function AccountantSidebar({ open, onClose }) {
  const authUser = getAuthUser();
  const { pathname } = useLocation();
  const [openGroups, setOpenGroups] = useState({});
  return (
    <aside className={`sp-sidebar ${open ? "is-open" : ""}`}>
      <div className="sp-brand"><CampusBrandImage src={logo} alt="Pirnav Colleges"  /></div>
      <nav>
        <NavLink
          end
          to="/accountant-dashboard"
          onClick={onClose}
          className={({ isActive }) => isActive ? "is-active" : ""}
          style={{ marginTop: 4 }}
        >
          <ThreeDIcon name="dashboard" size={20} className="accountant-nav-icon" />
          <span>Dashboard</span>
        </NavLink>
        {groups.map(([heading, links]) => {
          const visibleLinks = links.filter(([, path, , moduleKey, screenKey]) => {
            if (!path) return false;
            if (path === "payroll" || !moduleKey || moduleKey === "dashboard") return true;
            if (authUser?.permissions || authUser?.rolePermissions) {
              return can(moduleKey, ACTIONS.VIEW, authUser?.permissions, authUser, screenKey);
            }
            return true;
          });
          if (!visibleLinks.length) return null;
          const hasActiveLink = visibleLinks.some(([, path]) => {
            const base = path === "reimbursement" ? "/accountant-dashboard/reimbursements" : `/accountant-dashboard/${path}`;
            return pathname.startsWith(base);
          });
          const isGroupOpen = openGroups[heading] !== undefined ? openGroups[heading] : hasActiveLink;
          return (
            <section key={heading}>
              <button
                type="button"
                className={`sp-nav-group-btn ${isGroupOpen ? "is-open" : ""}`}
                aria-expanded={isGroupOpen}
                onClick={() => setOpenGroups((prev) => ({ ...prev, [heading]: !isGroupOpen }))}
              >
                <h2>{heading}</h2>
                <ChevronDown size={13} className="sp-nav-group-chevron" />
              </button>
              <div className={`sp-nav-group-panel ${isGroupOpen ? "is-open" : ""}`}>
                <div className="sp-nav-group-panel-inner">
              {visibleLinks.map(([label, path, iconName]) => (
              <NavLink
                key={label}
                end={!path || path === "payroll"}
                to={path === "reimbursement" ? "/accountant-dashboard/reimbursements?tab=claims" : `/accountant-dashboard${path ? `/${path}` : ""}`}
                onClick={onClose}
                className={({ isActive }) => isActive ? "is-active" : ""}
              >
                <ThreeDIcon name={iconName} size={20} className="accountant-nav-icon" />
                <span>{label}</span>
              </NavLink>
            ))}
                </div>
              </div>
            </section>
          );
        })}
      </nav>
    </aside>
  );
}
