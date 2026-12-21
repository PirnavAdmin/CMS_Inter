import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Building2,
  ChevronDown,
  CheckCircle2,
  User,
  Palette,
  Settings,
  LogOut,
} from "lucide-react";
import navbarMenuIcon from "@/assets/navbar-3d/menu.png";
import navbarSearchIcon from "@/assets/navbar-3d/search.png";
import navbarAcademicYearIcon from "@/assets/navbar-3d/academic-year.png";
import ThemeToggle from "@/shared/components/ThemeToggle.jsx";
import ThemePalettePicker from "@/shared/components/ThemePalettePicker.jsx";
import TransparentAvatar from "@/shared/components/TransparentAvatar.jsx";
import NotificationBell from "@/components/common/NotificationBell.jsx";
import ThreeDIcon from "@/components/common/ThreeDIcon.jsx";
import { useDriverData } from "../DriverDataContext.jsx";
import { useCampusContext } from "../../../context/CampusContext.jsx";
import { useEffectivePermissions } from "@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js";

const DRIVER_SEARCH_MODULES = [
  { id: "home", label: "Dashboard", group: "MAIN", icon: "dashboard", keywords: "home overview driver dashboard" },
  { id: "trips", label: "Today's Trips", group: "DAILY OPERATIONS", icon: "transport", keywords: "trips morning evening pickup drop" },
  { id: "route", label: "My Route & Stops", group: "DAILY OPERATIONS", icon: "campus", keywords: "route stops map schedule" },
  { id: "gps", label: "Live Navigation", group: "DAILY OPERATIONS", icon: "campus", keywords: "gps navigation tracking live" },
  { id: "students", label: "Student Manifest", group: "DAILY OPERATIONS", icon: "students", keywords: "students boarding manifest" },
  { id: "attendance", label: "My Attendance", group: "MY WORKSPACE", icon: "staff-attendance", moduleKey: "staff-attendance", screenKey: "my-attendance", keywords: "attendance check in" },
  { id: "leave", label: "Leave Management", group: "MY WORKSPACE", icon: "staff-leave", moduleKey: "staff-leave-management", screenKey: "staff-leave", keywords: "leave apply balance" },
  { id: "payslips", label: "My Payslips", group: "MY WORKSPACE", icon: "payroll", moduleKey: "payroll", keywords: "salary payslip payroll" },
  { id: "reports", label: "Trip Reports", group: "MY WORKSPACE", icon: "reports-analytics", moduleKey: "reports-analytics", keywords: "reports logs analytics" },
  { id: "holidays", label: "Holidays", group: "MY WORKSPACE", icon: "holidays", moduleKey: "holiday-management", keywords: "holidays calendar" },
  { id: "academic-calendar", label: "Academic Calendar", group: "MY WORKSPACE", icon: "timetable", keywords: "academic calendar events" },
  { id: "canteen", label: "Canteen", group: "CAMPUS SERVICES", icon: "fee-management", keywords: "canteen food menu order wallet" },
  { id: "profile", label: "Driver Profile", group: "ACCOUNT", icon: "staff", moduleKey: "profile", keywords: "profile documents license" },
  { id: "settings", label: "Settings", group: "ACCOUNT", icon: "settings", moduleKey: "settings", keywords: "settings theme preferences" },
];

const NavbarIcon = ({ src }) => (
  <img
    src={src}
    alt=""
    aria-hidden="true"
    style={{ width: 18, height: 18, objectFit: "contain", flexShrink: 0, display: "block" }}
  />
);

export default function DriverTopbar({
  navOpen = true,
  onMenuToggle,
  onSelectTab,
  onNavigateProfile,
  onLogout,
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [campusOpen, setCampusOpen] = useState(false);
  const [yearOpen, setYearOpen] = useState(false);
  const [contextModalOpen, setContextModalOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [themePaletteOpen, setThemePaletteOpen] = useState(false);

  const searchRef = useRef(null);
  const campusRef = useRef(null);
  const yearRef = useRef(null);
  const contextModalRef = useRef(null);
  const profileRef = useRef(null);

  const { driverProfile } = useDriverData();
  const { canView, loading: permsLoading, permissions } = useEffectivePermissions();
  const {
    activeCampuses,
    campuses,
    selectedCampus,
    setSelectedCampus,
    academicYears = [],
    academicYearsLoading = false,
    selectedAcademicYear,
    setSelectedAcademicYear,
  } = useCampusContext();

  const campusOptions = activeCampuses?.length ? activeCampuses : campuses || [];
  const yearOptions = Array.isArray(academicYears) ? academicYears : [];

  const searchableModules = useMemo(() => {
    return DRIVER_SEARCH_MODULES.filter((item) => {
      if (!item.moduleKey || item.moduleKey === "dashboard") return true;
      if (permsLoading && (!Array.isArray(permissions) || permissions.length === 0)) return false;
      return canView(item.moduleKey, item.screenKey || null);
    });
  }, [canView, permsLoading, permissions]);

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchableModules.slice(0, 8);
    return searchableModules.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.keywords && item.keywords.includes(q))
    );
  }, [searchQuery, searchableModules]);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (searchRef.current && !searchRef.current.contains(event.target)) setSearchOpen(false);
      if (campusRef.current && !campusRef.current.contains(event.target)) setCampusOpen(false);
      if (yearRef.current && !yearRef.current.contains(event.target)) setYearOpen(false);
      if (contextModalRef.current && !contextModalRef.current.contains(event.target)) setContextModalOpen(false);
      if (profileRef.current && !profileRef.current.contains(event.target)) setProfileOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setSearchOpen(false);
        setCampusOpen(false);
        setYearOpen(false);
        setContextModalOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const campusDisplayName =
    selectedCampus?.name || selectedCampus?.campusName || selectedCampus?.code || "Select Campus";
  const yearDisplayName =
    selectedAcademicYear?.name ||
    selectedAcademicYear?.label ||
    selectedAcademicYear?.code ||
    (academicYearsLoading ? "Loading years..." : "Academic Year");

  const normalize = (s) => String(s || "").trim().replace(/[–—]/g, "-").replace(/\s+/g, "").toLowerCase();

  return (
    <header className="cms-topbar">
      <button
        className="cms-icon-btn cms-menu-toggle"
        type="button"
        onClick={onMenuToggle}
        aria-label={navOpen ? "Close sidebar" : "Open sidebar"}
        aria-expanded={navOpen}
      >
        <NavbarIcon src={navbarMenuIcon} />
      </button>

      <div className="cms-search-wrap" ref={searchRef}>
        <div className="cms-search-top">
          <NavbarIcon src={navbarSearchIcon} />
          <input
            type="search"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Search pages and modules..."
            aria-label="Search pages and modules"
          />
        </div>
        {searchOpen && (
          <div className="cms-search-panel">
            {filteredModules.length > 0 ? (
              filteredModules.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="cms-search-item"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onSelectTab?.(item.id);
                    setSearchQuery("");
                    setSearchOpen(false);
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <ThreeDIcon name={item.icon} size={16} />
                    <span>{item.label}</span>
                  </span>
                  <small>{item.group}</small>
                </button>
              ))
            ) : (
              <div className="cms-search-empty">No matching pages</div>
            )}
          </div>
        )}
      </div>

      <div className="cms-top-actions" ref={profileRef}>
        {/* Responsive Compact Context Selector (smaller screens) */}
        <div className="cms-academic-dropdown-wrap cms-context-compact-wrap" ref={contextModalRef}>
          <button
            type="button"
            className={`cms-academic-btn cms-context-compact-btn ${contextModalOpen ? "is-open" : ""}`}
            onClick={() => {
              setContextModalOpen((v) => !v);
              setCampusOpen(false);
              setYearOpen(false);
              setProfileOpen(false);
            }}
            aria-label="Select Campus and Academic Year"
            aria-expanded={contextModalOpen}
          >
            <div className="cms-academic-btn-icon">
              <Building2 size={15} color="var(--cms-primary)" />
            </div>
            <div className="cms-academic-btn-text">
              <span className="cms-academic-btn-label">Campus &amp; Year</span>
              <span className="cms-academic-btn-value">
                {(selectedCampus?.code || selectedCampus?.name || "Campus")} • {yearDisplayName}
              </span>
            </div>
            <ChevronDown size={12} className="cms-academic-btn-arrow" />
          </button>

          {contextModalOpen && (
            <div className="cms-academic-dropdown-panel cms-context-modal" role="dialog" aria-label="Select Campus and Academic Year">
              <div className="cms-context-section">
                <div className="cms-academic-panel-header">Campus</div>
                <div className="cms-academic-panel-list">
                  {campusOptions.length ? (
                    campusOptions.map((campus) => {
                      const campusId = campus.id ?? campus.campusId;
                      const selectedId = selectedCampus?.id ?? selectedCampus?.campusId;
                      const isSelected = String(campusId) === String(selectedId);
                      const label = campus.name || campus.campusName || campus.code || "Campus";
                      return (
                        <button
                          key={campusId}
                          type="button"
                          className={`cms-academic-panel-item ${isSelected ? "is-selected" : ""}`}
                          onClick={() => {
                            setSelectedCampus(campus);
                            setContextModalOpen(false);
                          }}
                        >
                          <span className="cms-academic-item-name">{label}</span>
                          {isSelected && <CheckCircle2 size={16} className="cms-academic-check" />}
                        </button>
                      );
                    })
                  ) : (
                    <div className="cms-academic-panel-empty">No active campuses</div>
                  )}
                </div>
              </div>

              <div className="cms-context-section">
                <div className="cms-academic-panel-header">Academic Year</div>
                <div className="cms-academic-panel-list">
                  {academicYearsLoading ? (
                    <div className="cms-academic-panel-empty">Loading years...</div>
                  ) : !yearOptions.length ? (
                    <div className="cms-academic-panel-empty">No academic years</div>
                  ) : (
                    yearOptions.map((y) => {
                      const selectedYearId =
                        selectedAcademicYear?.academicYearId ??
                        selectedAcademicYear?.AcademicYearId ??
                        selectedAcademicYear?.id;
                      const optionYearId = y.academicYearId ?? y.AcademicYearId ?? y.id;
                      const isSelected =
                        selectedYearId != null && optionYearId != null
                          ? String(selectedYearId) === String(optionYearId)
                          : normalize(selectedAcademicYear?.code) === normalize(y.code) ||
                            normalize(selectedAcademicYear?.name) === normalize(y.name) ||
                            normalize(selectedAcademicYear?.label) === normalize(y.label);
                      const label = y.name || y.label || y.code || "Academic Year";
                      return (
                        <button
                          key={optionYearId || label}
                          type="button"
                          className={`cms-academic-panel-item ${isSelected ? "is-selected" : ""}`}
                          onClick={() => {
                            setSelectedAcademicYear?.(y);
                            setContextModalOpen(false);
                          }}
                        >
                          <span className="cms-academic-item-name">{label}</span>
                          {isSelected && <CheckCircle2 size={16} className="cms-academic-check" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Desktop Campus & Academic Year Selectors */}
        <div className="cms-academic-selectors">
          <div className="cms-academic-dropdown-wrap" ref={campusRef}>
            <button
              type="button"
              className={`cms-academic-btn ${campusOpen ? "is-open" : ""}`}
              onClick={() => {
                setCampusOpen((v) => !v);
                setYearOpen(false);
                setProfileOpen(false);
              }}
              disabled={!campusOptions.length}
              aria-label="Select Campus"
              aria-expanded={campusOpen}
            >
              <div className="cms-academic-btn-icon">
                <Building2 size={16} color="var(--cms-primary)" />
              </div>
              <div className="cms-academic-btn-text">
                <span className="cms-academic-btn-label">Campus</span>
                <span className="cms-academic-btn-value">{campusDisplayName}</span>
              </div>
              <ChevronDown size={12} className="cms-academic-btn-arrow" />
            </button>

            {campusOpen && (
              <div className="cms-academic-dropdown-panel">
                <div className="cms-academic-panel-header">Select Campus</div>
                <div className="cms-academic-panel-list">
                  {campusOptions.length ? (
                    campusOptions.map((campus) => {
                      const campusId = campus.id ?? campus.campusId;
                      const selectedId = selectedCampus?.id ?? selectedCampus?.campusId;
                      const isSelected = String(campusId) === String(selectedId);
                      const label = campus.name || campus.campusName || campus.code || "Campus";
                      return (
                        <button
                          key={campusId}
                          type="button"
                          className={`cms-academic-panel-item ${isSelected ? "is-selected" : ""}`}
                          onClick={() => {
                            setSelectedCampus(campus);
                            setCampusOpen(false);
                          }}
                        >
                          <span className="cms-academic-item-name">{label}</span>
                          {isSelected && <CheckCircle2 size={16} className="cms-academic-check" />}
                        </button>
                      );
                    })
                  ) : (
                    <div className="cms-academic-panel-empty">No active campuses available</div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="cms-academic-dropdown-wrap" ref={yearRef}>
            <button
              type="button"
              className={`cms-academic-btn ${yearOpen ? "is-open" : ""}`}
              onClick={() => {
                setYearOpen((v) => !v);
                setCampusOpen(false);
                setProfileOpen(false);
              }}
              disabled={academicYearsLoading || !yearOptions.length}
              aria-label="Select Academic Year"
              aria-expanded={yearOpen}
            >
              <div className="cms-academic-btn-icon">
                <NavbarIcon src={navbarAcademicYearIcon} />
              </div>
              <div className="cms-academic-btn-text">
                <span className="cms-academic-btn-label">Academic Year</span>
                <span className="cms-academic-btn-value">{yearDisplayName}</span>
              </div>
              <ChevronDown size={12} className="cms-academic-btn-arrow" />
            </button>

            {yearOpen && (
              <div className="cms-academic-dropdown-panel">
                <div className="cms-academic-panel-header">Select Academic Year</div>
                <div className="cms-academic-panel-list">
                  {academicYearsLoading ? (
                    <div className="cms-academic-panel-empty">Loading academic years...</div>
                  ) : !yearOptions.length ? (
                    <div className="cms-academic-panel-empty">No active academic years available</div>
                  ) : (
                    yearOptions.map((y) => {
                      const selectedYearId =
                        selectedAcademicYear?.academicYearId ??
                        selectedAcademicYear?.AcademicYearId ??
                        selectedAcademicYear?.id;
                      const optionYearId = y.academicYearId ?? y.AcademicYearId ?? y.id;
                      const isSelected =
                        selectedYearId != null && optionYearId != null
                          ? String(selectedYearId) === String(optionYearId)
                          : normalize(selectedAcademicYear?.code) === normalize(y.code) ||
                            normalize(selectedAcademicYear?.name) === normalize(y.name) ||
                            normalize(selectedAcademicYear?.label) === normalize(y.label);
                      const label = y.name || y.label || y.code || "Academic Year";
                      return (
                        <button
                          key={optionYearId || label}
                          type="button"
                          className={`cms-academic-panel-item ${isSelected ? "is-selected" : ""}`}
                          onClick={() => {
                            setSelectedAcademicYear?.(y);
                            setYearOpen(false);
                          }}
                        >
                          <span className="cms-academic-item-name">{label}</span>
                          {isSelected && <CheckCircle2 size={16} className="cms-academic-check" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <ThemeToggle variant="dashboard" />
        <NotificationBell />

        <button
          type="button"
          className="cms-profile-btn"
          aria-label={driverProfile.name || "Profile"}
          title={driverProfile.name || "Profile"}
          onClick={() => {
            setProfileOpen((v) => !v);
            setCampusOpen(false);
            setYearOpen(false);
            setContextModalOpen(false);
          }}
        >
          <TransparentAvatar size={32} className="cms-avatar" />
        </button>

        {profileOpen && (
          <div className="cms-dropdown">
            <div className="cms-dropdown-head">
              <strong title={driverProfile.name}>{driverProfile.name}</strong>
              <div style={{ fontSize: 12, color: "var(--cms-muted)" }}>{driverProfile.email}</div>
              <div style={{ fontSize: 12, color: "var(--cms-muted)", marginTop: 3 }}>
                Driver · {driverProfile.employeeId}
              </div>
            </div>
            <button
              type="button"
              className="cms-dropdown-item"
              onClick={() => {
                setProfileOpen(false);
                onNavigateProfile?.();
              }}
            >
              <User size={15} /> My Profile
            </button>
            <button
              type="button"
              className="cms-dropdown-item"
              onClick={() => {
                setProfileOpen(false);
                setThemePaletteOpen(true);
              }}
            >
              <Palette size={15} /> Theme Appearance
            </button>
            <button
              type="button"
              className="cms-dropdown-item"
              onClick={() => {
                setProfileOpen(false);
                onSelectTab?.("settings");
              }}
            >
              <Settings size={15} /> Settings
            </button>
            <button
              type="button"
              className="cms-dropdown-item"
              style={{ color: "#e5484d" }}
              onClick={() => {
                setProfileOpen(false);
                onLogout?.();
              }}
            >
              <LogOut size={15} /> Logout
            </button>
          </div>
        )}
      </div>

      <ThemePalettePicker open={themePaletteOpen} onOpenChange={setThemePaletteOpen} hideTrigger={true} />
    </header>
  );
}
