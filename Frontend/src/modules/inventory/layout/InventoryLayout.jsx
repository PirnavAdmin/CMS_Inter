import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { SkeletonPage } from "@/shared/components/Skeleton.jsx";
import { X } from "lucide-react";
import { useInventory } from "../InventoryDataContext.jsx";

export default function InventoryLayout({ children }) {
  const { message, dismiss, errors, loading } = useInventory();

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
