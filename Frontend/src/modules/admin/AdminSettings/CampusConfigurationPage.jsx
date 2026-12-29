import { useState, useMemo, useEffect, useCallback } from "react";
import { useLiveModuleSync } from "@/hooks/useLiveModuleSync.js";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { 
  Building2, 
  Plus, 
  Search, 
  Edit3, 
  Trash2, 
  CheckCircle2, 
  X, 
  ArrowLeft, 
  Building, 
  Check, 
  Phone, 
  Mail, 
  MapPin, 
  Radio, 
  Landmark, 
  ChevronDown,
  AlertTriangle,
  AlertCircle,
  Info
} from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import * as campusApi from "@/api/campusApi.js";
import {
  formatProperCollegeName,
  validateCollegeNameCapitalization,
  normalizeEmailInput,
  normalizeEmailAddress,
  isValidEmailAddress,
} from "@/modules/super-admin/superAdminValidation.js";
import "./CampusConfigurationPage.css";

const FALLBACK_BOARDS = [
  { id: 1, boardId: 1, code: "BIEAP", name: "Board of Intermediate Education, Andhra Pradesh", boardName: "Board of Intermediate Education, Andhra Pradesh" },
  { id: 2, boardId: 2, code: "TGBIE", name: "Telangana Board of Intermediate Education", boardName: "Telangana Board of Intermediate Education" },
  { id: 3, boardId: 3, code: "CBSE", name: "Central Board of Secondary Education", boardName: "Central Board of Secondary Education" },
  { id: 4, boardId: 4, code: "CISCE", name: "Council for the Indian School Certificate Examinations", boardName: "Council for the Indian School Certificate Examinations" },
  { id: 5, boardId: 5, code: "PUC-KA", name: "Karnataka Pre-University Education", boardName: "Karnataka Pre-University Education" },
  { id: 6, boardId: 6, code: "DGE-TN", name: "Tamil Nadu State Board – Higher Secondary", boardName: "Tamil Nadu State Board – Higher Secondary" },
];

const formatCampusAddress = (value) => {
  const seenParts = new Set();
  return String(value || "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => {
      const key = part.toLocaleLowerCase();
      if (!key || seenParts.has(key)) return false;
      seenParts.add(key);
      return true;
    })
    .join(", ");
};

const formatCampusDisplayName = (value) => {
  const cleanedName = String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[!.,;:]+$/g, "")
    .trim();

  return formatProperCollegeName(cleanedName);
};

const getCampusNameKey = (value) =>
  formatCampusDisplayName(value)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLocaleLowerCase();

const getCampusPhoneDisplay = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return { text: "", valid: true };
  const digits = raw.replace(/\D/g, "");
  const domesticNumber = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  const valid = domesticNumber.length === 10 && !/^0+$/.test(domesticNumber);
  return {
    text: valid ? `+91 ${domesticNumber.slice(0, 5)} ${domesticNumber.slice(5)}` : raw,
    valid,
  };
};

export default function CampusConfigurationPage() {
  const { 
    campuses, 
    selectedCampus, 
    setSelectedCampus, 
    addCampus, 
    updateCampus, 
    deleteCampus,
    toggleCampusStatus,
    fetchCampuses,
    loading: contextLoading 
  } = useCampusContext();

  const { boards: contextBoards } = useAcademicContext();

  // Combine and deduplicate available boards with IDs
  const availableBoards = useMemo(() => {
    // AcademicContext supplies the active master boards. Only use the local
    // fallback list when no master boards have been loaded (for offline/demo use).
    const combined = contextBoards?.length ? contextBoards : FALLBACK_BOARDS;
    const map = new Map();
    combined.forEach((b, idx) => {
      const name = b.name || b.boardName || b.code;
      const code = b.code || b.boardCode || name;
      const id = Number(b.id || b.boardId || idx + 1);
      if (name && !map.has(name)) {
        map.set(name, { id, boardId: id, code, name });
      }
    });
    return Array.from(map.values());
  }, [contextBoards]);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [boardDropdownOpen, setBoardDropdownOpen] = useState(false);

  // Backend Stats State
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);

  // Form Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCampus, setEditingCampus] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Custom In-App Delete Confirmation Modal State
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Custom In-App Alert Dialog State
  const [alertInfo, setAlertInfo] = useState(null);

  // Custom In-App Toast State
  const [toast, setToast] = useState(null);

  // Portal Tooltip State for truncated single-line table cells (Address / Email / Phone)
  const [cellTooltip, setCellTooltip] = useState(null);

  const showCellTooltip = useCallback((event, text) => {
    if (!text || text === "—") return;
    const target = event.currentTarget;
    const textEl = target.querySelector(".campus-cell-ellipsis");
    const isOverflowing = textEl ? textEl.scrollWidth > textEl.clientWidth + 1 : false;
    if (!isOverflowing && text.length <= 28) return;
    const rect = target.getBoundingClientRect();
    setCellTooltip({
      text,
      left: Math.min(Math.max(rect.left + rect.width / 2, 140), window.innerWidth - 140),
      top: rect.top > 90 ? rect.top - 8 : rect.bottom + 8,
      placement: rect.top > 90 ? "top" : "bottom",
    });
  }, []);

  const hideCellTooltip = useCallback(() => {
    setCellTooltip(null);
  }, []);

  const showToast = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  };

  // Form State
  const [formData, setFormData] = useState({
    name: "",
    code: "",
    address: "",
    phone: "",
    countryCode: "+91",
    email: "",
    boards: ["Board of Intermediate Education, Andhra Pradesh"],
    status: "Active (Displays in Header Selector)",
  });

  const [formError, setFormError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [emailError, setEmailError] = useState("");
  const validatePhone = (value) => {
    const phone = value.trim();
    if (!phone) return "";
    if (!/^[0-9]{10}$/.test(phone)) {
      return "Contact phone must contain exactly 10 digits.";
    }
    if (/^0+$/.test(phone)) {
      return "Contact phone cannot be all zeros.";
    }
    return "";
  };
  const validateEmail = (value) => {
    const email = normalizeEmailAddress(value);
    if (!email) return "";
    return isValidEmailAddress(email)
      ? ""
      : "Please enter a valid email address.";
  };

  // Load live statistics from /api/v1/campuses/stats
  const loadStats = useCallback(async () => {
    try {
      setStatsLoading(true);
      const selectedId = selectedCampus?.campusId || selectedCampus?.id;
      const statsData = await campusApi.getCampusStats(selectedId);
      if (statsData) {
        setStats(statsData);
      }
    } catch (err) {
      console.warn("Could not load campus stats from API:", err);
    } finally {
      setStatsLoading(false);
    }
  }, [selectedCampus]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useLiveModuleSync("Campus", () => {
    fetchCampuses();
    loadStats();
  });

  // Filtered Campuses
  const filteredCampuses = useMemo(() => {
    return campuses.filter((c) => {
      const boardsText = (c.boards || []).join(" ").toLowerCase();
      const campusName = c.name || c.campusName || "";
      const matchSearch =
        campusName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.code || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.address || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        boardsText.includes(searchTerm.toLowerCase());

      const matchStatus =
        statusFilter === "All" ||
        (statusFilter === "Active" && (c.status === "Active" || c.status === "Active (Displays in Header Selector)" || c.isActive === true)) ||
        (statusFilter === "Inactive" && (c.status === "Inactive" || c.isActive === false));

      return matchSearch && matchStatus;
    });
  }, [campuses, searchTerm, statusFilter]);

  const duplicateCampusNameCounts = useMemo(() => {
    const counts = new Map();
    filteredCampuses.forEach((campus) => {
      const key = getCampusNameKey(campus.name || campus.campusName);
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [filteredCampuses]);

  // Open Modal for Add
  const handleOpenAdd = () => {
    setPhoneError("");
    setEmailError("");
    setEditingCampus(null);
    setFormData({
      name: "",
      code: "",
      address: "",
      phone: "",
      countryCode: "+91",
      email: "",
      boards: ["Board of Intermediate Education, Andhra Pradesh"],
      status: "Active (Displays in Header Selector)",
    });
    setBoardDropdownOpen(false);
    setFormError("");
    setModalOpen(true);
  };

  // Open Modal for Edit
  const handleOpenEdit = (campus) => {
    setPhoneError("");
    setEmailError("");
    setEditingCampus(campus);
    const existingBoards = Array.isArray(campus.affiliatedBoards) && campus.affiliatedBoards.length > 0
      ? campus.affiliatedBoards.map((b) => b.boardName || b.name || b.boardCode || b.code)
      : Array.isArray(campus.boards) && campus.boards.length > 0
      ? campus.boards
      : ["Board of Intermediate Education, Andhra Pradesh"];

    setFormData({
      name: campus.name || campus.campusName || "",
      code: campus.code || campus.campusCode || "",
      address: campus.address || "",
      phone: (() => {
      let p = campus.phone || campus.contactPhone || "";
      const d = p.replace(/\D/g, "");
      if (d.length === 10) return d;
      if (d.length === 12 && d.startsWith("91")) return d.slice(2);
      return p;
    })(),
      email: normalizeEmailAddress(campus.email || ""),
      boards: existingBoards,
      status: (campus.status?.includes("Active") || campus.isActive) ? "Active (Displays in Header Selector)" : "Inactive",
    });
    setBoardDropdownOpen(false);
    setFormError("");
    setModalOpen(true);
  };

  // Toggle Board Selection
  const handleToggleBoard = (boardName) => {
    setFormData((prev) => {
      const exists = prev.boards.includes(boardName);
      if (exists) {
        if (prev.boards.length === 1) {
          setFormError("At least one board must be selected for the campus.");
          return prev;
        }
        setFormError("");
        return {
          ...prev,
          boards: prev.boards.filter((b) => b !== boardName),
        };
      } else {
        setFormError("");
        return {
          ...prev,
          boards: [...prev.boards, boardName],
        };
      }
    });
  };

  const handleSelectAllBoards = () => {
    setFormData((prev) => ({
      ...prev,
      boards: availableBoards.map((b) => b.name),
    }));
  };

  // Submit Modal Form
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    const contactError = validatePhone(formData.phone, formData.countryCode || "+91");
    setPhoneError(contactError);
    if (contactError) {
      document.getElementById("campusPhone")?.focus();
      return;
    }

    if (!formData.name.trim()) {
      setFormError("Campus Name is required.");
      return;
    }
    const capErr = validateCollegeNameCapitalization(formData.name);
    if (capErr) {
      setFormError(capErr.replace(/College name/gi, "Campus Name"));
      return;
    }
    if (!formData.code.trim()) {
      setFormError("Campus Code is required.");
      return;
    }
    if (!formData.boards || formData.boards.length === 0) {
      setFormError("Please select at least one affiliated board.");
      return;
    }

    if (submitting) return;
    if (formData.name.trim().length < 2 || !/\p{L}/u.test(formData.name)) {
      setFormError("Enter a campus name containing letters and at least 2 characters.");
      return;
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,49}$/.test(formData.code.trim())) {
      setFormError("Campus Code must start with a letter or number and contain only letters, numbers, hyphens or underscores (up to 50 characters).");
      return;
    }
    if (campuses.some((campus) =>
      String(campus.campusId ?? campus.id) !== String(editingCampus?.campusId ?? editingCampus?.id) &&
      String(campus.code || campus.campusCode || "").trim().toLowerCase() === formData.code.trim().toLowerCase()
    )) {
      setFormError("This campus code is already in use.");
      return;
    }
    const emailValidationError = validateEmail(formData.email);
    setEmailError(emailValidationError);
    if (emailValidationError) {
      setFormError(emailValidationError);
      document.getElementById("campusEmail")?.focus();
      return;
    }

    // Resolve Board IDs from selected board names
    const resolvedBoardIds = formData.boards
      .map((bName) => {
        const found = availableBoards.find((b) => b.name === bName || b.boardName === bName || b.code === bName);
        return found ? Number(found.id || found.boardId) : null;
      })
      .filter((id) => id != null && !isNaN(id));

    if (resolvedBoardIds.length !== formData.boards.length) {
      setFormError("Please select valid affiliated boards from the list.");
      return;
    }

    const payload = {
      campusName: formatProperCollegeName(formData.name.trim()),
      campusCode: formData.code.trim().toUpperCase(),
      address: formData.address.trim(),
      contactPhone: formData.phone.trim() ? `${formData.countryCode || "+91"} ${formData.phone.trim()}` : "",
      email: normalizeEmailAddress(formData.email),
      isHQ: editingCampus ? Boolean(editingCampus.isHQ) : false,
      isActive: formData.status.includes("Active"),
      boardIds: resolvedBoardIds,
    };

    try {
      setSubmitting(true);
      if (editingCampus) {
        const targetId = editingCampus.campusId ?? editingCampus.id;
        await updateCampus(targetId, payload);
        showToast(`Campus "${payload.campusName}" updated successfully.`);
      } else {
        await addCampus(payload);
        showToast(`Campus "${payload.campusName}" added successfully.`);
      }
      setModalOpen(false);
      await loadStats();
      await fetchCampuses();
    } catch (err) {
      setFormError(err.message || "Failed to save campus branch.");
    } finally {
      setSubmitting(false);
    }
  };

  // Prompt Custom In-App Delete Dialog
  const handleDeletePrompt = (campus) => {
    if (campuses.length <= 1) {
      setAlertInfo({
        title: "Cannot Delete Campus",
        message: "At least one campus branch must remain configured in the system.",
        type: "warning",
      });
      return;
    }
    setDeleteTarget(campus);
  };

  // Confirm In-App Delete Action
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.campusId ?? deleteTarget.id;
    const campusName = deleteTarget.name || deleteTarget.campusName;
    try {
      setDeleteLoading(true);
      await deleteCampus(targetId);
      setDeleteTarget(null);
      showToast(`Campus "${campusName}" deleted successfully.`);
      await loadStats();
      await fetchCampuses();
    } catch (err) {
      setDeleteTarget(null);
      setAlertInfo({
        title: "Deletion Error",
        message: err.message || "Failed to delete campus branch. Ensure there are no enrolled students or active records assigned to this branch.",
        type: "danger",
      });
    } finally {
      setDeleteLoading(false);
    }
  };

  // Status Toggle Handler
  const handleToggleStatus = async (campus) => {
    const targetId = campus.campusId ?? campus.id;
    const campusName = campus.name || campus.campusName;
    try {
      await toggleCampusStatus(targetId);
      showToast(`Status updated for "${campusName}".`);
      await loadStats();
      await fetchCampuses();
    } catch (err) {
      setAlertInfo({
        title: "Status Update Error",
        message: err.message || "Failed to toggle campus active status.",
        type: "danger",
      });
    }
  };

  // Helper to extract short code for board
  const getBoardCode = (boardName) => {
    const found = availableBoards.find((b) => b.name === boardName || b.boardName === boardName);
    if (found?.code) return found.code;
    if (boardName.includes("Andhra Pradesh")) return "BIEAP";
    if (boardName.includes("Telangana")) return "TGBIE";
    if (boardName.includes("Secondary Education")) return "CBSE";
    if (boardName.includes("Certificate Examinations")) return "CISCE";
    if (boardName.includes("Karnataka")) return "PUC-KA";
    if (boardName.includes("Tamil Nadu")) return "DGE-TN";
    return boardName.slice(0, 6).toUpperCase();
  };

  // Stats calculation with backend fallback
  const totalCount = stats?.totalCampuses ?? campuses.length;
  const activeCount = stats?.activeInHeader ?? campuses.filter((c) => c.status === "Active" || c.status === "Active (Displays in Header Selector)" || c.isActive).length;
  const inactiveCount = stats?.inactiveBranches ?? (totalCount - activeCount);

  return (
    <DashboardLayout
      title="Campus Configuration"
      subtitle="Manage multi-campus branches, branch codes, address, affiliated boards and active header branch selector."
      breadcrumb={["Home", "Settings", "Campus Configuration"]}
      backLink={
        <Link to="/admin-dashboard/settings" className="campus-back-btn">
          <ArrowLeft size={16} /> Back to Settings
        </Link>
      }
    >
      <div className="campus-config-container">
        {/* Banner matching Image 2 */}
        <div className="campus-master-banner">
          <div className="campus-master-title-group">
            <div className="campus-master-icon">
              <Building2 size={22} />
            </div>
            <h2>Campus &amp; Branch Master</h2>
          </div>
          <button type="button" className="campus-btn-add-primary" onClick={handleOpenAdd}>
            <Plus size={16} /> Add Campus Branch
          </button>
        </div>

        {/* Stats Cards */}
        <div className="campus-stats-grid">
          <div className="campus-stat-card">
            <div className="campus-stat-icon purple">
              <Building2 size={22} />
            </div>
            <div className="campus-stat-info">
              <h4>Total Campuses</h4>
              <p>{totalCount}</p>
            </div>
          </div>

          <div className="campus-stat-card">
            <div className="campus-stat-icon green">
              <CheckCircle2 size={22} />
            </div>
            <div className="campus-stat-info">
              <h4>Active in Header</h4>
              <p>{activeCount}</p>
            </div>
          </div>

          <div className="campus-stat-card">
            <div className="campus-stat-icon slate">
              <Radio size={22} />
            </div>
            <div className="campus-stat-info">
              <h4>Inactive Branches</h4>
              <p>{inactiveCount}</p>
            </div>
          </div>

          <div className="campus-stat-card">
            <div className="campus-stat-icon blue">
              <Building size={22} />
            </div>
            <div className="campus-stat-info">
              <h4>Selected Branch</h4>
              <p style={{ fontSize: 14 }}>{selectedCampus?.name || selectedCampus?.campusName || "Main Campus"}</p>
              <small>{selectedCampus?.code || selectedCampus?.campusCode || "MAIN"}</small>
            </div>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="campus-toolbar">
          <div className="campus-search-box">
            <Search size={16} color="#64748b" />
            <input
              type="text"
              placeholder="Search by campus name, code, board or address..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="campus-filter-tabs">
            {["All", "Active", "Inactive"].map((tab) => (
              <button
                key={tab}
                type="button"
                className={`campus-filter-btn ${statusFilter === tab ? "is-active" : ""}`}
                onClick={() => setStatusFilter(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {/* Campuses Table */}
        <div
          className="campus-table-card"
          role="region"
          aria-label="Campus and branch configuration directory"
          tabIndex={0}
          onScroll={hideCellTooltip}
        >
          <table className="campus-table">
            <thead>
              <tr>
                <th className="campus-col-name">Campus / Branch Name</th>
                <th className="campus-col-code">Branch Code</th>
                <th className="campus-col-boards">Affiliated Boards</th>
                <th className="campus-col-address">Address</th>
                <th className="campus-col-phone">Contact Phone</th>
                <th className="campus-col-email">Email</th>
                <th className="campus-col-actions" style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredCampuses.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: "30px", color: "#64748b" }}>
                    No campus branches found matching your search.
                  </td>
                </tr>
              ) : (
                filteredCampuses.map((campus) => {
                  const isSelected = String(selectedCampus?.id) === String(campus.id) || 
                                     String(selectedCampus?.campusId) === String(campus.campusId) ||
                                     selectedCampus?.code === campus.code;
                  const campusBoards = Array.isArray(campus.affiliatedBoards) && campus.affiliatedBoards.length > 0
                    ? campus.affiliatedBoards.map((b) => typeof b === "string" ? b : b?.boardName || b?.name || b?.boardCode || b?.code).filter(Boolean)
                    : Array.isArray(campus.boards) && campus.boards.length > 0 
                    ? campus.boards.map((b) => typeof b === "string" ? b : b?.boardName || b?.name || b?.boardCode || b?.code).filter(Boolean)
                    : ["Board of Intermediate Education, Andhra Pradesh"];
                  const campusName = formatCampusDisplayName(campus.name || campus.campusName);
                  const campusCode = String(campus.code || campus.campusCode || "").trim();
                  const hasDuplicateName = (duplicateCampusNameCounts.get(getCampusNameKey(campusName)) || 0) > 1;
                  const campusNameLabel = hasDuplicateName && campusCode
                    ? `${campusName} (${campusCode})`
                    : campusName;
                  const campusBoardNames = campusBoards.join(", ");

                  return (
                    <tr key={campus.campusId || campus.id} className={isSelected ? "is-selected" : ""}>
                      <td className="campus-col-name">
                        <div className="campus-name-cell">
                          <span className="campus-name-title" title={campusNameLabel}>
                            <span className="campus-name-text" title={campusNameLabel}>{campusNameLabel}</span>
                            {((campus.isHQ || campus.isDefault) || isSelected) && (
                              <span className="campus-badges-row">
                                {(campus.isHQ || campus.isDefault) && <span className="campus-active-badge">HQ</span>}
                                {isSelected && (
                                  <span
                                    className="campus-active-badge"
                                    style={{
                                      background: "var(--cms-primary-soft, #edf5ea)",
                                      color: "var(--cms-primary, #5a6e38)",
                                      borderColor: "var(--cms-primary-border, #cce8d1)",
                                    }}
                                  >
                                    Active in Header
                                  </span>
                                )}
                              </span>
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="campus-col-code">
                        <span className="campus-code-tag" title={campus.code || campus.campusCode || ""}>{campus.code || campus.campusCode}</span>
                      </td>
                      <td className="campus-col-boards">
                        <div className="campus-boards-cell" title={campusBoardNames} aria-label={`Affiliated boards: ${campusBoardNames}`} tabIndex={0}>
                          {campusBoards.slice(0, 2).map((bName) => (
                            <span 
                              key={bName} 
                              className="campus-board-tag"
                              title={bName}
                            >
                              <Landmark size={11} style={{ marginRight: 3, opacity: 0.8 }} />
                              {getBoardCode(bName)}
                            </span>
                          ))}
                          {campusBoards.length > 2 && (
                            <span className="campus-board-tag campus-board-count" title={campusBoardNames}>
                              +{campusBoards.length - 2}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="campus-col-address">
                        {(() => {
                          const addressText = formatCampusAddress(campus.address);
                          return (
                            <div
                              className="campus-cell-inline campus-cell-address"
                              aria-label={addressText || "Address unavailable"}
                              tabIndex={addressText ? 0 : undefined}
                              onMouseEnter={(e) => showCellTooltip(e, addressText)}
                              onMouseLeave={hideCellTooltip}
                              onFocus={(e) => showCellTooltip(e, addressText)}
                              onBlur={hideCellTooltip}
                            >
                              <MapPin size={13} color="#94a3b8" className="campus-cell-icon" />
                              <span className="campus-cell-ellipsis">{addressText || "—"}</span>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="campus-col-phone">
                        {(() => {
                          const phoneText = String(campus.phone || campus.contactPhone || "").trim();
                          const phoneDetails = getCampusPhoneDisplay(phoneText);
                          return (
                            <div
                              className="campus-cell-inline campus-cell-phone"
                              title={phoneText ? (phoneDetails.valid ? phoneDetails.text : `Invalid phone number: ${phoneText}`) : undefined}
                              aria-label={phoneText ? (phoneDetails.valid ? `Phone ${phoneDetails.text}` : `Invalid phone number ${phoneText}`) : "Phone unavailable"}
                              tabIndex={phoneText ? 0 : undefined}
                              onMouseEnter={(e) => showCellTooltip(e, phoneDetails.valid ? phoneDetails.text : `Invalid phone number: ${phoneText}`)}
                              onMouseLeave={hideCellTooltip}
                              onFocus={(e) => showCellTooltip(e, phoneDetails.valid ? phoneDetails.text : `Invalid phone number: ${phoneText}`)}
                              onBlur={hideCellTooltip}
                            >
                              <Phone size={13} color="#94a3b8" className="campus-cell-icon" />
                              <span className={`campus-phone-value campus-cell-ellipsis${phoneDetails.valid ? "" : " campus-cell-invalid"}`}>
                                {phoneText ? (phoneDetails.valid ? phoneDetails.text : `${phoneText} (invalid)`) : "—"}
                              </span>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="campus-col-email">
                        {(() => {
                          const emailText = String(campus.email || "").trim();
                          const normalizedEmail = normalizeEmailAddress(emailText);
                          const emailIsValid = !normalizedEmail || isValidEmailAddress(normalizedEmail);
                          return (
                            <div
                              className="campus-cell-inline campus-cell-email"
                              title={emailText ? (emailIsValid ? normalizedEmail : `Invalid email address: ${emailText}`) : undefined}
                              aria-label={emailText ? (emailIsValid ? `Email ${normalizedEmail}` : `Invalid email address ${emailText}`) : "Email unavailable"}
                              tabIndex={emailText ? 0 : undefined}
                              onMouseEnter={(e) => showCellTooltip(e, emailIsValid ? normalizedEmail : `Invalid email address: ${emailText}`)}
                              onMouseLeave={hideCellTooltip}
                              onFocus={(e) => showCellTooltip(e, emailIsValid ? normalizedEmail : `Invalid email address: ${emailText}`)}
                              onBlur={hideCellTooltip}
                            >
                              <Mail size={13} color="#94a3b8" className="campus-cell-icon" />
                              <span className={`campus-cell-ellipsis${emailIsValid ? "" : " campus-cell-invalid"}`}>
                                {emailText ? (emailIsValid ? normalizedEmail : `${emailText} (invalid)`) : "—"}
                              </span>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="campus-col-actions" style={{ textAlign: "right" }}>
                        <div className="campus-actions-row" style={{ justifyContent: "flex-end" }}>
                          {isSelected ? (
                            <span className="campus-selected-action" title="Already selected in top navbar" tabIndex={0} role="group" aria-label="Already selected in top navbar">
                              <button
                                type="button"
                                className="campus-action-btn select-branch is-selected"
                                disabled
                                aria-label="Already selected in top navbar"
                              >
                                <Check size={15} />
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="campus-action-btn select-branch"
                              onClick={() => setSelectedCampus(campus)}
                              title="Select this branch in topbar"
                              aria-label="Select Branch"
                            >
                              <Check size={15} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="campus-action-btn edit"
                            onClick={() => handleOpenEdit(campus)}
                            title="Edit Campus Details"
                            aria-label="Edit Campus Details"
                          >
                            <Edit3 size={15} />
                          </button>
                          {campuses.length > 1 && (
                            <button
                              type="button"
                              className="campus-action-btn delete"
                              onClick={() => handleDeletePrompt(campus)}
                              title="Delete Campus"
                              aria-label="Delete Campus"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Modal matching Image 1 with Board Multi-Select */}
        {modalOpen && createPortal(
          <div className="campus-modal-overlay" onClick={() => !submitting && setModalOpen(false)}>
            <div className="campus-modal-card" role="dialog" aria-modal="true" aria-labelledby="campus-modal-title" onClick={(e) => e.stopPropagation()}>
              <div className="campus-modal-header">
                <h3 id="campus-modal-title">{editingCampus ? "Edit Campus Branch" : "Add Campus Branch"}</h3>
                <button
                  type="button"
                  className="campus-modal-close-btn"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>

              {formError && (
                <div role="alert" style={{ padding: "8px 12px", background: "#fef2f2", color: "#b91c1c", borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
                  {formError}
                </div>
              )}

              <form onSubmit={handleFormSubmit} noValidate className="campus-modal-form">
                <div className="campus-modal-body">
                <div className="campus-modal-field">
                  <label htmlFor="campusName">
                    Campus Name <span className="star">*</span>
                  </label>
                  <input
                    id="campusName"
                    minLength={2}
                    maxLength={150}
                    type="text"
                    className="campus-modal-input"
                    placeholder="e.g. North Branch"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    onBlur={() => setFormData((prev) => ({ ...prev, name: formatProperCollegeName(prev.name || "") }))}
                    required
                  />
                </div>

                <div className="campus-modal-field">
                  <label htmlFor="campusCode">
                    Campus Code <span className="star">*</span>
                  </label>
                  <input
                    id="campusCode"
                    maxLength={50}
                    pattern="[A-Za-z0-9][A-Za-z0-9_\-]*"
                    title="Use letters, numbers, hyphens or underscores; start with a letter or number."
                    type="text"
                    className="campus-modal-input"
                    placeholder="e.g. NORTH"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    required
                  />
                </div>

                {/* Board Multi-Selection */}
                <div className="campus-modal-field">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 2 }}>
                    <label>
                      Affiliated Board(s) <span className="star">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleSelectAllBoards}
                      style={{ background: "none", border: "none", color: "var(--cms-primary, #5a6e38)", fontSize: 11.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
                    >
                      Select All
                    </button>
                  </div>

                  {/* Dropdown / Multi-Select Picker */}
                  <div className="campus-board-selector-wrap">
                    <button
                      type="button"
                      className={`campus-board-dropdown-trigger ${boardDropdownOpen ? "is-open" : ""}`}
                      onClick={() => setBoardDropdownOpen((v) => !v)}
                    >
                      <div className="campus-board-selected-chips">
                        {formData.boards.length === 0 ? (
                          <span style={{ color: "#94a3b8", fontSize: 13 }}>Select affiliated education boards...</span>
                        ) : (
                          formData.boards.map((bName) => (
                            <span key={bName} className="campus-board-pill-chip">
                              {getBoardCode(bName)}
                              <span
                                className="chip-remove-x"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleBoard(bName);
                                }}
                              >
                                &times;
                              </span>
                            </span>
                          ))
                        )}
                      </div>
                      <ChevronDown size={15} style={{ color: "#64748b", flexShrink: 0 }} />
                    </button>

                    {boardDropdownOpen && (
                      <div className="campus-board-dropdown-menu">
                        <div className="campus-board-menu-header">Select one or more education boards:</div>
                        <div className="campus-board-options-list">
                          {availableBoards.map((b) => {
                            const isChecked = formData.boards.includes(b.name) || formData.boards.includes(b.boardName);
                            return (
                              <label
                                key={b.name}
                                className={`campus-board-option-item ${isChecked ? "is-checked" : ""}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleBoard(b.name)}
                                />
                                <div className="campus-board-option-info">
                                  <strong>{b.code}</strong>
                                  <span>{b.name}</span>
                                </div>
                                {isChecked && <Check size={14} className="campus-board-check-icon" />}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="campus-modal-field">
                  <label htmlFor="campusAddress">Address</label>
                  <input
                    id="campusAddress"
                    maxLength={500}
                    type="text"
                    className="campus-modal-input"
                    placeholder="Full street address..."
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  />
                </div>

                <div className="campus-modal-two-col">
                  <div className="campus-modal-field">
                    <label htmlFor="campusPhone">Contact Phone</label>
                    <div className="campus-phone-input-wrap" aria-invalid={Boolean(phoneError)}>
                      <span className="campus-country-code-badge" title="India (+91)">
                        <span>🇮🇳 +91</span>
                      </span>
                      <input
                        id="campusPhone"
                        maxLength={10}
                        type="tel"
                        inputMode="numeric"
                        aria-invalid={Boolean(phoneError)}
                        aria-describedby={phoneError ? "campus-phone-error" : undefined}
                        className="campus-phone-input"
                        placeholder="98765 43210"
                        value={formData.phone}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, "").slice(0, 10);
                          setFormData((prev) => ({ ...prev, phone: val }));
                          setPhoneError(phoneError ? validatePhone(val) : "");
                        }}
                        onBlur={() => setPhoneError(validatePhone(formData.phone))}
                      />
                    </div>
                    {phoneError && <span id="campus-phone-error" role="alert" className="campus-phone-error">{phoneError}</span>}
                  </div>

                  <div className="campus-modal-field">
                    <label htmlFor="campusEmail">Email</label>
                    <input
                      id="campusEmail"
                      maxLength={150}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={Boolean(emailError)}
                      aria-describedby={emailError ? "campus-email-error" : undefined}
                      className="campus-modal-input"
                      placeholder="campus@domain.com"
                      value={formData.email}
                      onChange={(e) => {
                        const lowerEmail = normalizeEmailInput(e.target.value);
                        setFormData((prev) => ({ ...prev, email: lowerEmail }));
                        if (emailError) {
                          setEmailError(validateEmail(lowerEmail));
                        }
                      }}
                      onBlur={() => {
                        const normalized = normalizeEmailAddress(formData.email);
                        setFormData((prev) => ({ ...prev, email: normalized }));
                        setEmailError(validateEmail(normalized));
                      }}
                    />
                    {emailError && (
                      <span id="campus-email-error" role="alert" className="campus-phone-error">
                        {emailError}
                      </span>
                    )}
                  </div>
                </div>

                <div className="campus-modal-field">
                  <label htmlFor="campusStatus">Initial Status</label>
                  <select
                    id="campusStatus"
                    className="campus-modal-select"
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  >
                    <option value="Active (Displays in Header Selector)">
                      Active (Displays in Header Selector)
                    </option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                </div> {/* End .campus-modal-body */}

                <div className="campus-modal-actions">
                  <button
                    type="button"
                    className="campus-btn-cancel"
                    onClick={() => setModalOpen(false)}
                    disabled={submitting}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="campus-btn-save" disabled={submitting}>
                    {submitting ? "Saving..." : editingCampus ? "Save Changes" : "Save Campus"}
                  </button>
                </div>
              </form>
            </div>
          </div>, document.body
        )}

        {/* Custom In-App Delete Confirmation Modal Matching Image 1 */}
        {deleteTarget && (
          <div className="campus-modal-overlay" onClick={() => !deleteLoading && setDeleteTarget(null)}>
            <div className="campus-delete-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="campus-delete-modal-header">
                <h3 className="campus-delete-modal-title">Delete campus?</h3>
                <button
                  type="button"
                  className="campus-delete-modal-close"
                  onClick={() => !deleteLoading && setDeleteTarget(null)}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="campus-delete-modal-body">
                Campus {deleteTarget.name || deleteTarget.campusName} will be deleted from the database.
              </div>
              <div className="campus-delete-modal-actions">
                <button
                  type="button"
                  className="campus-delete-btn-cancel"
                  onClick={() => setDeleteTarget(null)}
                  disabled={deleteLoading}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="campus-delete-btn-confirm"
                  onClick={handleConfirmDelete}
                  disabled={deleteLoading}
                >
                  {deleteLoading ? "Deleting..." : "Confirm"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Custom In-App Alert Dialog */}
        {alertInfo && (
          <div className="campus-modal-overlay" onClick={() => setAlertInfo(null)}>
            <div className="campus-confirm-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="campus-confirm-header-row">
                <div className={`campus-confirm-icon-wrap ${alertInfo.type || "warning"}`}>
                  {alertInfo.type === "danger" ? (
                    <AlertCircle size={24} />
                  ) : alertInfo.type === "info" ? (
                    <Info size={24} />
                  ) : (
                    <AlertTriangle size={24} />
                  )}
                </div>
                <div className="campus-confirm-content">
                  <h3 className="campus-confirm-title">{alertInfo.title}</h3>
                  <p className="campus-confirm-desc">{alertInfo.message}</p>
                </div>
              </div>
              <div className="campus-modal-actions" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="campus-btn-save"
                  onClick={() => setAlertInfo(null)}
                >
                  Okay
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Portal Tooltip for truncated table cells */}
        {cellTooltip && createPortal(
          <div
            className={`campus-cell-tooltip is-${cellTooltip.placement}`}
            style={{ left: cellTooltip.left, top: cellTooltip.top }}
            aria-hidden="true"
          >
            {cellTooltip.text}
          </div>,
          document.body,
        )}

        {/* Custom In-App Toast Notification */}
        {toast && (
          <div className="campus-toast-wrapper">
            <div className={`campus-toast-item ${toast.type || "success"}`}>
              <span>{toast.message}</span>
              <button
                type="button"
                className="campus-toast-close"
                onClick={() => setToast(null)}
                aria-label="Dismiss notification"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
