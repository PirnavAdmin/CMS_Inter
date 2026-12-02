import { GraduationCap } from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { useParentPortal } from "../context/ParentPortalContext.jsx";
import "../ParentDashboard.css";

function ParentNavbarChildren() {
  const { availableChildren, activeChildId, child, setActiveChildId, loading } = useParentPortal();
  const childrenList = (availableChildren || []).filter(Boolean);

  if (loading && childrenList.length === 0) {
    return <div className="parent-navbar-children" aria-busy="true" />;
  }

  if (childrenList.length === 0) {
    return <div className="parent-navbar-children" />;
  }

  const currentActiveId = String(activeChildId || child?.id || childrenList[0]?.id || "");

  return (
    <div className="parent-navbar-children" role="group" aria-label="Linked Children">
      {childrenList.map((c) => {
        const cid = String(c.id || c.studentId || "");
        const isActive = cid !== "" && cid === currentActiveId;
        const groupLabel = c.group ? ` (${c.group})` : "";
        return (
          <button
            key={cid}
            type="button"
            className={`parent-navbar-child-btn ${isActive ? "is-active" : ""}`}
            aria-pressed={isActive}
            onClick={() => cid && setActiveChildId(cid)}
            title={`${c.name}${groupLabel}`}
          >
            <GraduationCap size={14} className="parent-navbar-child-icon" />
            <span className="parent-navbar-child-label">
              {c.name}
              {groupLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default function ParentLayout(props) {
  return <DashboardLayout {...props} topSelectorsSlot={<ParentNavbarChildren />} />;
}
