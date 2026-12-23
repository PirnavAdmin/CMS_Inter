import { SkeletonPage } from "@/shared/components/Skeleton.jsx";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveModuleSync } from "@/hooks/useLiveModuleSync.js";
import { Link, useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  AlertTriangle,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  Filter,
  Globe,
  GraduationCap,
  Layers,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  Users,
  X,
  XCircle,
} from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { ConfirmDialog, Loader, StatusBadge, Toast } from "@/shared/components/Ui.jsx";
import {
  ACTION_LABELS,
  ACTIONS,
  ALL_PERMISSION_MODULES,
  PERMISSION_PRESETS,
  PRESET_LABELS,
} from "@/modules/admin/AdminRolesPermissions/rolesPermissions.constants.js";
import {
  assignRoleToUser,
  cloneRole,
  createRole,
  deleteRole,
  updateRole,
  exportPermissionsToCsv,
  getRoleEligibleModules,
  getModulesAndPermissions,
  getRolePermissions,
  getRoles,
  getRoleMembers,
  getUserPermissions,
  getUserRoleDetails,
  getUserRoleAssignments,
  getDepartmentLookup,
  getDesignationLookup,
  createQuickDepartment,
  createQuickDesignation,
  removeRoleFromUser,
  updateRolePermissions,
  updateUserPermissions,
  updateUserStatus,
} from "@/modules/admin/AdminRolesPermissions/rolesPermissions.service.js";
import {
  normalizeModuleKey,
  getPresetActions,
  normalizeActionKey,
  normalizePermissionPayload,
  normalizeRoleCode,
  togglePermissionAction,
} from "@/modules/admin/AdminRolesPermissions/permissionUtils.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { getAuthUser } from "@/modules/auth/authStorage.js";
import "./RolesPermissionsPage.css";

const parseNumericId = (val) => {
  if (val === undefined || val === null || val === "") return undefined;
  if (typeof val === "number" && !isNaN(val)) return val;
  const digits = String(val).replace(/\D/g, "");
  return digits ? parseInt(digits, 10) : undefined;
};

const PAGE_SIZE = 8;
const ROLE_CODES_HIDDEN_FROM_ASSIGNMENT = new Set(["SUPER_ADMIN", "ADMIN"]);
const MATRIX_ACTION_COLUMNS = [
  { key: ACTIONS.VIEW, label: "View" },
  { key: ACTIONS.CREATE, label: "Add" },
  { key: ACTIONS.EDIT, label: "Edit" },
  { key: ACTIONS.DELETE, label: "Delete" },
];
const MATRIX_ACTION_KEYS = MATRIX_ACTION_COLUMNS.map((action) => action.key);

function getManageableRoles(roles = []) {
  return roles.filter((role) => (
    !ROLE_CODES_HIDDEN_FROM_ASSIGNMENT.has(normalizeRoleCode(role?.code || role?.name))
  ));
}

const getUniqueMembers = (members = []) => {
  const identities = new Set();
  return members.filter((member) => {
    const identity = member?.id || member?.userCode || member?.userId;
    if (!identity) return true;
    const key = String(identity);
    if (identities.has(key)) return false;
    identities.add(key);
    return true;
  });
};

function getEditablePermissionTargets(modules = [], selectedRole, busy = false) {
  if (!selectedRole || selectedRole.isProtected || busy) return [];
  return modules.flatMap((module) =>
    (module.availableActions || MATRIX_ACTION_KEYS).map((action) => ({
      moduleId: module.permissionKey || module.id,
      action,
    })),
  );
}

function getUniquePermissionModules(modules = []) {
  return [...new Map(modules.map((module) => [module.permissionKey || module.id, {
    ...module,
    id: module.permissionKey || module.id,
  }])).values()];
}

function getPermissionRestriction({ selectedRole, saving }) {
  if (selectedRole?.isProtected) {
    return { disabled: true, supported: true, reason: "This permission is protected for this role." };
  }
  if (saving) {
    return { disabled: true, supported: true, reason: "Permissions are being saved." };
  }
  return { disabled: false, supported: true, reason: "" };
}

function EmptyState({ title, message, action }) {
  return (
    <div className="rbac-empty">
      <ShieldCheck size={30} aria-hidden="true" />
      <h3>{title}</h3>
      <p>{message}</p>
      {action}
    </div>
  );
}

function SearchBox({ value, onChange, placeholder, label, inputRef }) {
  return (
    <label className="rbac-search" aria-label={label}>
      <Search size={16} aria-hidden="true" />
      <input ref={inputRef} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}

function RoleIcon({ role, selected = false }) {
  const Icon = role?.icon || ShieldCheck;
  return (
    <span className={`rbac-role-icon ${selected ? "is-selected" : ""}`}>
      <Icon size={22} aria-hidden="true" />
    </span>
  );
}

function PermissionToggle({ checked, indeterminate = false, disabled, disabledReason, onChange, label }) {
  const isChecked = Boolean(checked);
  const isPartial = Boolean(indeterminate && !isChecked);
  const isDisabled = Boolean(disabled);

  return (
    <button
      type="button"
      className={`rbac-switch ${isChecked ? "is-on" : isPartial ? "is-partial" : ""}`}
      role="switch"
      aria-checked={isChecked ? "true" : isPartial ? "mixed" : "false"}
      aria-label={label}
      disabled={isDisabled}
      onClick={(event) => {
        event.stopPropagation();
        if (!isDisabled) onChange(!isChecked);
      }}
      title={isDisabled ? disabledReason : isPartial ? `${label} (Partially Enabled)` : label}
    >
      <span />
    </button>
  );
}

function MarkAllControl({ checked, indeterminate, disabled, roleName, onChange }) {
  const checkboxRef = useRef(null);

  useEffect(() => {
    if (checkboxRef.current) checkboxRef.current.indeterminate = indeterminate;
  }, [indeterminate]);

  const label = checked ? "Unmark All" : "Mark All";

  return (
    <label
      className={`rbac-mark-all ${checked ? "is-checked" : ""} ${indeterminate ? "is-partial" : ""} ${disabled ? "is-disabled" : ""}`}
      title={disabled ? "Permissions for this role cannot be modified right now." : `${label} editable permissions for ${roleName || "selected role"}`}
    >
      <input
        ref={checkboxRef}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={`${label} editable permissions for ${roleName || "selected role"}`}
        onChange={onChange}
      />
      <span aria-hidden="true" />
      <strong>{label}</strong>
    </label>
  );
}

function initials(name = "User") {
  const clean = String(name || "").trim();
  if (!clean) return "U";
  const parts = clean.split(" ").filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
}


// Helper to deduplicate items by name (lowercased trimmed string)
function deduplicateByName(items = []) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    if (!item) continue;
    const rawName = (item.name || item.departmentName || item.designationName || item.Name || "").trim();
    if (!rawName) continue;
    const key = rawName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      ...item,
      _cleanName: rawName,
      _cleanId: String(item.id ?? item.departmentId ?? item.designationId ?? item.DepartmentId ?? item.DesignationId ?? ""),
    });
  }
  return result;
}

// Custom Searchable Select Dropdown
function RbacSearchSelect({
  id,
  value,
  onChange,
  placeholder = "Select...",
  groups = null,
  options = [],
  icon: LeadingIcon = null,
  disabled = false,
  onAddNew = null,
  addNewLabel = "+ Add New...",
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapperRef = useRef(null);

  // Close when clicking outside or pressing Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
        setSearch("");
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setIsOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const getItemId = (item) =>
    item._cleanId !== undefined
      ? String(item._cleanId)
      : String(item?.id ?? item?.departmentId ?? item?.designationId ?? item?.DepartmentId ?? item?.DesignationId ?? "");

  const getItemName = (item) =>
    item._cleanName !== undefined
      ? item._cleanName
      : String(item?.name ?? item?.departmentName ?? item?.designationName ?? item?.Name ?? "").trim();

  const getItemStaffType = (item) => String(item?.staffType ?? item?.StaffType ?? "").trim();

  // Deduplicate and flatten all options to identify the selected item
  const allFlattenedOptions = useMemo(() => {
    const rawList = groups ? groups.flatMap((g) => g.items || []) : (options || []);
    return deduplicateByName(rawList);
  }, [groups, options]);

  const selectedItem = useMemo(() => {
    if (value === undefined || value === null || value === "") return null;
    const targetId = String(value).trim();
    return allFlattenedOptions.find((o) => getItemId(o) === targetId) || null;
  }, [value, allFlattenedOptions]);

  // Filter items by search query
  const query = search.trim().toLowerCase();

  const filterItem = (item) => {
    if (!query) return true;
    const name = getItemName(item).toLowerCase();
    const st = getItemStaffType(item).toLowerCase();
    return name.includes(query) || st.includes(query);
  };

  const processedGroups = useMemo(() => {
    if (!groups) return null;
    return groups
      .map((g) => ({
        label: g.label,
        items: (g.items || []).filter(filterItem),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, query]);

  const processedOptions = useMemo(() => {
    if (groups) return [];
    return (options || []).filter(filterItem);
  }, [groups, options, query]);

  const totalResultsCount = groups
    ? (processedGroups || []).reduce((acc, g) => acc + g.items.length, 0)
    : (processedOptions || []).length;

  const handleSelect = (item) => {
    const id = getItemId(item);
    onChange(id, item);
    setIsOpen(false);
    setSearch("");
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange("", null);
    setSearch("");
  };

  return (
    <div className="rbac-custom-select-wrapper" ref={wrapperRef}>
      <button
        type="button"
        id={id}
        className={`rbac-select-trigger ${isOpen ? "is-open" : ""} ${disabled ? "is-disabled" : ""}`}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <div className="rbac-select-trigger-content">
          {LeadingIcon ? <LeadingIcon size={15} className="rbac-select-trigger-icon" /> : null}
          {selectedItem ? (
            <span className="rbac-select-value">
              {getItemName(selectedItem)}
              {getItemStaffType(selectedItem) ? (
                <span className={`rbac-select-option-badge is-${getItemStaffType(selectedItem).toLowerCase().replace(/[^a-z]/g, "")}`}>
                  {getItemStaffType(selectedItem)}
                </span>
              ) : null}
            </span>
          ) : (
            <span className="rbac-select-placeholder">{placeholder}</span>
          )}
        </div>
        <div className="rbac-select-trigger-actions">
          {selectedItem && !disabled ? (
            <span
              role="button"
              tabIndex={0}
              className="rbac-select-clear-btn"
              onClick={handleClear}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") handleClear(e);
              }}
              title="Clear selection"
            >
              <X size={12} />
            </span>
          ) : null}
          <ChevronDown size={14} className="rbac-select-caret" />
        </div>
      </button>

      {isOpen && (
        <div className="rbac-select-popover" role="listbox">
          <div className="rbac-select-search-wrap">
            <Search size={14} />
            <input
              type="text"
              placeholder={`Search ${placeholder.replace(/--|Select|\(Optional\)/gi, "").trim()}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoFocus
            />
            {search ? (
              <button
                type="button"
                className="rbac-select-clear-btn"
                onClick={() => setSearch("")}
                title="Clear search"
              >
                <X size={12} />
              </button>
            ) : null}
          </div>

          <div className="rbac-select-options-list">
            {totalResultsCount === 0 ? (
              <div className="rbac-select-empty">No matching options found.</div>
            ) : groups ? (
              processedGroups.map((group, gi) => (
                <div key={gi} className="rbac-select-group">
                  <div className="rbac-select-group-header">{group.label}</div>
                  {group.items.map((item) => {
                    const id = getItemId(item);
                    const isSelected = selectedItem && getItemId(selectedItem) === id;
                    const st = getItemStaffType(item);
                    return (
                      <div
                        key={id}
                        className={`rbac-select-option-item ${isSelected ? "is-selected" : ""}`}
                        onClick={() => handleSelect(item)}
                        role="option"
                        aria-selected={isSelected}
                      >
                        <div className="rbac-select-option-label">
                          <span>{getItemName(item)}</span>
                          {st ? (
                            <span className={`rbac-select-option-badge is-${st.toLowerCase().replace(/[^a-z]/g, "")}`}>
                              {st}
                            </span>
                          ) : null}
                        </div>
                        {isSelected ? <Check size={14} className="rbac-select-check" /> : null}
                      </div>
                    );
                  })}
                </div>
              ))
            ) : (
              processedOptions.map((item) => {
                const id = getItemId(item);
                const isSelected = selectedItem && getItemId(selectedItem) === id;
                const st = getItemStaffType(item);
                return (
                  <div
                    key={id}
                    className={`rbac-select-option-item ${isSelected ? "is-selected" : ""}`}
                    onClick={() => handleSelect(item)}
                    role="option"
                    aria-selected={isSelected}
                  >
                    <div className="rbac-select-option-label">
                      <span>{getItemName(item)}</span>
                      {st ? (
                        <span className={`rbac-select-option-badge is-${st.toLowerCase().replace(/[^a-z]/g, "")}`}>
                          {st}
                        </span>
                      ) : null}
                    </div>
                    {isSelected ? <Check size={14} className="rbac-select-check" /> : null}
                  </div>
                );
              })
            )}
          </div>

          {onAddNew ? (
            <div
              className="rbac-select-add-action"
              onClick={() => {
                setIsOpen(false);
                setSearch("");
                onAddNew();
              }}
            >
              <Plus size={14} />
              <span>{addNewLabel}</span>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function CreateRoleModal({ onClose, onCreateSuccess }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [staffType, setStaffType] = useState("Non-Teaching");
  const [departmentId, setDepartmentId] = useState("");
  const [designationId, setDesignationId] = useState("");

  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [loadingLookups, setLoadingLookups] = useState(true);

  const [isAddingNewDept, setIsAddingNewDept] = useState(false);
  const [newDeptName, setNewDeptName] = useState("");
  const [isAddingNewDesig, setIsAddingNewDesig] = useState(false);
  const [newDesigName, setNewDesigName] = useState("");

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      try {
        setLoadingLookups(true);
        const [deptList, desigList] = await Promise.all([
          getDepartmentLookup(),
          getDesignationLookup(),
        ]);
        if (isMounted) {
          setDepartments(Array.isArray(deptList) ? deptList : []);
          setDesignations(Array.isArray(desigList) ? desigList : []);
        }
      } catch (err) {
        console.warn("Error loading lookups:", err);
      } finally {
        if (isMounted) setLoadingLookups(false);
      }
    }
    loadData();
    return () => { isMounted = false; };
  }, []);

  const nonTeachingDepts = useMemo(() => {
    return deduplicateByName(departments.filter((d) => {
      const st = String(d.staffType || d.StaffType || "").toLowerCase();
      return st.includes("non") || st === "both";
    }));
  }, [departments]);

  const teachingDepts = useMemo(() => {
    return deduplicateByName(departments.filter((d) => {
      const st = String(d.staffType || d.StaffType || "").toLowerCase();
      return !st.includes("non") && (st.includes("teach") || st === "both");
    }));
  }, [departments]);

  const deptGroups = useMemo(() => {
    return [
      { label: "Non-Teaching Departments", items: nonTeachingDepts },
      { label: "Teaching Departments", items: teachingDepts },
    ];
  }, [nonTeachingDepts, teachingDepts]);

  const filteredDesignations = useMemo(() => {
    const list = designations.filter((d) => {
      const st = String(d.staffType || d.StaffType || "").toLowerCase();
      const matchesStaffType = staffType === "Both"
        ? true
        : staffType === "Teaching"
          ? (!st.includes("non") && (st.includes("teach") || st === "both" || !st))
          : (st.includes("non") || st === "both" || !st);

      const desigDeptId = d.departmentId || d.DepartmentId;
      const matchesDept = departmentId ? String(desigDeptId) === String(departmentId) : true;
      return matchesStaffType && matchesDept;
    });
    return deduplicateByName(list);
  }, [designations, staffType, departmentId]);

  const handleDeptChange = (val, foundItem) => {
    setDepartmentId(val);
    setIsAddingNewDept(false);
    const found = foundItem || departments.find((d) => String(d.departmentId || d.DepartmentId || d.id) === String(val));
    if (found) {
      const st = String(found.staffType || found.StaffType || "").toLowerCase();
      if (st.includes("non")) setStaffType("Non-Teaching");
      else if (st.includes("teach")) setStaffType("Teaching");
    }
  };

  const handleDesigChange = (val, foundItem) => {
    setDesignationId(val);
    setIsAddingNewDesig(false);
    const found = foundItem || designations.find((d) => String(d.id || d.designationId || d.DesignationId) === String(val));
    if (found) {
      const desigName = found.name || found.designationName || found.Name;
      if (!name.trim() && desigName) {
        setName(desigName);
      }
      const dDeptId = found.departmentId || found.DepartmentId;
      if (dDeptId && !departmentId) {
        setDepartmentId(String(dDeptId));
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      let effectiveDeptId = departmentId ? Number(departmentId) : null;
      if (isAddingNewDept && newDeptName.trim()) {
        try {
          const createdDept = await createQuickDepartment({
            departmentName: newDeptName.trim(),
            staffType: staffType || "Non-Teaching",
          });
          const newDeptId = createdDept?.departmentId || createdDept?.id || createdDept?.DepartmentId;
          if (newDeptId) effectiveDeptId = Number(newDeptId);
        } catch (deptErr) {
          console.warn("createQuickDepartment warning:", deptErr);
        }
      }

      let effectiveDesigId = designationId ? Number(designationId) : null;
      if (isAddingNewDesig && newDesigName.trim()) {
        try {
          const createdDesig = await createQuickDesignation({
            name: newDesigName.trim(),
            departmentId: effectiveDeptId,
            staffType: staffType || "Non-Teaching",
          });
          const newDesigId = createdDesig?.id || createdDesig?.designationId || createdDesig?.Id;
          if (newDesigId) effectiveDesigId = Number(newDesigId);
        } catch (desigErr) {
          console.warn("createQuickDesignation warning:", desigErr);
        }
      }

      const payload = {
        name: name.trim(),
        description: description.trim(),
        staffType,
        departmentId: effectiveDeptId,
        designationId: effectiveDesigId,
        newDepartmentName: isAddingNewDept && newDeptName.trim() ? newDeptName.trim() : null,
        newDesignationName: isAddingNewDesig && newDesigName.trim() ? newDesigName.trim() : null,
      };
      const res = await createRole(payload);
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.removeItem("cms_cached_departments");
        window.sessionStorage.removeItem("cms_cached_designations");
      }
      onCreateSuccess(res?.data || { name: name.trim(), staffType });
    } catch (err) {
      setError(err?.message || "Failed to create role.");
      setCreating(false);
    }
  };

  return createPortal(
    <div className="rbac-dialog-backdrop" onClick={onClose}>
      <section
        className="rbac-dialog rbac-clone-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-role-title"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: "540px" }}
      >
        <div className="rbac-dialog-head">
          <div className="rbac-dialog-head-content">
            <div className="rbac-dialog-icon-circle">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 id="create-role-title">Create New Role</h3>
              <p>Configure role categorization, department, designation, and initial permissions.</p>
            </div>
          </div>
          <button type="button" className="rbac-dialog-close" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="rbac-clone-form">
          {error ? <div className="rbac-alert-error">{error}</div> : null}

          {/* 1. Role Name (FIRST) */}
          <div className="rbac-form-field">
            <label htmlFor="create-role-name" className="rbac-field-label">
              <Shield size={13} className="rbac-field-label-icon" />
              <span>Role Name <span className="rbac-required">*</span></span>
            </label>
            <div className="rbac-input-icon-wrap">
              <Shield size={14} className="rbac-input-leading-icon" />
              <input
                id="create-role-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Receptionist, Lab Assistant, Accountant"
                required
                autoFocus
              />
            </div>
          </div>

          {/* 2. Staff Classification */}
          <div className="rbac-form-field">
            <label className="rbac-field-label">
              <Sliders size={13} className="rbac-field-label-icon" />
              <span>Staff Classification <span className="rbac-required">*</span></span>
            </label>
            <div className="rbac-staff-type-toggle">
              <button
                type="button"
                className={`rbac-type-btn ${staffType === "Non-Teaching" ? "is-active" : ""}`}
                onClick={() => setStaffType("Non-Teaching")}
              >
                <Briefcase size={13} />
                <span>Non-Teaching</span>
              </button>
              <button
                type="button"
                className={`rbac-type-btn ${staffType === "Teaching" ? "is-active" : ""}`}
                onClick={() => setStaffType("Teaching")}
              >
                <GraduationCap size={13} />
                <span>Teaching</span>
              </button>
              <button
                type="button"
                className={`rbac-type-btn ${staffType === "Both" ? "is-active" : ""}`}
                onClick={() => setStaffType("Both")}
              >
                <Globe size={13} />
                <span>Both / Universal</span>
              </button>
            </div>
          </div>

          {/* 3. Department Field */}
          <div className="rbac-form-field">
            <div className="rbac-field-label-row">
              <label htmlFor="create-role-dept" className="rbac-field-label">
                <Building2 size={13} className="rbac-field-label-icon" />
                <span>Department</span>
              </label>
              {!isAddingNewDept ? (
                <button
                  type="button"
                  className="rbac-pill-action-btn"
                  onClick={() => setIsAddingNewDept(true)}
                >
                  <Plus size={11} />
                  <span>New Department</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="rbac-pill-action-btn is-cancel"
                  onClick={() => { setIsAddingNewDept(false); setNewDeptName(""); }}
                >
                  <X size={11} />
                  <span>Select from list</span>
                </button>
              )}
            </div>

            {isAddingNewDept ? (
              <div className="rbac-inline-create-box">
                <div className="rbac-inline-input-wrap">
                  <Building2 size={14} className="rbac-inline-icon" />
                  <input
                    type="text"
                    value={newDeptName}
                    onChange={(e) => setNewDeptName(e.target.value)}
                    placeholder="Type new department name (e.g. Front Office / Reception)..."
                    autoFocus
                  />
                  {newDeptName ? (
                    <button
                      type="button"
                      className="rbac-inline-clear-btn"
                      onClick={() => setNewDeptName("")}
                      title="Clear"
                    >
                      <X size={12} />
                    </button>
                  ) : null}
                </div>
                <p className="rbac-inline-hint">
                  This department will be created and linked to this role automatically.
                </p>
              </div>
            ) : (
              <RbacSearchSelect
                id="create-role-dept"
                value={departmentId}
                onChange={handleDeptChange}
                placeholder="-- Select Department (Optional) --"
                icon={Building2}
                disabled={loadingLookups}
                groups={staffType === "Both" ? deptGroups : null}
                options={staffType === "Non-Teaching" ? nonTeachingDepts : staffType === "Teaching" ? teachingDepts : []}
                onAddNew={() => setIsAddingNewDept(true)}
                addNewLabel="+ Add New Department..."
              />
            )}
          </div>

          {/* 4. Designation Field */}
          <div className="rbac-form-field">
            <div className="rbac-field-label-row">
              <label htmlFor="create-role-desig" className="rbac-field-label">
                <Briefcase size={13} className="rbac-field-label-icon" />
                <span>Designation</span>
              </label>
              {!isAddingNewDesig ? (
                <button
                  type="button"
                  className="rbac-pill-action-btn"
                  onClick={() => setIsAddingNewDesig(true)}
                >
                  <Plus size={11} />
                  <span>New Designation</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="rbac-pill-action-btn is-cancel"
                  onClick={() => { setIsAddingNewDesig(false); setNewDesigName(""); }}
                >
                  <X size={11} />
                  <span>Select from list</span>
                </button>
              )}
            </div>

            {isAddingNewDesig ? (
              <div className="rbac-inline-create-box">
                <div className="rbac-inline-input-wrap">
                  <Briefcase size={14} className="rbac-inline-icon" />
                  <input
                    type="text"
                    value={newDesigName}
                    onChange={(e) => {
                      setNewDesigName(e.target.value);
                      if (!name.trim()) setName(e.target.value);
                    }}
                    placeholder="Type new designation name (e.g. Receptionist)..."
                    autoFocus
                  />
                  {newDesigName ? (
                    <button
                      type="button"
                      className="rbac-inline-clear-btn"
                      onClick={() => setNewDesigName("")}
                      title="Clear"
                    >
                      <X size={12} />
                    </button>
                  ) : null}
                </div>
                <p className="rbac-inline-hint">
                  This designation will be created and linked to this role automatically.
                </p>
              </div>
            ) : (
              <RbacSearchSelect
                id="create-role-desig"
                value={designationId}
                onChange={handleDesigChange}
                placeholder="-- Select Designation (Optional) --"
                icon={Briefcase}
                disabled={loadingLookups}
                options={filteredDesignations}
                onAddNew={() => setIsAddingNewDesig(true)}
                addNewLabel="+ Add New Designation..."
              />
            )}
          </div>

          {/* 5. Description */}
          <div className="rbac-form-field">
            <div className="rbac-field-label-row">
              <label htmlFor="create-role-desc" className="rbac-field-label">
                <span>Description</span>
              </label>
              <span className="rbac-optional-hint">(Optional)</span>
            </div>
            <textarea
              id="create-role-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Responsibilities and access scope of this role..."
            />
          </div>

          <div className="rbac-dialog-actions">
            <button type="button" className="cms-btn cms-btn-ghost" onClick={onClose} disabled={creating}>
              Cancel
            </button>
            <button type="submit" className="cms-btn cms-btn-primary" disabled={creating || !name.trim()}>
              {creating ? (
                <>
                  <span className="rbac-spinner-sm" />
                  <span>Creating...</span>
                </>
              ) : (
                <>
                  <Plus size={14} />
                  <span>Create Role</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
}

function EditRoleModal({ role, onClose, onEditSuccess }) {
  const [name, setName] = useState(role?.name || "");
  const [description, setDescription] = useState(role?.description || "");
  const [staffType, setStaffType] = useState(role?.staffType || "Non-Teaching");
  const [departmentId, setDepartmentId] = useState(role?.departmentId ? String(role.departmentId) : "");
  const [designationId, setDesignationId] = useState(role?.designationId ? String(role.designationId) : "");
  const [isActive, setIsActive] = useState(role?.isActive ?? true);

  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [loadingLookups, setLoadingLookups] = useState(true);

  const [isAddingNewDept, setIsAddingNewDept] = useState(false);
  const [newDeptName, setNewDeptName] = useState("");
  const [isAddingNewDesig, setIsAddingNewDesig] = useState(false);
  const [newDesigName, setNewDesigName] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      try {
        setLoadingLookups(true);
        const [deptList, desigList] = await Promise.all([
          getDepartmentLookup(),
          getDesignationLookup(),
        ]);
        if (isMounted) {
          setDepartments(Array.isArray(deptList) ? deptList : []);
          setDesignations(Array.isArray(desigList) ? desigList : []);
        }
      } catch (err) {
        console.warn("Error loading lookups in edit:", err);
      } finally {
        if (isMounted) setLoadingLookups(false);
      }
    }
    loadData();
    return () => { isMounted = false; };
  }, []);

  const nonTeachingDepts = useMemo(() => {
    return deduplicateByName(departments.filter((d) => {
      const st = String(d.staffType || d.StaffType || "").toLowerCase();
      return st.includes("non") || st === "both";
    }));
  }, [departments]);

  const teachingDepts = useMemo(() => {
    return deduplicateByName(departments.filter((d) => {
      const st = String(d.staffType || d.StaffType || "").toLowerCase();
      return !st.includes("non") && (st.includes("teach") || st === "both");
    }));
  }, [departments]);

  const deptGroups = useMemo(() => {
    return [
      { label: "Non-Teaching Departments", items: nonTeachingDepts },
      { label: "Teaching Departments", items: teachingDepts },
    ];
  }, [nonTeachingDepts, teachingDepts]);

  const filteredDesignations = useMemo(() => {
    const list = designations.filter((d) => {
      const st = String(d.staffType || d.StaffType || "").toLowerCase();
      const matchesStaffType = staffType === "Both"
        ? true
        : staffType === "Teaching"
          ? (!st.includes("non") && (st.includes("teach") || st === "both" || !st))
          : (st.includes("non") || st === "both" || !st);

      const desigDeptId = d.departmentId || d.DepartmentId;
      const matchesDept = departmentId ? String(desigDeptId) === String(departmentId) : true;
      return matchesStaffType && matchesDept;
    });
    return deduplicateByName(list);
  }, [designations, staffType, departmentId]);

  const handleDeptChange = (val, foundItem) => {
    setDepartmentId(val);
    setIsAddingNewDept(false);
    const found = foundItem || departments.find((d) => String(d.departmentId || d.DepartmentId || d.id) === String(val));
    if (found) {
      const st = String(found.staffType || found.StaffType || "").toLowerCase();
      if (st.includes("non")) setStaffType("Non-Teaching");
      else if (st.includes("teach")) setStaffType("Teaching");
    }
  };

  const handleDesigChange = (val, foundItem) => {
    setDesignationId(val);
    setIsAddingNewDesig(false);
    const found = foundItem || designations.find((d) => String(d.id || d.designationId || d.DesignationId) === String(val));
    if (found) {
      const dDeptId = found.departmentId || found.DepartmentId;
      if (dDeptId && !departmentId) {
        setDepartmentId(String(dDeptId));
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      let effectiveDeptId = departmentId ? Number(departmentId) : null;
      if (isAddingNewDept && newDeptName.trim()) {
        try {
          const createdDept = await createQuickDepartment({
            departmentName: newDeptName.trim(),
            staffType: staffType || "Non-Teaching",
          });
          const newDeptId = createdDept?.departmentId || createdDept?.id || createdDept?.DepartmentId;
          if (newDeptId) effectiveDeptId = Number(newDeptId);
        } catch (deptErr) {
          console.warn("createQuickDepartment warning:", deptErr);
        }
      }

      let effectiveDesigId = designationId ? Number(designationId) : null;
      if (isAddingNewDesig && newDesigName.trim()) {
        try {
          const createdDesig = await createQuickDesignation({
            name: newDesigName.trim(),
            departmentId: effectiveDeptId,
            staffType: staffType || "Non-Teaching",
          });
          const newDesigId = createdDesig?.id || createdDesig?.designationId || createdDesig?.Id;
          if (newDesigId) effectiveDesigId = Number(newDesigId);
        } catch (desigErr) {
          console.warn("createQuickDesignation warning:", desigErr);
        }
      }

      const payload = {
        name: name.trim(),
        description: description.trim(),
        staffType,
        departmentId: effectiveDeptId,
        designationId: effectiveDesigId,
        newDepartmentName: isAddingNewDept && newDeptName.trim() ? newDeptName.trim() : null,
        newDesignationName: isAddingNewDesig && newDesigName.trim() ? newDesigName.trim() : null,
        isActive,
      };
      const res = await updateRole(role.id, payload);
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.removeItem("cms_cached_departments");
        window.sessionStorage.removeItem("cms_cached_designations");
      }
      onEditSuccess(res?.data || {
        ...role,
        ...payload,
      });
    } catch (err) {
      setError(err?.message || "Failed to update role.");
      setSaving(false);
    }
  };

  return createPortal(
    <div className="rbac-dialog-backdrop" onClick={onClose}>
      <section
        className="rbac-dialog rbac-clone-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-role-title"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: "540px" }}
      >
        <div className="rbac-dialog-head">
          <div className="rbac-dialog-head-content">
            <div className="rbac-dialog-icon-circle">
              <Pencil size={18} />
            </div>
            <div>
              <h3 id="edit-role-title">Edit Role</h3>
              <p>Update title, classification, and metadata for <strong>{role?.name}</strong>.</p>
            </div>
          </div>
          <button type="button" className="rbac-dialog-close" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="rbac-clone-form">
          {error ? <div className="rbac-alert-error">{error}</div> : null}

          {/* 1. Role Name (FIRST) */}
          <div className="rbac-form-field">
            <label htmlFor="edit-role-name" className="rbac-field-label">
              <Shield size={13} className="rbac-field-label-icon" />
              <span>Role Name <span className="rbac-required">*</span></span>
            </label>
            <div className="rbac-input-icon-wrap">
              <Shield size={14} className="rbac-input-leading-icon" />
              <input
                id="edit-role-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Lab Technician"
                required
              />
            </div>
          </div>

          {/* 2. Staff Classification */}
          <div className="rbac-form-field">
            <label className="rbac-field-label">
              <Sliders size={13} className="rbac-field-label-icon" />
              <span>Staff Classification</span>
            </label>
            <div className="rbac-staff-type-toggle">
              <button
                type="button"
                className={`rbac-type-btn ${staffType === "Non-Teaching" ? "is-active" : ""}`}
                onClick={() => setStaffType("Non-Teaching")}
              >
                <Briefcase size={13} />
                <span>Non-Teaching</span>
              </button>
              <button
                type="button"
                className={`rbac-type-btn ${staffType === "Teaching" ? "is-active" : ""}`}
                onClick={() => setStaffType("Teaching")}
              >
                <GraduationCap size={13} />
                <span>Teaching</span>
              </button>
              <button
                type="button"
                className={`rbac-type-btn ${staffType === "Both" ? "is-active" : ""}`}
                onClick={() => setStaffType("Both")}
              >
                <Globe size={13} />
                <span>Both / Universal</span>
              </button>
            </div>
          </div>

          {/* 3. Department */}
          <div className="rbac-form-field">
            <div className="rbac-field-label-row">
              <label htmlFor="edit-role-dept" className="rbac-field-label">
                <Building2 size={13} className="rbac-field-label-icon" />
                <span>Department</span>
              </label>
              {!isAddingNewDept ? (
                <button
                  type="button"
                  className="rbac-pill-action-btn"
                  onClick={() => setIsAddingNewDept(true)}
                >
                  <Plus size={11} />
                  <span>New Department</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="rbac-pill-action-btn is-cancel"
                  onClick={() => { setIsAddingNewDept(false); setNewDeptName(""); }}
                >
                  <X size={11} />
                  <span>Select from list</span>
                </button>
              )}
            </div>

            {isAddingNewDept ? (
              <div className="rbac-inline-create-box">
                <div className="rbac-inline-input-wrap">
                  <Building2 size={14} className="rbac-inline-icon" />
                  <input
                    type="text"
                    value={newDeptName}
                    onChange={(e) => setNewDeptName(e.target.value)}
                    placeholder="Type new department name (e.g. Front Office / Reception)..."
                    autoFocus
                  />
                  {newDeptName ? (
                    <button
                      type="button"
                      className="rbac-inline-clear-btn"
                      onClick={() => setNewDeptName("")}
                      title="Clear"
                    >
                      <X size={12} />
                    </button>
                  ) : null}
                </div>
                <p className="rbac-inline-hint">
                  This department will be created and linked to this role automatically.
                </p>
              </div>
            ) : (
              <RbacSearchSelect
                id="edit-role-dept"
                value={departmentId}
                onChange={handleDeptChange}
                placeholder="-- No Department Assigned --"
                icon={Building2}
                disabled={loadingLookups}
                groups={staffType === "Both" ? deptGroups : null}
                options={staffType === "Non-Teaching" ? nonTeachingDepts : staffType === "Teaching" ? teachingDepts : []}
                onAddNew={() => setIsAddingNewDept(true)}
                addNewLabel="+ Add New Department..."
              />
            )}
          </div>

          {/* 4. Designation */}
          <div className="rbac-form-field">
            <div className="rbac-field-label-row">
              <label htmlFor="edit-role-desig" className="rbac-field-label">
                <Briefcase size={13} className="rbac-field-label-icon" />
                <span>Designation</span>
              </label>
              {!isAddingNewDesig ? (
                <button
                  type="button"
                  className="rbac-pill-action-btn"
                  onClick={() => setIsAddingNewDesig(true)}
                >
                  <Plus size={11} />
                  <span>New Designation</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="rbac-pill-action-btn is-cancel"
                  onClick={() => { setIsAddingNewDesig(false); setNewDesigName(""); }}
                >
                  <X size={11} />
                  <span>Select from list</span>
                </button>
              )}
            </div>

            {isAddingNewDesig ? (
              <div className="rbac-inline-create-box">
                <div className="rbac-inline-input-wrap">
                  <Briefcase size={14} className="rbac-inline-icon" />
                  <input
                    type="text"
                    value={newDesigName}
                    onChange={(e) => {
                      setNewDesigName(e.target.value);
                      if (!name.trim()) setName(e.target.value);
                    }}
                    placeholder="Type new designation name (e.g. Receptionist)..."
                    autoFocus
                  />
                  {newDesigName ? (
                    <button
                      type="button"
                      className="rbac-inline-clear-btn"
                      onClick={() => setNewDesigName("")}
                      title="Clear"
                    >
                      <X size={12} />
                    </button>
                  ) : null}
                </div>
                <p className="rbac-inline-hint">
                  This designation will be created and linked to this role automatically.
                </p>
              </div>
            ) : (
              <RbacSearchSelect
                id="edit-role-desig"
                value={designationId}
                onChange={handleDesigChange}
                placeholder="-- No Designation Assigned --"
                icon={Briefcase}
                disabled={loadingLookups}
                options={filteredDesignations}
                onAddNew={() => setIsAddingNewDesig(true)}
                addNewLabel="+ Add New Designation..."
              />
            )}
          </div>

          {/* 5. Description */}
          <div className="rbac-form-field">
            <div className="rbac-field-label-row">
              <label htmlFor="edit-role-desc" className="rbac-field-label">
                <span>Description</span>
              </label>
              <span className="rbac-optional-hint">(Optional)</span>
            </div>
            <textarea
              id="edit-role-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Role description"
            />
          </div>

          {/* 6. Active Toggle */}
          <div className="rbac-active-toggle-card">
            <label className="rbac-switch-label">
              <input
                id="edit-role-active"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              <span className="rbac-switch-slider" />
              <div className="rbac-switch-text">
                <strong>Active Status</strong>
                <span>Enabled for staff assignments and system authentication</span>
              </div>
            </label>
          </div>

          <div className="rbac-dialog-actions">
            <button type="button" className="cms-btn cms-btn-ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="cms-btn cms-btn-primary" disabled={saving || !name.trim()}>
              {saving ? (
                <>
                  <span className="rbac-spinner-sm" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check size={14} />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
}

function CloneRoleModal({ role, onClose, onCloneSuccess }) {
  const [name, setName] = useState(role ? `${role.name} (Copy)` : "");
  const [description, setDescription] = useState(role ? `Cloned permissions from ${role.name}` : "");
  const [cloning, setCloning] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCloning(true);
    setError(null);
    try {
      const res = await cloneRole(role.id, {
        newName: name.trim(),
        description: description.trim(),
      });
      onCloneSuccess(res?.data || { name: name.trim() });
    } catch (err) {
      setError(err?.message || "Failed to clone role.");
      setCloning(false);
    }
  };

  return createPortal(
    <div className="rbac-dialog-backdrop" onClick={onClose}>
      <section
        className="rbac-dialog rbac-clone-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="clone-role-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rbac-dialog-head">
          <div>
            <h3 id="clone-role-title">Clone Role</h3>
            <p>Create a new role with permissions cloned from <strong>{role?.name}</strong>.</p>
          </div>
          <button type="button" className="rbac-dialog-close" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="rbac-clone-form">
          {error ? <div className="rbac-alert-error">{error}</div> : null}
          <div className="rbac-form-field">
            <label htmlFor="clone-role-source">Source Role</label>
            <input id="clone-role-source" type="text" value={role?.name || ""} disabled />
          </div>
          <div className="rbac-form-field">
            <label htmlFor="clone-role-name">New Role Name *</label>
            <input
              id="clone-role-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Finance Assistant"
              required
              autoFocus
            />
          </div>
          <div className="rbac-form-field">
            <label htmlFor="clone-role-desc">Description</label>
            <textarea
              id="clone-role-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description of the cloned role's responsibilities"
            />
          </div>

          <div className="rbac-dialog-actions">
            <button type="button" className="cms-btn cms-btn-ghost" onClick={onClose} disabled={cloning}>
              Cancel
            </button>
            <button type="submit" className="cms-btn cms-btn-primary" disabled={cloning || !name.trim()}>
              {cloning ? "Cloning..." : "Create Cloned Role"}
            </button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
}

function RoleList({ roles, selectedRoleId, onSelect, onOpenMembers, onCloneRole, onNewRole, onEditRole, onDeleteRole, query, onQuery }) {
  const filteredRoles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter((role) =>
      [role.name, role.code, role.description].some((value) => String(value || "").toLowerCase().includes(q)),
    );
  }, [roles, query]);

  return (
    <section className="rbac-panel rbac-role-panel">
      <div className="rbac-role-panel-header">
        <div className="rbac-panel-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>Roles</h2>
          <button
            type="button"
            className="cms-btn cms-btn-primary cms-btn-sm"
            onClick={onNewRole}
            style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "12px", padding: "4px 10px", height: "30px" }}
            title="Create a new custom role"
          >
            <Plus size={14} /> New Role
          </button>
        </div>
        <SearchBox value={query} onChange={onQuery} placeholder="Search roles..." label="Search roles" />
      </div>
      <div className="rbac-role-list">
        {filteredRoles.length ? filteredRoles.map((role) => {
          const selected = String(role.id) === String(selectedRoleId);
          return (
            <div
              className={`rbac-role-item ${selected ? "is-selected" : ""}`}
              key={role.id}
            >
              <button
                type="button"
                className="rbac-role-select"
                onClick={() => onSelect(role)}
                aria-pressed={selected}
              >
                <RoleIcon role={role} selected={selected} />
                <span className="rbac-role-copy">
                  <strong>{role.name}</strong>
                  <span className="rbac-role-flags">
                    {role.staffType && role.staffType !== "Both" ? (
                      <em className={`rbac-staff-type-badge is-${String(role.staffType).toLowerCase().replace(/[^a-z0-9]/g, "")}`}>
                        {role.staffType}
                      </em>
                    ) : null}
                    {role.isProtected ? <em>Protected</em> : null}
                  </span>
                  {(role.departmentName || role.designationName) ? (
                    <span className="rbac-role-dept-desig">
                      {[role.departmentName, role.designationName].filter(Boolean).join(" • ")}
                    </span>
                  ) : null}
                </span>
              </button>
              <div className="rbac-role-item-actions">
                <button
                  type="button"
                  className="rbac-role-action-btn"
                  title={`Clone ${role.name}`}
                  aria-label={`Clone ${role.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onCloneRole) onCloneRole(role);
                  }}
                >
                  <Copy size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="rbac-user-count"
                  title={`View ${role.name} members`}
                  aria-label={`View ${role.assignedUserCount == null ? "loading" : role.assignedUserCount} members assigned to ${role.name}`}
                  onClick={() => onOpenMembers(role)}
                >
                  {role.assignedUserCount == null ? "—" : role.assignedUserCount}
                </button>
              </div>
            </div>
          );
        }) : (
          <EmptyState title="No roles found" message="Try a different role name or code." />
        )}
      </div>
    </section>
  );
}

function RoleMembersDialog({ role, members, loading, error, onRetry, onSelectMember, onClose }) {
  const [query, setQuery] = useState("");
  const searchRef = useRef(null);
  const filteredMembers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return members;
    return members.filter((member) => [
      member.name,
      member.fullName,
      member.userId,
      member.userCode,
      member.employeeId,
      member.studentId,
      member.email,
      member.phoneNumber,
      member.mobile,
      member.department,
      member.designation,
      member.status,
    ].some((value) => String(value || "").toLowerCase().includes(normalizedQuery)));
  }, [members, query]);
  const dialogCount = loading || error
    ? (role?.assignedUserCount == null ? "—" : role.assignedUserCount)
    : members.length;

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    searchRef.current?.focus();
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (!role) return null;
  return createPortal(
    <div
      className="rbac-modal-layer"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="rbac-member-dialog" role="dialog" aria-modal="true" aria-labelledby="rbac-member-dialog-title">
        <div className="rbac-member-dialog-head">
          <div>
            <span className="rbac-member-dialog-title-row">
              <h3 id="rbac-member-dialog-title">{role.name} Members</h3>
              <strong className="rbac-member-dialog-count">{dialogCount}</strong>
            </span>
            <p>Select a member below to configure individual overrides for that user.</p>
          </div>
          <button type="button" className="rbac-icon-action" onClick={onClose} aria-label="Close members dialog">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <SearchBox
          inputRef={searchRef}
          value={query}
          onChange={setQuery}
          placeholder={`Search ${role.name.toLowerCase()} members...`}
          label={`Search ${role.name} members`}
        />
        <div className="rbac-member-list">
          {loading ? <SkeletonPage variant="form" rows={5} /> : null}
          {!loading && !error && filteredMembers.length ? filteredMembers.map((member) => {
            const memberId = member.userCode || member.employeeId || member.studentId || member.userId;
            const contact = member.email || member.phoneNumber || member.mobile;
            return (
              <button
                type="button"
                key={member.id || member.userId}
                className="rbac-member-item"
                onClick={() => onSelectMember(member)}
              >
                <span className="rbac-member-avatar">{initials(member.name)}</span>
                <span className="rbac-member-copy">
                  <strong>{member.name}</strong>
                  <small>{[memberId, member.department, member.designation].filter(Boolean).join(" - ") || "Member details unavailable"}</small>
                  {contact ? <small>{contact}</small> : null}
                </span>
                <StatusBadge value={member.status || "Active"} />
              </button>
            );
          }) : null}
          {!loading && error ? (
            <div className="rbac-member-empty">
              <AlertTriangle size={24} aria-hidden="true" />
              <strong>Unable to load members.</strong>
              <span>{error}</span>
              {onRetry ? <button type="button" className="cms-btn cms-btn-ghost" onClick={onRetry}>Retry</button> : null}
            </div>
          ) : null}
          {!loading && !error && !members.length ? (
            <div className="rbac-member-empty">
              <Users size={24} aria-hidden="true" />
              <strong>No members assigned to this role.</strong>
            </div>
          ) : null}
          {!loading && members.length > 0 && !filteredMembers.length ? (
            <div className="rbac-member-empty">
              <Search size={24} aria-hidden="true" />
              <strong>No matching members found.</strong>
              <span>Try a different name, ID, department, or contact.</span>
            </div>
          ) : null}
        </div>
      </section>
    </div>,
    document.body,
  );
}

function PermissionMatrix({
  modules,
  permissionRows,
  selectedRole,
  saving,
  query,
  onQuery,
  onToggle,
  markAllState,
  onMarkAll,
  onApplyPreset,
  onExportCsv,
  statusFilter = "all",
  onStatusFilterChange,
}) {
  const permissionStructure = useMemo(() => {
    const map = new Map();
    (permissionRows || []).forEach((row) => {
      const rawKey = String(row.module || "").trim().toLowerCase();
      const normKey = normalizeModuleKey(rawKey);
      if (!rawKey && !normKey) return;
      const modActions = new Set(row.actions || []);
      const screenMap = new Map();

      if (Array.isArray(row.screens)) {
        row.screens.forEach((s) => {
          const sId = String(s.screenId || s.id || "").trim().toLowerCase();
          if (sId) {
            screenMap.set(sId, new Set(s.actions || []));
            screenMap.set(normalizeModuleKey(sId), new Set(s.actions || []));
          }
        });
      }

      const entry = { actions: modActions, screens: screenMap };
      if (rawKey) map.set(rawKey, entry);
      if (normKey) map.set(normKey, entry);
    });
    return map;
  }, [permissionRows]);

  const getModData = useCallback((mod) => {
    if (!mod) return null;
    const permKey = String(mod.permissionKey || "").trim().toLowerCase();
    const idKey = String(mod.id || "").trim().toLowerCase();
    return (
      (permKey && permissionStructure.get(permKey)) ||
      (permKey && permissionStructure.get(normalizeModuleKey(permKey))) ||
      permissionStructure.get(idKey) ||
      permissionStructure.get(normalizeModuleKey(idKey)) ||
      (mod.legacyPermissionKeys || []).map((k) => permissionStructure.get(k) || permissionStructure.get(normalizeModuleKey(k))).find(Boolean) ||
      null
    );
  }, [permissionStructure]);

  const [expandedModules, setExpandedModules] = useState(() => new Set());
  const [sectionFilter, setSectionFilter] = useState("all");

  const availableSections = useMemo(() => {
    const set = new Set();
    modules.forEach((m) => {
      if (m.section) set.add(m.section);
    });
    return Array.from(set).sort();
  }, [modules]);

  // Auto-expand if search query matches a module or screen
  useEffect(() => {
    const q = query.trim().toLowerCase();
    if (!q) return;
    const matching = new Set();
    modules.forEach((mod) => {
      const matchMod = [mod.name, mod.id, mod.section].some((val) => String(val || "").toLowerCase().includes(q));
      const matchScr = (mod.screens || []).some((s) => [s.name, s.id, s.description].some((val) => String(val || "").toLowerCase().includes(q)));
      if (matchMod || matchScr) matching.add(mod.id);
    });
    if (matching.size > 0) {
      setExpandedModules(matching);
    }
  }, [modules, query]);

  const toggleExpand = (modId) => {
    setExpandedModules((prev) => {
      const next = new Set(prev);
      if (next.has(modId)) next.delete(modId);
      else next.add(modId);
      return next;
    });
  };

  const expandAll = () => {
    setExpandedModules(new Set(modules.map((m) => m.id)));
  };

  const collapseAll = () => {
    setExpandedModules(new Set());
  };

  const filteredModules = useMemo(() => {
    const q = query.trim().toLowerCase();
    return modules
      .filter((module) => sectionFilter === "all" || module.section === sectionFilter)
      .map((module) => {
        const modData = getModData(module);
        const modActions = modData?.actions || new Set();
        const screens = module.screens || [];

        const matchingScreens = screens.filter((screen) => {
          if (q) {
            const matchesScr = [screen.name, screen.id, screen.description].some((value) =>
              String(value || "").toLowerCase().includes(q),
            );
            if (!matchesScr && !module.name.toLowerCase().includes(q)) return false;
          }
          if (statusFilter && statusFilter !== "all") {
            const scrActions = modData?.screens?.get(screen.id) || modActions;
            const count = scrActions.size;
            const total = MATRIX_ACTION_KEYS.filter((act) =>
              (screen.availableActions || MATRIX_ACTION_KEYS).map(normalizeActionKey).includes(act)
            ).length;
            if (statusFilter === "granted" && count === 0) return false;
            if (statusFilter === "denied" && count > 0) return false;
            if (statusFilter === "partial" && (count === 0 || count === total)) return false;
          }
          return true;
        });

        const matchesModName = !q || [module.name, module.id, module.section].some((val) =>
          String(val || "").toLowerCase().includes(q),
        );

        if (statusFilter && statusFilter !== "all") {
          const modCount = modActions.size;
          const modTotal = MATRIX_ACTION_KEYS.length;
          const modMatchesStatus =
            (statusFilter === "granted" && modCount > 0) ||
            (statusFilter === "denied" && modCount === 0) ||
            (statusFilter === "partial" && modCount > 0 && modCount < modTotal);

          if (!modMatchesStatus && matchingScreens.length === 0) return null;
        } else if (!matchesModName && matchingScreens.length === 0) {
          return null;
        }

        return {
          ...module,
          screens: screens.length > 0 ? (q || statusFilter !== "all" ? matchingScreens : screens) : [],
        };
      })
      .filter(Boolean);
  }, [modules, query, statusFilter, sectionFilter, permissionStructure]);

  const allAreExpanded = filteredModules.length > 0 && filteredModules.every((m) => expandedModules.has(m.id));
  const restriction = getPermissionRestriction({ selectedRole, saving });

  return (
    <div className="rbac-permission-wrap">
      {/* Quick Presets Bar */}
      <div className="rbac-presets-bar">
        <span className="rbac-presets-label">Quick Presets:</span>
        <button
          type="button"
          className="rbac-preset-pill is-full"
          disabled={restriction.disabled}
          onClick={() => onApplyPreset && onApplyPreset(PERMISSION_PRESETS.FULL_ACCESS)}
          title="Grant all actions across all modules and screens"
        >
          <CheckCircle2 size={13} aria-hidden="true" /> {PRESET_LABELS[PERMISSION_PRESETS.FULL_ACCESS]}
        </button>
        <button
          type="button"
          className="rbac-preset-pill is-view"
          disabled={restriction.disabled}
          onClick={() => onApplyPreset && onApplyPreset(PERMISSION_PRESETS.VIEW_ONLY)}
          title="Grant View-only access across all modules and screens"
        >
          <Eye size={13} aria-hidden="true" /> {PRESET_LABELS[PERMISSION_PRESETS.VIEW_ONLY]}
        </button>
        <button
          type="button"
          className="rbac-preset-pill is-operational"
          disabled={restriction.disabled}
          onClick={() => onApplyPreset && onApplyPreset(PERMISSION_PRESETS.OPERATIONAL)}
          title="Grant View, Add, and Edit (exclude Delete) across all modules"
        >
          <Sliders size={13} aria-hidden="true" /> {PRESET_LABELS[PERMISSION_PRESETS.OPERATIONAL]}
        </button>
        <button
          type="button"
          className="rbac-preset-pill is-revoke"
          disabled={restriction.disabled}
          onClick={() => onApplyPreset && onApplyPreset(PERMISSION_PRESETS.REVOKE_ALL)}
          title="Clear all permissions across all modules and screens"
        >
          <XCircle size={13} aria-hidden="true" /> {PRESET_LABELS[PERMISSION_PRESETS.REVOKE_ALL]}
        </button>
      </div>

      <div className="rbac-permission-toolbar">
        <div className="rbac-permission-toolbar-top">
          <div className="rbac-permission-title-group">
            <h3>Permissions</h3>
            <span className="rbac-module-count-badge">
              {filteredModules.length} {filteredModules.length === 1 ? "module" : "modules"}
            </span>
          </div>
          <div className="rbac-toolbar-tools">
            <button
              type="button"
              className="rbac-expand-toggle-all"
              onClick={allAreExpanded ? collapseAll : expandAll}
              title={allAreExpanded ? "Collapse all modules" : "Expand all modules"}
            >
              <Layers size={14} aria-hidden="true" />
              <span>{allAreExpanded ? "Collapse All" : "Expand All"}</span>
            </button>
            <button
              type="button"
              className="rbac-export-btn"
              onClick={onExportCsv}
              title="Export permission matrix to CSV"
            >
              <Download size={14} aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            
          </div>
        </div>
        <div className="rbac-permission-toolbar-bottom">
          <div className="rbac-search-wrapper">
            <SearchBox value={query} onChange={onQuery} placeholder="Search modules & screens..." label="Search permissions" />
          </div>
          <div className="rbac-toolbar-filters">
            <select
              className="rbac-status-filter rbac-section-filter"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              title="Filter by functional category"
              aria-label="Filter permissions by section"
            >
              <option value="all">All Sections ({modules.length})</option>
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>{sec}</option>
              ))}
            </select>
            <select
              className="rbac-status-filter"
              value={statusFilter}
              onChange={(e) => onStatusFilterChange && onStatusFilterChange(e.target.value)}
              title="Filter by permission grant status"
              aria-label="Filter permissions by status"
            >
              <option value="all">All Screens</option>
              <option value="granted">Granted Only</option>
              <option value="denied">Denied Only</option>
              <option value="partial">Partial Only</option>
            </select>
            <MarkAllControl
              checked={markAllState.checked}
              indeterminate={markAllState.indeterminate}
              disabled={markAllState.disabled}
              roleName={selectedRole?.name}
              onChange={onMarkAll}
            />
          </div>
        </div>
      </div>
      {filteredModules.length ? (
        <div className="rbac-matrix" role="table" aria-label={`${selectedRole?.name || "Role"} permissions`}>
          <div className="rbac-matrix-row rbac-matrix-head" role="row">
            <span role="columnheader">Module &amp; Screens</span>
            {MATRIX_ACTION_COLUMNS.map((action) => (
              <span role="columnheader" key={action.key}>{action.label}</span>
            ))}
          </div>
          {filteredModules.map((module) => {
            const Icon = module.icon || ShieldCheck;
            const screens = module.screens || [];
            const isExpanded = expandedModules.has(module.id);
            const modData = getModData(module);
            const restriction = getPermissionRestriction({ selectedRole, saving });

            return (
              <div key={module.id} className="rbac-matrix-module-group">
                {/* Module Master Row */}
                <div className={`rbac-matrix-row rbac-matrix-module-row ${isExpanded ? "is-expanded" : ""}`} role="row">
                  <div
                    className="rbac-module-cell"
                    role="cell"
                    onClick={() => screens.length > 0 && toggleExpand(module.id)}
                  >
                    {screens.length > 0 ? (
                      <button
                        type="button"
                        className={`rbac-expand-btn ${isExpanded ? "is-expanded" : ""}`}
                        aria-label={isExpanded ? `Collapse ${module.name}` : `Expand ${module.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpand(module.id);
                        }}
                      >
                        <ChevronRight size={14} aria-hidden="true" />
                      </button>
                    ) : (
                      <span style={{ width: 26, flex: "0 0 26px" }} />
                    )}
                    <span className="rbac-module-icon"><Icon size={19} aria-hidden="true" /></span>
                    <div>
                      <strong>{module.name}</strong>
                      <small>
                        {module.section}
                        {screens.length > 0 ? (
                          <span className="rbac-screen-badge">
                            {screens.length} {screens.length === 1 ? "screen" : "screens"}
                          </span>
                        ) : null}
                      </small>
                    </div>
                  </div>

                  {MATRIX_ACTION_COLUMNS.map((action) => {
                    const supportedScreens = screens.filter((s) => (s.availableActions || MATRIX_ACTION_KEYS).map(normalizeActionKey).includes(action.key));
                    const isSupported = screens.length === 0
                      ? (module.availableActions || MATRIX_ACTION_KEYS).map(normalizeActionKey).includes(action.key)
                      : supportedScreens.length > 0;

                    let isChecked = false;
                    let isIndeterminate = false;
                    let enabledCount = 0;

                    if (selectedRole?.isProtected) {
                      isChecked = true;
                    } else if (screens.length === 0) {
                      isChecked = Boolean(modData?.actions?.has(action.key));
                    } else if (supportedScreens.length > 0) {
                      enabledCount = supportedScreens.filter((s) => {
                        const sActions = modData?.screens?.get(s.id);
                        if (sActions) return sActions.has(action.key);
                        return Boolean(modData?.actions?.has(action.key));
                      }).length;
                      isChecked = enabledCount === supportedScreens.length;
                      isIndeterminate = enabledCount > 0 && enabledCount < supportedScreens.length;
                    }

                    return (
                      <div className="rbac-matrix-action-cell" role="cell" key={`${module.id}-${action.key}`}>
                        <PermissionToggle
                          checked={isChecked}
                          indeterminate={isIndeterminate}
                          disabled={restriction.disabled || !isSupported}
                          disabledReason={!isSupported ? "Action not applicable for this module" : restriction.reason}
                          label={isIndeterminate ? `${action.label} ${module.name} (${enabledCount} of ${supportedScreens.length} screens)` : `${action.label} ${module.name} (All Screens)`}
                          onChange={(next) => {
                            if (!restriction.disabled && isSupported) {
                              onToggle({
                                roleId: selectedRole?.id,
                                moduleId: module.permissionKey || module.id,
                                screenId: null, // Master toggle
                                action: action.key,
                                checked: next,
                              });
                            }
                          }}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Screen Sub-Rows (When Expanded) */}
                {isExpanded && screens.map((screen) => {
                  return (
                    <div className="rbac-matrix-row rbac-matrix-screen-row" role="row" key={`${module.id}-${screen.id}`}>
                      <div className="rbac-screen-cell" role="cell">
                        <span className="rbac-screen-bullet" aria-hidden="true" />
                        <div className="rbac-screen-info">
                          <strong>{screen.name}</strong>
                          <small>{screen.description || screen.id}</small>
                        </div>
                      </div>

                      {MATRIX_ACTION_COLUMNS.map((action) => {
                        const isActionSupported = (screen.availableActions || MATRIX_ACTION_KEYS).map(normalizeActionKey).includes(action.key);
                        let isChecked = false;

                        if (selectedRole?.isProtected) {
                          isChecked = true;
                        } else {
                          const sActions = modData?.screens?.get(screen.id);
                          if (sActions) {
                            isChecked = sActions.has(action.key);
                          } else {
                            isChecked = Boolean(modData?.actions?.has(action.key));
                          }
                        }

                        return (
                          <div className="rbac-matrix-action-cell" role="cell" key={`${module.id}-${screen.id}-${action.key}`}>
                            <PermissionToggle
                              checked={isChecked}
                              disabled={restriction.disabled || !isActionSupported}
                              disabledReason={!isActionSupported ? "Action not supported for this screen" : restriction.reason}
                              label={`${action.label} ${screen.name}`}
                              onChange={(next) => {
                                if (!restriction.disabled && isActionSupported) {
                                  onToggle({
                                    roleId: selectedRole?.id,
                                    moduleId: module.permissionKey || module.id,
                                    screenId: screen.id,
                                    action: action.key,
                                    checked: next,
                                  });
                                }
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
                
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState title="No permissions found" message="Try searching by module, screen, section or action." />
      )}
    </div>
  );
}

function PermissionStateMark({ enabled, label }) {
  return (
    <span className={`rbac-permission-state ${enabled ? "is-enabled" : "is-disabled"}`} title={`${label}: ${enabled ? "Enabled" : "Disabled"}`}>
      {enabled ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
      <span>{enabled ? "Enabled" : "Disabled"}</span>
    </span>
  );
}

function UserRoleDetailsPanel({
  user,
  permissions,
  roles,
  modules,
  loading,
  error,
  onBack,
  onRetry,
  onToggleUserStatus,
  canToggleStatus = true,
  toggleDisabledReason = "",
  savingStatus = false,
}) {
  const roleNameByCode = useMemo(() => new Map(roles.map((role) => [normalizeRoleCode(role.code || role.name), role.name])), [roles]);
  const roleCodes = user?.roleCodes || [];
  const assignedRoleCode = roleCodes[0] || "";
  const isUserAccountActive = user?.isActive !== undefined && user?.isActive !== null
    ? Boolean(user.isActive)
    : String(user?.status || "Active").trim().toLowerCase() !== "inactive";
  const permissionIndex = useMemo(() => {
    const actionsByKey = new Map();
    const rowsByKey = new Map();
    (permissions || []).forEach((row) => {
      const rawKey = String(row?.module || "").trim();
      if (!rawKey) return;
      const lowerKey = rawKey.toLowerCase();
      const normKey = normalizeModuleKey(rawKey);
      const actions = Array.isArray(row.actions) ? row.actions : [];
      actionsByKey.set(rawKey, actions);
      actionsByKey.set(lowerKey, actions);
      if (normKey) actionsByKey.set(normKey, actions);
      rowsByKey.set(rawKey, row);
      rowsByKey.set(lowerKey, row);
      if (normKey) rowsByKey.set(normKey, row);
    });
    return { actionsByKey, rowsByKey };
  }, [permissions]);
  const eligibleModules = useMemo(
    () => (assignedRoleCode ? getRoleEligibleModules(assignedRoleCode, modules) : modules),
    [assignedRoleCode, modules]
  );

  return (
    <div className="rbac-user-detail-view">
      <div className="rbac-user-detail-topbar">
        <button type="button" className="cms-btn cms-btn-ghost" onClick={onBack}>
          <ChevronLeft size={15} /> Back
        </button>
        <div>
          <h3>User Role Details</h3>
          <p>{user?.name || "Selected user"}</p>
        </div>
        {!loading && !error && user && onToggleUserStatus ? (
          <button
            type="button"
            className={`cms-btn ${isUserAccountActive ? "cms-btn-danger" : "cms-btn-primary"}`}
            style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: "6px" }}
            disabled={!canToggleStatus || savingStatus}
            title={!canToggleStatus && toggleDisabledReason ? toggleDisabledReason : (isUserAccountActive ? "Deactivate this user account" : "Activate this user account")}
            onClick={() => onToggleUserStatus(user)}
          >
            {isUserAccountActive ? <UserX size={15} aria-hidden="true" /> : <UserCheck size={15} aria-hidden="true" />}
            <span>
              {savingStatus
                ? (isUserAccountActive ? "Deactivating..." : "Activating...")
                : (isUserAccountActive ? "Deactivate User" : "Activate User")}
            </span>
          </button>
        ) : null}
      </div>

      {loading ? <div className="rbac-loading-card"><SkeletonPage variant="form" rows={5} /></div> : null}
      {error && !loading ? (
        <EmptyState
          title="Unable to load user details"
          message="Unable to load user details. Please try again."
          action={<button type="button" className="cms-btn cms-btn-primary" onClick={onRetry}>Retry</button>}
        />
      ) : null}

      {!loading && !error && user ? (
        <>
          <div className="rbac-user-detail-grid">
            <section className="rbac-user-detail-card">
              <h4>User Information</h4>
              <dl>
                <div><dt>Name</dt><dd>{user.name || "Not provided"}</dd></div>
                <div><dt>User ID</dt><dd>{user.userId || user.id || "Not provided"}</dd></div>
                <div><dt>User Type</dt><dd>{user.userType || "User"}</dd></div>
                <div><dt>Department</dt><dd>{user.department || "Not provided"}</dd></div>
                <div><dt>Designation</dt><dd>{user.designation || "Not provided"}</dd></div>
                <div><dt>Status</dt><dd><StatusBadge value={user.status || "Active"} /></dd></div>
              </dl>
            </section>

            <section className="rbac-user-detail-card">
              <h4>Role Information</h4>
              <dl>
                <div>
                  <dt>Current Role(s)</dt>
                  <dd className="rbac-role-chips">
                    {roleCodes.length ? roleCodes.map((code) => (
                      <em key={code}>{roleNameByCode.get(normalizeRoleCode(code)) || code}</em>
                    )) : <small>No role assigned</small>}
                  </dd>
                </div>
                <div><dt>Assigned Role</dt><dd>{assignedRoleCode ? roleNameByCode.get(normalizeRoleCode(assignedRoleCode)) || assignedRoleCode : "Not assigned"}</dd></div>
                <div><dt>Role Status</dt><dd><StatusBadge value={user.status || "Active"} /></dd></div>
              </dl>
            </section>
          </div>

          <section className="rbac-user-detail-card rbac-user-permission-card">
            <h4>Permission Information (Modules &amp; Screens)</h4>
            <div className="rbac-detail-permission-table">
              <div className="rbac-detail-permission-row rbac-detail-permission-head">
                <span>Module / Screen</span>
                {MATRIX_ACTION_COLUMNS.map((action) => <span key={action.key}>{action.label}</span>)}
              </div>
              {eligibleModules.map((module) => {
                const lookupKeys = [
                  module.permissionKey,
                  module.id,
                  ...(module.legacyPermissionKeys || []),
                ].filter(Boolean);
                const modActions = [...new Set(lookupKeys.flatMap((key) => {
                  const lower = String(key).trim().toLowerCase();
                  const norm = normalizeModuleKey(lower);
                  return (
                    permissionIndex.actionsByKey.get(key) ||
                    permissionIndex.actionsByKey.get(lower) ||
                    permissionIndex.actionsByKey.get(norm) ||
                    []
                  );
                }))];
                const modScreens = module.screens || [];
                const moduleRow = lookupKeys
                  .map((key) => {
                    const lower = String(key).trim().toLowerCase();
                    const norm = normalizeModuleKey(lower);
                    return (
                      permissionIndex.rowsByKey.get(key) ||
                      permissionIndex.rowsByKey.get(lower) ||
                      permissionIndex.rowsByKey.get(norm)
                    );
                  })
                  .find(Boolean);
                const screenMap = new Map();
                (moduleRow?.screens || []).forEach((s) => {
                  const sActions = s.actions || [];
                  if (s.screenId) {
                    screenMap.set(s.screenId, sActions);
                    screenMap.set(String(s.screenId).trim().toLowerCase(), sActions);
                    const normScreen = normalizeModuleKey(s.screenId);
                    if (normScreen) screenMap.set(normScreen, sActions);
                  }
                });

                return (
                  <div key={module.id} className="rbac-detail-module-group">
                    <div className="rbac-detail-permission-row" style={{ background: "color-mix(in srgb, var(--cms-primary-soft) 40%, var(--cms-surface))" }}>
                      <span className="rbac-detail-module-name">
                        <strong>{module.name}</strong>
                        <small>{module.section} • {modScreens.length} screens</small>
                      </span>
                      {MATRIX_ACTION_COLUMNS.map((action) => (
                        <span key={action.key}>
                          <PermissionStateMark enabled={modActions.includes(action.key)} label={`${module.name} ${action.label}`} />
                        </span>
                      ))}
                    </div>
                    {modScreens.map((screen) => {
                      const scrActions = screenMap.get(screen.id) || modActions;
                      return (
                        <div className="rbac-detail-permission-row" key={screen.id} style={{ paddingLeft: "32px", borderBottom: "1px solid var(--cms-border)" }}>
                          <span className="rbac-detail-module-name">
                            <span style={{ fontSize: "12px", color: "var(--cms-text)" }}>• {screen.name}</span>
                            <small>{screen.description || screen.id}</small>
                          </span>
                          {MATRIX_ACTION_COLUMNS.map((action) => (
                            <span key={action.key}>
                              <PermissionStateMark enabled={scrActions.includes(action.key)} label={`${screen.name} ${action.label}`} />
                            </span>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}

function ModulePermissionMatrix({ modules, permissionRows, selectedRole, saving, query, onQuery, onToggle, markAllState, onMarkAll, onApplyPreset, onExportCsv, statusFilter, onStatusFilterChange }) {
  const [sectionFilter, setSectionFilter] = useState("all");
  useEffect(() => {
    setSectionFilter("all");
  }, [selectedRole?.id]);
  const actionsByModule = useMemo(() => {
    const map = new Map();
    (permissionRows || []).forEach((row) => {
      const rawKey = String(row.module || "").trim().toLowerCase();
      const normKey = normalizeModuleKey(rawKey);
      const actions = new Set(row.actions || []);
      if (rawKey) map.set(rawKey, actions);
      if (normKey) map.set(normKey, actions);
    });
    return map;
  }, [permissionRows]);
  const actionsForModule = useCallback((module) => {
    const rawId = String(module.permissionKey || module.id || "").trim().toLowerCase();
    const normId = normalizeModuleKey(rawId);
    if (actionsByModule.has(rawId)) return new Set(actionsByModule.get(rawId));
    if (actionsByModule.has(normId)) return new Set(actionsByModule.get(normId));
    const directId = String(module.id || "").trim().toLowerCase();
    if (actionsByModule.has(directId)) return new Set(actionsByModule.get(directId));
    return new Set((module.legacyPermissionKeys || []).flatMap((key) => [
      ...(actionsByModule.get(String(key).trim().toLowerCase()) || []),
      ...(actionsByModule.get(normalizeModuleKey(key)) || []),
    ]));
  }, [actionsByModule]);
  const sections = useMemo(() => [...new Set(modules.map((module) => module.section).filter(Boolean))].sort(), [modules]);
  const filteredModules = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return modules.filter((module) => {
      const actions = actionsForModule(module);
      const granted = actions.size > 0;
      const matchesText = !needle || [module.name, module.id, module.section].some((value) => String(value || "").toLowerCase().includes(needle));
      const matchesSection = sectionFilter === "all" || module.section === sectionFilter;
      const matchesStatus = statusFilter === "all" || (statusFilter === "granted" && granted) || (statusFilter === "denied" && !granted) || (statusFilter === "partial" && granted && actions.size < (module.availableActions || MATRIX_ACTION_KEYS).length);
      return matchesText && matchesSection && matchesStatus;
    });
  }, [actionsForModule, modules, query, sectionFilter, statusFilter]);
  const restriction = getPermissionRestriction({ selectedRole, saving });

  return <div className="rbac-permission-wrap">
    <div className="rbac-presets-bar">
      <span className="rbac-presets-label">Quick Presets:</span>
      <button type="button" className="rbac-preset-pill is-full" disabled={restriction.disabled} onClick={() => onApplyPreset(PERMISSION_PRESETS.FULL_ACCESS)}><CheckCircle2 size={13} /> {PRESET_LABELS[PERMISSION_PRESETS.FULL_ACCESS]}</button>
      <button type="button" className="rbac-preset-pill is-view" disabled={restriction.disabled} onClick={() => onApplyPreset(PERMISSION_PRESETS.VIEW_ONLY)}><Eye size={13} /> {PRESET_LABELS[PERMISSION_PRESETS.VIEW_ONLY]}</button>
      <button type="button" className="rbac-preset-pill is-operational" disabled={restriction.disabled} onClick={() => onApplyPreset(PERMISSION_PRESETS.OPERATIONAL)}><Sliders size={13} /> {PRESET_LABELS[PERMISSION_PRESETS.OPERATIONAL]}</button>
      <button type="button" className="rbac-preset-pill is-revoke" disabled={restriction.disabled} onClick={() => onApplyPreset(PERMISSION_PRESETS.REVOKE_ALL)}><XCircle size={13} /> {PRESET_LABELS[PERMISSION_PRESETS.REVOKE_ALL]}</button>
    </div>
    <div className="rbac-permission-toolbar">
      <div className="rbac-permission-toolbar-top"><div className="rbac-permission-title-group"><h3>Permissions</h3><span className="rbac-module-count-badge">{filteredModules.length} {filteredModules.length === 1 ? "module" : "modules"}</span></div><button type="button" className="rbac-export-btn" onClick={onExportCsv}><Download size={14} /> Export CSV</button></div>
      <div className="rbac-permission-toolbar-bottom"><div className="rbac-search-wrapper"><SearchBox value={query} onChange={onQuery} placeholder="Search modules..." label="Search modules" /></div><div className="rbac-toolbar-filters"><select className="rbac-status-filter rbac-section-filter" value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value)} aria-label="Filter modules by section"><option value="all">All Sections ({modules.length})</option>{sections.map((section) => <option key={section} value={section}>{section}</option>)}</select><select className="rbac-status-filter" value={statusFilter} onChange={(event) => onStatusFilterChange(event.target.value)} aria-label="Filter modules by permission status"><option value="all">All Modules</option><option value="granted">Granted Only</option><option value="denied">Denied Only</option><option value="partial">Partial Only</option></select><MarkAllControl {...markAllState} roleName={selectedRole?.name} onChange={onMarkAll} /></div></div>
    </div>
    {filteredModules.length ? <div className="rbac-matrix rbac-module-matrix" role="table" aria-label={`${selectedRole?.name || "Role"} module permissions`}><div className="rbac-matrix-row rbac-matrix-head" role="row"><span role="columnheader">Module</span><span role="columnheader">Module Access</span>{MATRIX_ACTION_COLUMNS.map((action) => <span role="columnheader" key={action.key}>{action.label}</span>)}</div>{filteredModules.map((module, index) => {
      const Icon = module.icon || ShieldCheck;
      const actions = actionsForModule(module);
      const availableActions = (module.availableActions || MATRIX_ACTION_KEYS).map(normalizeActionKey);
      const showSection = index === 0 || filteredModules[index - 1].section !== module.section;
      const permissionKey = module.permissionKey || module.id;
      return <Fragment key={module.id}>{showSection ? <div className="rbac-matrix-section-row" role="rowheader">{module.section}</div> : null}<div className="rbac-matrix-row rbac-matrix-module-row" role="row"><div className="rbac-module-cell" role="cell"><span className="rbac-module-icon"><Icon size={19} /></span><div><strong>{module.name}</strong><small>{module.section}</small></div></div><div className="rbac-matrix-action-cell" role="cell"><PermissionToggle checked={actions.size > 0} disabled={restriction.disabled} disabledReason={restriction.reason} label={`Module access for ${module.name}`} onChange={(checked) => onToggle({ roleId: selectedRole?.id, moduleId: permissionKey, action: ACTIONS.VIEW, checked })} /></div>{MATRIX_ACTION_COLUMNS.map((action) => <div className="rbac-matrix-action-cell" role="cell" key={action.key}><PermissionToggle checked={actions.has(action.key)} disabled={restriction.disabled || !availableActions.includes(action.key)} disabledReason={!availableActions.includes(action.key) ? "Action not applicable for this module" : restriction.reason} label={`${action.label} ${module.name}`} onChange={(checked) => onToggle({ roleId: selectedRole?.id, moduleId: permissionKey, action: action.key, checked })} /></div>)}</div></Fragment>;
    })}</div> : <EmptyState title="No modules found" message="Try a different module name, section, or permission filter." />}
  </div>;
}

function RoleDetails({
  selectedRole,
  selectedMember,
  modules,
  permissions,
  setPermissions,
  onUseRolePermissions,
  loading,
  saving,
  dirty,
  query,
  setQuery,
  onSave,
  onReset,
  onAddModule,
  onAddScreen,
}) {
  const updateAction = useCallback(({ roleId, moduleId, screenId, action, checked }) => {
    if (!selectedRole || String(roleId) !== String(selectedRole.id) || selectedRole.isProtected || loading || saving) return;
    const targetKey = String(moduleId || "").trim().toLowerCase();
    const modConfig = modules.find((m) => {
      const pKey = String(m.permissionKey || m.id || "").trim().toLowerCase();
      const idKey = String(m.id || "").trim().toLowerCase();
      return (
        pKey === targetKey ||
        idKey === targetKey ||
        normalizeModuleKey(pKey) === normalizeModuleKey(targetKey) ||
        normalizeModuleKey(idKey) === normalizeModuleKey(targetKey) ||
        (m.legacyPermissionKeys || []).some((lk) => String(lk).trim().toLowerCase() === targetKey || normalizeModuleKey(lk) === normalizeModuleKey(targetKey))
      );
    });
    if (!modConfig || !MATRIX_ACTION_KEYS.includes(action)) return;

    const canonicalModKey = modConfig.permissionKey || modConfig.id;
    const previousPermissions = [...permissions];
    const moduleIndex = previousPermissions.findIndex((row) => {
      const rowKey = String(row.module || "").trim().toLowerCase();
      return (
        rowKey === canonicalModKey.toLowerCase() ||
        normalizeModuleKey(rowKey) === normalizeModuleKey(canonicalModKey) ||
        rowKey === String(modConfig.id || "").trim().toLowerCase() ||
        normalizeModuleKey(rowKey) === normalizeModuleKey(modConfig.id)
      );
    });
    const moduleEntry = moduleIndex !== -1
      ? { ...previousPermissions[moduleIndex] }
      : { module: canonicalModKey, actions: [], screens: [] };

    const modScreens = modConfig.screens || [];
    const screenMap = new Map((moduleEntry.screens || []).map((s) => [s.screenId, [...(s.actions || [])]]));

    if (modScreens.length > 0) {
      modScreens.forEach((s) => {
        if (!screenMap.has(s.id)) {
          screenMap.set(s.id, [...(moduleEntry.actions || [])]);
        }
      });
    }

    if (screenId) {
      // Toggle for specific screen
      const currentActions = screenMap.get(screenId) || [];
      const nextActions = togglePermissionAction(currentActions, action, Boolean(checked));
      screenMap.set(screenId, nextActions);
    } else {
      // Master toggle across all screens
      if (modScreens.length > 0) {
        modScreens.forEach((s) => {
          if ((s.availableActions || MATRIX_ACTION_KEYS).includes(action)) {
            const currentActions = screenMap.get(s.id) || [];
            const nextActions = togglePermissionAction(currentActions, action, Boolean(checked));
            screenMap.set(s.id, nextActions);
          }
        });
      } else if (screenMap.size > 0) {
        // Module has screens in state (from backend) but modScreens is empty: update all screens
        for (const [sId, currentActions] of screenMap.entries()) {
          const nextActions = togglePermissionAction(currentActions, action, Boolean(checked));
          screenMap.set(sId, nextActions);
        }
      }
    }

    // Recompute module actions: an action is granted at module level if any screen has it
    const updatedScreens = [...screenMap.entries()].map(([sId, sActions]) => ({
      screenId: sId,
      actions: sActions,
    }));

    const aggregateActions = new Set();
    if (modScreens.length > 0 || screenMap.size > 0) {
      updatedScreens.forEach((s) => s.actions.forEach((a) => aggregateActions.add(a)));
    }
    // Also include directly toggled module actions if modScreens is empty or if no screens were updated
    if (modScreens.length === 0) {
      togglePermissionAction(moduleEntry.actions || [], action, Boolean(checked)).forEach((a) => aggregateActions.add(a));
    }

    const updatedModule = {
      ...moduleEntry,
      module: canonicalModKey,
      actions: [...aggregateActions],
      screens: updatedScreens,
    };

    if (moduleIndex !== -1) {
      previousPermissions[moduleIndex] = updatedModule;
    } else {
      previousPermissions.push(updatedModule);
    }

    setPermissions(normalizePermissionPayload(previousPermissions));
  }, [loading, modules, permissions, saving, selectedRole, setPermissions]);

  const editablePermissionTargets = useMemo(
    () => getEditablePermissionTargets(modules, selectedRole, loading || saving),
    [loading, modules, saving, selectedRole],
  );

  const markAllState = useMemo(() => {
    if (!selectedRole || loading || saving || !editablePermissionTargets.length) {
      return { checked: false, indeterminate: false, disabled: true };
    }

    const permissionMap = new Map();
    (permissions || []).forEach((row) => {
      const modKey = row.module;
      const modActions = new Set(row.actions || []);
      const screenMap = new Map((row.screens || []).map((s) => [s.screenId, new Set(s.actions || [])]));
      permissionMap.set(modKey, { actions: modActions, screens: screenMap });
      permissionMap.set(normalizeModuleKey(modKey), { actions: modActions, screens: screenMap });
    });

    let selectedCount = 0;
    editablePermissionTargets.forEach(({ moduleId, screenId, action }) => {
      const targetKey = String(moduleId || "").trim().toLowerCase();
      const configuredModule = modules.find((module) => {
        const pKey = String(module.permissionKey || module.id || "").trim().toLowerCase();
        const idKey = String(module.id || "").trim().toLowerCase();
        return (
          pKey === targetKey ||
          idKey === targetKey ||
          normalizeModuleKey(pKey) === normalizeModuleKey(targetKey) ||
          normalizeModuleKey(idKey) === normalizeModuleKey(targetKey)
        );
      });
      const mod = permissionMap.get(moduleId) ||
        permissionMap.get(normalizeModuleKey(moduleId)) ||
        (configuredModule ? permissionMap.get(configuredModule.id) || permissionMap.get(normalizeModuleKey(configuredModule.id)) : null) ||
        (configuredModule?.legacyPermissionKeys || [])
          .map((legacyKey) => permissionMap.get(legacyKey) || permissionMap.get(normalizeModuleKey(legacyKey)))
          .find(Boolean);
      if (!mod) return;
      if (screenId) {
        const scr = mod.screens.get(screenId);
        if (scr ? scr.has(action) : mod.actions.has(action)) {
          selectedCount++;
        }
      } else if (mod.actions.has(action)) {
        selectedCount++;
      }
    });

    return {
      checked: selectedCount === editablePermissionTargets.length,
      indeterminate: selectedCount > 0 && selectedCount < editablePermissionTargets.length,
      disabled: false,
    };
  }, [editablePermissionTargets, loading, permissions, saving, selectedRole]);

  const toggleMarkAll = () => {
    if (markAllState.disabled) return;
    const shouldEnable = !markAllState.checked;

    const nextPermissions = getUniquePermissionModules(modules).map((module) => {
      const modScreens = module.screens || [];
      const screens = modScreens.map((screen) => {
        const available = screen.availableActions || MATRIX_ACTION_KEYS;
        return {
          screenId: screen.id,
          actions: shouldEnable ? MATRIX_ACTION_KEYS.filter((a) => available.includes(a)) : [],
        };
      });
      const actions = shouldEnable ? (module.availableActions || MATRIX_ACTION_KEYS).map(normalizeActionKey) : [];
      return {
        module: module.permissionKey || module.id,
        actions,
        screens,
      };
    });

    setPermissions(normalizePermissionPayload(nextPermissions));
  };

  const [statusFilter, setStatusFilter] = useState("all");

  const applyPreset = useCallback((presetKey) => {
    if (!selectedRole || selectedRole.isProtected || loading || saving) return;
    const nextPermissions = getUniquePermissionModules(modules).map((module) => {
      const modScreens = module.screens || [];
      const screens = modScreens.map((screen) => {
        const available = screen.availableActions || MATRIX_ACTION_KEYS;
        return {
          screenId: screen.id,
          actions: getPresetActions(presetKey, available),
        };
      });
      const moduleAvailable = module.availableActions || MATRIX_ACTION_KEYS;
      const actions = getPresetActions(presetKey, moduleAvailable);
      return {
        module: module.permissionKey || module.id,
        actions,
        screens,
      };
    });
    setPermissions(normalizePermissionPayload(nextPermissions));
  }, [loading, modules, saving, selectedRole, setPermissions]);

  const handleExportCsv = useCallback(() => {
    if (!selectedRole) return;
    exportPermissionsToCsv(selectedRole, permissions, modules);
  }, [modules, permissions, selectedRole]);

  if (!selectedRole) {
    return (
      <section className="rbac-panel rbac-detail-panel">
        <EmptyState title="Select a role" message="Choose a role to view and stage permission changes." />
      </section>
    );
  }

  return (
    <section className="rbac-panel rbac-detail-panel">
      <div className="rbac-detail-header">
        <div className="rbac-selected-role">
          <RoleIcon role={selectedRole} selected />
          <div>
            <div className="rbac-selected-title">
              <h2>{selectedRole.name}</h2>
              {selectedRole.isProtected ? <span className="rbac-pill is-protected">Protected</span> : null}
              {selectedMember ? <span className="rbac-pill" style={{ background: "#dbeafe", color: "#1d4ed8", borderColor: "#93c5fd" }}>Member Override</span> : null}
            </div>
            <p>{selectedMember ? `${selectedMember.name} (${selectedMember.userId || selectedMember.id})` : selectedRole.description}</p>
          </div>
        </div>
        <div className="rbac-detail-actions">
          {selectedMember ? (
            <button type="button" className="cms-btn cms-btn-ghost" onClick={onUseRolePermissions} disabled={loading || saving}>
              ← Return to {selectedRole.name} Role
            </button>
          ) : null}
        </div>
      </div>

      {selectedMember ? (
        <div
          className="rbac-override-banner"
          style={{
            background: "#eff6ff",
            border: "1px solid #bfdbfe",
            borderRadius: "8px",
            padding: "12px 16px",
            marginBottom: "16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Users size={20} style={{ color: "#2563eb", flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 600, fontSize: "14px", color: "#1e3a8a" }}>
                Member Override Active: {selectedMember.name} ({selectedMember.userId || selectedMember.id})
              </div>
              <div style={{ fontSize: "12px", color: "#3b82f6" }}>
                You are configuring individual permissions for this specific user. These settings override base "{selectedRole.name}" permissions.
              </div>
            </div>
          </div>
          <button
            type="button"
            className="cms-btn cms-btn-outline cms-btn-sm"
            onClick={onUseRolePermissions}
            disabled={loading || saving}
            style={{ whiteSpace: "nowrap", flexShrink: 0 }}
          >
            ← Return to Role Permissions
          </button>
        </div>
      ) : null}

      {selectedRole.isProtected ? (
        <div className="rbac-protected-note">
          <AlertTriangle size={16} aria-hidden="true" />
          Super Admin keeps full platform access. Critical permissions cannot be changed from this frontend screen.
        </div>
      ) : null}

      {loading ? (
        <div className="rbac-loading-card"><SkeletonPage variant="form" rows={5} /></div>
      ) : (
        <>
          <ModulePermissionMatrix
            modules={modules}
            permissionRows={permissions}
            selectedRole={selectedRole}
            saving={saving}
            query={query}
            onQuery={setQuery}
            onToggle={updateAction}
            markAllState={markAllState}
            onMarkAll={toggleMarkAll}
            onApplyPreset={applyPreset}
            onExportCsv={handleExportCsv}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
          />
          <div className="rbac-savebar">
            <span>{dirty ? "You have unsaved permission changes." : "Permissions are up to date."}</span>
            <div>
              <button type="button" className="cms-btn cms-btn-ghost" onClick={onReset} disabled={!dirty || saving}>
                <RotateCcw size={15} /> Reset
              </button>
              <button type="button" className="cms-btn cms-btn-primary" onClick={onSave} disabled={!dirty || saving || selectedRole.isProtected}>
                {saving ? <RotateCcw className="rbac-spin" size={15} /> : <Save size={15} />} Save Permissions
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function UserRoleAssignment({ roles, modules, contextFilters, onRoleAssignmentsChanged }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState({ items: [], total: 0, page: 1, pageSize: PAGE_SIZE });
  const [toast, setToast] = useState(null);
  const [activeMenu, setActiveMenu] = useState(null);
  const [assignMenuOpen, setAssignMenuOpen] = useState(false);
  const [removalCandidate, setRemovalCandidate] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [statusCandidate, setStatusCandidate] = useState(null);
  const [detailsView, setDetailsView] = useState({
    open: false,
    loading: false,
    user: null,
    permissions: [],
    error: "",
  });
  const menuRef = useRef(null);

  const currentUser = useMemo(() => getAuthUser(), []);
  const currentUserIds = useMemo(() => {
    const ids = [currentUser?.userId, currentUser?.id]
      .filter((v) => v !== undefined && v !== null && String(v).trim() !== "")
      .map((v) => String(v).trim());
    return new Set(ids);
  }, [currentUser]);
  const isCurrentSuperAdmin = useMemo(() => {
    const candidates = [
      currentUser?.role,
      currentUser?.roleCode,
      currentUser?.roleName,
      ...(Array.isArray(currentUser?.roles) ? currentUser.roles : []),
      ...(Array.isArray(currentUser?.roleCodes) ? currentUser.roleCodes : []),
    ];
    return candidates.some((r) => normalizeRoleCode(typeof r === "object" ? r?.code || r?.name : r) === "SUPER_ADMIN");
  }, [currentUser]);

  const isUserActive = useCallback((user) => {
    if (!user) return true;
    if (typeof user.isActive === "boolean") return user.isActive;
    return String(user.status || "Active").trim().toLowerCase() !== "inactive";
  }, []);

  const getStatusActionState = useCallback((user) => {
    if (!user) {
      return {
        isActive: true,
        isSelf: false,
        isSuperAdminTarget: false,
        isAdminTargetBlocked: false,
        disabled: true,
        reason: "",
      };
    }
    const active = isUserActive(user);
    const targetIds = [user.id, user.userId]
      .filter((v) => v !== undefined && v !== null && String(v).trim() !== "")
      .map((v) => String(v).trim());
    const isSelf = targetIds.some((id) => currentUserIds.has(id));
    const targetRoleCodes = (user.roleCodes || []).map(normalizeRoleCode);
    const isSuperAdminTarget = targetRoleCodes.includes("SUPER_ADMIN");
    const isAdminTargetBlocked = targetRoleCodes.includes("ADMIN") && !isCurrentSuperAdmin;
    const isSaving = savingUserId === user.id;

    let reason = "";
    if (isSaving) reason = "Updating user status...";
    else if (isSelf) reason = "You cannot deactivate your own account.";
    else if (isSuperAdminTarget) reason = "Super Admin accounts cannot be deactivated.";
    else if (isAdminTargetBlocked) reason = "Only a Super Admin can deactivate an Admin account.";

    return {
      isActive: active,
      isSelf,
      isSuperAdminTarget,
      isAdminTargetBlocked,
      disabled: isSaving || isSelf || isSuperAdminTarget || isAdminTargetBlocked,
      reason,
    };
  }, [currentUserIds, isCurrentSuperAdmin, isUserActive, savingUserId]);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await getUserRoleAssignments({
        search: query,
        page,
        pageSize: PAGE_SIZE,
        ...(statusFilter !== "all" ? { status: statusFilter } : {}),
        ...contextFilters,
      });
      setResult(response.data);
    } catch (err) {
      setError(err?.message || "Unable to load user role assignments.");
    } finally {
      setLoading(false);
    }
  }, [page, query, statusFilter, contextFilters]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const totalPages = Math.max(1, Math.ceil((result.total || 0) / PAGE_SIZE));
  const displayedItems = useMemo(() => {
    const items = Array.isArray(result.items) ? result.items : [];
    if (statusFilter === "all") return items;
    const wantActive = statusFilter === "active";
    return items.filter((user) => isUserActive(user) === wantActive);
  }, [isUserActive, result.items, statusFilter]);
  const roleNameByCode = useMemo(() => new Map(roles.map((role) => [normalizeRoleCode(role.code || role.name), role.name])), [roles]);
  const assignableRoles = useMemo(
    () => roles.filter((role) => !ROLE_CODES_HIDDEN_FROM_ASSIGNMENT.has(normalizeRoleCode(role.code || role.name))),
    [roles],
  );

  const closeActionMenu = useCallback(() => {
    setActiveMenu(null);
    setAssignMenuOpen(false);
  }, []);

  useEffect(() => {
    if (!activeMenu) return undefined;
    const onPointerDown = (event) => {
      if (menuRef.current?.contains(event.target)) return;
      if (event.target.closest?.("[data-rbac-action-trigger='true']")) return;
      closeActionMenu();
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") closeActionMenu();
    };
    const onReposition = () => closeActionMenu();
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [activeMenu, closeActionMenu]);

  const toggleActionMenu = (user, event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setAssignMenuOpen(false);
    setActiveMenu((current) => (
      current?.user.id === user.id
        ? null
        : {
            user,
            rect: {
              top: rect.top,
              right: rect.right,
              bottom: rect.bottom,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            },
          }
    ));
  };

  const removeRole = async (user, roleCode) => {
    setSavingUserId(user.id);
    try {
      await removeRoleFromUser(user.id, roleCode);
      setToast({ type: "success", message: "Role assignment updated." });
      await loadAssignments();
      await onRoleAssignmentsChanged?.();
    } catch (err) {
      setToast({ type: "error", message: err?.message || "Unable to remove role assignment." });
    } finally {
      setSavingUserId("");
    }
  };

  const requestRemoveRole = (user) => {
    const roleCode = (user.roleCodes || [])[0];
    if (!roleCode) {
      setToast({ type: "info", message: "This user does not have a role to remove." });
      closeActionMenu();
      return;
    }
    if (ROLE_CODES_HIDDEN_FROM_ASSIGNMENT.has(normalizeRoleCode(roleCode))) {
      setToast({ type: "error", message: "Protected administrator roles cannot be removed here." });
      closeActionMenu();
      return;
    }
    setRemovalCandidate({ user, roleCode });
    closeActionMenu();
  };

  const confirmRemoveRole = async () => {
    if (!removalCandidate) return;
    await removeRole(removalCandidate.user, removalCandidate.roleCode);
    setRemovalCandidate(null);
  };

  const requestToggleUserStatus = (user) => {
    const statusState = getStatusActionState(user);
    if (statusState.disabled) {
      if (statusState.reason) {
        setToast({ type: "error", message: statusState.reason });
      }
      closeActionMenu();
      return;
    }
    setStatusCandidate({ user, nextIsActive: !statusState.isActive });
    closeActionMenu();
  };

  const confirmToggleUserStatus = async () => {
    if (!statusCandidate) return;
    const { user, nextIsActive } = statusCandidate;
    setSavingUserId(user.id);
    try {
      const response = await updateUserStatus(user.id, nextIsActive);
      const nextStatus = response?.data?.status || (nextIsActive ? "Active" : "Inactive");
      setResult((prev) => ({
        ...prev,
        items: (prev.items || []).map((item) =>
          String(item.id) === String(user.id)
            ? { ...item, isActive: nextIsActive, status: nextStatus }
            : item,
        ),
      }));
      setDetailsView((prev) => (
        prev.open && prev.user && String(prev.user.id) === String(user.id)
          ? { ...prev, user: { ...prev.user, isActive: nextIsActive, status: nextStatus } }
          : prev
      ));
      setStatusCandidate(null);
      setToast({
        type: "success",
        message: nextIsActive
          ? `${user.name || "User"} has been activated.`
          : `${user.name || "User"} has been deactivated and signed out.`,
      });
      await onRoleAssignmentsChanged?.();
    } catch (err) {
      const serverMessage =
        err?.response?.data?.message ||
        err?.response?.data?.Message ||
        err?.response?.data?.error ||
        err?.message ||
        `Unable to ${nextIsActive ? "activate" : "deactivate"} user.`;
      setToast({ type: "error", message: serverMessage });
    } finally {
      setSavingUserId("");
    }
  };

  const assignRole = async (user, roleCode, roleId = null) => {
    if (!roleCode) return;
    if ((user.roleCodes || []).some((code) => normalizeRoleCode(code) === normalizeRoleCode(roleCode))) {
      setToast({ type: "info", message: "This user already has that role." });
      return;
    }
    setSavingUserId(user.id);
    try {
      await assignRoleToUser(user.id, roleCode, roleId);
      setToast({ type: "success", message: "Role assignment updated." });
      closeActionMenu();
      await loadAssignments();
      await onRoleAssignmentsChanged?.();
    } catch (err) {
      setToast({ type: "error", message: err?.message || "Unable to assign role." });
    } finally {
      setSavingUserId("");
    }
  };

  const openUserDetails = async (user) => {
    closeActionMenu();
    setDetailsView({
      open: true,
      loading: true,
      user,
      permissions: [],
      error: "",
    });
    try {
      const detailResponse = await getUserRoleDetails(user.id);
      const detailUser = detailResponse.data || user;
      if (!detailUser) throw new Error("Unable to load user details.");
      const assignedRoleCode = (detailUser.roleCodes || user.roleCodes || [])[0];
      const permissionResponse = assignedRoleCode
        ? await getUserPermissions(detailUser.id || user.id, assignedRoleCode)
        : { data: [] };
      setDetailsView({
        open: true,
        loading: false,
        user: detailUser,
        permissions: permissionResponse.data || [],
        error: "",
      });
    } catch {
      setDetailsView((current) => ({
        ...current,
        loading: false,
        error: "Unable to load user details. Please try again.",
      }));
    }
  };

  const closeUserDetails = () => {
    setDetailsView({
      open: false,
      loading: false,
      user: null,
      permissions: [],
      error: "",
    });
  };

  const renderActionMenu = () => {
    if (!activeMenu) return null;
    const menuWidth = 214;
    const submenuWidth = 260;
    const menuHeight = 178;
    const assignItemOffset = 6;
    const gap = 8;
    const margin = 10;
    const safeTop = Math.max(82, margin);
    const pairWidth = menuWidth + gap + submenuWidth;
    const submenuMaxHeight = Math.min(360, Math.max(190, window.innerHeight - safeTop - margin));
    const mainTop = Math.min(
      Math.max(safeTop, activeMenu.rect.top - 12),
      Math.max(safeTop, window.innerHeight - menuHeight - margin),
    );
    const canFitPairRight = activeMenu.rect.right + gap + pairWidth <= window.innerWidth - margin;
    const canFitPairLeft = activeMenu.rect.left - gap - pairWidth >= margin;
    let mainLeft;
    let submenuSide = "right";

    if (canFitPairRight) {
      mainLeft = activeMenu.rect.right + gap;
      submenuSide = "right";
    } else if (canFitPairLeft) {
      mainLeft = activeMenu.rect.left - gap - menuWidth;
      submenuSide = "left";
    } else {
      mainLeft = Math.min(
        Math.max(margin, activeMenu.rect.left - menuWidth - gap),
        window.innerWidth - menuWidth - margin,
      );
      const availableRight = window.innerWidth - (mainLeft + menuWidth) - margin - gap;
      const availableLeft = mainLeft - margin - gap;
      submenuSide = availableRight >= submenuWidth || availableRight >= availableLeft ? "right" : "left";
    }

    const submenuLeft = submenuSide === "right"
      ? Math.min(mainLeft + menuWidth + gap, window.innerWidth - submenuWidth - margin)
      : Math.max(margin, mainLeft - submenuWidth - gap);
    const submenuTop = Math.min(
      Math.max(safeTop, mainTop + assignItemOffset),
      Math.max(safeTop, window.innerHeight - submenuMaxHeight - margin),
    );
    const mainStyle = { top: mainTop, left: mainLeft };
    const submenuStyle = {
      top: submenuTop,
      left: submenuLeft,
      "--rbac-submenu-max-height": `${submenuMaxHeight}px`,
    };
    const currentRoleCode = (activeMenu.user.roleCodes || [])[0];
    const isProtectedAssignedRole = Boolean(currentRoleCode) && ROLE_CODES_HIDDEN_FROM_ASSIGNMENT.has(normalizeRoleCode(currentRoleCode));
    const assignDisabled = isProtectedAssignedRole || savingUserId === activeMenu.user.id;
    const removeDisabled = !currentRoleCode || isProtectedAssignedRole || savingUserId === activeMenu.user.id;
    const statusAction = getStatusActionState(activeMenu.user);

    return createPortal(
      <div className="rbac-action-layer" ref={menuRef}>
        <div className="rbac-actions-menu" style={mainStyle} role="menu" aria-label={`Actions for ${activeMenu.user.name}`}>
          <button
            type="button"
            role="menuitem"
            className="rbac-action-menu-item"
            disabled={assignDisabled}
            title={isProtectedAssignedRole ? "System administrator roles cannot be reassigned" : undefined}
            onMouseEnter={() => {
              if (!assignDisabled) setAssignMenuOpen(true);
            }}
            onFocus={() => {
              if (!assignDisabled) setAssignMenuOpen(true);
            }}
            onClick={() => {
              if (!assignDisabled) setAssignMenuOpen((open) => !open);
            }}
          >
            <UserPlus size={16} aria-hidden="true" />
            <span>Assign Role</span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            role="menuitem"
            className="rbac-action-menu-item is-danger"
            disabled={removeDisabled}
            onMouseEnter={() => setAssignMenuOpen(false)}
            onFocus={() => setAssignMenuOpen(false)}
            onClick={() => requestRemoveRole(activeMenu.user)}
          >
            <UserMinus size={16} aria-hidden="true" />
            <span>Remove Role</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="rbac-action-menu-item"
            onMouseEnter={() => setAssignMenuOpen(false)}
            onFocus={() => setAssignMenuOpen(false)}
            onClick={() => openUserDetails(activeMenu.user)}
          >
            <Eye size={16} aria-hidden="true" />
            <span>View Details</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={`rbac-action-menu-item ${statusAction.isActive ? "is-danger" : ""}`}
            disabled={statusAction.disabled}
            title={statusAction.reason || (statusAction.isActive ? "Deactivate user account" : "Activate user account")}
            onMouseEnter={() => setAssignMenuOpen(false)}
            onFocus={() => setAssignMenuOpen(false)}
            onClick={() => requestToggleUserStatus(activeMenu.user)}
          >
            {statusAction.isActive ? (
              <>
                <UserX size={16} aria-hidden="true" />
                <span>Deactivate User</span>
              </>
            ) : (
              <>
                <UserCheck size={16} aria-hidden="true" />
                <span>Activate User</span>
              </>
            )}
          </button>
        </div>

        {assignMenuOpen && !assignDisabled ? (
          <div
            className="rbac-role-submenu"
            style={submenuStyle}
            role="menu"
            aria-label={`Select role to assign to ${activeMenu.user.name}`}
            onMouseEnter={() => setAssignMenuOpen(true)}
          >
            <div className="rbac-role-submenu-title">Select Role to Assign</div>
            <div className="rbac-role-submenu-list">
              {assignableRoles.map((role) => {
                const isCurrent = (activeMenu.user.roleCodes || []).some((code) => normalizeRoleCode(code) === normalizeRoleCode(role.code));
                return (
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={isCurrent}
                    key={role.code}
                    className={`rbac-role-submenu-item ${isCurrent ? "is-current" : ""}`}
                    disabled={savingUserId === activeMenu.user.id}
                    onClick={() => assignRole(activeMenu.user, role.code, role.roleId || role.id)}
                  >
                    {role.name}
                    {isCurrent ? <Check size={14} aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>,
      document.body,
    );
  };

  const detailsStatusAction = getStatusActionState(detailsView.user);

  return (
    <section className="rbac-panel rbac-assignment-panel">
      {detailsView.open ? (
        <UserRoleDetailsPanel
          user={detailsView.user}
          permissions={detailsView.permissions}
          roles={roles}
          modules={modules}
          loading={detailsView.loading}
          error={detailsView.error}
          onBack={closeUserDetails}
          onRetry={() => detailsView.user && openUserDetails(detailsView.user)}
          onToggleUserStatus={requestToggleUserStatus}
          canToggleStatus={!detailsStatusAction.disabled}
          toggleDisabledReason={detailsStatusAction.reason}
          savingStatus={Boolean(detailsView.user && savingUserId === detailsView.user.id)}
        />
      ) : (
        <>
      <div className="rbac-assignment-toolbar">
        <div
          className="rbac-status-filter-pills"
          role="group"
          aria-label="Filter users by account status"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            padding: "3px",
            borderRadius: "8px",
            border: "1px solid var(--cms-border)",
            background: "var(--cms-surface)",
            flexShrink: 0,
          }}
        >
          {[
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "inactive", label: "Inactive" },
          ].map((option) => {
            const isSelected = statusFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setStatusFilter(option.value);
                  setPage(1);
                }}
                style={{
                  border: 0,
                  borderRadius: "6px",
                  padding: "5px 11px",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                  background: isSelected ? "var(--cms-primary)" : "transparent",
                  color: isSelected ? "#ffffff" : "var(--cms-text-secondary, var(--cms-text))",
                  transition: "background 0.15s ease, color 0.15s ease",
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <SearchBox
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Search user, ID, type, department or role..."
          label="Search users"
        />
        <span className="rbac-api-note">Pagination-ready user role assignments</span>
      </div>

      {loading ? <div className="rbac-loading-card"><SkeletonPage variant="form" rows={5} /></div> : null}
      {error && !loading ? (
        <EmptyState
          title="Unable to load assignments"
          message={error}
          action={<button type="button" className="cms-btn cms-btn-primary" onClick={loadAssignments}>Retry</button>}
        />
      ) : null}
      {!loading && !error ? (
        displayedItems.length ? (
          <>
            <div className="rbac-user-table">
              <div className="rbac-user-row rbac-user-head">
                <span>Name</span>
                <span>ID</span>
                <span>User Type</span>
                <span>Department / Designation</span>
                <span>Current Role(s)</span>
                <span>Status</span>
                <span>Actions</span>
              </div>
              {displayedItems.map((user) => (
                <div className="rbac-user-row" key={user.id}>
                  <strong className="rbac-user-name"><span>{initials(user.name)}</span>{user.name}</strong>
                  <span>{user.userId || "Not provided"}</span>
                  <span>{user.userType || "User"}</span>
                  <span>{[user.department, user.designation].filter(Boolean).join(" / ") || "Not provided"}</span>
                  <span className="rbac-role-chips">
                    {(user.roleCodes || []).length ? user.roleCodes.map((code) => (
                      <em key={code}>{roleNameByCode.get(normalizeRoleCode(code)) || code}</em>
                    )) : <small>No role</small>}
                  </span>
                  <span><StatusBadge value={user.status || "Active"} /></span>
                  <span className="rbac-row-actions">
                    <button
                      type="button"
                      className={`rbac-row-menu-btn ${activeMenu?.user.id === user.id ? "is-open" : ""}`}
                      data-rbac-action-trigger="true"
                      aria-label={`Actions for ${user.name}`}
                      aria-haspopup="menu"
                      aria-expanded={activeMenu?.user.id === user.id}
                      disabled={savingUserId === user.id}
                      onClick={(event) => toggleActionMenu(user, event)}
                    >
                      <MoreVertical size={18} aria-hidden="true" />
                    </button>
                  </span>
                </div>
              ))}
            </div>
            <div className="rbac-pagination">
              <button type="button" className="rbac-page-btn" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                <ChevronLeft size={15} /> Previous
              </button>
              <span>Page {page} of {totalPages}</span>
              <button type="button" className="rbac-page-btn" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
                Next <ChevronRight size={15} />
              </button>
            </div>
          </>
        ) : (
          <EmptyState title="No users found" message="No matching user-role assignments are available from the current data source." />
        )
      ) : null}
        </>
      )}

      {renderActionMenu()}
      {removalCandidate ? (
        <ConfirmDialog
          title="Remove Role"
          danger
          loading={savingUserId === removalCandidate.user.id}
          confirmLabel="Remove Role"
          loadingLabel="Removing..."
          message={`${removalCandidate.user.name} currently has ${roleNameByCode.get(normalizeRoleCode(removalCandidate.roleCode)) || removalCandidate.roleCode}. This role will be removed from the user.`}
          onCancel={() => setRemovalCandidate(null)}
          onConfirm={confirmRemoveRole}
        />
      ) : null}
      {statusCandidate ? (
        <ConfirmDialog
          title={statusCandidate.nextIsActive ? "Activate User" : "Deactivate User"}
          danger={!statusCandidate.nextIsActive}
          loading={savingUserId === statusCandidate.user.id}
          confirmLabel={statusCandidate.nextIsActive ? "Activate User" : "Deactivate User"}
          loadingLabel={statusCandidate.nextIsActive ? "Activating..." : "Deactivating..."}
          message={
            statusCandidate.nextIsActive
              ? `Activate ${statusCandidate.user.name || "this user"}? They will immediately regain portal access with their assigned role.`
              : `Deactivate ${statusCandidate.user.name || "this user"}? They will be immediately signed out and blocked from logging in until reactivated. Their assigned role and historical records will be preserved.`
          }
          onCancel={() => setStatusCandidate(null)}
          onConfirm={confirmToggleUserStatus}
        />
      ) : null}
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />
    </section>
  );
}

export default function RolesPermissionsPage() {
  const { selectedCampus } = useCampusContext();
  const { selectedBoard, selectedAcademicYear, selectedBoardId, selectedAcademicYearId } = useAcademicContext();

  const activeCampusId = useMemo(() => parseNumericId(selectedCampus?.id ?? selectedCampus?.campusId), [selectedCampus]);
  const activeBoardId = useMemo(() => parseNumericId(selectedBoardId ?? selectedBoard?.id ?? selectedBoard?.boardId), [selectedBoardId, selectedBoard]);
  const activeAcademicYearId = useMemo(() => parseNumericId(selectedAcademicYearId ?? selectedAcademicYear?.id ?? selectedAcademicYear?.academicYearId), [selectedAcademicYearId, selectedAcademicYear]);

  const activeContextFilters = useMemo(() => ({
    campusId: activeCampusId,
    boardId: activeBoardId,
    academicYearId: activeAcademicYearId,
  }), [activeCampusId, activeBoardId, activeAcademicYearId]);

  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "user-role-assignment" ? "assignments" : "permissions";
  const routeParamsRef = useRef(searchParams);
  const routeSetterRef = useRef(setSearchParams);
  routeParamsRef.current = searchParams;
  routeSetterRef.current = setSearchParams;
  const updateRoleRoute = useCallback((changes, replace = true) => {
    const next = new URLSearchParams(routeParamsRef.current);
    Object.entries(changes).forEach(([key, value]) => value == null ? next.delete(key) : next.set(key, String(value)));
    if (next.toString() !== routeParamsRef.current.toString()) {
      routeParamsRef.current = next;
      routeSetterRef.current(next, { replace });
    }
  }, []);
  useEffect(() => {
    if (!["permission-matrix", "user-role-assignment"].includes(searchParams.get("tab"))) updateRoleRoute({ tab: "permission-matrix" });
  }, [searchParams, updateRoleRoute]);
  const selectionRestoreRef = useRef("");
  const selectionLoadersRef = useRef({});
  const [allRoles, setAllRoles] = useState([]);
  const [manageableRoles, setManageableRoles] = useState([]);
  const [modules, setModules] = useState([]);
  const [moduleCatalog, setModuleCatalog] = useState([]);
  const [selectedRole, setSelectedRole] = useState(null);
  const [selectedMember, setSelectedMember] = useState(null);
  const [roleMembers, setRoleMembers] = useState([]);
  const [membersError, setMembersError] = useState("");
  const [membersRole, setMembersRole] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [lastSavedPermissions, setLastSavedPermissions] = useState([]);
  const [roleQuery, setRoleQuery] = useState("");
  const [permissionQuery, setPermissionQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [permissionLoading, setPermissionLoading] = useState(false);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersDialogOpen, setMembersDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cloningRole, setCloningRole] = useState(null);
  const [creatingRole, setCreatingRole] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [deletingRole, setDeletingRole] = useState(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const permissionSaveInFlightRef = useRef(false);
  const permissionRequestRef = useRef(0);
  const selectedRoleIdRef = useRef(null);
  const pageRequestRef = useRef(0);
  const roleCountsRequestRef = useRef(0);

  useEffect(() => {
    selectedRoleIdRef.current = selectedRole?.id;
  }, [selectedRole?.id]);

  useLiveModuleSync("Roles", () => {
    refreshRoleCounts();
    if (selectedRole && !dirty && !saving) {
      loadPermissions(selectedRole);
    }
  });

  const refreshRoleCounts = useCallback(async () => {
    const requestId = roleCountsRequestRef.current + 1;
    roleCountsRequestRef.current = requestId;
    setAllRoles((roles) => roles.map((role) => ({ ...role, assignedUserCount: null })));
    setManageableRoles((roles) => roles.map((role) => ({ ...role, assignedUserCount: null })));
    try {
      const response = await getRoles(activeContextFilters);
      if (roleCountsRequestRef.current !== requestId) return;
      const nextAllRoles = response.data;
      setAllRoles(nextAllRoles);
      setManageableRoles(getManageableRoles(nextAllRoles));
      setSelectedRole((role) => (
        role
          ? getManageableRoles(nextAllRoles).find((nextRole) => String(nextRole.id) === String(role.id)) || getManageableRoles(nextAllRoles)[0] || null
          : role
      ));
    } catch (err) {
      console.error("Failed to refresh role counts:", err);
    }
  }, [activeContextFilters]);

  const dirty = useMemo(
    () => JSON.stringify(normalizePermissionPayload(permissions)) !== JSON.stringify(normalizePermissionPayload(lastSavedPermissions)),
    [lastSavedPermissions, permissions],
  );

  const loadPermissions = useCallback(async (role) => {
    if (!role) return;
    const requestId = permissionRequestRef.current + 1;
    permissionRequestRef.current = requestId;
    setPermissionLoading(true);
    try {
      const response = await getRolePermissions(role.id, role.code);
      if (permissionRequestRef.current !== requestId) return;
      setPermissions(response.data);
      setLastSavedPermissions(response.data);
    } catch (err) {
      if (permissionRequestRef.current === requestId) setToast({ type: "error", message: err?.message || "Unable to load role permissions." });
    } finally {
      if (permissionRequestRef.current === requestId) setPermissionLoading(false);
    }
  }, []);

  const loadRoleMembers = useCallback(async (role, openDialog = false) => {
    if (!role) return;
    setMembersLoading(true);
    if (openDialog) {
      setMembersRole(role);
      setRoleMembers([]);
      setMembersError("");
      setMembersDialogOpen(true);
    }
    try {
      const members = getUniqueMembers((await getRoleMembers(role.id, role.code, activeContextFilters)).data || []);
      setRoleMembers(members);
      setMembersError("");
      setMembersRole((current) => (
        current && String(current.id) === String(role.id)
          ? { ...current, assignedUserCount: role.assignedUserCount }
          : current
      ));
      return members;
    } catch (err) {
      setRoleMembers([]);
      setMembersError(err?.message || "Unable to load role members.");
      setToast({ type: "error", message: err?.message || "Unable to load role members." });
      return [];
    } finally {
      setMembersLoading(false);
    }
  }, [activeContextFilters]);

  const loadMemberPermissions = useCallback(async (member, role = selectedRole) => {
    if (!member || !role) return;
    setPermissionLoading(true);
    try {
      const roleCode = (member.roleCodes || [role.code])[0] || role.code;
      const response = await getUserPermissions(member.id, roleCode);
      setSelectedMember(member);
      setPermissions(response.data);
      setLastSavedPermissions(response.data);
      setMembersDialogOpen(false);
    } catch (err) {
      setToast({ type: "error", message: err?.message || "Unable to load member permissions." });
    } finally {
      setPermissionLoading(false);
    }
  }, [selectedRole]);

  const loadPage = useCallback(async () => {
    const requestId = pageRequestRef.current + 1;
    pageRequestRef.current = requestId;
    setLoading(true);
    setError("");
    try {
      const [rolesResponse, modulesResponse] = await Promise.all([
        getRoles(activeContextFilters),
        getModulesAndPermissions(),
      ]);
      if (pageRequestRef.current !== requestId) return;
      const nextAllRoles = rolesResponse.data;
      const nextManageableRoles = getManageableRoles(nextAllRoles);
      setAllRoles(nextAllRoles);
      setManageableRoles(nextManageableRoles);
      setModuleCatalog(modulesResponse.data);
      const searchParams = routeParamsRef.current;
      const persistedRoleId = searchParams?.get("roleId") || (typeof sessionStorage !== "undefined" ? sessionStorage.getItem("rbac_selected_role_id") : null) || selectedRoleIdRef.current;
      const persistedUserId = searchParams?.get("userId") || (typeof sessionStorage !== "undefined" ? sessionStorage.getItem("rbac_selected_user_id") : null);

      const role = (persistedRoleId
        ? nextManageableRoles.find((r) => String(r.id) === String(persistedRoleId) || String(r.roleId) === String(persistedRoleId) || String(r.code).toLowerCase() === String(persistedRoleId).toLowerCase())
        : null) || nextManageableRoles[0] || null;

      setModules(role ? getRoleEligibleModules(role.code, modulesResponse.data) : []);

      if (role) {
        try {
          const roleIdStr = String(role.id || role.roleId || role.code);
          sessionStorage.setItem("rbac_selected_role_id", roleIdStr);
        } catch {}
        updateRoleRoute({ roleId: String(role.id || role.roleId || role.code), userId: persistedUserId || null });
      }
      setSelectedRole(role);
      if (role) {
        const members = await loadRoleMembers(role);
        if (persistedUserId && members && members.length > 0) {
          const targetMember = members.find((m) => String(m.id) === String(persistedUserId) || String(m.userId) === String(persistedUserId));
          if (targetMember) {
            await loadMemberPermissions(targetMember, role);
          } else {
            setSelectedMember(null);
            await loadPermissions(role);
          }
        } else {
          setSelectedMember(null);
          await loadPermissions(role);
        }
      }
    } catch (err) {
      if (pageRequestRef.current === requestId) setError(err?.message || "Unable to load roles and permissions.");
    } finally {
      if (pageRequestRef.current === requestId) setLoading(false);
    }
  }, [activeContextFilters, loadPermissions, loadRoleMembers, updateRoleRoute]);

  useEffect(() => {
    loadPage();
  }, [loadPage]);

  useEffect(() => {
    const handleStaffRecordsUpdated = () => {
      refreshRoleCounts();
    };
    window.addEventListener("staff-records-updated", handleStaffRecordsUpdated);
    window.addEventListener("roles-updated", handleStaffRecordsUpdated);
    return () => {
      window.removeEventListener("staff-records-updated", handleStaffRecordsUpdated);
      window.removeEventListener("roles-updated", handleStaffRecordsUpdated);
    };
  }, [refreshRoleCounts]);

  useEffect(() => {
    if (!dirty) return undefined;
    const beforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  const guardDirty = () => !dirty || window.confirm("Discard unsaved permission changes?");

  const selectRole = async (role) => {
    if (String(role.id) === String(selectedRole?.id) && !selectedMember) return;
    if (!guardDirty()) return;
    try {
      const roleIdStr = String(role.id || role.roleId || role.code);
      sessionStorage.setItem("rbac_selected_role_id", roleIdStr);
      sessionStorage.removeItem("rbac_selected_user_id");
    } catch {}
    updateRoleRoute({ roleId: String(role.id || role.roleId || role.code), userId: null });
    setSelectedRole(role);
    setSelectedMember(null);
    setPermissions([]);
    setLastSavedPermissions([]);
    setPermissionQuery("");
    setModules([]);
    setModules(getRoleEligibleModules(role.code, moduleCatalog));
    await loadPermissions(role);
    await loadRoleMembers(role);
  };

  const openRoleMembers = async (role) => {
    await loadRoleMembers(role, true);
  };

  const closeMembersDialog = useCallback(() => {
    setMembersDialogOpen(false);
    setMembersRole(null);
    setRoleMembers([]);
    setMembersError("");
  }, []);

  const useRolePermissions = async () => {
    if (!selectedRole) return;
    if (!guardDirty()) return;
    try {
      sessionStorage.removeItem("rbac_selected_user_id");
    } catch {}
    updateRoleRoute({ userId: null });
    setSelectedMember(null);
    await loadPermissions(selectedRole);
    setMembersDialogOpen(false);
  };

  const selectMember = async (member) => {
    const role = membersRole || selectedRole;
    if (!role || (String(role.id) === String(selectedRole?.id) && String(member.id) === String(selectedMember?.id))) {
      closeMembersDialog();
      return;
    }
    if (!guardDirty()) return;
    try {
      const roleIdStr = String(role.id || role.roleId || role.code);
      const userIdStr = String(member.id || member.userId);
      sessionStorage.setItem("rbac_selected_role_id", roleIdStr);
      sessionStorage.setItem("rbac_selected_user_id", userIdStr);
    } catch {}
    updateRoleRoute({ roleId: String(role.id || role.roleId || role.code), userId: String(member.id || member.userId) });
    setSelectedRole(role);
    await loadMemberPermissions(member, role);
  };

  const selectTab = (tab) => {
    if (tab === activeTab) return;
    if (!guardDirty()) return;
    updateRoleRoute({ tab: tab === "assignments" ? "user-role-assignment" : "permission-matrix" }, false);
  };

  selectionLoadersRef.current = { permissions: loadPermissions, members: loadRoleMembers, member: loadMemberPermissions };
  const requestedRoleId = searchParams.get("roleId") || "";
  const requestedUserId = searchParams.get("userId") || "";
  useEffect(() => {
    if (loading || permissionLoading || !allRoles.length || !requestedRoleId) return undefined;
    const key = requestedRoleId + ":" + requestedUserId;
    const role = manageableRoles.find((item) => [item.id, item.roleId, item.code].some((id) => id != null && String(id).toLowerCase() === requestedRoleId.toLowerCase()));
    if (!role || selectionRestoreRef.current === key) return undefined;
    const sameRole = String(role.id) === String(selectedRole?.id);
    const sameMember = requestedUserId ? [selectedMember?.id, selectedMember?.userId].some((id) => id != null && String(id) === requestedUserId) : !selectedMember;
    if (sameRole && sameMember) { selectionRestoreRef.current = key; return undefined; }
    selectionRestoreRef.current = key;
    let active = true;
    const restore = async () => {
      setSelectedRole(role);
      setPermissions([]);
      setLastSavedPermissions([]);
      setModules(getRoleEligibleModules(role.code, moduleCatalog));
      const members = await selectionLoadersRef.current.members(role);
      if (!active) return;
      const member = requestedUserId ? (members || []).find((item) => [item.id, item.userId].some((id) => id != null && String(id) === requestedUserId)) : null;
      if (member) await selectionLoadersRef.current.member(member, role);
      else { setSelectedMember(null); await selectionLoadersRef.current.permissions(role); }
    };
    restore();
    return () => { active = false; };
  // Role/member changes made by this restoration must not cancel its pending read.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedRoleId, requestedUserId, loading, permissionLoading, manageableRoles, moduleCatalog]);

  const persistPermissions = useCallback(async (target, nextPermissions, previousPermissions = lastSavedPermissions) => {
    const role = target?.role;
    const member = target?.user;
    const targetType = target?.type || "role";
    if (!role || role.isProtected || saving || permissionSaveInFlightRef.current) return false;
    permissionSaveInFlightRef.current = true;
    setSaving(true);
    try {
      const normalized = normalizePermissionPayload(nextPermissions);
      const response = targetType === "user" && member
        ? await updateUserPermissions(member.id, {
            userId: member.id,
            roleId: role.id,
            roleCode: role.code,
            permissions: normalized,
          })
        : await updateRolePermissions(role.id, {
            roleId: role.id,
            roleCode: role.code,
            permissions: normalized,
          });
      const sameRole = String(selectedRole?.id) === String(role.id);
      const sameMember = !member || String(selectedMember?.id) === String(member.id);
      if (sameRole && sameMember) {
        setPermissions(response.data);
        setLastSavedPermissions(response.data);
      }
      setToast({ type: "success", message: `${member ? "Member" : "Role"} permissions saved.` });
      return true;
    } catch (err) {
      const sameRole = String(selectedRole?.id) === String(role.id);
      const sameMember = !member || String(selectedMember?.id) === String(member.id);
      if (sameRole && sameMember) setPermissions(previousPermissions);
      setToast({ type: "error", message: err?.message || "Unable to save permissions." });
      return false;
    } finally {
      permissionSaveInFlightRef.current = false;
      setSaving(false);
    }
  }, [lastSavedPermissions, saving, selectedMember, selectedRole]);

  const savePermissions = async () => {
    if (!selectedRole || selectedRole.isProtected) return;
    await persistPermissions({ type: selectedMember ? "user" : "role", role: selectedRole, user: selectedMember }, permissions, lastSavedPermissions);
  };

  // Derive the displayed rows from the selected role at render time. This also
  // keeps a member-override URL (for example `userId=866`) scoped to the
  // Accountant portal rather than falling back to the full admin catalog.
  const visiblePermissionModules = useMemo(() => {
    if (!selectedRole) return modules;
    const code = String(selectedRole.code || "").trim();
    const roleIdentifier = /^\d+$/.test(code) ? selectedRole.name : (code || selectedRole.name);
    return getRoleEligibleModules(roleIdentifier, moduleCatalog);
  }, [moduleCatalog, modules, selectedRole]);

  const routeNote = "";

  return (
    <DashboardLayout
      title="Roles & Permissions"
      subtitle="Configure system roles, module and screen-wise permissions, and user role assignments."
      breadcrumb={["Home", "Administration", "Roles & Permissions"]}
      backLinkPosition="below"
      backLink={
        <div className="cms-back-nav-bar">
          <Link
            to="/admin-dashboard/settings"
            className="cms-back-link"
            onClick={(event) => { if (!guardDirty()) event.preventDefault(); }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              color: "var(--cms-primary, #355e3b)",
              fontWeight: 650,
              fontSize: "13px",
              textDecoration: "none",
              cursor: "pointer",
            }}
          >
            <ArrowLeft size={16} /> Back to Settings
          </Link>
        </div>
      }
      actions={
        <div className="rbac-tabs" role="tablist" aria-label="Roles and permissions sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "permissions"}
            className={activeTab === "permissions" ? "is-active" : ""}
            onClick={() => selectTab("permissions")}
          >
            <ShieldCheck size={16} /> Permission Matrix
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "assignments"}
            className={activeTab === "assignments" ? "is-active" : ""}
            onClick={() => selectTab("assignments")}
          >
            <UserPlus size={16} /> User Role Assignment
          </button>
          {routeNote ? <span className="rbac-route-note"><Check size={14} /> {routeNote}</span> : null}
        </div>
      }
    >
      <main className="rbac-page">
        {loading ? <div className="rbac-loading-card"><SkeletonPage variant="form" rows={5} /></div> : null}
        {error && !loading ? (
          <EmptyState
            title="Unable to load Roles & Permissions"
            message={error}
            action={<button type="button" className="cms-btn cms-btn-primary" onClick={loadPage}>Retry</button>}
          />
        ) : null}

        {!loading && !error && activeTab === "permissions" ? (
          <div className="rbac-grid">
            <RoleList
              roles={manageableRoles}
              selectedRoleId={selectedRole?.id}
              onSelect={selectRole}
              onOpenMembers={openRoleMembers}
              onCloneRole={(role) => setCloningRole(role)}
              onNewRole={() => setCreatingRole(true)}
              onEditRole={(role) => setEditingRole(role)}
              onDeleteRole={(role) => setDeletingRole(role)}
              query={roleQuery}
              onQuery={setRoleQuery}
            />
            <RoleDetails
              selectedRole={selectedRole}
              selectedMember={selectedMember}
              modules={visiblePermissionModules}
              permissions={permissions}
              setPermissions={setPermissions}
              onUseRolePermissions={useRolePermissions}
              loading={permissionLoading}
              saving={saving}
              dirty={dirty}
              query={permissionQuery}
              setQuery={setPermissionQuery}
              onSave={savePermissions}
              onReset={() => setPermissions(lastSavedPermissions)}
            />
          </div>
        ) : null}

        {!loading && !error && activeTab === "assignments" ? <UserRoleAssignment roles={manageableRoles} modules={moduleCatalog} contextFilters={activeContextFilters} onRoleAssignmentsChanged={refreshRoleCounts} /> : null}
        {membersDialogOpen ? (
          <RoleMembersDialog
            role={membersRole}
            members={roleMembers}
            loading={membersLoading}
            error={membersError}
            onRetry={() => membersRole && loadRoleMembers(membersRole, true)}
            onSelectMember={selectMember}
            onClose={closeMembersDialog}
          />
        ) : null}

        {creatingRole ? (
          <CreateRoleModal
            onClose={() => setCreatingRole(false)}
            onCreateSuccess={async (newRole) => {
              setCreatingRole(false);
              setToast({ type: "success", message: `Role "${newRole.name || 'New Role'}" created successfully!` });
              await loadPage();
            }}
          />
        ) : null}
        {editingRole ? (
          <EditRoleModal
            role={editingRole}
            onClose={() => setEditingRole(null)}
            onEditSuccess={async (updated) => {
              setEditingRole(null);
              setToast({ type: "success", message: `Role "${updated.name}" updated successfully!` });
              await loadPage();
            }}
          />
        ) : null}
        {deletingRole ? (
          <ConfirmDialog
            isOpen={true}
            title="Delete Role"
            message={`Are you sure you want to delete "${deletingRole.name}"? This action cannot be undone.${deletingRole.assignedUserCount > 0 ? ` Note: ${deletingRole.assignedUserCount} user(s) currently have this role.` : ''}`}
            confirmText="Delete Role"
            confirmVariant="danger"
            onConfirm={async () => {
              try {
                await deleteRole(deletingRole.id);
                setToast({ type: "success", message: `Role "${deletingRole.name}" deleted successfully!` });
                setDeletingRole(null);
                await loadPage();
              } catch (err) {
                setToast({ type: "error", message: err?.message || "Failed to delete role." });
              }
            }}
            onCancel={() => setDeletingRole(null)}
          />
        ) : null}
        {cloningRole ? (
          <CloneRoleModal
            role={cloningRole}
            onClose={() => setCloningRole(null)}
            onCloneSuccess={async (newRole) => {
              setCloningRole(null);
              setToast({ type: "success", message: `Role "${newRole.name || 'Cloned Role'}" created successfully!` });
              await loadPage();
            }}
          />
        ) : null}
        
      </main>
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
