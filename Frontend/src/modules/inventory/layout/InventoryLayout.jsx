import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { SkeletonPage } from "@/shared/components/Skeleton.jsx";
import { X } from "lucide-react";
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
  ["leave", "Leave Management", "staff-leave", "my-leave"],
  ["payslips", "My Payslips", "payroll", "my-payslips"],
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
    <DashboardLayout hidePageHeader>
      <div className="ip-shell">
        <div className="ip-content">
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
        </div>
      </div>
    </DashboardLayout>
  );
}
