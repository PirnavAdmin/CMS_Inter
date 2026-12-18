import React, { useState, useEffect } from "react";
import DriverSidebar from "../components/DriverSidebar.jsx";
import DriverTopbar from "../components/DriverTopbar.jsx";
import useTheme from "@/hooks/useTheme.js";
import "@/shared/layouts/DashboardLayout/DashboardLayout.css";
import "./DriverLayout.css";

export default function DriverLayout({
  activeTab,
  onSelectTab,
  onLogout,
  children,
}) {
  const { palette } = useTheme();
  const [navOpen, setNavOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth > 900 : true
  );

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth <= 900) {
        setNavOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return (
    <div
      className={`cms-shell dp-shell is-ready ${navOpen ? "" : "nav-closed"}`}
      data-dashboard-palette={palette}
      style={{
        "--cms-current-sidebar-w": navOpen ? "var(--cms-sidebar-w, 218px)" : "var(--cms-sidebar-collapsed-w, 70px)",
      }}
    >
      <DriverSidebar
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        navOpen={navOpen}
        onClose={() => {
          if (window.innerWidth <= 900) setNavOpen(false);
        }}
      />

      <div
        className={`cms-backdrop-mobile ${navOpen ? "is-open" : ""}`}
        onClick={() => setNavOpen(false)}
      />

      <div className="cms-main">
        <DriverTopbar
          navOpen={navOpen}
          onMenuToggle={() => setNavOpen((prev) => !prev)}
          onSelectTab={onSelectTab}
          onNavigateProfile={() => onSelectTab("profile")}
          onLogout={onLogout}
        />
        <main className="cms-content dp-content">{children}</main>
      </div>
    </div>
  );
}
