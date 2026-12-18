import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { buildPrintBrandingHeaderHtml, renderJsPdfBrandingHeader, resolvePdfCollegeBranding } from "@/utils/pdfBranding.js";
import {
  Home,
  LayoutDashboard,
  Building2,
  Layers,
  BedDouble,
  ShieldCheck,
  Users,
  Clock,
  ArrowRightLeft,
  UserCheck,
  BarChart3,
  Search,
  Plus,
  Download,
  Edit3,
  Trash2,
  Eye,
  Check,
  X,
  Printer,
  Phone,
  Mail,
  UserPlus,
  RotateCcw,
  Sparkles,
  TrendingUp,
  AlertTriangle,
  FileSpreadsheet,
  ChevronDown,
  Calendar,
  Sun,
  Moon,
  Bookmark,
  Save,
  IndianRupee,
  Info,
  CheckCircle2,
  XCircle,
  LogOut,
  AlertCircle,
  ArrowRight,
  Receipt,
} from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { Modal, ConfirmDialog, StatusBadge, Toast, Skeleton, SkeletonRow, SkeletonInput, SkeletonButton } from "@/shared/components/Ui.jsx";
import apiClient, { getApiErrorMessage } from "@/api/axios.js";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import { getAuthUser } from "@/modules/auth/authStorage.js";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { isWardenRole } from "@/routes/ProtectedRoute.jsx";
import * as hostelApi from "@/api/hostelApi.js";
import "./HostelPage.css";
import useLiveModuleSync from "@/hooks/useLiveModuleSync.js";

// ── Tab Configurations (4 Major Tabs with Subtabs matching Transport Reference) ──
const majorTabs = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "setup", label: "Hostel Master Setup", icon: Building2 },
  { id: "students", label: "Student Management", icon: Users },
  { id: "reports", label: "Reports", icon: BarChart3 },
];

const setupSubtabs = [
  { id: "blocks", label: "Hostel Blocks", title: "Hostel Blocks Master", subtitle: "Configure physical residences, gender assignments, and floor capacity", icon: Building2 },
  { id: "rooms", label: "Rooms & Bed Allocation", title: "Rooms & Bed Allocation", subtitle: "Unified management of room accommodation types, tariffs, bed inventories, and allocations", icon: Home },
  { id: "wardens", label: "Warden Allocation", title: "Resident Wardens", subtitle: "Staff assignments, duty blocks, direct phone lines, and supervision oversight", icon: Users },
];

const studentSubtabs = [
  { id: "allocations", label: "Student Hostel Allocation", title: "Student Room Allocations", subtitle: "Active resident students, room and bed numbers, joining records, and room vacate workflow", icon: UserPlus },
  { id: "attendance", label: "Hostel Attendance Register", title: "Hostel Attendance Register", subtitle: "Biometric and roll call daily logs for resident hostellers", icon: Users },
  { id: "outpasses", label: "Outpass & Leave Management", title: "Outpass & Leave Requests", subtitle: "Manage student gate passes, weekend home permissions, emergency leaves, and warden approvals", icon: ArrowRightLeft },
  { id: "transfers", label: "Transfer & Vacate Student", title: "Hostel Transfers & Bed Vacations", subtitle: "Track inter-block migrations, room swaps, and official bed vacation applications", icon: RotateCcw },
];

const hostelViewPaths = {
  dashboard: "/hostel",
  setup: { blocks: "/hostel?tab=setup&subtab=blocks", rooms: "/hostel?tab=setup&subtab=rooms", wardens: "/hostel?tab=setup&subtab=wardens" },
  students: { allocations: "/hostel?tab=students&subtab=allocations", attendance: "/hostel?tab=students&subtab=attendance", outpasses: "/hostel?tab=students&subtab=outpasses", transfers: "/hostel?tab=students&subtab=transfers" },
  reports: "/hostel?tab=reports",
};
const resolveHostelView = (pathname, search = "") => {
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  if (!/^\/(?:dashboard\/)?hostel(?:\/|$)/.test(path)) return null;
  const suffix = path.replace(/^\/(?:dashboard\/)?hostel\/?/, "");
  const view = { major: "dashboard", setup: "blocks", student: "allocations" };
  const setup = { "master": "blocks", "master-setup": "blocks", "master-setup/blocks": "blocks", "master-setup/rooms-beds": "rooms", "master-setup/rooms": "rooms", "master-setup/wardens": "wardens" };
  const students = { "students": "allocations", "students/allocations": "allocations", "student-allocation": "allocations", "attendance": "attendance", "students/attendance": "attendance", "students/outpasses": "outpasses", "students/transfers": "transfers" };
  const params = new URLSearchParams(search);
  const tab = params.get("tab");
  const subtab = params.get("subtab");
  if (tab === "dashboard") return view;
  if (tab === "setup") return { ...view, major: "setup", setup: Object.hasOwn(hostelViewPaths.setup, subtab) ? subtab : "blocks" };
  if (tab === "students") return { ...view, major: "students", student: Object.hasOwn(hostelViewPaths.students, subtab) ? subtab : "allocations" };
  if (tab === "reports") return { ...view, major: "reports" };
  if (Object.hasOwn(setup, suffix)) return { ...view, major: "setup", setup: setup[suffix] };
  if (Object.hasOwn(students, suffix)) return { ...view, major: "students", student: students[suffix] };
  if (suffix === "reports") return { ...view, major: "reports" };
  return view;
};

// Loading presentation reuses the same primitives as Student Management.
function HostelSkeletonTable({ title, headers, filters = 2 }) {
  return <section className="cms-card cms-hostel-loading-table">
    <div className="cms-card-head"><div><h3>{title}</h3><Skeleton style={{ width: 240, maxWidth: "100%", height: 12 }} /></div><SkeletonButton /></div>
    <div className="cms-card-body cms-hostel-loading-filters">{Array.from({ length: filters }, (_, index) => <SkeletonInput key={index} label={false} />)}</div>
    <div className="cms-table-wrap"><table className="cms-table"><thead><tr>{headers.map((header, index) => <th key={index}>{header}</th>)}</tr></thead><tbody>{Array.from({ length: 5 }, (_, index) => <SkeletonRow key={index} columns={headers.length} />)}</tbody></table></div>
    <div className="cms-card-foot"><Skeleton style={{ width: 150, height: 12 }} /><SkeletonButton width={180} /></div>
  </section>;
}

function HostelLoadingSkeleton({ section = "dashboard", reportCategory = "Block Report" }) {
  const blockHeaders = ["Code", "Block Name", "Category", "Floors", "Rooms", "Total Beds", "Occupied / Vacant", "Resident Warden", "Status", "Actions"];
  const allocationHeaders = ["Student Name", "Admission ID", "Hostel Facility", "Room & Bed", "Joining Date", "Status", "Actions"];
  const metrics = (count, className = "cms-dash-kpi-grid") => <div className={className}>{Array.from({ length: count }, (_, index) => <div key={index} className="cms-dash-kpi-card"><Skeleton style={{ width: 36, height: 36, flexShrink: 0 }} /><div className="cms-hostel-loading-metric"><Skeleton style={{ width: "70%", height: 12 }} /><Skeleton style={{ width: "40%", height: 26 }} /><Skeleton style={{ width: "85%", height: 12 }} /></div></div>)}</div>;
  if (section === "dashboard") return <div className="cms-hostel-stack cms-hostel-loading" role="status" aria-label="Loading hostel dashboard" aria-busy="true">
    <div className="cms-dash-header-row"><div><div className="cms-dash-header-title">Hostel Management Dashboard</div><Skeleton style={{ width: 440, maxWidth: "100%", height: 14, marginTop: 10 }} /></div><SkeletonButton width={240} /></div>
    <div className="cms-dash-info-banner"><Skeleton style={{ width: "75%", height: 16 }} /></div>
    {metrics(8)}
    <div className="cms-dash-quick-bar"><span className="cms-dash-quick-label">Quick Actions</span>{Array.from({ length: 5 }, (_, index) => <SkeletonButton key={index} width={130} />)}</div>
    <div className="cms-dash-occupancy-card"><Skeleton style={{ width: 220, height: 16 }} /><Skeleton style={{ width: "100%", height: 10, marginTop: 18 }} /><Skeleton style={{ width: "60%", height: 12, marginTop: 12 }} /></div>
    <HostelSkeletonTable title="Hostel Blocks" headers={blockHeaders.slice(1)} />
    <div className="cms-dash-split-grid"><HostelSkeletonTable title="Recent Student Allocations" headers={allocationHeaders.slice(0, 4)} filters={0} /><HostelSkeletonTable title="Outpass Requests" headers={["Student", "Reason", "Dates", "Status"]} filters={0} /></div>
  </div>;
  const definitions = {
    blocks: ["Hostel Blocks", blockHeaders],
    rooms: ["Rooms & Bed Allocation", ["Room No", "Hostel Block", "Floor", "Room Sharing / Type", "Capacity", "Occupied Beds", "Bed Layout", "Monthly Tariff", "Status", "Actions"]],
    categories: ["Room Categories", ["Category Name", "Tier Type", "Capacity", "Monthly Tariff", "Rooms", "Total Beds", "Available In Blocks", "Status", "Actions"]],
    wardens: ["Resident Wardens", ["Employee ID", "Warden Name", "Designation", "Assigned Facilities", "Phone", "Email", "Status", "Actions"]],
    allocations: ["Student Room Allocations", allocationHeaders],
    students: ["Student Room Allocations", allocationHeaders],
    attendance: ["Hostel Attendance Register", ["Admission No", "Student Name", "Hostel Block", "Room & Bed", "Morning Shift", "Night Inspection", "Status", "Actions"]],
    outpasses: ["Outpass & Leave Requests", ["Student", "Hostel Block", "Reason", "From Date", "To Date", "Status", "Actions"]],
    transfers: ["Hostel Transfers & Bed Vacations", ["Admission No", "Student Name", "Hostel Block", "Room & Bed No", "Status", "Actions"]],
  };
  const reportHeaders = {
    "Block Report": ["Block Code", "Block Name", "Category", "Total Floors", "Warden Name", "Primary Mobile", "Location", "Status"],
    "Room Report": ["Room No", "Block Name", "Floor", "Category", "Total Beds", "Occupied Beds", "Vacant Beds", "Status"],
    "Bed Allocation Report": ["Adm No", "Student Name", "Gender", "Hostel Block", "Room & Bed", "Join Date", "Monthly Fee", "Status"],
    "Student Allocation Report": ["Adm No", "Student Name", "Gender", "Hostel Block", "Room & Bed", "Join Date", "Monthly Fee", "Status"],
    "Attendance Report": ["Adm No", "Student Name", "Block", "Room & Bed", "Morning Shift", "Night Inspection"],
    "Outpass & Leave Report": ["Student Name", "Adm No", "Outpass Type", "Hostel & Room", "Departure", "Expected Return", "Status"],
    "Transfer & Vacate Report": ["Student Name", "Adm No", "Action Type", "Current Room", "Target Room / Fee Adjustment", "Date", "Status"],
    "Warden Report": ["Emp ID", "Warden Name", "Designation", "Supervised Facilities", "Primary Mobile", "Email", "Status"],
    "Monthly Revenue & Fee Report": ["Adm No", "Student Name", "Hostel Block", "Room & Bed", "Monthly Fee", "Amount Paid", "Amount Due", "Status", "Receipt & Mode", "Payment Date", "Action"],
  };
  const isReport = section === "reports";
  const [title, headers] = isReport ? [reportCategory, reportHeaders[reportCategory] || ["Student", "Block", "Room & Bed", "Dates", "Reason", "Status", "Actions"]] : definitions[section] || definitions.blocks;
  return <div className="cms-hostel-stack cms-hostel-loading" role="status" aria-label={isReport ? "Loading hostel reports" : `Loading ${title}`} aria-busy="true">
    {isReport && <div className="cms-report-filter-card"><div className="cms-report-filter-grid">{Array.from({ length: 3 }, (_, index) => <SkeletonInput key={index} />)}</div><SkeletonInput label={false} /></div>}
    {(section === "rooms" || section === "attendance" || section === "transfers" || (isReport && reportCategory === "Monthly Revenue & Fee Report")) && metrics(isReport ? 4 : 3, isReport ? "cms-revenue-report-kpis" : "cms-hostel-loading-stats")}
    <HostelSkeletonTable title={title} headers={headers} filters={isReport ? 0 : 2} />
  </div>;
}

// Dynamic academic year months derived from current calendar year (no static dummy array)
const buildAcademicMonthOptions = () => {
  const now = new Date();
  const startYear = now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1;
  const options = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(startYear, 5 + i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const lastDay = new Date(y, m, 0).getDate();
    const monthName = d.toLocaleString("default", { month: "long" });
    options.push({
      value: `${y}-${String(m).padStart(2, "0")}`,
      label: `${monthName} ${y}`,
      rangeText: `${monthName.slice(0, 3)} 1, ${y} – ${monthName.slice(0, 3)} ${lastDay}, ${y}`,
    });
  }
  return options;
};

const academicMonthOptions = buildAcademicMonthOptions();

const isUnenrolledAdmissionCandidate = (candidate) => {
  if (!candidate) return true;
  return false;
};

const hostelReportCategories = [
  { id: "Monthly Revenue & Fee Report", label: "Monthly Revenue & Fee Report" },
  { id: "Block Report", label: "Block Report" },
  { id: "Room Report", label: "Room Report" },
  { id: "Bed Allocation Report", label: "Bed Allocation Report" },
  { id: "Student Allocation Report", label: "Student Allocation Report" },
  { id: "Attendance Report", label: "Attendance Report" },
  { id: "Outpass & Leave Report", label: "Outpass & Leave Report" },
  { id: "Transfer & Vacate Report", label: "Transfer & Vacate Report" },
  { id: "Warden Report", label: "Warden Report" },
];

const reportOptions = [
  { id: "summary", label: "Hostel Facilities Summary" },
  { id: "occupancy", label: "Block-by-Block Occupancy" },
  { id: "allocations", label: "Resident Student Allocations" },
  { id: "wardens", label: "Wardens Directory & Lines" },
  { id: "attendance", label: "Daily Attendance Audit Log" },
  { id: "outpasses", label: "Outpass & Leave Movement Log" },
  { id: "transfers", label: "Migration & Vacate Movement Log" },
];

// ── CSV Export Utility ────────────────────────────────────────────────
function exportCsv(filename, rows = [], columns = []) {
  if (!Array.isArray(columns) || columns.length === 0) return;
  const safeRows = Array.isArray(rows) ? rows : [];
  const header = columns.map((col) => `"${String(col.label ?? "").replace(/"/g, '""')}"`).join(",");
  const body = safeRows.map((row) =>
    columns
      .map((col) => {
        let val;
        if (typeof col.value === "function") val = col.value(row);
        else if (typeof col.getter === "function") val = col.getter(row);
        else val = row ? row[col.key] : "";
        return `"${String(val ?? "").replace(/"/g, '""')}"`;
      })
      .join(",")
  );
  const blob = new Blob([[header, ...body].join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || "export.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }, 1000);
}

const extractCollection = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  const d = payload.data ?? payload.Data ?? payload;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.items ?? d?.Items)) return d.items ?? d.Items;
  if (Array.isArray(d?.data ?? d?.Data)) return d.data ?? d.Data;
  if (Array.isArray(d?.$values)) return d.$values;
  if (Array.isArray(payload.items ?? payload.Items)) return payload.items ?? payload.Items;
  return [];
};

const getVal = (obj, ...keys) => {
  if (!obj || typeof obj !== "object") return undefined;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== "") return obj[k];
  }
  return undefined;
};

// Normalize inconsistent legacy casing for display without changing saved values.
const formatHostelReportText = (value) => {
  const text = String(value ?? "").trim();
  if (!text || text === "-") return text || "-";
  return text.replace(/[A-Za-z]+(?:['-][A-Za-z]+)*/g, (word) => {
    if (word === word.toUpperCase()) return word;
    return `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}`;
  });
};

const parseNumericHostelAmount = (val) => {
  if (val === null || val === undefined || val === "" || val === "-" || val === "—") return 0;
  if (typeof val === "number") return Number.isFinite(val) && val >= 0 ? val : 0;
  const cleaned = String(val).replace(/[^0-9.]/g, "");
  const num = parseFloat(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : 0;
};

const inferHostelSharingCapacity = (specText = "", rawCap = 0) => {
  const num = Number(rawCap);
  if (Number.isFinite(num) && num > 0) return num;
  const spec = String(specText || "").trim();
  if (!spec) return 0;
  if (/single|solo|1\s*[-\s]*(?:bed|shar)/i.test(spec)) return 1;
  if (/double|two|twin|2\s*[-\s]*(?:bed|shar)/i.test(spec)) return 2;
  if (/triple|three|3\s*[-\s]*(?:bed|shar)/i.test(spec)) return 3;
  if (/four|quad|4\s*[-\s]*(?:bed|shar)/i.test(spec)) return 4;
  const m = spec.match(/(\d+)\s*[-\s]*(?:bed|shar)/i);
  if (m) {
    const parsed = Number(m[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
};

const isActiveAllocationStatus = (status) => {
  const st = String(status || "").trim().toLowerCase();
  return st === "active" || st === "allocated";
};

const getSharingTypeLabel = (capacity, roomTypeSpec = "") => {
  const cap = inferHostelSharingCapacity(roomTypeSpec, capacity);
  if (cap === 1) return "Single Sharing";
  if (cap === 2) return "Double Sharing";
  if (cap === 3) return "Triple Sharing";
  if (cap === 4) return "Four Sharing";
  if (cap > 4) return `${cap}-Bed Sharing`;
  return String(roomTypeSpec || "").trim() || "Standard Sharing";
};

const normalizeFeeConfigRecords = (rawList = []) => {
  const list = Array.isArray(rawList) ? rawList : [];
  return Array.from(
    new Map(
      list.map((fc, idx) => {
        const feeConfigId =
          fc.feeConfigId ??
          fc.FeeConfigId ??
          fc.hostelFeeConfigId ??
          fc.hostelFeeId ??
          fc.feeId ??
          fc.id ??
          fc.Id ??
          null;
        const hostelId = fc.hostelId ?? fc.HostelId ?? fc.blockId ?? null;
        const roomTypeId =
          fc.roomTypeId ?? fc.RoomTypeId ?? fc.roomType?.roomTypeId ?? fc.roomType?.id ?? null;
        const spec =
          fc.roomTypeSpecification ??
          fc.RoomTypeSpecification ??
          fc.roomTypeName ??
          fc.RoomTypeName ??
          fc.roomType?.roomTypeSpecification ??
          fc.roomType?.roomTypeName ??
          fc.sharingType ??
          fc.specification ??
          "";
        const cap =
          inferHostelSharingCapacity(
            spec,
            fc.bedCapacity ??
              fc.BedCapacity ??
              fc.sharingCapacity ??
              fc.capacity ??
              fc.roomType?.bedCapacity ??
              0
          ) || null;
        const acRaw = fc.acType ?? fc.AcType ?? fc.roomType?.acType ?? "";
        const id = feeConfigId ?? `${hostelId ?? "g"}-${roomTypeId ?? cap ?? idx}`;
        const rawAmount =
          fc.hostelFeeAmount ??
          fc.HostelFeeAmount ??
          fc.feeAmount ??
          fc.FeeAmount ??
          fc.monthlyFee ??
          fc.MonthlyFee ??
          fc.monthlyTariff ??
          fc.tariff ??
          fc.standardMonthlyFee ??
          fc.amount ??
          fc.fee ??
          fc.totalFee ??
          fc.TotalFee;
        return [
          String(id),
          {
            id,
            feeConfigId: feeConfigId ?? id,
            hostelId,
            hostelName: fc.hostelName || fc.HostelName || fc.blockName || "",
            roomTypeId,
            roomTypeSpecification: spec,
            bedCapacity: cap,
            acType: acRaw,
            feeFrequency: fc.feeFrequency || fc.FeeFrequency || fc.frequency || "Monthly",
            hostelFeeAmount: parseNumericHostelAmount(rawAmount),
            securityDeposit: parseNumericHostelAmount(fc.securityDeposit ?? fc.SecurityDeposit),
            effectiveDate: fc.effectiveDate ? String(fc.effectiveDate).split("T")[0] : "",
            status: fc.status || fc.Status || "Active",
          },
        ];
      })
    ).values()
  );
};

const isDeluxeCategory = (c) =>
  /deluxe/i.test(
    `${c?.name || ""} ${c?.specification || ""} ${c?.roomTypeSpecification || ""} ${c?.type || ""} ${c?.description || ""}`
  );

const sanitizeNonDeluxeLabel = (rawLabel = "", acType = "Non-AC", capacity = 1) => {
  const text = String(rawLabel || "").trim();
  const isAc =
    String(acType || "").trim().toLowerCase() === "ac" ||
    (/\bac\b/i.test(text) && !/non[-\s]?ac/i.test(text));
  const acText = isAc ? "AC" : "Non-AC";
  if (!text || /deluxe/i.test(text)) {
    return `${getSharingTypeLabel(capacity, "")} (${acText})`;
  }
  return text;
};

const filterNonDeluxeCategories = (catList = []) => {
  const seen = new Set();
  return (Array.isArray(catList) ? catList : []).filter((c) => {
    if (!c || isDeluxeCategory(c)) return false;
    const key = String(c.id || `${String(c.name || "").trim().toLowerCase()}-${c.acType || ""}-${c.capacity || 1}`);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// Parse individual student hostel fee override stored on allocation remarks in DB
const parseAllocationStudentFeeOverride = (rawRemarks = "") => {
  const text = String(rawRemarks || "");
  const match = text.match(/\[STUFEE:(\d+(?:\.\d+)?)(?:\|AUTO:(\d+(?:\.\d+)?))?\]/);
  const cleanRemarks = text
    .replace(/\s*\[STUFEE:[^\]]+\]/g, "")
    .replace(/\s*•?\s*Student Fee:\s*₹[\d,]+(?:\.\d+)?\/mo/gi, "")
    .trim();
  if (!match) {
    return {
      hasOverride: false,
      customMonthlyFee: null,
      savedAutoFee: null,
      cleanRemarks,
    };
  }
  const customFee = Number(match[1]);
  const savedAuto = match[2] !== undefined ? Number(match[2]) : null;
  if (!Number.isFinite(customFee) || customFee < 0) {
    return {
      hasOverride: false,
      customMonthlyFee: null,
      savedAutoFee: null,
      cleanRemarks,
    };
  }
  return {
    hasOverride: true,
    customMonthlyFee: customFee,
    savedAutoFee: savedAuto !== null && Number.isFinite(savedAuto) ? savedAuto : null,
    cleanRemarks,
  };
};

// Build DB-persisted allocation remarks with individual student fee override (maxLength <= 500)
const buildAllocationRemarksWithFee = ({
  existingRemarks = "",
  sharingType = "",
  autoFee = 0,
  customMonthlyFee = null,
  useAutoDefault = false,
} = {}) => {
  const parsed = parseAllocationStudentFeeOverride(existingRemarks);
  const autoAmount = Number(autoFee) > 0 ? Number(autoFee) : 0;
  if (!useAutoDefault && customMonthlyFee !== null && customMonthlyFee !== undefined && Number.isFinite(Number(customMonthlyFee)) && Number(customMonthlyFee) >= 0) {
    const customAmount = Number(customMonthlyFee);
    const feeTag = `[STUFEE:${customAmount}|AUTO:${autoAmount}]`;
    const baseNote =
      parsed.cleanRemarks && !/^[\w\s]+Sharing\s*\(/i.test(parsed.cleanRemarks)
        ? parsed.cleanRemarks
        : sharingType || "Hostel allocation";
    const summaryPart = `${baseNote} • Student Fee: ₹${customAmount.toLocaleString()}/mo ${feeTag}`;
    if (summaryPart.length <= 490) return summaryPart;
    const maxNoteLen = Math.max(20, 440 - feeTag.length);
    return `${baseNote.slice(0, maxNoteLen)} • ₹${customAmount.toLocaleString()}/mo ${feeTag}`;
  }
  const cleanLabel = sharingType || "Hostel allocation";
  return `${cleanLabel} (${autoAmount > 0 ? `₹${autoAmount.toLocaleString()}/mo` : "Hostel allocation"})`;
};

const resolveHostelSharingFee = ({
  allocation = null,
  room = null,
  hostelId = null,
  roomTypeId = null,
  feeConfigList = [],
  categoryList = [],
  roomList = [],
  bedList = [],
}) => {
  const stripRoomNo = (val) =>
    String(val || "")
      .replace(/\s*\([^)]*\)\s*$/g, "")
      .replace(/^Room\s*#?\s*/i, "")
      .replace(/^#/, "")
      .trim()
      .toLowerCase();

  const detectAcNorm = (val = "") => {
    const t = String(val || "").trim().toLowerCase();
    if (!t) return "";
    if (/non[-\s]?ac/.test(t)) return "non-ac";
    if (/\bac\b/.test(t)) return "ac";
    return "";
  };

  const cats = Array.isArray(categoryList) ? categoryList : [];
  const rList = Array.isArray(roomList) ? roomList : [];
  const bList = Array.isArray(bedList) ? bedList : [];

  const bedMatch =
    !room && allocation?.bedId
      ? bList.find((bd) => Number(bd.id) === Number(allocation.bedId))
      : null;

  const resolvedHostelId =
    Number(hostelId || room?.hostelId || allocation?.hostelId || bedMatch?.hostelId || 0) || null;

  const targetRoomId = Number(allocation?.roomId || bedMatch?.roomId || 0) || null;
  const targetRoomNo = stripRoomNo(allocation?.roomNumber || allocation?.room || bedMatch?.roomNumber);

  const matchedRoom =
    room ||
    rList.find(
      (r) =>
        (targetRoomId && Number(r.id) === targetRoomId) ||
        (resolvedHostelId &&
          Number(r.hostelId) === resolvedHostelId &&
          targetRoomNo &&
          (stripRoomNo(r.roomNo) === targetRoomNo || stripRoomNo(r.roomNumber) === targetRoomNo)) ||
        (targetRoomNo &&
          (stripRoomNo(r.roomNo) === targetRoomNo || stripRoomNo(r.roomNumber) === targetRoomNo))
    ) ||
    null;

  const resolvedRoomTypeId =
    Number(roomTypeId || matchedRoom?.roomTypeId || allocation?.roomTypeId || 0) || null;

  const roomTypeSpecCandidate =
    matchedRoom?.type ||
    matchedRoom?.roomTypeSpecification ||
    allocation?.roomTypeSpecification ||
    allocation?.roomTypeName ||
    allocation?.sharingType ||
    "";

  const matchedCat =
    cats.find(
      (c) =>
        (resolvedRoomTypeId && Number(c.id) === resolvedRoomTypeId) ||
        (roomTypeSpecCandidate &&
          (String(c.name || "").toLowerCase() === String(roomTypeSpecCandidate).toLowerCase() ||
            String(c.specification || "").toLowerCase() === String(roomTypeSpecCandidate).toLowerCase()))
    ) || null;

  // Prefer actual bed/sharing metadata (count beds in matchedRoom only when explicit capacity missing)
  const roomBedsCount = matchedRoom?.id
    ? bList.filter((bd) => Number(bd.roomId) === Number(matchedRoom.id)).length
    : 0;
  const rawCapacity = Number(
    matchedRoom?.capacity ||
      matchedRoom?.bedCapacity ||
      matchedCat?.capacity ||
      allocation?.sharingCapacity ||
      allocation?.bedCapacity ||
      roomBedsCount ||
      0
  );

  // Infer capacity from explicit numeric values and text specifications like "1 Sharing", "2-Share Non-AC", "Double Sharing"
  const specTextForCap = [
    matchedRoom?.type,
    matchedCat?.name,
    matchedCat?.specification,
    allocation?.sharingType,
    allocation?.roomTypeSpecification,
    allocation?.roomTypeName,
  ]
    .filter(Boolean)
    .join(" ");

  const inferredCapacity = inferHostelSharingCapacity(specTextForCap, rawCapacity) || 1;
  const sharingType = getSharingTypeLabel(inferredCapacity, specTextForCap);
  const acTypeNormalized =
    detectAcNorm(matchedRoom?.acType) ||
    detectAcNorm(matchedCat?.acType) ||
    detectAcNorm(allocation?.acType) ||
    detectAcNorm(specTextForCap);
  const displayAcType =
    matchedRoom?.acType ||
    matchedCat?.acType ||
    allocation?.acType ||
    (acTypeNormalized === "ac" ? "AC" : acTypeNormalized === "non-ac" ? "Non-AC" : "");

  // Enrich active fee configs with linked category capacity/AC metadata
  const activeConfigs = (Array.isArray(feeConfigList) ? feeConfigList : [])
    .filter((fc) => !/inactive|archived/i.test(String(fc.status || "Active")))
    .map((fc) => {
      const linkedCat = cats.find((c) => Number(c.id) === Number(fc.roomTypeId));
      const fcSpec =
        fc.roomTypeSpecification ||
        fc.roomTypeName ||
        linkedCat?.name ||
        linkedCat?.specification ||
        "";
      const fcCap = inferHostelSharingCapacity(
        fcSpec,
        fc.bedCapacity ?? fc.sharingCapacity ?? linkedCat?.capacity ?? 0
      );
      const fcAc =
        detectAcNorm(fc.acType) ||
        detectAcNorm(linkedCat?.acType) ||
        detectAcNorm(fcSpec);
      return {
        ...fc,
        _cap: fcCap,
        _ac: fcAc,
        _sharingLabel: getSharingTypeLabel(fcCap, fcSpec),
        _amount: parseNumericHostelAmount(
          fc.hostelFeeAmount ?? fc.feeAmount ?? fc.monthlyFee ?? fc.amount ?? fc.fee ?? fc.totalFee
        ),
      };
    })
    .filter((fc) => fc._amount > 0);

  const exactFeeConfig =
    activeConfigs.find(
      (fc) =>
        resolvedHostelId &&
        resolvedRoomTypeId &&
        Number(fc.hostelId) === resolvedHostelId &&
        Number(fc.roomTypeId) === resolvedRoomTypeId &&
        (!fc._cap || !inferredCapacity || fc._cap === inferredCapacity) &&
        (!acTypeNormalized || !fc._ac || fc._ac === acTypeNormalized)
    ) ||
    activeConfigs.find(
      (fc) =>
        resolvedRoomTypeId &&
        Number(fc.roomTypeId) === resolvedRoomTypeId &&
        (!fc._cap || !inferredCapacity || fc._cap === inferredCapacity) &&
        (!acTypeNormalized || !fc._ac || fc._ac === acTypeNormalized)
    ) ||
    activeConfigs.find(
      (fc) =>
        resolvedHostelId &&
        Number(fc.hostelId) === resolvedHostelId &&
        fc._cap === inferredCapacity &&
        (!acTypeNormalized || !fc._ac || fc._ac === acTypeNormalized)
    ) ||
    activeConfigs.find(
      (fc) =>
        resolvedHostelId &&
        Number(fc.hostelId) === resolvedHostelId &&
        (fc._cap === inferredCapacity || fc._sharingLabel === sharingType)
    ) ||
    activeConfigs.find(
      (fc) =>
        fc._cap === inferredCapacity &&
        (!acTypeNormalized || !fc._ac || fc._ac === acTypeNormalized)
    ) ||
    activeConfigs.find(
      (fc) => fc._cap === inferredCapacity || fc._sharingLabel === sharingType
    ) ||
    null;

  // Category tariff lookup (direct roomType category first, then matching sharing tier category)
  const fallbackCat =
    (matchedCat &&
      parseNumericHostelAmount(matchedCat.fee ?? matchedCat.standardMonthlyFee ?? matchedCat.monthlyFee) > 0 &&
      Number(matchedCat.capacity) === inferredCapacity
      ? matchedCat
      : null) ||
    cats.find(
      (c) =>
        parseNumericHostelAmount(c.fee ?? c.standardMonthlyFee ?? c.monthlyFee) > 0 &&
        Number(c.capacity) === inferredCapacity &&
        (!acTypeNormalized || !c.acType || String(c.acType).trim().toLowerCase() === acTypeNormalized)
    ) ||
    cats.find(
      (c) =>
        parseNumericHostelAmount(c.fee ?? c.standardMonthlyFee ?? c.monthlyFee) > 0 &&
        (Number(c.capacity) === inferredCapacity ||
          getSharingTypeLabel(c.capacity, c.name || c.specification) === sharingType)
    ) ||
    null;

  // Room tariff lookup (direct room first, then sibling room in same hostel/sharing tier)
  const siblingRoomWithFee =
    rList.find(
      (r) =>
        parseNumericHostelAmount(r.fee ?? r.monthlyFee ?? r.standardMonthlyFee) > 0 &&
        (!resolvedHostelId || Number(r.hostelId) === resolvedHostelId) &&
        Number(r.capacity) === inferredCapacity &&
        (!acTypeNormalized || !r.acType || String(r.acType).trim().toLowerCase() === acTypeNormalized)
    ) ||
    rList.find(
      (r) =>
        parseNumericHostelAmount(r.fee ?? r.monthlyFee ?? r.standardMonthlyFee) > 0 &&
        Number(r.capacity) === inferredCapacity
    ) ||
    null;

  const configFee = exactFeeConfig ? exactFeeConfig._amount : 0;
  const roomFee =
    parseNumericHostelAmount(matchedRoom?.fee ?? matchedRoom?.monthlyFee ?? matchedRoom?.standardMonthlyFee) ||
    parseNumericHostelAmount(siblingRoomWithFee?.fee ?? siblingRoomWithFee?.monthlyFee);
  const catFee =
    parseNumericHostelAmount(matchedCat?.fee ?? matchedCat?.standardMonthlyFee ?? matchedCat?.monthlyFee) ||
    parseNumericHostelAmount(fallbackCat?.fee ?? fallbackCat?.standardMonthlyFee ?? fallbackCat?.monthlyFee);
  const allocFee = parseNumericHostelAmount(
    allocation?.monthlyFee ?? allocation?.hostelFeeAmount ?? allocation?.feeAmount ?? allocation?.hostelFee ?? allocation?.fee
  );

  const resolvedFee = configFee > 0 ? configFee : roomFee > 0 ? roomFee : catFee > 0 ? catFee : allocFee;
  const hasFeeConfigRecord = Boolean(
    exactFeeConfig ||
      parseNumericHostelAmount(matchedCat?.fee) > 0 ||
      fallbackCat ||
      parseNumericHostelAmount(matchedRoom?.fee) > 0 ||
      siblingRoomWithFee ||
      allocFee > 0
  );

  const missingConfigReason = !(hasFeeConfigRecord || resolvedFee > 0)
    ? `${allocation?.blockName || matchedRoom?.blockName || "Hostel"} • ${sharingType}${displayAcType ? ` (${displayAcType})` : ""}`
    : "";

  return {
    monthlyFee: resolvedFee,
    isFeeConfigured: hasFeeConfigRecord || resolvedFee > 0,
    sharingType,
    capacity: inferredCapacity,
    acType: displayAcType,
    feeFrequency: exactFeeConfig?.feeFrequency || allocation?.feeFrequency || "Monthly",
    securityDeposit: parseNumericHostelAmount(exactFeeConfig?.securityDeposit ?? allocation?.securityDeposit),
    roomTypeId: resolvedRoomTypeId || matchedCat?.id || fallbackCat?.id || null,
    feeConfigId: exactFeeConfig?.id || exactFeeConfig?.feeConfigId || null,
    missingConfigReason,
  };
};

// Date helpers for today's date and current month defaults
const getTodayDateStr = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const getCurrentMonthStr = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
};

// Canonical floor label normalizer
const normalizeFloorName = (val) => {
  if (val === undefined || val === null || val === "") return "";
  const s = String(val).trim();
  if (!s) return "";
  if (/^ground/i.test(s) || s === "0") return "Ground Floor";
  const numMatch = s.match(/\d+/);
  if (numMatch) {
    const n = parseInt(numMatch[0], 10);
    if (n === 0) return "Ground Floor";
    if (n === 1) return "1st Floor";
    if (n === 2) return "2nd Floor";
    if (n === 3) return "3rd Floor";
    return `${n}th Floor`;
  }
  return s;
};

// Backend stored procedure uses INT for p_FloorLevel while DTO validates string
const toApiFloorLevel = (val, fallback = 1) => {
  if (typeof val === "number" && Number.isFinite(val)) {
    return String(Math.max(0, Math.trunc(val)));
  }
  const s = String(val ?? "").trim();
  if (!s) return String(Math.max(0, Number(fallback) || 1));
  if (/^ground/i.test(s) || s === "0") return "0";
  const numMatch = s.match(/\d+/);
  if (numMatch) return String(parseInt(numMatch[0], 10));
  return String(Math.max(0, Number(fallback) || 1));
};

// Floor matching helper supporting canonical and variations
const isFloorMatch = (roomFloor, filterVal) => {
  if (!filterVal || filterVal === "all") return true;
  if (!roomFloor) return false;
  const rNorm = normalizeFloorName(roomFloor).toLowerCase();
  const fNorm = normalizeFloorName(filterVal).toLowerCase();
  if (rNorm === fNorm) return true;
  const rDigit = String(roomFloor).match(/\d+/)?.[0];
  const fDigit = String(filterVal).match(/\d+/)?.[0];
  if (rDigit && fDigit && rDigit === fDigit) return true;
  if (/ground/i.test(String(roomFloor)) && (/ground/i.test(String(filterVal)) || fDigit === "0")) return true;
  return String(roomFloor).toLowerCase().includes(String(filterVal).toLowerCase());
};

// Sort floor labels in natural ascending order: Ground Floor, 1st Floor, 2nd Floor, etc.
const sortFloorLabels = (floors = []) => {
  return [...floors].sort((a, b) => {
    const aNorm = normalizeFloorName(a);
    const bNorm = normalizeFloorName(b);
    if (aNorm === "Ground Floor") return -1;
    if (bNorm === "Ground Floor") return 1;
    const aNum = parseInt(aNorm.match(/\d+/)?.[0] || "999", 10);
    const bNum = parseInt(bNorm.match(/\d+/)?.[0] || "999", 10);
    return aNum - bNum;
  });
};

// Room number canonicalizer (e.g. "Room #101" -> "101", "RM101" -> "101")
const cleanRoomNumber = (val) => {
  if (!val) return "";
  return String(val).replace(/^(room\s*#?|rm\s*#?)\s*/i, "").trim();
};

// ── Unified Hostel Pagination Component ────────────────────────────────
function HostelPagination({
  currentPage,
  totalItems,
  pageSize = 10,
  onPageChange,
  itemLabel = "records",
}) {
  if (!totalItems || totalItems <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPageClamped = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (currentPageClamped - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);

  const visiblePages = (() => {
    if (totalPages <= 1) return [1];
    if (totalPages === 2) return [1, 2];

    let blockStart = Math.floor((currentPageClamped - 1) / 2) * 2 + 1;
    if (blockStart >= totalPages) {
      blockStart = Math.max(1, totalPages - 1);
    }
    const pages = [blockStart];
    if (blockStart + 1 <= totalPages) {
      pages.push(blockStart + 1);
    }
    return pages;
  })();

  return (
    <div className="cms-pagination cms-hostel-pagination-attached">
      <span className="cms-page-info">
        Showing <strong>{startIndex + 1}</strong> to <strong>{endIndex}</strong> of <strong>{totalItems}</strong> {itemLabel}
        {totalPages > 1 && (
          <span style={{ marginLeft: 6, fontWeight: 500, color: "var(--cms-muted)" }}>
            (Page {currentPageClamped} of {totalPages})
          </span>
        )}
      </span>
      <button
        type="button"
        className="cms-page-btn"
        disabled={currentPageClamped <= 1}
        onClick={() => onPageChange(Math.max(1, currentPageClamped - 1))}
      >
        Prev
      </button>
      {visiblePages.map((p) => (
        <button
          key={p}
          type="button"
          className={`cms-page-btn ${p === currentPageClamped ? "is-active" : ""}`}
          onClick={() => onPageChange(p)}
        >
          {p}
        </button>
      ))}
      <button
        type="button"
        className="cms-page-btn"
        disabled={currentPageClamped >= totalPages}
        onClick={() => onPageChange(Math.min(totalPages, currentPageClamped + 1))}
      >
        Next
      </button>
    </div>
  );
}

// ── Component Definition ──────────────────────────────────────────────
export default function HostelPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = getAuthUser();
  const { selectedCampus, selectedCampusId } = useCampusContext();
  const rawCampusId = selectedCampus?.id ?? selectedCampus?.campusId ?? selectedCampusId;
  const curCampusId =
    rawCampusId !== undefined && rawCampusId !== null && String(rawCampusId).trim() !== "" && !Number.isNaN(Number(rawCampusId))
      ? Number(rawCampusId)
      : null;
  const rawCollegeId =
    user?.collegeId ?? user?.CollegeId ?? selectedCampus?.collegeId ?? selectedCampus?.CollegeId;
  const curCollegeId =
    rawCollegeId !== undefined && rawCollegeId !== null && String(rawCollegeId).trim() !== "" && !Number.isNaN(Number(rawCollegeId)) && Number(rawCollegeId) > 0
      ? Number(rawCollegeId)
      : null;
  const isTenantCollege = Boolean(curCollegeId && curCollegeId > 1);
  const adminView = useMemo(() => resolveHostelView(location.pathname, location.search), [location.pathname, location.search]);
  const isAdminHostelRoute = Boolean(adminView);
  const isWardenRoute = /^\/warden(?:-|\/|$)/i.test(location.pathname);
  const isWarden = isWardenRole(user?.role, user) || isWardenRoute;
  // Warden scope is always resolved from the logged-in account, never from a
  // display name or a user-selectable hostel value.
  const wardenStaffId = user?.staffId ?? user?.StaffId ?? user?.staff?.staffId ?? "";
  const isAdmin = Boolean(user?.isAdmin || String(user?.role || "").toLowerCase().includes("admin"));
  const canAccessAdminEndpoints = isAdmin && !isWarden;

  // ── Isolated View for Sidebar Field Selection ───────────────────────
  const activeSection = useMemo(() => {
    const p = location.pathname.toLowerCase();
    if (p.includes("attendance")) return "attendance";
    if (p.includes("outpass") || p.includes("leave") || p.includes("complaint")) return "outpasses";
    if (p.includes("transfer") || p.includes("vacat")) return "transfers";
    if (p.includes("student-allocation") || p.includes("allocat")) return "allocations";
    if (p.includes("students")) return "students";
    if (p.includes("room") || p.includes("bed")) return "rooms";
    if (p.includes("block")) return "blocks";
    if (p.includes("warden") && !p.includes("warden-dashboard") && !p.includes("overview")) return "wardens";
    if (p.includes("report")) return "reports";
    if (p.includes("master")) return "setup";
    if (p.includes("warden") || p.includes("overview")) return "dashboard";
    return "default";
  }, [location.pathname]);

  const isDedicatedView = !isAdminHostelRoute && (isWardenRoute || activeSection !== "default");

  // ── Navigation Tabs State ───────────────────────────────────────────
  const [legacyMajorTab, setLegacyMajorTab] = useState("dashboard");
  const [legacySetupSubtab, setLegacySetupSubtab] = useState("blocks");
  const [legacyStudentSubtab, setLegacyStudentSubtab] = useState("allocations");
  const activeMajorTab = adminView?.major ?? legacyMajorTab;
  const activeSetupSubtab = adminView?.setup ?? legacySetupSubtab;
  const activeStudentSubtab = adminView?.student ?? legacyStudentSubtab;
  const lastSetupSubtab = useRef(activeSetupSubtab);
  const lastStudentSubtab = useRef(activeStudentSubtab);
  useEffect(() => {
    if (activeMajorTab === "setup") lastSetupSubtab.current = activeSetupSubtab;
    if (activeMajorTab === "students") lastStudentSubtab.current = activeStudentSubtab;
  }, [activeMajorTab, activeSetupSubtab, activeStudentSubtab]);
  const navigateHostelView = useCallback((major, subtab) => {
    if (!isAdminHostelRoute) {
      setLegacyMajorTab(major);
      if (major === "setup" && subtab) setLegacySetupSubtab(subtab);
      if (major === "students" && subtab) setLegacyStudentSubtab(subtab);
      return;
    }
    const target = major === "setup" ? hostelViewPaths.setup[subtab === "categories" ? "rooms" : subtab || lastSetupSubtab.current]
      : major === "students" ? hostelViewPaths.students[subtab || lastStudentSubtab.current]
      : hostelViewPaths[major];
    if (target && target !== location.pathname + location.search) navigate(target);
  }, [isAdminHostelRoute, location.pathname, location.search, navigate]);
  const setActiveMajorTab = useCallback((major) => navigateHostelView(major), [navigateHostelView]);
  const setActiveSetupSubtab = useCallback((subtab) => navigateHostelView("setup", subtab), [navigateHostelView]);
  const setActiveStudentSubtab = useCallback((subtab) => navigateHostelView("students", subtab), [navigateHostelView]);

  // ── Dashboard Interactive State ─────────────────────────────────────
  const [dashBlockSearch, setDashBlockSearch] = useState("");
  const [dashSelectedBlockId, setDashSelectedBlockId] = useState("");
  const [dashBlockPage, setDashBlockPage] = useState(1);

  // ── API-backed State Initialization ─────────────────────────────────
  const [blocks, setBlocks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [allCategories, setAllCategories] = useState([]);
  const [rooms, setRooms] = useState([]);
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const [wardens, setWardens] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [outpasses, setOutpasses] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [attendanceStudents, setAttendanceStudents] = useState([]);
  const [attendanceMap, setAttendanceMap] = useState(() => ({ morning: {}, night: {} }));
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [selectedStudentForAttendance, setSelectedStudentForAttendance] = useState(null);
  const [beds, setBeds] = useState([]);
  const [feeConfigs, setFeeConfigs] = useState([]);
  const [backendFeeAccounts, setBackendFeeAccounts] = useState([]);
  const [backendReports, setBackendReports] = useState({});
  const [isReportLoading, setIsReportLoading] = useState(false);
  const [candidateStaff, setCandidateStaff] = useState([]);
  const [candidateAdmissions, setCandidateAdmissions] = useState([]);
  const [candidateStudents, setCandidateStudents] = useState([]);
  const [dashboardData, setDashboardData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState(null);

  const fetchSeqRef = useRef(0);
  const isSavingWardenRef = useRef(false);
  const isSavingAllocRef = useRef(false);
  const isSavingBlockRef = useRef(false);
  const isSavingRoomRef = useRef(false);
  const isSavingCategoryRef = useRef(false);
  const blocksRef = useRef(blocks);
  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);
  const categoriesRef = useRef(categories);
  const allCategoriesRef = useRef([]);
  useEffect(() => {
    categoriesRef.current = categories;
  }, [categories]);
  const feeConfigsRef = useRef(feeConfigs);
  useEffect(() => {
    feeConfigsRef.current = feeConfigs;
  }, [feeConfigs]);
  const candidateStaffRef = useRef(candidateStaff);
  useEffect(() => {
    candidateStaffRef.current = candidateStaff;
  }, [candidateStaff]);
  const allocationsRef = useRef(allocations);
  useEffect(() => {
    allocationsRef.current = allocations;
  }, [allocations]);

  const isCurrentTenantRecord = useCallback(
    (record, allowedBlockIds = null, { allowMissingBlock = false, strictBlockHostelId = false } = {}) => {
      if (!record || typeof record !== "object") return false;
      const recCollegeId = record.collegeId ?? record.CollegeId;
      if (
        curCollegeId &&
        recCollegeId !== undefined &&
        recCollegeId !== null &&
        String(recCollegeId).trim() !== "" &&
        Number(recCollegeId) > 0 &&
        Number(recCollegeId) !== curCollegeId
      ) {
        return false;
      }
      const recCampusId = record.campusId ?? record.CampusId;
      if (
        curCampusId &&
        recCampusId !== undefined &&
        recCampusId !== null &&
        String(recCampusId).trim() !== "" &&
        Number(recCampusId) > 0 &&
        Number(recCampusId) !== curCampusId
      ) {
        return false;
      }
      if (allowedBlockIds instanceof Set) {
        const recHostelId =
          record.hostelId ?? record.HostelId ?? record.blockId ?? record.BlockId ?? record.fromHostelId;
        if (recHostelId !== undefined && recHostelId !== null && String(recHostelId).trim() !== "") {
          if (!allowedBlockIds.has(String(recHostelId))) return false;
        } else if (strictBlockHostelId && !allowMissingBlock) {
          return false;
        }
      }
      return true;
    },
    [curCollegeId, curCampusId]
  );

  // ── API Response Mappers ────────────────────────────────────────────
  const mapBlock = useCallback((b) => {
    if (!b) return {};
    const bId = b.hostelId ?? b.id ?? "";
    const bName = (b.hostelName ?? b.name ?? "").trim();
    const bCode = (b.hostelCode ?? b.code ?? "").trim();
    return {
      id: bId,
      name: bName,
      code: bCode,
      collegeId: b.collegeId ?? b.CollegeId ?? null,
      campusId: b.campusId ?? b.CampusId ?? null,
      type: b.hostelType ?? b.type ?? "",
      floors: Math.max(0, Number(b.totalFloors ?? b.floors ?? 0)),
      totalRooms: b.totalRooms ?? 0,
      totalBeds: b.totalBeds ?? 0,
      occupiedBeds: b.occupiedBeds ?? 0,
      vacantBeds: b.availableBeds ?? b.vacantBeds ?? 0,
      warden: b.wardenName ?? b.warden ?? "Unassigned",
      wardenPhone: b.primaryMobileNumber ?? b.wardenPhone ?? "-",
      email: b.email ?? "",
      address: b.address ?? "",
      status: b.status ?? "Active",
    };
  }, []);

  const mapCategory = useCallback((c) => {
    if (!c) return {};
    const rawFee = c.standardMonthlyFee ?? c.monthlyFee ?? c.hostelFeeAmount ?? c.feeAmount ?? c.fee;
    let feeFormatted = "";
    if (rawFee !== undefined && rawFee !== null && rawFee !== "" && Number(rawFee) > 0) {
      feeFormatted = `₹${Number(rawFee).toLocaleString()}/mo`;
    } else if (typeof c.fee === "string" && c.fee.trim() !== "") {
      feeFormatted = c.fee;
    }

    const specName = c.roomTypeSpecification ?? c.RoomTypeSpecification ?? c.roomTypeName ?? c.RoomTypeName ?? c.name ?? "";
    const resolvedAc =
      c.acType ||
      c.AcType ||
      ((/\bac\b/i.test(`${specName} ${c.type || ""}`) &&
        !/non[-\s]?ac/i.test(`${specName} ${c.type || ""}`))
        ? "AC"
        : "Non-AC");
    const resolvedCap = inferHostelSharingCapacity(specName, c.bedCapacity ?? c.BedCapacity ?? c.sharingCapacity ?? c.capacity ?? 0) || 1;

    return {
      id: c.roomTypeId ?? c.RoomTypeId ?? c.id ?? c.Id ?? "",
      collegeId: c.collegeId ?? c.CollegeId ?? null,
      campusId: c.campusId ?? c.CampusId ?? null,
      name: specName,
      specification: c.roomTypeSpecification ?? c.RoomTypeSpecification ?? c.specification ?? specName,
      type: resolvedAc === "AC" ? "AC Accommodation" : "Non-AC Standard",
      capacity: resolvedCap,
      acType: resolvedAc,
      fee: feeFormatted || "—",
      totalRooms: c.totalRooms ?? 0,
      totalBeds: c.totalBeds ?? 0,
      blocks: c.blocks ?? "",
      description: /deluxe/i.test(String(c.description || "")) ? "" : (c.description ?? ""),
      status: c.status ?? c.Status ?? "Active",
    };
  }, []);

  const mapRoom = useCallback((r, blockList = blocksRef.current, catList = (allCategoriesRef.current.length ? allCategoriesRef.current : categoriesRef.current)) => {
    if (!r) return {};
    const blks = Array.isArray(blockList) ? blockList : [];
    const cats = Array.isArray(catList) ? catList : [];

    const matchedBlk = blks.find(
      (b) => Number(b.id) === Number(r.hostelId) || b.code === r.hostelCode || b.name === r.hostelName
    );
    const resolvedBlockName = (r.hostelName || "").trim() || matchedBlk?.name || r.blockName || r.block || (r.hostelId ? `Hostel Block #${r.hostelId}` : "—");
    const resolvedBlockCode = (r.hostelCode || "").trim() || matchedBlk?.code || r.blockCode || (r.hostelId ? `BLK-${r.hostelId}` : "—");

    const rTypeSpec = r.roomTypeSpecification || r.roomTypeName || r.type || "";
    const matchedCat = cats.find(
      (c) => Number(c.id) === Number(r.roomTypeId) || (rTypeSpec && (c.name === rTypeSpec || c.specification === rTypeSpec))
    );
    const resolvedCapacity =
      inferHostelSharingCapacity(
        rTypeSpec,
        r.bedCapacity ?? r.BedCapacity ?? matchedCat?.capacity ?? r.capacity ?? 0
      ) || 1;
    const resolvedAcType = r.acType || matchedCat?.acType || (/\bac\b/i.test(`${rTypeSpec} ${r.type || ""}`) && !/non[-\s]?ac/i.test(`${rTypeSpec} ${r.type || ""}`) ? "AC" : "Non-AC");
    const rawResolvedType = (rTypeSpec || "").trim() || matchedCat?.name || r.type || "";
    const resolvedType = sanitizeNonDeluxeLabel(rawResolvedType, resolvedAcType, resolvedCapacity);
    const rawFee = r.fee || r.monthlyFee || r.hostelFeeAmount || r.feeAmount || r.standardMonthlyFee || matchedCat?.fee;
    let feeFormatted = "";
    if (rawFee !== undefined && rawFee !== null && rawFee !== "" && Number(rawFee) > 0) {
      feeFormatted = `₹${Number(rawFee).toLocaleString()}/mo`;
    } else if (typeof rawFee === "string" && rawFee.trim() !== "") {
      feeFormatted = rawFee;
    }

    return {
      id: r.roomId ?? r.id ?? r.RoomId ?? "",
      roomNo: r.roomNumber ?? r.roomNo ?? r.RoomNumber ?? r.RoomNo ?? "",
      block: resolvedBlockCode,
      blockName: resolvedBlockName,
      floor: normalizeFloorName(r.floorLevel ?? r.floor ?? r.FloorLevel ?? "Ground Floor"),
      type: resolvedType,
      capacity: resolvedCapacity,
      acType: r.acType ?? matchedCat?.acType ?? resolvedAcType,
      occupied: r.occupied ?? r.Occupied ?? 0,
      fee: feeFormatted || "—",
      beds: Array.isArray(r.beds) ? r.beds : (Array.isArray(r.Beds) ? r.Beds : []),
      status: r.status ?? r.Status ?? "Active",
      hostelId: r.hostelId ?? r.HostelId ?? matchedBlk?.id,
      roomTypeId: r.roomTypeId ?? r.RoomTypeId ?? matchedCat?.id,
      collegeId: r.collegeId ?? r.CollegeId ?? matchedBlk?.collegeId ?? null,
      campusId: r.campusId ?? r.CampusId ?? matchedBlk?.campusId ?? null,
    };
  }, []);

  const mapBed = useCallback((bd) => {
    if (!bd) return {};
    return {
      id: bd.bedId ?? bd.id ?? "",
      roomId: bd.roomId,
      roomNumber: bd.roomNumber ?? "",
      hostelId: bd.hostelId,
      bedNumber: bd.bedNumber ?? "",
      bedStatus: bd.bedStatus ?? "Available",
      status: bd.status ?? "Active",
    };
  }, []);

  const mapWarden = useCallback((w, blockList = blocksRef.current) => {
    if (!w) return {};
    const blks = Array.isArray(blockList) && blockList.length > 0 ? blockList : (blocksRef.current || []);
    const wardenFullName = [w.firstName, w.middleName, w.lastName].filter(Boolean).join(" ");
    const matchedBlk = blks.find((b) => Number(b.id) === Number(w.hostelId) || String(b.id) === String(w.hostelId) || b.name === w.hostelName);
    const resolvedBlockName = (w.hostelName && !w.hostelName.startsWith("Hostel Block #")) ? w.hostelName : (matchedBlk?.name || w.assignedHostels || (w.hostelId ? `Hostel Block #${w.hostelId}` : ""));
    const resolvedCategory = w.hostelType || matchedBlk?.type || w.category || "";

    const staffList = candidateStaffRef.current || [];
    const staffMember = staffList.find((s) => Number(s.staffId || s.id) === Number(w.staffId));

    const wName = w.wardenName || (wardenFullName ? wardenFullName : (w.name || staffMember?.fullName || staffMember?.name || "-"));
    const empId = w.employeeId || w.empId || staffMember?.empId || staffMember?.employeeId || (w.staffId ? `EMP-${w.staffId}` : "");
    const phone = w.phone || w.mobileNumber || staffMember?.phone || staffMember?.mobileNumber || "";
    const email = w.email || staffMember?.email || "";
    const designation = w.designation || staffMember?.designation || "-";

    return {
      id: w.wardenAssignmentId ?? w.id ?? "",
      wardenAssignmentId: w.wardenAssignmentId ?? w.id ?? "",
      empId,
      employeeId: empId,
      name: wName,
      wardenName: wName,
      designation,
      phone,
      mobileNumber: phone,
      email,
      assignedHostels: resolvedBlockName,
      hostelName: resolvedBlockName,
      blockName: resolvedBlockName,
      hostelId: w.hostelId,
      staffId: w.staffId,
      assignmentDate: w.assignmentDate ? (typeof w.assignmentDate === "string" ? w.assignmentDate.split("T")[0] : String(w.assignmentDate)) : "",
      gender: w.gender ?? "",
      category: resolvedCategory,
      hostelType: resolvedCategory,
      type: resolvedCategory,
      status: w.status ?? "Active",
    };
  }, []);

  const mapAllocation = useCallback((a, blockList = blocksRef.current) => {
    if (!a) return {};
    const blks = Array.isArray(blockList) ? blockList : [];
    const matchedBlk = blks.find((b) => Number(b.id) === Number(a.hostelId) || b.name === a.hostelName);
    const resolvedBlockName = (a.hostelName || "").trim() || matchedBlk?.name || a.blockName || (a.hostelId ? `Hostel Block #${a.hostelId}` : "");
    const resolvedBlockCode = (a.hostelCode || "").trim() || matchedBlk?.code || a.blockCode || (a.hostelId ? `BLK-${a.hostelId}` : "");
    const rawRemarks = a.remarks ?? "";
    const feeMeta = parseAllocationStudentFeeOverride(rawRemarks);
    return {
      id: a.allocationId ?? a.id ?? "",
      allocationId: a.allocationId ?? a.id ?? "",
      admissionNo: a.admissionNo ?? "",
      studentName: a.studentName ?? a.name ?? "",
      gender: a.gender ?? "",
      blockName: resolvedBlockName,
      hostelName: resolvedBlockName,
      blockCode: resolvedBlockCode,
      hostelCode: resolvedBlockCode,
      floor: a.floorLevel ?? a.floor ?? "",
      room: a.roomNumber ? `Room #${a.roomNumber}` : (a.room ?? ""),
      roomNumber: a.roomNumber ?? a.room ?? "",
      bed: a.bedNumber ?? a.bed ?? "",
      bedNumber: a.bedNumber ?? a.bed ?? "",
      roomBadge: a.roomNumber && a.bedNumber ? `Room #${a.roomNumber} (${a.bedNumber})` : (a.roomBadge ?? (a.room ? `${a.room}` : "")),
      joinDate: a.joiningDate ? (typeof a.joiningDate === "string" ? a.joiningDate.split("T")[0] : String(a.joiningDate).split("T")[0]) : (a.joinDate ?? ""),
      status: a.status ?? "Active",
      monthlyFee: feeMeta.hasOverride ? feeMeta.customMonthlyFee : (a.monthlyFee ?? a.hostelFeeAmount ?? a.feeAmount ?? a.hostelFee ?? a.fee ?? ""),
      customMonthlyFee: feeMeta.customMonthlyFee,
      isFeeOverridden: feeMeta.hasOverride,
      overriddenAutoFee: feeMeta.savedAutoFee,
      paidAmount: a.paidAmount ?? a.collectedAmount ?? "",
      feeFrequency: a.feeFrequency ?? "",
      securityDeposit: a.securityDeposit ?? "",
      roomTypeId: a.roomTypeId ?? a.RoomTypeId ?? null,
      roomTypeSpecification: a.roomTypeSpecification ?? a.roomTypeName ?? "",
      sharingType: a.sharingType ?? "",
      sharingCapacity: a.sharingCapacity ?? a.bedCapacity ?? null,
      bedCapacity: a.bedCapacity ?? a.sharingCapacity ?? null,
      acType: a.acType ?? "",
      contact: a.contact ?? "",
      remarks: rawRemarks,
      cleanRemarks: feeMeta.cleanRemarks,
      hostelId: a.hostelId,
      roomId: a.roomId,
      bedId: a.bedId,
      studentId: a.studentId,
      wardenAssignmentId: a.wardenAssignmentId,
      category: a.hostelType ?? matchedBlk?.type ?? "",
    };
  }, []);

  const mapOutpass = useCallback((o) => {
    if (!o) return {};
    const alloc = (allocationsRef.current || []).find(
      (a) =>
        (o.studentId && Number(a.studentId) === Number(o.studentId)) ||
        (o.admissionNo && String(a.admissionNo).trim().toLowerCase() === String(o.admissionNo).trim().toLowerCase()) ||
        (o.studentName && String(a.studentName).trim().toLowerCase() === String(o.studentName).trim().toLowerCase())
    );
    const sName = o.studentName || alloc?.studentName || (o.studentId ? `Student #${o.studentId}` : "-");
    const admNo = o.admissionNo || alloc?.admissionNo || "-";
    const bName = o.blockName || o.hostelName || alloc?.blockName || alloc?.hostelName || (o.hostelId ? `Block #${o.hostelId}` : "—");
    const rNo = o.roomNumber || o.roomNo || alloc?.roomNumber || alloc?.room || "-";
    const cleanRNo = String(rNo).replace("Room #", "").trim();

    return {
      id: o.requestId ?? o.id ?? "",
      studentName: sName,
      admissionNo: admNo,
      blockName: bName,
      hostelName: bName,
      roomNo: cleanRNo,
      roomNumber: cleanRNo,
      outpassType: o.outpassType ?? o.requestType ?? "Local Outpass",
      requestType: o.requestType ?? o.outpassType ?? "Local Outpass",
      departureDate: o.fromDateTime ? (typeof o.fromDateTime === "string" ? o.fromDateTime.split("T")[0] : String(o.fromDateTime).split("T")[0]) : (o.departureDate ?? ""),
      outDate: o.fromDateTime ?? o.outDate ?? "",
      returnDate: o.toDateTime ? (typeof o.toDateTime === "string" ? o.toDateTime.split("T")[0] : String(o.toDateTime).split("T")[0]) : (o.returnDate ?? ""),
      reason: o.reason ?? "",
      destination: o.destination ?? "",
      status: o.approvalStatus ?? o.status ?? "Pending",
      approvalRemarks: o.approvalRemarks ?? "",
      hostelId: o.hostelId || alloc?.hostelId,
      studentId: o.studentId || alloc?.studentId,
      roomId: o.roomId || alloc?.roomId,
      bedId: o.bedId || alloc?.bedId,
      wardenAssignmentId: o.wardenAssignmentId,
    };
  }, []);

  const mapTransfer = useCallback((t) => {
    if (!t) return {};
    const alloc = (allocationsRef.current || []).find(
      (a) =>
        (t.allocationId && Number(a.id || a.allocationId) === Number(t.allocationId)) ||
        (t.studentId && Number(a.studentId) === Number(t.studentId)) ||
        (t.admissionNo && String(a.admissionNo).trim().toLowerCase() === String(t.admissionNo).trim().toLowerCase())
    );
    const sName = t.studentName || alloc?.studentName || (t.studentId ? `Student #${t.studentId}` : "-");
    const admNo = t.admissionNo || alloc?.admissionNo || "-";
    const fromB = t.fromHostelName || t.currentBlock || alloc?.blockName || alloc?.hostelName || (t.fromHostelId ? `Block #${t.fromHostelId}` : "Hostel");
    const fromR = t.fromRoomNumber || t.currentRoom || alloc?.roomNumber || alloc?.room || "-";
    const cleanFromR = String(fromR).replace("Room #", "").trim();
    const isVacate = t.requestType === "Vacate" || t.actionType === "Bed Vacate";
    const actType = isVacate ? "Bed Vacate" : "Room Transfer";

    return {
      id: t.requestId ?? t.id ?? "",
      studentName: sName,
      admissionNo: admNo,
      actionType: actType,
      requestType: t.requestType || (isVacate ? "Vacate" : "Transfer"),
      currentBlock: fromB,
      fromHostelName: fromB,
      currentRoom: cleanFromR,
      fromRoomNumber: cleanFromR,
      currentRoomDisplay: `${fromB} (#${cleanFromR})`,
      targetBlock: t.toHostelName || t.targetBlock || "--",
      targetRoom: t.toRoomNumber || t.targetRoom || "--",
      targetBed: t.toBedNumber || t.targetBed || "--",
      targetDisplayTitle: !isVacate && t.toHostelName && t.toRoomNumber
        ? `New Bed: ${t.toHostelName} (#${t.toRoomNumber})`
        : "✓ Old Bed Released to Available",
      targetDisplaySub: !isVacate && (t.fromRoomNumber || cleanFromR) && cleanFromR !== "-"
        ? `✓ Old Bed #${cleanFromR} Released to Available`
        : null,
      feeAdjustment: isVacate && t.refundAmount
        ? `Fee Adjusted: ₹${Number(t.refundAmount).toLocaleString()}`
        : null,
      date: t.requestDate ? (typeof t.requestDate === "string" ? t.requestDate.split("T")[0] : String(t.requestDate).split("T")[0]) : (t.date ?? "-"),
      requestDate: t.requestDate ? (typeof t.requestDate === "string" ? t.requestDate.split("T")[0] : String(t.requestDate).split("T")[0]) : (t.requestDate ?? "-"),
      status: t.approvalStatus || t.status || "Completed",
      reason: t.reason || "",
      allocationId: t.allocationId || alloc?.id,
      studentId: t.studentId || alloc?.studentId,
      fromHostelId: t.fromHostelId || alloc?.hostelId,
      fromRoomId: t.fromRoomId || alloc?.roomId,
      fromBedId: t.fromBedId || alloc?.bedId,
      toHostelId: t.toHostelId,
      toRoomId: t.toRoomId,
      toBedId: t.toBedId,
      wardenAssignmentId: t.wardenAssignmentId,
      approvalStatus: t.approvalStatus || "",
      feeSettlementStatus: t.feeSettlementStatus || "",
    };
  }, []);

  // Normalizer for attendance record from API or DB
  const mapAttendanceRecord = useCallback((r) => {
    if (!r) return null;
    const attId = getVal(r, "attendanceId", "AttendanceId", "id", "Id");
    const sId = getVal(r, "studentId", "StudentId");
    const rawDate = getVal(r, "attendanceDate", "AttendanceDate", "date", "Date");
    const dateStr = rawDate ? String(rawDate).split("T")[0] : "";
    const rawSession = getVal(r, "session", "Session") || "Night";
    const session = String(rawSession).toLowerCase().includes("morn") ? "Morning" : "Night";
    const status = getVal(r, "attendanceStatus", "AttendanceStatus", "status", "Status") || "Present";
    const inTime =
      getVal(r, "inTime", "InTime", "checkInTime", "CheckInTime") ||
      (status === "Present" || status === "Half Day" ? (session === "Morning" ? "07:00" : "20:00") : "--");

    return {
      id: attId,
      attendanceId: attId,
      studentId: sId ? Number(sId) : null,
      studentName: getVal(r, "studentName", "StudentName", "name", "Name") || "",
      admissionNo: getVal(r, "admissionNo", "AdmissionNo") || "",
      hostelId: getVal(r, "hostelId", "HostelId"),
      hostelName: getVal(r, "hostelName", "HostelName", "blockName", "BlockName") || "",
      roomId: getVal(r, "roomId", "RoomId"),
      roomNumber: getVal(r, "roomNumber", "RoomNumber", "room", "Room") || "",
      bedId: getVal(r, "bedId", "BedId"),
      bedNumber: getVal(r, "bedNumber", "BedNumber", "bed", "Bed") || "",
      date: dateStr,
      attendanceDate: dateStr,
      session,
      status,
      inTime,
      remarks: getVal(r, "remarks", "Remarks") || "",
      wardenAssignmentId: getVal(r, "wardenAssignmentId", "WardenAssignmentId"),
      markedByStaffName: getVal(r, "markedByStaffName", "MarkedByStaffName") || "",
    };
  }, []);

  // ── Fetch all hostel data from API on mount ─────────────────────────
  const fetchHostelData = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setIsLoading(true);
    setApiError(null);
    try {
      if (isTenantCollege && !curCampusId) {
        if (seq !== fetchSeqRef.current) return;
        setBlocks([]); setRooms([]); setBeds([]); setWardens([]); setAllocations([]);
        setOutpasses([]); setTransfers([]); setAttendanceRecords([]); setAttendanceStudents([]);
        setCandidateAdmissions([]); setCandidateStudents([]);
        setDashboardData(null);
        setIsLoading(false);
        return;
      }
      // Clear previous campus data immediately so old campus records never flash on campus switch
      blocksRef.current = [];
      categoriesRef.current = [];
      allocationsRef.current = [];
      setBlocks([]); setCategories([]); setRooms([]); setBeds([]); setWardens([]); setAllocations([]);
      setOutpasses([]); setTransfers([]); setAttendanceRecords([]); setAttendanceStudents([]);
      setCandidateAdmissions([]); setCandidateStudents([]);
      setDashboardData(null);
      if (isWarden && !wardenStaffId) {
        setBlocks([]); setRooms([]); setBeds([]); setWardens([]); setAllocations([]);
        setOutpasses([]); setTransfers([]); setAttendanceRecords([]); setAttendanceStudents([]);
        setCandidateAdmissions([]); setCandidateStudents([]);
        setDashboardData(null);
        setApiError("Your warden account is not linked to a Staff ID. Please contact Admin.");
        return;
      }
      const shouldFetchStaff = canAccessAdminEndpoints;
      const shouldFetchAdmissions = canAccessAdminEndpoints;
      const shouldFetchAllStudents = canAccessAdminEndpoints;

      const campusParams = curCampusId ? { campusId: curCampusId } : undefined;
      const isAuthFailureErr = (err) => [401, 403].includes(Number(err?.response?.status));

      const [blocksRes, catsRes, roomsRes, bedsRes, wardensRes, allocsRes, outpassRes, transferRes, dashRes, hostelStaffRes, staffRes, staffDropRes, admRes, certStudentsRes, allStudentsRes, attRes, feeConfigsRes, feeCollectionRes, studentsReportRes] = await Promise.allSettled([
        hostelApi.getHostelBlocks(campusParams),
        hostelApi.getRoomTypes(campusParams),
        hostelApi.getRooms(campusParams),
        hostelApi.getBeds(campusParams),
        hostelApi.getWardens({ ...(campusParams || {}), ...(isWarden ? { staffId: wardenStaffId, status: "Active" } : {}) }),
        hostelApi.getStudentAllocations(campusParams),
        hostelApi.getOutpassLeave(campusParams),
        hostelApi.getTransferVacate(campusParams),
        isWarden ? Promise.resolve(null) : hostelApi.getHostelDashboard(campusParams),
        shouldFetchStaff ? apiClient.get("/api/v1/staff?Department=hostel&pageSize=500", { params: campusParams, skipGlobalLoader: true, optionalAuth: true, skipErrorLog: true })
          .catch((e) => (isAuthFailureErr(e) ? null : apiClient.get("/api/v1/staff?Department=hostel", { params: campusParams, skipGlobalLoader: true, optionalAuth: true, skipErrorLog: true }).catch(() => null)))
          : Promise.resolve(null),
        shouldFetchStaff ? apiClient.get("/api/v1/staff?staffType=Non-Teaching&pageSize=500", { params: campusParams, skipGlobalLoader: true, optionalAuth: true, skipErrorLog: true }).catch((e) => (isAuthFailureErr(e) ? null : apiClient.get("/api/v1/staff?pageSize=500", { params: campusParams, skipGlobalLoader: true, optionalAuth: true, skipErrorLog: true }).catch(() => null))) : Promise.resolve(null),
        shouldFetchStaff ? apiClient.get("/api/v1/staff/dropdown?staffType=Non-Teaching", { params: campusParams, skipGlobalLoader: true, optionalAuth: true, skipErrorLog: true }).catch(() => null) : Promise.resolve(null),
        shouldFetchAdmissions ? apiClient.get("/api/v1/student-admissions", { params: campusParams, skipGlobalLoader: true, skipErrorLog: true }).catch(() => null) : Promise.resolve(null),
        shouldFetchAllStudents ? apiClient.get("/api/v1/certificates/students-dropdown", { params: campusParams, skipGlobalLoader: true, skipErrorLog: true })
          .catch(() => null)
          : Promise.resolve(null),
        shouldFetchAllStudents ? apiClient.get("/api/v1/students/active", { params: campusParams, skipGlobalLoader: true, skipErrorLog: true })
          .catch((e) => (isAuthFailureErr(e) ? null : apiClient.get("/api/v1/students?pageSize=500", { params: campusParams, skipGlobalLoader: true, optionalAuth: true, skipErrorLog: true }).catch(() => null))) : Promise.resolve(null),
        hostelApi.getAttendance(campusParams),
        hostelApi.getHostelFeeConfigs(campusParams),
        canAccessAdminEndpoints
          ? apiClient.get(apiEndpoints.fee.collection, { params: campusParams, skipGlobalLoader: true, skipErrorLog: true })
          : Promise.resolve(null),
        hostelApi.getStudentsReport(campusParams, { skipErrorLog: true }).catch(() => null),
      ]);

      const rawWardenAssignments = wardensRes.status === "fulfilled"
        ? extractCollection(wardensRes.value?.data).filter((assignment) => isCurrentTenantRecord(assignment))
        : [];
      const activeAssignments = isWarden
        ? rawWardenAssignments.filter((assignment) =>
          String(assignment?.staffId ?? assignment?.StaffId ?? "") === String(wardenStaffId) &&
          !/inactive|revoked|deleted/i.test(String(assignment?.status ?? assignment?.Status ?? "Active"))
        )
        : rawWardenAssignments;

      if (isWarden && activeAssignments.length === 0) {
        setBlocks([]); setRooms([]); setBeds([]); setWardens([]); setAllocations([]);
        setOutpasses([]); setTransfers([]); setAttendanceRecords([]); setAttendanceStudents([]);
        setDashboardData(null);
        setApiError("No active hostel block is assigned to your account. Please contact Admin.");
        return;
      }

      const assignedBlockIds = new Set(activeAssignments.map((assignment) => assignment?.hostelId ?? assignment?.HostelId ?? assignment?.blockId ?? assignment?.BlockId).filter((id) => id !== undefined && id !== null && id !== "").map(String));
      const assignedBlockNames = new Set(activeAssignments.flatMap((assignment) => [assignment?.hostelName, assignment?.HostelName, assignment?.blockName, assignment?.BlockName, assignment?.assignedHostels]).filter(Boolean).flatMap((name) => String(name).split(",")).map((name) => name.trim().toLowerCase()).filter(Boolean));
      const isAssignedBlockRecord = (record) => {
        if (!isWarden) return true;
        const id = record?.hostelId ?? record?.HostelId ?? record?.blockId ?? record?.BlockId ?? record?.fromHostelId;
        if (id !== undefined && id !== null && id !== "" && assignedBlockIds.has(String(id))) return true;
        const names = [record?.hostelName, record?.HostelName, record?.blockName, record?.BlockName, record?.block, record?.hostelCode, record?.blockCode]
          .filter(Boolean).map((name) => String(name).trim().toLowerCase());
        return names.some((name) => assignedBlockNames.has(name));
      };

      let uniqueBlocks = [];
      if (blocksRes.status === "fulfilled") {
        const rawBlocks = extractCollection(blocksRes.value?.data)
          .filter((b) => isAssignedBlockRecord(b) && isCurrentTenantRecord(b));
        const mappedBlocks = Array.isArray(rawBlocks) ? rawBlocks.map(mapBlock) : [];
        uniqueBlocks = Array.from(new Map(mappedBlocks.map((b) => [String(b.id || b.code), b])).values());
      }

      const enforceScopedBlockFilter = Boolean(curCollegeId || curCampusId) && (blocksRes.status === "fulfilled" || uniqueBlocks.length > 0);
      const scopedBlockIds = enforceScopedBlockFilter
        ? new Set(uniqueBlocks.map((b) => String(b.id)).filter(Boolean))
        : null;

      const rawRoomsList = roomsRes.status === "fulfilled"
        ? extractCollection(roomsRes.value?.data).filter(
            (r) => isAssignedBlockRecord(r) && isCurrentTenantRecord(r, scopedBlockIds)
          )
        : [];
      const rawAllocsList = allocsRes.status === "fulfilled"
        ? extractCollection(allocsRes.value?.data).filter(
            (a) => isAssignedBlockRecord(a) && isCurrentTenantRecord(a, scopedBlockIds)
          )
        : [];

      const formatEndpointFailure = (reason) => {
        const status = reason?.response?.status;
        const msg = getApiErrorMessage(reason);
        if (status && msg && !String(msg).includes(String(status))) {
          return `HTTP ${status}: ${msg}`;
        }
        return msg || (status ? `HTTP ${status}` : "Request failed");
      };

      if (seq !== fetchSeqRef.current) return;

      const failedEndpoints = [];
      if (blocksRes.status === "rejected") failedEndpoints.push(`Blocks (${formatEndpointFailure(blocksRes.reason)})`);
      if (catsRes.status === "rejected") failedEndpoints.push(`Room Types (${formatEndpointFailure(catsRes.reason)})`);
      if (roomsRes.status === "rejected") failedEndpoints.push(`Rooms (${formatEndpointFailure(roomsRes.reason)})`);
      if (bedsRes.status === "rejected") failedEndpoints.push(`Beds (${formatEndpointFailure(bedsRes.reason)})`);
      if (allocsRes.status === "rejected") failedEndpoints.push(`Allocations (${formatEndpointFailure(allocsRes.reason)})`);
      if (feeConfigsRes.status === "rejected") failedEndpoints.push(`Hostel Fee Config (${formatEndpointFailure(feeConfigsRes.reason)})`);
      if (feeCollectionRes.status === "rejected") failedEndpoints.push(`Fee Collection (${formatEndpointFailure(feeCollectionRes.reason)})`);

      if (failedEndpoints.length > 0) {
        setApiError(`Backend API failure: ${failedEndpoints.join(" | ")}`);
      }
      blocksRef.current = uniqueBlocks;
      setBlocks(uniqueBlocks);
      if (uniqueBlocks.length > 0) {
        setDashSelectedBlockId((prev) =>
          prev && uniqueBlocks.some((b) => String(b.id) === String(prev)) ? prev : uniqueBlocks[0].id
        );
      } else {
        setDashSelectedBlockId("");
      }
      let allMappedCats = [];
      let uniqueCats = [];
      if (catsRes.status === "fulfilled") {
        const rawCats = extractCollection(catsRes.value?.data).filter((c) => isCurrentTenantRecord(c));
        allMappedCats = Array.isArray(rawCats) ? rawCats.map(mapCategory) : [];
        allCategoriesRef.current = allMappedCats;
        setAllCategories(allMappedCats);
        uniqueCats = filterNonDeluxeCategories(allMappedCats);
        categoriesRef.current = uniqueCats;
        setCategories(uniqueCats);
      }
      if (roomsRes.status === "fulfilled") {
        const rawRooms = rawRoomsList;
        const mappedRooms = Array.isArray(rawRooms) ? rawRooms.map((r) => mapRoom(r, uniqueBlocks, allMappedCats)) : [];
        const uniqueRooms = Array.from(new Map(mappedRooms.map((r) => [String(r.id || `${r.hostelId || r.block}-${r.floor || ''}-${r.roomNo}`), r])).values());
        setRooms(uniqueRooms);
      }
      if (bedsRes.status === "fulfilled") {
        const assignedRoomIds = new Set(rawRoomsList.map((room) => room?.roomId ?? room?.RoomId ?? room?.id).filter(Boolean).map(String));
        const rawBeds = extractCollection(bedsRes.value?.data).filter((bed) => {
          if (!isCurrentTenantRecord(bed, scopedBlockIds)) return false;
          if (isWarden || scopedBlockIds instanceof Set) {
            return isAssignedBlockRecord(bed) || assignedRoomIds.has(String(bed?.roomId ?? bed?.RoomId ?? ""));
          }
          return true;
        });
        const mappedBeds = Array.isArray(rawBeds) ? rawBeds.map(mapBed) : [];
        const uniqueBeds = Array.from(new Map(mappedBeds.map((bd) => [String(bd.id || `${bd.roomId}-${bd.bedNumber}`), bd])).values());
        setBeds(uniqueBeds);
      }
      if (wardensRes.status === "fulfilled") {
        const rawWardens = activeAssignments.filter((w) => isCurrentTenantRecord(w, scopedBlockIds));
        const mappedWardens = Array.isArray(rawWardens) ? rawWardens.map((w) => mapWarden(w, uniqueBlocks)) : [];
        const uniqueWardens = Array.from(new Map(mappedWardens.map((w) => [String(w.id || `${w.hostelId}-${w.staffId}`), w])).values());
        setWardens(uniqueWardens);
      }
      let derivedStudents = [];
      if (allocsRes.status === "fulfilled") {
        const rawAllocs = rawAllocsList;
        const mapped = Array.isArray(rawAllocs) ? rawAllocs.map((a) => mapAllocation(a, uniqueBlocks)) : [];
        const uniqueAllocs = Array.from(new Map(mapped.map((a) => [String(a.id || `${a.studentId}-${a.bedId}`), a])).values());
        setAllocations(uniqueAllocs);
        // Derive attendance student list from active allocations with strict deduplication
        const seenAtt = new Set();
        const uniqueAttStudents = [];
        uniqueAllocs.filter((a) => isActiveAllocationStatus(a.status)).forEach((a) => {
          const k = a.studentId ? `sid-${a.studentId}` : (a.admissionNo ? `adm-${String(a.admissionNo).trim().toLowerCase()}` : `id-${a.id}`);
          if (!seenAtt.has(k)) {
            seenAtt.add(k);
            uniqueAttStudents.push({
              id: a.admissionNo || a.id,
              admissionNo: a.admissionNo,
              studentId: a.studentId,
              name: a.studentName,
              block: a.blockName,
              blockCode: a.blockCode,
              room: a.room,
              roomId: a.roomId,
              bed: a.bed,
              bedId: a.bedId,
              roomBed: a.roomBadge || `${a.room} (${a.bed})`,
              floor: a.floor,
              gender: a.gender,
              inTime: "07:00",
            });
          }
        });
        setAttendanceStudents(uniqueAttStudents);

        derivedStudents = uniqueAllocs.map((a) => ({
          id: a.studentId || a.id,
          studentId: a.studentId || a.id,
          name: a.studentName,
          fullName: a.studentName,
          admissionNo: a.admissionNo,
          gender: a.gender,
          blockName: a.blockName,
          room: a.room,
          bed: a.bed,
          isEnrolled: true,
        }));
      }
      if (outpassRes.status === "fulfilled") {
        const assignedStudentIds = new Set(rawAllocsList.map((allocation) => allocation?.studentId ?? allocation?.StudentId).filter(Boolean).map(String));
        const rawOutpass = extractCollection(outpassRes.value?.data).filter(
          (record) =>
            isCurrentTenantRecord(record, scopedBlockIds) &&
            (isAssignedBlockRecord(record) || assignedStudentIds.has(String(record?.studentId ?? record?.StudentId ?? "")))
        );
        const mappedOutpass = Array.isArray(rawOutpass) ? rawOutpass.map(mapOutpass) : [];
        const uniqueOutpass = Array.from(new Map(mappedOutpass.map((o) => [String(o.id), o])).values());
        setOutpasses(uniqueOutpass);
      }
      if (transferRes.status === "fulfilled") {
        const assignedStudentIds = new Set(rawAllocsList.map((allocation) => allocation?.studentId ?? allocation?.StudentId).filter(Boolean).map(String));
        const rawTransfer = extractCollection(transferRes.value?.data).filter(
          (record) =>
            isCurrentTenantRecord(record, scopedBlockIds) &&
            (isAssignedBlockRecord(record) || assignedStudentIds.has(String(record?.studentId ?? record?.StudentId ?? "")))
        );
        const mappedTransfer = Array.isArray(rawTransfer) ? rawTransfer.map(mapTransfer) : [];
        const uniqueTransfer = Array.from(new Map(mappedTransfer.map((t) => [String(t.id), t])).values());
        setTransfers(uniqueTransfer);
      }
      if (!isWarden && dashRes.status === "fulfilled") {
        setDashboardData(dashRes.value?.data?.data ?? dashRes.value?.data ?? null);
      } else if (isWarden) {
        // The generic dashboard endpoint is campus-wide. Warden totals below
        // are calculated exclusively from the assignment-filtered collections.
        setDashboardData(null);
      }
      let loadedStaff = [];
      if (hostelStaffRes?.status === "fulfilled" && hostelStaffRes.value?.data) {
        const rawHostelStaff = extractCollection(hostelStaffRes.value.data);
        if (Array.isArray(rawHostelStaff)) loadedStaff = [...rawHostelStaff];
      }
      if (staffRes.status === "fulfilled" && staffRes.value?.data) {
        const rawStaff = extractCollection(staffRes.value.data);
        if (Array.isArray(rawStaff)) {
          rawStaff.forEach((s) => {
            const sId = Number(s.staffId || s.id);
            const idx = loadedStaff.findIndex((ls) => Number(ls.staffId || ls.id) === sId);
            if (idx >= 0) {
              loadedStaff[idx] = { ...s, ...loadedStaff[idx] };
            } else {
              loadedStaff.push(s);
            }
          });
        }
      }
      if (staffDropRes?.status === "fulfilled" && staffDropRes.value?.data) {
        const dropStaff = extractCollection(staffDropRes.value.data);
        if (Array.isArray(dropStaff)) {
          dropStaff.forEach((ds) => {
            const dsId = Number(ds.staffId || ds.id);
            const idx = loadedStaff.findIndex((s) => Number(s.staffId || s.id) === dsId);
            if (idx >= 0) {
              loadedStaff[idx] = { ...ds, ...loadedStaff[idx] };
            } else {
              loadedStaff.push(ds);
            }
          });
        }
      }
      // Strictly filter to Hostel Warden & Assistant Warden candidates
      const wardenStaffCandidates = loadedStaff.filter((s) => {
        if (!s) return false;
        const desig = String(s.designation || s.role || "").toLowerCase().trim();
        const dept = String(s.department || s.departmentName || "").toLowerCase().trim();

        // 1. HARD EXCLUSION: Never allow bus drivers, conductors, accountants, librarians, teachers, peons, etc.
        const isExcluded = /driver|conductor|transport|librarian|accountant|accounts|finance|principal|electrician|plumber|mechanic|peon|cleaner|sweeper|cook|faculty|lecturer|professor/i.test(desig) ||
          /transport|library|accounts|finance/i.test(dept);
        if (isExcluded) return false;

        // 2. HARD INCLUSION: Must be Warden, Assistant Warden, Chief Warden, Caretaker, or in Hostel department
        const isWarden = /warden|caretaker/i.test(desig) || dept.includes("hostel");
        return isWarden;
      });
      setCandidateStaff(wardenStaffCandidates);
      if (admRes.status === "fulfilled" && admRes.value?.data) {
        const rawAdm = extractCollection(admRes.value.data);
        if (Array.isArray(rawAdm) && rawAdm.length > 0) setCandidateAdmissions(rawAdm);
      }
      let loadedStudents = [];
      if (allStudentsRes?.status === "fulfilled" && allStudentsRes.value?.data) {
        const rawStudents = extractCollection(allStudentsRes.value.data);
        if (Array.isArray(rawStudents) && rawStudents.length > 0) {
          loadedStudents = rawStudents.map((s) => ({ ...s, isEnrolled: true }));
        }
      }
      if (certStudentsRes.status === "fulfilled" && certStudentsRes.value?.data) {
        const rawCert = extractCollection(certStudentsRes.value.data);
        if (Array.isArray(rawCert) && rawCert.length > 0) {
          if (loadedStudents.length === 0) {
            loadedStudents = rawCert.map((s) => ({
              ...s,
              isEnrolled: !isUnenrolledAdmissionCandidate(s),
            }));
          } else {
            const existingIds = new Set(loadedStudents.map((s) => Number(s.studentId || s.id)));
            const extra = rawCert.filter((cs) => {
              const csId = Number(cs.studentId || cs.id);
              return csId && !existingIds.has(csId);
            }).map((s) => ({ ...s, isEnrolled: !isUnenrolledAdmissionCandidate(s) }));
            loadedStudents = [...loadedStudents, ...extra];
          }
        }
      }
      if (loadedStudents.length === 0 && derivedStudents.length > 0) {
        loadedStudents = derivedStudents;
      }
      if (loadedStudents.length > 0) setCandidateStudents(loadedStudents);
      if (attRes?.status === "fulfilled" && attRes.value?.data) {
        const assignedStudentIds = new Set(rawAllocsList.map((allocation) => allocation?.studentId ?? allocation?.StudentId).filter(Boolean).map(String));
        const rawAtt = extractCollection(attRes.value.data).filter(
          (record) =>
            isCurrentTenantRecord(record, scopedBlockIds) &&
            (isAssignedBlockRecord(record) || assignedStudentIds.has(String(record?.studentId ?? record?.StudentId ?? "")))
        );
        const mappedAtt = Array.isArray(rawAtt) ? rawAtt.map(mapAttendanceRecord).filter(Boolean) : [];
        setAttendanceRecords(mappedAtt);
      }
      if (feeConfigsRes?.status === "fulfilled" && feeConfigsRes.value?.data) {
        const rawFees = extractCollection(feeConfigsRes.value.data).filter(
          (fc) =>
            isAssignedBlockRecord(fc) &&
            isCurrentTenantRecord(fc, scopedBlockIds, { strictBlockHostelId: Boolean(scopedBlockIds) })
        );
        const uniqueFees = normalizeFeeConfigRecords(rawFees);
        feeConfigsRef.current = uniqueFees;
        setFeeConfigs(uniqueFees);
      } else {
        feeConfigsRef.current = [];
        setFeeConfigs([]);
      }
      if (feeCollectionRes?.status === "fulfilled" && feeCollectionRes.value?.data) {
        setBackendFeeAccounts(
          extractCollection(feeCollectionRes.value.data).filter((acc) => isCurrentTenantRecord(acc))
        );
      } else {
        setBackendFeeAccounts([]);
      }
      if (studentsReportRes?.status === "fulfilled" && studentsReportRes.value?.data) {
        const stuRep = extractCollection(studentsReportRes.value.data).filter(
          (record) => isAssignedBlockRecord(record) && isCurrentTenantRecord(record, scopedBlockIds)
        );
        setBackendReports((prev) => ({ ...prev, students: stuRep }));
      }
    } catch (err) {
      if (seq === fetchSeqRef.current) {
        setApiError(getApiErrorMessage(err));
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [canAccessAdminEndpoints, isWarden, isCurrentTenantRecord, mapBlock, mapCategory, mapRoom, mapBed, mapWarden, mapAllocation, mapOutpass, mapTransfer, mapAttendanceRecord, wardenStaffId, curCampusId, curCollegeId, isTenantCollege]);

  useEffect(() => {
    fetchHostelData();
  }, [fetchHostelData]);

  useLiveModuleSync({
    moduleName: "Hostel",
    campusId: curCampusId,
    onRefresh: () => {
      fetchHostelData();
    }
  });

  const getScopedBlockIdSet = useCallback(() => {
    if (!curCollegeId && !curCampusId) return null;
    return new Set((blocksRef.current || []).map((b) => String(b.id)).filter(Boolean));
  }, [curCollegeId, curCampusId]);

  // Helper to refresh a specific entity list after mutation (always scoped to curCollegeId & curCampusId)
  const refreshBlocks = useCallback(async () => {
    if (isTenantCollege && !curCampusId) return;
    try {
      const res = await hostelApi.getHostelBlocks(curCampusId ? { campusId: curCampusId } : undefined);
      const raw = extractCollection(res?.data).filter((b) => isCurrentTenantRecord(b));
      if (Array.isArray(raw)) {
        const serverBlocks = raw.map(mapBlock);
        const uniqueBlocks = Array.from(new Map(serverBlocks.map((b) => [String(b.id || b.code).toLowerCase(), b])).values());
        blocksRef.current = uniqueBlocks;
        setBlocks(uniqueBlocks);
      }
    } catch (_) { /* Intentionally ignored. */ }
  }, [mapBlock, isCurrentTenantRecord, curCampusId, isTenantCollege]);

  const refreshCategories = useCallback(async () => {
    if (isTenantCollege && !curCampusId) return;
    try {
      const res = await hostelApi.getRoomTypes(curCampusId ? { campusId: curCampusId } : undefined);
      const raw = extractCollection(res?.data).filter((c) => isCurrentTenantRecord(c));
      if (Array.isArray(raw)) {
        const allMappedCats = raw.map(mapCategory);
        allCategoriesRef.current = allMappedCats;
        setAllCategories(allMappedCats);
        const uniqueCats = filterNonDeluxeCategories(allMappedCats);
        categoriesRef.current = uniqueCats;
        setCategories(uniqueCats);
      }
    } catch (_) { /* Intentionally ignored. */ }
  }, [mapCategory, isCurrentTenantRecord, curCampusId, isTenantCollege]);

  const refreshRooms = useCallback(async () => {
    if (isTenantCollege && !curCampusId) return;
    try {
      const res = await hostelApi.getRooms(curCampusId ? { campusId: curCampusId } : undefined);
      const scopedBlockIds = getScopedBlockIdSet();
      const raw = extractCollection(res?.data).filter((r) => isCurrentTenantRecord(r, scopedBlockIds));
      if (Array.isArray(raw)) {
        const lookupCats = allCategoriesRef.current.length ? allCategoriesRef.current : categoriesRef.current;
        const serverRooms = raw.map((r) => mapRoom(r, blocksRef.current, lookupCats));
        const uniqueRooms = Array.from(new Map(serverRooms.map((r) => [String(r.id || `${r.hostelId || r.block}-${r.floor || ""}-${r.roomNo}`), r])).values());
        setRooms(uniqueRooms);
      }
    } catch (_) { /* Intentionally ignored. */ }
  }, [mapRoom, isCurrentTenantRecord, getScopedBlockIdSet, curCampusId, isTenantCollege]);

  const refreshBeds = useCallback(async () => {
    if (isTenantCollege && !curCampusId) return;
    try {
      const res = await hostelApi.getBeds(curCampusId ? { campusId: curCampusId } : undefined);
      const scopedBlockIds = getScopedBlockIdSet();
      const raw = extractCollection(res?.data).filter((bd) => isCurrentTenantRecord(bd, scopedBlockIds));
      if (Array.isArray(raw)) {
        const serverBeds = raw.map(mapBed);
        const uniqueBeds = Array.from(new Map(serverBeds.map((bd) => [String(bd.id || `${bd.roomId}-${bd.bedNumber}`), bd])).values());
        setBeds(uniqueBeds);
      }
    } catch (_) { /* Intentionally ignored. */ }
  }, [mapBed, isCurrentTenantRecord, getScopedBlockIdSet, curCampusId, isTenantCollege]);

  const refreshWardens = useCallback(async () => {
    if (isTenantCollege && !curCampusId) return;
    try {
      const params = {
        ...(curCampusId ? { campusId: curCampusId } : {}),
        ...(isWarden && wardenStaffId ? { staffId: wardenStaffId, status: "Active" } : {}),
      };
      const res = await hostelApi.getWardens(Object.keys(params).length > 0 ? params : undefined);
      const scopedBlockIds = getScopedBlockIdSet();
      const raw = extractCollection(res?.data).filter((w) => isCurrentTenantRecord(w, scopedBlockIds));
      if (Array.isArray(raw)) {
        const uniqueWardens = Array.from(new Map(raw.map(mapWarden).map((w) => [String(w.id || `${w.hostelId}-${w.staffId}`), w])).values());
        setWardens(uniqueWardens);
      }
    } catch (_) { /* Intentionally ignored. */ }
  }, [mapWarden, isCurrentTenantRecord, getScopedBlockIdSet, curCampusId, isTenantCollege, isWarden, wardenStaffId]);

  const refreshAllocations = useCallback(async () => {
    if (isTenantCollege && !curCampusId) return;
    try {
      const res = await hostelApi.getStudentAllocations(curCampusId ? { campusId: curCampusId } : undefined);
      const scopedBlockIds = getScopedBlockIdSet();
      const raw = extractCollection(res?.data).filter((a) => isCurrentTenantRecord(a, scopedBlockIds));
      if (Array.isArray(raw)) {
        const mapped = raw.map(mapAllocation);
        const uniqueAllocs = Array.from(new Map(mapped.map((a) => [String(a.id || `${a.studentId}-${a.bedId}`), a])).values());
        setAllocations(uniqueAllocs);
        const seenAtt = new Set();
        const uniqueAttStudents = [];
        uniqueAllocs.filter((a) => isActiveAllocationStatus(a.status)).forEach((a) => {
          const k = a.studentId ? `sid-${a.studentId}` : (a.admissionNo ? `adm-${String(a.admissionNo).trim().toLowerCase()}` : `id-${a.id}`);
          if (!seenAtt.has(k)) {
            seenAtt.add(k);
            uniqueAttStudents.push({
              id: a.admissionNo || a.id,
              admissionNo: a.admissionNo,
              studentId: a.studentId,
              name: a.studentName,
              block: a.blockName,
              blockCode: a.blockCode,
              room: a.room,
              roomId: a.roomId,
              bed: a.bed,
              bedId: a.bedId,
              roomBed: a.roomBadge || `${a.room} (${a.bed})`,
              floor: a.floor,
              gender: a.gender,
              inTime: "07:00",
            });
          }
        });
        setAttendanceStudents(uniqueAttStudents);
      }
    } catch (_) { /* Intentionally ignored. */ }
  }, [mapAllocation, isCurrentTenantRecord, getScopedBlockIdSet, curCampusId, isTenantCollege]);

  const refreshOutpasses = useCallback(async () => {
    if (isTenantCollege && !curCampusId) return;
    try {
      const res = await hostelApi.getOutpassLeave(curCampusId ? { campusId: curCampusId } : undefined);
      const scopedBlockIds = getScopedBlockIdSet();
      const raw = extractCollection(res?.data).filter((o) => isCurrentTenantRecord(o, scopedBlockIds));
      if (Array.isArray(raw)) {
        const uniqueOutpass = Array.from(new Map(raw.map(mapOutpass).map((o) => [String(o.id), o])).values());
        setOutpasses(uniqueOutpass);
      }
    } catch (_) { /* Intentionally ignored. */ }
  }, [mapOutpass, isCurrentTenantRecord, getScopedBlockIdSet, curCampusId, isTenantCollege]);

  const refreshTransfers = useCallback(async () => {
    if (isTenantCollege && !curCampusId) return;
    try {
      const res = await hostelApi.getTransferVacate(curCampusId ? { campusId: curCampusId } : undefined);
      const scopedBlockIds = getScopedBlockIdSet();
      const raw = extractCollection(res?.data).filter((t) => isCurrentTenantRecord(t, scopedBlockIds));
      if (Array.isArray(raw)) {
        const uniqueTransfer = Array.from(new Map(raw.map(mapTransfer).map((t) => [String(t.id), t])).values());
        setTransfers(uniqueTransfer);
      }
    } catch (err) {
      console.error("Failed to refresh transfers:", err);
    }
  }, [mapTransfer, isCurrentTenantRecord, getScopedBlockIdSet, curCampusId, isTenantCollege]);

  const refreshDashboard = useCallback(async () => {
    if ((isTenantCollege && !curCampusId) || isWarden) return;
    try {
      const res = await hostelApi.getHostelDashboard(curCampusId ? { campusId: curCampusId } : undefined);
      setDashboardData(res?.data?.data ?? res?.data ?? null);
    } catch (_) { /* Intentionally ignored. */ }
  }, [curCampusId, isTenantCollege, isWarden]);

  const refreshFeeConfigs = useCallback(async () => {
    if (isTenantCollege && !curCampusId) return;
    try {
      const res = await hostelApi.getHostelFeeConfigs(curCampusId ? { campusId: curCampusId } : undefined);
      const raw = extractCollection(res?.data);
      if (Array.isArray(raw)) {
        const scopedBlockIds = getScopedBlockIdSet();
        const scopedRaw = raw.filter((fc) =>
          isCurrentTenantRecord(fc, scopedBlockIds, { strictBlockHostelId: Boolean(scopedBlockIds) })
        );
        const uniqueFees = normalizeFeeConfigRecords(scopedRaw);
        feeConfigsRef.current = uniqueFees;
        setFeeConfigs(uniqueFees);
      }
    } catch (_) { /* Intentionally ignored. */ }
  }, [isCurrentTenantRecord, getScopedBlockIdSet, curCampusId, isTenantCollege]);

  const refreshBackendFeeAccounts = useCallback(async () => {
    if (!canAccessAdminEndpoints || (isTenantCollege && !curCampusId)) return;
    try {
      const res = await apiClient.get(apiEndpoints.fee.collection, {
        params: curCampusId ? { campusId: curCampusId } : undefined,
        skipGlobalLoader: true,
        skipErrorLog: true,
      });
      if (res?.data) {
        setBackendFeeAccounts(extractCollection(res.data).filter((acc) => isCurrentTenantRecord(acc)));
      }
    } catch (_) { /* Intentionally ignored. */ }
  }, [canAccessAdminEndpoints, isCurrentTenantRecord, curCampusId, isTenantCollege]);

  const refreshAttendance = useCallback(async () => {
    if (isTenantCollege && !curCampusId) return;
    try {
      const res = await hostelApi.getAttendance(curCampusId ? { campusId: curCampusId } : undefined);
      const scopedBlockIds = getScopedBlockIdSet();
      const raw = extractCollection(res?.data).filter((r) => isCurrentTenantRecord(r, scopedBlockIds));
      if (Array.isArray(raw)) setAttendanceRecords(raw.map(mapAttendanceRecord).filter(Boolean));
    } catch (_) { /* Intentionally ignored. */ }
  }, [mapAttendanceRecord, isCurrentTenantRecord, getScopedBlockIdSet, curCampusId, isTenantCollege]);

  // ── Synchronize route location with initial tab ──────────────────────
  useEffect(() => {
    if (isAdminHostelRoute) return;
    const path = location.pathname.toLowerCase();
    if (path.includes("master") || path.includes("block")) {
      setLegacyMajorTab("setup");
      if (path.includes("category") || path.includes("room")) setLegacySetupSubtab("rooms");
      else if (path.includes("warden")) setLegacySetupSubtab("wardens");
      else setLegacySetupSubtab("blocks");
    } else if (path.includes("room") || path.includes("bed")) {
      setLegacyMajorTab("setup");
      setLegacySetupSubtab("rooms");
    } else if (path.includes("allocat")) {
      setLegacyMajorTab("students");
      setLegacyStudentSubtab("allocations");
    } else if (path.includes("attendance")) {
      setLegacyMajorTab("students");
      setLegacyStudentSubtab("attendance");
    } else if (path.includes("outpass") || path.includes("leave")) {
      setLegacyMajorTab("students");
      setLegacyStudentSubtab("outpasses");
    } else if (path.includes("transfer") || path.includes("vacat")) {
      setLegacyMajorTab("students");
      setLegacyStudentSubtab("transfers");
    } else if (path.includes("students") || path.includes("student-allocation")) {
      setLegacyMajorTab("students");
      setLegacyStudentSubtab("allocations");
    } else if (path.includes("report")) {
      setLegacyMajorTab("reports");
    } else if (path.includes("hostel") || path.includes("warden")) {
      setLegacyMajorTab("dashboard");
    }
  }, [location.pathname, isAdminHostelRoute]);

  // ── Search & Filter State ───────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterBlock, setFilterBlock] = useState("all");
  const [filterHostelRooms, setFilterHostelRooms] = useState("all");
  const [filterHostelWarden, setFilterHostelWarden] = useState("all");
  const [filterAcType, setFilterAcType] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterFloor, setFilterFloor] = useState("all");
  const [filterAllocSearch, setFilterAllocSearch] = useState("");
  const [filterAllocHostel, setFilterAllocHostel] = useState("all");
  const [filterAllocFloor, setFilterAllocFloor] = useState("all");
  const [filterAllocRoom, setFilterAllocRoom] = useState("all");
  const [blocksCurrentPage, setBlocksCurrentPage] = useState(1);
  const [roomsCurrentPage, setRoomsCurrentPage] = useState(1);
  const [wardensCurrentPage, setWardensCurrentPage] = useState(1);
  const [categoriesCurrentPage, setCategoriesCurrentPage] = useState(1);
  const [allocCurrentPage, setAllocCurrentPage] = useState(1);
  const [attendanceCurrentPage, setAttendanceCurrentPage] = useState(1);
  const [outpassCurrentPage, setOutpassCurrentPage] = useState(1);
  const [transferCurrentPage, setTransferCurrentPage] = useState(1);

  // Outpass & Leave Filter State
  const [outpassSearch, setOutpassSearch] = useState("");
  const [outpassStatus, setOutpassStatus] = useState("all");
  const [outpassType, setOutpassType] = useState("all");

  // Transfer & Vacate Filter State (Screenshots 1 & 2)
  const [transferSearch, setTransferSearch] = useState("");
  const [transferFilter, setTransferFilter] = useState("all");
  const [isTransferFilterOpen, setIsTransferFilterOpen] = useState(false);

  // Attendance specific state matching Screenshot 1 & 2
  const [attendanceShift, setAttendanceShift] = useState("night");
  const [attendanceDate, setAttendanceDate] = useState(getTodayDateStr);
  const [attendanceFrequency, setAttendanceFrequency] = useState("daily");
  const [attendanceMonth, setAttendanceMonth] = useState(getCurrentMonthStr);
  const [customRangeStart, setCustomRangeStart] = useState(() => `${getCurrentMonthStr()}-01`);
  const [customRangeEnd, setCustomRangeEnd] = useState(getTodayDateStr);
  const [appliedCustomRange, setAppliedCustomRange] = useState(() => ({
    start: `${getCurrentMonthStr()}-01`,
    end: getTodayDateStr(),
  }));
  const [rangeError, setRangeError] = useState("");
  const [attendanceSearch, setAttendanceSearch] = useState("");
  const [attendanceBlock, setAttendanceBlock] = useState("all");
  const [attendanceRoom, setAttendanceRoom] = useState("all");

  // Reset blocks pagination to page 1 whenever block filters or search query change
  useEffect(() => {
    setBlocksCurrentPage(1);
  }, [searchQuery, filterBlock]);

  // Reset room pagination to page 1 whenever search query or room filters change
  useEffect(() => {
    setRoomsCurrentPage(1);
  }, [searchQuery, filterHostelRooms, filterFloor, filterCategory, filterAcType]);

  // Reset wardens pagination to page 1 whenever search query or warden filters change
  useEffect(() => {
    setWardensCurrentPage(1);
  }, [searchQuery, filterHostelWarden]);

  // Reset categories pagination to page 1 whenever search query or category filters change
  useEffect(() => {
    setCategoriesCurrentPage(1);
  }, [searchQuery, filterAcType]);

  // Reset allocation pagination to page 1 whenever search query or alloc filters change
  useEffect(() => {
    setAllocCurrentPage(1);
  }, [filterAllocSearch, filterAllocHostel, filterAllocFloor, filterAllocRoom]);

  // Reset outpass pagination to page 1 whenever outpass search or filters change
  useEffect(() => {
    setOutpassCurrentPage(1);
  }, [outpassSearch, outpassStatus, outpassType]);

  // Reset transfer pagination to page 1 whenever transfer search or filter change
  useEffect(() => {
    setTransferCurrentPage(1);
  }, [transferSearch, transferFilter]);

  // Reset attendance pagination to page 1 whenever attendance search or filters change
  useEffect(() => {
    setAttendanceCurrentPage(1);
  }, [
    attendanceSearch,
    attendanceBlock,
    attendanceRoom,
    attendanceFrequency,
    attendanceShift,
    attendanceDate,
    attendanceMonth,
    appliedCustomRange,
  ]);

  // Dynamic academic & calendar month options guaranteed to include current month
  const resolvedMonthOptions = useMemo(() => {
    const curMonth = getCurrentMonthStr();
    const hasCurrent = academicMonthOptions.some((m) => m.value === curMonth);
    if (!hasCurrent) {
      const [y, m] = curMonth.split("-");
      const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
      const monthName = d.toLocaleString("default", { month: "long" });
      const lastDay = new Date(parseInt(y, 10), parseInt(m, 10), 0).getDate();
      return [
        {
          value: curMonth,
          label: `${monthName} ${y}`,
          rangeText: `${monthName.slice(0, 3)} 1, ${y} – ${monthName.slice(0, 3)} ${lastDay}, ${y}`,
        },
        ...academicMonthOptions,
      ];
    }
    return academicMonthOptions;
  }, []);

  // Synchronize attendanceRecords from server into attendanceMap for active date & shift
  useEffect(() => {
    if (!attendanceDate || !Array.isArray(attendanceRecords) || attendanceRecords.length === 0) return;
    const sessionLabel = attendanceShift === "morning" ? "Morning" : "Night";
    const dayRecords = attendanceRecords.filter((r) => {
      const rDate = r.attendanceDate || r.date;
      const rSession = (r.session || "").toLowerCase();
      return rDate === attendanceDate && (rSession.startsWith(attendanceShift[0]) || r.session === sessionLabel);
    });

    if (dayRecords.length > 0) {
      setAttendanceMap((prev) => {
        const updatedShift = { ...prev[attendanceShift] };
        dayRecords.forEach((r) => {
          const st = attendanceStudents.find(
            (s) =>
              (r.studentId && Number(s.studentId) === Number(r.studentId)) ||
              (r.admissionNo && s.admissionNo === r.admissionNo) ||
              s.id === r.studentId ||
              String(s.id) === String(r.studentId)
          );
          const key = st ? st.id : (r.admissionNo || r.studentId);
          if (key) {
            updatedShift[key] = {
              status: r.status,
              inTime:
                r.inTime ||
                (r.status === "Present" || r.status === "Half Day"
                  ? attendanceShift === "morning"
                    ? "07:00"
                    : "20:00"
                  : "--"),
              remarks: r.remarks || "",
              attendanceId: r.attendanceId || r.id,
            };
          }
        });
        return { ...prev, [attendanceShift]: updatedShift };
      });
    }
  }, [attendanceDate, attendanceShift, attendanceRecords, attendanceStudents]);

  // Reports specific state (Matching User Reference Screenshot)
  const [reportType, setReportType] = useState("summary");
  const [reportCategory, setReportCategory] = useState("Block Report");
  const [reportBlockFilter, setReportBlockFilter] = useState("");
  const [reportCategoryFilter, setReportCategoryFilter] = useState("");
  const [reportSearch, setReportSearch] = useState("");
  const [reportPage, setReportPage] = useState(1);
  const [reportPageSize, setReportPageSize] = useState(10);

  useEffect(() => {
    setReportPage(1);
  }, [reportCategory, reportBlockFilter, reportCategoryFilter, reportSearch]);

  // Fetch live backend report dataset when Reports tab or category/block filter changes
  useEffect(() => {
    const isReportsView =
      activeMajorTab === "reports" ||
      activeSection === "reports" ||
      location.pathname.toLowerCase().includes("report");
    if (!isReportsView) return;
    if (isTenantCollege && !curCampusId) return;

    let cancelled = false;
    const matchedBlk = blocks.find(
      (b) =>
        reportBlockFilter &&
        reportBlockFilter !== "all" &&
        (String(b.name || "").toLowerCase() === String(reportBlockFilter).toLowerCase() ||
          String(b.code || "").toLowerCase() === String(reportBlockFilter).toLowerCase())
    );
    const baseParams = {
      ...(curCampusId ? { campusId: curCampusId } : {}),
      ...(matchedBlk?.id && !isNaN(Number(matchedBlk.id)) ? { hostelId: Number(matchedBlk.id) } : {}),
    };

    const loadReport = async () => {
      setIsReportLoading(true);
      try {
        if (
          reportCategory === "Block Report" ||
          reportCategory === "Room Report" ||
          reportCategory === "Bed Allocation Report"
        ) {
          const res = await hostelApi.getOccupancyReport(baseParams, { skipErrorLog: true }).catch(() => null);
          if (!cancelled && res?.data) {
            const payload = res.data?.data ?? res.data;
            setBackendReports((prev) => ({ ...prev, occupancy: payload }));
          }
        } else if (
          reportCategory === "Student Allocation Report" ||
          reportCategory === "Monthly Revenue & Fee Report"
        ) {
          const [stuRes, feeRes] = await Promise.all([
            hostelApi.getStudentsReport(baseParams, { skipErrorLog: true }).catch(() => null),
            hostelApi.getHostelFeeConfigs(curCampusId ? { campusId: curCampusId } : undefined, { skipErrorLog: true }).catch(() => null),
          ]);
          const scopedBlockIds = getScopedBlockIdSet();
          if (!cancelled) {
            if (stuRes?.data) {
              setBackendReports((prev) => ({
                ...prev,
                students: extractCollection(stuRes.data).filter((r) => isCurrentTenantRecord(r, scopedBlockIds)),
              }));
            }
            if (feeRes?.data) {
              const rawFees = extractCollection(feeRes.data);
              if (Array.isArray(rawFees) && rawFees.length > 0) {
                const scopedRaw = rawFees.filter((fc) =>
                  isCurrentTenantRecord(fc, scopedBlockIds, { strictBlockHostelId: Boolean(scopedBlockIds) })
                );
                const uniqueFees = normalizeFeeConfigRecords(scopedRaw);
                feeConfigsRef.current = uniqueFees;
                setFeeConfigs(uniqueFees);
              }
            }
          }
        } else if (reportCategory === "Attendance Report") {
          const res = await hostelApi.getAttendanceReport(baseParams, { skipErrorLog: true }).catch(() => null);
          const scopedBlockIds = getScopedBlockIdSet();
          if (!cancelled && res?.data) {
            setBackendReports((prev) => ({
              ...prev,
              attendance: extractCollection(res.data).filter((r) => isCurrentTenantRecord(r, scopedBlockIds)),
            }));
          }
        } else if (reportCategory === "Outpass & Leave Report") {
          const res = await hostelApi.getOutpassLeaveReport(baseParams, { skipErrorLog: true }).catch(() => null);
          const scopedBlockIds = getScopedBlockIdSet();
          if (!cancelled && res?.data) {
            setBackendReports((prev) => ({
              ...prev,
              outpass: extractCollection(res.data).filter((r) => isCurrentTenantRecord(r, scopedBlockIds)),
            }));
          }
        } else if (reportCategory === "Transfer & Vacate Report") {
          const res = await hostelApi.getTransferVacateReport(curCampusId ? { campusId: curCampusId } : undefined, { skipErrorLog: true }).catch(() => null);
          const scopedBlockIds = getScopedBlockIdSet();
          if (!cancelled && res?.data) {
            setBackendReports((prev) => ({
              ...prev,
              transfer: extractCollection(res.data).filter((r) => isCurrentTenantRecord(r, scopedBlockIds)),
            }));
          }
        }
      } finally {
        if (!cancelled) setIsReportLoading(false);
      }
    };

    loadReport();
    return () => {
      cancelled = true;
    };
  }, [activeMajorTab, activeSection, location.pathname, reportCategory, reportBlockFilter, curCampusId, isTenantCollege, blocks]);

  // ── DB-Backed Hostel Fee Configuration & Payment Handlers (No LocalStorage) ──
  const handleSaveHostelFeeConfig = async (configPayload) => {
    const existingId = configPayload.feeConfigId || configPayload.id;
    const body = {
      hostelId: Number(configPayload.hostelId),
      roomTypeId: Number(configPayload.roomTypeId),
      feeFrequency: configPayload.feeFrequency || "Monthly",
      hostelFeeAmount: Number(configPayload.hostelFeeAmount),
      securityDeposit: Number(configPayload.securityDeposit || 0),
      effectiveDate: configPayload.effectiveDate
        ? new Date(configPayload.effectiveDate).toISOString()
        : new Date().toISOString(),
      status: configPayload.status || "Active",
    };
    if (existingId) {
      await hostelApi.updateHostelFeeConfig(existingId, body);
      showToast("Hostel sharing fee configuration updated in database.", "success");
    } else {
      await hostelApi.createHostelFeeConfig(body);
      showToast("Hostel sharing fee configuration saved to database.", "success");
    }
    await Promise.allSettled([
      refreshFeeConfigs(),
      refreshCategories(),
      refreshRooms(),
      refreshAllocations(),
      refreshBackendFeeAccounts(),
      refreshDashboard(),
    ]);
    try {
      window.dispatchEvent(new CustomEvent("cms:student-fees-updated"));
    } catch { /* Intentionally ignored. */ }
  };

  // Persist an individual student's hostel fee directly on that student's DB allocation record
  // so other students' fees and sharing defaults are never overwritten.
  const handleSaveStudentAllocationFee = async ({
    allocation,
    monthlyFee,
    autoCalculatedFee = 0,
    useAutoDefault = false,
  }) => {
    if (!allocation?.id) {
      throw new Error("Allocation record not found for this student.");
    }

    let customAmount = null;
    if (!useAutoDefault) {
      const parsedAmount = Number(monthlyFee);
      if (monthlyFee === "" || monthlyFee === null || monthlyFee === undefined || !Number.isFinite(parsedAmount) || parsedAmount < 0) {
        throw new Error("Please enter a valid non-negative monthly hostel fee.");
      }
      customAmount = Math.round(parsedAmount);
    }

    const matchedRoom =
      rooms.find((r) => Number(r.id) === Number(allocation.roomId)) ||
      rooms.find((r) => String(r.roomNo || "") === String(allocation.roomNumber || ""));
    const hostelId = Number(allocation.hostelId || matchedRoom?.hostelId || 0);
    const roomId = Number(allocation.roomId || matchedRoom?.id || 0);
    const studentId = Number(allocation.studentId || 0);
    let bedId = Number(allocation.bedId || 0);
    if (!bedId && roomId) {
      const matchedBed = beds.find(
        (b) => Number(b.roomId) === roomId && String(b.bedNumber || "").toLowerCase() === String(allocation.bedNumber || allocation.bed || "").toLowerCase()
      );
      if (matchedBed?.id) bedId = Number(matchedBed.id);
    }

    if (!studentId || !hostelId || !roomId || !bedId) {
      throw new Error("Incomplete room/bed allocation details. Please edit the student allocation first.");
    }

    const warden =
      wardens.find((w) => String(w.hostelId) === String(hostelId) && String(w.status || "").toLowerCase() === "active") ||
      wardens.find((w) => String(w.hostelId) === String(hostelId));
    const wardenAssignmentId = Number(allocation.wardenAssignmentId || warden?.id || 0);
    const joinDateObj = allocation.joinDate ? new Date(allocation.joinDate) : new Date();
    const joiningDate = !isNaN(joinDateObj.getTime()) ? joinDateObj.toISOString() : new Date().toISOString();

    const resolvedAuto =
      Number(autoCalculatedFee) > 0
        ? Number(autoCalculatedFee)
        : Number(allocation.autoCalculatedFee) > 0
          ? Number(allocation.autoCalculatedFee)
          : 0;

    const remarks = buildAllocationRemarksWithFee({
      existingRemarks: allocation.remarks || "",
      sharingType: allocation.sharingType || matchedRoom?.sharingType || matchedRoom?.type || "Hostel allocation",
      autoFee: resolvedAuto,
      customMonthlyFee: customAmount,
      useAutoDefault,
    });

    const payload = {
      studentId,
      hostelId,
      roomId,
      bedId,
      ...(wardenAssignmentId > 0 ? { wardenAssignmentId } : {}),
      joiningDate,
      status: allocation.status || "Active",
      remarks,
    };

    await hostelApi.updateStudentAllocation(allocation.id, payload, { skipErrorLog: true });

    await Promise.allSettled([
      refreshAllocations(),
      refreshBackendFeeAccounts(),
      refreshDashboard(),
    ]);
    try {
      window.dispatchEvent(new CustomEvent("cms:student-fees-updated"));
    } catch { /* Intentionally ignored. */ }

    const effectiveFee = useAutoDefault ? resolvedAuto : customAmount;
    const actionText = useAutoDefault
      ? `reset to auto-calculated fee (₹${effectiveFee.toLocaleString()}/mo)`
      : `updated to ₹${effectiveFee.toLocaleString()}/mo`;
    showToast(`Hostel fee for ${allocation.studentName || "student"} ${actionText}.`);
  };




  // Global Dialogs & Modals
  const [modal, setModal] = useState({ isOpen: false, type: "", mode: "add", data: null });
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: "",
    message: "",
    danger: false,
    confirmLabel: "Confirm",
    onConfirm: null,
  });
  const [toast, setToast] = useState({ message: "", type: "success" });

  const showToast = (message, type = "success") => {
    setToast({ message, type });
  };

  const closeModal = () => setModal({ isOpen: false, type: "", mode: "add", data: null });
  const closeConfirm = () =>
    setConfirmDialog({
      isOpen: false,
      title: "",
      message: "",
      danger: false,
      confirmLabel: "Confirm",
      onConfirm: null,
    });

  // ── Refresh data from API ───────────────────────────────────────────
  const handleResetData = async () => {
    try {
      showToast("Refreshing hostel data from server...", "info");
      await fetchHostelData();
      showToast("Hostel data refreshed from server successfully!");
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    }
  };

  // ── Enriched Blocks with Live Child & Dashboard Metrics ─────────────
  const enrichedBlocks = useMemo(() => {
    return blocks.map((b) => {
      const dbBlock = dashboardData?.blocks?.find(
        (db) => Number(db.hostelId) === Number(b.id) || db.hostelCode === b.code || db.hostelName === b.name
      );
      const blockRooms = rooms.filter(
        (r) =>
          Number(r.hostelId) === Number(b.id) ||
          String(r.hostelId) === String(b.id) ||
          r.block === b.name ||
          r.blockName === b.name ||
          r.block === b.code ||
          r.blockCode === b.code ||
          (b.code && String(r.block || "").toLowerCase() === String(b.code).toLowerCase()) ||
          (b.name && String(r.block || r.blockName || "").toLowerCase() === String(b.name).toLowerCase())
      );
      const totalRoomsCount = Math.max(blockRooms.length, Number(dbBlock?.totalRooms) || 0);
      const blockBeds = beds.filter(
        (bd) =>
          Number(bd.hostelId) === Number(b.id) ||
          String(bd.hostelId) === String(b.id) ||
          blockRooms.some((r) => Number(r.id) === Number(bd.roomId))
      );
      const liveCapacityFromRooms = blockRooms.reduce((acc, r) => acc + (Number(r.capacity || r.bedCapacity) || 1), 0);
      const totalBedsCount = Math.max(blockBeds.length, liveCapacityFromRooms, Number(dbBlock?.totalBeds) || 0);
      const occupiedCount = allocations.filter((a) => (Number(a.hostelId) === Number(b.id) || a.blockName === b.name || a.blockCode === b.code || a.hostelName === b.name || a.hostelCode === b.code) && ((a.status || "").toLowerCase() === "active" || (a.status || "").toLowerCase() === "allocated")).length;
      const vacantCount = Math.max(0, totalBedsCount - occupiedCount);
      const assignedWarden = wardens.find((w) => (w.status || "").toLowerCase() === "active" && (Number(w.hostelId) === Number(b.id) || String(w.hostelId) === String(b.id) || w.assignedHostels === b.name || (w.assignedHostels || "").includes(b.name)));
      const staffForWarden = assignedWarden && (!assignedWarden.name || assignedWarden.name === "-")
        ? candidateStaff.find((s) => Number(s.staffId || s.id) === Number(assignedWarden.staffId))
        : null;
      const blockWardenName = (assignedWarden?.name && assignedWarden.name !== "-") ? assignedWarden.name : (staffForWarden?.fullName || staffForWarden?.name || assignedWarden?.name || b.warden || b.wardenName || "Unassigned");
      const blockWardenPhone = assignedWarden?.phone || assignedWarden?.mobileNumber || staffForWarden?.phone || staffForWarden?.mobileNumber || b.wardenPhone || b.primaryMobileNumber || "-";

      return {
        ...b,
        totalRooms: totalRoomsCount,
        totalBeds: totalBedsCount,
        occupiedBeds: occupiedCount,
        vacantBeds: vacantCount,
        warden: blockWardenName,
        wardenPhone: blockWardenPhone,
      };
    });
  }, [blocks, dashboardData, rooms, beds, allocations, wardens, candidateStaff]);

  // ── Enriched Categories with Live Room & Bed Counts & Block Availability ───
  const enrichedCategories = useMemo(() => {
    return categories.filter((cat) => !/deluxe/i.test(cat.name || cat.specification || "")).map((cat) => {
      const catRooms = rooms.filter(
        (r) =>
          (cat.id && Number(r.roomTypeId) === Number(cat.id)) ||
          r.type === cat.name ||
          r.roomTypeSpecification === cat.name ||
          (cat.specification && (r.type === cat.specification || r.roomTypeSpecification === cat.specification))
      );
      const roomCount = catRooms.length;

      const catRoomIds = new Set(catRooms.map((r) => Number(r.id)).filter(Boolean));
      const catBeds = beds.filter((bd) => catRoomIds.has(Number(bd.roomId)));
      const bedCount =
        catBeds.length > 0
          ? catBeds.length
          : catRooms.reduce((acc, r) => acc + (Number(r.capacity) || Number(cat.capacity) || 1), 0);

      const blockNames = Array.from(
        new Set(
          catRooms
            .map((r) => r.blockName || r.block)
            .filter((b) => b && b !== "—" && !b.startsWith("Hostel Block #"))
        )
      );
      const blocksDisplay =
        blockNames.length > 0
          ? blockNames.join(", ")
          : (cat.blocks || "—");

      return {
        ...cat,
        totalRooms: roomCount,
        totalBeds: bedCount,
        blocks: blocksDisplay,
      };
    });
  }, [categories, rooms, beds]);

  // Synchronize dashboard selected block with available enrichedBlocks to prevent stale selections
  useEffect(() => {
    if (dashBlockSearch && enrichedBlocks.length > 0) {
      const exists = enrichedBlocks.some(
        (b) => String(b.id) === String(dashBlockSearch) || b.code === dashBlockSearch
      );
      if (!exists) {
        setDashBlockSearch("");
      }
    }
  }, [dashBlockSearch, enrichedBlocks]);

  // ── Computed Metrics ────────────────────────────────────────────────
  const totalRooms = useMemo(
    () => Math.max(rooms.length, enrichedBlocks.reduce((acc, b) => acc + (Number(b.totalRooms) || 0), 0), Number(dashboardData?.totalRooms) || 0),
    [dashboardData, enrichedBlocks, rooms.length]
  );

  const totalBeds = useMemo(
    () => Math.max(beds.length, enrichedBlocks.reduce((acc, b) => acc + (Number(b.totalBeds) || 0), 0), Number(dashboardData?.totalBeds) || 0),
    [dashboardData, enrichedBlocks, beds.length]
  );

  const activeAllocations = useMemo(
    () =>
      allocations.filter((a) => {
        const st = String(a.status || "").toLowerCase();
        return st === "allocated" || st === "active";
      }),
    [allocations]
  );

  const occupiedBeds = activeAllocations.length;
  const vacantBeds = Math.max(0, totalBeds - occupiedBeds);
  const occupancyRate = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

  // Synchronized allocations enriched with sharing type, real hostel fee from fee structure / room type, backend DB fee accounts, & student course
  const enrichedAllocations = useMemo(() => {
    const list = Array.isArray(allocations) ? allocations : [];
    const stuList = Array.isArray(candidateStudents) ? candidateStudents : [];
    const admList = Array.isArray(candidateAdmissions) ? candidateAdmissions : [];
    const feeAccList = Array.isArray(backendFeeAccounts) ? backendFeeAccounts : [];
    const lookupCategories = allCategories.length ? allCategories : categories;

    const stuReportMap = new Map();
    if (Array.isArray(backendReports?.students)) {
      backendReports.students.forEach((bs) => {
        if (bs?.studentId) stuReportMap.set(`sid-${bs.studentId}`, bs);
        if (bs?.admissionNo) stuReportMap.set(`adm-${String(bs.admissionNo).trim().toLowerCase()}`, bs);
      });
    }

    return list.map((a, idx) => {
      const bs =
        stuReportMap.get(`sid-${a.studentId}`) ||
        stuReportMap.get(`adm-${String(a.admissionNo || "").trim().toLowerCase()}`) ||
        null;

      const enrichedAllocInput = {
        ...a,
        hostelId: a.hostelId ?? bs?.hostelId,
        roomId: a.roomId ?? bs?.roomId,
        bedId: a.bedId ?? bs?.bedId,
        roomNumber: a.roomNumber || bs?.roomNumber || "",
        roomTypeId: a.roomTypeId ?? bs?.roomTypeId ?? null,
        roomTypeSpecification:
          a.roomTypeSpecification ||
          bs?.roomTypeSpecification ||
          bs?.roomTypeName ||
          "",
        sharingType: a.sharingType || bs?.sharingType || "",
        sharingCapacity:
          a.sharingCapacity ?? a.bedCapacity ?? bs?.bedCapacity ?? bs?.sharingCapacity ?? null,
        acType: a.acType || bs?.acType || "",
      };

      const feeInfo = resolveHostelSharingFee({
        allocation: enrichedAllocInput,
        hostelId: enrichedAllocInput.hostelId,
        roomTypeId: enrichedAllocInput.roomTypeId,
        feeConfigList: feeConfigs,
        categoryList: lookupCategories,
        roomList: rooms,
        bedList: beds,
      });

      const matchedStu =
        stuList.find(
          (s) =>
            (a.studentId && Number(s.studentId || s.id) === Number(a.studentId)) ||
            (a.admissionNo && String(s.admissionNo || "").trim().toLowerCase() === String(a.admissionNo).trim().toLowerCase())
        ) ||
        admList.find(
          (ad) =>
            (a.studentId && Number(ad.studentId || ad.id) === Number(a.studentId)) ||
            (a.admissionNo && String(ad.admissionNo || ad.applicationNumber || "").trim().toLowerCase() === String(a.admissionNo).trim().toLowerCase())
        );

      // Match shared backend Fee Management account if present for this student (top-level or nested hostel component)
      const studentFeeAccounts = feeAccList.filter(
        (acc) =>
          (a.studentId && Number(acc.studentId || acc.StudentId) === Number(a.studentId)) ||
          (a.admissionNo && String(acc.admissionNo || acc.AdmissionNo || "").trim().toLowerCase() === String(a.admissionNo).trim().toLowerCase())
      );
      const isHostelAccountEntry = (entry) =>
        /hostel|accommodation/i.test(
          String(entry?.feeTypeName || entry?.planName || entry?.feeName || entry?.category || entry?.name || "")
        );
      let backendHostelFeeAcc = studentFeeAccounts.find(isHostelAccountEntry) || null;
      if (!backendHostelFeeAcc) {
        for (const acc of studentFeeAccounts) {
          const nestedList =
            acc?.components || acc?.Components || acc?.feeBreakdown || acc?.FeeBreakdown || acc?.items || acc?.Items || [];
          if (Array.isArray(nestedList)) {
            const nestedHostel = nestedList.find(isHostelAccountEntry);
            if (nestedHostel) {
              backendHostelFeeAcc = nestedHostel;
              break;
            }
          }
        }
      }

      const courseName =
        a.course ||
        a.programName ||
        bs?.courseName ||
        bs?.course ||
        matchedStu?.courseName ||
        matchedStu?.course ||
        matchedStu?.groupName ||
        matchedStu?.programName ||
        matchedStu?.className ||
        "-";

      const allocKey = String(a.id || a.allocationId || idx + 1);
      const dbAccountFee = parseNumericHostelAmount(
        backendHostelFeeAcc?.totalPayable ??
          backendHostelFeeAcc?.payableAmount ??
          backendHostelFeeAcc?.feeAmount ??
          backendHostelFeeAcc?.amount ??
          backendHostelFeeAcc?.totalAmount
      );
      const reportStudentFee = parseNumericHostelAmount(
        bs?.monthlyFee ?? bs?.hostelFeeAmount ?? bs?.feeAmount ?? bs?.monthlyHostelFee ?? bs?.hostelFee ?? bs?.fee
      );
      const directAllocFee = !a.isFeeOverridden
        ? parseNumericHostelAmount(a.monthlyFee ?? a.hostelFeeAmount ?? a.feeAmount ?? a.fee)
        : 0;
      const autoCalculatedFee =
        feeInfo.monthlyFee > 0
          ? feeInfo.monthlyFee
          : reportStudentFee > 0
          ? reportStudentFee
          : dbAccountFee > 0
          ? dbAccountFee
          : 0;
      const hasStudentFeeOverride = Boolean(
        a.isFeeOverridden && a.customMonthlyFee !== null && a.customMonthlyFee !== undefined
      );
      const monthlyFee = hasStudentFeeOverride
        ? Number(a.customMonthlyFee)
        : autoCalculatedFee > 0
        ? autoCalculatedFee
        : directAllocFee;
      const isFeeConfigured = Boolean(
        hasStudentFeeOverride ||
          feeInfo.isFeeConfigured ||
          reportStudentFee > 0 ||
          dbAccountFee > 0 ||
          directAllocFee > 0
      );
      const feeAdjustment = hasStudentFeeOverride
        ? Number(monthlyFee) - Number(autoCalculatedFee || 0)
        : 0;

      const backendAllocPaid = parseNumericHostelAmount(a.paidAmount ?? a.collectedAmount);
      const backendReportPaid = parseNumericHostelAmount(bs?.paidAmount ?? bs?.collectedAmount ?? bs?.feePaid);
      const backendLedgerPaid = parseNumericHostelAmount(backendHostelFeeAcc?.paidAmount ?? backendHostelFeeAcc?.totalPaid ?? backendHostelFeeAcc?.paid);
      const paidAmount = Math.max(backendAllocPaid, backendReportPaid, backendLedgerPaid);
      const dueAmount = Math.max(0, monthlyFee - paidAmount);
      const paymentStatus = !isFeeConfigured
        ? "Fee Not Configured"
        : monthlyFee <= 0
        ? paidAmount > 0
          ? "Paid"
          : "Not Applicable"
        : dueAmount === 0
        ? "Paid"
        : paidAmount > 0
        ? "Partially Paid"
        : "Pending";

      const rawDbDate = backendHostelFeeAcc?.lastPaymentDate || backendHostelFeeAcc?.paymentDate || a.lastPaymentDate;
      const formattedDbDate = rawDbDate ? String(rawDbDate).split("T")[0] : "";
      const cleanRoomDisplay = a.roomNumber
        ? `Room #${String(a.roomNumber).replace(/^Room\s*#?\s*/i, "").trim()}`
        : (a.room || "-");
      const cleanBedDisplay = a.bedNumber || a.bed || "-";

      return {
        ...a,
        allocKey,
        roomDisplay: cleanRoomDisplay,
        bedDisplay: cleanBedDisplay,
        studentFeeId:
          backendHostelFeeAcc?.studentFeeId ??
          backendHostelFeeAcc?.studentFeeAssignmentId ??
          backendHostelFeeAcc?.assignmentId ??
          null,
        course: courseName,
        sharingType: feeInfo.sharingType,
        sharingCapacity: feeInfo.capacity,
        acType: feeInfo.acType,
        roomTypeId: feeInfo.roomTypeId,
        feeConfigId: feeInfo.feeConfigId,
        isFeeConfigured,
        missingConfigReason: isFeeConfigured ? "" : feeInfo.missingConfigReason,
        feeFrequency: feeInfo.feeFrequency,
        securityDeposit: feeInfo.securityDeposit,
        autoCalculatedFee,
        isFeeOverridden: hasStudentFeeOverride,
        customMonthlyFee: hasStudentFeeOverride ? Number(a.customMonthlyFee) : null,
        feeAdjustment,
        monthlyFee,
        paidAmount,
        dueAmount,
        paymentStatus,
        lastPaymentDate: formattedDbDate || "-",
        receiptNo: backendHostelFeeAcc?.receiptNumber || backendHostelFeeAcc?.receiptNo || a.receiptNo || "-",
        paymentMode: backendHostelFeeAcc?.paymentMode || a.paymentMode || "-",
        notes: a.notes || "",
        transactions: Array.isArray(a.transactions) ? a.transactions : [],
      };
    });
  }, [allocations, feeConfigs, categories, allCategories, rooms, beds, candidateStudents, candidateAdmissions, backendFeeAccounts, backendReports?.students]);

  // Enriched Student Fee & Dues Records tied to active allocations (strictly DB-backed, zero mock/fallback)
  const revenueStudentRecords = useMemo(() => {
    return enrichedAllocations
      .filter((a) => {
        const st = String(a.status || "").toLowerCase();
        return st === "allocated" || st === "active";
      })
      .map((a) => ({
        ...a,
        studentId: a.studentId ?? "",
        admissionNo: a.admissionNo || "-",
        studentName: a.studentName || a.name || "-",
        blockName:
          a.blockName ||
          a.hostelName ||
          blocks?.find((b) => Number(b.id) === Number(a.hostelId))?.name ||
          "-",
        roomBadge:
          a.roomBadge ||
          (a.room && a.bed
            ? `${a.room} (${a.bed})`
            : a.roomNumber || a.room || "-"),
      }));
  }, [enrichedAllocations, blocks]);

  const revenueSummary = useMemo(() => {
    const list = Array.isArray(revenueStudentRecords) ? revenueStudentRecords : [];
    const totalBilled = list.reduce((sum, r) => sum + (Number(r.monthlyFee) || 0), 0);
    const totalPaid = list.reduce((sum, r) => sum + (Number(r.paidAmount) || 0), 0);
    const totalDue = list.reduce((sum, r) => sum + (Number(r.dueAmount) || 0), 0);
    const paidCount = list.filter((r) => r.paymentStatus === "Paid").length;
    const partialCount = list.filter((r) => r.paymentStatus === "Partially Paid").length;
    const pendingCount = list.filter((r) => r.paymentStatus === "Pending").length;
    const efficiencyRate = totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 100) : 0;

    return {
      totalBilled,
      totalPaid,
      totalDue,
      paidCount,
      partialCount,
      pendingCount,
      efficiencyRate,
    };
  }, [revenueStudentRecords]);

  // Live sharing-wise student count, configured rate, total billed, collected, and pending summary
  const sharingBreakdownSummary = useMemo(() => {
    const map = new Map();
    const ensureTier = (label, capacity, unitFee = 0, isConfigured = false) => {
      const key = `${label}`;
      if (!map.has(key)) {
        map.set(key, {
          sharingType: label,
          capacity: Number(capacity) || 1,
          unitFee: Number(unitFee) || 0,
          isFeeConfigured: Boolean(isConfigured || unitFee > 0),
          roomsCount: 0,
          totalBeds: 0,
          occupiedBeds: 0,
          availableBeds: 0,
          studentCount: 0,
          totalFeeAmount: 0,
          collectedAmount: 0,
          pendingAmount: 0,
        });
      }
      const entry = map.get(key);
      if (isConfigured) entry.isFeeConfigured = true;
      if (unitFee > 0 && entry.unitFee <= 0) {
        entry.unitFee = unitFee;
        entry.isFeeConfigured = true;
      }
      return entry;
    };

    // Seed the 4 canonical sharing tiers (actual counts & configured fees, 0 when unallocated)
    [
      { label: "Single Sharing", capacity: 1 },
      { label: "Double Sharing", capacity: 2 },
      { label: "Triple Sharing", capacity: 3 },
      { label: "Four Sharing", capacity: 4 },
    ].forEach((tier) => ensureTier(tier.label, tier.capacity, 0, false));

    const lookupCategories = allCategories.length ? allCategories : categories;

    // 1. Seed unit fee rates from configured room types & /api/v1/hostel/fees
    lookupCategories.forEach((c) => {
      const cap = inferHostelSharingCapacity(c.name || c.specification, c.capacity) || 1;
      const label = getSharingTypeLabel(cap, c.name || c.specification);
      const fc = feeConfigs.find((f) => Number(f.roomTypeId) === Number(c.id) && !/inactive|archived/i.test(String(f.status || "Active")));
      const rate = parseNumericHostelAmount(fc?.hostelFeeAmount) || parseNumericHostelAmount(c.fee);
      const hasConfig = rate > 0;
      ensureTier(label, cap, rate, hasConfig);
    });

    // Also include any direct /api/v1/hostel/fees configs
    feeConfigs
      .filter((fc) => !/inactive|archived/i.test(String(fc.status || "Active")))
      .forEach((fc) => {
        const rate = parseNumericHostelAmount(fc.hostelFeeAmount);
        if (rate <= 0) return;
        const matchedCat = lookupCategories.find((c) => Number(c.id) === Number(fc.roomTypeId));
        const spec = fc.roomTypeSpecification || matchedCat?.name || matchedCat?.specification || "";
        const cap = inferHostelSharingCapacity(spec, fc.bedCapacity ?? fc.sharingCapacity ?? matchedCat?.capacity ?? 0) || 1;
        const label = getSharingTypeLabel(cap, spec);
        ensureTier(label, cap, rate, true);
      });

    // 2. Aggregate rooms & bed capacities by sharing tier
    rooms.forEach((r) => {
      const feeInfo = resolveHostelSharingFee({
        room: r,
        hostelId: r.hostelId,
        roomTypeId: r.roomTypeId,
        feeConfigList: feeConfigs,
        categoryList: lookupCategories,
        roomList: rooms,
      });
      const entry = ensureTier(feeInfo.sharingType, feeInfo.capacity, feeInfo.monthlyFee, feeInfo.isFeeConfigured);
      entry.roomsCount += 1;
      const rBeds = beds.filter((bd) => Number(bd.roomId) === Number(r.id));
      const rTotalCap = rBeds.length > 0 ? rBeds.length : Number(r.capacity || feeInfo.capacity || 1);
      entry.totalBeds += rTotalCap;
    });

    // 3. Aggregate active resident students and their sharing-based fees
    revenueStudentRecords.forEach((rec) => {
      const entry = ensureTier(rec.sharingType || "Standard Sharing", rec.sharingCapacity || 1, rec.monthlyFee, rec.isFeeConfigured);
      entry.studentCount += 1;
      entry.occupiedBeds += 1;
      entry.totalFeeAmount += Number(rec.monthlyFee) || 0;
      entry.collectedAmount += Number(rec.paidAmount) || 0;
      entry.pendingAmount += Number(rec.dueAmount) || 0;
      if (entry.totalBeds < entry.occupiedBeds) {
        entry.totalBeds = entry.occupiedBeds;
      }
    });

    const rows = Array.from(map.values()).map((row) => ({
      ...row,
      availableBeds: Math.max(0, row.totalBeds - row.occupiedBeds),
    }));

    return rows.sort((a, b) => a.capacity - b.capacity || a.sharingType.localeCompare(b.sharingType));
  }, [categories, allCategories, feeConfigs, rooms, beds, revenueStudentRecords]);

  const monthlyRevenue = useMemo(() => {
    return revenueSummary?.totalBilled || 0;
  }, [revenueSummary]);

  const activeWardensCount = wardens.filter((w) => (w.status || "").toLowerCase() === "active").length || (dashboardData?.activeWardens ?? 0);
  const pendingOutpasses = useMemo(
    () => outpasses.filter((o) => o.status === "Pending" || o.status === "Pending Approval" || o.status === "Under Review").length,
    [outpasses]
  );

  // Students who opted for hostel during admission or registration and await room allocation
  const unallocatedHostelStudents = useMemo(() => {
    if (isTenantCollege && !curCampusId) {
      return [];
    }

    const activeAllocStudentIds = new Set();
    const activeAllocAdmNos = new Set();
    const vacatedOrTransferredOnly = new Set();

    const registerAllocatedKeys = (rec) => {
      if (!rec) return;
      const sId = rec.studentId ?? rec.StudentId;
      if (sId) activeAllocStudentIds.add(String(sId));
      const admCandidates = [
        rec.admissionNo,
        rec.AdmissionNo,
        rec.admissionNumber,
        rec.AdmissionNumber,
        rec.applicationNumber,
        rec.regNo,
      ];
      admCandidates.forEach((raw) => {
        const clean = String(raw || "").trim().toLowerCase();
        if (clean && clean !== "-") activeAllocAdmNos.add(clean);
      });
    };

    allocations.forEach((a) => {
      const hasRoomOrBed = Boolean(a.roomId || a.bedId || a.roomNumber || a.room);
      if (isActiveAllocationStatus(a.status) && hasRoomOrBed) {
        registerAllocatedKeys(a);
      } else if (/vacat/i.test(String(a.status || ""))) {
        if (a.studentId) vacatedOrTransferredOnly.add(`id-${a.studentId}`);
        if (a.admissionNo) vacatedOrTransferredOnly.add(`adm-${String(a.admissionNo).trim().toLowerCase()}`);
      }
    });

    if (Array.isArray(backendReports?.students)) {
      backendReports.students.forEach((bs) => {
        const hasRoomOrBed = Boolean(bs?.roomId || bs?.bedId || bs?.roomNumber);
        if (isActiveAllocationStatus(bs?.status ?? "Allocated") && hasRoomOrBed) {
          registerAllocatedKeys(bs);
        }
      });
    }

    // Bridge Student Master records to Admission records so both admissionNo and studentId match
    const admToStudentId = new Map();
    if (Array.isArray(candidateStudents)) {
      candidateStudents.forEach((cs) => {
        const csId = cs?.studentId ?? cs?.id;
        const adm = String(cs?.admissionNo || cs?.admissionNumber || "").trim().toLowerCase();
        if (csId && adm) admToStudentId.set(adm, String(csId));
      });
    }

    const list = [];
    const seen = new Set();

    const considerStudent = (st) => {
      if (!st) return;
      if (curCampusId) {
        const studentCampusId = st.campusId ?? st.CampusId;
        if (studentCampusId && Number(studentCampusId) !== Number(curCampusId)) return;
      }
      if (isTenantCollege && user?.collegeId) {
        const studentCollegeId = st.collegeId ?? st.CollegeId;
        if (studentCollegeId && Number(studentCollegeId) !== Number(user.collegeId)) return;
      }

      const rawAdm = String(
        st.admissionNo || st.admissionNumber || st.applicationNumber || st.regNo || ""
      ).trim();
      const admLower = rawAdm.toLowerCase();
      const bridgedSid = admLower ? admToStudentId.get(admLower) : null;
      const sId = st.studentId || bridgedSid || st.id || st.admissionId;
      const sName =
        st.studentName ||
        [st.firstName, st.middleName, st.lastName].filter(Boolean).join(" ") ||
        st.name ||
        "";
      const dedupe =
        (sId ? `id-${sId}` : "") ||
        (admLower ? `adm-${admLower}` : "") ||
        `name-${sName.toLowerCase()}`;
      if (!dedupe || seen.has(dedupe)) return;

      // Exclude if backend student/admission record explicitly marks them as already allocated or vacated
      const backendAllocStatus = String(
        st.hostelAllocationStatus ?? st.allocationStatus ?? ""
      )
        .trim()
        .toLowerCase();
      if (
        st.isHostelAllocated === true ||
        backendAllocStatus === "allocated" ||
        backendAllocStatus === "active" ||
        backendAllocStatus === "vacated"
      ) {
        return;
      }

      // Check if opted for hostel - strictly exclude day scholars
      const sType = String(st.studentType || st.facilityType || "").toLowerCase();
      const isDayScholar =
        ["non-residential", "non residential", "day scholar", "dayscholar", "day-scholar"].includes(sType) ||
        String(st.transportRequired || "").toLowerCase() === "yes" ||
        st.isResidential === false ||
        String(st.isResidential).toLowerCase() === "false";
      const isResidential =
        ["residential", "hostel", "hosteller"].includes(sType) ||
        st.isResidential === true ||
        String(st.isResidential).toLowerCase() === "true" ||
        st.isHostelOpted;
      const prefBlock = st.hostelBlock || st.hostelBlockName || st.preferredBlockName || st.blockName || "";
      const prefRoom = st.hostelRoom || st.hostelRoomName || st.preferredRoomType || st.roomType || "";
      const hasHostelPref = Boolean(
        prefBlock && String(prefBlock).toLowerCase() !== "none" && String(prefBlock).toLowerCase() !== "null"
      );

      if (isDayScholar && !hasHostelPref) return;
      if (!isResidential && !hasHostelPref) return;

      // Check if already actively allocated (or bridged by studentId/admissionNo)
      if (sId && activeAllocStudentIds.has(String(sId))) return;
      if (admLower && activeAllocAdmNos.has(admLower)) return;
      if (st.id && activeAllocStudentIds.has(String(st.id))) return;
      if ((sId && vacatedOrTransferredOnly.has(`id-${sId}`)) || (admLower && vacatedOrTransferredOnly.has(`adm-${admLower}`))) {
        return;
      }

      seen.add(dedupe);
      if (sId) seen.add(`id-${sId}`);
      if (admLower) seen.add(`adm-${admLower}`);

      // Match preferred block to actual block
      const matchedBlock = blocks.find(
        (b) =>
          (prefBlock &&
            (String(b.name || "").toLowerCase() === String(prefBlock).toLowerCase() ||
              String(b.code || "").toLowerCase() === String(prefBlock).toLowerCase())) ||
          (st.hostelId && String(b.id) === String(st.hostelId))
      );

      list.push({
        studentId: sId,
        admissionNo: rawAdm,
        studentName: sName || rawAdm || "-",
        className: st.programName || st.courseName || st.className || "",
        preferredBlockName: matchedBlock?.name || prefBlock || "",
        preferredBlockCode: matchedBlock?.code || "",
        hostelId: matchedBlock?.id || st.hostelId || "",
        preferredRoomType: prefRoom || "",
        gender: st.gender || "",
        allocationStatus: "Pending Allocation",
      });
    };

    if (Array.isArray(candidateStudents)) candidateStudents.forEach(considerStudent);
    if (Array.isArray(candidateAdmissions)) candidateAdmissions.forEach(considerStudent);

    return list;
  }, [allocations, backendReports?.students, candidateStudents, candidateAdmissions, blocks, isTenantCollege, curCampusId, user?.collegeId]);

  // ── Block CRUD ──────────────────────────────────────────────────────
  const handleSaveBlock = async (blockData) => {
    if (isSavingBlockRef.current) return;
    isSavingBlockRef.current = true;
    try {
      const name = String(blockData.name || blockData.hostelName || "").trim();
      const code = String(blockData.code || blockData.hostelCode || "").trim().toUpperCase();
      const type = String(blockData.type || blockData.hostelType || "Boys").trim();
      const floors = Math.max(1, Math.min(50, Number(blockData.floors || blockData.totalFloors) || 1));
      const address = String(blockData.address || blockData.location || "").trim();
      const status = String(blockData.status || "Active").trim();

      if (!name) {
        showToast("Block name is required.", "warning");
        return;
      }
      if (!code) {
        showToast("Block code is required.", "warning");
        return;
      }

      const isEdit = modal.mode === "edit";
      const isDuplicate = blocks.some((b) => {
        if (isEdit && (String(b.id) === String(blockData.id) || String(b.hostelId) === String(blockData.id))) return false;
        return (b.code || b.hostelCode || "").trim().toUpperCase() === code;
      });

      if (isDuplicate) {
        showToast(`Hostel code "${code}" already exists in the system. Please choose a unique block code.`, "warning");
        return;
      }

      if (!curCampusId) {
        showToast("Please select a valid campus before saving a hostel block.", "warning");
        return false;
      }

      const payload = {
        campusId: Number(curCampusId),
        hostelName: name,
        hostelCode: code,
        hostelType: type,
        totalFloors: floors,
        address,
        status,
      };

      if (isEdit) {
        await hostelApi.updateHostelBlock(blockData.id, payload, { skipErrorLog: true });
        showToast(`Block ${name} updated successfully!`);
      } else {
        await hostelApi.createHostelBlock(payload, { skipErrorLog: true });
        showToast(`Hostel block ${name} added successfully!`);
      }
      closeModal();
      await Promise.allSettled([refreshBlocks(), refreshDashboard()]);
      return true;
    } catch (err) {
      showToast(getApiErrorMessage(err) || "Failed to save hostel block.", "danger");
      return false;
    } finally {
      isSavingBlockRef.current = false;
    }
  };

  const handleDeleteBlock = (block) => {
    const hasRooms = rooms.some((r) => r.block === block.code || r.hostelId === block.id);
    const hasAllocs = allocations.some((a) => a.blockName === block.name || a.blockCode === block.code || a.hostelId === block.id);

    if (hasRooms || hasAllocs) {
      showToast(`Cannot delete ${block.name}: Assigned rooms or active resident allocations exist.`, "danger");
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: "Delete Hostel Block",
      message: `Are you sure you want to delete ${block.name} (${block.code})? This action cannot be undone.`,
      danger: true,
      confirmLabel: "Delete",
      onConfirm: async () => {
        try {
          await hostelApi.deleteHostelBlock(block.id, { skipErrorLog: true });
          await refreshBlocks();
          await refreshDashboard();
          closeConfirm();
          showToast(`Hostel block ${block.name} deleted.`);
        } catch (err) {
          showToast(getApiErrorMessage(err), "danger");
        }
      },
    });
  };

  // ── Resolve or Create Real DB RoomType for Current Admin/College ──
  const ensureHostelRoomType = async ({ acType = "Non-AC", capacity = 2, preferredRoomTypeId = null } = {}) => {
    const cap = Math.max(1, Number(capacity) || 1);
    const normAc = String(acType || "").trim().toLowerCase() === "ac" ? "AC" : "Non-AC";
    const isCatAc = (c) => {
      const cAc = String(c.acType || "").trim().toLowerCase();
      if (cAc === "ac") return true;
      if (cAc === "non-ac") return false;
      const text = `${c.name || ""} ${c.specification || ""} ${c.type || ""}`;
      return /\bac\b/i.test(text) && !/non[-\s]?ac/i.test(text);
    };

    const currentCats = filterNonDeluxeCategories(
      allCategoriesRef.current.length ? allCategoriesRef.current : categoriesRef.current
    ).filter((c) => isCurrentTenantRecord(c));

    let targetCat =
      (preferredRoomTypeId &&
        currentCats.find(
          (c) =>
            Number(c.id) === Number(preferredRoomTypeId) &&
            Number(c.capacity) === cap &&
            (isCatAc(c) ? "AC" : "Non-AC") === normAc
        )) ||
      currentCats.find((c) => Number(c.capacity) === cap && (isCatAc(c) ? "AC" : "Non-AC") === normAc) ||
      null;

    if (!targetCat) {
      const specName = `${getSharingTypeLabel(cap)} ${normAc}`;
      const catRes = await hostelApi.createRoomType(
        {
          roomTypeSpecification: specName,
          bedCapacity: cap,
          acType: normAc,
          status: "Active",
          description: `${specName} accommodation`,
        },
        { skipErrorLog: true }
      );
      const createdCat = catRes?.data?.data ?? catRes?.data ?? {};
      const createdId = createdCat.roomTypeId ?? createdCat.id;
      if (createdId) {
        targetCat = mapCategory({
          ...createdCat,
          roomTypeId: createdId,
          roomTypeSpecification: specName,
          bedCapacity: cap,
          acType: normAc,
        });
        allCategoriesRef.current = [...allCategoriesRef.current, targetCat];
        setAllCategories(allCategoriesRef.current);
        const nextCats = filterNonDeluxeCategories(allCategoriesRef.current);
        categoriesRef.current = nextCats;
        setCategories(nextCats);
      }
    }

    const resolvedId = Number(targetCat?.id || preferredRoomTypeId || 0) || null;
    return { id: resolvedId, cat: targetCat };
  };

  // ── Persist Sharing-Wise Monthly Tariff to Backend (/api/v1/hostel/fees + /api/v1/hostel/room-types) ──
  const persistHostelSharingTariff = async ({ hostelId, acType = "Non-AC", capacity = 2, tariff, roomTypeId = null }) => {
    const raw = String(tariff ?? "").trim();
    const hId = Number(hostelId);
    const cap = Math.max(1, Number(capacity) || 1);
    const normAc = String(acType || "").trim().toLowerCase() === "ac" ? "AC" : "Non-AC";
    if (!raw || raw === "-" || raw === "—") {
      return roomTypeId ? Number(roomTypeId) : null;
    }
    const feeAmount = parseNumericHostelAmount(raw);
    if (!hId || isNaN(hId)) {
      return roomTypeId ? Number(roomTypeId) : null;
    }

    const { id: targetRoomTypeId, cat: targetCat } = await ensureHostelRoomType({
      acType: normAc,
      capacity: cap,
      preferredRoomTypeId: roomTypeId,
    });
    if (!targetRoomTypeId) return null;

    const existingFc = (feeConfigsRef.current || []).find(
      (fc) => Number(fc.hostelId) === hId && Number(fc.roomTypeId) === targetRoomTypeId
    );
    const feeBody = {
      hostelId: hId,
      roomTypeId: targetRoomTypeId,
      feeFrequency: existingFc?.feeFrequency || "Monthly",
      hostelFeeAmount: feeAmount,
      securityDeposit: Number(existingFc?.securityDeposit || 0),
      effectiveDate: new Date().toISOString(),
      status: "Active",
    };

    const existingFcId = existingFc?.feeConfigId || existingFc?.id;
    if (existingFcId && !isNaN(Number(existingFcId))) {
      await hostelApi.updateHostelFeeConfig(existingFcId, feeBody, { skipErrorLog: true });
      feeConfigsRef.current = (feeConfigsRef.current || []).map((fc) =>
        String(fc.feeConfigId || fc.id) === String(existingFcId)
          ? { ...fc, hostelFeeAmount: feeAmount, effectiveDate: feeBody.effectiveDate.split("T")[0] }
          : fc
      );
    } else {
      const fcRes = await hostelApi.createHostelFeeConfig(feeBody, { skipErrorLog: true });
      const createdFc = fcRes?.data?.data ?? fcRes?.data ?? {};
      const newFcId = createdFc.feeConfigId ?? createdFc.hostelFeeId ?? createdFc.id;
      if (newFcId) {
        feeConfigsRef.current = [
          ...(feeConfigsRef.current || []),
          {
            id: newFcId,
            feeConfigId: newFcId,
            hostelId: hId,
            roomTypeId: targetRoomTypeId,
            bedCapacity: cap,
            acType: normAc,
            feeFrequency: feeBody.feeFrequency,
            hostelFeeAmount: feeAmount,
            securityDeposit: feeBody.securityDeposit,
            status: "Active",
          },
        ];
      }
    }

    if (targetCat?.id) {
      try {
        await hostelApi.updateRoomType(
          targetCat.id,
          {
            roomTypeSpecification: targetCat.name || `${getSharingTypeLabel(cap)} ${normAc}`,
            bedCapacity: cap,
            acType: normAc,
            status: targetCat.status || "Active",
            description: targetCat.description || `${getSharingTypeLabel(cap)} ${normAc}`,
          },
          { skipErrorLog: true }
        );
      } catch (_) { /* Keep feeConfigs save authoritative if roomType update is restricted */ }
    }

    return targetRoomTypeId;
  };

  // ── Room Sharing Config Save Handler ─────────────────────────────────
  const handleSaveRoomSharingConfig = async ({ block, floorConfigs }) => {
    if (!block) return;
    try {
      showToast("Saving room configurations, beds, and sharing tariffs to database...", "info");
      const defaultRoomType = categories[0]?.id ? Number(categories[0].id) : null;
      const rawHostelId = Number(block.hostelId ?? block.id);
      const matchedBlkId = Number(blocks.find((b) => b.name === block.name || b.code === block.code)?.id);
      const targetHostelId = (!isNaN(rawHostelId) && rawHostelId > 0)
        ? rawHostelId
        : ((!isNaN(matchedBlkId) && matchedBlkId > 0) ? matchedBlkId : 0);
      if (!targetHostelId) {
        showToast("Please select a valid hostel block first.", "warning");
        return;
      }
      const blockCode = block.code || block.name || `BLK-${targetHostelId}`;
      const blockName = block.name || block.code || `Hostel Block #${targetHostelId}`;
      let savedRoomCount = 0;
      let savedBedCount = 0;
      const savedTariffMap = new Map();

      for (const fc of floorConfigs) {
        const existingRoomsOnFloor = (roomsRef.current || rooms || []).filter(
          (r) => (Number(r.hostelId) === targetHostelId || r.block === blockCode || r.blockName === blockName) &&
                 isFloorMatch(r.floor, fc.floorLabel)
        );
        const existingSuffixes = existingRoomsOnFloor.map((r) => {
          const clean = String(r.roomNo || r.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim();
          const digitMatch = clean.match(/\d+$/);
          if (!digitMatch) return 0;
          const num = parseInt(digitMatch[0], 10);
          if (fc.floorIndex === 0) return num;
          const prefix = String(fc.floorIndex);
          if (String(num).startsWith(prefix) && String(num).length > prefix.length) {
            return parseInt(String(num).slice(prefix.length), 10) || 0;
          }
          return num;
        });
        const maxExistingSuffix = existingSuffixes.length > 0 ? Math.max(...existingSuffixes, 0) : 0;
        let roomIndexOnFloor = maxExistingSuffix + 1;

        const addRooms = async (count, catName, bedCapacity, acMode = "Non-AC", tariff = "", roomStatus = "Active") => {
          for (let i = 0; i < count; i++) {
            const roomNum = fc.floorIndex === 0
              ? `${String(roomIndexOnFloor).padStart(3, "0")}`
              : `${fc.floorIndex}${String(roomIndexOnFloor).padStart(2, "0")}`;

            const override = fc.roomOverrides?.[roomNum];
            const finalAcMode = override?.ac || acMode;
            const finalBedCapacity = Number(override?.capacity || bedCapacity);

            const tariffKey = `${targetHostelId}-${finalAcMode}-${finalBedCapacity}`;
            let persistedCatId = savedTariffMap.get(tariffKey) || null;
            if (!persistedCatId && String(tariff ?? "").trim() !== "") {
              persistedCatId = await persistHostelSharingTariff({
                hostelId: targetHostelId,
                acType: finalAcMode,
                capacity: finalBedCapacity,
                tariff,
              });
              if (persistedCatId) savedTariffMap.set(tariffKey, persistedCatId);
            }

            const currentCats = filterNonDeluxeCategories(
              allCategoriesRef.current.length ? allCategoriesRef.current : categoriesRef.current
            );
            const matchCatObj =
              (persistedCatId && currentCats.find((c) => Number(c.id) === Number(persistedCatId))) ||
              currentCats.find((c) =>
                Number(c.capacity) === finalBedCapacity &&
                (c.acType || "").toLowerCase() === (finalAcMode || "").toLowerCase()
              ) ||
              null;
            let matchCat = matchCatObj?.id || null;
            if (!matchCat) {
              const ensured = await ensureHostelRoomType({ acType: finalAcMode, capacity: finalBedCapacity });
              if (ensured?.id) matchCat = ensured.id;
            }
            if (!matchCat) {
              matchCat = defaultRoomType;
            }
            if (!matchCat) {
              throw new Error("Could not resolve or create a valid Room Sharing Type for this room.");
            }

            let newRoomId = null;
            const existingRoom = rooms.find(
              (r) => (Number(r.hostelId) === targetHostelId || r.block === blockCode || r.blockName === blockName) &&
                     isFloorMatch(r.floor, fc.floorLabel || `Floor ${fc.floorIndex || 1}`) &&
                     String(r.roomNo || r.roomNumber).replace(/^Room #/i, "").trim().toLowerCase() === roomNum.toLowerCase()
            );

            const bedsToGen = Math.max(1, Number(finalBedCapacity || matchCatObj?.capacity || 1));

            if (existingRoom) {
              newRoomId = existingRoom.id;
              await hostelApi.updateRoom(existingRoom.id, {
                hostelId: targetHostelId,
                roomTypeId: Number(matchCat),
                floorLevel: toApiFloorLevel(fc.floorLabel, fc.floorIndex),
                roomNumber: roomNum,
                acType: finalAcMode,
                bedCapacity: bedsToGen,
                status: roomStatus || "Active",
              });
              savedRoomCount++;
            } else {
              const roomRes = await hostelApi.createRoom({
                hostelId: targetHostelId,
                roomTypeId: Number(matchCat),
                floorLevel: toApiFloorLevel(fc.floorLabel, fc.floorIndex),
                roomNumber: roomNum,
                acType: finalAcMode,
                bedCapacity: bedsToGen,
                status: roomStatus || "Active",
              });
              newRoomId = roomRes?.data?.data?.roomId ?? roomRes?.data?.roomId ?? roomRes?.data?.data?.id ?? roomRes?.data?.id;
              if (!newRoomId) {
                throw new Error(roomRes?.data?.message || `Failed to create room ${roomNum} on server.`);
              }
              savedRoomCount++;
            }

            const currentDbBeds = beds.filter((b) => Number(b.roomId) === Number(newRoomId));
            const existingBedNumbers = new Set(
              currentDbBeds.map((b) => String(b.bedNumber || "").trim().toLowerCase())
            );
            if (Array.isArray(existingRoom?.beds)) {
              existingRoom.beds.forEach((b) => {
                const num = String(b.bedNumber || b.bed || "").trim().toLowerCase();
                if (num) existingBedNumbers.add(num);
              });
            }

            let currentBedCount = Math.max(
              currentDbBeds.length,
              Array.isArray(existingRoom?.beds) ? existingRoom.beds.length : 0
            );

            for (let bi = 1; bi <= bedsToGen; bi++) {
              const bedNum = `BED-${bi}`;
              const alreadyExists = existingBedNumbers.has(bedNum.toLowerCase()) || existingBedNumbers.has(String(bi).toLowerCase());
              if (newRoomId && !alreadyExists && currentBedCount < bedsToGen) {
                await hostelApi.createBed({
                  roomId: Number(newRoomId),
                  bedNumber: bedNum,
                  bedStatus: "Available",
                  status: "Active",
                }, { skipErrorLog: true });
                existingBedNumbers.add(String(bedNum || "").toLowerCase());
                currentBedCount++;
                savedBedCount++;
              }
            }

            roomIndexOnFloor++;
          }
        };

        const sAc = (fc.singleSharingAc !== undefined || fc.singleSharingNonAc !== undefined)
          ? Number(fc.singleSharingAc || 0)
          : (fc.singleAc === "AC" ? Number(fc.singleSharing || 0) : 0);
        const sNonAc = (fc.singleSharingAc !== undefined || fc.singleSharingNonAc !== undefined)
          ? Number(fc.singleSharingNonAc || 0)
          : (fc.singleAc !== "AC" ? Number(fc.singleSharing || 0) : 0);

        const dAc = (fc.doubleSharingAc !== undefined || fc.doubleSharingNonAc !== undefined)
          ? Number(fc.doubleSharingAc || 0)
          : (fc.doubleAc === "AC" ? Number(fc.doubleSharing || 0) : 0);
        const dNonAc = (fc.doubleSharingAc !== undefined || fc.doubleSharingNonAc !== undefined)
          ? Number(fc.doubleSharingNonAc || 0)
          : (fc.doubleAc !== "AC" ? Number(fc.doubleSharing || 0) : 0);

        const tAc = (fc.tripleSharingAc !== undefined || fc.tripleSharingNonAc !== undefined)
          ? Number(fc.tripleSharingAc || 0)
          : (fc.tripleAc === "AC" ? Number(fc.tripleSharing || 0) : 0);
        const tNonAc = (fc.tripleSharingAc !== undefined || fc.tripleSharingNonAc !== undefined)
          ? Number(fc.tripleSharingNonAc || 0)
          : (fc.tripleAc !== "AC" ? Number(fc.tripleSharing || 0) : 0);

        const fAc = (fc.fourSharingAc !== undefined || fc.fourSharingNonAc !== undefined)
          ? Number(fc.fourSharingAc || 0)
          : (fc.fourAc === "AC" ? Number(fc.fourSharing || 0) : 0);
        const fNonAc = (fc.fourSharingAc !== undefined || fc.fourSharingNonAc !== undefined)
          ? Number(fc.fourSharingNonAc || 0)
          : (fc.fourAc !== "AC" ? Number(fc.fourSharing || 0) : 0);

        const fiveAc = (fc.fiveSharingAc !== undefined || fc.fiveSharingNonAc !== undefined)
          ? Number(fc.fiveSharingAc || 0)
          : (fc.fiveAc === "AC" ? Number(fc.fiveSharing || 0) : 0);
        const fiveNonAc = (fc.fiveSharingAc !== undefined || fc.fiveSharingNonAc !== undefined)
          ? Number(fc.fiveSharingNonAc || 0)
          : (fc.fiveAc !== "AC" ? Number(fc.fiveSharing || 0) : 0);

        const sixAc = (fc.sixSharingAc !== undefined || fc.sixSharingNonAc !== undefined)
          ? Number(fc.sixSharingAc || 0)
          : (fc.sixAc === "AC" ? Number(fc.sixSharing || 0) : 0);
        const sixNonAc = (fc.sixSharingAc !== undefined || fc.sixSharingNonAc !== undefined)
          ? Number(fc.sixSharingNonAc || 0)
          : (fc.sixAc !== "AC" ? Number(fc.sixSharing || 0) : 0);

        if (Array.isArray(fc.categoryAllocations) && fc.categoryAllocations.length > 0) {
          for (const ca of fc.categoryAllocations) {
            const roomsCount = Number(ca.rooms || ca.roomCount) || 0;
            const bedsPerRoom = Number(ca.capacity || ca.beds) || 1;
            if (roomsCount > 0) {
              await addRooms(roomsCount, ca.name || `${bedsPerRoom}-Share`, bedsPerRoom, ca.acType || ca.ac || "Non-AC", ca.tariff, ca.status);
            }
          }
        } else {
          if (sAc > 0) await addRooms(sAc, "Single Bed", 1, "AC");
          if (sNonAc > 0) await addRooms(sNonAc, "Single Bed", 1, "Non-AC");
          if (dAc > 0) await addRooms(dAc, "2-Bed Double", 2, "AC");
          if (dNonAc > 0) await addRooms(dNonAc, "2-Bed Double", 2, "Non-AC");
          if (tAc > 0) await addRooms(tAc, "3-Bed Triple", 3, "AC");
          if (tNonAc > 0) await addRooms(tNonAc, "3-Bed Triple", 3, "Non-AC");
          if (fAc > 0) await addRooms(fAc, "4-Bed Four", 4, "AC");
          if (fNonAc > 0) await addRooms(fNonAc, "4-Bed Four", 4, "Non-AC");
          if (fiveAc > 0) await addRooms(fiveAc, "5-Bed Five", 5, "AC");
          if (fiveNonAc > 0) await addRooms(fiveNonAc, "5-Bed Five", 5, "Non-AC");
          if (sixAc > 0) await addRooms(sixAc, "6-Bed Six", 6, "AC");
          if (sixNonAc > 0) await addRooms(sixNonAc, "6-Bed Six", 6, "Non-AC");

          if (Array.isArray(fc.customAllocations)) {
            for (const ca of fc.customAllocations) {
              const roomsCount = Number(ca.rooms) || 0;
              const bedsPerRoom = Number(ca.beds) || 1;
              if (roomsCount > 0) {
                await addRooms(roomsCount, ca.name || "Custom Suite", bedsPerRoom, ca.ac || "AC");
              }
            }
          }
        }
      }

      await Promise.allSettled([
        refreshFeeConfigs(),
        refreshCategories(),
        refreshRooms(),
        refreshBeds(),
        refreshBlocks(),
        refreshAllocations(),
        refreshBackendFeeAccounts(),
        refreshDashboard(),
      ]);
      try {
        window.dispatchEvent(new CustomEvent("cms:student-fees-updated"));
      } catch { /* Intentionally ignored. */ }

      // Instantly switch tabs and clear filters so rooms are visible in real time
      navigateHostelView("setup", "rooms");
      setSearchQuery("");
      setFilterHostelRooms("all");
      setFilterFloor("all");
      setFilterCategory("all");
      setFilterAcType("all");
      setRoomsCurrentPage(1);
      showToast(`Saved ${savedRoomCount} room(s), ${savedBedCount} new bed(s), and sharing tariff configuration for ${blockName}.`, "success");
      closeModal();
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    }
  };

  // ── Category CRUD ───────────────────────────────────────────────────
  const handleSaveCategory = async (catData) => {
    if (isSavingCategoryRef.current) return;
    if (isDeluxeCategory(catData)) {
      showToast("Deluxe room categories are disabled. Please use AC or Non-AC options instead.", "warning");
      return;
    }
    isSavingCategoryRef.current = true;
    try {
      const isAc = (catData.type?.includes("AC") || catData.name?.includes("AC") || catData.acType === "AC") &&
                   !catData.type?.includes("Non-AC") && !catData.name?.includes("Non-AC") && catData.acType !== "Non-AC";
      const cleanFee = Number(String(catData.fee || catData.monthlyFee || catData.standardMonthlyFee || "").replace(/[^0-9.]/g, "")) || 0;
      const payload = {
        ...(curCampusId ? { campusId: Number(curCampusId) } : {}),
        roomTypeSpecification: catData.name || catData.specification || "Standard Room",
        bedCapacity: Number(catData.capacity) || 2,
        acType: isAc ? "AC" : "Non-AC",
        standardMonthlyFee: cleanFee,
        monthlyFee: cleanFee,
        fee: cleanFee,
        status: catData.status || "Active",
        description: catData.specification || catData.description || catData.type || "",
      };

      if (catData.status === "Inactive") {
        const hasActiveRooms = rooms.some(
          (r) =>
            ((catData.id && Number(r.roomTypeId) === Number(catData.id)) ||
             r.type === catData.name ||
             r.roomTypeSpecification === catData.name) &&
            (r.status || "Active").toLowerCase() === "active"
        );
        if (hasActiveRooms) {
          showToast(`Cannot deactivate category "${catData.name}": Active rooms are assigned to this category.`, "warning");
          return;
        }
      }

      if (modal.mode === "edit") {
        await hostelApi.updateRoomType(catData.id, payload, { skipErrorLog: true });
        showToast(`Category ${catData.name} updated.`);
      } else {
        await hostelApi.createRoomType(payload, { skipErrorLog: true });
        showToast(`Room category ${catData.name} created.`);
      }
      await refreshCategories();
      await refreshRooms();
      closeModal();
      (async () => {
        try { await refreshCategories(); } catch (_) { /* Intentionally ignored. */ }
        try { await refreshRooms(); } catch (_) { /* Intentionally ignored. */ }
      })();
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    } finally {
      isSavingCategoryRef.current = false;
    }
  };

  const handleDeleteCategory = (cat) => {
    const hasRooms = rooms.some(
      (r) =>
        (cat.id && Number(r.roomTypeId) === Number(cat.id)) ||
        r.type === cat.name ||
        r.roomTypeSpecification === cat.name ||
        (cat.specification && (r.type === cat.specification || r.roomTypeSpecification === cat.specification))
    );
    if (hasRooms) {
      const roomCount = rooms.filter(
        (r) =>
          (cat.id && Number(r.roomTypeId) === Number(cat.id)) ||
          r.type === cat.name ||
          r.roomTypeSpecification === cat.name
      ).length;
      showToast(`Cannot delete category "${cat.name}": ${roomCount} room(s) are currently assigned to this category.`, "danger");
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: "Delete Room Category",
      message: `Delete category "${cat.name}"? This action cannot be undone.`,
      danger: true,
      confirmLabel: "Delete",
      onConfirm: async () => {
        try {
          await hostelApi.deleteRoomType(cat.id, { skipErrorLog: true });
          await refreshCategories();
          closeConfirm();
          showToast(`Category ${cat.name} removed.`);
        } catch (err) {
          showToast(getApiErrorMessage(err), "danger");
        }
      },
    });
  };

  // ── Room CRUD ───────────────────────────────────────────────────────
  const handleSaveRoom = async (roomData) => {
    if (isSavingRoomRef.current) return;
    isSavingRoomRef.current = true;
    try {
      const blk = blocks.find((b) =>
        String(b.id) === String(roomData.hostelId) ||
        String(b.id) === String(roomData.block) ||
        b.code === roomData.block ||
        b.name === roomData.block ||
        b.name === roomData.blockName
      );
      const hostelId = blk ? Number(blk.id) : Number(blocks[0]?.id);
      if (!hostelId || isNaN(hostelId) || hostelId <= 0) {
        showToast("Please create or select a valid hostel block before adding rooms.", "warning");
        return;
      }

      const cat = categories.find((c) =>
        String(c.id) === String(roomData.roomTypeId) ||
        String(c.id) === String(roomData.type) ||
        c.name === roomData.type ||
        c.name?.toLowerCase() === String(roomData.type || "").toLowerCase()
      ) || categories[0];
      const roomTypeId = cat ? Number(cat.id) : null;

      // Parse single room (101), range (101-105), or comma-separated list (101, 102, 103)
      const parseRoomNumbers = (inputStr) => {
        if (!inputStr) return [];
        const parts = String(inputStr).split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
        const result = [];
        for (const part of parts) {
          const clean = part.replace(/^Room\s*#?\s*/i, "").trim();
          const rangeMatch = clean.match(/^(\d+)\s*-\s*(\d+)$/);
          if (rangeMatch) {
            const start = parseInt(rangeMatch[1], 10);
            const end = parseInt(rangeMatch[2], 10);
            const minVal = Math.min(start, end);
            const maxVal = Math.max(start, end);
            const padLen = rangeMatch[1].length;
            for (let num = minVal; num <= maxVal && (num - minVal) < 50; num++) {
              result.push(String(num).padStart(padLen, "0"));
            }
          } else if (clean) {
            result.push(clean);
          }
        }
        return [...new Set(result)];
      };

      const roomNumbers = modal.mode === "edit"
        ? [String(roomData.roomNo || roomData.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim()]
        : parseRoomNumbers(roomData.roomNo || roomData.roomNumber);

      if (roomNumbers.length === 0) {
        showToast("Please enter a valid room number (e.g. 101 or 101-105).", "warning");
        return;
      }

      const resolveCategoryForRoom = (catList, acType, cap) => {
        const isAc = acType === "AC";
        const isCatAc = (c) => {
          const cType = String(c.type || "").toLowerCase();
          const cAc = String(c.acType || "").toLowerCase();
          const cName = String(c.name || "").toLowerCase();
          const cSpec = String(c.specification || "").toLowerCase();
          if (cAc === "ac") return true;
          if (cAc === "non-ac") return false;
          if ((cType.includes("ac") || cName.includes("ac") || cSpec.includes("ac")) &&
              !cType.includes("non-ac") && !cName.includes("non-ac") && !cSpec.includes("non-ac")) {
            return true;
          }
          return false;
        };
        const exact = catList.find((c) => isCatAc(c) === isAc && Number(c.capacity) === Number(cap));
        return exact || null;
      };

      if (modal.mode === "edit") {
        const singleNumber = roomNumbers[0];
        const targetAc = roomData.acType || "AC";
        const targetCap = Number(roomData.capacity) || 2;
        const rCat = resolveCategoryForRoom(categories, targetAc, targetCap);
        const fallbackRoomTypeId = rCat ? Number(rCat.id) : null;
        let persistedRoomTypeId =
          (await persistHostelSharingTariff({
            hostelId,
            acType: targetAc,
            capacity: targetCap,
            tariff: roomData.fee,
            roomTypeId: fallbackRoomTypeId,
          })) || fallbackRoomTypeId;
        if (!persistedRoomTypeId || persistedRoomTypeId <= 0) {
          const ensured = await ensureHostelRoomType({
            acType: targetAc,
            capacity: targetCap,
            preferredRoomTypeId: fallbackRoomTypeId,
          });
          persistedRoomTypeId = ensured?.id || null;
        }
        if (!persistedRoomTypeId || persistedRoomTypeId <= 0) {
          showToast("Unable to resolve or create a valid Room Sharing Type.", "warning");
          return;
        }
        const payload = {
          hostelId: Number(hostelId),
          roomTypeId: Number(persistedRoomTypeId),
          floorLevel: toApiFloorLevel(roomData.floor, 1),
          roomNumber: singleNumber,
          status: roomData.status || "Active",
          acType: targetAc,
          bedCapacity: targetCap,
        };
        await hostelApi.updateRoom(roomData.id, payload, { skipErrorLog: true });
        showToast(`Room #${singleNumber} and sharing tariff updated in database.`);
      } else {
        let createdCount = 0;
        let duplicateCount = 0;
        let updatedCount = 0;
        const savedRoomTariffKeys = new Map();
        for (const rNum of roomNumbers) {
          const cleanTarget = String(rNum).replace(/^Room\s*#?\s*/i, "").trim().toLowerCase();
          const targetNum = parseInt(cleanTarget, 10);

          // Check if room number already exists in this hostel block on the same floor
          const existingRoom = rooms.find((r) => {
            const matchesBlock =
              (r.hostelId && Number(r.hostelId) === Number(hostelId)) ||
              (blk?.code && r.block && String(r.block).trim().toLowerCase() === String(blk.code).trim().toLowerCase()) ||
              (blk?.name && r.blockName && String(r.blockName).trim().toLowerCase() === String(blk.name).trim().toLowerCase());
            if (!matchesBlock) return false;
            if (roomData.floor && !isFloorMatch(r.floor, roomData.floor)) return false;
            const rClean = String(r.roomNo || r.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim().toLowerCase();
            return rClean === cleanTarget;
          });

          // Determine specific AC vs Non-AC, capacity, and category for this individual room
          const targetAc = roomData.roomAcMap?.[rNum] || roomData.acType || "Non-AC";
          const targetCap = Number(roomData.roomCapMap?.[rNum] || roomData.capacity || 2);
          const rCat = (roomData.roomCatMap?.[rNum] && categories.find((c) => String(c.id) === String(roomData.roomCatMap[rNum]))) ||
            resolveCategoryForRoom(categories, targetAc, targetCap);
          let targetRoomTypeId = rCat ? Number(rCat.id) : null;
          const tKey = `${hostelId}-${targetAc}-${targetCap}`;
          if (savedRoomTariffKeys.has(tKey)) {
            targetRoomTypeId = savedRoomTariffKeys.get(tKey);
          } else if (String(roomData.fee ?? "").trim() !== "") {
            const syncedRtId = await persistHostelSharingTariff({
              hostelId,
              acType: targetAc,
              capacity: targetCap,
              tariff: roomData.fee,
              roomTypeId: targetRoomTypeId,
            });
            if (syncedRtId) {
              targetRoomTypeId = Number(syncedRtId);
              savedRoomTariffKeys.set(tKey, targetRoomTypeId);
            }
          }
          if (!targetRoomTypeId || targetRoomTypeId <= 0) {
            const ensured = await ensureHostelRoomType({
              acType: targetAc,
              capacity: targetCap,
              preferredRoomTypeId: targetRoomTypeId,
            });
            if (ensured?.id) {
              targetRoomTypeId = Number(ensured.id);
              savedRoomTariffKeys.set(tKey, targetRoomTypeId);
            }
          }
          if (!targetRoomTypeId || targetRoomTypeId <= 0) {
            throw new Error(`No valid room sharing type could be resolved for Room ${rNum}.`);
          }

          if (existingRoom) {
            // Update existing room's AC classification and bed capacity
            try {
              await hostelApi.updateRoom(existingRoom.id, {
                hostelId: Number(hostelId),
                roomTypeId: targetRoomTypeId,
                floorLevel: toApiFloorLevel(roomData.floor || existingRoom.floor, 1),
                roomNumber: rNum,
                status: existingRoom.status || "Active",
                acType: targetAc,
                bedCapacity: targetCap,
              }, { skipErrorLog: true });
              updatedCount++;
            } catch (_) { /* Intentionally ignored. */ }

            const currentDbBeds = beds.filter((b) => Number(b.roomId) === Number(existingRoom.id));
            let currentBedCount = currentDbBeds.length;
            const existingBedNumbers = new Set(
              currentDbBeds.map((b) => String(b.bedNumber || "").trim().toLowerCase())
            );
            for (let bi = 1; bi <= targetCap; bi++) {
              const bedNum = `BED-${bi}`;
              if (!existingBedNumbers.has(bedNum.toLowerCase()) && !existingBedNumbers.has(String(bi).toLowerCase()) && currentBedCount < targetCap) {
                try {
                  await hostelApi.createBed({
                    roomId: Number(existingRoom.id),
                    bedNumber: bedNum,
                    bedStatus: "Available",
                    status: "Active",
                  }, { skipErrorLog: true });
                  existingBedNumbers.add(String(bedNum || "").toLowerCase());
                  currentBedCount++;
                } catch (_) { /* Intentionally ignored. */ }
              }
            }
            continue;
          }

          const payload = {
            hostelId: Number(hostelId),
            roomTypeId: targetRoomTypeId,
            floorLevel: toApiFloorLevel(roomData.floor, 1),
            roomNumber: rNum,
            status: roomData.status || "Active",
            acType: targetAc,
            bedCapacity: targetCap,
          };

          try {
            const roomRes = await hostelApi.createRoom(payload, { skipErrorLog: true });
            const newRoomId = roomRes?.data?.data?.roomId ?? roomRes?.data?.roomId ?? roomRes?.data?.data?.id ?? roomRes?.data?.id;
            if (newRoomId) {
              const currentDbBeds = beds.filter((b) => Number(b.roomId) === Number(newRoomId));
              let currentBedCount = currentDbBeds.length;
              const existingBedNumbers = new Set(
                currentDbBeds.map((b) => String(b.bedNumber || "").trim().toLowerCase())
              );
              const cap = Math.max(1, targetCap);
              for (let bi = 1; bi <= cap; bi++) {
                const bedNum = `BED-${bi}`;
                if (!existingBedNumbers.has(bedNum.toLowerCase()) && !existingBedNumbers.has(String(bi).toLowerCase()) && currentBedCount < cap) {
                  try {
                    await hostelApi.createBed({
                      roomId: Number(newRoomId),
                      bedNumber: bedNum,
                      bedStatus: "Available",
                      status: "Active",
                    }, { skipErrorLog: true });
                    existingBedNumbers.add(String(bedNum || "").toLowerCase());
                    currentBedCount++;
                  } catch (_) { /* Intentionally ignored. */ }
                }
              }
            }
            createdCount++;
          } catch (createErr) {
            const errMsg = getApiErrorMessage(createErr);
            if (errMsg && errMsg.toLowerCase().includes("already exist")) {
              duplicateCount++;
            }
          }
        }

        // Also update any other rooms on this floor that were customized in roomAcMap or roomCapMap
        const extraRoomKeys = new Set([
          ...Object.keys(roomData.roomAcMap || {}),
          ...Object.keys(roomData.roomCapMap || {}),
        ]);
        for (const rNum of extraRoomKeys) {
          if (roomNumbers.includes(rNum)) continue;
          const cleanTarget = String(rNum).replace(/^Room\s*#?\s*/i, "").trim().toLowerCase();
          const targetNum = parseInt(cleanTarget, 10);
          const er = rooms.find((r) => {
            const matchesBlock =
              (r.hostelId && Number(r.hostelId) === Number(hostelId)) ||
              (blk?.code && r.block && String(r.block).trim().toLowerCase() === String(blk.code).trim().toLowerCase()) ||
              (blk?.name && r.blockName && String(r.blockName).trim().toLowerCase() === String(blk.name).trim().toLowerCase());
            if (!matchesBlock) return false;
            if (roomData.floor && !isFloorMatch(r.floor, roomData.floor)) return false;
            const rClean = String(r.roomNo || r.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim().toLowerCase();
            return rClean === cleanTarget;
          });
          const targetAc = roomData.roomAcMap?.[rNum] || er?.acType || "Non-AC";
          const targetCap = Number(roomData.roomCapMap?.[rNum] || er?.capacity || er?.bedCapacity || 2);
          if (er && (er.acType !== targetAc || Number(er.capacity) !== targetCap)) {
            let rCat = (roomData.roomCatMap?.[rNum] && categories.find((c) => String(c.id) === String(roomData.roomCatMap[rNum]))) ||
              resolveCategoryForRoom(categories, targetAc, targetCap);
            if (!rCat?.id) {
              const ensured = await ensureHostelRoomType({ acType: targetAc, capacity: targetCap });
              if (ensured?.cat) rCat = ensured.cat;
            }
            try {
              await hostelApi.updateRoom(er.id, {
                hostelId: Number(hostelId),
                roomTypeId: Number(rCat?.id || er.roomTypeId || roomTypeId || 0),
                floorLevel: toApiFloorLevel(er.floor || roomData.floor, 1),
                roomNumber: er.roomNo || er.roomNumber || rNum,
                status: er.status || "Active",
                acType: targetAc,
                bedCapacity: targetCap,
              }, { skipErrorLog: true });
              updatedCount++;
            } catch (_) { /* Intentionally ignored. */ }

            const currentDbBeds = beds.filter((b) => Number(b.roomId) === Number(er.id));
            let currentBedCount = currentDbBeds.length;
            const existingBedNumbers = new Set(
              currentDbBeds.map((b) => String(b.bedNumber || "").trim().toLowerCase())
            );
            for (let bi = 1; bi <= targetCap; bi++) {
              const bedNum = `BED-${bi}`;
              if (!existingBedNumbers.has(bedNum.toLowerCase()) && !existingBedNumbers.has(String(bi).toLowerCase()) && currentBedCount < targetCap) {
                try {
                  await hostelApi.createBed({
                    roomId: Number(er.id),
                    bedNumber: bedNum,
                    bedStatus: "Available",
                    status: "Active",
                  }, { skipErrorLog: true });
                  existingBedNumbers.add(String(bedNum || "").toLowerCase());
                  currentBedCount++;
                } catch (_) { /* Intentionally ignored. */ }
              }
            }
          }
        }

        if (createdCount > 0 || updatedCount > 0) {
          const msgParts = [];
          if (createdCount > 0) msgParts.push(`added ${createdCount} room(s)`);
          if (updatedCount > 0) msgParts.push(`updated ${updatedCount} room(s)`);
          showToast(`Successfully ${msgParts.join(" and ")} on ${roomData.floor}!`);
          setSearchQuery("");
          setFilterHostelRooms("all");
          setFilterFloor("all");
          setFilterCategory("all");
          setFilterAcType("all");
          setRoomsCurrentPage(1);
        } else if (duplicateCount > 0) {
          showToast(`Room number already exists in ${blk?.name || "this hostel block"}.`, "warning");
          return;
        } else {
          showToast("Room configurations saved.", "success");
        }
      }

      await Promise.allSettled([
        refreshFeeConfigs(),
        refreshCategories(),
        refreshRooms(),
        refreshBeds(),
        refreshBlocks(),
        refreshAllocations(),
        refreshBackendFeeAccounts(),
        refreshDashboard(),
      ]);
      try {
        window.dispatchEvent(new CustomEvent("cms:student-fees-updated"));
      } catch { /* Intentionally ignored. */ }
      closeModal();
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    } finally {
      isSavingRoomRef.current = false;
    }
  };

  const handleDeleteRoom = (room) => {
    const roomBeds = beds.filter((b) => Number(b.roomId) === Number(room.id));
    const isOccupied = roomBeds.some((b) => (b.bedStatus || "").toLowerCase() === "occupied") ||
      allocations.some((a) => (a.status || "").toLowerCase() === "active" && Number(a.roomId) === Number(room.id));
    if (isOccupied) {
      showToast(`Room #${room.roomNo} has active resident allocations or occupied beds and cannot be deleted.`, "danger");
      return;
    }
    setConfirmDialog({
      isOpen: true,
      title: "Delete Room",
      message: `Delete Room ${room.roomNo} in block ${room.blockName || room.block}?`,
      danger: true,
      confirmLabel: "Delete",
      onConfirm: async () => {
        try {
          await hostelApi.deleteRoom(room.id, { skipErrorLog: true });
          await refreshRooms();
          await refreshBeds();
          await refreshCategories();
          await refreshBlocks();
          await refreshDashboard();
          setRoomsCurrentPage(1);
          closeConfirm();
          showToast(`Room ${room.roomNo} deleted.`);
        } catch (err) {
          showToast(getApiErrorMessage(err), "danger");
        }
      },
    });
  };

  // ── Warden CRUD ─────────────────────────────────────────────────────
  const handleSaveWarden = async (wardenData) => {
    if (isSavingWardenRef.current) return;
    isSavingWardenRef.current = true;
    try {
      const staffId = Number(wardenData.staffId);
      if (!staffId || isNaN(staffId) || staffId <= 0) {
        showToast("Please select a valid hostel warden.", "warning");
        return;
      }

      // Collect target hostel block IDs (supports single or multiple hostels)
      let targetHostelIds = Array.isArray(wardenData.selectedHostelIds) && wardenData.selectedHostelIds.length > 0
        ? wardenData.selectedHostelIds.map(Number)
        : [];

      if (targetHostelIds.length === 0 && (wardenData.hostelId || wardenData.assignedHostels)) {
        const blk = blocks.find((b) =>
          String(b.id) === String(wardenData.hostelId) || b.name === wardenData.assignedHostels || b.code === wardenData.assignedHostels
        );
        if (blk?.id) targetHostelIds = [Number(blk.id)];
        else if (wardenData.hostelId) targetHostelIds = [Number(wardenData.hostelId)];
      }

      if (targetHostelIds.length === 0) {
        showToast("Please select at least one hostel block.", "warning");
        return;
      }

      const assignmentDate = wardenData.assignmentDate
        ? (wardenData.assignmentDate.includes("T") ? wardenData.assignmentDate : `${wardenData.assignmentDate}T00:00:00`)
        : new Date().toISOString();

      let savedBlocksCount = 0;
      for (const hostelId of targetHostelIds) {
        const existingBlockWarden = wardens.find(
          (w) => (w.status || "").toLowerCase() === "active" && Number(w.hostelId) === Number(hostelId)
        );

        // If this warden is already the active warden for this block, keep it active
        if (existingBlockWarden && Number(existingBlockWarden.staffId) === Number(staffId)) {
          savedBlocksCount++;
          continue;
        }

        const blk = blocks.find((b) => Number(b.id) === Number(hostelId));
        const blkName = blk?.name || wardenData.assignedHostels || `Hostel Block #${hostelId}`;
        const staffMember = (candidateStaff || []).find((s) => Number(s.staffId || s.id) === Number(staffId));
        const wName = wardenData.name || wardenData.wardenName || staffMember?.name || staffMember?.fullName || "";
        const empId = wardenData.empId || wardenData.employeeId || staffMember?.empId || staffMember?.employeeId || "";
        const phone = wardenData.phone || wardenData.mobileNumber || staffMember?.phone || staffMember?.mobileNumber || "";
        const email = wardenData.email || staffMember?.email || "";
        const designation = wardenData.designation || staffMember?.designation || "";

        const payload = {
          staffId,
          hostelId,
          assignmentDate,
          status: wardenData.status || "Active",
          wardenName: wName,
          name: wName,
          employeeId: empId,
          empId,
          phone,
          mobileNumber: phone,
          email,
          designation,
          hostelName: blkName,
          blockName: blkName,
          assignedHostels: blkName,
        };

        if (existingBlockWarden?.id) {
          // Block already has a warden: reassign to this warden
          await hostelApi.updateWarden(existingBlockWarden.id, payload, { skipErrorLog: true });
        } else {
          // New assignment for this block
          await hostelApi.createWarden(payload, { skipErrorLog: true });
        }
        savedBlocksCount++;
      }

      const assignedBlockNames = targetHostelIds
        .map((hId) => blocks.find((b) => Number(b.id) === Number(hId))?.name || `Block #${hId}`)
        .join(", ");

      showToast(`Warden ${wardenData.name} successfully assigned to ${assignedBlockNames}!`);
      await refreshWardens();
      await refreshBlocks();
      await refreshDashboard();
      closeModal();
      (async () => {
        try { await refreshWardens(); } catch (_) { /* Intentionally ignored. */ }
        try { await refreshBlocks(); } catch (_) { /* Intentionally ignored. */ }
        try { await refreshDashboard(); } catch (_) { /* Intentionally ignored. */ }
      })();
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    } finally {
      isSavingWardenRef.current = false;
    }
  };

  const handleDeleteWarden = (warden) => {
    setConfirmDialog({
      isOpen: true,
      title: "Remove Warden Assignment",
      message: `Remove warden ${warden.name} (${warden.empId})?`,
      danger: true,
      confirmLabel: "Remove",
      onConfirm: async () => {
        try {
          await hostelApi.deleteWarden(warden.id, { skipErrorLog: true });
          await refreshWardens();
          await refreshBlocks();
          await refreshDashboard();
          closeConfirm();
          showToast(`Warden ${warden.name} removed.`);
        } catch (err) {
          showToast(getApiErrorMessage(err), "danger");
        }
      },
    });
  };

  // ── Student Allocation CRUD ─────────────────────────────────────────
  const handleSaveAllocation = async (allocData) => {
    if (isSavingAllocRef.current) return;
    isSavingAllocRef.current = true;
    try {
      const studentId = Number(allocData.studentId);
      if (!studentId || isNaN(studentId) || studentId <= 0) {
        showToast("Please select a registered, enrolled student from the dropdown list.", "warning");
        return;
      }

      // Check active allocation for this student
      const existingAlloc = allocations.find(
        (a) => isActiveAllocationStatus(a.status) && (
          (studentId && Number(a.studentId) === Number(studentId)) ||
          (allocData.admissionNo && String(a.admissionNo).trim().toLowerCase() === String(allocData.admissionNo).trim().toLowerCase())
        )
      );

      const isEditing = modal.mode === "edit" || Boolean(allocData.id && allocations.some((a) => Number(a.id) === Number(allocData.id)));
      const editingTargetId = isEditing ? (allocData.id || existingAlloc?.id) : existingAlloc?.id;
      const prevBedId = Number(allocData.prevBedId || existingAlloc?.bedId || modal.data?.bedId || 0) || null;

      const blk = blocks.find((b) => b.name === allocData.blockName || b.code === allocData.blockCode || String(b.id) === String(allocData.hostelId));
      const hostelId = Number(allocData.hostelId) || (blk ? Number(blk.id) : Number(blocks[0]?.id));
      if (!hostelId || isNaN(hostelId) || hostelId <= 0) {
        showToast("Please select a valid hostel block.", "warning");
        return;
      }

      const rm =
        rooms.find((r) => String(r.hostelId) === String(hostelId) && allocData.roomId && String(r.id) === String(allocData.roomId)) ||
        rooms.find((r) => String(r.hostelId) === String(hostelId) && (r.roomNo === allocData.room || `Room #${r.roomNo}` === allocData.room || cleanRoomNumber(r.roomNo) === cleanRoomNumber(allocData.room))) ||
        rooms.find((r) => (allocData.roomId && String(r.id) === String(allocData.roomId)) || r.roomNo === allocData.room || `Room #${r.roomNo}` === allocData.room);
      const roomId = rm ? Number(rm.id) : (Number(allocData.roomId) || Number(rooms[0]?.id));
      if (!roomId || isNaN(roomId) || roomId <= 0) {
        showToast("Please select a valid room.", "warning");
        return;
      }

      // Resolve actual database bed ID strictly belonging to this specific roomId
      const cleanBed = (s) => String(s || "").replace(/[^0-9a-zA-Z]/g, "").toLowerCase();
      let roomBedsInDb = [
        ...beds.filter((b) => Number(b.roomId) === Number(roomId)),
        ...(Array.isArray(rm?.beds)
          ? rm.beds
              .filter((b) => !b.roomId || Number(b.roomId) === Number(roomId))
              .map((b) => ({ ...b, id: b.id ?? b.bedId, roomId: b.roomId ?? roomId }))
          : []),
      ];
      let actualBedId = null;

      // 1. Direct ID match ONLY if that bed belongs to the selected roomId
      if (allocData.bedId && !isNaN(Number(allocData.bedId)) && Number(allocData.bedId) > 0) {
        const bedMatch = roomBedsInDb.find((b) => Number(b.id) === Number(allocData.bedId));
        if (bedMatch) actualBedId = Number(bedMatch.id);
      }

      // 2. Room + BedNumber match (normalized: "bed1", "bed-1", "bed 1")
      if (!actualBedId && allocData.bed) {
        const targetBedNorm = cleanBed(allocData.bed);
        const matchingBed = roomBedsInDb.find(
          (b) => cleanBed(b.bedNumber) === targetBedNorm || String(b.id) === String(allocData.bed)
        );
        if (matchingBed) actualBedId = Number(matchingBed.id);
      }

      // 2b. Refresh beds from backend if local state was stale for this roomId
      if (!actualBedId) {
        try {
          const freshRes = await hostelApi.getBeds(curCampusId ? { campusId: curCampusId } : undefined);
          const freshForRoom = extractCollection(freshRes?.data)
            .map(mapBed)
            .filter((b) => Number(b.roomId) === Number(roomId));
          if (freshForRoom.length > 0) {
            roomBedsInDb = freshForRoom;
            const targetBedNorm = cleanBed(allocData.bed);
            const matchedFresh =
              (allocData.bedId && freshForRoom.find((b) => Number(b.id) === Number(allocData.bedId))) ||
              (targetBedNorm && freshForRoom.find((b) => cleanBed(b.bedNumber) === targetBedNorm)) ||
              null;
            if (matchedFresh) actualBedId = Number(matchedFresh.id);
          }
        } catch (_) { /* Intentionally ignored. */ }
      }

      // 3. Fallback to available beds in this room in DB
      if (!actualBedId && roomBedsInDb.length > 0) {
        const availableRoomBed = roomBedsInDb.find((b) => (b.bedStatus || "").toLowerCase() === "available");
        actualBedId = availableRoomBed ? Number(availableRoomBed.id) : Number(roomBedsInDb[0].id);
      }

      // 4. If room has fewer beds than capacity, only then attempt to auto-create
      const roomObj = rooms.find((r) => Number(r.id) === Number(roomId));
      const roomCap = Number(roomObj?.capacity || 1);
      if ((!actualBedId || isNaN(actualBedId) || actualBedId <= 0) && roomId > 0) {
        if (roomBedsInDb.length < roomCap) {
          const bedNumber = allocData.bed ? (allocData.bed.toUpperCase().startsWith("BED") ? allocData.bed : `BED-${allocData.bed}`) : `BED-${roomBedsInDb.length + 1}`;
          try {
            const bedRes = await hostelApi.createBed({
              roomId: Number(roomId),
              bedNumber,
              bedStatus: "Available",
              status: "Active",
            }, { skipErrorLog: true });
            const createdBedId = bedRes?.data?.data?.bedId ?? bedRes?.data?.data?.id ?? bedRes?.data?.bedId ?? bedRes?.data?.id;
            if (createdBedId) {
              actualBedId = Number(createdBedId);
              await refreshBeds();
            }
          } catch (_) { /* Intentionally ignored. */ }
        } else if (roomBedsInDb.length > 0) {
          actualBedId = Number(roomBedsInDb[0].id);
        }
      }

      if (!actualBedId || isNaN(actualBedId) || actualBedId <= 0) {
        showToast("Please select a valid registered bed for this room.", "warning");
        return;
      }

      // Prevent two students from occupying the same bed
      const isKeepingSameBed = Boolean(prevBedId && Number(prevBedId) === Number(actualBedId));
      const conflictingAlloc = allocations.find(
        (a) =>
          isActiveAllocationStatus(a.status) &&
          Number(a.id) !== Number(editingTargetId) &&
          Number(a.studentId) !== Number(studentId) &&
          Number(a.bedId) === Number(actualBedId)
      );
      const selectedBedObj = beds.find((b) => Number(b.id) === Number(actualBedId));
      if (conflictingAlloc || (selectedBedObj && (selectedBedObj.bedStatus || "").toLowerCase() === "occupied" && !isKeepingSameBed)) {
        showToast("The selected bed is already occupied by another student. Please choose an available bed.", "warning");
        return;
      }

      const warden = wardens.find((w) => String(w.hostelId) === String(hostelId) && (w.status || "").toLowerCase() === "active")
        || wardens.find((w) => String(w.hostelId) === String(hostelId));
      let wardenAssignmentId = warden?.id ? Number(warden.id) : null;
      if (!wardenAssignmentId && allocData.wardenAssignmentId) {
        const matchingWarden = wardens.find((w) => String(w.id) === String(allocData.wardenAssignmentId) && String(w.hostelId) === String(hostelId));
        if (matchingWarden) wardenAssignmentId = Number(matchingWarden.id);
      }

      const joinDateObj = allocData.joinDate ? new Date(allocData.joinDate) : new Date();
      const joiningDate = !isNaN(joinDateObj.getTime()) ? joinDateObj.toISOString() : new Date().toISOString();

      const sharingFeeInfo = resolveHostelSharingFee({
        room: rm,
        hostelId,
        roomTypeId: rm?.roomTypeId,
        feeConfigList: feeConfigs,
        categoryList: allCategories.length ? allCategories : categories,
        roomList: rooms,
        bedList: beds,
      });

      const hasFormFeeFlag = Object.prototype.hasOwnProperty.call(allocData, "feeOverridden");
      const shouldUseAutoDefault = hasFormFeeFlag
        ? !allocData.feeOverridden || Boolean(allocData.useAutoDefault)
        : !existingAlloc?.isFeeOverridden;
      const effectiveCustomFee = !shouldUseAutoDefault
        ? (hasFormFeeFlag ? allocData.customMonthlyFee : existingAlloc?.customMonthlyFee)
        : null;
      const effectiveRemarks = buildAllocationRemarksWithFee({
        existingRemarks: allocData.remarks ?? existingAlloc?.remarks ?? "",
        sharingType: sharingFeeInfo.sharingType,
        autoFee: sharingFeeInfo.monthlyFee,
        customMonthlyFee: effectiveCustomFee,
        useAutoDefault: shouldUseAutoDefault,
      });
      const appliedMonthlyFee =
        !shouldUseAutoDefault &&
        effectiveCustomFee !== null &&
        effectiveCustomFee !== undefined &&
        Number.isFinite(Number(effectiveCustomFee))
          ? Number(effectiveCustomFee)
          : sharingFeeInfo.monthlyFee;

      const payload = {
        studentId: Number(studentId),
        hostelId: Number(hostelId),
        roomId: Number(roomId),
        bedId: Number(actualBedId),
        ...(wardenAssignmentId && Number(wardenAssignmentId) > 0 ? { wardenAssignmentId: Number(wardenAssignmentId) } : {}),
        joiningDate,
        status: allocData.status || "Active",
        remarks: effectiveRemarks,
      };

      const feeSummarySuffix =
        appliedMonthlyFee > 0
          ? ` (${sharingFeeInfo.sharingType}: ₹${appliedMonthlyFee.toLocaleString()}/mo${!shouldUseAutoDefault ? " Custom" : ""})`
          : ` (${sharingFeeInfo.sharingType})`;

      if (isEditing) {
        const updateId = allocData.id || existingAlloc?.id;
        await hostelApi.updateStudentAllocation(updateId, payload, { skipErrorLog: true });
        showToast(`Allocation for ${allocData.studentName} updated${feeSummarySuffix}.`);
      } else if (existingAlloc?.id) {
        // Reallocate student to selected room & bed via update to prevent duplicate active allocation
        await hostelApi.updateStudentAllocation(existingAlloc.id, payload, { skipErrorLog: true });
        showToast(`Room & Bed reallocated for ${allocData.studentName}${feeSummarySuffix}.`);
      } else {
        await hostelApi.createStudentAllocation(payload, { skipErrorLog: true });
        showToast(`Room & Bed allocated to ${allocData.studentName}${feeSummarySuffix}.`);
      }

      // Verify old bed is released & new bed is marked occupied in DB if allocation bed changed
      if (prevBedId && Number(prevBedId) !== Number(actualBedId)) {
        try {
          const freshBedsRes = await hostelApi.getBeds(curCampusId ? { campusId: curCampusId } : undefined);
          const freshBeds = extractCollection(freshBedsRes?.data).map(mapBed);
          const oldBed = freshBeds.find((b) => Number(b.id) === Number(prevBedId));
          const otherStudentOnOldBed = allocations.some(
            (a) =>
              isActiveAllocationStatus(a.status) &&
              Number(a.id) !== Number(editingTargetId) &&
              Number(a.bedId) === Number(prevBedId)
          );
          if (oldBed && !otherStudentOnOldBed && String(oldBed.bedStatus || "").toLowerCase() !== "available") {
            await hostelApi.updateBed(
              prevBedId,
              {
                roomId: Number(oldBed.roomId),
                bedNumber: oldBed.bedNumber || "BED-1",
                bedStatus: "Available",
                status: oldBed.status || "Active",
              },
              { skipErrorLog: true }
            ).catch(() => {});
          }
          const newBed = freshBeds.find((b) => Number(b.id) === Number(actualBedId));
          if (newBed && String(newBed.bedStatus || "").toLowerCase() !== "occupied") {
            await hostelApi.updateBed(
              actualBedId,
              {
                roomId: Number(newBed.roomId || roomId),
                bedNumber: newBed.bedNumber || "BED-1",
                bedStatus: "Occupied",
                status: newBed.status || "Active",
              },
              { skipErrorLog: true }
            ).catch(() => {});
          }
        } catch (_) { /* Non-fatal if backend already synchronized bed statuses */ }
      }

      // Immediately refresh backend allocations, beds, rooms, fee configs, and student report BEFORE closing
      await Promise.allSettled([
        refreshAllocations(),
        refreshBeds(),
        refreshRooms(),
        refreshBlocks(),
        refreshFeeConfigs(),
        refreshDashboard(),
        refreshBackendFeeAccounts(),
        hostelApi
          .getStudentsReport(curCampusId ? { campusId: curCampusId } : undefined, { skipErrorLog: true })
          .then((stuRes) => {
            if (stuRes?.data) {
              setBackendReports((prev) => ({ ...prev, students: extractCollection(stuRes.data) }));
            }
          })
          .catch(() => null),
      ]);
      try {
        window.dispatchEvent(new CustomEvent("cms:student-fees-updated"));
      } catch { /* Intentionally ignored. */ }
      closeModal();
    } catch (err) {
      const apiMsg = getApiErrorMessage(err);
      if (apiMsg && apiMsg.toLowerCase().includes("student not found")) {
        showToast("Student not found in master database. This applicant is not yet enrolled into the Student Master table.", "danger");
      } else {
        showToast(apiMsg || "Failed to save allocation.", "danger");
      }
    } finally {
      isSavingAllocRef.current = false;
    }
  };

  const handleVacateAllocation = async (alloc, reason) => {
    try {
      const allocId = alloc.id || alloc.allocationId;
      try {
        await hostelApi.vacateStudentAllocation(allocId, { reason: reason || "Vacated bed" }, { skipErrorLog: true });
      } catch (_) {
        await hostelApi.deleteStudentAllocation(allocId, { skipErrorLog: true });
      }
      closeModal();
      showToast(`Bed vacated for ${alloc.studentName}.`);
      await Promise.allSettled([
        refreshAllocations(),
        refreshBeds(),
        refreshRooms(),
        refreshBlocks(),
        refreshDashboard(),
      ]);
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    }
  };

  // ── Outpass CRUD ────────────────────────────────────────────────────
  const handleSaveOutpass = async (outData) => {
    try {
      const alloc = allocations.find(
        (a) =>
          a.admissionNo === outData.admissionNo ||
          a.studentName === outData.studentName ||
          String(a.studentId) === String(outData.studentId)
      );
      const blk = blocks.find((b) => b.name === outData.blockName || b.code === outData.blockCode || String(b.id) === String(outData.hostelId));
      const rm = rooms.find((r) => r.roomNo === outData.roomNo || r.roomNo === outData.roomNumber || String(r.id) === String(outData.roomId));
      const hostelId = Number(outData.hostelId || alloc?.hostelId || blk?.id || blocks[0]?.id);
      const roomId = Number(outData.roomId || alloc?.roomId || rm?.id || rooms[0]?.id);
      const bedId = Number(outData.bedId || alloc?.bedId);
      const studentId = Number(outData.studentId || alloc?.studentId);
      const wardenAssignmentId = outData.wardenAssignmentId ? Number(outData.wardenAssignmentId) : (alloc?.wardenAssignmentId ? Number(alloc.wardenAssignmentId) : null);

      if (!hostelId || isNaN(hostelId) || hostelId <= 0 || !roomId || isNaN(roomId) || roomId <= 0) {
        showToast("Unable to resolve student's hostel block or room.", "warning");
        return;
      }

      if (!studentId || isNaN(studentId) || studentId <= 0) {
        showToast("Please select an active resident student for outpass.", "warning");
        return;
      }

      if (!bedId || isNaN(bedId) || bedId <= 0) {
        showToast("Active bed assignment could not be found for this student.", "warning");
        return;
      }

      const formatLocalIso = (val, fallbackOffsetMs = 0) => {
        if (!val) {
          const d = new Date(Date.now() + fallbackOffsetMs);
          const pad = (n) => String(n).padStart(2, "0");
          return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
        }
        if (typeof val === "string") {
          const match = val.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?/);
          if (match) {
            return `${match[1]}T${match[2]}:${match[3] || "00"}`;
          }
        }
        const d = new Date(val);
        if (!isNaN(d.getTime())) {
          const pad = (n) => String(n).padStart(2, "0");
          return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
        }
        const fallback = new Date(Date.now() + fallbackOffsetMs);
        const pad = (n) => String(n).padStart(2, "0");
        return `${fallback.getFullYear()}-${pad(fallback.getMonth() + 1)}-${pad(fallback.getDate())}T${pad(fallback.getHours())}:${pad(fallback.getMinutes())}:00`;
      };

      const fromIso = formatLocalIso(outData.departureDate || outData.outDate || outData.fromDateTime, 0);
      let toIso = formatLocalIso(outData.returnDate || outData.toDateTime, 14400000);

      // Guard: Ensure toDateTime is strictly greater than fromDateTime
      if (new Date(toIso).getTime() <= new Date(fromIso).getTime()) {
        showToast("To date and time must be greater than From date and time.", "warning");
        return;
      }

      let reqType = "Outpass";
      const rawType = (outData.requestType || outData.outpassType || "").toLowerCase();
      if (rawType.includes("leave") || rawType.includes("home") || rawType.includes("emergency")) {
        reqType = "Leave";
      } else {
        reqType = "Outpass";
      }

      // Check for existing active (Pending or Approved) request for this student on the same date
      const newStartDay = fromIso.split("T")[0];
      const newEndDay = toIso.split("T")[0] || newStartDay;
      const sFullName = outData.studentName || alloc?.studentName || "Student";

      const existingActive = outpasses.find((op) => {
        const isSame =
          (studentId && Number(op.studentId) === Number(studentId)) ||
          (outData.admissionNo && op.admissionNo && String(op.admissionNo).trim().toLowerCase() === String(outData.admissionNo).trim().toLowerCase()) ||
          (outData.studentName && op.studentName && String(op.studentName).trim().toLowerCase() === String(outData.studentName).trim().toLowerCase());
        if (!isSame) return false;

        const st = String(op.approvalStatus || op.status || "").toLowerCase();
        const isActive = st === "pending" || st === "approved" || st === "active";
        if (!isActive) return false;

        const opStart = String(op.departureDate || op.outDate || op.fromDateTime || "").split("T")[0];
        const opEnd = String(op.returnDate || op.toDateTime || opStart).split("T")[0] || opStart;
        if (!opStart) return false;

        return newStartDay <= opEnd && newEndDay >= opStart;
      });

      if (existingActive) {
        showToast(
          `${sFullName} already has an active (${existingActive.approvalStatus || existingActive.status || "Approved"}) request for ${newStartDay}. Cannot apply multiple requests on the same date.`,
          "warning"
        );
        return;
      }

      const payload = {
        studentId,
        studentName: outData.studentName || alloc?.studentName || "",
        admissionNo: outData.admissionNo || alloc?.admissionNo || "",
        hostelId,
        hostelName: outData.blockName || alloc?.blockName || blk?.name || "",
        blockName: outData.blockName || alloc?.blockName || blk?.name || "",
        roomId,
        roomNo: cleanRoomNumber(outData.roomNo || outData.roomNumber || alloc?.roomNumber || alloc?.room || rm?.roomNo) || "",
        roomNumber: cleanRoomNumber(outData.roomNumber || outData.roomNo || alloc?.roomNumber || alloc?.room || rm?.roomNo) || "",
        bedId,
        wardenAssignmentId,
        requestType: reqType,
        outpassType: outData.outpassType || outData.requestType || reqType,
        fromDateTime: fromIso,
        toDateTime: toIso,
        reason: outData.reason?.trim() || "",
        destination: outData.destination?.trim() || "",
      };

      await hostelApi.createOutpassLeave(payload, { skipErrorLog: true });
      closeModal();
      showToast(`Outpass/Leave request submitted for ${payload.studentName}.`);
      (async () => {
        try { await refreshOutpasses(); } catch (_) { /* Intentionally ignored. */ }
      })();
    } catch (err) {
      const errMsg = getApiErrorMessage(err);
      showToast(errMsg || "Failed to submit outpass request.", "danger");
    }
  };

  const handleUpdateOutpassStatus = async (outpassId, newStatus) => {
    try {
      let apiStatus = "Pending";
      const s = (newStatus || "").toLowerCase();
      if (s.includes("approve")) apiStatus = "Approved";
      else if (s.includes("reject")) apiStatus = "Rejected";

      // Optimistic update of outpasses table
      setOutpasses((prev) =>
        prev.map((op) =>
          Number(op.id) === Number(outpassId) || String(op.id) === String(outpassId)
            ? { ...op, status: apiStatus, approvalStatus: apiStatus }
            : op
        )
      );

      await hostelApi.approveOutpassLeave(outpassId, {
        approvalStatus: apiStatus,
        approvalRemarks: `Warden status update: ${apiStatus}`,
      }, { skipErrorLog: true });
      await refreshOutpasses();
      showToast(`Outpass marked as ${apiStatus}.`);
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    }
  };

  const handleDeleteOutpass = async (outpass) => {
    try {
      await hostelApi.deleteOutpassLeave(outpass.id, { skipErrorLog: true });
      await refreshOutpasses();
      showToast("Outpass record removed.");
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    }
  };

  // ── Transfer CRUD (Screenshots 1, 2, 3) ──────────────────────────────
  const handleUpdateTransferStatus = async (requestId, newStatus) => {
    try {
      let apiStatus = "Pending";
      const s = (newStatus || "").toLowerCase();
      if (s.includes("approve")) apiStatus = "Approved";
      else if (s.includes("reject")) apiStatus = "Rejected";

      const matchedTr = transfers.find((t) => Number(t.id) === Number(requestId) || String(t.id) === String(requestId));
      const isVacate = matchedTr?.actionType === "Bed Vacate" || matchedTr?.requestType === "Vacate";

      // Optimistic update of transfers table
      setTransfers((prev) =>
        prev.map((tr) =>
          Number(tr.id) === Number(requestId) || String(tr.id) === String(requestId)
            ? { ...tr, status: apiStatus === "Approved" ? "Completed" : apiStatus, approvalStatus: apiStatus }
            : tr
        )
      );

      await hostelApi.approveTransferVacate(
        requestId,
        {
          approvalStatus: apiStatus,
          approvalRemarks: `Warden status update: ${apiStatus}`,
        },
        { skipErrorLog: true }
      );

      if (apiStatus === "Approved") {
        try {
          await hostelApi.completeTransferVacate(requestId, { skipErrorLog: true });
        } catch (_) { /* Intentionally ignored. */ }
      }

      await Promise.allSettled([
        refreshTransfers(),
        refreshAllocations(),
        refreshBeds(),
        refreshRooms(),
        refreshBlocks(),
        refreshDashboard(),
      ]);
      showToast(`Transfer/vacate request marked as ${apiStatus}.`);
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    }
  };

  const handleDeleteTransfer = async (tr) => {
    try {
      const id = typeof tr === "object" ? tr?.id : tr;
      const sName = typeof tr === "object" ? tr?.studentName : "student";
      await hostelApi.deleteTransferVacate(id, { skipErrorLog: true });
      await refreshTransfers();
      showToast(`Transfer record for ${sName || "student"} removed.`);
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    }
  };

  const handleSaveTransfer = async (transData) => {
    try {
      const isVacate = transData.actionType === "Bed Vacate";
      const fromBlk = blocks.find((b) => b.name === transData.currentBlock || String(b.id) === String(transData.fromHostelId));
      const toBlk = blocks.find((b) => b.name === transData.destinationBlock || String(b.id) === String(transData.toHostelId));
      const alloc = allocations.find(
        (a) =>
          (transData.allocationId && Number(a.id || a.allocationId) === Number(transData.allocationId)) ||
          (transData.studentId && Number(a.studentId) === Number(transData.studentId)) ||
          a.admissionNo === transData.admissionNo ||
          a.studentName === transData.studentName
      );

      const payload = {
        allocationId: transData.allocationId || alloc?.id,
        studentId: transData.studentId || alloc?.studentId,
        studentName: transData.studentName || alloc?.studentName || "",
        admissionNo: transData.admissionNo || alloc?.admissionNo || "",
        requestType: isVacate ? "Vacate" : "Transfer",
        actionType: transData.actionType || (isVacate ? "Bed Vacate" : "Room Transfer"),
        fromHostelId: transData.fromHostelId || fromBlk?.id,
        fromHostelName: transData.currentBlock || alloc?.blockName || fromBlk?.name,
        currentBlock: transData.currentBlock || alloc?.blockName || fromBlk?.name,
        fromRoomId: transData.fromRoomId || alloc?.roomId,
        fromRoomNumber: transData.currentRoom || alloc?.roomNumber || alloc?.room,
        currentRoom: transData.currentRoom || alloc?.roomNumber || alloc?.room,
        fromBedId: transData.fromBedId || alloc?.bedId,
        toHostelId: isVacate ? null : (transData.toHostelId || toBlk?.id),
        toHostelName: isVacate ? null : (transData.destinationBlock || toBlk?.name),
        toRoomId: isVacate ? null : transData.toRoomId,
        toRoomNumber: isVacate ? null : transData.destinationRoom,
        toBedId: isVacate ? null : transData.toBedId,
        toBedNumber: isVacate ? null : transData.destinationBed,
        requestDate: new Date().toISOString(),
        effectiveDate: new Date(Date.now() + 86400000).toISOString(),
        reason: transData.reason || (isVacate ? "Student vacating bed" : "Student room transfer"),
        refundAmount: isVacate ? (transData.refundAmount ?? 0) : null,
        autoApprove: true,
        approvalStatus: "Approved",
      };

      const res = await hostelApi.createTransferVacate(payload, { skipErrorLog: true });
      const createdData = res?.data?.data || res?.data;
      const createdId = createdData?.requestId || createdData?.id;

      if (createdId && (!createdData?.approvalStatus || createdData.approvalStatus === "Pending")) {
        try {
          await hostelApi.approveTransferVacate(
            createdId,
            {
              approvalStatus: "Approved",
              approvalRemarks: isVacate ? "Vacate approved and bed released" : "Transfer approved and new bed assigned",
            },
            { skipErrorLog: true }
          );
          await hostelApi.completeTransferVacate(createdId, { skipErrorLog: true });
        } catch (_) { /* Intentionally ignored if already completed by server */ }
      }

      const destRoomMatch = !isVacate
        ? rooms.find(
            (r) =>
              (transData.toRoomId && Number(r.id) === Number(transData.toRoomId)) ||
              (transData.destinationRoom &&
                cleanRoomNumber(r.roomNo) === cleanRoomNumber(transData.destinationRoom))
          )
        : null;
      const destSharingInfo = !isVacate && destRoomMatch
        ? resolveHostelSharingFee({
            room: destRoomMatch,
            hostelId: destRoomMatch.hostelId || transData.toHostelId || toBlk?.id,
            roomTypeId: destRoomMatch.roomTypeId,
            feeConfigList: feeConfigs,
            categoryList: categories,
            roomList: rooms,
          })
        : null;

      closeModal();
      showToast(
        isVacate
          ? `Bed vacated and released successfully for ${payload.studentName}.`
          : `Room transfer approved for ${payload.studentName}${
              destSharingInfo?.monthlyFee > 0
                ? ` (${destSharingInfo.sharingType}: ₹${destSharingInfo.monthlyFee.toLocaleString()}/mo)`
                : ""
            }.`,
        "success"
      );

      await Promise.allSettled([
        refreshTransfers(),
        refreshAllocations(),
        refreshBeds(),
        refreshRooms(),
        refreshBlocks(),
        refreshFeeConfigs(),
        refreshBackendFeeAccounts(),
        refreshDashboard(),
      ]);
      try {
        window.dispatchEvent(new CustomEvent("cms:student-fees-updated"));
      } catch { /* Intentionally ignored. */ }
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    }
  };

  const handleProcessTransfer = (tr) => {
    setConfirmDialog({
      isOpen: true,
      title: "Approve and Process Migration",
      message: `Approve migration for ${tr.studentName} to ${tr.targetBlock} (${tr.targetRoom})? This will update their active bed allocation.`,
      confirmLabel: "Process Migration",
      onConfirm: async () => {
        try {
          await hostelApi.approveTransferVacate(tr.id, {
            approvalStatus: "Approved",
            approvalRemarks: "Approved and migration processed",
          }, { skipErrorLog: true });
          await hostelApi.completeTransferVacate(tr.id, { skipErrorLog: true });
          await refreshTransfers();
          await refreshAllocations();
          await refreshRooms();
          await refreshBlocks();
          await refreshDashboard();
          closeConfirm();
          showToast(`Migration for ${tr.studentName} processed successfully!`);
        } catch (err) {
          showToast(getApiErrorMessage(err), "danger");
        }
      },
    });
  };

  // ── Attendance Actions (Screenshots 1 & 2) ─────────────────────────
  const handleToggleAttendance = (studentId, newStatus) => {
    setAttendanceMap((prev) => {
      const current = prev[attendanceShift]?.[studentId]?.status;
      const toggledStatus = current === newStatus ? "" : newStatus;
      return {
        ...prev,
        [attendanceShift]: {
          ...prev[attendanceShift],
          [studentId]: {
            ...(prev[attendanceShift]?.[studentId] || {}),
            status: toggledStatus,
            inTime: toggledStatus === "Present" || toggledStatus === "Half Day" ? (attendanceShift === "morning" ? "07:00" : "20:00") : "--",
          },
        },
      };
    });
  };

  const handleBulkMarkAttendance = (status) => {
    setAttendanceMap((prev) => {
      const updated = { ...prev[attendanceShift] };
      attendanceStudents.forEach((s) => {
        const matchBlock =
          !attendanceBlock ||
          attendanceBlock === "all" ||
          s.block === attendanceBlock ||
          s.blockCode === attendanceBlock;
        if (matchBlock) {
          updated[s.id] = {
            status,
            inTime: status === "Present" || status === "Half Day" ? (attendanceShift === "morning" ? "07:00" : "20:00") : "--",
            remarks: `Bulk marked ${status}`,
          };
        }
      });
      return { ...prev, [attendanceShift]: updated };
    });
    showToast(`Marked all students as ${status} for ${attendanceShift === "morning" ? "Morning" : "Night"} attendance.`);
  };

  const handleClearAttendanceSelection = () => {
    setAttendanceMap((prev) => {
      const updated = { ...prev[attendanceShift] };
      attendanceStudents.forEach((s) => {
        const matchBlock =
          !attendanceBlock ||
          attendanceBlock === "all" ||
          s.block === attendanceBlock ||
          s.blockCode === attendanceBlock;
        if (matchBlock) {
          updated[s.id] = {
            status: "",
            inTime: "--",
            remarks: "",
          };
        }
      });
      return { ...prev, [attendanceShift]: updated };
    });
    showToast(`Cleared attendance selection for ${attendanceShift === "morning" ? "Morning" : "Night"} attendance.`);
  };

  const handleSaveAttendanceLog = async () => {
    try {
      showToast("Saving attendance records to server...", "info");
      const currentMap = attendanceMap[attendanceShift] || {};
      const markedIds = Object.keys(currentMap).filter((id) => currentMap[id]?.status);
      if (markedIds.length === 0) {
        showToast("No attendance marked to save.", "warning");
        return;
      }
      const sessionLabel = attendanceShift === "morning" ? "Morning" : "Night";
      const attDate = attendanceDate ? new Date(`${attendanceDate}T00:00:00Z`).toISOString() : new Date().toISOString();

            // Try atomic bulk save first for maximum performance
      const bulkItems = markedIds.map((stId) => {
        const record = currentMap[stId];
        const student = attendanceStudents.find((s) => s.id === stId || s.admissionNo === stId || String(s.studentId) === String(stId));
        const alloc = allocations.find((a) => String(a.studentId) === String(student?.studentId) || a.admissionNo === student?.admissionNo || a.admissionNo === stId || String(a.id) === String(stId));
        const blk = blocks.find((b) => b.name === student?.block || b.code === student?.blockCode || String(b.id) === String(alloc?.hostelId));

        return {
          studentId: Number(alloc?.studentId || student?.studentId || 1),
          hostelId: Number(alloc?.hostelId || blk?.id || 1),
          roomId: Number(alloc?.roomId || student?.roomId || 1),
          bedId: Number(alloc?.bedId || student?.bedId || 1),
          wardenAssignmentId: alloc?.wardenAssignmentId ? Number(alloc.wardenAssignmentId) : null,
          attendanceStatus: record.status || "Present",
          remarks: record.remarks || `Recorded during ${sessionLabel} session`,
        };
      });

      try {
        const bulkRes = await hostelApi.bulkSaveAttendance({
          hostelId: Number((attendanceBlock !== "all" && attendanceBlock) || bulkItems[0]?.hostelId || 1),
          attendanceDate: attDate,
          session: sessionLabel,
          records: bulkItems,
        }, { skipErrorLog: true });
        const count = bulkRes?.data?.savedCount || bulkItems.length;
        showToast(`Attendance log saved successfully! (${count} records)`, "success");
        await refreshAttendance();
        return;
      } catch (_) {
        // Fallback to sequential save if bulk endpoint unavailable
      }

      let savedCount = 0;
      let lastError = null;
      for (const stId of markedIds) {
        const record = currentMap[stId];
        const student = attendanceStudents.find((s) => s.id === stId || s.admissionNo === stId || String(s.studentId) === String(stId));
        const alloc = allocations.find((a) => String(a.studentId) === String(student?.studentId) || a.admissionNo === student?.admissionNo || a.admissionNo === stId || String(a.id) === String(stId));
        const blk = blocks.find((b) => b.name === student?.block || b.code === student?.blockCode || String(b.id) === String(alloc?.hostelId));

        const hostelId = Number(alloc?.hostelId || blk?.id || 1);
        const roomId = Number(alloc?.roomId || student?.roomId || 1);
        const bedId = Number(alloc?.bedId || student?.bedId || 1);
        const studentId = Number(alloc?.studentId || student?.studentId || 1);
        const wardenAssignmentId = alloc?.wardenAssignmentId ? Number(alloc.wardenAssignmentId) : null;

        const payload = {
          studentId,
          hostelId,
          roomId,
          bedId,
          wardenAssignmentId,
          attendanceDate: attDate,
          session: sessionLabel,
          attendanceStatus: record.status || "Present",
          remarks: record.remarks || `Recorded during ${sessionLabel} session`,
        };

        // Check if an existing attendance record exists for this student on this date and session
        const existingRec =
          (attendanceRecords || []).find((r) => {
            const rDate = r.attendanceDate || r.date;
            const rSession = (r.session || "").toLowerCase();
            const matchStudent = (r.studentId && Number(r.studentId) === studentId) || (r.admissionNo && r.admissionNo === student?.admissionNo);
            const matchDate = rDate === attendanceDate;
            const matchSession = rSession.startsWith(attendanceShift[0]) || r.session === sessionLabel;
            return matchStudent && matchDate && matchSession;
          }) || (record.attendanceId ? { attendanceId: record.attendanceId } : null);

        try {
          if (existingRec?.attendanceId) {
            await hostelApi.updateAttendance(existingRec.attendanceId, payload, { skipErrorLog: true });
          } else {
            try {
              await hostelApi.createAttendance(payload, { skipErrorLog: true });
            } catch (createErr) {
              const errText = String(createErr?.response?.data?.message || createErr?.message || "");
              if (!errText.toLowerCase().includes("already") && createErr?.response?.status !== 400) {
                throw createErr;
              }
            }
          }
          savedCount++;
        } catch (singleErr) {
          lastError = singleErr;
        }
      }
      if (savedCount > 0) {
        showToast(`Attendance log saved successfully! (${savedCount} records)`, "success");
        await refreshAttendance();
      } else if (lastError) {
        showToast(getApiErrorMessage(lastError), "danger");
      }
    } catch (err) {
      showToast(getApiErrorMessage(err), "danger");
    }
  };

  // ── Attendance Mode & Date Range Handlers ────────────────────────────
  const handleSelectAttendanceFrequency = (mode) => {
    setAttendanceFrequency(mode);
    setRangeError("");
    if (mode === "daily") {
      if (!attendanceDate) setAttendanceDate(getTodayDateStr());
    } else if (mode === "monthly") {
      if (!attendanceMonth) setAttendanceMonth(getCurrentMonthStr());
    } else if (mode === "custom") {
      if (!customRangeStart && !customRangeEnd) {
        setCustomRangeStart(`${getCurrentMonthStr()}-01`);
        setCustomRangeEnd(getTodayDateStr());
        setAppliedCustomRange({ start: `${getCurrentMonthStr()}-01`, end: getTodayDateStr() });
      }
    }
  };

  const handleCustomStartChange = (val) => {
    setCustomRangeStart(val);
    if (val && customRangeEnd && val > customRangeEnd) {
      setRangeError("Start date cannot be after end date.");
    } else {
      setRangeError("");
    }
  };

  const handleCustomEndChange = (val) => {
    setCustomRangeEnd(val);
    if (val && customRangeStart && val < customRangeStart) {
      setRangeError("End date cannot be before start date.");
    } else {
      setRangeError("");
    }
  };

  const handleApplyCustomRange = () => {
    if (!customRangeStart || !customRangeEnd) {
      setRangeError("Please select both start and end dates.");
      showToast("Please select a valid date range.", "error");
      return;
    }
    if (customRangeStart > customRangeEnd) {
      setRangeError("Start date cannot be after end date.");
      showToast("Start date cannot be after end date.", "error");
      return;
    }
    setRangeError("");
    setAppliedCustomRange({ start: customRangeStart, end: customRangeEnd });
    showToast(`Applied date range: ${customRangeStart} → ${customRangeEnd}`, "success");
  };

  const handleClearCustomRange = () => {
    setCustomRangeStart("");
    setCustomRangeEnd("");
    setRangeError("");
  };

  // Compute student attendance stats for specific mode & period
  const getStudentPeriodStats = useCallback(
    (student, mode, periodConfig) => {
      const sId = student.studentId ? Number(student.studentId) : null;
      const admNo = student.admissionNo || student.id;

      let studentLogs = (attendanceRecords || []).filter((r) => {
        if (sId && r.studentId && Number(r.studentId) === sId) return true;
        if (admNo && r.admissionNo && r.admissionNo === admNo) return true;
        if (r.studentId && String(r.studentId) === String(student.id)) return true;
        return false;
      });

      if (mode === "daily") {
        const d = periodConfig?.date || attendanceDate;
        studentLogs = studentLogs.filter((r) => (r.attendanceDate || r.date) === d);
      } else if (mode === "monthly") {
        const m = periodConfig?.month || attendanceMonth;
        studentLogs = studentLogs.filter((r) => {
          const d = r.attendanceDate || r.date || "";
          return d.startsWith(m);
        });
      } else if (mode === "custom") {
        const start = periodConfig?.start || appliedCustomRange.start;
        const end = periodConfig?.end || appliedCustomRange.end;
        studentLogs = studentLogs.filter((r) => {
          const d = r.attendanceDate || r.date || "";
          return (!start || d >= start) && (!end || d <= end);
        });
      }

      // If active today status is set in attendanceMap for active shift, include it if not already in logs
      const shiftMap = attendanceMap[attendanceShift] || {};
      const activeEntry = shiftMap[student.id];
      const hasTodayRecord = studentLogs.some(
        (r) => (r.attendanceDate || r.date) === attendanceDate && (r.session || "").toLowerCase().startsWith(attendanceShift[0])
      );
      if (activeEntry?.status && !hasTodayRecord) {
        const isInScope =
          mode === "daily"
            ? (periodConfig?.date || attendanceDate) === attendanceDate
            : mode === "monthly"
            ? attendanceDate.startsWith(periodConfig?.month || attendanceMonth)
            : mode === "custom"
            ? (!appliedCustomRange.start || attendanceDate >= appliedCustomRange.start) &&
              (!appliedCustomRange.end || attendanceDate <= appliedCustomRange.end)
            : true;

        if (isInScope) {
          studentLogs = [
            ...studentLogs,
            {
              id: `active-${attendanceDate}-${attendanceShift}-${student.id}`,
              attendanceId: `active-${attendanceDate}-${attendanceShift}-${student.id}`,
              date: attendanceDate,
              attendanceDate: attendanceDate,
              session: attendanceShift === "morning" ? "Morning" : "Night",
              status: activeEntry.status,
              inTime: activeEntry.inTime || (attendanceShift === "morning" ? "07:00" : "20:00"),
              remarks: activeEntry.remarks || "Today's roll call",
            },
          ];
        }
      }

      const present = studentLogs.filter((r) => r.status === "Present").length;
      const absent = studentLogs.filter((r) => r.status === "Absent").length;
      const leave = studentLogs.filter((r) => r.status === "Leave").length;
      const halfDay = studentLogs.filter((r) => r.status === "Half Day").length;
      const total = studentLogs.length;
      const pct = total > 0 ? Math.round(((present + halfDay * 0.5) / total) * 100) : 0;

      return {
        studentLogs,
        present,
        absent,
        leave,
        halfDay,
        total,
        pct,
      };
    },
    [attendanceRecords, attendanceMap, attendanceShift, attendanceDate, attendanceMonth, appliedCustomRange]
  );

  const handleExportAttendanceReport = (filteredList) => {
    const shiftData = attendanceMap[attendanceShift] || {};
    const selectedMonthObj = resolvedMonthOptions.find((m) => m.value === attendanceMonth);
    const activePeriodLabel =
      attendanceFrequency === "daily"
        ? attendanceDate
        : attendanceFrequency === "monthly"
        ? (selectedMonthObj ? selectedMonthObj.label : attendanceMonth)
        : `${appliedCustomRange.start || "start"}_to_${appliedCustomRange.end || "end"}`;

    if (attendanceFrequency === "daily") {
      const exportData = filteredList.map((s) => ({
        admissionNo: s.admissionNo || s.id,
        studentName: s.name,
        hostelBlock: s.block,
        roomBed: s.roomBed || `${s.room} (${s.bed})`,
        attendanceStatus: shiftData[s.id]?.status || "Unmarked",
        inTime: shiftData[s.id]?.inTime || s.inTime || "07:00",
        shift: attendanceShift.toUpperCase(),
        date: attendanceDate,
      }));
      exportCsv(
        `hostel-attendance-daily-${attendanceShift}-${attendanceDate}.csv`,
        exportData,
        [
          { key: "admissionNo", label: "Admission No" },
          { key: "studentName", label: "Student Name" },
          { key: "hostelBlock", label: "Hostel Block" },
          { key: "roomBed", label: "Room & Bed" },
          { key: "attendanceStatus", label: "Attendance Status" },
          { key: "inTime", label: "In Time" },
          { key: "shift", label: "Shift" },
          { key: "date", label: "Date" },
        ]
      );
    } else {
      const exportData = filteredList.map((s) => {
        const stats = getStudentPeriodStats(s, attendanceFrequency);
        return {
          admissionNo: s.admissionNo || s.id,
          studentName: s.name,
          hostelBlock: s.block,
          roomBed: s.roomBed || `${s.room} (${s.bed})`,
          presentDays: stats.present,
          absentDays: stats.absent,
          leaveDays: stats.leave,
          halfDays: stats.halfDay,
          totalLogs: stats.total,
          attendancePct: `${stats.pct}%`,
          period: activePeriodLabel,
        };
      });
      exportCsv(
        `hostel-attendance-${attendanceFrequency}-${String(activePeriodLabel).replace(/[^a-zA-Z0-9_-]/g, "_")}.csv`,
        exportData,
        [
          { key: "admissionNo", label: "Admission No" },
          { key: "studentName", label: "Student Name" },
          { key: "hostelBlock", label: "Hostel Block" },
          { key: "roomBed", label: "Room & Bed" },
          { key: "presentDays", label: "Present Days" },
          { key: "absentDays", label: "Absent Days" },
          { key: "leaveDays", label: "On Leave" },
          { key: "halfDays", label: "Half Days" },
          { key: "totalLogs", label: "Total Logs" },
          { key: "attendancePct", label: "Attendance %" },
          { key: "period", label: "Period" },
        ]
      );
    }
    showToast(`Exported ${attendanceFrequency} attendance report successfully!`, "success");
  };

  // ═════════════════════════════════════════════════════════════════════
  // RENDER SECTIONS (FLAT, DIRECT NAVIGATION)
  // ═════════════════════════════════════════════════════════════════════

  // Hostel Name Searchable Dropdown for Hostel Block Overview & Analytics
  const HostelBlockDropdown = ({
    blocks = [],
    selectedBlockId = "",
    onSelectBlock,
    isLoading = false,
  }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState("");
    const dropdownRef = useRef(null);
    const searchInputRef = useRef(null);

    useEffect(() => {
      const handleClickOutside = (e) => {
        if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
          setIsOpen(false);
        }
      };
      if (isOpen) {
        document.addEventListener("mousedown", handleClickOutside);
      }
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }, [isOpen]);

    useEffect(() => {
      if (isOpen && searchInputRef.current) {
        searchInputRef.current.focus();
      } else if (!isOpen) {
        setSearch("");
      }
    }, [isOpen]);

    const selectedBlock = blocks.find(
      (b) => String(b.id) === String(selectedBlockId) || b.code === selectedBlockId
    );

    const filteredBlocks = blocks.filter((b) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        String(b.name || "").toLowerCase().includes(q) ||
        String(b.code || "").toLowerCase().includes(q) ||
        String(b.type || "").toLowerCase().includes(q) ||
        String(b.warden || "").toLowerCase().includes(q)
      );
    });

    const handleSelect = (blockId) => {
      onSelectBlock(blockId);
      setIsOpen(false);
    };

    const handleClear = (e) => {
      e.stopPropagation();
      onSelectBlock("");
    };

    const labelText = selectedBlock
      ? `${selectedBlock.name} (${selectedBlock.code})`
      : isLoading
      ? "Loading hostels..."
      : "All Hostel Blocks";

    return (
      <div
        ref={dropdownRef}
        className={`cms-hostel-name-dropdown-wrapper ${isOpen ? "is-open" : ""}`}
        style={{ position: "relative", width: 280, maxWidth: "100%", zIndex: isOpen ? 60 : 1 }}
      >
        <button
          type="button"
          className={`cms-hostel-name-dropdown-trigger ${isOpen ? "is-open" : ""}`}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          title={selectedBlock ? `Selected: ${selectedBlock.name} (${selectedBlock.code})` : "All Hostel Blocks"}
          style={{
            width: "100%",
            height: 34,
            paddingLeft: 34,
            paddingRight: selectedBlock ? 54 : 32,
            borderRadius: 9999,
            border: `1px solid ${isOpen ? "var(--cms-primary)" : "var(--cms-border)"}`,
            backgroundColor: "#ffffff",
            fontSize: 12,
            color: selectedBlock ? "var(--cms-text)" : "var(--cms-muted)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            cursor: "pointer",
            outline: "none",
            textAlign: "left",
            position: "relative",
            boxSizing: "border-box",
            transition: "border-color 0.2s, box-shadow 0.2s",
            boxShadow: isOpen ? "0 0 0 2px var(--cms-primary-soft)" : "none",
          }}
        >
          <Building2
            size={15}
            style={{
              position: "absolute",
              left: 12,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--cms-primary)",
              pointerEvents: "none",
            }}
          />
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              fontWeight: selectedBlock ? 600 : 500,
              color: selectedBlock ? "var(--cms-text)" : "var(--cms-muted)",
            }}
          >
            {labelText}
          </span>

          <div
            style={{
              position: "absolute",
              right: 10,
              top: "50%",
              transform: "translateY(-50%)",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            {selectedBlock && (
              <span
                role="button"
                tabIndex={0}
                title="Show all hostel blocks"
                onClick={handleClear}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") handleClear(e);
                }}
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: "50%",
                  background: "var(--cms-subtle, #f1f5f9)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--cms-muted)",
                  cursor: "pointer",
                }}
              >
                <X size={11} />
              </span>
            )}
            <ChevronDown
              size={14}
              style={{
                color: "var(--cms-muted)",
                transition: "transform 0.2s",
                transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
              }}
            />
          </div>
        </button>

        {isOpen && (
          <div
            className="cms-hostel-name-dropdown-menu"
            style={{
              position: "absolute",
              top: "calc(100% + 5px)",
              left: 0,
              right: 0,
              backgroundColor: "#ffffff",
              border: "1px solid var(--cms-border)",
              borderRadius: 12,
              boxShadow: "0 12px 30px -4px rgba(0, 0, 0, 0.16), 0 8px 12px -4px rgba(0, 0, 0, 0.08)",
              zIndex: 1000,
              overflow: "hidden",
            }}
          >
            <div
              className="cms-hostel-dropdown-search-wrap"
              style={{
                padding: "8px 10px",
                borderBottom: "1px solid var(--cms-border)",
                backgroundColor: "#f8fafc",
                position: "relative",
              }}
            >
              <Search
                size={14}
                style={{
                  position: "absolute",
                  left: 18,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--cms-muted)",
                  pointerEvents: "none",
                }}
              />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search hostel name or code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setIsOpen(false);
                  if (e.key === "Enter" && filteredBlocks.length > 0) {
                    e.preventDefault();
                    handleSelect(filteredBlocks[0].id);
                  }
                }}
                className="cms-hostel-dropdown-search-input"
                style={{
                  width: "100%",
                  height: 30,
                  paddingLeft: 28,
                  paddingRight: search ? 26 : 10,
                  borderRadius: 6,
                  border: "1px solid var(--cms-border)",
                  backgroundColor: "#ffffff",
                  fontSize: 12,
                  color: "var(--cms-text)",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  style={{
                    position: "absolute",
                    right: 18,
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    color: "var(--cms-muted)",
                    padding: 0,
                    display: "flex",
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div
              className="cms-hostel-dropdown-list"
              style={{
                maxHeight: 220,
                overflowY: "auto",
                padding: "4px 0",
                backgroundColor: "#ffffff",
              }}
              role="listbox"
            >
              {!search && (
                <>
                  <button
                    type="button"
                    role="option"
                    aria-selected={!selectedBlockId}
                    onClick={() => handleSelect("")}
                    className={`cms-hostel-dropdown-item ${!selectedBlockId ? "is-selected" : ""}`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <Layers size={13} style={{ color: "var(--cms-primary)" }} />
                      <span>All Hostel Blocks</span>
                      <span style={{ fontSize: 11, color: "var(--cms-muted)" }}>
                        ({blocks.length})
                      </span>
                    </div>
                    {!selectedBlockId && <Check size={13} style={{ color: "var(--cms-primary)" }} />}
                  </button>
                  <div style={{ height: 1, background: "var(--cms-border)", margin: "3px 8px" }} />
                </>
              )}

              {filteredBlocks.length > 0 ? (
                filteredBlocks.map((b) => {
                  const isSelected = String(b.id) === String(selectedBlockId) || b.code === selectedBlockId;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(b.id)}
                      className={`cms-hostel-dropdown-item ${isSelected ? "is-selected" : ""}`}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <Building2
                          size={13}
                          style={{
                            color: isSelected ? "var(--cms-primary)" : "var(--cms-muted)",
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          <span>{b.name}</span>
                          <span style={{ color: "var(--cms-muted)", fontSize: 11, marginLeft: 5 }}>
                            ({b.code})
                          </span>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                        <span
                          style={{
                            fontSize: 10,
                            padding: "1px 6px",
                            borderRadius: 4,
                            background: b.type === "Girls" ? "rgba(236, 72, 153, 0.1)" : "rgba(59, 130, 246, 0.1)",
                            color: b.type === "Girls" ? "#db2777" : "#2563eb",
                            fontWeight: 600,
                          }}
                        >
                          {b.type}
                        </span>
                        {isSelected && <Check size={13} style={{ color: "var(--cms-primary)" }} />}
                      </div>
                    </button>
                  );
                })
              ) : (
                <div
                  style={{
                    padding: "16px 12px",
                    textAlign: "center",
                    fontSize: 12,
                    color: "var(--cms-muted)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 4,
                    backgroundColor: "#ffffff",
                  }}
                >
                  <Building2 size={18} style={{ opacity: 0.5 }} />
                  <span>No matching hostel blocks</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  // 1. Dashboard
  const renderDashboard = () => {
    // Blocks filtered by selected hostel from dropdown
    const filteredDashBlocks = enrichedBlocks.filter((b) => {
      if (!dashBlockSearch) return true;
      return String(b.id) === String(dashBlockSearch) || b.code === dashBlockSearch;
    });

    const pageSize = 10;
    const totalPages = Math.ceil(filteredDashBlocks.length / pageSize) || 1;
    const currentBlocksPage = filteredDashBlocks.slice(
      (dashBlockPage - 1) * pageSize,
      dashBlockPage * pageSize
    );

    const selectedDashBlock =
      enrichedBlocks.find(
        (b) =>
          (dashBlockSearch && (String(b.id) === String(dashBlockSearch) || b.code === dashBlockSearch)) ||
          (dashSelectedBlockId && (String(b.id) === String(dashSelectedBlockId) || b.code === dashSelectedBlockId))
      ) ||
      enrichedBlocks[0] ||
      null;

    // Recent 4 live allocations for dashboard display
    const recentAllocationsList = allocations.slice(0, 4);

    // Outpass requests for dashboard display
    const dashOutpassesList = outpasses.slice(0, 4);

    return (
      <div className="cms-hostel-stack">
        {/* 1. Header & Live Status matching Screenshot 3 */}
        <div className="cms-dash-header-row">
          <div>
            <div className="cms-dash-header-title">
              <Building2 size={24} style={{ color: "var(--cms-primary)" }} />
              <span>Hostel Management Dashboard</span>
            </div>
            <p className="cms-dash-header-sub">
              Monitor bed occupancy, manage block capacities, and process student outpass permissions.
            </p>
          </div>
          <div className="cms-dash-live-badge">
            <span
              className="cms-dash-live-dot"
              style={{ background: blocks.length > 0 ? "var(--cms-green)" : "var(--cms-muted)" }}
            />
            <span>{blocks.length > 0 ? "Live Status • All Blocks Operational" : "No Active Blocks Registered"}</span>
          </div>
        </div>

        {/* 2. Info Banner matching Screenshot 3 */}
        <div className="cms-dash-info-banner">
          <Info size={18} style={{ color: "var(--cms-primary)", flexShrink: 0 }} />
          <span>
            Hostel Facilities Overview • Tracking live occupancy for {blocks.length} Hostel Blocks with {totalBeds} Total Beds.
          </span>
        </div>

        {/* 3. 8 Metric KPI Cards matching Screenshot 3 (2 rows of 4) */}
        <div className="cms-dash-kpi-grid">
          {/* Card 1: TOTAL HOSTELS */}
          <div className="cms-dash-kpi-card">
            <div className="cms-dash-kpi-icon" style={{ background: "var(--cms-primary-soft)", color: "var(--cms-primary)" }}>
              <Building2 size={20} />
            </div>
            <div className="cms-dash-kpi-info">
              <div className="cms-dash-kpi-top">
                <span className="cms-dash-kpi-label">TOTAL HOSTELS</span>
                <span className="cms-dash-kpi-pill" style={{ background: "var(--cms-green-soft)", color: "var(--cms-green)" }}>
                  Active
                </span>
              </div>
              <div className="cms-dash-kpi-val">{blocks.length}</div>
              <div className="cms-dash-kpi-sub">Operational blocks</div>
            </div>
          </div>

          {/* Card 2: TOTAL ROOMS & BED CAPACITY */}
          <div className="cms-dash-kpi-card">
            <div className="cms-dash-kpi-icon" style={{ background: "var(--cms-info-soft)", color: "var(--cms-info)" }}>
              <BedDouble size={20} />
            </div>
            <div className="cms-dash-kpi-info">
              <div className="cms-dash-kpi-top">
                <span className="cms-dash-kpi-label">ROOMS &amp; TOTAL BEDS</span>
                <span className="cms-dash-kpi-pill" style={{ background: "var(--cms-info-soft)", color: "var(--cms-info)" }}>
                  {totalRooms} Rooms
                </span>
              </div>
              <div className="cms-dash-kpi-val">{totalBeds} Beds</div>
              <div className="cms-dash-kpi-sub">Registered capacity across blocks</div>
            </div>
          </div>

          {/* Card 3: TOTAL HOSTEL STUDENTS */}
          <div className="cms-dash-kpi-card">
            <div className="cms-dash-kpi-icon" style={{ background: "var(--cms-primary-soft)", color: "var(--cms-primary)" }}>
              <UserCheck size={20} />
            </div>
            <div className="cms-dash-kpi-info">
              <div className="cms-dash-kpi-top">
                <span className="cms-dash-kpi-label">TOTAL HOSTEL STUDENTS</span>
                <span className="cms-dash-kpi-pill" style={{ background: "color-mix(in srgb, var(--cms-primary) 18%, transparent)", color: "var(--cms-primary)" }}>
                  {occupancyRate}% Occ
                </span>
              </div>
              <div className="cms-dash-kpi-val">{occupiedBeds}</div>
              <div className="cms-dash-kpi-sub">Active residents • {activeWardensCount} Wardens</div>
            </div>
          </div>

          {/* Card 4: OCCUPIED BEDS */}
          <div className="cms-dash-kpi-card">
            <div className="cms-dash-kpi-icon" style={{ background: "var(--cms-amber-soft)", color: "var(--cms-amber)" }}>
              <Users size={20} />
            </div>
            <div className="cms-dash-kpi-info">
              <div className="cms-dash-kpi-top">
                <span className="cms-dash-kpi-label">OCCUPIED BEDS</span>
                <span className="cms-dash-kpi-pill" style={{ background: "var(--cms-amber-soft)", color: "var(--cms-amber)" }}>
                  Assigned
                </span>
              </div>
              <div className="cms-dash-kpi-val">{occupiedBeds}</div>
              <div className="cms-dash-kpi-sub">Allotted to students</div>
            </div>
          </div>

          {/* Card 5: AVAILABLE BEDS */}
          <div className="cms-dash-kpi-card">
            <div className="cms-dash-kpi-icon" style={{ background: "var(--cms-green-soft)", color: "var(--cms-green)" }}>
              <Home size={20} />
            </div>
            <div className="cms-dash-kpi-info">
              <div className="cms-dash-kpi-top">
                <span className="cms-dash-kpi-label">AVAILABLE BEDS</span>
                <span className="cms-dash-kpi-pill" style={{ background: "var(--cms-green-soft)", color: "var(--cms-green)" }}>
                  Vacant
                </span>
              </div>
              <div className="cms-dash-kpi-val">{vacantBeds}</div>
              <div className="cms-dash-kpi-sub">Ready for allocation</div>
            </div>
          </div>

          {/* Card 6: TOTAL HOSTEL FEES */}
          <div
            className="cms-dash-kpi-card"
            style={{ cursor: "pointer" }}
            onClick={() => {
              setActiveMajorTab("reports");
              setReportCategory("Monthly Revenue & Fee Report");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <div className="cms-dash-kpi-icon" style={{ background: "var(--cms-info-soft)", color: "var(--cms-info)" }}>
              <IndianRupee size={20} />
            </div>
            <div className="cms-dash-kpi-info">
              <div className="cms-dash-kpi-top">
                <span className="cms-dash-kpi-label">TOTAL HOSTEL FEES</span>
                <span className="cms-dash-kpi-pill" style={{ background: "var(--cms-info-soft)", color: "var(--cms-info)" }}>
                  Billed
                </span>
              </div>
              <div className="cms-dash-kpi-val">₹{monthlyRevenue.toLocaleString()}</div>
              <div className="cms-dash-kpi-sub">Sharing-wise billed total</div>
            </div>
          </div>

          {/* Card 7: TOTAL AMOUNT COLLECTED */}
          <div
            className="cms-dash-kpi-card"
            style={{ cursor: "pointer", transition: "all 0.2s ease" }}
            onClick={() => {
              setActiveMajorTab("reports");
              setReportCategory("Monthly Revenue & Fee Report");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            title="Click to view Sharing-Wise Hostel Fee Collection Report →"
          >
            <div className="cms-dash-kpi-icon" style={{ background: "var(--cms-green-soft)", color: "var(--cms-green)" }}>
              <CheckCircle2 size={20} />
            </div>
            <div className="cms-dash-kpi-info">
              <div className="cms-dash-kpi-top">
                <span className="cms-dash-kpi-label">AMOUNT COLLECTED</span>
                <span className="cms-dash-kpi-pill" style={{ background: "var(--cms-green-soft)", color: "var(--cms-green)" }}>
                  {revenueSummary.efficiencyRate}% Paid
                </span>
              </div>
              <div className="cms-dash-kpi-val" style={{ color: "var(--cms-green)" }}>
                ₹{(revenueSummary?.totalPaid || 0).toLocaleString()}
              </div>
              <div className="cms-dash-kpi-sub">
                <span>{revenueSummary.paidCount} Paid • {revenueSummary.partialCount} Partially Paid</span>
              </div>
            </div>
          </div>

          {/* Card 8: TOTAL PENDING AMOUNT */}
          <div
            className="cms-dash-kpi-card"
            style={{ cursor: "pointer" }}
            onClick={() => {
              setActiveMajorTab("reports");
              setReportCategory("Monthly Revenue & Fee Report");
              setReportCategoryFilter("Pending");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <div className="cms-dash-kpi-icon" style={{ background: "var(--cms-red-soft)", color: "var(--cms-red)" }}>
              <AlertCircle size={20} />
            </div>
            <div className="cms-dash-kpi-info">
              <div className="cms-dash-kpi-top">
                <span className="cms-dash-kpi-label">PENDING AMOUNT</span>
                <span className="cms-dash-kpi-pill" style={{ background: "var(--cms-red-soft)", color: "var(--cms-red)" }}>
                  {revenueSummary.pendingCount + revenueSummary.partialCount} Dues
                </span>
              </div>
              <div className="cms-dash-kpi-val" style={{ color: revenueSummary.totalDue > 0 ? "var(--cms-red)" : "var(--cms-green)" }}>
                ₹{(revenueSummary?.totalDue || 0).toLocaleString()}
              </div>
              <div className="cms-dash-kpi-sub">Total outstanding hostel balance</div>
            </div>
          </div>
        </div>

        {/* 4. Quick Actions Bar matching Screenshot 3 */}
        <div className="cms-dash-quick-bar">
          <span className="cms-dash-quick-label">Quick Actions</span>
          <button
            type="button"
            className="cms-dash-quick-btn"
            onClick={() => {
              if (isWardenRoute) {
                navigate("/warden-dashboard/rooms");
              } else {
                navigateHostelView("setup", "blocks");
              }
            }}
          >
            <Building2 size={14} style={{ color: "var(--cms-primary)" }} />
            <span>Setup Blocks</span>
          </button>
          <button
            type="button"
            className="cms-dash-quick-btn"
            onClick={() => {
              if (isWardenRoute) {
                navigate("/warden-dashboard/students");
              } else {
                navigateHostelView("students", "allocations");
              }
            }}
          >
            <Users size={14} style={{ color: "var(--cms-primary)" }} />
            <span>Hostel Students</span>
          </button>
          <button
            type="button"
            className="cms-dash-quick-btn"
            onClick={() => {
              if (isWardenRoute) {
                navigate("/warden-dashboard/allocations");
              } else {
                navigateHostelView("students", "allocations");
              }
              setModal({ isOpen: true, type: "allocation", mode: "add", data: null });
            }}
          >
            <BedDouble size={14} style={{ color: "var(--cms-primary)" }} />
            <span>Bed Allocation</span>
          </button>
          <button
            type="button"
            className="cms-dash-quick-btn"
            onClick={() => {
              if (isWardenRoute) {
                navigate("/warden-dashboard/attendance");
              } else {
                navigateHostelView("students", "attendance");
              }
            }}
          >
            <CheckCircle2 size={14} style={{ color: "var(--cms-primary)" }} />
            <span>Mark Attendance</span>
          </button>
          <button
            type="button"
            className="cms-dash-quick-btn"
            onClick={() => {
              if (isWardenRoute) {
                navigate("/warden-dashboard/reports");
              } else {
                setActiveMajorTab("reports");
              }
            }}
          >
            <BarChart3 size={14} style={{ color: "var(--cms-primary)" }} />
            <span>Hostel Reports</span>
          </button>
        </div>

        {/* 5. Overall Bed Occupancy Progress Card matching Screenshot 3 */}
        <div className="cms-dash-occupancy-card">
          <div className="cms-dash-occ-header">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Clock size={16} style={{ color: "var(--cms-primary)" }} />
              <span style={{ letterSpacing: "0.03em" }}>OVERALL HOSTEL BED OCCUPANCY</span>
            </div>
            <span style={{ color: "var(--cms-muted)", fontWeight: 600 }}>
              {occupiedBeds} Occupied / {vacantBeds} Vacant ({totalBeds} Total Capacity)
            </span>
          </div>
          <div className="cms-dash-progress-track">
            <div
              className="cms-dash-progress-fill"
              style={{ width: `${totalBeds > 0 ? Math.max(3, occupancyRate) : 0}%` }}
            />
          </div>
          <div className="cms-dash-occ-footer">
            <div style={{ display: "flex", gap: 18 }}>
              <span>Occupied Beds ({totalBeds > 0 ? occupancyRate : 0}%)</span>
              <span>Vacant Beds ({totalBeds > 0 ? (100 - occupancyRate) : 0}%)</span>
            </div>
            <span style={{ fontWeight: 600 }}>Live Status</span>
          </div>
        </div>

        {/* 5b. Sharing-Wise Hostel Occupancy & Fee Breakdown (Live DB-Synced) */}
        <div className="cms-dash-block-section">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.95rem", fontWeight: 800, color: "var(--cms-text)" }}>
              <IndianRupee size={18} style={{ color: "var(--cms-primary)" }} />
              <span>Sharing-Wise Student Counts &amp; Hostel Fee Breakdown</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 12 }}>
              <span className="cms-dash-badge-pill">
                Total Students: <strong>{occupiedBeds}</strong>
              </span>
              <span className="cms-dash-badge-pill">
                Total Billed: <strong>₹{revenueSummary.totalBilled.toLocaleString()}</strong>
              </span>
              <span className="cms-dash-badge-pill">
                Collected: <strong style={{ color: "var(--cms-green)" }}>₹{revenueSummary.totalPaid.toLocaleString()}</strong>
              </span>
              <span className="cms-dash-badge-pill">
                Pending: <strong style={{ color: revenueSummary.totalDue > 0 ? "var(--cms-red)" : "var(--cms-green)" }}>₹{revenueSummary.totalDue.toLocaleString()}</strong>
              </span>
            </div>
          </div>

          {/* Explicit 4-Tier Sharing Student Count Cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
            {["Single Sharing", "Double Sharing", "Triple Sharing", "Four Sharing"].map((label, tierIdx) => {
              const tier = sharingBreakdownSummary.find((t) => t.sharingType === label) || {
                sharingType: label,
                capacity: tierIdx + 1,
                studentCount: 0,
                unitFee: 0,
                isFeeConfigured: false,
                totalFeeAmount: 0,
                collectedAmount: 0,
                pendingAmount: 0,
              };
              return (
                <div
                  key={`card-${label}`}
                  style={{
                    background: "var(--cms-surface)",
                    border: "1px solid var(--cms-border)",
                    borderRadius: 12,
                    padding: "12px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--cms-muted)", textTransform: "uppercase" }}>
                      {label} Students
                    </span>
                    {tier.isFeeConfigured ? (
                      <span style={{ fontSize: 11, fontWeight: 700, color: "var(--cms-primary)" }}>
                        ₹{Number(tier.unitFee || 0).toLocaleString()}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setModal({ isOpen: true, type: "feeConfig", mode: "add", data: { sharingType: label, capacity: tier.capacity } })}
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: "var(--cms-amber)",
                          background: "var(--cms-amber-soft)",
                          border: "1px solid var(--cms-amber)",
                          borderRadius: 6,
                          padding: "1px 6px",
                          cursor: "pointer",
                        }}
                      >
                        Fee Not Configured
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: "var(--cms-text)" }}>
                      {tier.studentCount} <span style={{ fontSize: 12, fontWeight: 600, color: "var(--cms-muted)" }}>Student{tier.studentCount === 1 ? "" : "s"}</span>
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: tier.totalFeeAmount > 0 ? "var(--cms-primary)" : "var(--cms-muted)" }}>
                      Total: ₹{Number(tier.totalFeeAmount || 0).toLocaleString()}
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--cms-muted)" }}>
                    Collected: <strong style={{ color: "var(--cms-green)" }}>₹{tier.collectedAmount.toLocaleString()}</strong> • Pending: <strong style={{ color: tier.pendingAmount > 0 ? "var(--cms-red)" : "var(--cms-muted)" }}>₹{tier.pendingAmount.toLocaleString()}</strong>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="cms-hostel-compact-card">
            <div className="cms-hostel-table-scroll">
              <table className="cms-hostel-compact-table">
                <thead>
                  <tr>
                    <th>SHARING TYPE</th>
                    <th>ROOMS</th>
                    <th>TOTAL BEDS</th>
                    <th>OCCUPIED / AVAILABLE</th>
                    <th>FEE RATE / STUDENT</th>
                    <th>HOSTEL STUDENTS</th>
                    <th>TOTAL SHARING FEE</th>
                    <th>COLLECTED</th>
                    <th>PENDING</th>
                  </tr>
                </thead>
                <tbody>
                  {sharingBreakdownSummary.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: "center", padding: "24px 16px", color: "var(--cms-muted)", fontSize: 12 }}>
                        No room sharing configurations or fee tiers recorded yet.
                      </td>
                    </tr>
                  ) : (
                    sharingBreakdownSummary.map((tier) => (
                      <tr key={tier.sharingType}>
                        <td>
                          <strong style={{ color: "var(--cms-text)" }}>{tier.sharingType}</strong>
                        </td>
                        <td>{tier.roomsCount}</td>
                        <td>{tier.totalBeds}</td>
                        <td>
                          <span style={{ color: "var(--cms-amber)", fontWeight: 700 }}>{tier.occupiedBeds}</span>
                          {" / "}
                          <span style={{ color: "var(--cms-green)", fontWeight: 700 }}>{tier.availableBeds}</span>
                        </td>
                        <td style={{ fontWeight: 700 }}>
                          {tier.isFeeConfigured ? (
                            `₹${Number(tier.unitFee || 0).toLocaleString()}/mo`
                          ) : (
                            <button
                              type="button"
                              onClick={() => setModal({ isOpen: true, type: "feeConfig", mode: "add", data: { sharingType: tier.sharingType, capacity: tier.capacity } })}
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: "var(--cms-amber)",
                                background: "var(--cms-amber-soft)",
                                border: "1px solid var(--cms-amber)",
                                borderRadius: 6,
                                padding: "2px 8px",
                                cursor: "pointer",
                              }}
                            >
                              Fee Not Configured
                            </button>
                          )}
                        </td>
                        <td>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "2px 9px",
                              borderRadius: 9999,
                              fontSize: 11.5,
                              fontWeight: 700,
                              background: "var(--cms-info-soft)",
                              color: "var(--cms-info)",
                            }}
                          >
                            {tier.studentCount}
                          </span>
                        </td>
                        <td style={{ fontWeight: 700 }}>₹{tier.totalFeeAmount.toLocaleString()}</td>
                        <td style={{ fontWeight: 700, color: "var(--cms-green)" }}>₹{tier.collectedAmount.toLocaleString()}</td>
                        <td style={{ fontWeight: 700, color: tier.pendingAmount > 0 ? "var(--cms-red)" : "var(--cms-muted)" }}>
                          ₹{tier.pendingAmount.toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* 6. Hostel Block Overview & Analytics matching Screenshot 4 */}
        <div className="cms-dash-block-section">
          {/* Section Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, position: "relative", zIndex: 40 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.95rem", fontWeight: 800, color: "var(--cms-text)" }}>
              <Building2 size={18} style={{ color: "var(--cms-primary)" }} />
              <span>Hostel Block Overview &amp; Analytics</span>
            </div>
            <HostelBlockDropdown
              blocks={enrichedBlocks}
              selectedBlockId={dashBlockSearch}
              onSelectBlock={(blockId) => {
                setDashBlockSearch(blockId);
                setDashBlockPage(1);
                if (blockId) {
                  setDashSelectedBlockId(blockId);
                }
              }}
              isLoading={isLoading}
            />
          </div>

          {/* Selected Block Banner matching Screenshot 4 */}
          {Boolean(selectedDashBlock && (selectedDashBlock.id || selectedDashBlock.name)) && (
            <div className="cms-dash-block-banner">
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 800, fontSize: "0.95rem", color: "var(--cms-text)" }}>
                <span>{selectedDashBlock.name}</span>
                <span style={{ color: "var(--cms-muted)", fontWeight: 600 }}>({selectedDashBlock.code})</span>
                <span>•</span>
                <span style={{ color: "var(--cms-primary)" }}>{selectedDashBlock.type}</span>
              </div>
              {selectedDashBlock.description && (
                <p style={{ margin: 0, fontSize: 12, color: "var(--cms-muted)" }}>
                  {selectedDashBlock.description}
                </p>
              )}
              <div className="cms-dash-block-badges">
                <span className="cms-dash-badge-pill">Floors: <strong>{selectedDashBlock.floors}</strong></span>
                <span className="cms-dash-badge-pill">Rooms: <strong>{selectedDashBlock.totalRooms}</strong></span>
                <span className="cms-dash-badge-pill">
                  Occupied: <strong style={{ color: "var(--cms-amber)" }}>{selectedDashBlock.occupiedBeds}</strong>
                </span>
                <span className="cms-dash-badge-pill">
                  Vacant: <strong style={{ color: "var(--cms-green)" }}>{selectedDashBlock.vacantBeds}</strong>
                </span>
                <span className="cms-dash-badge-pill">
                  Warden: <strong>{selectedDashBlock.warden || "Unassigned"}</strong> {selectedDashBlock.wardenPhone && selectedDashBlock.wardenPhone !== "-" ? `(${selectedDashBlock.wardenPhone})` : ""}
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--cms-green)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                  • Active Status
                </span>
              </div>
            </div>
          )}

          {/* 7-Block Analytics Table matching Screenshot 4 */}
          <div className="cms-hostel-compact-card">
            <div className="cms-hostel-table-scroll">
              <table className="cms-hostel-compact-table">
                <thead>
                  <tr>
                    <th>BLOCK NAME &amp; CODE</th>
                    <th>TYPE</th>
                    <th>FLOORS</th>
                    <th>ROOMS</th>
                    <th>TOTAL BEDS</th>
                    <th>OCCUPIED</th>
                    <th>VACANT</th>
                    <th>WARDEN &amp; CONTACT</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {currentBlocksPage.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: "center", padding: "32px 16px", color: "var(--cms-muted)", fontSize: 12 }}>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                          <Building2 size={22} style={{ opacity: 0.4 }} />
                          <span>No hostel blocks available</span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    currentBlocksPage.map((b) => {
                      const isSelected = String(b.id) === String(dashSelectedBlockId) || b.code === dashSelectedBlockId;
                      return (
                        <tr
                          key={b.id}
                          onClick={() => setDashSelectedBlockId(b.id)}
                          style={{
                            cursor: "pointer",
                            background: isSelected ? "var(--cms-primary-soft)" : "transparent",
                          }}
                        >
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--cms-primary)", flexShrink: 0 }} />
                              <strong style={{ color: "var(--cms-text)" }}>{b.name}</strong>
                              <span style={{ color: "var(--cms-muted)", fontSize: 11 }}>({b.code})</span>
                            </div>
                          </td>
                          <td>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                fontSize: 11.5,
                                fontWeight: 600,
                                color: b.type === "Girls" ? "var(--cms-info)" : "var(--cms-primary)",
                              }}
                            >
                              • {b.type}
                            </span>
                          </td>
                          <td>{b.floors}</td>
                          <td>{b.totalRooms}</td>
                          <td>{b.totalBeds}</td>
                          <td>
                            <strong style={{ color: "var(--cms-amber)" }}>{b.occupiedBeds}</strong>
                          </td>
                          <td>
                            <strong style={{ color: "var(--cms-green)" }}>{b.vacantBeds}</strong>
                          </td>
                          <td style={{ fontSize: 12 }}>
                            {b.warden} <span style={{ color: "var(--cms-muted)" }}>{b.wardenPhone}</span>
                          </td>
                          <td>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                padding: "2px 8px",
                                borderRadius: 9999,
                                border: "1px solid var(--cms-green)",
                                color: "var(--cms-green)",
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              • Active
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {filteredDashBlocks.length > 0 && (
              <HostelPagination
                currentPage={dashBlockPage}
                totalItems={filteredDashBlocks.length}
                pageSize={pageSize}
                onPageChange={setDashBlockPage}
                itemLabel="records"
              />
            )}
          </div>
        </div>

        {/* 7. Bottom Split Section matching Screenshot 5 (2 Columns) */}
        <div className="cms-dash-split-grid">
          {/* Left: RECENT BED ALLOCATIONS */}
          <div className="cms-dash-split-card">
            <div className="cms-dash-split-head">
              <div className="cms-dash-split-title">
                <CheckCircle2 size={16} style={{ color: "var(--cms-primary)" }} />
                <span>RECENT BED ALLOCATIONS</span>
              </div>
              <button
                type="button"
                className="cms-dash-split-link"
                onClick={() => {
                  if (isWardenRoute) {
                    navigate("/warden-dashboard/allocations");
                  } else {
                    navigateHostelView("students", "allocations");
                  }
                }}
              >
                View All &gt;
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {recentAllocationsList.length === 0 ? (
                <div style={{ textAlign: "center", padding: "24px 10px", color: "var(--cms-muted)", fontSize: 12 }}>
                  No recent bed allocations recorded.
                </div>
              ) : (
                recentAllocationsList.map((item) => (
                  <div key={item.id} className="cms-dash-item-row">
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ color: "var(--cms-primary)", display: "flex", alignItems: "center" }}>
                        <BedDouble size={18} />
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--cms-text)" }}>
                          {item.studentName}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--cms-muted)" }}>
                          {item.admissionNo} • {item.blockName || item.block || "Hostel"} • {item.roomBadge || item.room || "-"}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        background: "var(--cms-subtle)",
                        border: "1px solid var(--cms-border)",
                        color: "var(--cms-muted)",
                        borderRadius: 9999,
                        padding: "2px 8px",
                        fontSize: 11,
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.joinDate || "-"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right: ACTIVE OUTPASS & LEAVE REQUESTS */}
          <div className="cms-dash-split-card">
            <div className="cms-dash-split-head">
              <div className="cms-dash-split-title">
                <AlertCircle size={16} style={{ color: "var(--cms-amber)" }} />
                <span>ACTIVE OUTPASS &amp; LEAVE REQUESTS</span>
              </div>
              <button
                type="button"
                className="cms-dash-split-link"
                onClick={() => {
                  if (isWardenRoute) {
                    navigate("/warden-dashboard/leave-requests");
                  } else {
                    navigateHostelView("students", "outpasses");
                  }
                }}
              >
                View All &gt;
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {dashOutpassesList.length === 0 ? (
                <div style={{ textAlign: "center", padding: "24px 10px", color: "var(--cms-muted)", fontSize: 12 }}>
                  No active outpass or leave requests.
                </div>
              ) : (
                dashOutpassesList.map((item) => {
                  const statusNormalized = (item.status || "").toLowerCase();
                  const isPending = statusNormalized.includes("pending");
                  const isApproved = statusNormalized.includes("approve");
                  const isRejected = statusNormalized.includes("reject");
                  const formattedDate = item.departureDate || (typeof item.outDate === "string" ? item.outDate.split("T")[0] : String(item.outDate || "").split("T")[0] || "-");

                  return (
                    <div key={item.id} className="cms-dash-item-row">
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                        <div style={{ color: isApproved ? "var(--cms-green)" : isRejected ? "var(--cms-red)" : "var(--cms-amber)", display: "flex", alignItems: "center" }}>
                          <Clock size={18} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span style={{ fontSize: 13, fontWeight: 700, color: "var(--cms-text)" }}>
                              {item.studentName}
                            </span>
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                borderRadius: 9999,
                                padding: "1px 7px",
                                background: isApproved
                                  ? "var(--cms-green-soft)"
                                  : isRejected
                                  ? "var(--cms-red-soft)"
                                  : "var(--cms-amber-soft)",
                                color: isApproved
                                  ? "var(--cms-green)"
                                  : isRejected
                                  ? "var(--cms-red)"
                                  : "var(--cms-amber)",
                              }}
                            >
                              {item.status}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: "var(--cms-muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {item.requestType || item.outpassType || "Outpass"} • {item.roomNo || item.roomNumber || "-"}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {isPending && (
                          <>
                            <button
                              type="button"
                              className="cms-dash-btn-approve"
                              onClick={() => handleUpdateOutpassStatus(item.id, "Approved")}
                            >
                              <Check size={13} /> Approve
                            </button>
                            <button
                              type="button"
                              className="cms-dash-btn-reject"
                              onClick={() => handleUpdateOutpassStatus(item.id, "Rejected")}
                            >
                              <X size={13} /> Reject
                            </button>
                          </>
                        )}
                        <span
                          style={{
                            background: "var(--cms-subtle)",
                            border: "1px solid var(--cms-border)",
                            color: "var(--cms-muted)",
                            borderRadius: 9999,
                            padding: "2px 8px",
                            fontSize: 11,
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {formattedDate}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // 2. Hostel Blocks
  const renderHostelBlocks = () => {
    const isHostelSelected = !filterBlock || filterBlock === "all" || Boolean(filterBlock);

    const filtered = enrichedBlocks.filter((b) => {
      const q = searchQuery.toLowerCase().trim();
      const matchQ =
        !q ||
        String(b.name || "").toLowerCase().includes(q) ||
        String(b.code || "").toLowerCase().includes(q) ||
        String(b.warden || "").toLowerCase().includes(q) ||
        String(b.type || "").toLowerCase().includes(q);
      const matchBlock =
        !filterBlock ||
        filterBlock === "all" ||
        b.code === filterBlock ||
        String(b.id) === String(filterBlock) ||
        b.name === filterBlock;
      return matchQ && matchBlock;
    });

    // Pagination (10 blocks per page)
    const blocksPerPage = 10;
    const totalPages = Math.max(1, Math.ceil(filtered.length / blocksPerPage));
    const currentPageClamped = Math.min(Math.max(1, blocksCurrentPage), totalPages);
    const startIndex = (currentPageClamped - 1) * blocksPerPage;
    const endIndex = Math.min(startIndex + blocksPerPage, filtered.length);
    const paginatedBlocks = filtered.slice(startIndex, endIndex);

    return (
      <div className="cms-card">
        <div className="cms-card-head">
          <div>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Hostel Blocks</h3>
            <p style={{ margin: 0, color: "var(--cms-muted)", fontSize: 12 }}>
              Configure physical residences, gender assignments, and floor capacity
            </p>
          </div>
          <button
            type="button"
            className="cms-btn cms-btn-primary"
            onClick={() => setModal({ isOpen: true, type: "block", mode: "add", data: null })}
          >
            <Plus size={15} /> Add Block
          </button>
        </div>
        <div className="cms-card-body">
          <div className="cms-hostel-toolbar">
            <div className="cms-hostel-search">
              <Search size={15} />
              <input
                placeholder="Search by name or code..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="cms-hostel-toolbar-actions" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--cms-muted)" }}>Filter:</span>
              <select
                className="cms-hostel-select"
                value={filterBlock}
                onChange={(e) => setFilterBlock(e.target.value)}
                style={{ minWidth: 230 }}
              >
                <option value="">Select Hostel...</option>
                <option value="all">All Hostels</option>
                {Array.from(new Map(blocks.map((b) => [String(b.id || b.code), b])).values()).map((b) => (
                  <option key={b.id || b.code} value={b.code}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="cms-btn cms-btn-ghost"
                onClick={() => {
                  if (!isHostelSelected) {
                    showToast("Please select a hostel filter first", "info");
                    return;
                  }
                  exportCsv("hostel-blocks.csv", filtered, [
                    { key: "code", label: "Block Code" },
                    { key: "name", label: "Block Name" },
                    { key: "type", label: "Category" },
                    { key: "floors", label: "Floors" },
                    { key: "totalRooms", label: "Rooms" },
                    { key: "totalBeds", label: "Total Beds" },
                    { key: "occupiedBeds", label: "Occupied Beds" },
                    { key: "vacantBeds", label: "Vacant Beds" },
                    { key: "warden", label: "Resident Warden" },
                    { key: "status", label: "Status" },
                  ]);
                }}
              >
                <Download size={15} /> Export
              </button>
            </div>
          </div>

          {!isHostelSelected ? (
            <div className="cms-hostel-filter-empty-state">
              <div className="cms-hostel-filter-empty-icon">
                <Building2 size={28} />
              </div>
              <h4 className="cms-hostel-filter-empty-title">Select a Filter Option</h4>
              <p className="cms-hostel-filter-empty-desc">
                Please select an option from the dropdown above to view hostel blocks.
              </p>
            </div>
          ) : (
            <div className="cms-hostel-compact-card" style={{ border: "1px solid var(--cms-border)", borderRadius: 12, overflow: "hidden", background: "var(--cms-surface)" }}>
              <div style={{ width: "100%", overflowX: "auto" }}>
                <table className="cms-hostel-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Block Name</th>
                    <th>Category</th>
                    <th>Floors</th>
                    <th>Rooms</th>
                    <th>Total Beds</th>
                    <th>Occupied / Vacant</th>
                    <th>Resident Warden</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="cms-hostel-empty">
                        No hostel blocks found matching filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedBlocks.map((b) => (
                      <tr key={b.id}>
                        <td style={{ fontWeight: 700, color: "var(--cms-primary)" }}>{b.code}</td>
                        <td>
                          <strong>{b.name}</strong>
                        </td>
                        <td>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: 6,
                              background: "var(--cms-subtle)",
                              fontSize: 11.5,
                              fontWeight: 600,
                            }}
                          >
                            {b.type}
                          </span>
                        </td>
                        <td>{b.floors || 1} Floors</td>
                        <td>{rooms.filter((r) => String(r.hostelId) === String(b.id) || r.block === b.code || r.blockName === b.name).length} Rooms</td>
                        <td>{beds.filter((bd) => String(bd.hostelId) === String(b.id) || rooms.some((r) => Number(r.id) === Number(bd.roomId) && String(r.hostelId) === String(b.id))).length || rooms.filter((r) => String(r.hostelId) === String(b.id) || r.block === b.code).reduce((sum, r) => sum + (r.capacity || 0), 0)} Beds</td>
                        <td>
                          <span style={{ color: "var(--cms-amber)", fontWeight: 600 }}>
                            {b.occupiedBeds || allocations.filter((a) => isActiveAllocationStatus(a.status) && (String(a.hostelId) === String(b.id) || a.blockName === b.name || a.blockCode === b.code)).length} Occ
                          </span>{" "}
                          /{" "}
                          <span style={{ color: "var(--cms-green)", fontWeight: 600 }}>
                            {b.vacantBeds ?? Math.max(0, (beds.filter((bd) => String(bd.hostelId) === String(b.id)).length || rooms.filter((r) => String(r.hostelId) === String(b.id)).reduce((sum, r) => sum + (r.capacity || 0), 0)) - (allocations.filter((a) => isActiveAllocationStatus(a.status) && (String(a.hostelId) === String(b.id) || a.blockName === b.name || a.blockCode === b.code)).length))} Vac
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {wardens.find((w) => (w.status || "").toLowerCase() === "active" && (String(w.hostelId) === String(b.id) || (w.assignedHostels || "").includes(b.name)))?.name || b.warden || "Unassigned"}
                          </div>
                          <small style={{ color: "var(--cms-muted)" }}>
                            {wardens.find((w) => (w.status || "").toLowerCase() === "active" && (String(w.hostelId) === String(b.id) || (w.assignedHostels || "").includes(b.name)))?.phone || b.wardenPhone || "-"}
                          </small>
                        </td>
                        <td>
                          <StatusBadge value={b.status} />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div className="cms-hostel-actions" style={{ justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className="cms-action-btn"
                              title="View details"
                              onClick={() => setModal({ isOpen: true, type: "block", mode: "view", data: b })}
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              type="button"
                              className="cms-action-btn"
                              title="Edit block"
                              onClick={() => setModal({ isOpen: true, type: "block", mode: "edit", data: b })}
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              className="cms-action-btn danger"
                              title="Delete block"
                              onClick={() => handleDeleteBlock(b)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {filtered.length > 0 && (
              <HostelPagination
                currentPage={blocksCurrentPage}
                totalItems={filtered.length}
                pageSize={blocksPerPage}
                onPageChange={setBlocksCurrentPage}
                itemLabel="blocks"
              />
            )}
          </div>
        )}
        </div>
      </div>
    );
  };

  // ── Tab 2: Room Categories Master ──────────────────────────────────
  const renderRoomCategories = () => {
    const filtered = enrichedCategories.filter((c) => {
      const q = searchQuery.toLowerCase().trim();
      const cType = String(c.type || "").toLowerCase();
      const matchQ =
        !q ||
        String(c.name || "").toLowerCase().includes(q) ||
        String(c.specification || "").toLowerCase().includes(q) ||
        cType.includes(q);
      const isAc = (cType.includes("ac") || String(c.acType || "").toLowerCase() === "ac") && !cType.includes("non-ac");
      const matchAc =
        !filterAcType ||
        filterAcType === "all" ||
        (filterAcType === "AC" && isAc) ||
        (filterAcType === "Non-AC" && !isAc);
      return matchQ && matchAc;
    });

    // Pagination (10 categories per page)
    const categoriesPerPage = 10;
    const totalPages = Math.max(1, Math.ceil(filtered.length / categoriesPerPage));
    const currentPageClamped = Math.min(Math.max(1, categoriesCurrentPage), totalPages);
    const startIndex = (currentPageClamped - 1) * categoriesPerPage;
    const endIndex = Math.min(startIndex + categoriesPerPage, filtered.length);
    const paginatedCategories = filtered.slice(startIndex, endIndex);

    return (
      <div className="cms-room-categories-view" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Header */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Layers size={22} style={{ color: "var(--cms-primary)" }} />
            <div>
              <h2 style={{ fontSize: 20, fontWeight: 900, margin: 0, color: "var(--cms-text)" }}>
                Room Categories
              </h2>
              <p style={{ margin: "2px 0 0 0", color: "var(--cms-muted)", fontSize: 12 }}>
                Define room accommodation tiers, standard tariffs, sharing configurations, and amenities
              </p>
            </div>
          </div>
          <button
            type="button"
            className="cms-btn cms-btn-primary"
            onClick={() => setModal({ isOpen: true, type: "roomType", mode: "add", data: null })}
            style={{ borderRadius: 12, display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 700, padding: "8px 18px" }}
          >
            <Plus size={16} /> Add Room Type
          </button>
        </div>

        {/* Category Cards Overview */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: 12,
          }}
        >
          {enrichedCategories.map((cat) => (
            <div
              key={cat.id}
              className="cms-card"
              style={{
                padding: "14px 16px",
                borderRadius: 14,
                boxShadow: "var(--cms-shadow)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
                background: "var(--cms-surface)",
                border: "1px solid var(--cms-border)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
                <div>
                  <strong style={{ fontSize: 13.5, color: "var(--cms-text)" }}>{cat.name}</strong>
                  <div style={{ fontSize: 11, color: "var(--cms-muted)" }}>{cat.type}</div>
                </div>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    padding: "2px 7px",
                    borderRadius: 6,
                    background: cat.acType === "AC" ? "rgba(59, 130, 246, 0.12)" : "rgba(100, 116, 139, 0.12)",
                    color: cat.acType === "AC" ? "#2563eb" : "#475569",
                    flexShrink: 0,
                  }}
                >
                  {cat.acType || (cat.type?.includes("AC") && !cat.type?.includes("Non-AC") ? "AC" : "Non-AC")}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                <span style={{ fontWeight: 800, color: "var(--cms-primary)" }}>{cat.fee}</span>
                <span style={{ color: "var(--cms-muted)", fontWeight: 600 }}>
                  {cat.totalRooms} Rooms • {cat.totalBeds} Beds
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--cms-border)", paddingTop: 8, marginTop: 2 }}>
                <span style={{ fontSize: 11, color: "var(--cms-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 140 }}>
                  {cat.blocks}
                </span>
                <div style={{ display: "flex", gap: 4 }}>
                  <button
                    type="button"
                    className="cms-action-btn"
                    title="View category"
                    style={{ width: 26, height: 26 }}
                    onClick={() => setModal({ isOpen: true, type: "category", mode: "view", data: cat })}
                  >
                    <Eye size={13} />
                  </button>
                  <button
                    type="button"
                    className="cms-action-btn"
                    title="Edit category"
                    style={{ width: 26, height: 26 }}
                    onClick={() => setModal({ isOpen: true, type: "category", mode: "edit", data: cat })}
                  >
                    <Edit3 size={13} />
                  </button>
                  <button
                    type="button"
                    className="cms-action-btn danger"
                    title="Delete category"
                    style={{ width: 26, height: 26 }}
                    onClick={() => handleDeleteCategory(cat)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div
          className="cms-card"
          style={{
            padding: "12px 18px",
            borderRadius: 18,
            boxShadow: "var(--cms-shadow)",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div
              className="cms-hostel-search"
              style={{
                minWidth: 260,
                flex: "1 1 260px",
                maxWidth: 420,
              }}
            >
              <Search size={15} style={{ color: "var(--cms-muted)" }} />
              <input
                type="text"
                placeholder="Search by category or specification..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ width: "100%" }}
              />
            </div>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <select
                className="cms-hostel-select"
                value={filterAcType}
                onChange={(e) => setFilterAcType(e.target.value)}
                style={{ minWidth: 200, borderRadius: 10, fontWeight: 600 }}
              >
                <option value="all">All Options</option>
                <option value="AC">AC Accommodation</option>
                <option value="Non-AC">Non-AC Standard</option>
              </select>
              <button
                type="button"
                className="cms-btn cms-btn-ghost"
                style={{ borderRadius: 10, padding: "7px 12px", fontSize: 12 }}
                onClick={() =>
                  exportCsv("room-categories.csv", filtered, [
                    { key: "name", label: "Category Name" },
                    { key: "type", label: "Tier Type" },
                    { key: "capacity", label: "Bed Capacity" },
                    { key: "fee", label: "Monthly Tariff" },
                    { key: "totalRooms", label: "Total Rooms" },
                    { key: "totalBeds", label: "Total Beds" },
                    { key: "blocks", label: "Available Blocks" },
                    { key: "status", label: "Status" },
                  ])
                }
              >
                <Download size={14} /> Export
              </button>
            </div>
          </div>
        </div>

        {/* Table */}
        {filtered.length === 0 ? (
          <div
            className="cms-card"
            style={{
              padding: "48px 20px",
              borderRadius: 20,
              textAlign: "center",
              color: "var(--cms-muted)",
              fontSize: 13,
            }}
          >
            <p style={{ margin: "0 0 12px 0", fontWeight: 600 }}>No room categories found matching filter.</p>
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              onClick={() => {
                setSearchQuery("");
                setFilterAcType("all");
              }}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="cms-hostel-compact-card" style={{ border: "1px solid var(--cms-border)", borderRadius: 12, overflow: "hidden", background: "var(--cms-surface)" }}>
            <div style={{ width: "100%", overflowX: "auto" }}>
              <table className="cms-hostel-table" style={{ width: "100%", minWidth: 800 }}>
              <thead>
                <tr>
                  <th>Category Name</th>
                  <th>Tier Type</th>
                  <th>Capacity</th>
                  <th>Monthly Tariff</th>
                  <th>Rooms</th>
                  <th>Total Beds</th>
                  <th>Available In Blocks</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedCategories.map((cat) => (
                  <tr key={cat.id}>
                    <td>
                      <strong>{cat.name}</strong>
                      <div style={{ fontSize: 11, color: "var(--cms-muted)" }}>{cat.specification}</div>
                    </td>
                    <td>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: 6,
                          background: cat.acType === "AC" ? "rgba(59, 130, 246, 0.12)" : "rgba(100, 116, 139, 0.12)",
                          color: cat.acType === "AC" ? "#2563eb" : "#475569",
                          fontWeight: 700,
                          fontSize: 11.5,
                        }}
                      >
                        {cat.type}
                      </span>
                    </td>
                    <td>{cat.capacity} Person(s)</td>
                    <td style={{ fontWeight: 700, color: "var(--cms-primary)" }}>{cat.fee}</td>
                    <td>{cat.totalRooms} Rooms</td>
                    <td>{cat.totalBeds} Beds</td>
                    <td style={{ maxWidth: 200, fontSize: 11.5 }}>{cat.blocks}</td>
                    <td>
                      <StatusBadge value={cat.status} />
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div className="cms-hostel-actions" style={{ justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className="cms-action-btn"
                          title="View category"
                          onClick={() => setModal({ isOpen: true, type: "category", mode: "view", data: cat })}
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          className="cms-action-btn"
                          title="Edit category"
                          onClick={() => setModal({ isOpen: true, type: "category", mode: "edit", data: cat })}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="cms-action-btn danger"
                          title="Delete category"
                          onClick={() => handleDeleteCategory(cat)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {filtered.length > 0 && (
            <HostelPagination
              currentPage={categoriesCurrentPage}
              totalItems={filtered.length}
              pageSize={categoriesPerPage}
              onPageChange={setCategoriesCurrentPage}
              itemLabel="categories"
            />
          )}
        </div>
      )}
      </div>
    );
  };

  // ── Tab 3: Rooms & Bed Allocation ──────────────────────────────────
  const renderRooms = () => {
    // Floor matcher helper (supports "Ground Floor", "1st Floor", "Floor 1", etc.)
    const isFloorMatch = (roomFloor, filterVal) => {
      if (!filterVal || filterVal === "all") return true;
      if (!roomFloor) return false;
      const rLower = String(roomFloor).toLowerCase().trim();
      const fLower = String(filterVal).toLowerCase().trim();
      if (rLower === fLower) return true;
      if (rLower.includes("ground") && (fLower.includes("ground") || fLower.includes("0"))) return true;
      const rDigit = rLower.match(/\d+/)?.[0];
      const fDigit = fLower.match(/\d+/)?.[0];
      if (rDigit && fDigit) return rDigit === fDigit;
      return rLower.includes(fLower) || fLower.includes(rLower);
    };

    // Calculate available floors dynamically based on selected hostel block with canonical deduplication
    const availableFloors = (() => {
      const floorSet = new Set();
      if (filterHostelRooms && filterHostelRooms !== "all") {
        const b = blocks.find((blk) => String(blk.id) === String(filterHostelRooms) || blk.code === filterHostelRooms || blk.name === filterHostelRooms);
        if (b) {
          const count = Math.max(1, Number(b.floors || 2));
          for (let i = 0; i < count; i++) {
            floorSet.add(i === 0 ? "Ground Floor" : i === 1 ? "1st Floor" : i === 2 ? "2nd Floor" : i === 3 ? "3rd Floor" : `${i}th Floor`);
          }
        }
        rooms
          .filter((r) => String(r.hostelId) === String(filterHostelRooms) || (b && (String(r.hostelId) === String(b.id) || r.block === b.code || r.block === b.name || r.blockName === b.name || r.blockName === b.code)))
          .forEach((r) => {
            if (r.floor) floorSet.add(normalizeFloorName(r.floor));
          });
      } else {
        ["Ground Floor", "1st Floor", "2nd Floor", "3rd Floor", "4th Floor"].forEach((f) => floorSet.add(f));
        rooms.forEach((r) => {
          if (r.floor) floorSet.add(normalizeFloorName(r.floor));
        });
      }
      return sortFloorLabels(Array.from(floorSet));
    })();

    // Helper: Determine if a room is AC or Non-AC
    const isRoomAc = (r) => {
      if (!r) return false;
      const rAc = String(r.acType || "").trim().toLowerCase();
      if (rAc === "ac") return true;
      if (rAc === "non-ac") return false;
      const rType = String(r.type || "").trim().toLowerCase();
      const rSpec = String(r.roomTypeSpecification || "").trim().toLowerCase();
      if ((rType.includes("ac") || rSpec.includes("ac")) && !rType.includes("non-ac") && !rSpec.includes("non-ac")) return true;
      const matchedCat = categories.find((c) =>
        (r.roomTypeId && String(c.id) === String(r.roomTypeId)) ||
        c.name === r.type ||
        (c.specification && c.specification === r.roomTypeSpecification)
      );
      if (matchedCat) {
        const cAc = String(matchedCat.acType || "").trim().toLowerCase();
        if (cAc === "ac") return true;
        if (cAc === "non-ac") return false;
        const cName = String(matchedCat.name || "").trim().toLowerCase();
        const cType = String(matchedCat.type || "").trim().toLowerCase();
        if ((cName.includes("ac") || cType.includes("ac")) && !cName.includes("non-ac") && !cType.includes("non-ac")) return true;
      }
      return false;
    };

    const totalRoomsCount = rooms.length;
    const acRoomsCount = rooms.filter((r) => isRoomAc(r)).length;
    const nonAcRoomsCount = totalRoomsCount - acRoomsCount;
    const occupiedBedsCount = beds.filter((b) => (b.bedStatus || "").toLowerCase() === "occupied").length;
    const availableBedsCount = Math.max(0, beds.length - occupiedBedsCount);

    // Filter rooms by query, hostel block, floor, and AC/Non-AC type
    const filtered = rooms.filter((r) => {
      const q = searchQuery.toLowerCase().trim();
      const matchQ =
        !q ||
        String(r.roomNo || "").toLowerCase().includes(q) ||
        String(r.blockName || "").toLowerCase().includes(q) ||
        String(r.block || "").toLowerCase().includes(q) ||
        String(r.type || "").toLowerCase().includes(q) ||
        String(r.floor || "").toLowerCase().includes(q);

      const b = blocks.find((blk) => String(blk.id) === String(filterHostelRooms) || blk.code === filterHostelRooms || blk.name === filterHostelRooms);
      const matchBlock =
        !filterHostelRooms ||
        filterHostelRooms === "all" ||
        String(r.hostelId) === String(filterHostelRooms) ||
        (b && (
          String(r.hostelId) === String(b.id) ||
          r.block === b.code ||
          r.block === b.name ||
          r.blockName === b.name ||
          r.blockName === b.code
        ));

      const matchFloor = isFloorMatch(r.floor, filterFloor);

      const matchAc = (() => {
        if (!filterAcType || filterAcType === "all") return true;
        const isAc = isRoomAc(r);
        if (filterAcType === "AC") return isAc;
        if (filterAcType === "Non-AC") return !isAc;
        return true;
      })();

      return matchQ && matchBlock && matchFloor && matchAc;
    });

    // Pagination (10 records per page as requested)
    const roomsPerPage = 10;
    const totalPages = Math.max(1, Math.ceil(filtered.length / roomsPerPage));
    const currentPageClamped = Math.min(Math.max(1, roomsCurrentPage), totalPages);
    const startIndex = (currentPageClamped - 1) * roomsPerPage;
    const endIndex = Math.min(startIndex + roomsPerPage, filtered.length);
    const paginatedRooms = filtered.slice(startIndex, endIndex);

    return (
      <div className="cms-rooms-view" style={{ display: "flex", flexDirection: "column", gap: 16, width: "100%", maxWidth: "100%", minWidth: 0, boxSizing: "border-box" }}>
        {/* Main Header with Primary Action Button: + Add New Room */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, width: "100%", maxWidth: "100%", minWidth: 0, boxSizing: "border-box" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Home size={22} style={{ color: "var(--cms-primary)" }} />
            <div>
              <h2 style={{ fontSize: 20, fontWeight: 900, margin: 0, color: "var(--cms-text)" }}>
                Rooms &amp; Bed Allocation
              </h2>
              <p style={{ margin: "2px 0 0 0", color: "var(--cms-muted)", fontSize: 12 }}>
                Physical room inventory, AC &amp; Non-AC classifications, floor locations, and bed layouts
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="cms-btn cms-btn-primary"
              onClick={() => setModal({ isOpen: true, type: "room", mode: "add", data: null })}
              style={{ borderRadius: 12, display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 700, padding: "8px 20px", boxShadow: "0 4px 12px rgba(82, 110, 52, 0.2)" }}
            >
              <Plus size={16} /> Add New Room
            </button>
          </div>
        </div>

        {/* Quick Room Classification & Inventory Overview Bar */}
        <div
          className="cms-card"
          style={{
            padding: "14px 20px",
            borderRadius: 16,
            background: "var(--cms-surface)",
            border: "1px solid var(--cms-border)",
            boxShadow: "var(--cms-shadow)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: "var(--cms-muted)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Room Types:
            </span>

            {/* All Rooms Pill */}
            <button
              type="button"
              className={`cms-btn ${filterAcType === "all" ? "cms-btn-primary" : "cms-btn-ghost"}`}
              onClick={() => {
                setFilterAcType("all");
                setRoomsCurrentPage(1);
              }}
              style={{
                borderRadius: 10,
                padding: "6px 14px",
                fontSize: 12.5,
                fontWeight: filterAcType === "all" ? 800 : 600,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                border: filterAcType === "all" ? "2px solid var(--cms-primary)" : "1px solid var(--cms-border)",
              }}
            >
              <span>All Rooms</span>
              <span
                style={{
                  fontSize: 11,
                  padding: "2px 7px",
                  borderRadius: 6,
                  background: filterAcType === "all" ? "rgba(255,255,255,0.25)" : "var(--cms-subtle)",
                  color: filterAcType === "all" ? "#fff" : "var(--cms-text)",
                  fontWeight: 800,
                }}
              >
                {totalRoomsCount}
              </span>
            </button>

            {/* AC Rooms Pill */}
            <button
              type="button"
              className={`cms-btn ${filterAcType === "AC" ? "cms-btn-primary" : "cms-btn-ghost"}`}
              onClick={() => {
                setFilterAcType("AC");
                setRoomsCurrentPage(1);
              }}
              style={{
                borderRadius: 10,
                padding: "6px 14px",
                fontSize: 12.5,
                fontWeight: filterAcType === "AC" ? 800 : 600,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                border: filterAcType === "AC" ? "2px solid #2563eb" : "1px solid var(--cms-border)",
                background: filterAcType === "AC" ? "#2563eb" : undefined,
                color: filterAcType === "AC" ? "#fff" : undefined,
              }}
            >
              <span>❄️ AC Rooms</span>
              <span
                style={{
                  fontSize: 11,
                  padding: "2px 7px",
                  borderRadius: 6,
                  background: filterAcType === "AC" ? "rgba(255,255,255,0.25)" : "rgba(59, 130, 246, 0.12)",
                  color: filterAcType === "AC" ? "#fff" : "#2563eb",
                  fontWeight: 800,
                }}
              >
                {acRoomsCount}
              </span>
            </button>

            {/* Non-AC Rooms Pill */}
            <button
              type="button"
              className={`cms-btn ${filterAcType === "Non-AC" ? "cms-btn-primary" : "cms-btn-ghost"}`}
              onClick={() => {
                setFilterAcType("Non-AC");
                setRoomsCurrentPage(1);
              }}
              style={{
                borderRadius: 10,
                padding: "6px 14px",
                fontSize: 12.5,
                fontWeight: filterAcType === "Non-AC" ? 800 : 600,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                border: filterAcType === "Non-AC" ? "2px solid #475569" : "1px solid var(--cms-border)",
                background: filterAcType === "Non-AC" ? "#475569" : undefined,
                color: filterAcType === "Non-AC" ? "#fff" : undefined,
              }}
            >
              <span>💨 Non-AC Rooms</span>
              <span
                style={{
                  fontSize: 11,
                  padding: "2px 7px",
                  borderRadius: 6,
                  background: filterAcType === "Non-AC" ? "rgba(255,255,255,0.25)" : "rgba(100, 116, 139, 0.12)",
                  color: filterAcType === "Non-AC" ? "#fff" : "#475569",
                  fontWeight: 800,
                }}
              >
                {nonAcRoomsCount}
              </span>
            </button>
          </div>

          {/* Real-time Bed Inventory Summary */}
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", fontSize: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--cms-primary)" }} />
              <span style={{ color: "var(--cms-muted)" }}>Total Beds:</span>
              <strong style={{ color: "var(--cms-text)" }}>{beds.length}</strong>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--cms-green)" }} />
              <span style={{ color: "var(--cms-muted)" }}>Available:</span>
              <strong style={{ color: "var(--cms-green)" }}>{availableBedsCount}</strong>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--cms-amber)" }} />
              <span style={{ color: "var(--cms-muted)" }}>Occupied:</span>
              <strong style={{ color: "var(--cms-amber)" }}>{occupiedBedsCount}</strong>
            </div>
          </div>
        </div>

        {/* Selected Room Type Filter Banner Indicator */}
        {filterAcType !== "all" && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 16px",
              background: "var(--cms-subtle, rgba(82, 110, 52, 0.08))",
              borderRadius: 12,
              border: "1px solid var(--cms-border)",
              fontSize: 13,
            }}
          >
            <span>
              Showing: <strong style={{ color: filterAcType === "AC" ? "#2563eb" : "#475569" }}>
                {filterAcType === "AC" ? "❄️ AC Rooms" : "💨 Non-AC Rooms"}
              </strong> ({filtered.length} rooms matched)
            </span>
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              style={{ padding: "4px 12px", fontSize: 11.5, borderRadius: 8, height: "auto", fontWeight: 700 }}
              onClick={() => {
                setFilterAcType("all");
                setRoomsCurrentPage(1);
              }}
            >
              Show All Rooms
            </button>
          </div>
        )}

        {/* Toolbar with Search and Filters */}
        <div
          className="cms-card"
          style={{
            padding: "12px 18px",
            borderRadius: 18,
            boxShadow: "var(--cms-shadow)",
            width: "100%",
            maxWidth: "100%",
            minWidth: 0,
            boxSizing: "border-box",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              width: "100%",
              maxWidth: "100%",
              minWidth: 0,
            }}
          >
            {/* Left: Search input */}
            <div
              className="cms-hostel-search"
              style={{
                minWidth: "min(240px, 100%)",
                flex: "1 1 240px",
                maxWidth: 400,
              }}
            >
              <Search size={15} style={{ color: "var(--cms-muted)" }} />
              <input
                type="text"
                placeholder="Search room number, hostel, AC/Non-AC..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ width: "100%" }}
              />
            </div>

            {/* Right: Filters & Tools */}
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, maxWidth: "100%", minWidth: 0 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: "var(--cms-text)" }}>Filter:</span>
              <select
                className="cms-hostel-select"
                value={filterHostelRooms}
                onChange={(e) => {
                  setFilterHostelRooms(e.target.value);
                  setFilterFloor("all");
                }}
                style={{ minWidth: 170, borderRadius: 10, fontWeight: 600 }}
              >
                <option value="all">All Hostels ({blocks.length})</option>
                {Array.from(new Map(blocks.map((b) => [String(b.id || b.code), b])).values()).map((b) => (
                  <option key={b.id || b.code} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>

              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Layers size={16} style={{ color: "var(--cms-primary)" }} />
                <select
                  className="cms-hostel-select"
                  value={filterFloor}
                  onChange={(e) => setFilterFloor(e.target.value)}
                  style={{ minWidth: 130, borderRadius: 10, fontWeight: 600 }}
                >
                  <option value="all">All Floors</option>
                  {availableFloors.map((fl) => (
                    <option key={fl} value={fl}>
                      {fl}
                    </option>
                  ))}
                </select>
              </div>

              <select
                className="cms-hostel-select"
                value={filterAcType}
                onChange={(e) => {
                  setFilterAcType(e.target.value);
                  setRoomsCurrentPage(1);
                }}
                style={{ minWidth: 160, borderRadius: 10, fontWeight: 600 }}
              >
                <option value="all">All Room Types ({totalRoomsCount})</option>
                <option value="AC">❄️ AC Rooms ({acRoomsCount})</option>
                <option value="Non-AC">💨 Non-AC Rooms ({nonAcRoomsCount})</option>
              </select>

              <button
                type="button"
                className="cms-btn cms-btn-ghost"
                style={{ borderRadius: 10, padding: "7px 12px", fontSize: 12 }}
                onClick={() =>
                  exportCsv("rooms-bed-allocation.csv", filtered, [
                    { key: "roomNo", label: "Room No" },
                    { key: "blockName", label: "Hostel Block" },
                    { key: "floor", label: "Floor Level" },
                    { key: "type", label: "Room Sharing" },
                    { key: "capacity", label: "Capacity" },
                    { key: "occupied", label: "Occupied Beds" },
                    { key: "fee", label: "Tariff" },
                    { key: "status", label: "Status" },
                  ])
                }
              >
                <Download size={14} /> Export
              </button>
            </div>
          </div>
        </div>

        {/* Rooms Table */}
        {filtered.length === 0 ? (
          <div
            className="cms-card"
            style={{
              padding: "48px 20px",
              borderRadius: 20,
              textAlign: "center",
              color: "var(--cms-muted)",
              fontSize: 13,
            }}
          >
            <p style={{ margin: "0 0 12px 0", fontWeight: 600 }}>No rooms found matching your filter criteria.</p>
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              onClick={() => {
                setSearchQuery("");
                setFilterHostelRooms("all");
                setFilterFloor("all");
                setFilterAcType("all");
                setRoomsCurrentPage(1);
              }}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="cms-hostel-compact-card" style={{ border: "1px solid var(--cms-border)", borderRadius: 12, overflow: "hidden", background: "var(--cms-surface)" }}>
            <div style={{ width: "100%", maxWidth: "100%", minWidth: 0, overflowX: "auto", WebkitOverflowScrolling: "touch", boxSizing: "border-box" }}>
              <table className="cms-hostel-table" style={{ width: "100%", minWidth: 900, borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th>Room No</th>
                  <th>Hostel Block</th>
                  <th>Floor</th>
                  <th>Room Sharing / Type</th>
                  <th>Capacity</th>
                  <th>Occupied Beds</th>
                  <th>Bed Layout</th>
                  <th>Monthly Tariff</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedRooms.map((room) => {
                  const rawRoomBeds = [
                    ...beds.filter((b) => Number(b.roomId) === Number(room.id) || String(b.roomId) === String(room.id)),
                    ...(Array.isArray(room.beds) ? room.beds : [])
                  ];
                  const seenBedKeys = new Set();
                  const roomBeds = [];
                  for (const bd of rawRoomBeds) {
                    const k = bd.id ? `id-${bd.id}` : `num-${bd.bedNumber}`;
                    if (!seenBedKeys.has(k)) {
                      seenBedKeys.add(k);
                      roomBeds.push(bd);
                    }
                  }
                  const roomAllocs = allocations.filter((a) => (a.status || "").toLowerCase() === "active" && (Number(a.roomId) === Number(room.id) || roomBeds.some((bd) => Number(bd.id) === Number(a.bedId))));
                  const occupiedCount = roomBeds.filter((b) => (b.bedStatus || "").toLowerCase() === "occupied" || roomAllocs.some((a) => Number(a.bedId) === Number(b.id))).length;
                  const totalCap = roomBeds.length > 0 ? roomBeds.length : (room.capacity || 1);
                  const matchedBlock = blocks.find((b) => Number(b.id) === Number(room.hostelId));
                  const displayBlockName = (room.blockName && room.blockName !== "Hostel Block #1") ? room.blockName : (matchedBlock?.name || "-");
                  const displayBlockCode = room.block || matchedBlock?.code || "-";

                  // Resolve monthly tariff from DB fee configs, room category, or room
                  const roomFeeInfo = resolveHostelSharingFee({
                    room,
                    hostelId: room.hostelId,
                    roomTypeId: room.roomTypeId,
                    feeConfigList: feeConfigs,
                    categoryList: allCategories.length ? allCategories : categories,
                    roomList: rooms,
                  });
                  const resolvedFee = roomFeeInfo.isFeeConfigured
                    ? `₹${Number(roomFeeInfo.monthlyFee || 0).toLocaleString()}/mo`
                    : "Fee Not Configured";

                  return (
                    <tr key={room.id || `${room.block}-${room.roomNo}`}>
                      <td style={{ fontWeight: 700, color: "var(--cms-primary)" }}>Room #{room.roomNo}</td>
                      <td>
                        <strong>{displayBlockName}</strong>
                        <div style={{ fontSize: 11, color: "var(--cms-muted)" }}>{displayBlockCode}</div>
                      </td>
                      <td>
                        <span style={{
                          display: "inline-block",
                          padding: "2px 8px",
                          borderRadius: 6,
                          background: "var(--cms-subtle)",
                          fontWeight: 600,
                          fontSize: 12,
                        }}>
                          {room.floor || "Ground Floor"}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 4 }}>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              fontSize: 11,
                              fontWeight: 800,
                              padding: "2px 8px",
                              borderRadius: 6,
                              background: isRoomAc(room) ? "rgba(59, 130, 246, 0.12)" : "rgba(100, 116, 139, 0.12)",
                              color: isRoomAc(room) ? "#2563eb" : "#475569",
                              border: `1px solid ${isRoomAc(room) ? "rgba(59, 130, 246, 0.25)" : "rgba(100, 116, 139, 0.25)"}`,
                            }}
                          >
                            {isRoomAc(room) ? "❄️ AC Room" : "💨 Non-AC Room"}
                          </span>
                        </div>
                        <strong style={{ fontSize: 12.5, color: "var(--cms-text)" }}>
                          {totalCap === 1 ? "Single Bed" : totalCap === 2 ? "2-Bed Sharing" : totalCap === 3 ? "3-Bed Sharing" : totalCap === 4 ? "4-Bed Sharing" : `${totalCap}-Bed Sharing`}
                        </strong>
                      </td>
                      <td>{totalCap} Beds</td>
                      <td>
                        <span
                          style={{
                            fontWeight: 600,
                            color: occupiedCount >= totalCap ? "var(--cms-amber)" : "var(--cms-green)",
                          }}
                        >
                          {occupiedCount} / {totalCap}
                        </span>
                      </td>
                      <td style={{ fontSize: 11.5, whiteSpace: "normal", maxWidth: 320, minWidth: 160 }}>
                        {roomBeds.length === 0 ? (
                          <span style={{ color: "var(--cms-muted)", fontStyle: "italic" }}>No beds registered</span>
                        ) : (
                          roomBeds.map((bd, i) => {
                            const alloc = roomAllocs.find((a) => Number(a.bedId) === Number(bd.id));
                            const isOccupied = (bd.bedStatus || "").toLowerCase() === "occupied" || Boolean(alloc);
                            const bedLabel = `${bd.bedNumber || `Bed #${i + 1}`}${alloc?.studentName ? ` • ${alloc.studentName}` : ""}`;
                            return (
                              <span
                                key={bd.id || i}
                                title={isOccupied ? `Occupied by ${alloc?.studentName || "Resident"}` : "Available"}
                                style={{
                                  display: "inline-block",
                                  marginRight: 4,
                                  marginBottom: 2,
                                  padding: "2px 7px",
                                  borderRadius: 6,
                                  background: isOccupied ? "var(--cms-amber-soft)" : "var(--cms-green-soft)",
                                  color: isOccupied ? "var(--cms-amber)" : "var(--cms-green)",
                                  fontWeight: 600,
                                  fontSize: 11,
                                }}
                              >
                                {bedLabel}
                              </span>
                            );
                          })
                        )}
                      </td>
                      <td style={{ fontWeight: 700, color: "var(--cms-primary)" }}>{resolvedFee}</td>
                      <td>
                        <StatusBadge value={room.status} />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="cms-hostel-actions" style={{ justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="cms-action-btn"
                            title="View details"
                            onClick={() => setModal({ isOpen: true, type: "room", mode: "view", data: { ...room, roomBeds, roomAllocs } })}
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            className="cms-action-btn"
                            title="Edit room"
                            onClick={() => setModal({ isOpen: true, type: "room", mode: "edit", data: room })}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            className="cms-action-btn danger"
                            title="Delete room"
                            onClick={() => handleDeleteRoom(room)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls (10 rooms per page) */}
          {filtered.length > 0 && (
            <HostelPagination
              currentPage={roomsCurrentPage}
              totalItems={filtered.length}
              pageSize={roomsPerPage}
              onPageChange={setRoomsCurrentPage}
              itemLabel="rooms"
            />
          )}
        </div>
      )}
    </div>
    );
  };

  // 5. Wardens (Matching user screenshot reference)
  const renderWardens = () => {
    const filtered = wardens.filter((w) => {
      const q = searchQuery.toLowerCase().trim();
      const matchQ =
        !q ||
        String(w.name || "").toLowerCase().includes(q) ||
        String(w.empId || "").toLowerCase().includes(q) ||
        String(w.assignedHostels || "").toLowerCase().includes(q) ||
        String(w.designation || "").toLowerCase().includes(q);

      const matchBlock =
        !filterHostelWarden ||
        filterHostelWarden === "all" ||
        String(w.hostelId) === String(filterHostelWarden) ||
        String(w.assignedHostels || "").toLowerCase().includes(String(filterHostelWarden).toLowerCase()) ||
        wardens.some(
          (ow) => Number(ow.staffId) === Number(w.staffId) && (String(ow.hostelId) === String(filterHostelWarden) || String(ow.assignedHostels || "").toLowerCase().includes(String(filterHostelWarden).toLowerCase()))
        );

      return matchQ && matchBlock;
    });

    const isHostelSelected = !filterHostelWarden || filterHostelWarden === "all" || Boolean(filterHostelWarden);

    // Pagination (10 wardens per page)
    const wardensPerPage = 10;
    const totalPages = Math.max(1, Math.ceil(filtered.length / wardensPerPage));
    const currentPageClamped = Math.min(Math.max(1, wardensCurrentPage), totalPages);
    const startIndex = (currentPageClamped - 1) * wardensPerPage;
    const endIndex = Math.min(startIndex + wardensPerPage, filtered.length);
    const paginatedWardens = filtered.slice(startIndex, endIndex);

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Header matching Screenshot 1 */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ShieldCheck size={22} style={{ color: "var(--cms-primary)" }} />
            <h2 style={{ fontSize: 20, fontWeight: 900, margin: 0, color: "var(--cms-text)" }}>
              Wardens
            </h2>
          </div>

          <button
            type="button"
            className="cms-btn cms-btn-primary"
            onClick={() => setModal({ isOpen: true, type: "warden", mode: "add", data: null })}
            style={{ borderRadius: 12, display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 700, padding: "8px 18px" }}
          >
            <Plus size={16} /> Assign Warden
          </button>
        </div>

        {/* Toolbar matching Screenshot 1 */}
        <div
          className="cms-card"
          style={{
            padding: "12px 18px",
            borderRadius: 18,
            boxShadow: "var(--cms-shadow)",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            {/* Left: Search input */}
            <div
              className="cms-hostel-search"
              style={{
                minWidth: 260,
                flex: "1 1 260px",
                maxWidth: 420,
              }}
            >
              <Search size={15} style={{ color: "var(--cms-muted)" }} />
              <input
                type="text"
                placeholder="Search warden by name, ID, hostel..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ width: "100%" }}
              />
            </div>

            {/* Right: Filters & Tools */}
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <select
                className="cms-hostel-select"
                value={filterHostelWarden}
                onChange={(e) => setFilterHostelWarden(e.target.value)}
                style={{ minWidth: 200, borderRadius: 10, fontWeight: 600 }}
              >
                <option value="all">All Hostels</option>
                {Array.from(new Map(blocks.map((b) => [String(b.id || b.name), b])).values()).map((b) => (
                  <option key={b.id || b.code || b.name} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>


              <button
                type="button"
                className="cms-btn cms-btn-ghost"
                style={{ borderRadius: 10, padding: "7px 12px", fontSize: 12 }}
                onClick={() =>
                  exportCsv("wardens.csv", filtered, [
                    { key: "empId", label: "Employee ID" },
                    { key: "name", label: "Warden Name" },
                    { key: "designation", label: "Designation" },
                    { key: "phone", label: "Phone" },
                    { key: "email", label: "Email" },
                    { key: "assignedHostels", label: "Assigned Hostels" },
                    { key: "status", label: "Status" },
                  ])
                }
              >
                <Download size={14} /> Export
              </button>
            </div>
          </div>
        </div>

        {/* Content Area */}
        {!isHostelSelected ? (
          /* Empty state exactly matching Screenshot 1 */
          <div
            className="cms-card"
            style={{
              padding: "64px 24px",
              borderRadius: 24,
              border: "1px solid color-mix(in srgb, var(--cms-primary) 25%, var(--cms-border))",
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              background: "var(--cms-surface)",
              boxShadow: "var(--cms-shadow)",
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 18,
                background: "var(--cms-primary-soft)",
                border: "1px solid color-mix(in srgb, var(--cms-primary) 30%, transparent)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--cms-primary)",
              }}
            >
              <ShieldCheck size={28} />
            </div>
            <div style={{ maxWidth: 460 }}>
              <h3 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 6px 0", color: "var(--cms-text)" }}>
                No Hostel Filter Selected
              </h3>
              <p style={{ fontSize: 12.5, color: "var(--cms-muted)", margin: 0, lineHeight: 1.5 }}>
                Please select a hostel block from the filter dropdown above or use search/manual entry to load warden records.
              </p>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div
            className="cms-card"
            style={{
              padding: "48px 20px",
              borderRadius: 20,
              textAlign: "center",
              color: "var(--cms-muted)",
              fontSize: 13,
            }}
          >
            <p style={{ margin: "0 0 12px 0", fontWeight: 600 }}>No warden assignments found matching filter.</p>
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              onClick={() => {
                setSearchQuery("");
                setFilterHostelWarden("all");
              }}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="cms-hostel-compact-card" style={{ border: "1px solid var(--cms-border)", borderRadius: 12, overflow: "hidden", background: "var(--cms-surface)" }}>
            <div style={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
            <table className="cms-hostel-table" style={{ width: "100%", minWidth: 800, borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th>Employee ID</th>
                  <th>Warden Name</th>
                  <th>Designation</th>
                  <th>Assigned Facilities</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedWardens.map((w) => {
                  const s = (!w.name || !w.empId || !w.phone || !w.email)
                    ? (candidateStaff || []).find((st) => Number(st.staffId || st.id) === Number(w.staffId))
                    : null;
                  const matchedBlk = blocks.find((b) => Number(b.id) === Number(w.hostelId) || String(b.id) === String(w.hostelId));
                  const displayName = w.name || w.wardenName || s?.fullName || s?.name || "-";
                  const displayEmpId = w.empId || w.employeeId || s?.empId || s?.employeeId || (w.staffId ? `EMP-${w.staffId}` : "-");
                  const displayPhone = w.phone || w.mobileNumber || s?.phone || s?.mobileNumber || "-";
                  const displayEmail = w.email || s?.email || "-";
                  const displayDesig = w.designation || s?.designation || "-";

                  return (
                    <tr key={w.id}>
                      <td style={{ fontWeight: 600, fontFamily: "monospace" }}>{displayEmpId}</td>
                      <td>
                        <strong>{displayName}</strong>
                      </td>
                      <td>{displayDesig}</td>
                      <td>
                        {(() => {
                          const allAssigned = wardens
                            .filter((ow) => Number(ow.staffId) === Number(w.staffId) && (ow.status || "").toLowerCase() === "active")
                            .map((ow) => {
                              const owBlk = blocks.find((b) => Number(b.id) === Number(ow.hostelId) || String(b.id) === String(ow.hostelId));
                              return (ow.assignedHostels && !ow.assignedHostels.startsWith("Hostel Block #")) ? ow.assignedHostels : (owBlk?.name || ow.assignedHostels || ow.blockName);
                            })
                            .filter(Boolean);
                          const currentFac = (w.assignedHostels && !w.assignedHostels.startsWith("Hostel Block #")) ? w.assignedHostels : (matchedBlk?.name || w.assignedHostels);
                          const displayFacilities = allAssigned.length > 0 ? Array.from(new Set(allAssigned)) : (currentFac ? [currentFac] : []);

                          return (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                              {displayFacilities.map((fac) => (
                                <span
                                  key={fac}
                                  style={{
                                    padding: "3px 8px",
                                    borderRadius: 6,
                                    background: "var(--cms-subtle)",
                                    fontWeight: 700,
                                    fontSize: 12,
                                    color: "var(--cms-primary)",
                                    border: "1px solid var(--cms-border)",
                                  }}
                                >
                                  {fac}
                                </span>
                              ))}
                            </div>
                          );
                        })()}
                      </td>
                      <td style={{ fontFamily: "monospace" }}>{displayPhone}</td>
                      <td>{displayEmail}</td>
                      <td>
                        <StatusBadge value={w.status} />
                      </td>
                    <td style={{ textAlign: "right" }}>
                      <div className="cms-hostel-actions" style={{ justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className="cms-action-btn"
                          title="View details"
                          onClick={() => setModal({ isOpen: true, type: "warden", mode: "view", data: w })}
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          className="cms-action-btn"
                          title="Edit warden"
                          onClick={() => setModal({ isOpen: true, type: "warden", mode: "edit", data: w })}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="cms-action-btn danger"
                          title="Remove warden"
                          onClick={() => handleDeleteWarden(w)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {filtered.length > 0 && (
            <HostelPagination
              currentPage={wardensCurrentPage}
              totalItems={filtered.length}
              pageSize={wardensPerPage}
              onPageChange={setWardensCurrentPage}
              itemLabel="wardens"
            />
          )}
        </div>
      )}
      </div>
    );
  };

  // 6. Student Allocations (Student Room Allocations)
  const renderAllocations = () => {
    // Unique list of hostels for dropdown
    const hostelOptions = Array.from(
      new Set([
        ...blocks.map((b) => b.name).filter(Boolean),
        ...allocations.map((a) => a.blockName).filter(Boolean),
      ])
    );

    // Dynamic floor options strictly deduplicated and canonicalized
    const floorOptions = (() => {
      const set = new Set();
      if (filterAllocHostel !== "all") {
        const blk = blocks.find((b) => b.name === filterAllocHostel || b.code === filterAllocHostel || String(b.id) === String(filterAllocHostel));
        if (blk) {
          const count = Math.max(1, Number(blk.floors || 2));
          for (let i = 0; i < count; i++) {
            set.add(i === 0 ? "Ground Floor" : i === 1 ? "1st Floor" : i === 2 ? "2nd Floor" : i === 3 ? "3rd Floor" : `${i}th Floor`);
          }
        }
        rooms
          .filter((r) => r.blockName === filterAllocHostel || r.block === filterAllocHostel || (blk && (String(r.hostelId) === String(blk.id) || r.block === blk.code || r.blockName === blk.name)))
          .forEach((r) => { if (r.floor) set.add(normalizeFloorName(r.floor)); });
        allocations
          .filter((a) => a.blockName === filterAllocHostel || (blk && (String(a.hostelId) === String(blk.id) || a.blockCode === blk.code || a.blockName === blk.name)))
          .forEach((a) => { if (a.floor) set.add(normalizeFloorName(a.floor)); });
      } else {
        ["Ground Floor", "1st Floor", "2nd Floor", "3rd Floor", "4th Floor"].forEach((f) => set.add(f));
        rooms.forEach((r) => { if (r.floor) set.add(normalizeFloorName(r.floor)); });
        allocations.forEach((a) => { if (a.floor) set.add(normalizeFloorName(a.floor)); });
      }
      return sortFloorLabels(Array.from(set));
    })();

    // Dynamic room options strictly deduplicated and canonicalized
    const roomOptions = (() => {
      const set = new Set();
      const blk = blocks.find((b) => b.name === filterAllocHostel || b.code === filterAllocHostel || String(b.id) === String(filterAllocHostel));
      rooms
        .filter((r) => {
          const matchH = filterAllocHostel === "all" || r.blockName === filterAllocHostel || r.block === filterAllocHostel || (blk && (String(r.hostelId) === String(blk.id) || r.block === blk.code || r.blockName === blk.name));
          const matchF = isFloorMatch(r.floor, filterAllocFloor);
          return matchH && matchF;
        })
        .forEach((r) => {
          const c = cleanRoomNumber(r.roomNo);
          if (c) set.add(c);
        });

      allocations
        .filter((a) => {
          const matchH = filterAllocHostel === "all" || a.blockName === filterAllocHostel || (blk && (String(a.hostelId) === String(blk.id) || a.blockCode === blk.code || a.blockName === blk.name));
          const matchF = isFloorMatch(a.floor, filterAllocFloor);
          return matchH && matchF;
        })
        .forEach((a) => {
          const c = cleanRoomNumber(a.room || a.roomBadge?.split(" ")[0]);
          if (c) set.add(c);
        });

      return Array.from(set).sort((a, b) => {
        const numA = parseInt(a.replace(/\D/g, "") || "0", 10);
        const numB = parseInt(b.replace(/\D/g, "") || "0", 10);
        if (numA !== numB) return numA - numB;
        return a.localeCompare(b);
      });
    })();

    // Filter enriched allocations (synced with sharing type & room-sharing fee)
    const filtered = enrichedAllocations.filter((a) => {
      const q = filterAllocSearch.toLowerCase().trim();
      const matchQ =
        !q ||
        String(a.studentName || "").toLowerCase().includes(q) ||
        String(a.admissionNo || "").toLowerCase().includes(q) ||
        String(a.room || "").toLowerCase().includes(q) ||
        String(a.roomBadge || "").toLowerCase().includes(q) ||
        String(a.blockName || "").toLowerCase().includes(q);

      const blk = blocks.find((b) => b.name === filterAllocHostel || b.code === filterAllocHostel || String(b.id) === String(filterAllocHostel));
      const matchHostel =
        filterAllocHostel === "all" ||
        a.blockName === filterAllocHostel ||
        a.blockCode === filterAllocHostel ||
        (blk && (String(a.hostelId) === String(blk.id) || a.blockName === blk.name || a.blockCode === blk.code));

      const matchFloor = isFloorMatch(a.floor, filterAllocFloor);

      const matchRoom =
        filterAllocRoom === "all" ||
        cleanRoomNumber(a.room) === filterAllocRoom ||
        cleanRoomNumber(a.roomBadge?.split(" ")[0]) === filterAllocRoom;

      return matchQ && matchHostel && matchFloor && matchRoom;
    });

    // Pagination (show up to 25 allocated students per page so all 13 existing students are immediately visible)
    const allocsPerPage = 25;
    const activeFilteredAllocs = filtered.filter((a) => String(a.status || "").toLowerCase() !== "vacated");
    const totalFilteredHostelFee = activeFilteredAllocs.reduce(
      (sum, a) => sum + (a.isFeeConfigured !== false ? Number(a.monthlyFee) || 0 : 0),
      0
    );
    const totalAllAllocatedHostelFee = enrichedAllocations
      .filter((a) => {
        const st = String(a.status || "").toLowerCase();
        return st === "active" || st === "allocated";
      })
      .reduce((sum, a) => sum + (a.isFeeConfigured !== false ? Number(a.monthlyFee) || 0 : 0), 0);
    const activeAllAllocatedCount = enrichedAllocations.filter((a) => {
      const st = String(a.status || "").toLowerCase();
      return st === "active" || st === "allocated";
    }).length;
    const totalPages = Math.max(1, Math.ceil(filtered.length / allocsPerPage));
    const currentPageClamped = Math.min(Math.max(1, allocCurrentPage), totalPages);
    const startIndex = (currentPageClamped - 1) * allocsPerPage;
    const endIndex = Math.min(startIndex + allocsPerPage, filtered.length);
    const paginatedAllocs = filtered.slice(startIndex, endIndex);

    return (
      <div className="cms-hostel-stack">
        {/* Header matching Screenshot 1 */}
        <div className="cms-alloc-header-row">
          <div className="cms-alloc-title-group">
            <UserPlus size={22} style={{ color: "var(--cms-primary)" }} />
            <h2>
              {location.pathname.toLowerCase().includes("students") && !location.pathname.toLowerCase().includes("allocat")
                ? "Resident Students"
                : "Student Room Allocations"}
            </h2>
          </div>
          <button
            type="button"
            className="cms-btn cms-btn-primary"
            onClick={() => setModal({ isOpen: true, type: "allocation", mode: "add", data: null })}
            style={{ borderRadius: 9999, height: 36, padding: "0 18px", fontSize: 13, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Plus size={16} /> Allocate Room &amp; Bed
          </button>
        </div>

        {/* Live Pending Hostel Opted Candidates Section */}
        {unallocatedHostelStudents.length > 0 && (
          <div
            style={{
              padding: "16px 20px",
              borderRadius: 16,
              background: "var(--cms-bg-subtle, rgba(238, 242, 255, 0.6))",
              border: "1px solid color-mix(in srgb, var(--cms-primary) 30%, transparent)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <BedDouble size={18} style={{ color: "var(--cms-primary)" }} />
                <span style={{ fontSize: 14, fontWeight: 800, color: "var(--cms-text)" }}>
                  Hostel Applicants Awaiting Room Allocation ({unallocatedHostelStudents.length})
                </span>
              </div>
              <span style={{ fontSize: 12, color: "var(--cms-muted)" }}>
                Students who selected hostel facility during admission or registration
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10, maxHeight: 260, overflowY: "auto", paddingRight: 2 }}>
              {unallocatedHostelStudents.map((st) => (
                <div
                  key={`unalloc-${st.studentId || st.admissionNo || st.studentName}`}
                  style={{
                    padding: "10px 14px",
                    borderRadius: 12,
                    background: "var(--cms-surface, #fff)",
                    border: "1px solid var(--cms-border-subtle, #e2e8f0)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                    <span style={{ fontWeight: 700, fontSize: 13, color: "var(--cms-text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {st.studentName}
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--cms-muted)", flexWrap: "wrap" }}>
                      <span>{st.admissionNo || `ID #${st.studentId}`}</span>
                      <span style={{ background: "var(--cms-amber-soft, rgba(245, 158, 11, 0.14))", color: "var(--cms-amber, #b45309)", padding: "1px 6px", borderRadius: 6, fontWeight: 700, fontSize: 10.5 }}>
                        Pending Allocation
                      </span>
                      {st.preferredBlockName && (
                        <span style={{ background: "rgba(16, 185, 129, 0.12)", color: "#059669", padding: "1px 6px", borderRadius: 6, fontWeight: 600 }}>
                          {st.preferredBlockName}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="cms-btn cms-btn-primary"
                    style={{ fontSize: 11.5, padding: "4px 10px", height: 28, borderRadius: 8, whiteSpace: "nowrap", fontWeight: 700 }}
                    onClick={() => {
                      setModal({
                        isOpen: true,
                        type: "allocation",
                        mode: "add",
                        data: {
                          studentId: st.studentId,
                          studentName: st.studentName,
                          admissionNo: st.admissionNo,
                          blockName: st.preferredBlockName,
                          blockCode: st.preferredBlockCode,
                          hostelId: st.hostelId,
                          floor: "",
                          room: "",
                          roomId: null,
                          bed: "",
                          bedId: null,
                          joinDate: getTodayDateStr(),
                          status: "Active",
                        },
                      });
                    }}
                  >
                    Allocate Room
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Toolbar with EXACTLY 4 Filters */}
        <div className="cms-alloc-toolbar-compact">
          {/* 1. Search Box */}
          <div style={{ position: "relative", width: "100%" }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                left: 14,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--cms-muted)",
                pointerEvents: "none",
              }}
            />
            <input
              type="text"
              placeholder="Search student, adm no, room..."
              value={filterAllocSearch}
              onChange={(e) => setFilterAllocSearch(e.target.value)}
              className="cms-alloc-input-compact"
            />
          </div>

          {/* 2. All Hostels Dropdown */}
          <div style={{ position: "relative", width: "100%" }}>
            <select
              value={filterAllocHostel}
              onChange={(e) => {
                setFilterAllocHostel(e.target.value);
                setFilterAllocFloor("all");
                setFilterAllocRoom("all");
              }}
              className="cms-alloc-select-compact"
            >
              <option value="all">All Hostels</option>
              {hostelOptions.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
            <div
              style={{
                position: "absolute",
                right: 12,
                top: "50%",
                transform: "translateY(-50%)",
                pointerEvents: "none",
                color: "var(--cms-muted)",
                display: "flex",
                alignItems: "center",
              }}
            >
              <ChevronDown size={15} />
            </div>
          </div>

          {/* 3. All Floors Dropdown */}
          <div style={{ position: "relative", width: "100%" }}>
            <select
              value={filterAllocFloor}
              onChange={(e) => {
                setFilterAllocFloor(e.target.value);
                setFilterAllocRoom("all");
              }}
              className="cms-alloc-select-compact"
            >
              <option value="all">All Floors</option>
              {floorOptions.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <div
              style={{
                position: "absolute",
                right: 12,
                top: "50%",
                transform: "translateY(-50%)",
                pointerEvents: "none",
                color: "var(--cms-muted)",
                display: "flex",
                alignItems: "center",
              }}
            >
              <ChevronDown size={15} />
            </div>
          </div>

          {/* 4. All Rooms Dropdown */}
          <div style={{ position: "relative", width: "100%" }}>
            <select
              value={filterAllocRoom}
              onChange={(e) => setFilterAllocRoom(e.target.value)}
              className="cms-alloc-select-compact"
            >
              <option value="all">All Rooms</option>
              {roomOptions.map((r) => (
                <option key={r} value={r}>
                  Room #{r}
                </option>
              ))}
            </select>
            <div
              style={{
                position: "absolute",
                right: 12,
                top: "50%",
                transform: "translateY(-50%)",
                pointerEvents: "none",
                color: "var(--cms-muted)",
                display: "flex",
                alignItems: "center",
              }}
            >
              <ChevronDown size={15} />
            </div>
          </div>
        </div>

        {/* Student Sharing-Wise Hostel Fee Summary Banner */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 12,
          }}
        >
          <div
            style={{
              background: "var(--cms-surface)",
              border: "1px solid var(--cms-border)",
              borderRadius: 12,
              padding: "12px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--cms-muted)", textTransform: "uppercase" }}>
              Allocated Hostel Students
            </span>
            <span style={{ fontSize: 20, fontWeight: 800, color: "var(--cms-text)" }}>
              {activeAllAllocatedCount}
            </span>
          </div>
          <div
            style={{
              background: "var(--cms-surface)",
              border: "1px solid var(--cms-border)",
              borderRadius: 12,
              padding: "12px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--cms-muted)", textTransform: "uppercase" }}>
              Total Hostel Fee (All Allocated Students)
            </span>
            <span style={{ fontSize: 20, fontWeight: 800, color: "var(--cms-primary)" }}>
              ₹{totalAllAllocatedHostelFee.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Compact Table */}
        <div className="cms-hostel-compact-card">
          <div className="cms-hostel-table-scroll">
            <table className="cms-hostel-compact-table">
              <thead>
                <tr>
                  <th>STUDENT NAME (HOSTEL FEE)</th>
                  <th>ADMISSION ID</th>
                  <th>HOSTEL BLOCK</th>
                  <th>FLOOR</th>
                  <th>ROOM NO</th>
                  <th>BED NO</th>
                  <th>SHARING TYPE</th>
                  <th>MONTHLY HOSTEL FEE</th>
                  <th>STATUS</th>
                  <th style={{ textAlign: "right" }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ textAlign: "center", padding: "36px 18px", color: "var(--cms-muted)" }}>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                        <UserPlus size={30} style={{ color: "var(--cms-muted)" }} />
                        <div style={{ fontSize: 14, fontWeight: 700, color: "var(--cms-text)" }}>No Student Allocations Found</div>
                        <div style={{ fontSize: 12, color: "var(--cms-muted)" }}>
                          No allocations match your selected filters. Click &quot;+ Allocate Room &amp; Bed&quot; to assign a new bed.
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedAllocs.map((a) => {
                    const statusRaw = String(a.status || "Allocated").trim();
                    const statusLower = statusRaw.toLowerCase();
                    const isVacated = statusLower.includes("vacat");
                    const isTransferred = statusLower.includes("transfer");
                    const displayStatusLabel = isVacated
                      ? "Vacated"
                      : isTransferred
                      ? "Transferred"
                      : isActiveAllocationStatus(statusRaw)
                      ? "Allocated"
                      : statusRaw || "Allocated";
                    const matchedRoomForRow = rooms.find(
                      (r) =>
                        (a.roomId && Number(r.id) === Number(a.roomId)) ||
                        (a.hostelId &&
                          Number(r.hostelId) === Number(a.hostelId) &&
                          cleanRoomNumber(r.roomNo) === cleanRoomNumber(a.roomNumber || a.room))
                    );
                    const floorLabel = a.floor
                      ? normalizeFloorName(a.floor)
                      : matchedRoomForRow?.floor
                      ? normalizeFloorName(matchedRoomForRow.floor)
                      : "-";
                    const roomLabel = a.roomDisplay || (a.room ? `Room #${cleanRoomNumber(a.room)}` : "-");
                    const bedLabel = a.bedDisplay || a.bedNumber || a.bed || "-";
                    const feeDisplayText =
                      a.isFeeConfigured !== false
                        ? `₹${Number(a.monthlyFee || 0).toLocaleString()}`
                        : "Fee Not Configured";
                    return (
                      <tr key={a.id}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span
                              style={{ color: "var(--cms-primary)", fontWeight: 700, cursor: "pointer" }}
                              onClick={() => setModal({ isOpen: true, type: "allocation", mode: "view", data: a })}
                            >
                              {a.studentName}
                            </span>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                padding: "2px 8px",
                                borderRadius: 9999,
                                background: a.isFeeConfigured !== false ? "var(--cms-green-soft)" : "var(--cms-amber-soft)",
                                color: a.isFeeConfigured !== false ? "var(--cms-green)" : "var(--cms-amber)",
                              }}
                            >
                              {feeDisplayText}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: "var(--cms-muted)" }}>
                            ID: {a.studentId || "-"} • Joined: {a.joinDate || "-"}
                          </div>
                        </td>
                        <td>
                          <span style={{ color: "var(--cms-muted)", fontWeight: 500 }}>{a.admissionNo}</span>
                        </td>
                        <td>
                          <strong style={{ color: "var(--cms-text)" }}>{a.blockName}</strong>
                        </td>
                        <td>
                          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--cms-muted)" }}>{floorLabel}</span>
                        </td>
                        <td>
                          <span style={{ color: "var(--cms-green)", fontWeight: 700 }}>{roomLabel}</span>
                        </td>
                        <td>
                          <span style={{ fontWeight: 600, color: "var(--cms-text)" }}>{bedLabel}</span>
                        </td>
                        <td>
                          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--cms-text)" }}>
                            {a.sharingType || "-"}
                          </span>
                        </td>
                        <td>
                          {a.isFeeConfigured !== false ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                                <strong style={{ color: a.monthlyFee > 0 ? "var(--cms-primary)" : "var(--cms-muted)" }}>
                                  ₹{Number(a.monthlyFee || 0).toLocaleString()}
                                  <span style={{ fontSize: 10.5, fontWeight: 500, color: "var(--cms-muted)" }}>
                                    {a.feeFrequency ? ` / ${a.feeFrequency}` : ""}
                                  </span>
                                </strong>
                                {a.isFeeOverridden && (
                                  <span
                                    style={{
                                      fontSize: 9.5,
                                      fontWeight: 700,
                                      padding: "1px 6px",
                                      borderRadius: 999,
                                      background: "rgba(107, 70, 193, 0.12)",
                                      color: "var(--cms-primary)",
                                      border: "1px solid rgba(107, 70, 193, 0.25)",
                                    }}
                                  >
                                    Custom
                                  </span>
                                )}
                              </div>
                              {a.isFeeOverridden && Number(a.autoCalculatedFee) > 0 && (
                                <span style={{ fontSize: 10, color: "var(--cms-muted)" }}>
                                  Auto: ₹{Number(a.autoCalculatedFee).toLocaleString()}
                                  {Number(a.feeAdjustment) !== 0
                                    ? ` (${Number(a.feeAdjustment) > 0 ? "+" : ""}₹${Number(a.feeAdjustment).toLocaleString()})`
                                    : ""}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--cms-amber)" }}>
                              Fee Not Configured
                            </span>
                          )}
                        </td>
                        <td>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "2px 10px",
                              borderRadius: 9999,
                              fontSize: 11.5,
                              fontWeight: 600,
                              background: isVacated
                                ? "var(--cms-red-soft)"
                                : isTransferred
                                ? "var(--cms-amber-soft)"
                                : "var(--cms-green-soft)",
                              color: isVacated
                                ? "var(--cms-red)"
                                : isTransferred
                                ? "var(--cms-amber)"
                                : "var(--cms-green)",
                            }}
                          >
                            {displayStatusLabel}
                          </span>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          {!isVacated ? (
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <button
                                type="button"
                                className="cms-action-btn"
                                title="View student allocation & fee details"
                                onClick={() => setModal({ isOpen: true, type: "allocation", mode: "view", data: a })}
                              >
                                <Eye size={13} />
                              </button>
                              <button
                                type="button"
                                className="cms-action-btn"
                                title="Edit hostel, floor, room, bed or sharing allocation"
                                onClick={() => setModal({ isOpen: true, type: "allocation", mode: "edit", data: a })}
                              >
                                <Edit3 size={13} />
                              </button>
                              <button
                                type="button"
                                className="cms-btn cms-btn-outline"
                                style={{ height: 26, padding: "0 8px", fontSize: 11, fontWeight: 700, borderRadius: 6 }}
                                onClick={() =>
                                  setModal({
                                    isOpen: true,
                                    type: "studentFee",
                                    mode: a.isFeeConfigured !== false ? "edit" : "add",
                                    data: {
                                      ...a,
                                      hostelId: a.hostelId || matchedRoomForRow?.hostelId || "",
                                      blockName: a.blockName || matchedRoomForRow?.blockName || "",
                                      roomId: a.roomId || matchedRoomForRow?.id || "",
                                      roomNumber: a.roomNumber || matchedRoomForRow?.roomNo || a.room || "",
                                      roomTypeId: a.roomTypeId || matchedRoomForRow?.roomTypeId || "",
                                      roomTypeSpecification: a.roomTypeSpecification || matchedRoomForRow?.type || "",
                                      acType: a.acType || matchedRoomForRow?.acType || "",
                                      sharingType: a.sharingType,
                                      sharingCapacity: a.sharingCapacity || matchedRoomForRow?.capacity || "",
                                    },
                                  })
                                }
                              >
                                {a.isFeeConfigured !== false ? "Edit Fee" : "Set Fee"}
                              </button>
                              <button
                                type="button"
                                className="cms-alloc-vacate-btn"
                                onClick={() => setModal({ isOpen: true, type: "vacate", mode: "vacate", data: a })}
                              >
                                Vacate
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: "var(--cms-muted)", fontSize: 11.5, fontStyle: "italic" }}>Vacated</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {activeFilteredAllocs.length > 0 && (
                <tfoot>
                  <tr style={{ background: "var(--cms-subtle)", borderTop: "2px solid var(--cms-border)" }}>
                    <td colSpan={6} style={{ fontWeight: 800, color: "var(--cms-text)", textAlign: "right" }}>
                      Total Hostel Fee ({activeFilteredAllocs.length} Active Student{activeFilteredAllocs.length === 1 ? "" : "s"}):
                    </td>
                    <td colSpan={3} style={{ fontWeight: 800, fontSize: 14, color: "var(--cms-primary)" }}>
                      ₹{totalFilteredHostelFee.toLocaleString()}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* Pagination Controls (10 records per page) */}
          {filtered.length > 0 && (
            <HostelPagination
              currentPage={allocCurrentPage}
              totalItems={filtered.length}
              pageSize={allocsPerPage}
              onPageChange={setAllocCurrentPage}
              itemLabel="allocations"
            />
          )}
        </div>
      </div>
    );
  };

  // 7. Outpass & Leave
  const renderOutpasses = () => {
    const isFiltered = true;

    const filtered = outpasses.filter((o) => {
      const q = outpassSearch.toLowerCase().trim();
      const matchQ =
        !q ||
        String(o.studentName || "").toLowerCase().includes(q) ||
        String(o.admissionNo || "").toLowerCase().includes(q) ||
        String(o.roomNo || "").toLowerCase().includes(q) ||
        String(o.roomNumber || "").toLowerCase().includes(q) ||
        String(o.blockName || "").toLowerCase().includes(q) ||
        String(o.reason || "").toLowerCase().includes(q);

      const reqType = String(o.outpassType || o.requestType || "").toLowerCase();
      const oType = String(outpassType || "").toLowerCase();
      const matchType =
        !outpassType ||
        outpassType === "all" ||
        reqType.includes(oType) ||
        oType.includes(reqType);

      const oStatus = String(o.status || "").toLowerCase();
      const fStatus = String(outpassStatus || "").toLowerCase();
      const matchStatus =
        !outpassStatus ||
        outpassStatus === "all" ||
        oStatus === fStatus ||
        (fStatus === "pending" && (oStatus === "pending" || oStatus === "pending approval"));

      return matchQ && matchType && matchStatus;
    });

    // Pagination (10 requests per page)
    const outpassPerPage = 10;
    const totalPages = Math.max(1, Math.ceil(filtered.length / outpassPerPage));
    const currentPageClamped = Math.min(Math.max(1, outpassCurrentPage), totalPages);
    const startIndex = (currentPageClamped - 1) * outpassPerPage;
    const endIndex = Math.min(startIndex + outpassPerPage, filtered.length);
    const paginatedOutpasses = filtered.slice(startIndex, endIndex);

    return (
      <div className="cms-hostel-stack">
        {/* Top Header Row matching Screenshot 1 */}
        <div className="cms-outpass-header-row">
          <div className="cms-outpass-title-group">
            <ArrowRightLeft size={20} style={{ color: "var(--cms-primary)" }} />
            <h2>Outpass &amp; Leave Management</h2>
          </div>
          <button
            type="button"
            className="cms-btn cms-btn-primary"
            onClick={() => setModal({ isOpen: true, type: "outpass", mode: "add", data: null })}
            style={{
              borderRadius: 9999,
              height: 36,
              padding: "0 18px",
              fontSize: 13,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Plus size={16} /> Apply Outpass / Leave
          </button>
        </div>

        {/* Filter Bar matching Screenshot 1 & 4 */}
        <div className="cms-outpass-toolbar">
          {/* Search Box */}
          <div className="cms-outpass-search-wrap">
            <div className="cms-outpass-search-icon">
              <Search size={15} />
            </div>
            <input
              type="text"
              className="cms-outpass-search-input"
              placeholder="Search student, adm no, room..."
              value={outpassSearch}
              onChange={(e) => setOutpassSearch(e.target.value)}
            />
          </div>

          {/* Filters & Export */}
          <div className="cms-outpass-filters-wrap">
            {/* Outpass Type Filter matching Screenshot 4 */}
            <select
              className="cms-outpass-select"
              value={outpassType}
              onChange={(e) => setOutpassType(e.target.value)}
            >
              <option value="">All Types</option>
              <option value="Local Outpass">Local Outpass (Same Day)</option>
              <option value="Home Leave">Home Leave (Multiple Days)</option>
              <option value="Emergency Outpass">Emergency Outpass</option>
            </select>

            {/* Status Filter matching Screenshot 1 & 2 */}
            <select
              className="cms-outpass-select"
              value={outpassStatus}
              onChange={(e) => setOutpassStatus(e.target.value)}
            >
              <option value="">Select Option</option>
              <option value="all">All Statuses</option>
              <option value="Approved">Approved</option>
              <option value="Pending">Pending</option>
              <option value="Rejected">Rejected</option>
            </select>

            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              style={{ height: 38, borderRadius: 8, padding: "0 12px", fontSize: 12.5 }}
              onClick={() =>
                exportCsv("outpass-requests.csv", filtered.length ? filtered : outpasses, [
                  { key: "studentName", label: "Student" },
                  { key: "admissionNo", label: "Adm No" },
                  { key: "blockName", label: "Hostel & Room", value: (r) => `${r.blockName} (Room #${r.roomNo?.replace("Room #", "") || r.roomNumber || "101"})` },
                  { key: "requestType", label: "Outpass Type", value: (r) => r.outpassType || r.requestType },
                  { key: "departureDate", label: "Departure", value: (r) => r.departureDate || r.outDate },
                  { key: "returnDate", label: "Expected Return" },
                  { key: "status", label: "Status" },
                  { key: "reason", label: "Reason" },
                ])
              }
            >
              <Download size={14} /> Export
            </button>
          </div>
        </div>

        {/* Empty State Prompt matching Screenshot 1 */}
        {!isFiltered ? (
          <div className="cms-outpass-empty-prompt">
            <div className="cms-outpass-empty-icon">
              <LogOut size={28} />
            </div>
            <p className="cms-outpass-empty-text">
              Please enter a search query to load records.
            </p>
          </div>
        ) : (
          <>
            {/* Table Card matching Screenshot 2 & 3 */}
            <div className="cms-outpass-table-card" style={{ overflow: "hidden" }}>
              <div className="cms-hostel-table-scroll">
                <table className="cms-outpass-table">
              <thead>
                <tr>
                  <th className="cms-outpass-th">Student</th>
                  <th className="cms-outpass-th">Adm No</th>
                  <th className="cms-outpass-th">Hostel &amp; Room</th>
                  <th className="cms-outpass-th">Outpass Type</th>
                  <th className="cms-outpass-th">Departure</th>
                  <th className="cms-outpass-th">Expected Return</th>
                  <th className="cms-outpass-th" style={{ textAlign: "center" }}>Status</th>
                  <th className="cms-outpass-th" style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: "40px 16px", textAlign: "center", color: "var(--cms-muted)", fontStyle: "italic", fontWeight: 600 }}>
                      No outpass records found matching filter.
                    </td>
                  </tr>
                ) : (
                  paginatedOutpasses.map((r) => {
                    const isPending = r.status === "Pending" || r.status === "Pending Approval";
                    const isApproved = r.status === "Approved";
                    const matchedAlloc = (allocations || []).find((a) =>
                      (r.studentId && Number(a.studentId) === Number(r.studentId)) ||
                      (r.admissionNo && a.admissionNo === r.admissionNo) ||
                      (r.studentName && a.studentName === r.studentName)
                    );
                    const sName = r.studentName || matchedAlloc?.studentName || (r.studentId ? `Student #${r.studentId}` : "-");
                    const admNo = r.admissionNo || matchedAlloc?.admissionNo || "-";
                    const blkName = r.blockName || r.hostelName || matchedAlloc?.blockName || matchedAlloc?.hostelName || "-";
                    const rawRNo = r.roomNo || r.roomNumber || matchedAlloc?.roomNumber || matchedAlloc?.room || "";
                    const roomDisplay = String(rawRNo).replace("Room #", "").trim() || "-";

                    return (
                      <tr key={r.id} className="cms-outpass-row">
                        <td className="cms-outpass-td" style={{ fontWeight: 700, color: "var(--cms-text)" }}>
                          {sName}
                        </td>
                        <td className="cms-outpass-td" style={{ fontFamily: "monospace", color: "var(--cms-muted)", fontSize: 12 }}>
                          {admNo}
                        </td>
                        <td className="cms-outpass-td">
                          <span className="cms-outpass-hostel-link">
                            {blkName} (Room #{roomDisplay})
                          </span>
                        </td>
                        <td className="cms-outpass-td" style={{ fontWeight: 700, color: "var(--cms-text)" }}>
                          {r.outpassType || r.requestType}
                        </td>
                        <td className="cms-outpass-td" style={{ fontFamily: "monospace", color: "var(--cms-muted)", fontSize: 12 }}>
                          {r.departureDate || r.outDate}
                        </td>
                        <td className="cms-outpass-td" style={{ fontFamily: "monospace", color: "var(--cms-muted)", fontSize: 12 }}>
                          {r.returnDate}
                        </td>
                        <td className="cms-outpass-td" style={{ textAlign: "center" }}>
                          <span
                            className={`cms-outpass-status-pill ${
                              isApproved
                                ? "cms-outpass-status-approved"
                                : isPending
                                ? "cms-outpass-status-pending"
                                : "cms-outpass-status-rejected"
                            }`}
                          >
                            {isPending ? "Pending" : r.status}
                          </span>
                        </td>
                        <td className="cms-outpass-td" style={{ textAlign: "right" }}>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            {isPending && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateOutpassStatus(r.id, "Approved")}
                                  className="cms-outpass-action-btn approve"
                                  title="Approve Outpass"
                                >
                                  <CheckCircle2 size={16} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateOutpassStatus(r.id, "Rejected")}
                                  className="cms-outpass-action-btn reject"
                                  title="Reject Outpass"
                                >
                                  <XCircle size={16} />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setModal({ isOpen: true, type: "outpass", mode: "view", data: r })}
                              className="cms-outpass-action-btn view"
                              title="View details"
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteOutpass(r)}
                              className="cms-outpass-action-btn delete"
                              title="Delete Record"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {filtered.length > 0 && (
            <HostelPagination
              currentPage={outpassCurrentPage}
              totalItems={filtered.length}
              pageSize={outpassPerPage}
              onPageChange={setOutpassCurrentPage}
              itemLabel="requests"
            />
          )}
        </div>
      </>
      )}
      </div>
    );
  };

  // 8. Transfer & Vacate (Screenshots 1 & 2 - Theme-based & Compact)
  const renderTransfers = () => {
    const filtered = transfers.filter((t) => {
      const q = transferSearch.toLowerCase().trim();
      const matchQ =
        !q ||
        String(t.studentName || "").toLowerCase().includes(q) ||
        String(t.admissionNo || "").toLowerCase().includes(q) ||
        String(t.currentRoomDisplay || "").toLowerCase().includes(q) ||
        String(t.currentBlock || "").toLowerCase().includes(q) ||
        String(t.targetBlock || "").toLowerCase().includes(q) ||
        String(t.targetRoom || "").toLowerCase().includes(q) ||
        String(t.targetDisplayTitle || "").toLowerCase().includes(q);

      const filterLower = String(transferFilter || "").toLowerCase();
      const matchFilter =
        !transferFilter ||
        transferFilter === "all" ||
        transferFilter === "Select" ||
        String(t.actionType || "").toLowerCase().includes(filterLower) ||
        String(t.requestType || "").toLowerCase().includes(filterLower);

      return matchQ && matchFilter;
    });

    // Pagination (10 requests per page)
    const transferPerPage = 10;
    const totalPages = Math.max(1, Math.ceil(filtered.length / transferPerPage));
    const currentPageClamped = Math.min(Math.max(1, transferCurrentPage), totalPages);
    const startIndex = (currentPageClamped - 1) * transferPerPage;
    const endIndex = Math.min(startIndex + transferPerPage, filtered.length);
    const paginatedTransfers = filtered.slice(startIndex, endIndex);

    const currentFilterLabel =
      transferFilter === ""
        ? "Select"
        : transferFilter === "Room Transfer"
        ? "Room Transfer"
        : transferFilter === "Bed Vacate"
        ? "Bed Vacate"
        : "All Requests";

    return (
      <div className="cms-hostel-stack">
        {/* Top Button Row matching Screenshot 1 */}
        <div className="cms-transfer-action-row">
          <button
            type="button"
            className="cms-transfer-btn-pill"
            onClick={() => setModal({ isOpen: true, type: "transfer", mode: "add", data: null })}
          >
            <Plus size={16} /> Request Transfer / Vacate
          </button>
        </div>

        {/* Filter Toolbar matching Screenshot 1 & 2 */}
        <div className="cms-transfer-toolbar">
          {/* Search Box */}
          <div className="cms-transfer-search-wrap">
            <div className="cms-transfer-search-icon">
              <Search size={15} />
            </div>
            <input
              type="text"
              className="cms-transfer-search-input"
              placeholder="Search student, adm no, room..."
              value={transferSearch}
              onChange={(e) => setTransferSearch(e.target.value)}
            />
          </div>

          {/* Filter Dropdown matching Screenshot 1 & 2 */}
          <div className="cms-transfer-filter-container">
            <button
              type="button"
              className="cms-transfer-filter-trigger"
              onClick={() => setIsTransferFilterOpen(!isTransferFilterOpen)}
            >
              <span>{currentFilterLabel}</span>
              <ChevronDown
                size={16}
                style={{
                  transform: isTransferFilterOpen ? "rotate(180deg)" : "none",
                  transition: "transform 0.15s ease",
                  color: "var(--cms-muted)",
                }}
              />
            </button>

            {isTransferFilterOpen && (
              <div className="cms-transfer-filter-menu">
                <div
                  className={`cms-transfer-filter-option ${transferFilter === "" ? "selected" : ""}`}
                  onClick={() => {
                    setTransferFilter("");
                    setIsTransferFilterOpen(false);
                  }}
                >
                  <span>Select</span>
                </div>
                <div
                  className={`cms-transfer-filter-option ${transferFilter === "all" || !transferFilter ? "selected" : ""}`}
                  onClick={() => {
                    setTransferFilter("all");
                    setIsTransferFilterOpen(false);
                  }}
                >
                  <span>All Requests</span>
                  {(transferFilter === "all" || !transferFilter) && (
                    <Check size={14} style={{ color: "var(--cms-primary)" }} />
                  )}
                </div>
                <div
                  className={`cms-transfer-filter-option ${transferFilter === "Room Transfer" ? "selected" : ""}`}
                  onClick={() => {
                    setTransferFilter("Room Transfer");
                    setIsTransferFilterOpen(false);
                  }}
                >
                  <span>Room Transfer</span>
                  {transferFilter === "Room Transfer" && (
                    <Check size={14} style={{ color: "var(--cms-primary)" }} />
                  )}
                </div>
                <div
                  className={`cms-transfer-filter-option ${transferFilter === "Bed Vacate" ? "selected" : ""}`}
                  onClick={() => {
                    setTransferFilter("Bed Vacate");
                    setIsTransferFilterOpen(false);
                  }}
                >
                  <span>Bed Vacate</span>
                  {transferFilter === "Bed Vacate" && (
                    <Check size={14} style={{ color: "var(--cms-primary)" }} />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Table Card matching Screenshot 1 & 2 */}
        <div className="cms-transfer-table-card" style={{ overflow: "hidden" }}>
          <div className="cms-hostel-table-scroll">
            <table className="cms-transfer-table">
            <thead>
              <tr>
                <th className="cms-transfer-th">STUDENT</th>
                <th className="cms-transfer-th">ADM NO</th>
                <th className="cms-transfer-th">ACTION TYPE</th>
                <th className="cms-transfer-th">CURRENT ROOM</th>
                <th className="cms-transfer-th">TARGET ROOM / FEE ADJUSTMENT</th>
                <th className="cms-transfer-th">DATE</th>
                <th className="cms-transfer-th">STATUS</th>
                <th className="cms-transfer-th" style={{ textAlign: "right" }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: "40px 16px", textAlign: "center", color: "var(--cms-muted)", fontStyle: "italic", fontWeight: 600 }}>
                    No transfer or vacate records found.
                  </td>
                </tr>
              ) : (
                paginatedTransfers.map((t) => {
                  const st = (t.status || t.approvalStatus || "Pending").toLowerCase();
                  const isApproved = st === "approved";
                  const isCompleted = st === "completed";
                  const isRejected = st.includes("reject") || st.includes("cancel");
                  const isPending = !isApproved && !isCompleted && !isRejected;

                  const matchedAlloc = (allocations || []).find((a) =>
                    (t.allocationId && Number(a.id || a.allocationId) === Number(t.allocationId)) ||
                    (t.studentId && Number(a.studentId) === Number(t.studentId)) ||
                    (t.admissionNo && a.admissionNo === t.admissionNo)
                  );
                  const sName = t.studentName || matchedAlloc?.studentName || (t.studentId ? `Student #${t.studentId}` : "-");
                  const admNo = t.admissionNo || matchedAlloc?.admissionNo || "-";
                  const curBlock = t.currentBlock || t.fromHostelName || matchedAlloc?.blockName || (t.currentRoomDisplay ? t.currentRoomDisplay.split(" (")[0] : "-");
                  const curRoomRaw = t.currentRoom || t.fromRoomNumber || matchedAlloc?.roomNumber || matchedAlloc?.room || "";
                  const curRoom = String(curRoomRaw).replace("Room #", "").trim() || "-";

                  return (
                    <tr key={t.id} className="cms-transfer-row">
                      <td className="cms-transfer-td">
                        <span className="cms-transfer-student-name">{sName}</span>
                      </td>
                      <td className="cms-transfer-td">
                        <span className="cms-transfer-adm">{admNo}</span>
                      </td>
                      <td className="cms-transfer-td">
                        <span className="cms-transfer-action-type">{t.actionType || t.requestType}</span>
                      </td>
                      <td className="cms-transfer-td">
                        <div className="cms-transfer-room-cell">
                          <span className="cms-transfer-room-block">
                            {curBlock}
                          </span>
                          <span className="cms-transfer-room-num">
                            (#{curRoom})
                          </span>
                        </div>
                      </td>
                      <td className="cms-transfer-td">
                        <div className="cms-transfer-target-cell">
                          {t.targetDisplayTitle && (
                            <span className="cms-transfer-target-title">{t.targetDisplayTitle}</span>
                          )}
                          {t.targetDisplaySub && (
                            <span className="cms-transfer-target-sub">{t.targetDisplaySub}</span>
                          )}
                          {t.feeAdjustment && (
                            <span className="cms-transfer-fee-badge">{t.feeAdjustment}</span>
                          )}
                        </div>
                      </td>
                      <td className="cms-transfer-td">
                        <span style={{ color: "var(--cms-muted)", fontSize: 12 }}>
                          {t.date || t.requestDate}
                        </span>
                      </td>
                      <td className="cms-transfer-td">
                        <span
                          className={`cms-outpass-status-pill ${
                            isApproved || isCompleted
                              ? "cms-outpass-status-approved"
                              : isPending
                              ? "cms-outpass-status-pending"
                              : "cms-outpass-status-rejected"
                          }`}
                        >
                          {isPending ? "Pending" : (t.status || t.approvalStatus || "Completed")}
                        </span>
                      </td>
                      <td className="cms-transfer-td" style={{ textAlign: "right" }}>
                        <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                          {isPending && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleUpdateTransferStatus(t.id, "Approved")}
                                className="cms-outpass-action-btn approve"
                                title="Approve Request"
                              >
                                <CheckCircle2 size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateTransferStatus(t.id, "Rejected")}
                                className="cms-outpass-action-btn reject"
                                title="Reject Request"
                              >
                                <XCircle size={16} />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setModal({ isOpen: true, type: "transfer", mode: "view", data: t })}
                            className="cms-outpass-action-btn view"
                            title="View details"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            type="button"
                            className="cms-outpass-action-btn delete"
                            title="Delete Record"
                            onClick={() => handleDeleteTransfer(t)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {filtered.length > 0 && (
          <HostelPagination
            currentPage={transferCurrentPage}
            totalItems={filtered.length}
            pageSize={transferPerPage}
            onPageChange={setTransferCurrentPage}
            itemLabel="requests"
          />
        )}
      </div>
    </div>
    );
  };

  // 9. Attendance (Exact match for Screenshots 1 & 2)
  const renderAttendance = () => {
    const shiftData = attendanceMap[attendanceShift] || {};

    const filtered = attendanceStudents.filter((s) => {
      const q = attendanceSearch.toLowerCase().trim();
      const matchQ =
        !q ||
        String(s.name || "").toLowerCase().includes(q) ||
        String(s.id || "").toLowerCase().includes(q) ||
        String(s.admissionNo || "").toLowerCase().includes(q) ||
        String(s.roomBed || "").toLowerCase().includes(q) ||
        String(s.room || "").toLowerCase().includes(q);

      const blk = blocks.find((b) => b.name === attendanceBlock || b.code === attendanceBlock || String(b.id) === String(attendanceBlock));
      const matchBlock =
        !attendanceBlock ||
        attendanceBlock === "all" ||
        s.block === attendanceBlock ||
        s.blockCode === attendanceBlock ||
        (blk && (s.block === blk.name || s.blockCode === blk.code || String(s.hostelId) === String(blk.id)));

      const matchRoom =
        !attendanceRoom ||
        attendanceRoom === "all" ||
        cleanRoomNumber(s.room) === attendanceRoom ||
        cleanRoomNumber(s.roomBed) === attendanceRoom;

      return matchQ && matchBlock && matchRoom;
    });

    // Pagination (10 students per page)
    const attendancePerPage = 10;
    const totalPages = Math.max(1, Math.ceil(filtered.length / attendancePerPage));
    const currentPageClamped = Math.min(Math.max(1, attendanceCurrentPage), totalPages);
    const startIndex = (currentPageClamped - 1) * attendancePerPage;
    const endIndex = Math.min(startIndex + attendancePerPage, filtered.length);
    const paginatedAttendance = filtered.slice(startIndex, endIndex);

    const totalCount = filtered.length;
    const presentCount = filtered.filter((s) => shiftData[s.id]?.status === "Present").length;
    const absentCount = filtered.filter((s) => shiftData[s.id]?.status === "Absent").length;
    const leaveCount = filtered.filter((s) => shiftData[s.id]?.status === "Leave").length;
    const halfDayCount = filtered.filter((s) => shiftData[s.id]?.status === "Half Day").length;

    // Aggregate metrics across active student list for Monthly and Custom range
    let aggPresent = 0;
    let aggAbsent = 0;
    let aggLeave = 0;
    let aggHalf = 0;
    let aggTotal = 0;
    if (attendanceFrequency !== "daily") {
      filtered.forEach((s) => {
        const st = getStudentPeriodStats(s, attendanceFrequency);
        aggPresent += st.present;
        aggAbsent += st.absent;
        aggLeave += st.leave;
        aggHalf += st.halfDay;
        aggTotal += st.total;
      });
    }
    const aggPct = aggTotal > 0 ? Math.round(((aggPresent + aggHalf * 0.5) / aggTotal) * 100) : 0;

    // Available hostel block options for dropdown strictly deduplicated
    const attendanceBlockOptions = Array.from(
      new Set([
        ...blocks.map((b) => b.name).filter(Boolean),
        ...attendanceStudents.map((s) => s.block).filter(Boolean),
      ])
    );

    // Available room options for selected block strictly deduplicated and canonicalized
    const attendanceRoomOptions = (() => {
      const set = new Set();
      const blk = blocks.find((b) => b.name === attendanceBlock || b.code === attendanceBlock || String(b.id) === String(attendanceBlock));
      attendanceStudents
        .filter((s) => !attendanceBlock || attendanceBlock === "all" || s.block === attendanceBlock || s.blockCode === attendanceBlock || (blk && (s.block === blk.name || s.blockCode === blk.code)))
        .forEach((s) => {
          const c = cleanRoomNumber(s.room);
          if (c) set.add(c);
        });
      rooms
        .filter((r) => !attendanceBlock || attendanceBlock === "all" || r.blockName === attendanceBlock || r.block === attendanceBlock || (blk && (String(r.hostelId) === String(blk.id) || r.block === blk.code || r.blockName === blk.name)))
        .forEach((r) => {
          const c = cleanRoomNumber(r.roomNo);
          if (c) set.add(c);
        });
      return Array.from(set).sort((a, b) => {
        const numA = parseInt(a.replace(/\D/g, "") || "0", 10);
        const numB = parseInt(b.replace(/\D/g, "") || "0", 10);
        if (numA !== numB) return numA - numB;
        return a.localeCompare(b);
      });
    })();

    const activeMonthObj = resolvedMonthOptions.find((m) => m.value === attendanceMonth);

    return (
      <div className="cms-hostel-stack">
        {/* Section Header */}
        <div className="cms-att-header-row">
          <div className="cms-att-title-group">
            <Calendar size={22} style={{ color: "var(--cms-primary)" }} />
            <h2>Hostel Attendance</h2>
          </div>
          <button
            type="button"
            onClick={handleSaveAttendanceLog}
            className="cms-btn cms-btn-primary"
            style={{ borderRadius: 9999, height: 36, padding: "0 18px", fontSize: 13, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Bookmark size={15} /> Save Attendance Log
          </button>
        </div>

        {/* Shift and View Controls Row */}
        <div className="cms-att-ctrl-row-compact">
          {/* Left: Morning / Night Shift Switch */}
          <div className="cms-att-shift-switch-compact">
            <button
              type="button"
              className={`cms-att-shift-btn-compact ${attendanceShift === "morning" ? "is-active" : ""}`}
              onClick={() => setAttendanceShift("morning")}
            >
              <Sun size={15} style={{ color: attendanceShift === "morning" ? "#ffffff" : "var(--cms-amber)" }} />
              Morning Attendance
            </button>
            <button
              type="button"
              className={`cms-att-shift-btn-compact ${attendanceShift === "night" ? "is-active" : ""}`}
              onClick={() => setAttendanceShift("night")}
            >
              <Moon size={15} style={{ color: attendanceShift === "night" ? "#ffffff" : "var(--cms-muted)" }} />
              Night Attendance
            </button>
          </div>

          {/* Right: Daily / Monthly / Custom Range toggle & Export Report */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div className="cms-att-freq-compact" role="tablist" aria-label="Attendance Mode">
              <button
                type="button"
                className={`cms-att-freq-btn-compact ${attendanceFrequency === "daily" ? "is-active" : ""}`}
                onClick={() => handleSelectAttendanceFrequency("daily")}
              >
                Daily Attendance
              </button>
              <button
                type="button"
                className={`cms-att-freq-btn-compact ${attendanceFrequency === "monthly" ? "is-active" : ""}`}
                onClick={() => handleSelectAttendanceFrequency("monthly")}
              >
                Monthly Attendance
              </button>
              <button
                type="button"
                className={`cms-att-freq-btn-compact ${attendanceFrequency === "custom" ? "is-active" : ""}`}
                onClick={() => handleSelectAttendanceFrequency("custom")}
              >
                Custom Range
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleExportAttendanceReport(filtered)}
              className="cms-att-export-btn-compact"
            >
              <FileSpreadsheet size={15} /> Export Report
            </button>
          </div>
        </div>

        {/* Filter Card / Bar */}
        <div className={`cms-att-filter-card-compact ${attendanceFrequency === "custom" ? "has-custom-range" : ""}`}>
          {/* 1. SEARCH STUDENT */}
          <div>
            <label className="cms-att-filter-lbl-compact">SEARCH STUDENT</label>
            <div style={{ position: "relative", width: "100%" }}>
              <Search
                size={14}
                style={{
                  position: "absolute",
                  left: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--cms-muted)",
                  pointerEvents: "none",
                }}
              />
              <input
                type="text"
                placeholder="Search by name, adm no, room..."
                value={attendanceSearch}
                onChange={(e) => setAttendanceSearch(e.target.value)}
                className="cms-alloc-input-compact"
                style={{ height: 34, paddingLeft: 34, fontSize: 12.5 }}
              />
            </div>
          </div>

          {/* 2. DYNAMIC ATTENDANCE DATE / MONTH / DATE RANGE */}
          <div>
            {attendanceFrequency === "daily" && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <label className="cms-att-filter-lbl-compact" style={{ margin: 0 }}>
                    ATTENDANCE DATE <span style={{ color: "var(--cms-red)" }}>*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setAttendanceDate(getTodayDateStr())}
                    className="cms-att-today-badge-btn"
                    title="Jump to Today's Date"
                  >
                    Today
                  </button>
                </div>
                <div style={{ position: "relative", width: "100%", marginTop: 4 }}>
                  <input
                    type="date"
                    value={attendanceDate}
                    onChange={(e) => setAttendanceDate(e.target.value)}
                    className="cms-alloc-input-compact"
                    style={{ height: 34, paddingLeft: 12, paddingRight: 12, fontSize: 12.5, fontWeight: 600 }}
                  />
                </div>
              </>
            )}

            {attendanceFrequency === "monthly" && (
              <>
                <label className="cms-att-filter-lbl-compact">
                  MONTH <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <div style={{ position: "relative", width: "100%" }}>
                  <select
                    value={attendanceMonth}
                    onChange={(e) => setAttendanceMonth(e.target.value)}
                    className="cms-alloc-select-compact"
                    style={{ height: 34, fontSize: 12.5, fontWeight: 600 }}
                  >
                    {resolvedMonthOptions.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <div
                    style={{
                      position: "absolute",
                      right: 12,
                      top: "50%",
                      transform: "translateY(-50%)",
                      pointerEvents: "none",
                      color: "var(--cms-muted)",
                      display: "flex",
                      alignItems: "center",
                    }}
                  >
                    <ChevronDown size={14} />
                  </div>
                </div>
              </>
            )}

            {attendanceFrequency === "custom" && (
              <>
                <label className="cms-att-filter-lbl-compact">
                  DATE RANGE <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <div className="cms-att-date-range-group">
                  <div className="cms-att-date-range-input-wrap">
                    <input
                      type="date"
                      value={customRangeStart}
                      onChange={(e) => handleCustomStartChange(e.target.value)}
                      className={`cms-alloc-input-compact cms-att-range-input ${rangeError && !customRangeStart ? "is-invalid" : ""}`}
                      aria-label="Start Date"
                      title="Start Date"
                    />
                  </div>
                  <span className="cms-att-range-arrow" aria-hidden="true">
                    <ArrowRight size={13} />
                  </span>
                  <div className="cms-att-date-range-input-wrap">
                    <input
                      type="date"
                      value={customRangeEnd}
                      onChange={(e) => handleCustomEndChange(e.target.value)}
                      className={`cms-alloc-input-compact cms-att-range-input ${rangeError && (!customRangeEnd || customRangeStart > customRangeEnd) ? "is-invalid" : ""}`}
                      aria-label="End Date"
                      title="End Date"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyCustomRange}
                    className="cms-att-range-apply-btn"
                    title="Apply Range"
                  >
                    Apply
                  </button>
                  {(customRangeStart || customRangeEnd) && (
                    <button
                      type="button"
                      onClick={handleClearCustomRange}
                      className="cms-att-range-clear-btn"
                      title="Clear Range"
                      aria-label="Clear date range"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                {rangeError && (
                  <div className="cms-att-range-error-text">
                    <AlertCircle size={11} />
                    <span>{rangeError}</span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* 3. HOSTEL BLOCK */}
          <div>
            <label className="cms-att-filter-lbl-compact">HOSTEL BLOCK</label>
            <div style={{ position: "relative", width: "100%" }}>
              <select
                value={attendanceBlock}
                onChange={(e) => {
                  setAttendanceBlock(e.target.value);
                  setAttendanceRoom("all");
                }}
                className="cms-alloc-select-compact"
                style={{ height: 34, fontSize: 12.5 }}
              >
                <option value="all">All Hostel Blocks</option>
                {attendanceBlockOptions.map((blk) => (
                  <option key={blk} value={blk}>
                    {blk}
                  </option>
                ))}
              </select>
              <div
                style={{
                  position: "absolute",
                  right: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  pointerEvents: "none",
                  color: "var(--cms-muted)",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <ChevronDown size={14} />
              </div>
            </div>
          </div>

          {/* 4. ROOM / FLOOR */}
          <div>
            <label className="cms-att-filter-lbl-compact">ROOM / FLOOR</label>
            <div style={{ position: "relative", width: "100%" }}>
              <select
                value={attendanceRoom}
                onChange={(e) => setAttendanceRoom(e.target.value)}
                className="cms-alloc-select-compact"
                style={{ height: 34, fontSize: 12.5 }}
              >
                <option value="all">All Rooms</option>
                {attendanceRoomOptions.map((rm) => (
                  <option key={rm} value={rm}>
                    Room #{rm}
                  </option>
                ))}
              </select>
              <div
                style={{
                  position: "absolute",
                  right: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  pointerEvents: "none",
                  color: "var(--cms-muted)",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <ChevronDown size={14} />
              </div>
            </div>
          </div>
        </div>

        {/* Attendance Summary Card */}
        <div className="cms-att-summary-card-compact">
          {/* Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "50%",
                  background: "var(--cms-primary-soft)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--cms-primary)",
                }}
              >
                <Users size={16} />
              </div>
              <h3 style={{ margin: 0, fontSize: "0.88rem", fontWeight: 800, color: "var(--cms-text)", letterSpacing: "0.02em" }}>
                ATTENDANCE SUMMARY ({attendanceShift.toUpperCase()})
              </h3>
            </div>
            <span style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--cms-muted)" }}>
              {attendanceFrequency === "daily" && `Date: ${attendanceDate}`}
              {attendanceFrequency === "monthly" && `Month: ${activeMonthObj?.label || attendanceMonth}`}
              {attendanceFrequency === "custom" &&
                `Date Range: ${appliedCustomRange.start || "--"} → ${appliedCustomRange.end || "--"}`}
            </span>
          </div>

          {/* Stat Boxes */}
          {attendanceFrequency === "daily" ? (
            <>
              <div className="cms-att-stat-grid-compact">
                <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-primary-soft)" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-primary)", letterSpacing: "0.04em" }}>
                    TOTAL STUDENTS
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--cms-text)", lineHeight: 1 }}>
                    {totalCount}
                  </div>
                </div>

                <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-green-soft)" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-green)", letterSpacing: "0.04em" }}>
                    PRESENT
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--cms-green)", lineHeight: 1 }}>
                    {presentCount}
                  </div>
                </div>

                <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-red-soft)" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-red)", letterSpacing: "0.04em" }}>
                    ABSENT
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--cms-red)", lineHeight: 1 }}>
                    {absentCount}
                  </div>
                </div>

                <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-info-soft)" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-info)", letterSpacing: "0.04em" }}>
                    ON LEAVE
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--cms-info)", lineHeight: 1 }}>
                    {leaveCount}
                  </div>
                </div>

                <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-amber-soft)" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-amber)", letterSpacing: "0.04em" }}>
                    HALF DAY
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--cms-amber)", lineHeight: 1 }}>
                    {halfDayCount}
                  </div>
                </div>
              </div>

              {/* Quick Bulk Actions for Daily Roll Call */}
              <div className="cms-att-bulk-row-compact">
                <span>QUICK BULK ACTIONS:</span>
                <button
                  type="button"
                  onClick={() => handleBulkMarkAttendance("Present")}
                  className="cms-att-bulk-btn-compact"
                  style={{ background: "var(--cms-green-soft)", color: "var(--cms-green)" }}
                >
                  Mark All Present
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkMarkAttendance("Absent")}
                  className="cms-att-bulk-btn-compact"
                  style={{ background: "var(--cms-red-soft)", color: "var(--cms-red)" }}
                >
                  Mark All Absent
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkMarkAttendance("Leave")}
                  className="cms-att-bulk-btn-compact"
                  style={{ background: "var(--cms-info-soft)", color: "var(--cms-info)" }}
                >
                  Mark All Leave
                </button>
                <button
                  type="button"
                  onClick={handleClearAttendanceSelection}
                  className="cms-att-bulk-btn-compact"
                  style={{ background: "var(--cms-subtle)", color: "var(--cms-muted)", border: "1px solid var(--cms-border)" }}
                >
                  Clear Selection
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Aggregated Period Stat Boxes */}
              <div className="cms-att-stat-grid-compact">
                <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-primary-soft)" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-primary)", letterSpacing: "0.04em" }}>
                    TOTAL RESIDENTS
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--cms-text)", lineHeight: 1 }}>
                    {totalCount}
                  </div>
                </div>

                <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-info-soft)" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-info)", letterSpacing: "0.04em" }}>
                    RECORDED LOGS
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--cms-info)", lineHeight: 1 }}>
                    {aggTotal}
                  </div>
                </div>

                <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-green-soft)" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-green)", letterSpacing: "0.04em" }}>
                    PRESENT LOGS
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--cms-green)", lineHeight: 1 }}>
                    {aggPresent}
                  </div>
                </div>

                <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-red-soft)" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-red)", letterSpacing: "0.04em" }}>
                    ABSENT LOGS
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--cms-red)", lineHeight: 1 }}>
                    {aggAbsent}
                  </div>
                </div>

                <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-amber-soft)" }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-amber)", letterSpacing: "0.04em" }}>
                    ATTENDANCE RATE
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "var(--cms-amber)", lineHeight: 1 }}>
                    {aggPct}%
                  </div>
                </div>
              </div>

              <div className="cms-att-period-info-banner">
                <Info size={14} style={{ color: "var(--cms-primary)", flexShrink: 0 }} />
                <span>
                  Showing aggregated records for {attendanceFrequency === "monthly" ? activeMonthObj?.label || attendanceMonth : `${appliedCustomRange.start} → ${appliedCustomRange.end}`}. Click on any student row or <strong>View Logs</strong> to inspect their complete individual history.
                </span>
              </div>
            </>
          )}
        </div>

        {/* Attendance Main Table */}
        <div className="cms-hostel-compact-card">
          <div className="cms-hostel-table-scroll">
            <table className="cms-hostel-compact-table">
              {attendanceFrequency === "daily" ? (
                <>
                  <thead>
                    <tr>
                      <th>ADMISSION NO</th>
                      <th>STUDENT NAME</th>
                      <th>HOSTEL BLOCK</th>
                      <th>ROOM &amp; BED NO</th>
                      <th style={{ textAlign: "center" }}>ATTENDANCE STATUS</th>
                      <th style={{ textAlign: "center" }}>IN TIME</th>
                      <th style={{ textAlign: "center" }}>ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: "center", padding: "36px 18px", color: "var(--cms-muted)" }}>
                          <Users size={30} style={{ color: "var(--cms-muted)", marginBottom: 6 }} />
                          <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--cms-text)" }}>No Students Found</div>
                          <div style={{ fontSize: 12, color: "var(--cms-muted)" }}>No resident students match the selected block and filters.</div>
                        </td>
                      </tr>
                    ) : (
                      paginatedAttendance.map((s) => {
                        const currentStatus = shiftData[s.id]?.status || "";
                        const currentInTime = shiftData[s.id]?.inTime || s.inTime || "07:00";
                        return (
                          <tr key={s.id}>
                            <td>
                              <span style={{ color: "var(--cms-muted)", fontWeight: 500 }}>
                                {s.admissionNo || s.id}
                              </span>
                            </td>
                            <td>
                              <button
                                type="button"
                                onClick={() => setSelectedStudentForAttendance(s)}
                                className="cms-att-student-btn"
                                title="Click to view full attendance history"
                              >
                                <strong>{s.name}</strong>
                              </button>
                            </td>
                            <td>
                              <span style={{ color: "var(--cms-text)", fontWeight: 600 }}>{s.block}</span>
                            </td>
                            <td>
                              <span style={{ color: "var(--cms-muted)" }}>{s.roomBed || `${s.room} (${s.bed})`}</span>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <div className="cms-att-status-group">
                                <button
                                  type="button"
                                  className={`cms-att-status-pill ${currentStatus === "Present" ? "is-present" : ""}`}
                                  onClick={() => handleToggleAttendance(s.id, "Present")}
                                >
                                  Present
                                </button>
                                <button
                                  type="button"
                                  className={`cms-att-status-pill ${currentStatus === "Absent" ? "is-absent" : ""}`}
                                  onClick={() => handleToggleAttendance(s.id, "Absent")}
                                >
                                  Absent
                                </button>
                                <button
                                  type="button"
                                  className={`cms-att-status-pill ${currentStatus === "Half Day" ? "is-halfday" : ""}`}
                                  onClick={() => handleToggleAttendance(s.id, "Half Day")}
                                >
                                  Half Day
                                </button>
                                <button
                                  type="button"
                                  className={`cms-att-status-pill ${currentStatus === "Leave" ? "is-leave" : ""}`}
                                  onClick={() => handleToggleAttendance(s.id, "Leave")}
                                >
                                  Leave
                                </button>
                              </div>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <strong style={{ color: "var(--cms-text)", fontSize: 12.5 }}>
                                {currentInTime}
                              </strong>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <button
                                type="button"
                                onClick={() => setSelectedStudentForAttendance(s)}
                                className="cms-att-view-action-btn"
                                title="View Student Attendance Log"
                              >
                                <Eye size={13} /> View
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </>
              ) : (
                <>
                  <thead>
                    <tr>
                      <th>ADMISSION NO</th>
                      <th>STUDENT NAME</th>
                      <th>HOSTEL BLOCK</th>
                      <th>ROOM &amp; BED NO</th>
                      <th style={{ textAlign: "center" }}>PRESENT</th>
                      <th style={{ textAlign: "center" }}>ABSENT</th>
                      <th style={{ textAlign: "center" }}>ON LEAVE</th>
                      <th style={{ textAlign: "center" }}>HALF DAY</th>
                      <th style={{ textAlign: "center" }}>TOTAL LOGS</th>
                      <th style={{ textAlign: "center" }}>ATTENDANCE %</th>
                      <th style={{ textAlign: "center" }}>ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={11} style={{ textAlign: "center", padding: "36px 18px", color: "var(--cms-muted)" }}>
                          <Users size={30} style={{ color: "var(--cms-muted)", marginBottom: 6 }} />
                          <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--cms-text)" }}>No Students Found</div>
                          <div style={{ fontSize: 12, color: "var(--cms-muted)" }}>No resident students match the selected block and filters.</div>
                        </td>
                      </tr>
                    ) : (
                      paginatedAttendance.map((s) => {
                        const stats = getStudentPeriodStats(s, attendanceFrequency);
                        return (
                          <tr key={s.id}>
                            <td>
                              <span style={{ color: "var(--cms-muted)", fontWeight: 500 }}>
                                {s.admissionNo || s.id}
                              </span>
                            </td>
                            <td>
                              <button
                                type="button"
                                onClick={() => setSelectedStudentForAttendance(s)}
                                className="cms-att-student-btn"
                                title={`Click to view ${attendanceFrequency === "monthly" ? "monthly" : "custom range"} details`}
                              >
                                <strong>{s.name}</strong>
                              </button>
                            </td>
                            <td>
                              <span style={{ color: "var(--cms-text)", fontWeight: 600 }}>{s.block}</span>
                            </td>
                            <td>
                              <span style={{ color: "var(--cms-muted)" }}>{s.roomBed || `${s.room} (${s.bed})`}</span>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <span className="cms-att-stat-badge is-present">{stats.present}d</span>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <span className="cms-att-stat-badge is-absent">{stats.absent}d</span>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <span className="cms-att-stat-badge is-leave">{stats.leave}d</span>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <span className="cms-att-stat-badge is-halfday">{stats.halfDay}d</span>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <strong style={{ color: "var(--cms-text)", fontSize: 13 }}>
                                {stats.total}
                              </strong>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <span
                                className={`cms-att-pct-pill ${
                                  stats.pct >= 75 ? "is-high" : stats.pct >= 50 ? "is-mid" : "is-low"
                                }`}
                              >
                                {stats.pct}%
                              </span>
                            </td>
                            <td style={{ textAlign: "center" }}>
                              <button
                                type="button"
                                onClick={() => setSelectedStudentForAttendance(s)}
                                className="cms-att-view-action-btn"
                                title="View detailed logs"
                              >
                                <Eye size={13} /> {attendanceFrequency === "monthly" ? "View Month" : "View Range"}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </>
              )}
            </table>
          </div>

          {/* Pagination Controls */}
          {filtered.length > 0 && (
            <HostelPagination
              currentPage={attendanceCurrentPage}
              totalItems={filtered.length}
              pageSize={attendancePerPage}
              onPageChange={setAttendanceCurrentPage}
              itemLabel="students"
            />
          )}
        </div>
      </div>
    );
  };

  // 10. Hostel Reports (All 9 Categories backed by live DB + backend report endpoints)
  const renderReports = () => {
    const collegeDisplayName =
      user?.collegeName ||
      "";

    const backendStudentMap = new Map();
    if (Array.isArray(backendReports?.students)) {
      backendReports.students.forEach((bs) => {
        if (bs?.studentId) backendStudentMap.set(`sid-${bs.studentId}`, bs);
        if (bs?.admissionNo) backendStudentMap.set(`adm-${String(bs.admissionNo).trim().toLowerCase()}`, bs);
      });
    }

    const occReportPayload = backendReports?.occupancy;
    const occReportBlocks = Array.isArray(occReportPayload)
      ? occReportPayload
      : extractCollection(occReportPayload?.blocks ?? occReportPayload);
    const occReportRooms = Array.isArray(occReportPayload?.rooms) ? occReportPayload.rooms : [];

    // 1. Build distinct normalized dataset for each of the 9 report categories
    let rawData = [];
    if (reportCategory === "Monthly Revenue & Fee Report") {
      rawData = revenueStudentRecords.map((r) => {
        const bs = backendStudentMap.get(`sid-${r.studentId}`) || backendStudentMap.get(`adm-${String(r.admissionNo || "").trim().toLowerCase()}`);
        const backendPaid = parseNumericHostelAmount(bs?.paidAmount ?? bs?.collectedAmount ?? bs?.feePaid);
        const paidAmount = Math.max(Number(r.paidAmount) || 0, backendPaid);
        const bsFee = parseNumericHostelAmount(
          bs?.monthlyFee ?? bs?.hostelFeeAmount ?? bs?.feeAmount ?? bs?.monthlyHostelFee ?? bs?.hostelFee ?? bs?.fee
        );
        const monthlyFee = Number(r.monthlyFee) > 0 ? Number(r.monthlyFee) : bsFee;
        const isFeeConfigured = Boolean(r.isFeeConfigured || monthlyFee > 0);
        const dueAmount = Math.max(0, monthlyFee - paidAmount);
        const paymentStatus = !isFeeConfigured
          ? "Fee Not Configured"
          : monthlyFee <= 0
          ? paidAmount > 0
            ? "Paid"
            : "Not Applicable"
          : dueAmount === 0
          ? "Paid"
          : paidAmount > 0
          ? "Partially Paid"
          : "Pending";
        return {
          ...r,
          isFeeConfigured,
          monthlyFee,
          paidAmount,
          dueAmount,
          paymentStatus,
        };
      });
    } else if (reportCategory === "Block Report") {
      rawData = enrichedBlocks.map((b) => {
        const occBlk = occReportBlocks.find(
          (ob) => Number(ob.hostelId || ob.id) === Number(b.id) || (ob.hostelCode && ob.hostelCode === b.code)
        );
        return {
          ...b,
          totalRooms: Number(occBlk?.totalRooms ?? b.totalRooms ?? 0),
          totalBeds: Number(occBlk?.totalBeds ?? b.totalBeds ?? 0),
          occupiedBeds: Number(occBlk?.occupiedBeds ?? b.occupiedBeds ?? 0),
          vacantBeds: Number(occBlk?.vacantBeds ?? occBlk?.availableBeds ?? b.vacantBeds ?? 0),
        };
      });
    } else if (reportCategory === "Room Report") {
      rawData = rooms.map((r) => {
        const occRm = occReportRooms.find((or) => Number(or.roomId || or.id) === Number(r.id));
        const feeInfo = resolveHostelSharingFee({
          room: r,
          hostelId: r.hostelId,
          roomTypeId: r.roomTypeId,
          feeConfigList: feeConfigs,
          categoryList: allCategories.length ? allCategories : categories,
          roomList: rooms,
        });
        const totalBeds = Number(occRm?.totalBeds ?? r.capacity ?? r.bedCapacity ?? feeInfo.capacity ?? 1);
        const rAllocs = activeAllocations.filter(
          (a) =>
            Number(a.roomId) === Number(r.id) ||
            (r.roomNo && String(a.roomNumber) === String(r.roomNo) && Number(a.hostelId) === Number(r.hostelId))
        );
        const distinctBeds = new Set(rAllocs.map((a) => a.bedId || a.bedNumber).filter(Boolean));
        const occupiedBedsCount = occRm?.occupiedBeds !== undefined
          ? Number(occRm.occupiedBeds)
          : distinctBeds.size > 0
          ? distinctBeds.size
          : rAllocs.length;
        const vacantBedsCount = Math.max(0, totalBeds - occupiedBedsCount);
        const roomStatus = occupiedBedsCount >= totalBeds ? "Occupied" : occupiedBedsCount > 0 ? "Partially Occupied" : r.status || "Available";
        return {
          ...r,
          blockName: r.blockName || r.block || blocks.find((b) => Number(b.id) === Number(r.hostelId))?.name || "-",
          roomTypeDisplay: r.type || (r.acType ? `${r.acType} Standard` : feeInfo.sharingType),
          sharingType: feeInfo.sharingType,
          sharingCapacity: feeInfo.capacity,
          totalBeds,
          occupiedBeds: occupiedBedsCount,
          vacantBeds: vacantBedsCount,
          roomStatus,
        };
      });
    } else if (reportCategory === "Bed Allocation Report") {
      rawData = enrichedAllocations.map((a) => ({
        ...a,
        roomDisplay: a.room || (a.roomNumber ? `Room #${a.roomNumber}` : "-"),
        bedDisplay: a.bed || a.bedNumber || "-",
        joinDate: a.joinDate ? (typeof a.joinDate === "string" ? a.joinDate.split("T")[0] : String(a.joinDate).split("T")[0]) : "-",
      }));
    } else if (reportCategory === "Student Allocation Report") {
      const sourceList = enrichedAllocations.length > 0
        ? enrichedAllocations
        : (Array.isArray(backendReports?.students) ? backendReports.students.map((bs) => mapAllocation(bs)) : []);
      rawData = sourceList.map((a) => {
        const bs = backendStudentMap.get(`sid-${a.studentId}`) || backendStudentMap.get(`adm-${String(a.admissionNo || "").trim().toLowerCase()}`);
        const courseVal =
          bs?.courseName ||
          bs?.course ||
          bs?.programName ||
          bs?.className ||
          a.course ||
          "-";
        return {
          ...a,
          studentIdDisplay: a.studentId || bs?.studentId || "-",
          course: courseVal,
          joinDate: a.joinDate ? (typeof a.joinDate === "string" ? a.joinDate.split("T")[0] : String(a.joinDate).split("T")[0]) : "-",
        };
      });
    } else if (reportCategory === "Attendance Report") {
      const apiAtt = Array.isArray(backendReports?.attendance)
        ? backendReports.attendance.map(mapAttendanceRecord).filter(Boolean)
        : [];
      const mergedAttRecords = apiAtt.length > 0 ? apiAtt : attendanceRecords;
      const latestByStudentDate = new Map();
      mergedAttRecords.forEach((rec) => {
        const key = String(rec.studentId || rec.admissionNo || rec.studentName || "").toLowerCase();
        if (!key) return;
        const cur = latestByStudentDate.get(key) || {
          studentId: rec.studentId,
          admissionNo: rec.admissionNo,
          name: rec.studentName,
          block: rec.hostelName,
          roomBed: rec.roomNumber ? `Room #${rec.roomNumber}${rec.bedNumber ? ` (${rec.bedNumber})` : ""}` : "-",
          attendanceDate: rec.attendanceDate || rec.date || attendanceDate,
          checkInStatus: null,
          checkInTime: null,
          checkOutStatus: null,
          checkOutTime: null,
        };
        if (!cur.attendanceDate && (rec.attendanceDate || rec.date)) {
          cur.attendanceDate = rec.attendanceDate || rec.date;
        }
        if (String(rec.session || "").toLowerCase().includes("morn")) {
          cur.checkInStatus = rec.status;
          cur.checkInTime = rec.inTime;
        } else {
          cur.checkOutStatus = rec.status;
          cur.checkOutTime = rec.inTime;
        }
        latestByStudentDate.set(key, cur);
      });

      const studentSource =
        attendanceStudents.length > 0
          ? attendanceStudents
          : Array.from(latestByStudentDate.values());

      rawData = studentSource.map((s) => {
        const key = String(s.studentId || s.admissionNo || s.name || "").toLowerCase();
        const rec = latestByStudentDate.get(key);
        const mapMorn =
          attendanceMap?.morning?.[s.id] ??
          attendanceMap?.morning?.[s.studentId] ??
          attendanceMap?.morning?.[s.admissionNo];
        const mapNight =
          attendanceMap?.night?.[s.id] ??
          attendanceMap?.night?.[s.studentId] ??
          attendanceMap?.night?.[s.admissionNo];
        const checkInStatus =
          (typeof mapMorn === "object" ? mapMorn?.status : mapMorn) ||
          rec?.checkInStatus ||
          "Not Marked";
        const checkInTime =
          (typeof mapMorn === "object" ? mapMorn?.inTime : null) ||
          rec?.checkInTime ||
          "-";
        const checkOutStatus =
          (typeof mapNight === "object" ? mapNight?.status : mapNight) ||
          rec?.checkOutStatus ||
          "Not Marked";
        const checkOutTime =
          (typeof mapNight === "object" ? mapNight?.inTime : null) ||
          rec?.checkOutTime ||
          "-";
        return {
          ...s,
          studentName: s.name || s.studentName || "-",
          attendanceDate: rec?.attendanceDate || attendanceDate || getTodayDateStr(),
          checkInStatus,
          checkInTime,
          checkOutStatus,
          checkOutTime,
          status: checkInStatus !== "Not Marked" ? checkInStatus : checkOutStatus,
        };
      });
    } else if (reportCategory === "Outpass & Leave Report") {
      const apiOutpasses = Array.isArray(backendReports?.outpass) && backendReports.outpass.length > 0
        ? backendReports.outpass.map(mapOutpass)
        : outpasses;
      rawData = apiOutpasses.map((o) => ({
        ...o,
        outpassDate: o.createdAt ? String(o.createdAt).split("T")[0] : (o.departureDate || "-"),
        leaveDate: o.departureDate || (o.outDate ? String(o.outDate).split("T")[0] : "-"),
        returnDate: o.returnDate || "-",
      }));
    } else if (reportCategory === "Transfer & Vacate Report") {
      const apiTransfers = Array.isArray(backendReports?.transfer) && backendReports.transfer.length > 0
        ? backendReports.transfer.map(mapTransfer)
        : transfers;
      rawData = apiTransfers.map((t) => {
        const isVacate =
          String(t.actionType || "").toLowerCase().includes("vacat") ||
          String(t.requestType || "").toLowerCase().includes("vacat");
        const opDate = t.date || t.requestDate || "-";
        return {
          ...t,
          previousRoomDisplay:
            t.currentRoomDisplay ||
            (t.currentBlock ? `${t.currentBlock}${t.currentRoom && t.currentRoom !== "-" ? ` (#${t.currentRoom})` : ""}` : "-"),
          newRoomDisplay: isVacate
            ? "Bed Released (Vacated)"
            : t.targetDisplayTitle || (t.targetBlock && t.targetBlock !== "--" ? `${t.targetBlock} (${t.targetRoom || "-"})` : "-"),
          transferDate: !isVacate ? opDate : "-",
          vacateDate: isVacate ? opDate : "-",
        };
      });
    } else if (reportCategory === "Warden Report") {
      rawData = wardens.map((w) => {
        const assignedRoomsCount = rooms.filter(
          (r) =>
            (w.hostelId && Number(r.hostelId) === Number(w.hostelId)) ||
            (w.assignedHostels && (r.blockName === w.assignedHostels || r.block === w.assignedHostels))
        ).length;
        return {
          ...w,
          assignedRoomsCount,
          assignedHostelDisplay:
            w.assignedHostels ||
            w.hostelName ||
            w.blockName ||
            blocks.find((b) => Number(b.id) === Number(w.hostelId))?.name ||
            "-",
        };
      });
    } else {
      rawData = revenueStudentRecords;
    }

    // 2. Filter by Block
    let filtered = rawData;
    if (reportBlockFilter && reportBlockFilter !== "all" && reportBlockFilter !== "") {
      const bFilter = String(reportBlockFilter || "").toLowerCase().trim();
      const matchedBlock = blocks.find(
        (b) => String(b.name || "").toLowerCase().trim() === bFilter || String(b.code || "").toLowerCase().trim() === bFilter
      );
      const bId = matchedBlock?.id;

      filtered = filtered.filter((item) => {
        if (!item) return false;

        // Check exact ID match if both IDs are available
        if (bId && (item.hostelId || item.blockId || item.id)) {
          if (reportCategory === "Block Report") {
            if (String(item.id) === String(bId)) return true;
          } else if (reportCategory === "Transfer & Vacate Report") {
            if (String(item.fromHostelId) === String(bId) || String(item.toHostelId) === String(bId) || String(item.hostelId) === String(bId)) return true;
          } else {
            if (String(item.hostelId) === String(bId) || String(item.blockId) === String(bId)) return true;
          }
        }

        // Check contextual block name field
        let blk = "";
        if (reportCategory === "Block Report") {
          blk = String(item.name || item.hostelName || item.code || item.hostelCode || "");
        } else if (reportCategory === "Warden Report") {
          blk = String(item.assignedHostelDisplay || item.assignedHostels || item.hostelName || item.blockName || blocks.find(b => Number(b.id) === Number(item.hostelId))?.name || "");
        } else if (reportCategory === "Room Report") {
          blk = String(item.blockName || item.block || item.hostelName || blocks.find(b => Number(b.id) === Number(item.hostelId))?.name || "");
        } else if (reportCategory === "Bed Allocation Report" || reportCategory === "Student Allocation Report") {
          blk = String(item.blockName || item.hostelName || item.blockCode || blocks.find(b => Number(b.id) === Number(item.hostelId))?.name || "");
        } else if (reportCategory === "Attendance Report") {
          blk = String(item.block || item.blockName || "");
        } else if (reportCategory === "Outpass & Leave Report") {
          blk = String(item.blockName || item.hostelName || blocks.find(b => Number(b.id) === Number(item.hostelId))?.name || "");
        } else if (reportCategory === "Transfer & Vacate Report") {
          blk = String(item.currentBlock || item.fromHostelName || item.toHostelName || item.targetBlock || "");
        } else {
          blk = String(item.blockName || item.assignedHostels || item.hostelName || item.block || "");
        }

        const blkClean = blk.toLowerCase().trim();
        if (!blkClean) return false;
        return blkClean.includes(bFilter) || bFilter.includes(blkClean);
      });
    }

    // 3. Filter by Category / Status
    if (reportCategoryFilter && reportCategoryFilter !== "all" && reportCategoryFilter !== "") {
      const cFilter = String(reportCategoryFilter || "").toLowerCase().trim();
      filtered = filtered.filter((item) => {
        if (!item) return false;
        if (reportCategory === "Monthly Revenue & Fee Report") {
          const pStatus = String(item.paymentStatus || "").toLowerCase().trim();
          const sType = String(item.sharingType || "").toLowerCase().trim();
          if (cFilter === "paid") return pStatus === "paid";
          if (cFilter === "partial" || cFilter === "partially paid") return pStatus === "partially paid" || pStatus === "partial";
          if (cFilter === "pending") return pStatus === "pending";
          return pStatus.includes(cFilter) || sType.includes(cFilter);
        }

        if (reportCategory === "Bed Allocation Report" || reportCategory === "Student Allocation Report") {
          const sType = String(item.sharingType || "").toLowerCase().trim();
          if (cFilter.includes("sharing")) return sType.includes(cFilter);
        }

        if (reportCategory === "Attendance Report") {
          const ci = String(item.checkInStatus || "").toLowerCase();
          const co = String(item.checkOutStatus || "").toLowerCase();
          if (cFilter === "present" || cFilter === "absent" || cFilter === "not marked" || cFilter === "on leave") {
            return ci === cFilter || co === cFilter;
          }
        }

        const iStatus = String(item.status || item.roomStatus || "").toLowerCase().trim();
        if (cFilter === "active") return iStatus === "active";
        if (cFilter === "inactive") return iStatus !== "active";

        const catOrType = String(item.category || item.type || item.acType || item.requestType || item.outpassType || item.actionType || item.hostelType || item.sharingType || "").toLowerCase().trim();
        if (cFilter === "boys hostel") return catOrType.includes("boy");
        if (cFilter === "girls hostel") return catOrType.includes("girl");
        if (cFilter === "co-ed") return catOrType.includes("co-ed");
        if (cFilter === "ac") return catOrType.includes("ac") && !catOrType.includes("non-ac");
        if (cFilter === "non-ac") return catOrType.includes("non-ac");
        if (cFilter === "pending") return iStatus === "pending" || catOrType === "pending";
        if (cFilter === "approved") return iStatus === "approved" || catOrType === "approved";
        if (cFilter === "completed") return iStatus === "completed" || catOrType === "completed";
        if (cFilter === "rejected") return iStatus === "rejected" || catOrType === "rejected";
        if (cFilter === "room transfer" || cFilter === "transfer") return catOrType.includes("transfer");
        if (cFilter === "bed vacate" || cFilter === "vacate") return catOrType.includes("vacate");

        const matchStatus = iStatus.includes(cFilter);
        const matchCat = catOrType.includes(cFilter);
        return matchStatus || matchCat;
      });
    }

    // 4. Search Filter
    if (reportSearch.trim()) {
      const q = reportSearch.toLowerCase().trim();
      filtered = filtered.filter((item) => {
        return Object.values(item).some((val) => {
          if (typeof val === "string" || typeof val === "number") {
            return String(val).toLowerCase().includes(q);
          }
          return false;
        });
      });
    }

    // 5. Dynamic Pagination
    const totalReportPages = Math.max(1, Math.ceil(filtered.length / reportPageSize));
    const safeReportPage = Math.min(Math.max(1, reportPage), totalReportPages);
    const paginatedReports = filtered.slice(
      (safeReportPage - 1) * reportPageSize,
      safeReportPage * reportPageSize
    );

    // Helper to get structured columns for report export, printing & rendering
    const getReportColumns = (cat) => {
      switch (cat) {
        case "Monthly Revenue & Fee Report":
          return [
            { key: "admissionNo", label: "Adm No", getter: (r) => r.admissionNo || "-" },
            { key: "studentName", label: "Student Name", getter: (r) => r.studentName || "-" },
            { key: "blockName", label: "Hostel Block", getter: (r) => r.blockName || "-" },
            { key: "roomDisplay", label: "Room No", getter: (r) => r.roomDisplay || r.room || "-" },
            { key: "bedDisplay", label: "Bed No", getter: (r) => r.bedDisplay || r.bed || "-" },
            { key: "sharingType", label: "Sharing Type", getter: (r) => r.sharingType || "-" },
            { key: "monthlyFee", label: "Monthly Hostel Fee", getter: (r) => `₹${Number(r.monthlyFee || 0).toLocaleString()}` },
            { key: "paidAmount", label: "Amount Collected", getter: (r) => `₹${Number(r.paidAmount || 0).toLocaleString()}` },
            { key: "dueAmount", label: "Pending Amount", getter: (r) => `₹${Number(r.dueAmount || 0).toLocaleString()}` },
            { key: "paymentStatus", label: "Payment Status", getter: (r) => r.paymentStatus || "Not Applicable" },
            { key: "receiptNo", label: "Receipt No", getter: (r) => r.receiptNo || "-" },
            { key: "paymentMode", label: "Payment Mode", getter: (r) => r.paymentMode || "-" },
            { key: "lastPaymentDate", label: "Payment Date", getter: (r) => r.lastPaymentDate || "-" },
          ];
        case "Block Report":
          return [
            { key: "code", label: "Block Code", getter: (r) => r.code || r.hostelCode || "-" },
            { key: "name", label: "Block Name", getter: (r) => r.name || r.hostelName || "-" },
            { key: "type", label: "Gender / Category", getter: (r) => r.type || r.category || r.hostelType || "Hostel" },
            { key: "floors", label: "Floors", getter: (r) => r.floors ?? r.totalFloors ?? 1 },
            { key: "totalRooms", label: "Total Rooms", getter: (r) => r.totalRooms ?? 0 },
            { key: "totalBeds", label: "Total Beds", getter: (r) => r.totalBeds ?? 0 },
            { key: "warden", label: "Warden", getter: (r) => r.warden || r.wardenName || "Unassigned" },
            { key: "address", label: "Location", getter: (r) => r.address || r.location || "-" },
            { key: "status", label: "Status", getter: (r) => r.status || "Active" },
          ];
        case "Room Report":
          return [
            { key: "roomNo", label: "Room No", getter: (r) => r.roomNo || r.roomNumber || "-" },
            { key: "blockName", label: "Block Name", getter: (r) => r.blockName || "-" },
            { key: "floor", label: "Floor", getter: (r) => r.floor || "-" },
            { key: "roomTypeDisplay", label: "Room Type", getter: (r) => r.roomTypeDisplay || "-" },
            { key: "sharingCapacity", label: "Sharing Capacity", getter: (r) => `${r.sharingType || "-"} (${r.totalBeds})` },
            { key: "occupiedBeds", label: "Occupied Beds", getter: (r) => r.occupiedBeds ?? 0 },
            { key: "vacantBeds", label: "Available Beds", getter: (r) => r.vacantBeds ?? 0 },
            { key: "roomStatus", label: "Status", getter: (r) => r.roomStatus || "Available" },
          ];
        case "Bed Allocation Report":
          return [
            { key: "admissionNo", label: "Adm No", getter: (r) => r.admissionNo || "-" },
            { key: "studentName", label: "Student Name", getter: (r) => r.studentName || r.name || "-" },
            { key: "blockName", label: "Block", getter: (r) => r.blockName || "-" },
            { key: "roomDisplay", label: "Room No", getter: (r) => r.roomDisplay || r.room || "-" },
            { key: "bedDisplay", label: "Bed No", getter: (r) => r.bedDisplay || r.bed || "-" },
            { key: "sharingType", label: "Sharing Type", getter: (r) => r.sharingType || "-" },
            { key: "monthlyFee", label: "Hostel Fee", getter: (r) => r.monthlyFee > 0 ? `₹${Number(r.monthlyFee).toLocaleString()}/mo` : "-" },
            { key: "joinDate", label: "Allocation Date", getter: (r) => r.joinDate || "-" },
            { key: "status", label: "Status", getter: (r) => r.status || "Active" },
          ];
        case "Student Allocation Report":
          return [
            { key: "studentIdDisplay", label: "Student ID", getter: (r) => r.studentIdDisplay || r.studentId || "-" },
            { key: "admissionNo", label: "Adm No", getter: (r) => r.admissionNo || "-" },
            { key: "studentName", label: "Student Name", getter: (r) => r.studentName || r.name || "-" },
            { key: "course", label: "Course", getter: (r) => r.course || "-" },
            { key: "blockName", label: "Block", getter: (r) => r.blockName || "-" },
            { key: "roomBadge", label: "Room & Bed", getter: (r) => r.roomBadge || "-" },
            { key: "sharingType", label: "Sharing Type", getter: (r) => r.sharingType || "-" },
            { key: "monthlyFee", label: "Hostel Fee", getter: (r) => r.monthlyFee > 0 ? `₹${Number(r.monthlyFee).toLocaleString()}/mo` : "-" },
            { key: "status", label: "Status", getter: (r) => r.status || "Active" },
          ];
        case "Attendance Report":
          return [
            { key: "admissionNo", label: "Adm No", getter: (r) => r.admissionNo || r.id || "-" },
            { key: "studentName", label: "Student Name", getter: (r) => r.studentName || r.name || "-" },
            { key: "block", label: "Block", getter: (r) => r.block || r.blockName || "-" },
            { key: "roomBed", label: "Room & Bed", getter: (r) => r.roomBed || "-" },
            { key: "attendanceDate", label: "Attendance Date", getter: (r) => r.attendanceDate || "-" },
            { key: "checkInStatus", label: "Check-in Status", getter: (r) => `${r.checkInStatus}${r.checkInTime && r.checkInTime !== "-" ? ` (${r.checkInTime})` : ""}` },
            { key: "checkOutStatus", label: "Check-out Status", getter: (r) => `${r.checkOutStatus}${r.checkOutTime && r.checkOutTime !== "-" ? ` (${r.checkOutTime})` : ""}` },
          ];
        case "Outpass & Leave Report":
          return [
            { key: "admissionNo", label: "Adm No", getter: (r) => r.admissionNo || "-" },
            { key: "studentName", label: "Student Name", getter: (r) => r.studentName || "-" },
            { key: "outpassType", label: "Request Type", getter: (r) => r.requestType || r.outpassType || "Outpass" },
            { key: "blockName", label: "Hostel & Room", getter: (r) => r.blockName ? `${r.blockName} (#${r.roomNo || r.roomNumber || "-"})` : (r.roomNo || "-") },
            { key: "outpassDate", label: "Outpass Date", getter: (r) => r.outpassDate || "-" },
            { key: "leaveDate", label: "Leave Date", getter: (r) => r.leaveDate || "-" },
            { key: "returnDate", label: "Return Date", getter: (r) => r.returnDate || "-" },
            { key: "status", label: "Approval Status", getter: (r) => r.status || "Pending" },
          ];
        case "Transfer & Vacate Report":
          return [
            { key: "admissionNo", label: "Adm No", getter: (r) => r.admissionNo || "-" },
            { key: "studentName", label: "Student Name", getter: (r) => r.studentName || "-" },
            { key: "actionType", label: "Action Type", getter: (r) => r.actionType || r.requestType || "-" },
            { key: "previousRoomDisplay", label: "Previous Room", getter: (r) => r.previousRoomDisplay || "-" },
            { key: "newRoomDisplay", label: "New Room", getter: (r) => r.newRoomDisplay || "-" },
            { key: "transferDate", label: "Transfer Date", getter: (r) => r.transferDate || "-" },
            { key: "vacateDate", label: "Vacate Date", getter: (r) => r.vacateDate || "-" },
            { key: "status", label: "Status", getter: (r) => r.status || "Completed" },
          ];
        case "Warden Report":
          return [
            { key: "empId", label: "Emp ID", getter: (r) => r.empId || r.employeeId || "-" },
            { key: "name", label: "Warden Name", getter: (r) => r.name || r.wardenName || "-" },
            { key: "phone", label: "Contact Details", getter: (r) => `${r.phone || r.mobileNumber || "-"}${r.email ? ` | ${r.email}` : ""}` },
            { key: "assignedHostelDisplay", label: "Assigned Hostel Block", getter: (r) => r.assignedHostelDisplay || "-" },
            { key: "assignedRoomsCount", label: "Assigned Rooms", getter: (r) => r.assignedRoomsCount ?? 0 },
            { key: "status", label: "Status", getter: (r) => r.status || "Active" },
          ];
        default:
          return [
            { key: "code", label: "Code", getter: (r) => r.code || r.id || "-" },
            { key: "name", label: "Name", getter: (r) => r.name || "-" },
            { key: "status", label: "Status", getter: (r) => r.status || "Active" },
          ];
      }
    };

    // Print Handler (Isolated window prevents CSS conflicts)
    const handlePrintReport = async () => {
      const cols = getReportColumns(reportCategory);
      const rows = filtered;
      const popup = window.open("", "_blank", "width=1100,height=760");
      if (!popup) {
        showToast("Pop-up blocked. Please allow pop-ups to print reports.", "warning");
        return;
      }
      popup.document.write("<p style='font-family:sans-serif;padding:24px'>Preparing hostel report...</p>");
      const branding = await resolvePdfCollegeBranding().catch(() => null);
      if (!branding?.collegeName) {
        popup.close();
        showToast("Registered college branding could not be resolved.", "danger");
        return;
      }
      const title = `${reportCategory} - ${branding.collegeName}`;
      const dateStr = new Date().toLocaleString();
      const brandHeaderHtml = buildPrintBrandingHeaderHtml(branding, {
        accentColor: "#1b4332",
        borderColor: "#2d6a4f",
        documentTitle: `Hostel Management — ${reportCategory}`,
        documentSubtitle: `Generated: ${dateStr} | Total Records: ${rows.length}`,
      });
      const filterSummary = [
        reportBlockFilter && reportBlockFilter !== "all" ? `Block: ${reportBlockFilter}` : null,
        reportCategoryFilter && reportCategoryFilter !== "all" ? `Filter: ${reportCategoryFilter}` : null,
        reportSearch.trim() ? `Search: "${reportSearch.trim()}"` : null,
      ].filter(Boolean).join(" | ") || "All Records";

      popup.document.open();
      popup.document.write(`<!doctype html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    html, body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #111827; }
    .print-container { padding: 16px; }
    .meta-bar { background: #f3f4f6; padding: 6px 12px; border-radius: 6px; font-size: 11px; color: #374151; margin-bottom: 14px; display: flex; justify-content: space-between; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { background: #e5e7eb; color: #1f2937; font-weight: 700; text-align: left; padding: 8px 10px; border: 1px solid #d1d5db; font-size: 10.5px; text-transform: uppercase; }
    td { padding: 7px 10px; border: 1px solid #e5e7eb; }
    tr:nth-child(even) td { background: #f9fafb; }
  </style>
</head>
<body>
  <div class="print-container">
    ${brandHeaderHtml}
    <div class="meta-bar">
      <span><strong>Scope:</strong> ${filterSummary}</span>
      <span><strong>Official Hostel Audit Report</strong></span>
    </div>
    <table>
      <thead>
        <tr>
          ${cols.map((c) => `<th>${c.label}</th>`).join("")}
        </tr>
      </thead>
      <tbody>
        ${rows.length === 0 ? `<tr><td colspan="${cols.length}" style="text-align:center;padding:24px;color:#9ca3af;">No records found matching filter criteria.</td></tr>` : rows.map((row) => `<tr>${cols.map((c) => `<td>${c.getter ? c.getter(row) : (row[c.key] ?? "-")}</td>`).join("")}</tr>`).join("")}
      </tbody>
    </table>
  </div>
  <script>
    window.addEventListener('load', () => {
      window.focus();
      window.print();
    });
  </script>
</body>
</html>`);
      popup.document.close();
    };

    // Export PDF Handler using jsPDF + autotable
    const handleExportPdf = async () => {
      try {
        const cols = getReportColumns(reportCategory);
        const rows = filtered;
        if (rows.length === 0) {
          showToast("No records to export.", "warning");
          return;
        }

        const [jspdfModule, autoTableModule, branding] = await Promise.all([
          import("jspdf"),
          import("jspdf-autotable"),
          resolvePdfCollegeBranding(),
        ]);
        const jsPDF = jspdfModule?.default || jspdfModule?.jsPDF || jspdfModule;
        const autoTable = autoTableModule?.default || autoTableModule?.autoTable || autoTableModule;

        const doc = new jsPDF({
          orientation: cols.length > 5 ? "landscape" : "portrait",
          unit: "pt",
          format: "a4",
        });

        const dateStr = new Date().toLocaleString();
        const filterSummary = [
          reportBlockFilter && reportBlockFilter !== "all" ? `Block: ${reportBlockFilter}` : null,
          reportCategoryFilter && reportCategoryFilter !== "all" ? `Filter: ${reportCategoryFilter}` : null,
          reportSearch.trim() ? `Search: "${reportSearch.trim()}"` : null,
        ].filter(Boolean).join(" | ") || "All Records";

        const { nextY } = renderJsPdfBrandingHeader(doc, branding, {
          unit: "pt",
          marginX: 36,
          topY: 18,
          primaryColor: [27, 67, 50],
          accentColor: [64, 145, 108],
          documentTitle: `Hostel Management — ${reportCategory}`,
          documentSubtitle: `Exported: ${dateStr} | Records: ${rows.length}`,
        });

        doc.setFontSize(9);
        doc.setTextColor(107, 114, 128);
        doc.text(`Filters: ${filterSummary}`, 36, nextY + 2);

        const tableOptions = {
          startY: nextY + 14,
          head: [cols.map((c) => c.label)],
          body: rows.map((row) =>
            cols.map((c) => String(c.getter ? c.getter(row) : (row[c.key] ?? "-")))
          ),
          styles: { fontSize: 8, cellPadding: 4, textColor: [17, 24, 39] },
          headStyles: { fillColor: [45, 106, 79], textColor: [255, 255, 255], fontStyle: "bold" },
          alternateRowStyles: { fillColor: [249, 250, 251] },
          margin: { left: 36, right: 36 },
        };

        if (typeof autoTable === "function") {
          autoTable(doc, tableOptions);
        } else if (typeof doc.autoTable === "function") {
          doc.autoTable(tableOptions);
        }

        const safeName = reportCategory.toLowerCase().replace(/[^a-z0-9]/g, "_");
        doc.save(`${safeName}_${new Date().toISOString().slice(0, 10)}.pdf`);
        showToast(`${reportCategory} exported as PDF successfully!`);
      } catch (err) {
        showToast("Failed to generate PDF export.", "danger");
      }
    };

    // Download Handler (.xlsx Excel or .csv)
    const handleDownloadReport = async () => {
      try {
        const cols = getReportColumns(reportCategory);
        const rows = filtered;
        if (rows.length === 0) {
          showToast("No records to download.", "warning");
          return;
        }

        const exportData = rows.map((row) => {
          const obj = {};
          cols.forEach((c) => {
            obj[c.label] = c.getter ? c.getter(row) : (row[c.key] ?? "-");
          });
          return obj;
        });

        const safeName = reportCategory.toLowerCase().replace(/[^a-z0-9]/g, "_");

        try {
          const XLSX = await import("xlsx");
          const worksheet = XLSX.utils.json_to_sheet(exportData);
          const workbook = XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(workbook, worksheet, reportCategory.slice(0, 31));
          XLSX.writeFile(workbook, `${safeName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
          showToast(`${reportCategory} downloaded as Excel spreadsheet!`);
        } catch {
          exportCsv(`${safeName}.csv`, rows, cols.map((c) => ({
            label: c.label,
            value: (r) => (c.getter ? c.getter(r) : r[c.key]),
          })));
          showToast(`${reportCategory} downloaded as CSV!`);
        }
      } catch (err) {
        showToast("Failed to download report.", "danger");
      }
    };

    return (
      <div className="cms-hostel-stack">
        {/* Top Header Row Matching User Screenshot */}
        <div className="cms-report-header-row">
          <div className="cms-report-title-group">
            <FileSpreadsheet size={24} style={{ color: "var(--cms-primary)" }} />
            <h2>Hostel Reports</h2>
          </div>
          <div className="cms-report-actions">
            <button
              type="button"
              className="cms-report-btn-print"
              onClick={handlePrintReport}
            >
              <Printer size={15} /> Print
            </button>
            <button
              type="button"
              className="cms-report-btn-pdf"
              onClick={handleExportPdf}
            >
              <FileSpreadsheet size={15} /> Export PDF
            </button>
            <button
              type="button"
              className="cms-report-btn-download"
              onClick={handleDownloadReport}
            >
              <Download size={15} /> Download
            </button>
          </div>
        </div>

        {/* Filter Card Matching User Screenshot */}
        <div className="cms-report-filter-card">
          <div className="cms-report-filter-grid">
            {/* 1. Hostel Block Filter */}
            <div className="cms-report-field">
              <label className="cms-report-label">Hostel Block Filter</label>
              <select
                className="cms-report-select"
                value={reportBlockFilter}
                onChange={(e) => {
                  setReportBlockFilter(e.target.value);
                  setReportPage(1);
                }}
              >
                <option value="">-- Select Hostel Block --</option>
                <option value="all">All Hostel Blocks</option>
                {Array.from(new Set(blocks.map((b) => b.name).filter(Boolean))).map((bName) => (
                  <option key={bName} value={bName}>
                    {bName}
                  </option>
                ))}
              </select>
              <div className="cms-report-chevron">
                <ChevronDown size={18} />
              </div>
            </div>

            {/* 2. Hostel Report Category * */}
            <div className="cms-report-field">
              <label className="cms-report-label">
                Hostel Report Category <span style={{ color: "var(--cms-red)" }}>*</span>
              </label>
              <select
                className="cms-report-select"
                value={reportCategory}
                onChange={(e) => {
                  const newCat = e.target.value;
                  setReportCategory(newCat);
                  setReportCategoryFilter("");
                  setReportPage(1);
                  if (newCat === "Warden Report" && wardens.length === 0) {
                    refreshWardens();
                  }
                }}
              >
                {hostelReportCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <div className="cms-report-chevron">
                <ChevronDown size={18} />
              </div>
            </div>

            {/* 3. Category / Status Filter */}
            <div className="cms-report-field">
              <label className="cms-report-label">Category / Status Filter</label>
              <select
                className="cms-report-select"
                value={reportCategoryFilter}
                onChange={(e) => {
                  setReportCategoryFilter(e.target.value);
                  setReportPage(1);
                }}
              >
                <option value="">-- Filter by Category / Status --</option>
                <option value="all">All</option>
                {reportCategory === "Monthly Revenue & Fee Report" && (
                  <>
                    <option value="Paid">Paid (₹0 Due)</option>
                    <option value="Partially Paid">Partially Paid (Has Due)</option>
                    <option value="Pending">Pending / Unpaid</option>
                    <option value="Fee Not Configured">Fee Not Configured</option>
                    <option value="Not Applicable">Not Applicable (₹0 Fee)</option>
                    <option value="Single Sharing">Single Sharing</option>
                    <option value="Double Sharing">Double Sharing</option>
                    <option value="Triple Sharing">Triple Sharing</option>
                    <option value="Four Sharing">Four Sharing</option>
                  </>
                )}
                {(reportCategory === "Bed Allocation Report" || reportCategory === "Student Allocation Report") && (
                  <>
                    <option value="Active">Active</option>
                    <option value="Vacated">Vacated</option>
                    <option value="Single Sharing">Single Sharing</option>
                    <option value="Double Sharing">Double Sharing</option>
                    <option value="Triple Sharing">Triple Sharing</option>
                    <option value="Four Sharing">Four Sharing</option>
                  </>
                )}
                {reportCategory !== "Monthly Revenue & Fee Report" &&
                  reportCategory !== "Bed Allocation Report" &&
                  reportCategory !== "Student Allocation Report" && (
                  <>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </>
                )}
                {reportCategory === "Attendance Report" && (
                  <>
                    <option value="Present">Present</option>
                    <option value="Absent">Absent</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Not Marked">Not Marked</option>
                  </>
                )}
                {reportCategory === "Block Report" && (
                  <>
                    <option value="Boys Hostel">Boys Hostel</option>
                    <option value="Girls Hostel">Girls Hostel</option>
                    <option value="Co-ed">Co-ed</option>
                  </>
                )}
                {reportCategory === "Room Report" && (
                  <>
                    <option value="AC">AC</option>
                    <option value="Non-AC">Non-AC</option>
                  </>
                )}
                {reportCategory === "Outpass & Leave Report" && (
                  <>
                    <option value="Pending">Pending</option>
                    <option value="Approved">Approved</option>
                    <option value="Rejected">Rejected</option>
                  </>
                )}
                {reportCategory === "Transfer & Vacate Report" && (
                  <>
                    <option value="Completed">Completed</option>
                    <option value="Approved">Approved</option>
                    <option value="Pending">Pending</option>
                    <option value="Rejected">Rejected</option>
                    <option value="Room Transfer">Room Transfer</option>
                    <option value="Bed Vacate">Bed Vacate</option>
                  </>
                )}
              </select>
              <div className="cms-report-chevron">
                <ChevronDown size={18} />
              </div>
            </div>
          </div>

          {/* Full-width Search Input */}
          <div className="cms-report-search-wrap">
            <div className="cms-report-search-icon">
              <Search size={15} />
            </div>
            <input
              type="text"
              className="cms-report-search-input"
              placeholder="Search hostel report records..."
              value={reportSearch}
              onChange={(e) => {
                setReportSearch(e.target.value);
                setReportPage(1);
              }}
            />
          </div>
        </div>

        {/* Real-time KPI Overview & Sharing Summary for Monthly Revenue & Fee Report */}
        {reportCategory === "Monthly Revenue & Fee Report" && (() => {
          const revBilled = filtered.reduce((s, r) => s + (Number(r.monthlyFee) || 0), 0);
          const revPaid = filtered.reduce((s, r) => s + (Number(r.paidAmount) || 0), 0);
          const revDue = filtered.reduce((s, r) => s + (Number(r.dueAmount) || 0), 0);
          const revEff = revBilled > 0 ? Math.round((revPaid / revBilled) * 100) : 0;
          const revPaidCnt = filtered.filter((r) => r.paymentStatus === "Paid").length;
          const revDueCnt = filtered.filter((r) => r.paymentStatus === "Partially Paid" || r.paymentStatus === "Pending").length;
          return (
            <div className="cms-revenue-report-kpis">
              <div className="cms-rev-kpi-card is-billed">
                <div className="cms-rev-kpi-icon">
                  <IndianRupee size={22} />
                </div>
                <div className="cms-rev-kpi-data">
                  <span className="cms-rev-kpi-label">TOTAL MONTHLY BILLED</span>
                  <span className="cms-rev-kpi-value">₹{revBilled.toLocaleString()}</span>
                  <span className="cms-rev-kpi-sub">{filtered.length} Allocated Students</span>
                </div>
              </div>

              <div className="cms-rev-kpi-card is-collected">
                <div className="cms-rev-kpi-icon">
                  <CheckCircle2 size={22} />
                </div>
                <div className="cms-rev-kpi-data">
                  <span className="cms-rev-kpi-label">TOTAL COLLECTED (PAID)</span>
                  <span className="cms-rev-kpi-value" style={{ color: "var(--cms-green)" }}>
                    ₹{revPaid.toLocaleString()}
                  </span>
                  <span className="cms-rev-kpi-sub">{revPaidCnt} Paid Students</span>
                </div>
              </div>

              <div className="cms-rev-kpi-card is-pending">
                <div className="cms-rev-kpi-icon">
                  <AlertCircle size={22} />
                </div>
                <div className="cms-rev-kpi-data">
                  <span className="cms-rev-kpi-label">TOTAL OUTSTANDING (DUE)</span>
                  <span className="cms-rev-kpi-value" style={{ color: "var(--cms-red)" }}>
                    ₹{revDue.toLocaleString()}
                  </span>
                  <span className="cms-rev-kpi-sub">{revDueCnt} Students with Dues</span>
                </div>
              </div>

              <div className="cms-rev-kpi-card is-efficiency">
                <div className="cms-rev-kpi-icon">
                  <TrendingUp size={22} />
                </div>
                <div className="cms-rev-kpi-data">
                  <span className="cms-rev-kpi-label">COLLECTION EFFICIENCY</span>
                  <span className="cms-rev-kpi-value">{revEff}%</span>
                  <div className="cms-rev-progress-bg">
                    <div
                      className="cms-rev-progress-fill"
                      style={{ width: `${Math.min(100, Math.max(0, revEff))}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Sharing-Wise Student Count & Total Fee Summary Cards for Monthly Revenue & Fee Report */}
        {reportCategory === "Monthly Revenue & Fee Report" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10, marginBottom: 14 }}>
            {["Single Sharing", "Double Sharing", "Triple Sharing", "Four Sharing"].map((tierLabel, tierIdx) => {
              const tierRows = filtered.filter((r) => r.sharingType === tierLabel);
              const tierTotal = tierRows.reduce((s, r) => s + (Number(r.monthlyFee) || 0), 0);
              const configuredRow = tierRows.find((r) => r.isFeeConfigured && Number(r.monthlyFee) > 0);
              const summaryTier = sharingBreakdownSummary.find((t) => t.sharingType === tierLabel);
              const unitRate = configuredRow ? Number(configuredRow.monthlyFee) : Number(summaryTier?.unitFee || 0);
              const hasAnyFee = Boolean(configuredRow || summaryTier?.isFeeConfigured);
              const firstMissing = tierRows.find((r) => r.isFeeConfigured === false);
              return (
                <div
                  key={`report-sharing-card-${tierLabel}`}
                  style={{
                    background: "var(--cms-surface)",
                    border: "1px solid var(--cms-border)",
                    borderRadius: 12,
                    padding: "12px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--cms-muted)", textTransform: "uppercase" }}>
                      {tierLabel}
                    </span>
                    {hasAnyFee ? (
                      <span style={{ fontSize: 11, fontWeight: 700, color: "var(--cms-primary)" }}>
                        ₹{unitRate.toLocaleString()}/mo
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setModal({
                            isOpen: true,
                            type: "feeConfig",
                            mode: "add",
                            data: {
                              hostelId: firstMissing?.hostelId,
                              roomTypeId: firstMissing?.roomTypeId,
                              acType: firstMissing?.acType,
                              sharingType: tierLabel,
                              capacity: tierIdx + 1,
                            },
                          })
                        }
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: "var(--cms-amber)",
                          background: "var(--cms-amber-soft)",
                          border: "1px solid var(--cms-amber)",
                          borderRadius: 6,
                          padding: "1px 6px",
                          cursor: "pointer",
                        }}
                      >
                        Fee Not Configured
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                    <strong style={{ fontSize: 18, fontWeight: 800, color: "var(--cms-text)" }}>
                      {tierRows.length} <span style={{ fontSize: 12, fontWeight: 600, color: "var(--cms-muted)" }}>Student{tierRows.length === 1 ? "" : "s"}</span>
                    </strong>
                    <strong style={{ fontSize: 14, fontWeight: 800, color: tierTotal > 0 ? "var(--cms-green)" : "var(--cms-muted)" }}>
                      ₹{tierTotal.toLocaleString()}
                    </strong>
                  </div>
                  {firstMissing?.missingConfigReason && (
                    <div style={{ fontSize: 10.5, color: "var(--cms-amber)", fontWeight: 600 }}>
                      Missing: {firstMissing.missingConfigReason}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Report Content Card & Dedicated Horizontal+Vertical Scrollable Table Wrapper */}
        <div className="cms-report-table-card">
          <div className="cms-report-table-header" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h3 className="cms-report-table-title">{reportCategory}</h3>
              <span className="cms-report-badge-total">
                Total Records: {filtered.length}
              </span>
              {isReportLoading && (
                <span style={{ fontSize: 11.5, color: "var(--cms-muted)", fontWeight: 600 }}>
                  Syncing from server...
                </span>
              )}
            </div>
            {reportCategory === "Monthly Revenue & Fee Report" && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {["Single Sharing", "Double Sharing", "Triple Sharing", "Four Sharing"].map((tierLabel) => {
                  const tierRows = filtered.filter((r) => r.sharingType === tierLabel);
                  const tierTotal = tierRows.reduce((s, r) => s + (Number(r.monthlyFee) || 0), 0);
                  return (
                    <span
                      key={`rep-tier-${tierLabel}`}
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: "3px 8px",
                        borderRadius: 6,
                        background: "var(--cms-subtle)",
                        border: "1px solid var(--cms-border)",
                      }}
                    >
                      {tierLabel}: {tierRows.length} (₹{tierTotal.toLocaleString()})
                    </span>
                  );
                })}
                <button
                  type="button"
                  className="cms-btn cms-btn-outline"
                  style={{ height: 32, fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 8 }}
                  onClick={() => setModal({ isOpen: true, type: "feeConfig", mode: "add", data: null })}
                >
                  <IndianRupee size={14} />
                  Configure Sharing Fees
                </button>
              </div>
            )}
          </div>

          <div className="cms-report-table-scroll">
          <table className="cms-report-table">
            <thead>
              {reportCategory === "Monthly Revenue & Fee Report" && (
                <tr>
                  <th className="cms-report-th">ADM NO</th>
                  <th className="cms-report-th">STUDENT NAME</th>
                  <th className="cms-report-th">HOSTEL BLOCK</th>
                  <th className="cms-report-th">ROOM NO</th>
                  <th className="cms-report-th">BED NO</th>
                  <th className="cms-report-th">SHARING TYPE</th>
                  <th className="cms-report-th">MONTHLY FEE</th>
                  <th className="cms-report-th">AMOUNT COLLECTED</th>
                  <th className="cms-report-th">PENDING AMOUNT</th>
                  <th className="cms-report-th">PAYMENT STATUS</th>
                  <th className="cms-report-th">RECEIPT NO</th>
                  <th className="cms-report-th">PAYMENT MODE</th>
                  <th className="cms-report-th">PAYMENT DATE</th>
                  <th className="cms-report-th" style={{ textAlign: "center" }}>ACTION</th>
                </tr>
              )}
              {reportCategory === "Block Report" && (
                <tr>
                  <th className="cms-report-th">BLOCK CODE</th>
                  <th className="cms-report-th">BLOCK NAME</th>
                  <th className="cms-report-th">GENDER / CATEGORY</th>
                  <th className="cms-report-th">FLOORS</th>
                  <th className="cms-report-th">ROOMS</th>
                  <th className="cms-report-th">TOTAL BEDS</th>
                  <th className="cms-report-th">WARDEN</th>
                  <th className="cms-report-th">LOCATION</th>
                  <th className="cms-report-th">STATUS</th>
                </tr>
              )}
              {reportCategory === "Room Report" && (
                <tr>
                  <th className="cms-report-th">ROOM NO</th>
                  <th className="cms-report-th">BLOCK NAME</th>
                  <th className="cms-report-th">FLOOR</th>
                  <th className="cms-report-th">ROOM TYPE</th>
                  <th className="cms-report-th">SHARING CAPACITY</th>
                  <th className="cms-report-th">OCCUPIED BEDS</th>
                  <th className="cms-report-th">AVAILABLE BEDS</th>
                  <th className="cms-report-th">STATUS</th>
                </tr>
              )}
              {reportCategory === "Bed Allocation Report" && (
                <tr>
                  <th className="cms-report-th">ADM NO</th>
                  <th className="cms-report-th">STUDENT NAME</th>
                  <th className="cms-report-th">BLOCK</th>
                  <th className="cms-report-th">ROOM NO</th>
                  <th className="cms-report-th">BED NO</th>
                  <th className="cms-report-th">SHARING TYPE</th>
                  <th className="cms-report-th">HOSTEL FEE</th>
                  <th className="cms-report-th">ALLOCATION DATE</th>
                  <th className="cms-report-th">STATUS</th>
                </tr>
              )}
              {reportCategory === "Student Allocation Report" && (
                <tr>
                  <th className="cms-report-th">STUDENT ID</th>
                  <th className="cms-report-th">ADM NO</th>
                  <th className="cms-report-th">STUDENT NAME</th>
                  <th className="cms-report-th">COURSE</th>
                  <th className="cms-report-th">BLOCK</th>
                  <th className="cms-report-th">ROOM &amp; BED</th>
                  <th className="cms-report-th">SHARING TYPE</th>
                  <th className="cms-report-th">HOSTEL FEE</th>
                  <th className="cms-report-th">STATUS</th>
                </tr>
              )}
              {reportCategory === "Attendance Report" && (
                <tr>
                  <th className="cms-report-th">ADM NO</th>
                  <th className="cms-report-th">STUDENT NAME</th>
                  <th className="cms-report-th">BLOCK</th>
                  <th className="cms-report-th">ROOM &amp; BED</th>
                  <th className="cms-report-th">ATTENDANCE DATE</th>
                  <th className="cms-report-th">CHECK-IN STATUS</th>
                  <th className="cms-report-th">CHECK-OUT STATUS</th>
                </tr>
              )}
              {reportCategory === "Outpass & Leave Report" && (
                <tr>
                  <th className="cms-report-th">ADM NO</th>
                  <th className="cms-report-th">STUDENT NAME</th>
                  <th className="cms-report-th">REQUEST TYPE</th>
                  <th className="cms-report-th">HOSTEL &amp; ROOM</th>
                  <th className="cms-report-th">OUTPASS DATE</th>
                  <th className="cms-report-th">LEAVE DATE</th>
                  <th className="cms-report-th">RETURN DATE</th>
                  <th className="cms-report-th">APPROVAL STATUS</th>
                </tr>
              )}
              {reportCategory === "Transfer & Vacate Report" && (
                <tr>
                  <th className="cms-report-th">ADM NO</th>
                  <th className="cms-report-th">STUDENT NAME</th>
                  <th className="cms-report-th">ACTION TYPE</th>
                  <th className="cms-report-th">PREVIOUS ROOM</th>
                  <th className="cms-report-th">NEW ROOM</th>
                  <th className="cms-report-th">TRANSFER DATE</th>
                  <th className="cms-report-th">VACATE DATE</th>
                  <th className="cms-report-th">STATUS</th>
                </tr>
              )}
              {reportCategory === "Warden Report" && (
                <tr>
                  <th className="cms-report-th">EMP ID</th>
                  <th className="cms-report-th">WARDEN NAME</th>
                  <th className="cms-report-th">CONTACT DETAILS</th>
                  <th className="cms-report-th">ASSIGNED HOSTEL BLOCK</th>
                  <th className="cms-report-th">ASSIGNED ROOMS</th>
                  <th className="cms-report-th">STATUS</th>
                </tr>
              )}
            </thead>
            <tbody>
              {paginatedReports.length === 0 ? (
                <tr>
                  <td colSpan={14} style={{ padding: "40px 16px", textAlign: "center", color: "var(--cms-muted)", fontStyle: "italic", fontWeight: 600 }}>
                    No report records found matching filter criteria.
                  </td>
                </tr>
              ) : (
                paginatedReports.map((item, idx) => {
                  if (reportCategory === "Monthly Revenue & Fee Report") {
                    const statusColor =
                      item.paymentStatus === "Paid"
                        ? "var(--cms-green)"
                        : item.paymentStatus === "Partially Paid" || item.paymentStatus === "Fee Not Configured"
                        ? "var(--cms-amber)"
                        : item.paymentStatus === "Not Applicable"
                        ? "var(--cms-muted)"
                        : "var(--cms-red)";
                    const statusBg =
                      item.paymentStatus === "Paid"
                        ? "var(--cms-green-soft)"
                        : item.paymentStatus === "Partially Paid" || item.paymentStatus === "Fee Not Configured"
                        ? "var(--cms-amber-soft)"
                        : item.paymentStatus === "Not Applicable"
                        ? "var(--cms-subtle)"
                        : "var(--cms-red-soft)";
                    return (
                      <tr key={item.allocKey || item.id || idx} className="cms-report-row">
                        <td className="cms-report-td" style={{ fontWeight: 600 }}>{item.admissionNo}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700, color: "var(--cms-text)" }}>{item.studentName}</td>
                        <td className="cms-report-td">{item.blockName}</td>
                        <td className="cms-report-td">{item.roomDisplay || item.room || "-"}</td>
                        <td className="cms-report-td">{item.bedDisplay || item.bed || "-"}</td>
                        <td className="cms-report-td">{item.sharingType || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700, color: item.isFeeConfigured === false ? "var(--cms-amber)" : undefined }}>
                          {item.isFeeConfigured === false ? (
                            <div>
                              <div>Fee Not Configured</div>
                              {item.missingConfigReason && (
                                <div style={{ fontSize: 10.5, fontWeight: 600, color: "var(--cms-muted)" }}>
                                  Missing: {item.missingConfigReason}
                                </div>
                              )}
                            </div>
                          ) : (
                            `₹${Number(item.monthlyFee || 0).toLocaleString()}`
                          )}
                        </td>
                        <td className="cms-report-td" style={{ fontWeight: 700, color: "var(--cms-green)" }}>₹{Number(item.paidAmount || 0).toLocaleString()}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700, color: item.dueAmount > 0 ? "var(--cms-red)" : "var(--cms-muted)" }}>
                          {item.isFeeConfigured === false ? "-" : item.dueAmount > 0 ? `₹${Number(item.dueAmount).toLocaleString()}` : "₹0 (Cleared)"}
                        </td>
                        <td className="cms-report-td">
                          <span style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "3px 10px",
                            borderRadius: 9999,
                            fontSize: 11.5,
                            fontWeight: 700,
                            background: statusBg,
                            color: statusColor,
                          }}>
                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: statusColor }} />
                            {item.paymentStatus}
                          </span>
                        </td>
                        <td className="cms-report-td" style={{ fontWeight: 600 }}>{item.receiptNo || "-"}</td>
                        <td className="cms-report-td">{item.paymentMode || "-"}</td>
                        <td className="cms-report-td">{item.lastPaymentDate || "-"}</td>
                        <td className="cms-report-td" style={{ textAlign: "center" }}>
                          {item.isFeeConfigured === false ? (
                            <button
                              type="button"
                              className="cms-btn cms-btn-outline"
                              style={{ height: 28, padding: "0 10px", fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5, borderRadius: 6 }}
                              onClick={() =>
                                setModal({
                                  isOpen: true,
                                  type: "feeConfig",
                                  mode: "add",
                                  data: {
                                    hostelId: item.hostelId,
                                    blockName: item.blockName,
                                    roomId: item.roomId,
                                    roomNumber: item.roomNumber || item.room,
                                    roomTypeId: item.roomTypeId,
                                    roomTypeSpecification: item.roomTypeSpecification,
                                    acType: item.acType,
                                    sharingType: item.sharingType,
                                    capacity: item.sharingCapacity,
                                    studentId: item.studentId,
                                    studentName: item.studentName,
                                  },
                                })
                              }
                              title="Configure sharing-wise fee rate for this room tier"
                            >
                              <IndianRupee size={12} />
                              Configure Fee
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="cms-btn cms-btn-ghost"
                              style={{ height: 28, padding: "0 10px", fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5, borderRadius: 6 }}
                              onClick={() => setModal({ isOpen: true, type: "allocation", mode: "view", data: item })}
                              title="View student allocation & sharing fee details"
                            >
                              <Eye size={12} />
                              Details
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  }
                  if (reportCategory === "Block Report") {
                    const blockName = formatHostelReportText(item.name || item.hostelName);
                    const blockCategory = formatHostelReportText(item.category || item.type || item.hostelType || "Hostel");
                    const wardenName = formatHostelReportText(item.wardenName || item.warden || "Unassigned");
                    const blockLocation = formatHostelReportText(item.location || item.address);
                    return (
                      <tr key={item.id || idx} className="cms-report-row">
                        <td className="cms-report-td" style={{ fontWeight: 600 }}>{item.code || item.hostelCode || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 600, color: "var(--cms-text)" }}>{blockName}</td>
                        <td className="cms-report-td">{blockCategory}</td>
                        <td className="cms-report-td">{item.totalFloors ?? item.floors ?? 1}</td>
                        <td className="cms-report-td">{item.totalRooms ?? 0}</td>
                        <td className="cms-report-td">{item.totalBeds ?? 0}</td>
                        <td className="cms-report-td">
                          <div>{wardenName}</div>
                          {item.wardenPhone && item.wardenPhone !== "-" && <div style={{ fontSize: 11, color: "var(--cms-muted)" }}>{item.wardenPhone}</div>}
                        </td>
                        <td className="cms-report-td">{blockLocation}</td>
                        <td className="cms-report-td">
                          <span className={item.status === "Active" ? "cms-report-status-active" : "cms-report-status-inactive"}>
                            {item.status || "Active"}
                          </span>
                        </td>
                      </tr>
                    );
                  }
                  if (reportCategory === "Room Report") {
                    return (
                      <tr key={item.id || idx} className="cms-report-row">
                        <td className="cms-report-td" style={{ fontWeight: 700 }}>{item.roomNo || item.roomNumber || "-"}</td>
                        <td className="cms-report-td">{item.blockName || "-"}</td>
                        <td className="cms-report-td">{item.floor || "1st Floor"}</td>
                        <td className="cms-report-td">{item.roomTypeDisplay || "Standard"}</td>
                        <td className="cms-report-td">{item.sharingType} ({item.totalBeds} Beds)</td>
                        <td className="cms-report-td" style={{ color: "var(--cms-amber)", fontWeight: 700 }}>{item.occupiedBeds}</td>
                        <td className="cms-report-td" style={{ color: "var(--cms-green)", fontWeight: 700 }}>{item.vacantBeds}</td>
                        <td className="cms-report-td">
                          <span className={item.occupiedBeds >= item.totalBeds ? "cms-report-status-inactive" : "cms-report-status-active"}>{item.roomStatus}</span>
                        </td>
                      </tr>
                    );
                  }
                  if (reportCategory === "Bed Allocation Report") {
                    return (
                      <tr key={item.id || idx} className="cms-report-row">
                        <td className="cms-report-td" style={{ fontWeight: 600 }}>{item.admissionNo || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700 }}>{item.studentName || item.name || "-"}</td>
                        <td className="cms-report-td">{item.blockName || "-"}</td>
                        <td className="cms-report-td">{item.roomDisplay || item.room || "-"}</td>
                        <td className="cms-report-td">{item.bedDisplay || item.bed || "-"}</td>
                        <td className="cms-report-td">{item.sharingType || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700, color: item.isFeeConfigured === false ? "var(--cms-amber)" : undefined }}>
                          {item.isFeeConfigured === false ? "Fee Not Configured" : `₹${Number(item.monthlyFee || 0).toLocaleString()}/mo`}
                        </td>
                        <td className="cms-report-td">{item.joinDate || "-"}</td>
                        <td className="cms-report-td">
                          <StatusBadge value={item.status || "Active"} />
                        </td>
                      </tr>
                    );
                  }
                  if (reportCategory === "Student Allocation Report") {
                    return (
                      <tr key={item.id || idx} className="cms-report-row">
                        <td className="cms-report-td" style={{ fontWeight: 600 }}>{item.studentIdDisplay || item.studentId || "-"}</td>
                        <td className="cms-report-td">{item.admissionNo || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700 }}>{item.studentName || item.name || "-"}</td>
                        <td className="cms-report-td">{item.course || "-"}</td>
                        <td className="cms-report-td">{item.blockName || "-"}</td>
                        <td className="cms-report-td">{item.roomBadge || "-"}</td>
                        <td className="cms-report-td">{item.sharingType || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700, color: item.isFeeConfigured === false ? "var(--cms-amber)" : undefined }}>
                          {item.isFeeConfigured === false ? "Fee Not Configured" : `₹${Number(item.monthlyFee || 0).toLocaleString()}/mo`}
                        </td>
                        <td className="cms-report-td">
                          <StatusBadge value={item.status || "Active"} />
                        </td>
                      </tr>
                    );
                  }
                  if (reportCategory === "Attendance Report") {
                    return (
                      <tr key={item.id || idx} className="cms-report-row">
                        <td className="cms-report-td" style={{ fontWeight: 600 }}>{item.admissionNo || item.id || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700 }}>{item.studentName || item.name || "-"}</td>
                        <td className="cms-report-td">{item.block || item.blockName || "-"}</td>
                        <td className="cms-report-td">{item.roomBed || item.room || "-"}</td>
                        <td className="cms-report-td">{item.attendanceDate || "-"}</td>
                        <td className="cms-report-td">
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <StatusBadge value={item.checkInStatus || "Not Marked"} />
                            {item.checkInTime && item.checkInTime !== "-" && (
                              <span style={{ fontSize: 11, color: "var(--cms-muted)" }}>{item.checkInTime}</span>
                            )}
                          </div>
                        </td>
                        <td className="cms-report-td">
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <StatusBadge value={item.checkOutStatus || "Not Marked"} />
                            {item.checkOutTime && item.checkOutTime !== "-" && (
                              <span style={{ fontSize: 11, color: "var(--cms-muted)" }}>{item.checkOutTime}</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  }
                  if (reportCategory === "Outpass & Leave Report") {
                    return (
                      <tr key={item.id || idx} className="cms-report-row">
                        <td className="cms-report-td">{item.admissionNo || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700 }}>{item.studentName || "-"}</td>
                        <td className="cms-report-td">{item.outpassType || item.requestType || "Outpass"}</td>
                        <td className="cms-report-td">{item.blockName ? `${item.blockName} • ${item.roomNo || item.roomNumber || item.room || "-"}` : (item.roomNo || item.roomNumber || item.room || "-")}</td>
                        <td className="cms-report-td">{item.outpassDate || "-"}</td>
                        <td className="cms-report-td">{item.leaveDate || "-"}</td>
                        <td className="cms-report-td">{item.returnDate || "-"}</td>
                        <td className="cms-report-td">
                          <StatusBadge value={item.status || "Pending"} />
                        </td>
                      </tr>
                    );
                  }
                  if (reportCategory === "Transfer & Vacate Report") {
                    return (
                      <tr key={item.id || idx} className="cms-report-row">
                        <td className="cms-report-td">{item.admissionNo || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700 }}>{item.studentName || "-"}</td>
                        <td className="cms-report-td">{item.actionType || item.requestType || "-"}</td>
                        <td className="cms-report-td">{item.previousRoomDisplay || "-"}</td>
                        <td className="cms-report-td">{item.newRoomDisplay || "-"}</td>
                        <td className="cms-report-td">{item.transferDate || "-"}</td>
                        <td className="cms-report-td">{item.vacateDate || "-"}</td>
                        <td className="cms-report-td">
                          <span className="cms-transfer-status-completed">{item.status || "Completed"}</span>
                        </td>
                      </tr>
                    );
                  }
                  if (reportCategory === "Warden Report") {
                    return (
                      <tr key={item.id || idx} className="cms-report-row">
                        <td className="cms-report-td" style={{ fontWeight: 600 }}>{item.empId || item.employeeId || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700 }}>{item.name || item.wardenName || "-"}</td>
                        <td className="cms-report-td">
                          <div>{item.phone || item.mobileNumber || "-"}</div>
                          {item.email && <div style={{ fontSize: 11, color: "var(--cms-muted)" }}>{item.email}</div>}
                        </td>
                        <td className="cms-report-td">{item.assignedHostelDisplay || "-"}</td>
                        <td className="cms-report-td" style={{ fontWeight: 700 }}>{item.assignedRoomsCount ?? 0}</td>
                        <td className="cms-report-td">
                          <StatusBadge value={item.status || "Active"} />
                        </td>
                      </tr>
                    );
                  }
                  return null;
                })
              )}
            </tbody>
            {reportCategory === "Monthly Revenue & Fee Report" && filtered.length > 0 && (
              <tfoot className="cms-report-tfoot">
                <tr>
                  <td colSpan={6} style={{ fontWeight: 800, textAlign: "right", letterSpacing: "0.5px" }}>
                    FILTERED TOTALS ({filtered.length} Students):
                  </td>
                  <td style={{ fontWeight: 800, color: "var(--cms-text)" }}>
                    ₹{filtered.reduce((s, r) => s + (r.monthlyFee || 0), 0).toLocaleString()}
                  </td>
                  <td style={{ fontWeight: 800, color: "var(--cms-green)" }}>
                    ₹{filtered.reduce((s, r) => s + (r.paidAmount || 0), 0).toLocaleString()}
                  </td>
                  <td style={{ fontWeight: 800, color: "var(--cms-red)" }}>
                    ₹{filtered.reduce((s, r) => s + (r.dueAmount || 0), 0).toLocaleString()}
                  </td>
                  <td colSpan={5} style={{ fontWeight: 700, color: "var(--cms-muted)" }}>
                    Collection Efficiency: {Math.round((filtered.reduce((s, r) => s + (r.paidAmount || 0), 0) / (filtered.reduce((s, r) => s + (r.monthlyFee || 0), 0) || 1)) * 100)}%
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          </div>

          {/* Report Pagination Controls */}
          <HostelPagination
            currentPage={safeReportPage}
            totalItems={filtered.length}
            pageSize={reportPageSize}
            onPageChange={setReportPage}
            itemLabel="records"
          />
        </div>
      </div>
    );
  };

  // ── Render Major Tab Section Dispatchers with Transport-Style Subtabs ──
  const renderSetupMasters = () => (
    <div className="cms-hostel-stack">
      <div className="cms-hostel-tabs is-compact">
        {setupSubtabs.map((tab) => {
          const isActive = activeSetupSubtab === tab.id;
          const SubIcon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`cms-hostel-tab ${isActive ? "is-active" : ""}`}
              onClick={() => {
                setActiveSetupSubtab(tab.id);
                setSearchQuery("");
                setBlocksCurrentPage(1);
                setRoomsCurrentPage(1);
                setWardensCurrentPage(1);
                setCategoriesCurrentPage(1);
              }}
            >
              {SubIcon && <SubIcon size={14} />}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
      {isLoading ? <HostelLoadingSkeleton section={activeSetupSubtab} /> : <>
      {activeSetupSubtab === "blocks" && renderHostelBlocks()}
      {(activeSetupSubtab === "rooms" || activeSetupSubtab === "categories") && renderRooms()}
      {activeSetupSubtab === "wardens" && renderWardens()}
      </>}
    </div>
  );

  const renderStudentManagement = () => (
    <div className="cms-hostel-stack">
      <div className="cms-hostel-tabs is-compact">
        {studentSubtabs.map((tab) => {
          const isActive = activeStudentSubtab === tab.id;
          const SubIcon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`cms-hostel-tab ${isActive ? "is-active" : ""}`}
              onClick={() => {
                setActiveStudentSubtab(tab.id);
                setSearchQuery("");
                setAllocCurrentPage(1);
                setAttendanceCurrentPage(1);
                setOutpassCurrentPage(1);
                setTransferCurrentPage(1);
              }}
            >
              {SubIcon && <SubIcon size={15} />}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
      {isLoading ? <HostelLoadingSkeleton section={activeStudentSubtab} /> : <>
      {activeStudentSubtab === "allocations" && renderAllocations()}
      {activeStudentSubtab === "attendance" && renderAttendance()}
      {activeStudentSubtab === "outpasses" && renderOutpasses()}
      {activeStudentSubtab === "transfers" && renderTransfers()}
      </>}
    </div>
  );

  const renderReportsSection = () => renderReports();
  const renderLoading = () => {
    const section = isDedicatedView ? activeSection : activeMajorTab;
    if (section === "setup") return renderSetupMasters();
    if (section === "students" && !isDedicatedView) return renderStudentManagement();
    return <HostelLoadingSkeleton section={section} reportCategory={reportCategory} />;
  };

  // ═════════════════════════════════════════════════════════════════════
  // MAIN RENDER WITH DASHBOARDLAYOUT
  // ═════════════════════════════════════════════════════════════════════
  return (
    <DashboardLayout
      title={isWardenRoute ? undefined : "Hostel Management"}
      subtitle={
        isWardenRoute ? undefined : "Manage hostel blocks, room categories, inventory, wardens, resident student allocations, outpasses, attendance and audit reports."
      }
      breadcrumb={isWardenRoute ? undefined : ["Hostel Management"]}
      hidePageHeader={isWardenRoute}
    >
      <div className="cms-hostel-page">
        {/* Toast Notification */}
        {toast.message && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast({ message: "", type: "success" })}
          />
        )}

        {/* If viewing a dedicated sidebar field (like Warden portal routes), render ONLY that view */}
        {isDedicatedView ? (
          isLoading ? (
            renderLoading()
          ) : (
            <div className="cms-hostel-stack">
              {apiError && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderRadius: 8, background: "#fef2f2", color: "#991b1b", border: "1px solid #fecaca", marginBottom: 16 }}>
                  <AlertCircle size={18} />
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{apiError}</span>
                  <button type="button" className="cms-btn cms-btn-ghost" disabled={isLoading} onClick={() => fetchHostelData()}>Retry</button>
                </div>
              )}
              {activeSection === "dashboard" && renderDashboard()}
              {activeSection === "rooms" && renderRooms()}
              {activeSection === "allocations" && renderAllocations()}
              {activeSection === "students" && renderAllocations()}
              {activeSection === "attendance" && renderAttendance()}
              {activeSection === "outpasses" && renderOutpasses()}
              {activeSection === "transfers" && renderTransfers()}
              {activeSection === "blocks" && renderHostelBlocks()}
              {activeSection === "wardens" && renderWardens()}
              {activeSection === "reports" && renderReportsSection()}
              {activeSection === "setup" && renderSetupMasters()}
              {!["dashboard", "rooms", "allocations", "students", "attendance", "outpasses", "transfers", "blocks", "wardens", "reports", "setup"].includes(activeSection) && renderDashboard()}
            </div>
          )
        ) : (
          <>
            {/* 4 Major Horizontal Navigation Tabs */}
            <div className="cms-hostel-tabs">
              {majorTabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeMajorTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    className={`cms-hostel-tab ${isActive ? "is-active" : ""}`}
                    onClick={() => {
                      setActiveMajorTab(tab.id);
                      setSearchQuery("");
                      setBlocksCurrentPage(1);
                      setRoomsCurrentPage(1);
                      setWardensCurrentPage(1);
                      setCategoriesCurrentPage(1);
                      setAllocCurrentPage(1);
                      setAttendanceCurrentPage(1);
                      setOutpassCurrentPage(1);
                      setTransferCurrentPage(1);
                    }}
                  >
                    <Icon size={16} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Tab Screen */}
            {isLoading ? (
              renderLoading()
            ) : (
              <>
                {apiError && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderRadius: 8, background: "#fef2f2", color: "#991b1b", border: "1px solid #fecaca", marginBottom: 16 }}>
                    <AlertCircle size={18} />
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{apiError}</span>
                  <button type="button" className="cms-btn cms-btn-ghost" disabled={isLoading} onClick={() => fetchHostelData()}>Retry</button>
                  </div>
                )}
                {activeMajorTab === "dashboard" && renderDashboard()}
                {activeMajorTab === "setup" && renderSetupMasters()}
                {activeMajorTab === "students" && renderStudentManagement()}
                {activeMajorTab === "reports" && renderReportsSection()}
              </>
            )}
          </>
        )}

        {/* Global Modals */}
        {modal.isOpen && modal.type === "block" && (
          <BlockModal
            modal={modal}
            closeModal={closeModal}
            handleSaveBlock={handleSaveBlock}
            onViewRooms={() => navigateHostelView("setup", "rooms")}
            setFilterHostelRooms={setFilterHostelRooms}
            blocks={blocks}
            isWardenRoute={isWardenRoute}
            navigate={navigate}
          />
        )}
        {modal.isOpen && (modal.type === "category" || modal.type === "roomType") && (
          <CategoryModal
            modal={modal}
            closeModal={closeModal}
            handleSaveCategory={handleSaveCategory}
          />
        )}
        {modal.isOpen && modal.type === "roomSharingConfig" && (
          <RoomSharingConfigModal
            modal={modal}
            blocks={blocks}
            closeModal={closeModal}
            handleSaveRoomSharingConfig={handleSaveRoomSharingConfig}
            showToast={showToast}
          />
        )}
        {modal.isOpen && modal.type === "room" && (
          <RoomModal
            modal={modal}
            closeModal={closeModal}
            blocks={blocks}
            categories={categories}
            allCategories={allCategories}
            feeConfigs={feeConfigs}
            rooms={rooms}
            beds={beds}
            allocations={allocations}
            handleSaveRoom={handleSaveRoom}
            handleSaveRoomSharingConfig={handleSaveRoomSharingConfig}
            setModal={setModal}
            refreshCategories={refreshCategories}
            showToast={showToast}
          />
        )}
        {modal.isOpen && modal.type === "warden" && (
          <WardenModal
            modal={modal}
            closeModal={closeModal}
            blocks={blocks}
            wardens={wardens}
            candidateStaff={candidateStaff}
            isTenantCollege={isTenantCollege}
            curCampusId={curCampusId}
            handleSaveWarden={handleSaveWarden}
            showToast={showToast}
          />
        )}
        {modal.isOpen && modal.type === "allocation" && (
          <AllocationModal
            modal={modal}
            closeModal={closeModal}
            blocks={blocks}
            rooms={rooms}
            beds={beds}
            categories={allCategories.length ? allCategories : categories}
            feeConfigs={feeConfigs}
            allocations={allocations}
            transfers={transfers}
            candidateAdmissions={candidateAdmissions}
            candidateStudents={candidateStudents}
            canAccessAdminEndpoints={canAccessAdminEndpoints}
            isTenantCollege={isTenantCollege}
            curCampusId={curCampusId}
            handleSaveAllocation={handleSaveAllocation}
            handleSaveStudentAllocationFee={handleSaveStudentAllocationFee}
            showToast={showToast}
          />
        )}
        {modal.isOpen && modal.type === "vacate" && (
          <VacateModal
            modal={modal}
            closeModal={closeModal}
            handleVacateAllocation={handleVacateAllocation}
          />
        )}
        {modal.isOpen && modal.type === "outpass" && (
          <OutpassModal
            modal={modal}
            closeModal={closeModal}
            allocations={allocations}
            outpasses={outpasses}
            handleSaveOutpass={handleSaveOutpass}
            showToast={showToast}
          />
        )}
        {modal.isOpen && modal.type === "transfer" && (
          <TransferModal
            modal={modal}
            closeModal={closeModal}
            blocks={blocks}
            rooms={rooms}
            beds={beds}
            categories={allCategories.length ? allCategories : categories}
            feeConfigs={feeConfigs}
            allocations={allocations}
            handleSaveTransfer={handleSaveTransfer}
            showToast={showToast}
          />
        )}
        {modal.isOpen && modal.type === "feeConfig" && (
          <HostelFeeConfigModal
            modal={modal}
            closeModal={closeModal}
            blocks={blocks}
            categories={allCategories.length ? allCategories : categories}
            rooms={rooms}
            allocations={allocations}
            feeConfigs={feeConfigs}
            refreshCategories={refreshCategories}
            handleSaveHostelFeeConfig={handleSaveHostelFeeConfig}
            showToast={showToast}
          />
        )}
        {modal.isOpen && modal.type === "studentFee" && (
          <StudentHostelFeeModal
            modal={modal}
            closeModal={closeModal}
            rooms={rooms}
            categories={allCategories.length ? allCategories : categories}
            feeConfigs={feeConfigs}
            handleSaveStudentAllocationFee={handleSaveStudentAllocationFee}
          />
        )}

        {/* Student Attendance Detailed Log Modal */}
        {selectedStudentForAttendance && (
          <StudentAttendanceModal
            student={selectedStudentForAttendance}
            onClose={() => setSelectedStudentForAttendance(null)}
            attendanceRecords={attendanceRecords}
            attendanceMap={attendanceMap}
            attendanceShift={attendanceShift}
            attendanceDate={attendanceDate}
            attendanceMonth={attendanceMonth}
            customRangeStart={customRangeStart}
            customRangeEnd={customRangeEnd}
            appliedCustomRange={appliedCustomRange}
            academicMonthOptions={resolvedMonthOptions}
            attendanceFrequency={attendanceFrequency}
            onToggleAttendance={handleToggleAttendance}
            onSaveAttendanceLog={handleSaveAttendanceLog}
            exportCsv={exportCsv}
          />
        )}

        {/* Student Attendance Detailed Log Modal */}
        {selectedStudentForAttendance && (
          <StudentAttendanceModal
            student={selectedStudentForAttendance}
            onClose={() => setSelectedStudentForAttendance(null)}
            attendanceRecords={attendanceRecords}
            attendanceMap={attendanceMap}
            attendanceShift={attendanceShift}
            attendanceDate={attendanceDate}
            attendanceMonth={attendanceMonth}
            customRangeStart={customRangeStart}
            customRangeEnd={customRangeEnd}
            appliedCustomRange={appliedCustomRange}
            academicMonthOptions={resolvedMonthOptions}
            attendanceFrequency={attendanceFrequency}
            onToggleAttendance={handleToggleAttendance}
            onSaveAttendanceLog={handleSaveAttendanceLog}
            exportCsv={exportCsv}
          />
        )}

        {/* Global Confirm Dialog */}
        {confirmDialog.isOpen && (
          <ConfirmDialog
            title={confirmDialog.title}
            message={confirmDialog.message}
            danger={confirmDialog.danger}
            confirmLabel={confirmDialog.confirmLabel}
            onCancel={closeConfirm}
            onConfirm={confirmDialog.onConfirm}
          />
        )}
      </div>
    </DashboardLayout>
  );
}

// ═════════════════════════════════════════════════════════════════════
// MODAL FORMS (TOP-LEVEL COMPONENTS)
// ═════════════════════════════════════════════════════════════════════

// Student Individual Attendance Logs Modal
function StudentAttendanceModal({
  student,
  onClose,
  attendanceRecords,
  attendanceMap,
  attendanceShift,
  attendanceDate,
  attendanceMonth,
  customRangeStart,
  customRangeEnd,
  appliedCustomRange,
  academicMonthOptions,
  attendanceFrequency,
  onToggleAttendance,
  onSaveAttendanceLog,
  exportCsv,
}) {
  const [activeMode, setActiveMode] = useState(attendanceFrequency || "daily");
  const [filterShift, setFilterShift] = useState("all");
  const [selectedMonth, setSelectedMonth] = useState(attendanceMonth || getCurrentMonthStr());
  const [rangeStart, setRangeStart] = useState(customRangeStart || `${getCurrentMonthStr()}-01`);
  const [rangeEnd, setRangeEnd] = useState(customRangeEnd || getTodayDateStr());
  const [selectedDate, setSelectedDate] = useState(attendanceDate || getTodayDateStr());
  const [searchLog, setSearchLog] = useState("");

  const sId = student.studentId ? Number(student.studentId) : null;
  const admNo = student.admissionNo || student.id;

  // Derive all records for this student
  const studentLogs = useMemo(() => {
    let logs = (attendanceRecords || []).filter((r) => {
      if (sId && r.studentId && Number(r.studentId) === sId) return true;
      if (admNo && r.admissionNo && r.admissionNo === admNo) return true;
      if (r.studentId && String(r.studentId) === String(student.id)) return true;
      return false;
    });

    // Also include in-memory active status from attendanceMap for attendanceDate
    ["morning", "night"].forEach((sh) => {
      const activeEntry = attendanceMap?.[sh]?.[student.id];
      if (activeEntry?.status) {
        const hasLog = logs.some(
          (r) =>
            (r.attendanceDate || r.date) === attendanceDate &&
            (r.session || "").toLowerCase().startsWith(sh[0])
        );
        if (!hasLog) {
          logs.push({
            id: `temp-${attendanceDate}-${sh}-${student.id}`,
            attendanceId: `temp-${attendanceDate}-${sh}-${student.id}`,
            date: attendanceDate,
            attendanceDate: attendanceDate,
            session: sh === "morning" ? "Morning" : "Night",
            status: activeEntry.status,
            inTime: activeEntry.inTime || (sh === "morning" ? "07:00" : "20:00"),
            remarks: activeEntry.remarks || "Today's roll call",
            roomNumber: student.room,
            bedNumber: student.bed,
            hostelName: student.block,
          });
        }
      }
    });

    if (activeMode === "daily") {
      logs = logs.filter((r) => (r.attendanceDate || r.date) === selectedDate);
    } else if (activeMode === "monthly") {
      logs = logs.filter((r) => {
        const d = r.attendanceDate || r.date || "";
        return d.startsWith(selectedMonth);
      });
    } else if (activeMode === "custom") {
      logs = logs.filter((r) => {
        const d = r.attendanceDate || r.date || "";
        return (!rangeStart || d >= rangeStart) && (!rangeEnd || d <= rangeEnd);
      });
    }

    if (filterShift !== "all") {
      logs = logs.filter((r) => (r.session || "").toLowerCase().startsWith(filterShift[0]));
    }

    if (searchLog.trim()) {
      const q = searchLog.toLowerCase().trim();
      logs = logs.filter(
        (r) =>
          (r.remarks && r.remarks.toLowerCase().includes(q)) ||
          (r.status && r.status.toLowerCase().includes(q)) ||
          (r.session && r.session.toLowerCase().includes(q)) ||
          (r.date && r.date.includes(q))
      );
    }

    // Sort newest first
    return [...logs].sort((a, b) => {
      const da = a.attendanceDate || a.date || "";
      const db = b.attendanceDate || b.date || "";
      if (da !== db) return db.localeCompare(da);
      return (b.session || "").localeCompare(a.session || "");
    });
  }, [
    student,
    attendanceRecords,
    attendanceMap,
    activeMode,
    selectedDate,
    selectedMonth,
    rangeStart,
    rangeEnd,
    filterShift,
    searchLog,
    attendanceDate,
    sId,
    admNo,
  ]);

  // Summary stats
  const stats = useMemo(() => {
    const present = studentLogs.filter((r) => r.status === "Present").length;
    const absent = studentLogs.filter((r) => r.status === "Absent").length;
    const leave = studentLogs.filter((r) => r.status === "Leave").length;
    const halfDay = studentLogs.filter((r) => r.status === "Half Day").length;
    const total = studentLogs.length;
    const pct = total > 0 ? Math.round(((present + halfDay * 0.5) / total) * 100) : 0;
    return { present, absent, leave, halfDay, total, pct };
  }, [studentLogs]);

  const handleExportIndividual = () => {
    const exportData = studentLogs.map((r) => ({
      admissionNo: student.admissionNo || student.id,
      studentName: student.name,
      block: student.block || r.hostelName || "--",
      roomBed: student.roomBed || `${student.room} (${student.bed})`,
      date: r.attendanceDate || r.date,
      session: r.session || "--",
      status: r.status || "--",
      inTime: r.inTime || "--",
      remarks: r.remarks || "--",
      markedBy: r.markedByStaffName || "--",
    }));

    exportCsv(
      `attendance-${student.admissionNo || student.name}-${activeMode}.csv`,
      exportData,
      [
        { key: "admissionNo", label: "Admission No" },
        { key: "studentName", label: "Student Name" },
        { key: "block", label: "Hostel Block" },
        { key: "roomBed", label: "Room & Bed" },
        { key: "date", label: "Attendance Date" },
        { key: "session", label: "Session" },
        { key: "status", label: "Attendance Status" },
        { key: "inTime", label: "In Time" },
        { key: "remarks", label: "Remarks" },
        { key: "markedBy", label: "Marked By" },
      ]
    );
  };

  const currentDailyShiftStatus = attendanceMap?.[attendanceShift]?.[student.id]?.status || "";

  return (
    <Modal
      title={`Attendance History: ${student.name}`}
      onClose={onClose}
      className="cms-hostel-modal-lg"
    >
      <div className="cms-student-att-modal-body">
        {/* Student Info Card */}
        <div className="cms-student-att-banner">
          <div className="cms-student-att-avatar">
            <Users size={22} />
          </div>
          <div className="cms-student-att-info">
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800, color: "var(--cms-text)" }}>
                {student.name}
              </h3>
              <span className="cms-student-att-adm-badge">
                Adm #{student.admissionNo || student.id}
              </span>
              {student.gender && (
                <span className="cms-student-att-pill">
                  {student.gender}
                </span>
              )}
            </div>
            <div className="cms-student-att-meta-row">
              <span><strong>Block:</strong> {student.block}</span>
              <span>•</span>
              <span><strong>Room &amp; Bed:</strong> {student.roomBed || `${student.room} (${student.bed})`}</span>
              {student.floor && (
                <>
                  <span>•</span>
                  <span><strong>Floor:</strong> {student.floor}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Mode Switcher Bar */}
        <div className="cms-student-att-ctrl-bar">
          <div className="cms-att-freq-compact" role="tablist" aria-label="Student Attendance Mode">
            <button
              type="button"
              className={`cms-att-freq-btn-compact ${activeMode === "daily" ? "is-active" : ""}`}
              onClick={() => setActiveMode("daily")}
            >
              Daily
            </button>
            <button
              type="button"
              className={`cms-att-freq-btn-compact ${activeMode === "monthly" ? "is-active" : ""}`}
              onClick={() => setActiveMode("monthly")}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`cms-att-freq-btn-compact ${activeMode === "custom" ? "is-active" : ""}`}
              onClick={() => setActiveMode("custom")}
            >
              Custom Range
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {/* Filter by Shift */}
            <select
              value={filterShift}
              onChange={(e) => setFilterShift(e.target.value)}
              className="cms-alloc-select-compact"
              style={{ height: 32, fontSize: 12, minWidth: 100 }}
            >
              <option value="all">All Shifts</option>
              <option value="morning">Morning Only</option>
              <option value="night">Night Only</option>
            </select>

            <button
              type="button"
              onClick={handleExportIndividual}
              className="cms-att-export-btn-compact"
              style={{ height: 32, fontSize: 12 }}
            >
              <FileSpreadsheet size={13} /> Export CSV
            </button>
          </div>
        </div>

        {/* Dynamic Period Selectors */}
        <div className="cms-student-att-filter-row">
          {activeMode === "daily" && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", width: "100%" }}>
              <label style={{ fontSize: 12, fontWeight: 750, color: "var(--cms-hostel-label-color, #1e293b)" }}>Select Date:</label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="cms-alloc-input-compact"
                style={{ height: 32, width: 140, fontSize: 12 }}
              />
              <button
                type="button"
                onClick={() => setSelectedDate(getTodayDateStr())}
                className="cms-att-today-badge-btn"
                title="Reset to Today"
              >
                Today
              </button>

              {/* Quick Roll Call Marker for this student on selectedDate if it's attendanceDate */}
              {selectedDate === attendanceDate && (
                <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11.5, fontWeight: 750, color: "var(--cms-hostel-label-color, #1e293b)" }}>
                    Mark for Today ({attendanceShift}):
                  </span>
                  <div className="cms-att-status-group" style={{ transform: "scale(0.9)", transformOrigin: "right center" }}>
                    <button
                      type="button"
                      className={`cms-att-status-pill ${currentDailyShiftStatus === "Present" ? "is-present" : ""}`}
                      onClick={() => onToggleAttendance(student.id, "Present")}
                    >
                      Present
                    </button>
                    <button
                      type="button"
                      className={`cms-att-status-pill ${currentDailyShiftStatus === "Absent" ? "is-absent" : ""}`}
                      onClick={() => onToggleAttendance(student.id, "Absent")}
                    >
                      Absent
                    </button>
                    <button
                      type="button"
                      className={`cms-att-status-pill ${currentDailyShiftStatus === "Half Day" ? "is-halfday" : ""}`}
                      onClick={() => onToggleAttendance(student.id, "Half Day")}
                    >
                      Half Day
                    </button>
                    <button
                      type="button"
                      className={`cms-att-status-pill ${currentDailyShiftStatus === "Leave" ? "is-leave" : ""}`}
                      onClick={() => onToggleAttendance(student.id, "Leave")}
                    >
                      Leave
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeMode === "monthly" && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", width: "100%" }}>
              <label style={{ fontSize: 12, fontWeight: 750, color: "var(--cms-hostel-label-color, #1e293b)" }}>Select Month:</label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="cms-alloc-select-compact"
                style={{ height: 32, fontSize: 12, minWidth: 160 }}
              >
                {academicMonthOptions.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeMode === "custom" && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", width: "100%" }}>
              <label style={{ fontSize: 12, fontWeight: 750, color: "var(--cms-hostel-label-color, #1e293b)" }}>Date Range:</label>
              <input
                type="date"
                value={rangeStart}
                onChange={(e) => setRangeStart(e.target.value)}
                className="cms-alloc-input-compact"
                style={{ height: 32, width: 135, fontSize: 12 }}
                aria-label="Start Date"
              />
              <ArrowRight size={13} style={{ color: "var(--cms-muted)" }} />
              <input
                type="date"
                value={rangeEnd}
                onChange={(e) => setRangeEnd(e.target.value)}
                className="cms-alloc-input-compact"
                style={{ height: 32, width: 135, fontSize: 12 }}
                aria-label="End Date"
              />
              <button
                type="button"
                onClick={() => {
                  setRangeStart(`${getCurrentMonthStr()}-01`);
                  setRangeEnd(getTodayDateStr());
                }}
                className="cms-att-today-badge-btn"
                title="Reset Range"
              >
                Reset
              </button>
            </div>
          )}
        </div>

        {/* 5 Summary Stat Boxes */}
        <div className="cms-att-stat-grid-compact" style={{ marginTop: 10, marginBottom: 12 }}>
          <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-primary-soft)" }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-primary)", letterSpacing: "0.04em" }}>
              TOTAL LOGS
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: "var(--cms-text)", lineHeight: 1 }}>
              {stats.total}
            </div>
          </div>

          <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-green-soft)" }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-green)", letterSpacing: "0.04em" }}>
              PRESENT
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: "var(--cms-green)", lineHeight: 1 }}>
              {stats.present}
            </div>
          </div>

          <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-red-soft)" }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-red)", letterSpacing: "0.04em" }}>
              ABSENT
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: "var(--cms-red)", lineHeight: 1 }}>
              {stats.absent}
            </div>
          </div>

          <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-info-soft)" }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-info)", letterSpacing: "0.04em" }}>
              ON LEAVE
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: "var(--cms-info)", lineHeight: 1 }}>
              {stats.leave}
            </div>
          </div>

          <div className="cms-att-stat-box-compact" style={{ background: "var(--cms-amber-soft)" }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: "var(--cms-amber)", letterSpacing: "0.04em" }}>
              RATE %
            </div>
            <div style={{ fontSize: 20, fontWeight: 900, color: "var(--cms-amber)", lineHeight: 1 }}>
              {stats.pct}%
            </div>
          </div>
        </div>

        {/* Detailed Records Table */}
        <div className="cms-hostel-compact-card" style={{ maxHeight: 320, overflowY: "auto" }}>
          <table className="cms-hostel-compact-table">
            <thead>
              <tr>
                <th>DATE</th>
                <th>SESSION</th>
                <th style={{ textAlign: "center" }}>STATUS</th>
                <th style={{ textAlign: "center" }}>IN TIME</th>
                <th>ROOM &amp; BED</th>
                <th>REMARKS</th>
              </tr>
            </thead>
            <tbody>
              {studentLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "30px 16px", color: "var(--cms-muted)" }}>
                    <Calendar size={24} style={{ color: "var(--cms-muted)", marginBottom: 4 }} />
                    <div style={{ fontSize: 13, fontWeight: 700, color: "var(--cms-text)" }}>
                      No Records Logged
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--cms-muted)" }}>
                      No attendance records found for this period.
                    </div>
                  </td>
                </tr>
              ) : (
                studentLogs.map((log) => {
                  const dateStr = log.attendanceDate || log.date;
                  let dayOfWeek = "";
                  if (dateStr) {
                    try {
                      const d = new Date(dateStr);
                      if (!isNaN(d.getTime())) {
                        dayOfWeek = d.toLocaleDateString("en-US", { weekday: "short" });
                      }
                    } catch (_) { /* Intentionally ignored. */ }
                  }
                  return (
                    <tr key={log.id || `${log.date}-${log.session}`}>
                      <td>
                        <strong style={{ color: "var(--cms-text)", fontSize: 12.5 }}>{dateStr}</strong>
                        {dayOfWeek && (
                          <span style={{ fontSize: 11, color: "var(--cms-muted)", marginLeft: 6 }}>
                            ({dayOfWeek})
                          </span>
                        )}
                      </td>
                      <td>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600 }}>
                          {(log.session || "").toLowerCase().includes("morn") ? (
                            <Sun size={13} style={{ color: "var(--cms-amber)" }} />
                          ) : (
                            <Moon size={13} style={{ color: "var(--cms-primary)" }} />
                          )}
                          {log.session || "Night"}
                        </span>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <span
                          className={`cms-att-status-pill ${
                            log.status === "Present"
                              ? "is-present"
                              : log.status === "Absent"
                              ? "is-absent"
                              : log.status === "Leave"
                              ? "is-leave"
                              : "is-halfday"
                          }`}
                          style={{ pointerEvents: "none" }}
                        >
                          {log.status || "Present"}
                        </span>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <strong style={{ color: "var(--cms-text)", fontSize: 12 }}>
                          {log.inTime || "--"}
                        </strong>
                      </td>
                      <td>
                        <span style={{ color: "var(--cms-muted)", fontSize: 12 }}>
                          {student.roomBed || `${student.room} (${student.bed})`}
                        </span>
                      </td>
                      <td>
                        <span style={{ color: "var(--cms-muted)", fontSize: 11.5 }}>
                          {log.remarks || "--"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Modal Footer */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14 }}>
          {selectedDate === attendanceDate && (
            <button
              type="button"
              onClick={onSaveAttendanceLog}
              className="cms-btn cms-btn-primary"
              style={{ borderRadius: 8, height: 34, fontSize: 12.5, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Save size={14} /> Save Active Changes
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="cms-btn cms-btn-secondary"
            style={{ borderRadius: 8, height: 34, fontSize: 12.5, fontWeight: 600, marginLeft: "auto" }}
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}

// Block Modal
function BlockModal({ modal, closeModal, handleSaveBlock, onViewRooms, setFilterHostelRooms, blocks = [] }) {
    const isView = modal.mode === "view";
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [form, setForm] = useState(
      modal.data || {
        name: "",
        code: "",
        type: "Boys",
        floors: 1,
        address: "",
        status: "Active",
      }
    );

    const floorOptions = useMemo(() => {
      const maxFloors = Math.max(15, form.floors ? Number(form.floors) : 15);
      return Array.from({ length: maxFloors }, (_, i) => ({
        value: i + 1,
        label: i === 0 ? "1 Floor" : `${i + 1} Floors`,
      }));
    }, [form.floors]);

    const duplicateCodeWarning = useMemo(() => {
      const trimmedCode = (form.code || "").trim().toUpperCase();
      if (!trimmedCode || !Array.isArray(blocks)) return null;
      const found = blocks.some((b) => {
        if (modal.mode === "edit" && (String(b.id) === String(form.id) || String(b.hostelId) === String(form.id))) {
          return false;
        }
        return (b.code || b.hostelCode || "").trim().toUpperCase() === trimmedCode;
      });
      return found ? `Block code "${trimmedCode}" already exists. Please choose a different code.` : null;
    }, [form.code, form.id, blocks, modal.mode]);

    return (
      <Modal
        className="cms-hostel-modal-lg"
        title={
          isView
            ? `Hostel Block Details: ${form.name}`
            : modal.mode === "edit"
            ? `Edit Hostel Block: ${form.name}`
            : "Add New Hostel Block"
        }
        onClose={closeModal}
      >
        <form
          className="cms-block-modal-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (duplicateCodeWarning || isSubmitting) return;
            setIsSubmitting(true);
            try {
              const saved = await handleSaveBlock(form);
              if (saved !== false) {
                closeModal();
              }
            } finally {
              setIsSubmitting(false);
            }
          }}
        >
          <div className="cms-block-modal-field full">
            <label>
              Block Name <span className="required-star">*</span>
            </label>
            <input
              required
              disabled={isView}
              placeholder="e.g. Boys Residence - Block A"
              value={form.name || ""}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>

          <div className="cms-block-modal-row-3">
            <div className="cms-block-modal-field">
              <label>
                Block Code <span className="required-star">*</span>
              </label>
              <input
                required
                disabled={isView}
                placeholder="e.g. BLK-C"
                value={form.code || ""}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                style={duplicateCodeWarning ? { borderColor: "#ef4444" } : undefined}
              />
              {duplicateCodeWarning && (
                <div style={{ color: "#ef4444", fontSize: "11px", marginTop: "4px", fontWeight: 500 }}>
                  {duplicateCodeWarning}
                </div>
              )}
            </div>

            <div className="cms-block-modal-field">
              <label>
                Category <span className="required-star">*</span>
              </label>
              <select
                required
                disabled={isView}
                value={form.type || ""}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option value="" disabled>Select Category...</option>
                <option value="Boys">Boys</option>
                <option value="Girls">Girls</option>
                <option value="Staff/Guest">Staff/Guest</option>
              </select>
            </div>

            <div className="cms-block-modal-field">
              <label>
                Total Floors <span className="required-star">*</span>
              </label>
              <select
                required
                disabled={isView}
                value={form.floors || ""}
                onChange={(e) => setForm({ ...form, floors: e.target.value ? Number(e.target.value) : "" })}
              >
                <option value="" disabled>Select Floors...</option>
                {floorOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="cms-block-modal-field full">
            <label>Location</label>
            <input
              disabled={isView}
              placeholder="e.g. North Campus, Block A"
              value={form.address || form.location || ""}
              onChange={(e) => setForm({ ...form, address: e.target.value, location: e.target.value })}
            />
          </div>

          <div className="cms-block-modal-footer">
            <button type="button" className="cms-btn cms-btn-ghost" onClick={closeModal} disabled={isSubmitting}>
              {isView ? "Close" : "Cancel"}
            </button>
            {isView && onViewRooms && (
              <button
                type="button"
                className="cms-btn cms-btn-primary"
                onClick={() => {
                  onViewRooms();
                  if (setFilterHostelRooms) setFilterHostelRooms(String(form.id || form.code || ""));
                  closeModal();
                }}
              >
                View Rooms in Block
              </button>
            )}
            {!isView && (
              <button
                type="submit"
                className="cms-btn cms-btn-primary"
                disabled={isSubmitting}
                style={isSubmitting ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
              >
                {isSubmitting ? "Saving..." : modal.mode === "edit" ? "Save Changes" : "Save"}
              </button>
            )}
          </div>
        </form>
      </Modal>
    );
  }

;

// ── Room Sharing Config Modal (3-Step Wizard matching Images 3, 4, 5) ──
function RoomSharingConfigModal({ modal, blocks, closeModal, handleSaveRoomSharingConfig, showToast }) {
    const defaultBlock = useMemo(
      () => blocks.find((b) => b.code && b.name) || blocks[0],
      [blocks]
    );
    const [activeStep, setActiveStep] = useState("block"); // starts with Step 1: Block & Floor Setup
    const [selectedBlockCode, setSelectedBlockCode] = useState(() => defaultBlock?.code || String(defaultBlock?.id || ""));
    const [selectedFloorLevel, setSelectedFloorLevel] = useState("");

    const selectedBlock = useMemo(
      () => blocks.find((b) => b.code === selectedBlockCode || String(b.id) === String(selectedBlockCode)) || defaultBlock,
      [selectedBlockCode, blocks, defaultBlock]
    );

    const initFloorConfigs = (block) => {
      const numFloors = Math.max(1, Number(block?.floors || 3));
      return Array.from({ length: numFloors }, (_, i) => {
        const floorIndex = i;
        const floorLabel =
          i === 0 ? "Ground Floor" : i === 1 ? "1st Floor" : i === 2 ? "2nd Floor" : i === 3 ? "3rd Floor" : `${i}th Floor`;
        return {
          floorIndex,
          floorLabel,
          singleSharing: 0,
          singleAc: "AC",
          doubleSharing: 0,
          doubleAc: "Non-AC",
          tripleSharing: 0,
          tripleAc: "Non-AC",
          fourSharing: 0,
          fourAc: "Non-AC",
          fiveSharing: 0,
          fiveAc: "Non-AC",
          sixSharing: 0,
          sixAc: "Non-AC",
          customAllocations: [],
        };
      });
    };

    const [floorConfigs, setFloorConfigs] = useState(() => initFloorConfigs(defaultBlock || null));

    // When user selects a different block
    const handleBlockChange = (codeOrId) => {
      setSelectedBlockCode(codeOrId);
      setSelectedFloorLevel("");
      const b = blocks.find((blk) => blk.code === codeOrId || String(blk.id) === String(codeOrId));
      if (b) {
        setFloorConfigs(initFloorConfigs(b));
      } else {
        setFloorConfigs([]);
      }
    };

    // When user changes total floors in block
    const handleFloorCountChange = (count) => {
      setFloorConfigs(
        Array.from({ length: count }, (_, i) => {
          const existing = floorConfigs.find((f) => f.floorIndex === i);
          if (existing) return existing;
          const floorLabel =
            i === 0 ? "Ground Floor" : i === 1 ? "1st Floor" : i === 2 ? "2nd Floor" : i === 3 ? "3rd Floor" : `${i}th Floor`;
          return {
            floorIndex: i,
            floorLabel,
            singleSharing: 0,
            singleAc: "AC",
            doubleSharing: 0,
            doubleAc: "Non-AC",
            tripleSharing: 0,
            tripleAc: "Non-AC",
            fourSharing: 0,
            fourAc: "Non-AC",
            fiveSharing: 0,
            fiveAc: "Non-AC",
            sixSharing: 0,
            sixAc: "Non-AC",
            customAllocations: [],
          };
        })
      );
    };

    const handleFloorSharingChange = (floorIndex, field, value) => {
      setFloorConfigs((prev) =>
        prev.map((fc) => (fc.floorIndex === floorIndex ? { ...fc, [field]: value } : fc))
      );
    };

    const handleToggleAc = (floorIndex, field) => {
      setFloorConfigs((prev) =>
        prev.map((fc) =>
          fc.floorIndex === floorIndex
            ? { ...fc, [field]: fc[field] === "AC" ? "Non-AC" : "AC" }
            : fc
        )
      );
    };

    // Handlers for Custom Categories
    const handleAddCustomCategory = (floorIndex) => {
      const defaultName = floorIndex === 0 ? "Executive Suite" : "Premium Suite";
      setFloorConfigs((prev) =>
        prev.map((fc) =>
          fc.floorIndex === floorIndex
            ? {
                ...fc,
                customAllocations: [
                  ...(fc.customAllocations || []),
                  {
                    id: `cust-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                    name: defaultName,
                    beds: 2,
                    rooms: 1,
                    ac: "AC",
                  },
                ],
              }
            : fc
        )
      );
    };

    const handleUpdateCustomCategory = (floorIndex, custId, field, value) => {
      setFloorConfigs((prev) =>
        prev.map((fc) =>
          fc.floorIndex === floorIndex
            ? {
                ...fc,
                customAllocations: (fc.customAllocations || []).map((ca) =>
                  ca.id === custId ? { ...ca, [field]: value } : ca
                ),
              }
            : fc
        )
      );
    };

    const handleRemoveCustomCategory = (floorIndex, custId) => {
      setFloorConfigs((prev) =>
        prev.map((fc) =>
          fc.floorIndex === floorIndex
            ? {
                ...fc,
                customAllocations: (fc.customAllocations || []).filter((ca) => ca.id !== custId),
              }
            : fc
        )
      );
    };

    // Calculations for overview
    const totalRoomsAllFloors = useMemo(() => {
      return floorConfigs.reduce((sum, fc) => {
        const customRooms = (fc.customAllocations || []).reduce(
          (cSum, ca) => cSum + (Number(ca.rooms) || 0),
          0
        );
        return (
          sum +
          (fc.singleSharing || 0) +
          (fc.doubleSharing || 0) +
          (fc.tripleSharing || 0) +
          (fc.fourSharing || 0) +
          (fc.fiveSharing || 0) +
          (fc.sixSharing || 0) +
          customRooms
        );
      }, 0);
    }, [floorConfigs]);

    const totalBedsAllFloors = useMemo(() => {
      return floorConfigs.reduce((sum, fc) => {
        const customBeds = (fc.customAllocations || []).reduce(
          (cSum, ca) => cSum + (Number(ca.rooms) || 0) * (Number(ca.beds) || 1),
          0
        );
        return (
          sum +
          (fc.singleSharing || 0) * 1 +
          (fc.doubleSharing || 0) * 2 +
          (fc.tripleSharing || 0) * 3 +
          (fc.fourSharing || 0) * 4 +
          (fc.fiveSharing || 0) * 5 +
          (fc.sixSharing || 0) * 6 +
          customBeds
        );
      }, 0);
    }, [floorConfigs]);

    const totalAcRooms = useMemo(() => {
      return floorConfigs.reduce((sum, fc) => {
        let count = 0;
        if (fc.singleAc === "AC") count += fc.singleSharing || 0;
        if (fc.doubleAc === "AC") count += fc.doubleSharing || 0;
        if (fc.tripleAc === "AC") count += fc.tripleSharing || 0;
        if (fc.fourAc === "AC") count += fc.fourSharing || 0;
        if (fc.fiveAc === "AC") count += fc.fiveSharing || 0;
        if (fc.sixAc === "AC") count += fc.sixSharing || 0;
        (fc.customAllocations || []).forEach((ca) => {
          if (ca.ac === "AC") count += Number(ca.rooms) || 0;
        });
        return sum + count;
      }, 0);
    }, [floorConfigs]);

    const totalNonAcRooms = Math.max(0, totalRoomsAllFloors - totalAcRooms);
    const [configStatus, setConfigStatus] = useState("Active");
    const [configNote, setConfigNote] = useState("");

    return (
      <Modal
        className="cms-sharing-config-modal"
        title={modal.mode === "edit" ? "Edit Room Sharing Config" : "Create Room Sharing Config"}
        onClose={closeModal}
      >
        <div className="cms-sharing-modal-wrap">
          {/* Stepper Tabs matching Images 3, 4, 5 */}
          <div className="cms-stepper-tabs">
            <button
              type="button"
              className={`cms-stepper-tab ${activeStep === "block" ? "is-active" : ""}`}
              onClick={() => setActiveStep("block")}
            >
              1. Block &amp; Floor Setup
            </button>
            <button
              type="button"
              className={`cms-stepper-tab ${activeStep === "sharing" ? "is-active" : ""}`}
              onClick={() => setActiveStep("sharing")}
            >
              2. Room Sharing &amp; AC
            </button>
            <button
              type="button"
              className={`cms-stepper-tab ${activeStep === "overview" ? "is-active" : ""}`}
              onClick={() => setActiveStep("overview")}
            >
              3. Summary &amp; Overview
            </button>
          </div>

          {/* STEP 1: BLOCK & FLOOR SETUP (IMAGE 3) */}
          {activeStep === "block" && (
            <div className="cms-sharing-step-pane">
              <div
                style={{
                  padding: 16,
                  borderRadius: 14,
                  background: "var(--cms-subtle)",
                  border: "1px solid var(--cms-border)",
                  marginBottom: 16,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                    Select Hostel Block <span style={{ color: "var(--cms-red)" }}>*</span>
                  </label>
                  <select
                    required
                    value={selectedBlockCode}
                    onChange={(e) => handleBlockChange(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      borderRadius: 10,
                      border: "1px solid var(--cms-border)",
                      background: "var(--cms-surface)",
                      color: selectedBlockCode ? "var(--cms-text)" : "var(--cms-muted)",
                      fontSize: 13,
                      fontWeight: 600,
                      outline: "none",
                    }}
                  >
                    <option value="" disabled>Select Hostel Block...</option>
                    {Array.from(new Map(blocks.map((b) => [String(b.id || b.code), b])).values()).map((b) => (
                      <option key={b.id || b.code} value={b.code}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedBlock && (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: "var(--cms-surface)",
                      border: "1px solid var(--cms-border)",
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 12,
                      alignItems: "center",
                    }}
                  >
                    <div>
                      <span style={{ display: "block", fontSize: 10, fontWeight: 800, color: "var(--cms-muted)", textTransform: "uppercase" }}>
                        Category
                      </span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "var(--cms-text)" }}>
                        {selectedBlock.type || "-"}
                      </span>
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 10, fontWeight: 800, color: "var(--cms-muted)", textTransform: "uppercase", marginBottom: 4 }}>
                        Total Floors in Block <span style={{ color: "var(--cms-red)" }}>*</span>
                      </label>
                      <select
                        value={floorConfigs.length || selectedBlock.floors || 3}
                        onChange={(e) => handleFloorCountChange(Number(e.target.value))}
                        style={{
                          width: "100%",
                          padding: "5px 8px",
                          borderRadius: 8,
                          border: "1px solid var(--cms-border)",
                          background: "var(--cms-subtle)",
                          color: "var(--cms-primary)",
                          fontSize: 12,
                          fontWeight: 700,
                          outline: "none",
                        }}
                      >
                        {Array.from({ length: 30 }, (_, i) => (
                          <option key={i + 1} value={i + 1}>
                            {i + 1} Floor{i > 0 ? "s" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                  Select Floor Level
                </label>
                <select
                  disabled={!selectedBlock}
                  value={selectedFloorLevel}
                  onChange={(e) => setSelectedFloorLevel(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: 10,
                    border: "1px solid var(--cms-border)",
                    background: "var(--cms-surface)",
                    color: "var(--cms-text)",
                    fontSize: 13,
                    outline: "none",
                  }}
                >
                  <option value="">
                    All Floors ({floorConfigs.length || (selectedBlock?.floors || 3)} Floors Configured)
                  </option>
                  {floorConfigs.map((fc) => (
                    <option key={fc.floorIndex} value={fc.floorLabel}>
                      {fc.floorLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cms-sharing-modal-footer">
                <button type="button" className="cms-btn cms-btn-ghost" onClick={closeModal}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="cms-btn cms-btn-primary"
                  onClick={() => {
                    if (!selectedBlock) {
                      showToast("Please select a Hostel Block in Step 1.", "warning");
                      return;
                    }
                    setActiveStep("sharing");
                  }}
                >
                  Next &rarr;
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: ROOM SHARING & AC (IMAGE 2 REFERENCE) */}
          {activeStep === "sharing" && (
            <div className="cms-sharing-step-pane">
              {!selectedBlock ? (
                <div
                  style={{
                    padding: "36px 20px",
                    textAlign: "center",
                    background: "var(--cms-subtle)",
                    borderRadius: 16,
                    border: "1.5px dashed var(--cms-border)",
                    color: "var(--cms-muted)",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Please select a Hostel Block in Step 1 first to configure floor sharing and AC options.
                </div>
              ) : (
                <div className="cms-sharing-floor-scroll">
                  {floorConfigs
                    .filter((fc) => !selectedFloorLevel || fc.floorLabel === selectedFloorLevel)
                    .map((fc) => {
                      const standardRooms =
                        (fc.singleSharing || 0) +
                        (fc.doubleSharing || 0) +
                        (fc.tripleSharing || 0) +
                        (fc.fourSharing || 0);

                      const customRooms = (fc.customAllocations || []).reduce(
                        (sum, ca) => sum + (Number(ca.rooms) || 0),
                        0
                      );

                      const floorRooms = standardRooms + customRooms;

                      const standardBeds =
                        (fc.singleSharing || 0) * 1 +
                        (fc.doubleSharing || 0) * 2 +
                        (fc.tripleSharing || 0) * 3 +
                        (fc.fourSharing || 0) * 4;

                      const customBeds = (fc.customAllocations || []).reduce(
                        (sum, ca) => sum + (Number(ca.rooms) || 0) * (Number(ca.beds) || 1),
                        0
                      );

                      const floorBeds = standardBeds + customBeds;

                      const startNum = fc.floorIndex === 0 ? "001" : `${fc.floorIndex}01`;
                      const endNumStr = floorRooms < 10 ? `0${floorRooms}` : `${floorRooms}`;
                      const endNum = fc.floorIndex === 0 ? `0${endNumStr}` : `${fc.floorIndex}${endNumStr}`;
                      const rangeText =
                        floorRooms === 0
                          ? "No rooms allocated"
                          : floorRooms === 1
                          ? `Room #${startNum}`
                          : `Room #${startNum} to #${endNum}`;

                      return (
                        <div key={fc.floorIndex} className="cms-floor-config-card">
                          <div className="cms-floor-config-header">
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <strong style={{ color: "var(--cms-primary)", fontSize: 13 }}>{fc.floorLabel}</strong>
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: "2px 8px",
                                  borderRadius: 6,
                                  background: "var(--cms-primary-soft)",
                                  color: "var(--cms-primary)",
                                }}
                              >
                                {rangeText}
                              </span>
                            </div>
                            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--cms-text)" }}>
                              {floorRooms} Rooms ({floorBeds} Beds Capacity)
                            </span>
                          </div>

                          <div className="cms-sharing-grid">
                            {/* 1-Share */}
                            <div className="cms-sharing-cell">
                              <label>1-Share (1 Bed)</label>
                              <input
                                type="number"
                                min={0}
                                max={50}
                                placeholder="0"
                                value={fc.singleSharing || ""}
                                onChange={(e) =>
                                  handleFloorSharingChange(fc.floorIndex, "singleSharing", Number(e.target.value) || 0)
                                }
                              />
                              <button
                                type="button"
                                className={`cms-ac-toggle-btn ${fc.singleAc === "AC" ? "is-ac" : "is-non-ac"}`}
                                onClick={() => handleToggleAc(fc.floorIndex, "singleAc")}
                              >
                                {fc.singleAc === "AC" ? "AC Room" : "Non-AC"}
                              </button>
                            </div>

                            {/* 2-Share */}
                            <div className="cms-sharing-cell">
                              <label>2-Share (2 Beds)</label>
                              <input
                                type="number"
                                min={0}
                                max={50}
                                placeholder="0"
                                value={fc.doubleSharing || ""}
                                onChange={(e) =>
                                  handleFloorSharingChange(fc.floorIndex, "doubleSharing", Number(e.target.value) || 0)
                                }
                              />
                              <button
                                type="button"
                                className={`cms-ac-toggle-btn ${fc.doubleAc === "AC" ? "is-ac" : "is-non-ac"}`}
                                onClick={() => handleToggleAc(fc.floorIndex, "doubleAc")}
                              >
                                {fc.doubleAc === "AC" ? "AC Room" : "Non-AC"}
                              </button>
                            </div>

                            {/* 3-Share */}
                            <div className="cms-sharing-cell">
                              <label>3-Share (3 Beds)</label>
                              <input
                                type="number"
                                min={0}
                                max={50}
                                placeholder="0"
                                value={fc.tripleSharing || ""}
                                onChange={(e) =>
                                  handleFloorSharingChange(fc.floorIndex, "tripleSharing", Number(e.target.value) || 0)
                                }
                              />
                              <button
                                type="button"
                                className={`cms-ac-toggle-btn ${fc.tripleAc === "AC" ? "is-ac" : "is-non-ac"}`}
                                onClick={() => handleToggleAc(fc.floorIndex, "tripleAc")}
                              >
                                {fc.tripleAc === "AC" ? "AC Room" : "Non-AC"}
                              </button>
                            </div>

                            {/* 4-Share */}
                            <div className="cms-sharing-cell">
                              <label>4-Share (4 Beds)</label>
                              <input
                                type="number"
                                min={0}
                                max={50}
                                placeholder="0"
                                value={fc.fourSharing || ""}
                                onChange={(e) =>
                                  handleFloorSharingChange(fc.floorIndex, "fourSharing", Number(e.target.value) || 0)
                                }
                              />
                              <button
                                type="button"
                                className={`cms-ac-toggle-btn ${fc.fourAc === "AC" ? "is-ac" : "is-non-ac"}`}
                                onClick={() => handleToggleAc(fc.floorIndex, "fourAc")}
                              >
                                {fc.fourAc === "AC" ? "AC Room" : "Non-AC"}
                              </button>
                            </div>

                            {/* 5-Share */}
                            <div className="cms-sharing-cell">
                              <label>5-Share (5 Beds)</label>
                              <input
                                type="number"
                                min={0}
                                max={50}
                                placeholder="0"
                                value={fc.fiveSharing || ""}
                                onChange={(e) =>
                                  handleFloorSharingChange(fc.floorIndex, "fiveSharing", Number(e.target.value) || 0)
                                }
                              />
                              <button
                                type="button"
                                className={`cms-ac-toggle-btn ${fc.fiveAc === "AC" ? "is-ac" : "is-non-ac"}`}
                                onClick={() => handleToggleAc(fc.floorIndex, "fiveAc")}
                              >
                                {fc.fiveAc === "AC" ? "AC Room" : "Non-AC"}
                              </button>
                            </div>

                            {/* 6-Share */}
                            <div className="cms-sharing-cell">
                              <label>6-Share (6 Beds)</label>
                              <input
                                type="number"
                                min={0}
                                max={50}
                                placeholder="0"
                                value={fc.sixSharing || ""}
                                onChange={(e) =>
                                  handleFloorSharingChange(fc.floorIndex, "sixSharing", Number(e.target.value) || 0)
                                }
                              />
                              <button
                                type="button"
                                className={`cms-ac-toggle-btn ${fc.sixAc === "AC" ? "is-ac" : "is-non-ac"}`}
                                onClick={() => handleToggleAc(fc.floorIndex, "sixAc")}
                              >
                                {fc.sixAc === "AC" ? "AC Room" : "Non-AC"}
                              </button>
                            </div>
                          </div>

                          {/* Custom Categories Section matching Image 2 */}
                          <div className="cms-custom-cat-section">
                            <div className="cms-custom-cat-header">CUSTOM CATEGORIES:</div>
                            <div className="cms-custom-cat-list">
                              {(fc.customAllocations || []).map((ca) => (
                                <div key={ca.id} className="cms-custom-cat-row">
                                  <input
                                    type="text"
                                    className="cms-custom-cat-name-input"
                                    placeholder="e.g. Executive Suite"
                                    value={ca.name || ""}
                                    onChange={(e) =>
                                      handleUpdateCustomCategory(fc.floorIndex, ca.id, "name", e.target.value)
                                    }
                                  />
                                  <div className="cms-custom-cat-num-field">
                                    <label>Beds:</label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={20}
                                      value={ca.beds ?? 2}
                                      onChange={(e) =>
                                        handleUpdateCustomCategory(
                                          fc.floorIndex,
                                          ca.id,
                                          "beds",
                                          Math.max(1, Number(e.target.value) || 1)
                                        )
                                      }
                                    />
                                  </div>
                                  <div className="cms-custom-cat-num-field">
                                    <label>Rooms:</label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={ca.rooms ?? 1}
                                      onChange={(e) =>
                                        handleUpdateCustomCategory(
                                          fc.floorIndex,
                                          ca.id,
                                          "rooms",
                                          Math.max(1, Number(e.target.value) || 1)
                                        )
                                      }
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    className={`cms-custom-cat-ac-btn ${ca.ac === "AC" ? "is-ac" : "is-non-ac"}`}
                                    onClick={() =>
                                      handleUpdateCustomCategory(
                                        fc.floorIndex,
                                        ca.id,
                                        "ac",
                                        ca.ac === "AC" ? "Non-AC" : "AC"
                                      )
                                    }
                                  >
                                    {ca.ac === "AC" ? "AC" : "Non-AC"}
                                  </button>
                                  <button
                                    type="button"
                                    className="cms-custom-cat-delete-btn"
                                    title="Delete category"
                                    onClick={() => handleRemoveCustomCategory(fc.floorIndex, ca.id)}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </div>
                              ))}
                            </div>

                            <button
                              type="button"
                              className="cms-add-custom-cat-btn"
                              onClick={() => handleAddCustomCategory(fc.floorIndex)}
                            >
                              + Add Custom Room Category for {fc.floorLabel}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              <div className="cms-sharing-modal-footer">
                <button type="button" className="cms-btn cms-btn-ghost" onClick={closeModal}>
                  Cancel
                </button>
                <div style={{ display: "flex", gap: 10 }}>
                  <button
                    type="button"
                    className="cms-btn cms-btn-ghost"
                    onClick={() => setActiveStep("block")}
                  >
                    &larr; Back
                  </button>
                  <button
                    type="button"
                    className="cms-btn cms-btn-primary"
                    onClick={() => setActiveStep("overview")}
                  >
                    Next &rarr;
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: SUMMARY & OVERVIEW (IMAGE 2 REFERENCE) */}
          {activeStep === "overview" && (
            <div className="cms-sharing-step-pane">
              {!selectedBlock ? (
                <div
                  style={{
                    padding: "36px 20px",
                    textAlign: "center",
                    background: "var(--cms-subtle)",
                    borderRadius: 16,
                    border: "1.5px dashed var(--cms-border)",
                    color: "var(--cms-muted)",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Please select a Hostel Block in Step 1 first to view summary & overview.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column" }}>
                  {/* Compact Info Bar matching Image 2 */}
                  <div className="cms-overview-info-bar">
                    <span>{selectedBlock.type ? `${selectedBlock.type} Hostel` : "-"}</span>
                    <span>{floorConfigs.length} Floors</span>
                    <span>{selectedBlock.address || selectedBlock.location || "-"}</span>
                  </div>

                  {/* Floor-by-Floor Allocation Overview */}
                  <div className="cms-overview-floor-section">
                    <div className="cms-overview-floor-heading">Floor-by-Floor Allocation Overview</div>
                    <div className="cms-overview-floor-list">
                      {floorConfigs.map((fc) => {
                        const standardRooms =
                          (fc.singleSharing || 0) +
                          (fc.doubleSharing || 0) +
                          (fc.tripleSharing || 0) +
                          (fc.fourSharing || 0) +
                          (fc.fiveSharing || 0) +
                          (fc.sixSharing || 0);
                        const customRooms = (fc.customAllocations || []).reduce(
                          (sum, ca) => sum + (Number(ca.rooms) || 0),
                          0
                        );
                        const floorRooms = standardRooms + customRooms;

                        const standardBeds =
                          (fc.singleSharing || 0) * 1 +
                          (fc.doubleSharing || 0) * 2 +
                          (fc.tripleSharing || 0) * 3 +
                          (fc.fourSharing || 0) * 4 +
                          (fc.fiveSharing || 0) * 5 +
                          (fc.sixSharing || 0) * 6;
                        const customBeds = (fc.customAllocations || []).reduce(
                          (sum, ca) => sum + (Number(ca.rooms) || 0) * (Number(ca.beds) || 1),
                          0
                        );
                        const floorBeds = standardBeds + customBeds;

                        const startNum = fc.floorIndex === 0 ? "001" : `${fc.floorIndex}01`;
                        const endNumStr = floorRooms < 10 ? `0${floorRooms}` : `${floorRooms}`;
                        const endNum = fc.floorIndex === 0 ? `0${endNumStr}` : `${fc.floorIndex}${endNumStr}`;
                        const roomRange =
                          floorRooms === 0
                            ? "No rooms"
                            : floorRooms === 1
                            ? `Room #${startNum} to #${startNum}`
                            : `Room #${startNum} to #${endNum}`;

                        const allocBadges = [];
                        if (fc.singleSharing > 0) allocBadges.push(`1-Share: ${fc.singleSharing} Rms (${fc.singleAc})`);
                        if (fc.doubleSharing > 0) allocBadges.push(`2-Share: ${fc.doubleSharing} Rms (${fc.doubleAc})`);
                        if (fc.tripleSharing > 0) allocBadges.push(`3-Share: ${fc.tripleSharing} Rms (${fc.tripleAc})`);
                        if (fc.fourSharing > 0) allocBadges.push(`4-Share: ${fc.fourSharing} Rms (${fc.fourAc})`);
                        if (fc.fiveSharing > 0) allocBadges.push(`5-Share: ${fc.fiveSharing} Rms (${fc.fiveAc})`);
                        if (fc.sixSharing > 0) allocBadges.push(`6-Share: ${fc.sixSharing} Rms (${fc.sixAc})`);
                        (fc.customAllocations || []).forEach((ca) => {
                          if (ca.rooms > 0) {
                            allocBadges.push(`${ca.name || "Custom"}: ${ca.rooms} Rms (${ca.ac || "AC"})`);
                          }
                        });

                        return (
                          <div key={fc.floorIndex} className="cms-overview-floor-card">
                            <div className="cms-overview-floor-header">
                              <div className="cms-overview-floor-title">
                                <strong>{fc.floorLabel}</strong> <span>({roomRange})</span>
                              </div>
                              <div className="cms-overview-floor-stat">
                                {floorRooms} Rooms • {floorBeds} Beds
                              </div>
                            </div>
                            <div className="cms-overview-badges-wrap">
                              {allocBadges.length > 0 ? (
                                allocBadges.map((bText, idx) => (
                                  <span key={idx} className="cms-overview-badge-pill">
                                    {bText}
                                  </span>
                                ))
                              ) : (
                                <span style={{ fontSize: 11.5, color: "var(--cms-muted)", fontStyle: "italic" }}>
                                  No rooms allocated
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 4-Column Dark KPI Card matching Image 2 */}
                  <div className="cms-overview-kpi-card">
                    <div className="cms-overview-kpi-col">
                      <span className="cms-overview-kpi-label">TOTAL ROOMS</span>
                      <strong className="cms-overview-kpi-val">{totalRoomsAllFloors}</strong>
                    </div>
                    <div className="cms-overview-kpi-col">
                      <span className="cms-overview-kpi-label">BED CAPACITY</span>
                      <strong className="cms-overview-kpi-val">{totalBedsAllFloors}</strong>
                    </div>
                    <div className="cms-overview-kpi-col">
                      <span className="cms-overview-kpi-label">AC ROOMS</span>
                      <strong className="cms-overview-kpi-val">{totalAcRooms}</strong>
                    </div>
                    <div className="cms-overview-kpi-col">
                      <span className="cms-overview-kpi-label">NON-AC ROOMS</span>
                      <strong className="cms-overview-kpi-val">{totalNonAcRooms}</strong>
                    </div>
                  </div>

                  {/* Bottom Form Fields matching Image 2 */}
                  <div className="cms-overview-form-grid">
                    <div className="cms-overview-field">
                      <label>
                        Status <span className="required-star">*</span>
                      </label>
                      <select
                        value={configStatus}
                        onChange={(e) => setConfigStatus(e.target.value)}
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                        <option value="Under Maintenance">Under Maintenance</option>
                      </select>
                    </div>
                    <div className="cms-overview-field">
                      <label>Description / Layout Note</label>
                      <input
                        type="text"
                        placeholder="Standard features, layout descriptions..."
                        value={configNote}
                        onChange={(e) => setConfigNote(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="cms-sharing-modal-footer">
                <button type="button" className="cms-btn cms-btn-ghost" onClick={closeModal}>
                  Cancel
                </button>
                <div style={{ display: "flex", gap: 10 }}>
                  <button
                    type="button"
                    className="cms-btn cms-btn-ghost"
                    onClick={() => setActiveStep("sharing")}
                  >
                    &larr; Back
                  </button>
                  <button
                    type="button"
                    className="cms-btn cms-btn-primary"
                    onClick={() => {
                      handleSaveRoomSharingConfig({
                        block: selectedBlock,
                        floorConfigs,
                        status: configStatus,
                        note: configNote,
                      });
                      closeModal();
                    }}
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>
    );
  };

// Category Modal
function CategoryModal({ modal, closeModal, handleSaveCategory }) {
    const isView = modal.mode === "view";
    const [form, setForm] = useState(() => {
      if (modal.data) {
        return {
          id: modal.data.id,
          name: modal.data.name || modal.data.specification || "",
          type: modal.data.type || (modal.data.acType === "AC" ? "AC Accommodation" : "Non-AC Standard"),
          capacity: Number(modal.data.capacity) || 2,
          fee: modal.data.fee && modal.data.fee !== "—" && modal.data.fee !== "-" ? modal.data.fee : "",
          specification: modal.data.specification || modal.data.description || "",
          blocks: modal.data.blocks || "All Blocks",
          status: modal.data.status || "Active",
        };
      }
      return {
        name: "",
        type: "AC Accommodation",
        capacity: 2,
        fee: "",
        specification: "",
        blocks: "All Blocks",
        status: "Active",
      };
    });

    return (
      <Modal
        title={
          isView
            ? `Category Details: ${form.name}`
            : modal.mode === "edit"
            ? `Edit Category: ${form.name}`
            : "Add Room Category"
        }
        onClose={closeModal}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await handleSaveCategory(form);
            closeModal();
          }}
        >
          <div className="cms-hostel-form-grid">
            <div>
              <label>Category Name *</label>
              <input
                required
                disabled={isView}
                placeholder="e.g. Double Sharing AC"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label>Accommodation Tier *</label>
              <select
                disabled={isView}
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option value="AC Accommodation">AC Accommodation</option>
                <option value="Non-AC Standard">Non-AC Standard</option>
              </select>
            </div>
            <div>
              <label>Bed Capacity per Room</label>
              <input
                type="number"
                min={1}
                max={6}
                disabled={isView}
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })}
              />
            </div>
            <div>
              <label>Standard Monthly Fee</label>
              <input
                disabled={isView}
                placeholder="e.g. ₹6,500/mo"
                value={form.fee}
                onChange={(e) => setForm({ ...form, fee: e.target.value })}
              />
            </div>
            <div>
              <label>Status</label>
              <select
                disabled={isView}
                value={form.status || "Active"}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div className="full">
              <label>Specification &amp; Amenities</label>
              <input
                disabled={isView}
                placeholder="e.g. Attached Bath, Wi-Fi, Study Desks"
                value={form.specification}
                onChange={(e) => setForm({ ...form, specification: e.target.value })}
              />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
            <button type="button" className="cms-btn cms-btn-ghost" onClick={closeModal}>
              {isView ? "Close" : "Cancel"}
            </button>
            {!isView && (
              <button type="submit" className="cms-btn cms-btn-primary">
                Save Category
              </button>
            )}
          </div>
        </form>
      </Modal>
    );
  }

;

// Room Modal (Matching Screenshot 2: exactly 5 fields)
// ── Room Modal (Unified Workflow: Block -> Floor -> Room Number -> Category -> AC -> Sharing -> Capacity -> Beds -> Save) ──
function SearchableSharingDropdown({
  value,
  onChange,
  options = [],
  height = 38,
  fontSize = 12,
  minWidth = 160,
  style = {},
  disabled = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const selectedOpt = useMemo(() => {
    const valStr = String(value || "1");
    const num = parseInt(valStr.replace(/\D/g, ""), 10);
    const found = options.find((o) => String(o.key) === valStr || Number(o.capacity) === num);
    if (found) return found;
    if (num && num > 0) {
      return {
        key: String(num),
        label: `${num}-Share`,
        capacity: num,
        icon: num === 1 ? "🛏️" : num === 2 ? "🛏️🛏️" : num === 3 ? "🛏️🛏️🛏️" : `🛏️x${num}`,
      };
    }
    return options[0] || { key: "1", label: "1-Share", capacity: 1, icon: "🛏️" };
  }, [value, options]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        if (isOpen) {
          const num = parseInt(query.replace(/\D/g, ""), 10);
          if (num > 0 && num <= 99) {
            onChange(String(num));
          }
          setIsOpen(false);
          setQuery("");
        }
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen, query, onChange]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    const directMatch = options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        String(o.capacity).includes(q) ||
        `${o.capacity} bed`.includes(q)
    );

    const num = parseInt(q.replace(/\D/g, ""), 10);
    if (num > 0 && num <= 99 && !directMatch.some((o) => o.capacity === num)) {
      return [
        {
          key: String(num),
          label: `${num}-Share`,
          capacity: num,
          icon: num === 1 ? "🛏️" : num === 2 ? "🛏️🛏️" : num === 3 ? "🛏️🛏️🛏️" : `🛏️x${num}`,
          isCustomInput: true,
        },
        ...directMatch,
      ];
    }
    return directMatch;
  }, [options, query]);

  const handleSelect = (key) => {
    onChange(String(key));
    setIsOpen(false);
    setQuery("");
  };

  const displayLabel = isOpen
    ? query
    : `${selectedOpt.icon} ${selectedOpt.label} (${selectedOpt.capacity} Bed${selectedOpt.capacity > 1 ? "s" : ""})`;

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        width: "100%",
        minWidth: minWidth,
        ...style,
      }}
    >
      <div
        className="cms-alloc-modal-select"
        onClick={() => {
          if (disabled) return;
          if (!isOpen) {
            setIsOpen(true);
            setQuery(String(selectedOpt.capacity || ""));
            setTimeout(() => inputRef.current?.select(), 10);
          }
        }}
        style={{
          height,
          minHeight: height,
          display: "flex",
          alignItems: "center",
          padding: "0 28px 0 10px",
          cursor: disabled ? "not-allowed" : "text",
          borderColor: isOpen ? "var(--cms-primary)" : undefined,
          boxShadow: isOpen ? "0 0 0 2px color-mix(in srgb, var(--cms-primary) 18%, transparent)" : undefined,
          userSelect: "none",
        }}
      >
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          value={displayLabel}
          placeholder="Type or select sharing (e.g. 7)..."
          onChange={(e) => {
            const text = e.target.value;
            setQuery(text);
            if (!isOpen) setIsOpen(true);
            const num = parseInt(text.replace(/\D/g, ""), 10);
            if (num > 0 && num <= 99) {
              onChange(String(num));
            }
          }}
          onFocus={() => {
            if (!isOpen) {
              setIsOpen(true);
              setQuery(String(selectedOpt.capacity || ""));
              setTimeout(() => inputRef.current?.select(), 10);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const num = parseInt(query.replace(/\D/g, ""), 10);
              if (num > 0 && num <= 99) {
                handleSelect(String(num));
                return;
              }
              if (filteredOptions.length > 0) {
                handleSelect(filteredOptions[0].key);
              }
            } else if (e.key === "Escape") {
              setIsOpen(false);
              setQuery("");
            }
          }}
          style={{
            width: "100%",
            border: "none",
            outline: "none",
            background: "transparent",
            color: "var(--cms-text)",
            fontSize,
            fontWeight: 700,
            cursor: "text",
            padding: 0,
            margin: 0,
          }}
        />
        <div
          className="cms-alloc-modal-chevron"
          style={{
            position: "absolute",
            right: 8,
            top: "50%",
            transform: `translateY(-50%) ${isOpen ? "rotate(180deg)" : ""}`,
            transition: "transform 0.15s ease",
            pointerEvents: "none",
            display: "flex",
            alignItems: "center",
          }}
        >
          <ChevronDown size={height <= 34 ? 13 : 14} />
        </div>
      </div>

      {isOpen && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            zIndex: 9999,
            background: "var(--cms-surface, #ffffff)",
            border: "1px solid var(--cms-border, #cbd5e1)",
            borderRadius: 8,
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.18)",
            maxHeight: 220,
            overflowY: "auto",
          }}
        >
          {filteredOptions.length === 0 ? (
            <div
              style={{
                padding: "9px 12px",
                fontSize: 11.5,
                color: "var(--cms-muted)",
                textAlign: "center",
              }}
            >
              No matching sharing options. Type a number like <strong>7</strong> or <strong>10</strong>.
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const isSelected = String(opt.key) === String(selectedOpt.key);
              return (
                <div
                  key={opt.key}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(opt.key);
                  }}
                  style={{
                    padding: "7px 12px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 12,
                    fontWeight: isSelected ? 700 : 600,
                    cursor: "pointer",
                    background: isSelected
                      ? "color-mix(in srgb, var(--cms-primary, #526e34) 12%, transparent)"
                      : "transparent",
                    color: isSelected ? "var(--cms-primary, #526e34)" : "var(--cms-text)",
                    borderBottom: "1px solid var(--cms-border-subtle, rgba(0,0,0,0.04))",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = isSelected
                      ? "color-mix(in srgb, var(--cms-primary, #526e34) 18%, transparent)"
                      : "var(--cms-subtle, #f8fafc)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = isSelected
                      ? "color-mix(in srgb, var(--cms-primary, #526e34) 12%, transparent)"
                      : "transparent";
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 13 }}>{opt.icon}</span>
                    <span>{opt.label}</span>
                    {opt.isCustomInput && (
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: "1px 5px",
                          borderRadius: 4,
                          background: "var(--cms-green-soft, #e8f5e9)",
                          color: "var(--cms-green, #2e7d32)",
                        }}
                      >
                        Custom
                      </span>
                    )}
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "var(--cms-muted, #64748b)",
                    }}
                  >
                    {opt.capacity} Bed{opt.capacity > 1 ? "s" : ""}
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

function RoomModal({
  modal,
  closeModal,
  blocks = [],
  categories = [],
  allCategories = [],
  feeConfigs = [],
  rooms = [],
  beds = [],
  allocations = [],
  handleSaveRoom,
  handleSaveRoomSharingConfig,
  setModal,
  refreshCategories,
  showToast,
}) {
  const isView = modal.mode === "view";
  const [isSubmitting, setIsSubmitting] = useState(false);

  const getConfiguredTariff = (targetHostelId, acTypeVal, capVal) => {
    const cap = Number(capVal) || 1;
    const normAc = String(acTypeVal || "").trim().toLowerCase() === "ac" ? "AC" : "Non-AC";
    const lookupCats = allCategories.length ? allCategories : categories;
    const isCatAc = (c) => {
      const cAc = String(c.acType || "").trim().toLowerCase();
      if (cAc === "ac") return true;
      if (cAc === "non-ac") return false;
      const t = `${c.name || ""} ${c.specification || ""} ${c.type || ""}`;
      return /\bac\b/i.test(t) && !/non[-\s]?ac/i.test(t);
    };
    const matchedCat =
      lookupCats.find((c) => Number(c.capacity) === cap && (isCatAc(c) ? "AC" : "Non-AC") === normAc) ||
      null;
    const info = resolveHostelSharingFee({
      room: { hostelId: targetHostelId, capacity: cap, bedCapacity: cap, acType: normAc, roomTypeId: matchedCat?.id },
      hostelId: targetHostelId,
      roomTypeId: matchedCat?.id || null,
      feeConfigList: feeConfigs,
      categoryList: lookupCats,
      roomList: rooms,
    });
    return info.isFeeConfigured ? `₹${Number(info.monthlyFee || 0).toLocaleString()}/mo` : "";
  };

  const getSharingTitle = (c) => {
    const num = Number(c);
    if (num === 1) return "Single";
    if (num === 2) return "Double";
    if (num === 3) return "Triple";
    if (num === 4) return "4-Sharing";
    if (num === 5) return "5-Sharing";
    if (num === 6) return "6-Sharing";
    return `${num}-Sharing`;
  };

  const detectRoomAc = (r) => {
    if (!r) return true;
    const rAc = String(r.acType || "").trim().toLowerCase();
    if (rAc === "ac") return true;
    if (rAc === "non-ac") return false;
    const rType = String(r.type || "").trim().toLowerCase();
    const rSpec = String(r.roomTypeSpecification || "").trim().toLowerCase();
    if ((rType.includes("ac") || rSpec.includes("ac")) && !rType.includes("non-ac") && !rSpec.includes("non-ac")) return true;
    return false;
  };

  const resolveBestCategory = (catList, acType, cap) => {
    const validCats = (Array.isArray(catList) ? catList : []).filter((c) => !isDeluxeCategory(c));
    const isAc = acType === "AC";
    const isCatAc = (c) => {
      const cType = String(c.type || "").toLowerCase();
      const cAc = String(c.acType || "").toLowerCase();
      const cName = String(c.name || "").toLowerCase();
      const cSpec = String(c.specification || "").toLowerCase();
      if (cAc === "ac") return true;
      if (cAc === "non-ac") return false;
      if ((cType.includes("ac") || cName.includes("ac") || cSpec.includes("ac")) &&
          !cType.includes("non-ac") && !cName.includes("non-ac") && !cSpec.includes("non-ac")) {
        return true;
      }
      return false;
    };

    const exact = validCats.find((c) => isCatAc(c) === isAc && Number(c.capacity) === Number(cap));
    return exact || null;
  };

  // Deduplicated aggregated list of all hostel blocks across blocks prop, rooms, and allocations
  const availableBlocks = useMemo(() => {
    const list = [];
    const seen = new Set();

    const addBlock = (b) => {
      if (!b) return;
      const bId = String(b.id ?? b.hostelId ?? b.code ?? b.name ?? "");
      const bName = String(b.name ?? b.hostelName ?? b.blockName ?? b.code ?? "").trim();
      const bCode = String(b.code ?? b.hostelCode ?? bName).trim().toUpperCase();
      const normKey = (bName || bCode).toLowerCase();
      if (!normKey || seen.has(normKey)) return;
      seen.add(normKey);
      if (bId) seen.add(bId.toLowerCase());

      list.push({
        id: b.id ?? b.hostelId ?? bCode ?? `blk-${list.length + 1}`,
        hostelId: b.hostelId ?? b.id ?? (list.length + 1),
        name: bName || `Hostel Block ${bCode || list.length + 1}`,
        code: bCode || `BLK-${list.length + 1}`,
        floors: Math.max(1, Number(b.floors ?? b.totalFloors ?? 2)),
        type: b.type ?? b.hostelType ?? "Hostel Block",
      });
    };

    (blocks || []).forEach(addBlock);

    (rooms || []).forEach((r) => {
      if (r.blockName || r.block || r.hostelId) {
        addBlock({
          id: r.hostelId || r.block || r.blockName,
          hostelId: r.hostelId,
          name: r.blockName || r.block,
          code: r.block || r.blockName,
          floors: 3,
          type: "Hostel Block",
        });
      }
    });

    (allocations || []).forEach((a) => {
      if (a.blockName || a.block || a.hostelId) {
        addBlock({
          id: a.hostelId || a.block || a.blockName,
          hostelId: a.hostelId,
          name: a.blockName || a.block,
          code: a.block || a.blockName,
          floors: 3,
          type: "Hostel Block",
        });
      }
    });



    return list;
  }, [blocks, rooms, allocations]);

  const [form, setForm] = useState(() => {
    if (modal.data) {
      const foundBlock = availableBlocks.find(
        (b) => String(b.id) === String(modal.data.hostelId) || b.code === modal.data.block || b.name === modal.data.block
      );
      const isAc = detectRoomAc(modal.data);
      const cap = Number(modal.data.capacity || modal.data.bedCapacity || 2);
      const acStr = isAc ? "AC" : "Non-AC";
      const matchedCat = resolveBestCategory(categories, acStr, cap);
      const targetHostelId = foundBlock ? foundBlock.id : (modal.data.hostelId || availableBlocks[0]?.id || "");
      const configuredFee = getConfiguredTariff(targetHostelId, acStr, cap);
      const existingFee = modal.data.fee && !["-", "—", "0", "Fee Not Configured"].includes(String(modal.data.fee).trim()) ? modal.data.fee : "";

      return {
        ...modal.data,
        block: foundBlock ? String(foundBlock.id) : (modal.data.block || (availableBlocks[0]?.id ? String(availableBlocks[0].id) : "")),
        hostelId: targetHostelId,
        blockName: foundBlock ? foundBlock.name : (modal.data.blockName || modal.data.block || availableBlocks[0]?.name || ""),
        acType: acStr,
        capacity: cap,
        roomTypeId: matchedCat ? matchedCat.id : (modal.data.roomTypeId || categories[0]?.id || ""),
        type: `${acStr} ${getSharingTitle(cap)} Room`,
        fee: configuredFee || existingFee,
        floor: modal.data.floor || "Ground Floor",
        roomNo: String(modal.data.roomNo || modal.data.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim(),
        status: modal.data.status || "Active",
      };
    }
    const firstBlock = availableBlocks[0];
    const initialAc = "AC";
    const initialCap = 2;
    const matchedCat = resolveBestCategory(categories, initialAc, initialCap);
    return {
      roomNo: "",
      block: firstBlock ? String(firstBlock.id) : "",
      hostelId: firstBlock ? firstBlock.id : "",
      blockName: firstBlock ? firstBlock.name : "",
      floor: "Ground Floor",
      acType: initialAc,
      capacity: initialCap,
      roomTypeId: matchedCat ? matchedCat.id : (categories[0]?.id || ""),
      type: `${initialAc} ${getSharingTitle(initialCap)} Room`,
      fee: getConfiguredTariff(firstBlock?.id, initialAc, initialCap),
      status: "Active",
    };
  });

  // Selected block to compute floors and inventory
  const selectedBlock = useMemo(() => {
    return availableBlocks.find(
      (b) => String(b.id) === String(form.block) || b.code === form.block || b.name === form.block
    ) || availableBlocks[0];
  }, [availableBlocks, form.block]);

  // Keep form.block in sync if empty or when availableBlocks loads
  useEffect(() => {
    if ((!form.block || !availableBlocks.some((b) => String(b.id) === String(form.block))) && selectedBlock) {
      setForm((prev) => ({
        ...prev,
        block: String(selectedBlock.id),
        hostelId: selectedBlock.id,
        blockName: selectedBlock.name,
      }));
    }
  }, [selectedBlock, form.block, availableBlocks]);

  // Dynamic floor list for selected block
  const floorList = useMemo(() => {
    const set = new Set();
    if (selectedBlock) {
      const count = Math.max(1, Number(selectedBlock.floors || 2));
      for (let i = 0; i < count; i++) {
        set.add(i === 0 ? "Ground Floor" : i === 1 ? "1st Floor" : i === 2 ? "2nd Floor" : i === 3 ? "3rd Floor" : `${i}th Floor`);
      }
    } else {
      ["Ground Floor", "1st Floor", "2nd Floor", "3rd Floor"].forEach((f) => set.add(f));
    }
    if (form.floor) {
      set.add(normalizeFloorName(form.floor));
    }
    return sortFloorLabels(Array.from(set));
  }, [selectedBlock, form.floor]);

  // Floor matching helper
  const isFloorMatch = (roomFloor, targetFloor) => {
    if (!roomFloor || !targetFloor) return false;
    const rLower = String(roomFloor).toLowerCase().trim();
    const tLower = String(targetFloor).toLowerCase().trim();
    if (rLower === tLower) return true;
    if (rLower.includes("ground") && tLower.includes("ground")) return true;
    const rDigit = rLower.match(/\d+/)?.[0];
    const tDigit = tLower.match(/\d+/)?.[0];
    if (rDigit && tDigit) return rDigit === tDigit;
    return rLower.includes(tLower) || tLower.includes(rLower);
  };

  // Rooms and Beds in this block
  const blockRooms = useMemo(() => {
    if (!selectedBlock) return [];
    const bId = String(selectedBlock.id);
    const bCode = String(selectedBlock.code || "").trim().toLowerCase();
    const bName = String(selectedBlock.name || "").trim().toLowerCase();
    return rooms.filter((r) => {
      if (String(r.hostelId) === bId) return true;
      if (bCode && String(r.block).trim().toLowerCase() === bCode) return true;
      if (bName && String(r.blockName).trim().toLowerCase() === bName) return true;
      return false;
    });
  }, [rooms, selectedBlock]);

  const blockBeds = useMemo(() => {
    const rIds = new Set(blockRooms.map((r) => Number(r.id)).filter(Boolean));
    return beds.filter((b) => rIds.has(Number(b.roomId)));
  }, [beds, blockRooms]);

  // Existing rooms on the selected floor
  const floorExistingRooms = useMemo(() => {
    if (!form.floor) return [];
    return blockRooms.filter((r) => isFloorMatch(r.floor, form.floor));
  }, [blockRooms, form.floor]);

  // Parse room numbers helper
  const parseRoomNumbers = (inputStr) => {
    if (!inputStr) return [];
    const parts = String(inputStr).split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
    const result = [];
    for (const part of parts) {
      const clean = part.replace(/^Room\s*#?\s*/i, "").trim();
      const rangeMatch = clean.match(/^(\d+)\s*-\s*(\d+)$/);
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10);
        const end = parseInt(rangeMatch[2], 10);
        const minVal = Math.min(start, end);
        const maxVal = Math.max(start, end);
        const padLen = rangeMatch[1].length;
        for (let num = minVal; num <= maxVal && (num - minVal) < 50; num++) {
          result.push(String(num).padStart(padLen, "0"));
        }
      } else if (clean) {
        result.push(clean);
      }
    }
    return [...new Set(result)];
  };

  const parsedRooms = useMemo(() => parseRoomNumbers(form.roomNo), [form.roomNo]);

  // All configurable rooms for this floor (parsed from input + existing on this floor)
  const floorConfigurableRooms = useMemo(() => {
    const list = [];
    const seen = new Set();

    // 1. First add rooms from input field
    parsedRooms.forEach((rNum) => {
      const cleanNum = String(rNum).replace(/^Room\s*#?\s*/i, "").trim();
      const existingMatch = floorExistingRooms.find((er) => {
        const erClean = String(er.roomNo || er.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim().toLowerCase();
        return erClean === cleanNum.toLowerCase() || parseInt(erClean, 10) === parseInt(cleanNum, 10);
      });
      seen.add(cleanNum.toLowerCase());
      list.push({
        roomNumber: cleanNum,
        isExisting: !!existingMatch,
        existingId: existingMatch?.id || null,
        initialAc: existingMatch ? (existingMatch.acType || (String(existingMatch.type || "").toLowerCase().includes("non-ac") ? "Non-AC" : "AC")) : (form.acType || "Non-AC"),
      });
    });

    // 2. Then add existing rooms on this floor that were not in parsedRooms
    floorExistingRooms.forEach((er) => {
      const erClean = String(er.roomNo || er.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim();
      if (!seen.has(erClean.toLowerCase())) {
        seen.add(erClean.toLowerCase());
        list.push({
          roomNumber: erClean,
          isExisting: true,
          existingId: er.id,
          initialAc: er.acType || (String(er.type || "").toLowerCase().includes("non-ac") ? "Non-AC" : "AC"),
        });
      }
    });

    return list;
  }, [parsedRooms, floorExistingRooms, form.acType]);

  // Per-room AC / Non-AC, Bed Capacity, and Category mapping state for rooms on this floor
  const [roomAcMap, setRoomAcMap] = useState({});
  const [roomCapMap, setRoomCapMap] = useState({});
  const [roomCatMap, setRoomCatMap] = useState({});
  const [selectedTargetRoom, setSelectedTargetRoom] = useState("");

  const getRoomAc = (rNum) => {
    if (!rNum) return form.acType || "Non-AC";
    if (roomAcMap[rNum]) return roomAcMap[rNum];
    const er = floorExistingRooms.find((r) => {
      const erClean = String(r.roomNo || r.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim().toLowerCase();
      return erClean === String(rNum).toLowerCase() || parseInt(erClean, 10) === parseInt(String(rNum), 10);
    });
    if (er) {
      return er.acType || (String(er.type || "").toLowerCase().includes("non-ac") ? "Non-AC" : "AC");
    }
    return form.acType || "Non-AC";
  };

  const getRoomCap = (rNum) => {
    if (!rNum) return Number(form.capacity || 2);
    if (roomCapMap[rNum] !== undefined) return Number(roomCapMap[rNum]);
    const er = floorExistingRooms.find((r) => {
      const erClean = String(r.roomNo || r.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim().toLowerCase();
      return erClean === String(rNum).toLowerCase() || parseInt(erClean, 10) === parseInt(String(rNum), 10);
    });
    if (er) {
      return Number(er.capacity || er.bedCapacity || form.capacity || 2);
    }
    return Number(form.capacity || 2);
  };

  const getRoomCat = (rNum) => {
    if (!rNum) return form.roomTypeId;
    if (roomCatMap[rNum] !== undefined) return roomCatMap[rNum];
    const er = floorExistingRooms.find((r) => {
      const erClean = String(r.roomNo || r.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim().toLowerCase();
      return erClean === String(rNum).toLowerCase() || parseInt(erClean, 10) === parseInt(String(rNum), 10);
    });
    if (er && er.roomTypeId) return er.roomTypeId;
    return form.roomTypeId;
  };

  const handleToggleRoomAc = (rNum, specificAc) => {
    setRoomAcMap((prev) => ({
      ...prev,
      [rNum]: specificAc,
    }));
    const curCap = getRoomCap(rNum);
    const matched = resolveBestCategory(categories, specificAc, curCap);
    if (matched) {
      setRoomCatMap((prev) => ({
        ...prev,
        [rNum]: matched.id,
      }));
    }
    if (selectedTargetRoom === rNum) {
      setForm((prev) => ({
        ...prev,
        acType: specificAc,
        roomTypeId: matched ? matched.id : prev.roomTypeId,
        type: `${specificAc} ${getSharingTitle(curCap)} Room`,
        fee: getConfiguredTariff(selectedBlock?.id || prev.hostelId, specificAc, curCap),
      }));
    }
  };

  const handleToggleRoomCap = (rNum, specificCap) => {
    const numCap = Number(specificCap);
    setRoomCapMap((prev) => ({
      ...prev,
      [rNum]: numCap,
    }));
    const curAc = getRoomAc(rNum);
    const matched = resolveBestCategory(categories, curAc, numCap);
    if (matched) {
      setRoomCatMap((prev) => ({
        ...prev,
        [rNum]: matched.id,
      }));
    }
    if (selectedTargetRoom === rNum) {
      setForm((prev) => ({
        ...prev,
        capacity: numCap,
        roomTypeId: matched ? matched.id : prev.roomTypeId,
        type: `${curAc} ${getSharingTitle(numCap)} Room`,
        fee: getConfiguredTariff(selectedBlock?.id || prev.hostelId, curAc, numCap),
      }));
    }
  };

  const setAllRoomsAc = (specificAc) => {
    const next = {};
    floorConfigurableRooms.forEach((r) => {
      next[r.roomNumber] = specificAc;
    });
    parsedRooms.forEach((r) => {
      next[r] = specificAc;
    });
    setRoomAcMap(next);
    setForm((prev) => ({
      ...prev,
      acType: specificAc,
      type: `${specificAc} ${getSharingTitle(prev.capacity)} Room`,
      fee: getConfiguredTariff(selectedBlock?.id || prev.hostelId, specificAc, prev.capacity),
    }));
  };

  const setAllRoomsCap = (specificCap) => {
    const numCap = Number(specificCap);
    const nextCap = {};
    const nextCat = {};
    floorConfigurableRooms.forEach((r) => {
      nextCap[r.roomNumber] = numCap;
      const ac = getRoomAc(r.roomNumber);
      const matched = resolveBestCategory(categories, ac, numCap);
      if (matched) nextCat[r.roomNumber] = matched.id;
    });
    parsedRooms.forEach((r) => {
      nextCap[r] = numCap;
      const ac = getRoomAc(r);
      const matched = resolveBestCategory(categories, ac, numCap);
      if (matched) nextCat[r] = matched.id;
    });
    setRoomCapMap(nextCap);
    setRoomCatMap(nextCat);
    setForm((prev) => ({
      ...prev,
      capacity: numCap,
      type: `${prev.acType} ${getSharingTitle(numCap)} Room`,
      fee: getConfiguredTariff(selectedBlock?.id || prev.hostelId, prev.acType, numCap),
    }));
  };

  const handleSelectRoomCategory = (rNum, catObj) => {
    if (!catObj) return;
    const catIsAc = (catObj.acType === "AC") ||
      ((catObj.name?.includes("AC") || catObj.specification?.includes("AC")) &&
       !catObj.name?.includes("Non-AC") && !catObj.specification?.includes("Non-AC"));
    const catAcStr = catIsAc ? "AC" : "Non-AC";
    const catCap = Number(catObj.capacity || 2);

    if (!rNum || rNum === "__ALL__") {
      const nextAc = {};
      const nextCap = {};
      const nextCat = {};
      floorConfigurableRooms.forEach((r) => {
        nextAc[r.roomNumber] = catAcStr;
        nextCap[r.roomNumber] = catCap;
        nextCat[r.roomNumber] = catObj.id;
      });
      parsedRooms.forEach((r) => {
        nextAc[r] = catAcStr;
        nextCap[r] = catCap;
        nextCat[r] = catObj.id;
      });
      setRoomAcMap(nextAc);
      setRoomCapMap(nextCap);
      setRoomCatMap(nextCat);
      setForm((prev) => {
        const dbTariff = getConfiguredTariff(selectedBlock?.id || prev.hostelId, catAcStr, catCap);
        const catFee = catObj.fee && catObj.fee !== "—" && catObj.fee !== "0" ? catObj.fee : "";
        return {
          ...prev,
          acType: catAcStr,
          capacity: catCap,
          roomTypeId: catObj.id,
          type: catObj.name || `${catAcStr} ${getSharingTitle(catCap)} Room`,
          fee: dbTariff || catFee,
        };
      });
    } else {
      setRoomAcMap((prev) => ({ ...prev, [rNum]: catAcStr }));
      setRoomCapMap((prev) => ({ ...prev, [rNum]: catCap }));
      setRoomCatMap((prev) => ({ ...prev, [rNum]: catObj.id }));
      if (selectedTargetRoom === rNum) {
        setForm((prev) => {
          const dbTariff = getConfiguredTariff(selectedBlock?.id || prev.hostelId, catAcStr, catCap);
          const catFee = catObj.fee && catObj.fee !== "—" && catObj.fee !== "0" ? catObj.fee : "";
          return {
            ...prev,
            acType: catAcStr,
            capacity: catCap,
            roomTypeId: catObj.id,
            type: catObj.name || `${catAcStr} ${getSharingTitle(catCap)} Room`,
            fee: dbTariff || catFee,
          };
        });
      }
    }
  };

  // Handle classification toggle (AC vs Non-AC) and sharing capacity (1 to 6 beds)
  const handleClassificationChange = (newAcType, newCap) => {
    const chosenAc = newAcType || form.acType || "AC";
    const chosenCap = Number(newCap || form.capacity || 2);
    const matchedCat = resolveBestCategory(categories, chosenAc, chosenCap);
    const configuredFee = getConfiguredTariff(selectedBlock?.id || form.hostelId, chosenAc, chosenCap);

    setForm((prev) => ({
      ...prev,
      acType: chosenAc,
      capacity: chosenCap,
      roomTypeId: matchedCat ? matchedCat.id : prev.roomTypeId,
      type: `${chosenAc} ${getSharingTitle(chosenCap)} Room`,
      fee: configuredFee,
    }));

    if (selectedTargetRoom && selectedTargetRoom !== "__ALL__") {
      if (newAcType) handleToggleRoomAc(selectedTargetRoom, newAcType);
      if (newCap) handleToggleRoomCap(selectedTargetRoom, newCap);
    } else {
      if (newAcType) setAllRoomsAc(newAcType);
      if (newCap) setAllRoomsCap(newCap);
    }
  };

  // Check if room numbers already exist in selected block (only warn if on DIFFERENT floor)
  const duplicateWarning = useMemo(() => {
    if (isView || !form.roomNo || !selectedBlock) return null;
    const targetBlockId = String(selectedBlock.id);
    for (const rNum of parsedRooms) {
      const cleanTarget = String(rNum).toLowerCase();
      const numTarget = parseInt(cleanTarget, 10);
      const dup = rooms.find((r) => {
        if (modal.mode === "edit" && String(r.id) === String(modal.data?.id)) return false;
        const matchesBlock =
          String(r.hostelId) === targetBlockId ||
          (selectedBlock?.code && String(r.block).trim().toLowerCase() === String(selectedBlock.code).trim().toLowerCase()) ||
          (selectedBlock?.name && String(r.blockName).trim().toLowerCase() === String(selectedBlock.name).trim().toLowerCase());
        if (!matchesBlock) return false;
        const rClean = String(r.roomNo || r.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim().toLowerCase();
        const rNumParsed = parseInt(rClean, 10);
        return rClean === cleanTarget || (!isNaN(numTarget) && !isNaN(rNumParsed) && numTarget === rNumParsed);
      });
      if (dup) {
        if (dup.floor && form.floor && !isFloorMatch(dup.floor, form.floor)) {
          return `Room #${rNum} already exists on ${dup.floor} in this block.`;
        }
        return null;
      }
    }
    return null;
  }, [isView, form.roomNo, parsedRooms, selectedBlock, rooms, modal.mode, modal.data, form.floor]);

  const existingSameFloorRooms = useMemo(() => {
    return parsedRooms.filter((rNum) => {
      const cleanTarget = String(rNum).toLowerCase();
      const numTarget = parseInt(cleanTarget, 10);
      return floorExistingRooms.some((r) => {
        const rClean = String(r.roomNo || r.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim().toLowerCase();
        const rParsed = parseInt(rClean, 10);
        return rClean === cleanTarget || (!isNaN(numTarget) && !isNaN(rParsed) && numTarget === rParsed);
      });
    });
  }, [parsedRooms, floorExistingRooms]);

  // Suggested room presets based on selected floor
  const floorPresets = useMemo(() => {
    const fLower = String(form.floor || "").toLowerCase();
    if (fLower.includes("ground") || fLower.includes("0")) {
      return [
        { label: "+ Range 001–005 (5 Rooms)", value: "001-005" },
        { label: "+ Range 001–010 (10 Rooms)", value: "001-010" },
        { label: "+ Single 001", value: "001" },
      ];
    }
    const digit = fLower.match(/\d+/)?.[0] || "1";
    return [
      { label: `+ Range ${digit}01–${digit}05 (5 Rooms)`, value: `${digit}01-${digit}05` },
      { label: `+ Range ${digit}01–${digit}10 (10 Rooms)`, value: `${digit}01-${digit}10` },
      { label: `+ Single ${digit}01`, value: `${digit}01` },
    ];
  }, [form.floor]);

  // Bulk Multi-Floor Configuration State
  const CATEGORY_PRESETS = [
    { key: "single", name: "Single Bed (1-Share)", capacity: 1, icon: "🛏️" },
    { key: "double", name: "2-Share (Double)", capacity: 2, icon: "🛏️🛏️" },
    { key: "triple", name: "3-Share (Triple)", capacity: 3, icon: "🛏️🛏️🛏️" },
    { key: "four", name: "4-Share (Four)", capacity: 4, icon: "🛏️x4" },
    { key: "five", name: "5-Share (Five)", capacity: 5, icon: "🛏️x5" },
    { key: "six", name: "6-Share (Six)", capacity: 6, icon: "🛏️x6" },
  ];

  const initFloorConfigs = (block) => {
    let numFloors = Math.max(1, Number(block?.floors || block?.totalFloors || block?.floorCount || block?.noOfFloors || 2));
    if (block && Array.isArray(rooms)) {
      const bId = String(block.id);
      const bCode = String(block.code || "").toLowerCase();
      const bName = String(block.name || block.hostelName || "").toLowerCase();
      rooms.forEach((r) => {
        if (
          String(r.hostelId) === bId ||
          String(r.block || "").toLowerCase() === bCode ||
          String(r.blockName || "").toLowerCase() === bName ||
          String(r.hostelName || "").toLowerCase() === bName
        ) {
          if (r.floorLevel !== undefined && r.floorLevel !== null && !isNaN(r.floorLevel)) {
            numFloors = Math.max(numFloors, Number(r.floorLevel) + 1);
          }
          const digit = String(r.floor || "").match(/\d+/)?.[0];
          if (digit) numFloors = Math.max(numFloors, parseInt(digit, 10) + 1);
        }
      });
    }
    return Array.from({ length: numFloors }, (_, i) => ({
      floorIndex: i,
      floorLabel: i === 0 ? "Ground Floor" : i === 1 ? "1st Floor" : i === 2 ? "2nd Floor" : i === 3 ? "3rd Floor" : `${i}th Floor`,
      categoryAllocations: [],
      singleSharingAc: 0,
      singleSharingNonAc: 0,
      doubleSharingAc: 0,
      doubleSharingNonAc: 0,
      tripleSharingAc: 0,
      tripleSharingNonAc: 0,
      fourSharingAc: 0,
      fourSharingNonAc: 0,
      fiveSharingAc: 0,
      fiveSharingNonAc: 0,
      sixSharingAc: 0,
      sixSharingNonAc: 0,
      roomOverrides: {},
      customAllocations: [],
    }));
  };

  const [floorConfigs, setFloorConfigs] = useState(() => initFloorConfigs(selectedBlock));
  const [activeFloorView, setActiveFloorView] = useState("all");

  // Dropdown allocation control strip state ("drop pettu")
  const [targetFloorChoice, setTargetFloorChoice] = useState("0");
  const [selectedSharingKey, setSelectedSharingKey] = useState("1");
  const [selectedAcType, setSelectedAcType] = useState("AC");
  const [selectedRoomCount, setSelectedRoomCount] = useState(2);
  const [selectedTariff, setSelectedTariff] = useState(() => getConfiguredTariff(selectedBlock?.id, "AC", 1));
  const [selectedStatus, setSelectedStatus] = useState("Active");

  // Per-floor inline selection state ("ee floorki aa floor select chesukunela kavali")
  const [floorAddState, setFloorAddState] = useState({});

  const getChosenOption = (rawKey) => {
    const keyStr = String(rawKey || "1");
    const num = parseInt(keyStr.replace(/\D/g, ""), 10) || 1;
    const found = sharingOptions.find((o) => String(o.key) === keyStr || Number(o.capacity) === num);
    if (found) return found;
    return formatSharingOption(num);
  };

  const formatSharingOption = (cap) => {
    const num = Math.max(1, parseInt(cap, 10) || 1);
    let icon = "🛏️";
    if (num === 2) icon = "🛏️🛏️";
    else if (num === 3) icon = "🛏️🛏️🛏️";
    else if (num >= 4) icon = `🛏️x${num}`;
    return {
      key: String(num),
      label: `${num}-Share`,
      capacity: num,
      icon,
    };
  };

  const sharingOptions = useMemo(() => {
    const list = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(formatSharingOption);
    const used = new Set();
    (floorConfigs || []).forEach((fc) => {
      (fc.categoryAllocations || []).forEach((a) => {
        if (a.capacity) used.add(Number(a.capacity));
      });
    });
    if (selectedSharingKey) {
      const p = parseInt(selectedSharingKey, 10);
      if (p) used.add(p);
    }
    Object.values(floorAddState || {}).forEach((cfg) => {
      if (cfg?.sharingKey) {
        const p = parseInt(cfg.sharingKey, 10);
        if (p) used.add(p);
      }
    });
    used.forEach((cap) => {
      if (cap > 0 && !list.some((item) => item.capacity === cap)) {
        list.push(formatSharingOption(cap));
      }
    });
    return list.sort((a, b) => a.capacity - b.capacity);
  }, [floorConfigs, selectedSharingKey, floorAddState]);

  const getFloorAddConfig = (floorIndex) => {
    const cur = floorAddState[floorIndex];
    if (cur) return cur;
    const defaultTariff = getConfiguredTariff(selectedBlock?.id, "AC", 1);
    return {
      sharingKey: "1",
      acType: "AC",
      roomCount: 2,
      tariff: defaultTariff,
      status: "Active",
    };
  };

  const setFloorAddConfig = (floorIndex, updates) => {
    setFloorAddState((prev) => ({
      ...prev,
      [floorIndex]: {
        ...(prev[floorIndex] || { sharingKey: "1", acType: "AC", roomCount: 2, tariff: getConfiguredTariff(selectedBlock?.id, "AC", 1), status: "Active" }),
        ...updates,
      },
    }));
  };

  const handleTopSharingChange = (newKey) => {
    const num = parseInt(String(newKey).replace(/\D/g, ""), 10) || 1;
    const cleanKey = String(num);
    setSelectedSharingKey(cleanKey);
    const chosen = getChosenOption(cleanKey);
    const cap = Number(chosen.capacity || num);
    setSelectedTariff(getConfiguredTariff(selectedBlock?.id, selectedAcType, cap));
  };

  const handleTopAcChange = (newAc) => {
    setSelectedAcType(newAc);
    const chosen = getChosenOption(selectedSharingKey);
    const cap = Number(chosen.capacity || 1);
    setSelectedTariff(getConfiguredTariff(selectedBlock?.id, newAc, cap));
  };

  const handleFloorSharingChange = (floorIndex, newKey) => {
    const num = parseInt(String(newKey).replace(/\D/g, ""), 10) || 1;
    const cleanKey = String(num);
    const chosen = getChosenOption(cleanKey);
    const curCfg = getFloorAddConfig(floorIndex);
    const cap = Number(chosen.capacity || num);
    const newTariff = getConfiguredTariff(selectedBlock?.id, curCfg.acType, cap);
    setFloorAddConfig(floorIndex, { sharingKey: cleanKey, tariff: newTariff });
  };

  const handleFloorAcChange = (floorIndex, newAc) => {
    const curCfg = getFloorAddConfig(floorIndex);
    const chosen = sharingOptions.find((o) => o.key === curCfg.sharingKey) || sharingOptions[0];
    const cap = Number(chosen.capacity || 1);
    const newTariff = getConfiguredTariff(selectedBlock?.id, newAc, cap);
    setFloorAddConfig(floorIndex, { acType: newAc, tariff: newTariff });
  };

  // Keep floorConfigs synced if selectedBlock changes
  const prevSelectedBlockIdRef = useRef(selectedBlock?.id);
  useEffect(() => {
    if (selectedBlock && selectedBlock.id !== prevSelectedBlockIdRef.current) {
      prevSelectedBlockIdRef.current = selectedBlock.id;
      setFloorConfigs(initFloorConfigs(selectedBlock));
      setActiveFloorView("all");
      setTargetFloorChoice("0");
      const cap = parseInt(String(selectedSharingKey || "1").replace(/\D/g, ""), 10) || 1;
      setSelectedTariff(getConfiguredTariff(selectedBlock.id, selectedAcType, cap));
    }
  }, [selectedBlock]);

  // When active floor view changes, sync target floor choice if a single floor is active
  useEffect(() => {
    if (activeFloorView !== "all") {
      setTargetFloorChoice(String(activeFloorView));
    }
  }, [activeFloorView]);

  const handleAddRoomsDirect = (floorIndices, chosenOption, acType, roomsCount, customTariff, customStatus) => {
    const targetFloors = Array.isArray(floorIndices) ? floorIndices : [Number(floorIndices)];
    const count = Math.max(1, Number(roomsCount) || 1);
    const numCap = parseInt(String(chosenOption?.capacity || chosenOption?.key || chosenOption || 1).replace(/\D/g, ""), 10) || 1;
    const validChosen = (chosenOption && chosenOption.capacity) ? chosenOption : formatSharingOption(numCap);
    const cap = Number(validChosen.capacity || numCap);
    const defaultFee = getConfiguredTariff(selectedBlock?.id, acType, cap);
    const finalTariff = customTariff || defaultFee;
    const finalStatus = customStatus || "Active";

    setFloorConfigs((prev) =>
      prev.map((fc) => {
        if (!targetFloors.includes(fc.floorIndex)) return fc;
        const currentAllocs = getFloorCategories(fc);
        const newAlloc = {
          id: `alloc-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          categoryKey: String(cap),
          name: `${cap}-Share`,
          capacity: cap,
          acType: acType,
          rooms: count,
          tariff: finalTariff,
          status: finalStatus,
          icon: cap === 1 ? "🛏️" : cap === 2 ? "🛏️🛏️" : cap === 3 ? "🛏️🛏️🛏️" : `🛏️x${cap}`,
          floorIndex: fc.floorIndex,
        };
        const nextAllocs = [...currentAllocs, newAlloc];
        return {
          ...fc,
          categoryAllocations: nextAllocs,
          ...syncFloorFieldsFromAllocs(nextAllocs),
          roomOverrides: {},
        };
      })
    );

    if (targetFloors.length === 1) {
      const fName = floorConfigs.find((f) => f.floorIndex === targetFloors[0])?.floorLabel || `Floor ${targetFloors[0]}`;
      showToast(`Added ${count} ${validChosen.label} (${acType}) room${count > 1 ? "s" : ""} to ${fName}!`, "success");
    } else {
      showToast(`Added ${count} ${validChosen.label} (${acType}) room${count > 1 ? "s" : ""} across all ${targetFloors.length} floors!`, "success");
    }
  };

  const handleAddRoomsToFloor = () => {
    const chosenOption = getChosenOption(selectedSharingKey);
    const targetFloors = targetFloorChoice === "all"
      ? floorConfigs.map((fc) => fc.floorIndex)
      : [Number(targetFloorChoice)];
    handleAddRoomsDirect(targetFloors, chosenOption, selectedAcType, selectedRoomCount, selectedTariff, selectedStatus);
  };

  const getFloorCategories = (fc) => {
    if (Array.isArray(fc.categoryAllocations) && fc.categoryAllocations.length > 0) {
      return fc.categoryAllocations;
    }
    const cats = [];
    if (fc.singleSharingAc > 0) cats.push({ id: `fc-${fc.floorIndex}-s-ac`, categoryKey: "single", name: "Single Bed (1-Share)", capacity: 1, acType: "AC", rooms: fc.singleSharingAc, icon: "🛏️" });
    if (fc.singleSharingNonAc > 0) cats.push({ id: `fc-${fc.floorIndex}-s-nonac`, categoryKey: "single", name: "Single Bed (1-Share)", capacity: 1, acType: "Non-AC", rooms: fc.singleSharingNonAc, icon: "🛏️" });
    if (fc.doubleSharingAc > 0) cats.push({ id: `fc-${fc.floorIndex}-d-ac`, categoryKey: "double", name: "2-Share (Double)", capacity: 2, acType: "AC", rooms: fc.doubleSharingAc, icon: "🛏️🛏️" });
    if (fc.doubleSharingNonAc > 0) cats.push({ id: `fc-${fc.floorIndex}-d-nonac`, categoryKey: "double", name: "2-Share (Double)", capacity: 2, acType: "Non-AC", rooms: fc.doubleSharingNonAc, icon: "🛏️🛏️" });
    if (fc.tripleSharingAc > 0) cats.push({ id: `fc-${fc.floorIndex}-t-ac`, categoryKey: "triple", name: "3-Share (Triple)", capacity: 3, acType: "AC", rooms: fc.tripleSharingAc, icon: "🛏️🛏️🛏️" });
    if (fc.tripleSharingNonAc > 0) cats.push({ id: `fc-${fc.floorIndex}-t-nonac`, categoryKey: "triple", name: "3-Share (Triple)", capacity: 3, acType: "Non-AC", rooms: fc.tripleSharingNonAc, icon: "🛏️🛏️🛏️" });
    if (fc.fourSharingAc > 0) cats.push({ id: `fc-${fc.floorIndex}-f-ac`, categoryKey: "four", name: "4-Share (Four)", capacity: 4, acType: "AC", rooms: fc.fourSharingAc, icon: "🛏️x4" });
    if (fc.fourSharingNonAc > 0) cats.push({ id: `fc-${fc.floorIndex}-f-nonac`, categoryKey: "four", name: "4-Share (Four)", capacity: 4, acType: "Non-AC", rooms: fc.fourSharingNonAc, icon: "🛏️x4" });
    if (fc.fiveSharingAc > 0) cats.push({ id: `fc-${fc.floorIndex}-five-ac`, categoryKey: "five", name: "5-Share (Five)", capacity: 5, acType: "AC", rooms: fc.fiveSharingAc, icon: "🛏️x5" });
    if (fc.fiveSharingNonAc > 0) cats.push({ id: `fc-${fc.floorIndex}-five-nonac`, categoryKey: "five", name: "5-Share (Five)", capacity: 5, acType: "Non-AC", rooms: fc.fiveSharingNonAc, icon: "🛏️x5" });
    if (fc.sixSharingAc > 0) cats.push({ id: `fc-${fc.floorIndex}-six-ac`, categoryKey: "six", name: "6-Share (Six)", capacity: 6, acType: "AC", rooms: fc.sixSharingAc, icon: "🛏️x6" });
    if (fc.sixSharingNonAc > 0) cats.push({ id: `fc-${fc.floorIndex}-six-nonac`, categoryKey: "six", name: "6-Share (Six)", capacity: 6, acType: "Non-AC", rooms: fc.sixSharingNonAc, icon: "🛏️x6" });
    if (Array.isArray(fc.customAllocations)) {
      fc.customAllocations.forEach((ca, idx) => {
        cats.push({ id: `fc-${fc.floorIndex}-ca-${idx}`, categoryKey: "custom", name: ca.name || "Custom", capacity: ca.beds || 1, acType: ca.ac || "AC", rooms: ca.rooms || 0, icon: "🛏️" });
      });
    }
    return cats;
  };

  const syncFloorFieldsFromAllocs = (allocs) => {
    let sAc = 0, sNonAc = 0, dAc = 0, dNonAc = 0, tAc = 0, tNonAc = 0, fAc = 0, fNonAc = 0, fiveAc = 0, fiveNonAc = 0, sixAc = 0, sixNonAc = 0;
    const custom = [];
    (allocs || []).forEach((a) => {
      const cnt = Number(a.rooms) || 0;
      const isAc = a.acType === "AC";
      const cap = Number(a.capacity) || 1;
      if (cap === 1) { if (isAc) sAc += cnt; else sNonAc += cnt; }
      else if (cap === 2) { if (isAc) dAc += cnt; else dNonAc += cnt; }
      else if (cap === 3) { if (isAc) tAc += cnt; else tNonAc += cnt; }
      else if (cap === 4) { if (isAc) fAc += cnt; else fNonAc += cnt; }
      else if (cap === 5) { if (isAc) fiveAc += cnt; else fiveNonAc += cnt; }
      else if (cap === 6) { if (isAc) sixAc += cnt; else sixNonAc += cnt; }
      else { custom.push({ name: a.name, beds: cap, rooms: cnt, ac: a.acType }); }
    });
    return {
      singleSharingAc: sAc,
      singleSharingNonAc: sNonAc,
      doubleSharingAc: dAc,
      doubleSharingNonAc: dNonAc,
      tripleSharingAc: tAc,
      tripleSharingNonAc: tNonAc,
      fourSharingAc: fAc,
      fourSharingNonAc: fNonAc,
      fiveSharingAc: fiveAc,
      fiveSharingNonAc: fiveNonAc,
      sixSharingAc: sixAc,
      sixSharingNonAc: sixNonAc,
      customAllocations: custom,
    };
  };

  const addFloorCategory = (floorIndex, preset, defaultAc = "AC", defaultRooms = 2) => {
    setFloorConfigs((prev) =>
      prev.map((fc) => {
        if (fc.floorIndex !== floorIndex) return fc;
        const currentAllocs = getFloorCategories(fc);
        const newAlloc = {
          id: `alloc-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          categoryKey: preset.key || "custom",
          name: preset.name,
          capacity: Number(preset.capacity || 2),
          acType: defaultAc,
          rooms: defaultRooms,
          icon: preset.icon || "🛏️",
        };
        const nextAllocs = [...currentAllocs, newAlloc];
        return {
          ...fc,
          categoryAllocations: nextAllocs,
          ...syncFloorFieldsFromAllocs(nextAllocs),
          roomOverrides: {},
        };
      })
    );
  };

  const updateFloorCategory = (floorIndex, allocId, updates) => {
    setFloorConfigs((prev) =>
      prev.map((fc) => {
        if (fc.floorIndex !== floorIndex) return fc;
        const currentAllocs = getFloorCategories(fc);
        const nextAllocs = currentAllocs.map((a) => {
          if (a.id !== allocId) return a;
          const merged = { ...a, ...updates };
          if (updates.capacity !== undefined) {
            const cap = Number(updates.capacity) || 1;
            merged.icon = cap === 1 ? "🛏️" : cap === 2 ? "🛏️🛏️" : cap === 3 ? "🛏️🛏️🛏️" : `🛏️x${cap}`;
            const opt = sharingOptions.find((o) => Number(o.capacity) === cap);
            merged.name = opt ? opt.label : `${cap}-Share`;
            merged.capacity = cap;
          }
          if ((updates.capacity !== undefined || updates.acType !== undefined) && updates.tariff === undefined) {
            const cap = Number(merged.capacity) || 1;
            const ac = merged.acType || "Non-AC";
            merged.tariff = getConfiguredTariff(selectedBlock?.id, ac, cap);
          }
          return merged;
        });
        return {
          ...fc,
          categoryAllocations: nextAllocs,
          ...syncFloorFieldsFromAllocs(nextAllocs),
          roomOverrides: {},
        };
      })
    );
  };

  const handleMoveCategoryFloor = (currentFloorIndex, targetFloorIndex, allocId) => {
    const curIdx = Number(currentFloorIndex);
    const tgtIdx = Number(targetFloorIndex);
    if (curIdx === tgtIdx) return;
    setFloorConfigs((prev) => {
      let movedAlloc = null;
      const afterRemoval = prev.map((fc) => {
        if (fc.floorIndex !== curIdx) return fc;
        const currentAllocs = getFloorCategories(fc);
        const found = currentAllocs.find((a) => a.id === allocId);
        if (found) {
          movedAlloc = { ...found, floorIndex: tgtIdx };
        }
        const nextAllocs = currentAllocs.filter((a) => a.id !== allocId);
        return {
          ...fc,
          categoryAllocations: nextAllocs,
          ...syncFloorFieldsFromAllocs(nextAllocs),
          roomOverrides: {},
        };
      });
      if (!movedAlloc) return prev;
      return afterRemoval.map((fc) => {
        if (fc.floorIndex !== tgtIdx) return fc;
        const currentAllocs = getFloorCategories(fc);
        const nextAllocs = [...currentAllocs, movedAlloc];
        return {
          ...fc,
          categoryAllocations: nextAllocs,
          ...syncFloorFieldsFromAllocs(nextAllocs),
          roomOverrides: {},
        };
      });
    });
  };

  const removeFloorCategory = (floorIndex, allocId) => {
    setFloorConfigs((prev) =>
      prev.map((fc) => {
        if (fc.floorIndex !== floorIndex) return fc;
        const currentAllocs = getFloorCategories(fc);
        const nextAllocs = currentAllocs.filter((a) => a.id !== allocId);
        return {
          ...fc,
          categoryAllocations: nextAllocs,
          ...syncFloorFieldsFromAllocs(nextAllocs),
          roomOverrides: {},
        };
      })
    );
  };

  const clearFloor = (floorIndex) => {
    setFloorConfigs((prev) =>
      prev.map((fc) => {
        if (fc.floorIndex !== floorIndex) return fc;
        return {
          ...fc,
          categoryAllocations: [],
          ...syncFloorFieldsFromAllocs([]),
          roomOverrides: {},
        };
      })
    );
  };

  const copyFloorToAll = (fromFloorIndex) => {
    const srcFloor = floorConfigs.find((fc) => fc.floorIndex === fromFloorIndex);
    if (!srcFloor) return;
    const srcAllocs = getFloorCategories(srcFloor);
    setFloorConfigs((prev) =>
      prev.map((fc) => {
        if (fc.floorIndex === fromFloorIndex) return fc;
        const clonedAllocs = srcAllocs.map((a) => ({
          ...a,
          id: `alloc-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        }));
        return {
          ...fc,
          categoryAllocations: clonedAllocs,
          ...syncFloorFieldsFromAllocs(clonedAllocs),
          roomOverrides: {},
        };
      })
    );
    showToast(`Copied ${srcFloor.floorLabel} configuration to all floors!`, "success");
  };

  const computeFloorRoomPills = (fc) => {
    const pills = [];
    const allocs = getFloorCategories(fc);

    const bId = Number(selectedBlock?.id || form.block);
    const bCode = String(selectedBlock?.code || "").toLowerCase();
    const bName = String(selectedBlock?.name || "").toLowerCase();

    const existingRoomsOnFloor = (rooms || []).filter(
      (r) =>
        (Number(r.hostelId) === bId ||
          String(r.block || "").toLowerCase() === bCode ||
          String(r.blockName || "").toLowerCase() === bName) &&
        isFloorMatch(r.floor, fc.floorLabel)
    );

    const existingSuffixes = existingRoomsOnFloor.map((r) => {
      const clean = String(r.roomNo || r.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim();
      const digitMatch = clean.match(/\d+$/);
      if (!digitMatch) return 0;
      const num = parseInt(digitMatch[0], 10);
      if (fc.floorIndex === 0) return num;
      const prefix = String(fc.floorIndex);
      if (String(num).startsWith(prefix) && String(num).length > prefix.length) {
        return parseInt(String(num).slice(prefix.length), 10) || 0;
      }
      return num;
    });

    const maxExistingSuffix = existingSuffixes.length > 0 ? Math.max(...existingSuffixes, 0) : 0;
    let roomIdx = maxExistingSuffix + 1;

    allocs.forEach((a) => {
      const numRooms = Number(a.rooms || 0);
      const cap = Number(a.capacity || 1);
      const ac = a.acType || "Non-AC";
      const tariff = a.tariff || getConfiguredTariff(selectedBlock?.id, ac, cap) || "";
      const status = a.status || "Active";
      for (let i = 0; i < numRooms; i++) {
        const roomNum = fc.floorIndex === 0
          ? `${String(roomIdx).padStart(3, "0")}`
          : `${fc.floorIndex}${String(roomIdx).padStart(2, "0")}`;
        const override = fc.roomOverrides?.[roomNum];
        pills.push({
          roomNum,
          categoryName: a.name || `${cap}-Share`,
          capacity: override?.capacity !== undefined ? Number(override.capacity) : cap,
          ac: override?.ac || ac,
          tariff,
          status,
          floorIndex: fc.floorIndex,
        });
        roomIdx++;
      }
    });

    return pills;
  };

  const handleToggleFloorRoomPill = (floorIndex, roomNum) => {
    setFloorConfigs((prev) =>
      prev.map((item) => {
        if (item.floorIndex !== floorIndex) return item;
        const pills = computeFloorRoomPills(item);
        const pill = pills.find((p) => p.roomNum === roomNum);
        const currentOverride = item.roomOverrides?.[roomNum];
        const currentAc = currentOverride?.ac || pill?.ac || "Non-AC";
        const nextAc = currentAc === "AC" ? "Non-AC" : "AC";
        return {
          ...item,
          roomOverrides: {
            ...item.roomOverrides,
            [roomNum]: {
              ...(currentOverride || {}),
              ac: nextAc,
              capacity: currentOverride?.capacity !== undefined ? Number(currentOverride.capacity) : (pill?.capacity || 2),
            },
          },
        };
      })
    );
  };

  const handleCycleFloorRoomCap = (floorIndex, roomNum) => {
    setFloorConfigs((prev) =>
      prev.map((item) => {
        if (item.floorIndex !== floorIndex) return item;
        const pills = computeFloorRoomPills(item);
        const pill = pills.find((p) => p.roomNum === roomNum);
        const currentOverride = item.roomOverrides?.[roomNum];
        const currentCap = currentOverride?.capacity !== undefined ? Number(currentOverride.capacity) : (pill?.capacity || 2);
        const nextCap = currentCap >= 6 ? 1 : currentCap + 1;
        return {
          ...item,
          roomOverrides: {
            ...item.roomOverrides,
            [roomNum]: {
              ...(currentOverride || {}),
              capacity: nextCap,
              ac: currentOverride?.ac || pill?.ac || "Non-AC",
            },
          },
        };
      })
    );
  };

  const bulkSummary = useMemo(() => {
    let totRooms = 0;
    let totBeds = 0;
    let totAc = 0;
    let totNonAc = 0;
    let totAcBeds = 0;
    let totNonAcBeds = 0;

    floorConfigs.forEach((fc) => {
      const pills = computeFloorRoomPills(fc);
      pills.forEach((p) => {
        totRooms++;
        totBeds += p.capacity;
        if (p.ac === "AC") {
          totAc++;
          totAcBeds += p.capacity;
        } else {
          totNonAc++;
          totNonAcBeds += p.capacity;
        }
      });
    });

    return { totRooms, totBeds, totAc, totNonAc, totAcBeds, totNonAcBeds };
  }, [floorConfigs]);

  // Sync when selected block changes
  const handleBlockChange = (blkId) => {
    const b = availableBlocks.find((blk) => String(blk.id) === String(blkId) || blk.code === blkId || blk.name === blkId);
    if (b) {
      setForm((prev) => ({
        ...prev,
        block: String(b.id),
        hostelId: b.id,
        blockName: b.name,
        floor: "Ground Floor",
      }));
      setFloorConfigs(initFloorConfigs(b));
      setActiveFloorView("all");
    }
  };

  // Live Floor Summary for Tab 1
  const summaryStats = useMemo(() => {
    const list = floorConfigurableRooms.length > 0
      ? floorConfigurableRooms
      : (parsedRooms.length > 0 ? parsedRooms.map((r) => ({ roomNumber: r })) : [{ roomNumber: form.roomNo || "001" }]);

    let totalBeds = 0;
    let acRooms = 0;
    let nonAcRooms = 0;
    let acBeds = 0;
    let nonAcBeds = 0;
    const shareCounts = { 1: 0, 2: 0, 3: 0, 4: 0 };
    const roomBreakdowns = [];

    list.forEach((r) => {
      const rNum = r.roomNumber;
      const ac = getRoomAc(rNum);
      const cap = getRoomCap(rNum);
      totalBeds += cap;
      if (ac === "AC") {
        acRooms++;
        acBeds += cap;
      } else {
        nonAcRooms++;
        nonAcBeds += cap;
      }
      if (shareCounts[cap] !== undefined) shareCounts[cap]++;
      roomBreakdowns.push({
        roomNumber: rNum,
        ac,
        capacity: cap,
        catId: getRoomCat(rNum),
      });
    });

    return {
      totalRooms: list.length,
      totalBeds,
      acRooms,
      nonAcRooms,
      acBeds,
      nonAcBeds,
      shareCounts,
      roomBreakdowns,
    };
  }, [floorConfigurableRooms, parsedRooms, form.roomNo, roomAcMap, roomCapMap, roomCatMap, form.acType, form.capacity]);

  return (
    <Modal
      className="cms-hostel-modal-lg"
      title={
        isView
          ? `Room Details: Room #${form.roomNo}`
          : modal.mode === "edit"
          ? "Edit Room"
          : "Add Room & Bed Allocation"
      }
      onClose={closeModal}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* If editing or viewing an existing room, show single room form. For Add Room & Bed Allocation, show Unified Block Multi-Floor Setup directly */}
        {(modal.mode === "edit" || isView) ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (duplicateWarning || isSubmitting) return;
              setIsSubmitting(true);
              try {
                const finalRoomAcMap = { ...roomAcMap };
                const finalRoomCapMap = { ...roomCapMap };
                const finalRoomCatMap = { ...roomCatMap };
                floorConfigurableRooms.forEach((r) => {
                  finalRoomAcMap[r.roomNumber] = getRoomAc(r.roomNumber);
                  finalRoomCapMap[r.roomNumber] = getRoomCap(r.roomNumber);
                  finalRoomCatMap[r.roomNumber] = getRoomCat(r.roomNumber);
                });
                parsedRooms.forEach((rNum) => {
                  finalRoomAcMap[rNum] = getRoomAc(rNum);
                  finalRoomCapMap[rNum] = getRoomCap(rNum);
                  finalRoomCatMap[rNum] = getRoomCat(rNum);
                });
                await handleSaveRoom({
                  ...form,
                  roomAcMap: finalRoomAcMap,
                  roomCapMap: finalRoomCapMap,
                  roomCatMap: finalRoomCatMap,
                });
                closeModal();
              } finally {
                setIsSubmitting(false);
              }
            }}
          >
            <div className="cms-alloc-modal-form" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* Step 1: Hostel Block Selection */}
              <div className="cms-alloc-modal-field">
                <label className="cms-alloc-modal-label">
                  1. Hostel Block <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <div style={{ position: "relative" }}>
                  <select
                    required
                    disabled={isView}
                    value={String(form.block || selectedBlock?.id || availableBlocks[0]?.id || "")}
                    onChange={(e) => handleBlockChange(e.target.value)}
                    className="cms-alloc-modal-select"
                    style={{ color: "var(--cms-text)" }}
                  >
                    {availableBlocks.map((b) => (
                      <option key={b.id || b.code} value={String(b.id)}>
                        {b.name || b.code || `Hostel Block #${b.id}`} {b.code ? `(${b.code})` : ""}
                      </option>
                    ))}
                  </select>
                  <div className="cms-alloc-modal-chevron">
                    <ChevronDown size={16} />
                  </div>
                </div>

                {/* Real-time Block Floors & Inventory Card */}
                {selectedBlock && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: "10px 14px",
                      background: "var(--cms-subtle)",
                      borderRadius: 12,
                      border: "1px solid var(--cms-border)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 13, color: "var(--cms-text)" }}>
                        {selectedBlock.name || "Hostel Block"}
                      </strong>
                      <span style={{ fontSize: 11, color: "var(--cms-muted)", marginLeft: 6 }}>
                        ({selectedBlock.code || "Block"})
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 800,
                          padding: "2px 8px",
                          borderRadius: 6,
                          background: "var(--cms-primary)",
                          color: "#fff",
                        }}
                      >
                        🏢 {floorList.length} Floors Configured
                      </span>
                      <span style={{ fontSize: 11.5, color: "var(--cms-muted)", fontWeight: 600 }}>
                        {blockRooms.length} Existing Rooms • {blockBeds.length} Beds
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Floor Level Selection with Interactive Floor Pills */}
              <div className="cms-alloc-modal-field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <label className="cms-alloc-modal-label" style={{ margin: 0 }}>
                    2. Select Floor Level <span style={{ color: "var(--cms-red)" }}>*</span>
                  </label>
                  <span style={{ fontSize: 11, color: "var(--cms-muted)", fontWeight: 600 }}>
                    Block has {floorList.length} total floors
                  </span>
                </div>

                {/* Interactive Floor Pills */}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                  {floorList.map((fl) => {
                    const isSel = form.floor === fl;
                    const floorRoomsCount = blockRooms.filter((r) => isFloorMatch(r.floor, fl)).length;
                    return (
                      <button
                        key={fl}
                        type="button"
                        disabled={isView}
                        className={`cms-btn ${isSel ? "cms-btn-primary" : "cms-btn-ghost"}`}
                        style={{
                          padding: "6px 14px",
                          borderRadius: 10,
                          fontSize: 12,
                          fontWeight: isSel ? 800 : 600,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          border: isSel ? "2px solid var(--cms-primary)" : "1px solid var(--cms-border)",
                        }}
                        onClick={() => setForm({ ...form, floor: fl })}
                      >
                        <span>{fl}</span>
                        <span
                          style={{
                            fontSize: 10,
                            padding: "1px 6px",
                            borderRadius: 6,
                            background: isSel ? "rgba(255,255,255,0.25)" : "var(--cms-subtle)",
                            color: isSel ? "#fff" : "var(--cms-muted)",
                            fontWeight: 700,
                          }}
                        >
                          {floorRoomsCount} rooms
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Floor Dropdown Select */}
                <div style={{ position: "relative" }}>
                  <select
                    required
                    disabled={isView || !form.block}
                    value={form.floor}
                    onChange={(e) => setForm({ ...form, floor: e.target.value })}
                    className="cms-alloc-modal-select"
                    style={{ color: form.floor ? "var(--cms-text)" : "var(--cms-muted)" }}
                  >
                    <option value="" disabled>Select Floor Level...</option>
                    {floorList.map((fl) => (
                      <option key={fl} value={fl}>
                        {fl}
                      </option>
                    ))}
                  </select>
                  <div className="cms-alloc-modal-chevron">
                    <ChevronDown size={16} />
                  </div>
                </div>
              </div>

              {/* Step 3: Room Number Input & Smart Floor Presets */}
              <div className="cms-alloc-modal-field">
                <label className="cms-alloc-modal-label">
                  3. Room Number(s) <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <input
                  required
                  disabled={isView}
                  placeholder="e.g. 101 or 101-105"
                  value={form.roomNo}
                  onChange={(e) => setForm({ ...form, roomNo: e.target.value })}
                  className="cms-alloc-modal-input"
                />

                {/* Quick Preset Buttons for Selected Floor */}
                {!isView && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    <span style={{ fontSize: 11, color: "var(--cms-muted)", fontWeight: 700 }}>Quick Fill for {form.floor}:</span>
                    {floorPresets.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        className="cms-btn cms-btn-ghost"
                        style={{ padding: "3px 9px", fontSize: 11, borderRadius: 6, height: "auto" }}
                        onClick={() => setForm({ ...form, roomNo: preset.value })}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Existing Rooms on this Floor Quick Select Pills */}
                {!isView && floorExistingRooms.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--cms-muted)", fontWeight: 700, display: "block", marginBottom: 4 }}>
                      Existing Rooms on {form.floor} ({floorExistingRooms.length}):
                    </span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {floorExistingRooms.map((er) => {
                        const erNum = String(er.roomNo || er.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim();
                        const erAc = getRoomAc(erNum);
                        const erCap = getRoomCap(erNum);
                        const isSel = form.roomNo === erNum || selectedTargetRoom === erNum;
                        return (
                          <button
                            key={er.id || erNum}
                            type="button"
                            onClick={() => {
                              setForm({ ...form, roomNo: erNum });
                              setSelectedTargetRoom(erNum);
                            }}
                            className="cms-btn cms-btn-ghost"
                            style={{
                              padding: "3px 8px",
                              fontSize: 11,
                              borderRadius: 6,
                              border: isSel ? "1.5px solid var(--cms-primary)" : "1px solid var(--cms-border)",
                              fontWeight: isSel ? 800 : 600,
                              background: isSel ? "var(--cms-subtle)" : "transparent",
                            }}
                          >
                            Room #{erNum} ({erCap}-Share • {erAc === "AC" ? "❄️ AC" : "💨 Non-AC"})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Duplicate Room Warning (Only if on another floor) */}
                {!isView && duplicateWarning && (
                  <p style={{ fontSize: 11.5, color: "var(--cms-red, #ef4444)", margin: "4px 0 0 0", fontWeight: 700 }}>
                    ⚠️ {duplicateWarning}
                  </p>
                )}

                {/* Existing Same Floor Informational Notice */}
                {!isView && existingSameFloorRooms.length > 0 && (
                  <p style={{ fontSize: 11.5, color: "#2563eb", margin: "4px 0 0 0", fontWeight: 600 }}>
                    ℹ️ {existingSameFloorRooms.map((r) => `Room #${r}`).join(", ")} already exists on {form.floor} — saving will update its sharing and AC classification.
                  </p>
                )}

                {/* Live Parsed Room Chips Preview */}
                {!isView && parsedRooms.length > 0 && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: "8px 12px",
                      background: "var(--cms-surface)",
                      borderRadius: 10,
                      border: "1px solid var(--cms-border)",
                    }}
                  >
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)", marginBottom: 6 }}>
                      Rooms on {form.floor} ({parsedRooms.length} Room{parsedRooms.length > 1 ? "s" : ""}):
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {parsedRooms.map((rNum) => {
                        const isDiffFloorDup = rooms.some(
                          (r) =>
                            (String(r.hostelId) === String(selectedBlock?.id) || r.block === selectedBlock?.code) &&
                            String(r.roomNo || r.roomNumber || "").replace(/^Room\s*#?\s*/i, "").trim().toLowerCase() === String(rNum).toLowerCase() &&
                            r.floor && form.floor && !isFloorMatch(r.floor, form.floor)
                        );
                        const isSameFloorExisting = existingSameFloorRooms.includes(rNum);
                        const acForRoom = getRoomAc(rNum);
                        const capForRoom = getRoomCap(rNum);
                        const isAc = acForRoom === "AC";
                        const isTarget = selectedTargetRoom === rNum;
                        return (
                          <span
                            key={rNum}
                            onClick={() => setSelectedTargetRoom(rNum)}
                            style={{
                              padding: "4px 9px",
                              borderRadius: 6,
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: "pointer",
                              background: isTarget ? "var(--cms-primary)" : isDiffFloorDup ? "rgba(239, 68, 68, 0.15)" : isAc ? "rgba(37, 99, 235, 0.08)" : "rgba(100, 116, 139, 0.08)",
                              color: isTarget ? "#fff" : isDiffFloorDup ? "#dc2626" : isAc ? "#2563eb" : "#475569",
                              border: isTarget ? "1px solid var(--cms-primary)" : isDiffFloorDup ? "1px solid #ef4444" : isAc ? "1px solid rgba(37, 99, 235, 0.3)" : "1px solid rgba(100, 116, 139, 0.3)",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            Room #{rNum}
                            <span style={{ fontSize: 10, opacity: 0.9 }}>
                              ({capForRoom}-Share • {isAc ? "❄️ AC" : "💨 Non-AC"})
                            </span>
                            {isSameFloorExisting && "(Update)"}
                            {isDiffFloorDup && "(Exists)"}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Step 4: Room Category Template Selection */}
              {categories.length > 0 && (
                <div className="cms-alloc-modal-field">
                  <label className="cms-alloc-modal-label">
                    4. Room Category Template (Optional Preset)
                  </label>
                  <div style={{ position: "relative" }}>
                    <select
                      disabled={isView}
                      value={String(form.roomTypeId || "")}
                      onChange={(e) => {
                        const chosenCat = categories.find((c) => String(c.id) === String(e.target.value));
                        if (chosenCat) handleSelectRoomCategory(selectedTargetRoom, chosenCat);
                      }}
                      className="cms-alloc-modal-select"
                      style={{ fontWeight: 600 }}
                    >
                      <option value="">-- Choose Category Template (Optional) --</option>
                      {categories.filter((cat) => !isDeluxeCategory(cat)).map((cat) => {
                        const isAc = (cat.acType === "AC") ||
                          ((cat.name?.includes("AC") || cat.specification?.includes("AC")) &&
                           !cat.name?.includes("Non-AC") && !cat.specification?.includes("Non-AC"));
                        return (
                          <option key={cat.id} value={String(cat.id)}>
                            {cat.name || cat.specification} ({cat.capacity || 2}-Share • {isAc ? "❄️ AC" : "💨 Non-AC"} • {cat.fee || "—"})
                          </option>
                        );
                      })}
                    </select>
                    <div className="cms-alloc-modal-chevron"><ChevronDown size={14} /></div>
                  </div>
                </div>
              )}

              {/* Step 5: Room Classification & Per-Room Customization ("akkada rooms select chesukuntam manaku ee share kavali ante 1 share select chesukunnam adi ac malli ade floor lo 1 share kavali adi non ac ala ravali") */}
              <div className="cms-alloc-modal-field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <label className="cms-alloc-modal-label" style={{ margin: 0 }}>
                    5. Room Sharing &amp; AC / Non-AC Classification <span style={{ color: "var(--cms-red)" }}>*</span>
                  </label>
                  <span style={{ fontSize: 11.5, color: "var(--cms-muted)", fontWeight: 600 }}>
                    Select room to configure AC/Non-AC and 1/2/3/4 share
                  </span>
                </div>

                {/* Dropdown to pick specific Room or All Rooms on this Floor */}
                {floorConfigurableRooms.length > 0 && (
                  <div style={{ marginBottom: 12 }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: "var(--cms-text)", display: "block", marginBottom: 4 }}>
                      Select Room on {form.floor || "Floor"} to Configure:
                    </label>
                    <div style={{ position: "relative" }}>
                      <select
                        disabled={isView}
                        value={selectedTargetRoom || (floorConfigurableRooms[0]?.roomNumber || "__ALL__")}
                        onChange={(e) => setSelectedTargetRoom(e.target.value)}
                        className="cms-alloc-modal-select"
                        style={{ fontWeight: 600 }}
                      >
                        {floorConfigurableRooms.map((r) => {
                          const rAc = getRoomAc(r.roomNumber);
                          const rCap = getRoomCap(r.roomNumber);
                          return (
                            <option key={r.roomNumber} value={r.roomNumber}>
                              Room #{r.roomNumber} ({r.isExisting ? "Existing on Floor" : "New Room"}) — {rCap}-Share ({rCap} Bed{rCap > 1 ? "s" : ""}) • {rAc === "AC" ? "❄️ AC" : "💨 Non-AC"}
                            </option>
                          );
                        })}
                        <option value="__ALL__">🌐 Apply to All Rooms on {form.floor} simultaneously</option>
                      </select>
                      <div className="cms-alloc-modal-chevron">
                        <ChevronDown size={16} />
                      </div>
                    </div>
                  </div>
                )}

                {(() => {
                  const targetRoomDisplay = selectedTargetRoom && selectedTargetRoom !== "__ALL__"
                    ? selectedTargetRoom
                    : (floorConfigurableRooms[0]?.roomNumber || parsedRooms[0] || "");
                  const activeTargetAc = (selectedTargetRoom && selectedTargetRoom !== "__ALL__")
                    ? getRoomAc(targetRoomDisplay)
                    : form.acType;
                  const activeTargetCap = (selectedTargetRoom && selectedTargetRoom !== "__ALL__")
                    ? getRoomCap(targetRoomDisplay)
                    : Number(form.capacity || 2);

                  return (
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                          gap: 12,
                          padding: "14px",
                          borderRadius: 12,
                          background: "var(--cms-subtle)",
                          border: "1px solid var(--cms-border)",
                        }}
                      >
                        {/* 1. Sharing Capacity Dropdown ("drop pettu") */}
                        <div>
                          <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)", display: "block", marginBottom: 4 }}>
                            Room Sharing Capacity <span style={{ color: "var(--cms-red)" }}>*</span>
                          </label>
                          <div style={{ position: "relative" }}>
                            <select
                              disabled={isView}
                              value={activeTargetCap}
                              onChange={(e) => handleClassificationChange(activeTargetAc, Number(e.target.value))}
                              className="cms-alloc-modal-select"
                              style={{ fontWeight: 700 }}
                            >
                              <option value={1}>🛏️ Single Bed (1-Share • 1 Bed)</option>
                              <option value={2}>🛏️🛏️ 2-Share (Double Bed • 2 Beds)</option>
                              <option value={3}>🛏️🛏️🛏️ 3-Share (Triple Bed • 3 Beds)</option>
                              <option value={4}>🛏️x4 4-Share (Four Bed • 4 Beds)</option>
                              <option value={5}>🛏️x5 5-Share (Five Bed • 5 Beds)</option>
                              <option value={6}>🛏️x6 6-Share (Six Bed • 6 Beds)</option>
                              <option value={7}>🛏️x7 7-Share (Seven Bed • 7 Beds)</option>
                              <option value={8}>🛏️x8 8-Share (Eight Bed • 8 Beds)</option>
                              <option value={9}>🛏️x9 9-Share (Nine Bed • 9 Beds)</option>
                              <option value={10}>🛏️x10 10-Share (Ten Bed • 10 Beds)</option>
                              {activeTargetCap > 10 && (
                                <option value={activeTargetCap}>🛏️x{activeTargetCap} {activeTargetCap}-Share ({activeTargetCap} Beds)</option>
                              )}
                            </select>
                            <div className="cms-alloc-modal-chevron"><ChevronDown size={14} /></div>
                          </div>
                        </div>

                        {/* 2. Room Classification (AC / Non-AC) Dropdown */}
                        <div>
                          <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)", display: "block", marginBottom: 4 }}>
                            Room Type (AC / Non-AC) <span style={{ color: "var(--cms-red)" }}>*</span>
                          </label>
                          <div style={{ position: "relative" }}>
                            <select
                              disabled={isView}
                              value={activeTargetAc}
                              onChange={(e) => handleClassificationChange(e.target.value, activeTargetCap)}
                              className="cms-alloc-modal-select"
                              style={{ fontWeight: 700 }}
                            >
                              <option value="AC">❄️ AC Room</option>
                              <option value="Non-AC">💨 Non-AC Room</option>
                            </select>
                            <div className="cms-alloc-modal-chevron"><ChevronDown size={14} /></div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Step 6: Monthly Tariff & Selected Configuration Summary Strip */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                  gap: 12,
                  padding: "12px 16px",
                  background: "var(--cms-subtle)",
                  borderRadius: 12,
                  border: "1px solid var(--cms-border)",
                }}
              >
                <div>
                  <span style={{ fontSize: 11, color: "var(--cms-hostel-label-color, #1e293b)", fontWeight: 700, display: "block" }}>Floor Rooms Breakdown</span>
                  <strong style={{ fontSize: 12.5, color: "var(--cms-text)" }}>
                    <span style={{ color: "#2563eb" }}>❄️ {summaryStats.acRooms} AC</span>
                    {" / "}
                    <span style={{ color: "#475569" }}>💨 {summaryStats.nonAcRooms} Non-AC</span>
                  </strong>
                </div>
                <div>
                  <span style={{ fontSize: 11, color: "var(--cms-hostel-label-color, #1e293b)", fontWeight: 700, display: "block" }}>Total Bed Capacity</span>
                  <strong style={{ fontSize: 13, color: "var(--cms-text)" }}>
                    {summaryStats.totalBeds} Beds across {summaryStats.totalRooms} Room{summaryStats.totalRooms !== 1 ? "s" : ""}
                  </strong>
                </div>
                <div>
                  <label style={{ fontSize: 11, color: "var(--cms-hostel-label-color, #1e293b)", fontWeight: 700, display: "block", marginBottom: 3 }}>
                    Monthly Tariff
                  </label>
                  <input
                    disabled={isView}
                    value={form.fee}
                    onChange={(e) => setForm({ ...form, fee: e.target.value })}
                    className="cms-alloc-modal-input"
                    style={{ height: 32, fontSize: 12, fontWeight: 700, padding: "4px 8px" }}
                    placeholder="Enter tariff (₹) e.g. 8000"
                  />
                </div>
              </div>

              {/* Step 7: Auto-Provisioned Bed Numbers Live Preview */}
              <div className="cms-alloc-modal-field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <label className="cms-alloc-modal-label" style={{ margin: 0 }}>
                    6. Auto-Provisioned Beds Preview ({summaryStats.totalBeds} Total Beds across {summaryStats.totalRooms} Room{summaryStats.totalRooms !== 1 ? "s" : ""})
                  </label>
                  <span style={{ fontSize: 11, color: "var(--cms-muted)", fontWeight: 600 }}>
                    ❄️ {summaryStats.acBeds} AC Beds • 💨 {summaryStats.nonAcBeds} Non-AC Beds
                  </span>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 6,
                    maxHeight: 130,
                    overflowY: "auto",
                    padding: "8px 10px",
                    background: "var(--cms-subtle)",
                    borderRadius: 8,
                    border: "1px solid var(--cms-border)",
                  }}
                >
                  {summaryStats.roomBreakdowns.map((rb) => (
                    <div
                      key={rb.roomNumber}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "4px 8px",
                        borderRadius: 6,
                        background: rb.ac === "AC" ? "rgba(37, 99, 235, 0.08)" : "rgba(100, 116, 139, 0.08)",
                        border: rb.ac === "AC" ? "1px solid rgba(37, 99, 235, 0.3)" : "1px solid rgba(100, 116, 139, 0.3)",
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      <strong style={{ color: "var(--cms-text)" }}>#{rb.roomNumber}:</strong>
                      <span>{rb.ac === "AC" ? "❄️" : "💨"}</span>
                      {Array.from({ length: rb.capacity }, (_, bi) => (
                        <span
                          key={bi}
                          style={{
                            fontSize: 10,
                            padding: "1px 5px",
                            borderRadius: 4,
                            background: "var(--cms-green-soft)",
                            color: "var(--cms-green)",
                            fontWeight: 700,
                          }}
                        >
                          BED-{bi + 1}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
                <p style={{ fontSize: 11, color: "var(--cms-muted)", margin: "4px 0 0 0" }}>
                  All bed records will be automatically created in the database and linked to each generated room.
                </p>
              </div>

              {/* Step 8: Status */}
              <div className="cms-alloc-modal-field">
                <label className="cms-alloc-modal-label">7. Status</label>
                <div style={{ position: "relative" }}>
                  <select
                    disabled={isView}
                    value={form.status || "Active"}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="cms-alloc-modal-select"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                  <div className="cms-alloc-modal-chevron">
                    <ChevronDown size={16} />
                  </div>
                </div>
              </div>

              {/* View Mode: Real Beds and Occupant Display */}
              {isView && (
                <div style={{ marginTop: 12 }}>
                  <label className="cms-alloc-modal-label" style={{ marginBottom: 6, display: "block" }}>
                    Registered Beds &amp; Occupancy
                  </label>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {(() => {
                      const curRoomBeds = modal.data?.roomBeds || beds.filter((b) => Number(b.roomId) === Number(form.id));
                      if (curRoomBeds.length === 0) {
                        return <span style={{ color: "var(--cms-muted)", fontSize: 12 }}>No beds registered for this room.</span>;
                      }
                      return curRoomBeds.map((bd, i) => {
                        const alloc = (modal.data?.roomAllocs || allocations).find(
                          (a) => isActiveAllocationStatus(a.status) && Number(a.bedId) === Number(bd.id)
                        );
                        const isOcc = (bd.bedStatus || "").toLowerCase() === "occupied" || Boolean(alloc);
                        return (
                          <div
                            key={bd.id || i}
                            style={{
                              padding: "6px 12px",
                              borderRadius: 8,
                              background: isOcc ? "var(--cms-amber-soft)" : "var(--cms-green-soft)",
                              border: `1px solid ${isOcc ? "var(--cms-amber)" : "var(--cms-green)"}`,
                              color: isOcc ? "var(--cms-amber)" : "var(--cms-green)",
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            <div>{bd.bedNumber || `Bed #${i + 1}`} - {isOcc ? "Occupied" : "Available"}</div>
                            {alloc && (
                              <div style={{ fontSize: 11, color: "var(--cms-text)", fontWeight: 500, marginTop: 2 }}>
                                Resident: {alloc.studentName} ({alloc.admissionNo || "Enrolled"})
                              </div>
                            )}
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              )}
            </div>

            {/* Footer Buttons */}
            <div className="cms-alloc-modal-footer" style={{ marginTop: 16 }}>
              <button
                type="button"
                className="cms-alloc-modal-cancel-btn"
                onClick={closeModal}
                disabled={isSubmitting}
              >
                {isView ? "Close" : "Cancel"}
              </button>
              {!isView && (
                <button
                  type="submit"
                  disabled={Boolean(duplicateWarning) || isSubmitting}
                  className="cms-alloc-modal-submit-btn"
                  style={duplicateWarning || isSubmitting ? { opacity: 0.6, cursor: "not-allowed" } : {}}
                >
                  {isSubmitting ? "Saving Room..." : "Save Room & Beds"}
                </button>
              )}
            </div>
          </form>
        ) : (
          /* DYNAMIC FLOOR-WISE ROOM & BED ALLOCATION */
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* 1. Dynamic Hostel Selection & Floor Count Badge */}
            <div
              className="cms-alloc-modal-field"
              style={{
                padding: "12px 16px",
                background: "var(--cms-subtle)",
                borderRadius: 12,
                border: "1px solid var(--cms-border)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <label className="cms-alloc-modal-label" style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "var(--cms-text)" }}>
                  1. Hostel Block <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                {selectedBlock && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 6,
                      background: "var(--cms-primary)",
                      color: "#fff",
                    }}
                  >
                    🏢 {floorConfigs.length} Floors Configured • {selectedBlock.type || selectedBlock.name || "Hostel Block"}
                  </span>
                )}
              </div>
              <div style={{ position: "relative" }}>
                <select
                  required
                  value={String(form.block || selectedBlock?.id || availableBlocks[0]?.id || "")}
                  onChange={(e) => handleBlockChange(e.target.value)}
                  className="cms-alloc-modal-select"
                  style={{
                    color: "var(--cms-text)",
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  {availableBlocks.map((b) => (
                    <option key={b.id || b.code} value={String(b.id)}>
                      {b.name || b.code || `Hostel Block #${b.id}`} ({Math.max(1, Number(b.floors || b.totalFloors || b.floorCount || 2))} Floors)
                    </option>
                  ))}
                </select>
                <div className="cms-alloc-modal-chevron">
                  <ChevronDown size={16} />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: "var(--cms-muted)", fontWeight: 600 }}>
                <span>🏢 {selectedBlock?.name || "Selected Hostel"} ({selectedBlock?.code || "Block"})</span>
                <span>{blockRooms.length} Existing Rooms in DB • {blockBeds.length} Registered Beds</span>
              </div>
            </div>

            {/* 2. Interactive Floor Selector Tabs */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                padding: "10px 14px",
                background: "var(--cms-subtle)",
                borderRadius: 12,
                border: "1px solid var(--cms-border)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                <strong style={{ fontSize: 12.5, color: "var(--cms-text)" }}>
                  2. Select Floor to Configure:
                </strong>
                <span style={{ fontSize: 11, color: "var(--cms-muted)", fontWeight: 600 }}>
                  Showing {activeFloorView === "all" ? `all ${floorConfigs.length} floors` : `${floorConfigs.find((f) => f.floorIndex === activeFloorView)?.floorLabel || "selected floor"}`}
                </span>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`cms-btn ${activeFloorView === "all" ? "cms-btn-primary" : "cms-btn-ghost"}`}
                  style={{
                    padding: "4px 12px",
                    fontSize: 11.5,
                    borderRadius: 8,
                    fontWeight: activeFloorView === "all" ? 800 : 600,
                    border: activeFloorView === "all" ? "1.5px solid var(--cms-primary)" : "1px solid var(--cms-border)",
                  }}
                  onClick={() => setActiveFloorView("all")}
                >
                  🏢 All Floors ({floorConfigs.length})
                </button>
                {floorConfigs.map((fc) => {
                  const isSel = activeFloorView === fc.floorIndex;
                  const fAllocs = getFloorCategories(fc);
                  const fRooms = fAllocs.reduce((sum, a) => sum + (Number(a.rooms) || 0), 0);
                  const fBeds = fAllocs.reduce((sum, a) => sum + (Number(a.rooms) || 0) * (Number(a.capacity) || 1), 0);
                  return (
                    <button
                      key={fc.floorIndex}
                      type="button"
                      className={`cms-btn ${isSel ? "cms-btn-primary" : "cms-btn-ghost"}`}
                      style={{
                        padding: "4px 10px",
                        fontSize: 11,
                        borderRadius: 8,
                        fontWeight: isSel ? 800 : 600,
                        border: isSel ? "1.5px solid var(--cms-primary)" : "1px solid var(--cms-border)",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                      }}
                      onClick={() => {
                        setActiveFloorView(fc.floorIndex);
                        setTargetFloorChoice(String(fc.floorIndex));
                      }}
                    >
                      <span>{fc.floorLabel}</span>
                      {fRooms > 0 && (
                        <span
                          style={{
                            fontSize: 9.5,
                            padding: "1px 5px",
                            borderRadius: 4,
                            background: isSel ? "rgba(255,255,255,0.25)" : "var(--cms-subtle)",
                            color: isSel ? "#fff" : "var(--cms-primary)",
                            fontWeight: 800,
                          }}
                        >
                          {fRooms} Rms • {fBeds} B
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Top Quick Add Bar */}
            <div
              style={{
                padding: "14px 16px",
                borderRadius: 12,
                background: "var(--cms-subtle)",
                border: "1.5px solid var(--cms-primary)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
                boxShadow: "0 2px 8px rgba(82, 110, 52, 0.08)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                <strong style={{ fontSize: 13, color: "var(--cms-text)", display: "flex", alignItems: "center", gap: 6 }}>
                  <span>➕</span> Add Room Configuration to Floor
                </strong>
                <span style={{ fontSize: 11, color: "var(--cms-muted)", fontWeight: 600 }}>
                  Select floor, sharing, classification, count &amp; tariff to add
                </span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                  gap: 10,
                  alignItems: "flex-end",
                }}
              >
                {/* 1. Target Floor */}
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)", display: "block", marginBottom: 4 }}>
                    Floor
                  </label>
                  <div style={{ position: "relative" }}>
                    <select
                      value={targetFloorChoice}
                      onChange={(e) => {
                        setTargetFloorChoice(e.target.value);
                        if (e.target.value !== "all") {
                          setActiveFloorView(Number(e.target.value));
                        }
                      }}
                      className="cms-alloc-modal-select"
                      style={{ height: 38, fontSize: 12, fontWeight: 700 }}
                    >
                      {floorConfigs.map((fc) => (
                        <option key={fc.floorIndex} value={String(fc.floorIndex)}>
                          🏢 {fc.floorLabel}
                        </option>
                      ))}
                      <option value="all">🏢 All Floors Simultaneously ({floorConfigs.length})</option>
                    </select>
                    <div className="cms-alloc-modal-chevron"><ChevronDown size={14} /></div>
                  </div>
                </div>

                {/* 2. Sharing Layout */}
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)", display: "block", marginBottom: 4 }}>
                    Sharing Layout
                  </label>
                  <SearchableSharingDropdown
                    value={selectedSharingKey}
                    onChange={(newKey) => handleTopSharingChange(newKey)}
                    options={sharingOptions}
                    height={38}
                    fontSize={12}
                  />
                </div>

                {/* 3. Room Classification */}
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)", display: "block", marginBottom: 4 }}>
                    Classification
                  </label>
                  <div style={{ position: "relative" }}>
                    <select
                      value={selectedAcType}
                      onChange={(e) => handleTopAcChange(e.target.value)}
                      className="cms-alloc-modal-select"
                      style={{ height: 38, fontSize: 12, fontWeight: 700 }}
                    >
                      <option value="AC">❄️ AC Room</option>
                      <option value="Non-AC">💨 Non-AC Room</option>
                    </select>
                    <div className="cms-alloc-modal-chevron"><ChevronDown size={14} /></div>
                  </div>
                </div>

                {/* 4. Number of Rooms Stepper */}
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)", display: "block", marginBottom: 4 }}>
                    Rooms (Qty)
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: 3, height: 38 }}>
                    <button
                      type="button"
                      disabled={selectedRoomCount <= 1}
                      onClick={() => setSelectedRoomCount((prev) => Math.max(1, prev - 1))}
                      style={{
                        width: 32,
                        height: 38,
                        borderRadius: "7px 0 0 7px",
                        border: "1px solid var(--cms-border)",
                        background: "var(--cms-surface)",
                        color: "var(--cms-text)",
                        fontWeight: 800,
                        fontSize: 16,
                        cursor: selectedRoomCount <= 1 ? "not-allowed" : "pointer",
                        opacity: selectedRoomCount <= 1 ? 0.5 : 1,
                      }}
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={selectedRoomCount}
                      onChange={(e) => setSelectedRoomCount(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="cms-stepper-input"
                      style={{
                        flex: 1,
                        height: 38,
                        minHeight: 38,
                        textAlign: "center",
                        fontSize: 13,
                        fontWeight: 800,
                        lineHeight: "38px",
                        borderTop: "1px solid var(--cms-border)",
                        borderBottom: "1px solid var(--cms-border)",
                        borderLeft: "none",
                        borderRight: "none",
                        background: "var(--cms-surface)",
                        color: "var(--cms-text)",
                        padding: "0 4px",
                        margin: 0,
                        boxSizing: "border-box",
                        appearance: "textfield",
                        MozAppearance: "textfield",
                        WebkitAppearance: "none",
                        outline: "none",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedRoomCount((prev) => prev + 1)}
                      style={{
                        width: 32,
                        height: 38,
                        borderRadius: "0 7px 7px 0",
                        border: "1px solid var(--cms-border)",
                        background: "var(--cms-surface)",
                        color: "var(--cms-text)",
                        fontWeight: 800,
                        fontSize: 16,
                        cursor: "pointer",
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* 5. Monthly Tariff */}
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)", display: "block", marginBottom: 4 }}>
                    Monthly Tariff
                  </label>
                  <input
                    value={selectedTariff}
                    onChange={(e) => setSelectedTariff(e.target.value)}
                    className="cms-alloc-modal-input"
                    style={{ height: 38, fontSize: 12, fontWeight: 700, padding: "0 8px" }}
                    placeholder="Enter tariff (₹) e.g. 8000"
                  />
                </div>

                {/* 6. Status */}
                <div>
                  <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)", display: "block", marginBottom: 4 }}>
                    Status
                  </label>
                  <div style={{ position: "relative" }}>
                    <select
                      value={selectedStatus}
                      onChange={(e) => setSelectedStatus(e.target.value)}
                      className="cms-alloc-modal-select"
                      style={{ height: 38, fontSize: 12, fontWeight: 700 }}
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                      <option value="Maintenance">Maintenance</option>
                    </select>
                    <div className="cms-alloc-modal-chevron"><ChevronDown size={14} /></div>
                  </div>
                </div>

                {/* 7. Add Button */}
                <div>
                  <button
                    type="button"
                    onClick={handleAddRoomsToFloor}
                    className="cms-btn cms-btn-primary"
                    style={{
                      width: "100%",
                      height: 38,
                      borderRadius: 8,
                      fontWeight: 800,
                      fontSize: 12,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                      boxShadow: "0 2px 6px rgba(82, 110, 52, 0.2)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <Plus size={16} /> + Add Room
                  </button>
                </div>
              </div>
            </div>

            {/* 4. Floor Cards List */}
            <div style={{ display: "flex", flexDirection: "column", gap: 14, maxHeight: 460, overflowY: "auto", paddingRight: 4 }}>
              {(activeFloorView === "all" ? floorConfigs : floorConfigs.filter((f) => f.floorIndex === activeFloorView)).map((fc) => {
                const floorAllocs = getFloorCategories(fc);
                const floorRooms = floorAllocs.reduce((sum, a) => sum + (Number(a.rooms) || 0), 0);
                const floorBeds = floorAllocs.reduce((sum, a) => sum + (Number(a.rooms) || 0) * (Number(a.capacity) || 1), 0);

                const floorRoomPills = computeFloorRoomPills(fc);
                const acRooms = floorRoomPills.filter((p) => p.ac === "AC").length;
                const nonAcRooms = floorRoomPills.filter((p) => p.ac !== "AC").length;

                const startNum = floorRoomPills[0]?.roomNum;
                const endNum = floorRoomPills[floorRoomPills.length - 1]?.roomNum;
                const rangeLabel = floorRooms > 0 ? (floorRooms === 1 ? `Room #${startNum}` : `Rooms #${startNum}–#${endNum}`) : "0 rooms";

                const fAddCfg = getFloorAddConfig(fc.floorIndex);

                return (
                  <div
                    key={fc.floorIndex}
                    style={{
                      padding: "14px 16px",
                      borderRadius: 12,
                      background: "var(--cms-surface)",
                      border: "1px solid var(--cms-border)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                      boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
                    }}
                  >
                    {/* Floor Header & Summary */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, paddingBottom: 8, borderBottom: "1px solid var(--cms-border)" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: 14, color: "var(--cms-primary)" }}>🏢 {fc.floorLabel}</strong>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 6,
                            background: "var(--cms-subtle)",
                            color: "var(--cms-text)",
                            border: "1px solid var(--cms-border)",
                          }}
                        >
                          {rangeLabel}
                        </span>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)" }}>
                          • {floorRooms} Rooms ({floorBeds} Beds Capacity)
                        </span>
                        {floorRooms > 0 && (
                          <span style={{ fontSize: 11, color: "var(--cms-muted)", fontWeight: 600 }}>
                            ({acRooms} AC • {nonAcRooms} Non-AC)
                          </span>
                        )}
                      </div>

                      {/* Floor Actions */}
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {floorConfigs.length > 1 && (
                          <button
                            type="button"
                            className="cms-btn cms-btn-ghost"
                            style={{ padding: "3px 8px", fontSize: 10.5, borderRadius: 6, fontWeight: 700, background: "var(--cms-subtle)" }}
                            onClick={() => copyFloorToAll(fc.floorIndex)}
                            title="Copy this floor's categories and room counts to all other floors"
                          >
                            📋 Copy to All Floors
                          </button>
                        )}
                        {floorRooms > 0 && (
                          <button
                            type="button"
                            className="cms-btn cms-btn-ghost"
                            style={{ padding: "3px 8px", fontSize: 10.5, borderRadius: 6, fontWeight: 600, color: "var(--cms-red, #ef4444)" }}
                            onClick={() => clearFloor(fc.floorIndex)}
                            title="Clear all rooms on this floor"
                          >
                            Clear Floor
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Dedicated Inline Add Controls for THIS Specific Floor */}
                    <div
                      style={{
                        padding: "10px 14px",
                        borderRadius: 10,
                        background: "var(--cms-subtle)",
                        border: "1px solid var(--cms-border)",
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 800, color: "var(--cms-primary)", display: "flex", alignItems: "center", gap: 4, minWidth: 140 }}>
                        <span>➕</span> Add to {fc.floorLabel}:
                      </span>

                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, flex: 1 }}>
                        {/* Sharing Layout */}
                        <div style={{ flex: "1 1 160px", minWidth: 160 }}>
                          <SearchableSharingDropdown
                            value={fAddCfg.sharingKey}
                            onChange={(newKey) => handleFloorSharingChange(fc.floorIndex, newKey)}
                            options={sharingOptions}
                            height={34}
                            fontSize={11.5}
                          />
                        </div>

                        {/* Classification */}
                        <div style={{ width: 120, flexShrink: 0, position: "relative" }}>
                          <select
                            value={fAddCfg.acType}
                            onChange={(e) => handleFloorAcChange(fc.floorIndex, e.target.value)}
                            className="cms-alloc-modal-select"
                            style={{ height: 34, fontSize: 11.5, fontWeight: 700, padding: "0 24px 0 8px" }}
                          >
                            <option value="AC">❄️ AC Room</option>
                            <option value="Non-AC">💨 Non-AC Room</option>
                          </select>
                          <div className="cms-alloc-modal-chevron" style={{ right: 6 }}><ChevronDown size={13} /></div>
                        </div>

                        {/* Rooms Stepper */}
                        <div style={{ display: "inline-flex", alignItems: "center", height: 34, flexShrink: 0 }}>
                          <button
                            type="button"
                            disabled={fAddCfg.roomCount <= 1}
                            onClick={() => setFloorAddConfig(fc.floorIndex, { roomCount: Math.max(1, fAddCfg.roomCount - 1) })}
                            style={{
                              width: 28,
                              height: 34,
                              borderRadius: "6px 0 0 6px",
                              border: "1px solid var(--cms-border)",
                              background: "var(--cms-surface)",
                              color: "var(--cms-text)",
                              fontWeight: 800,
                              fontSize: 14,
                              cursor: fAddCfg.roomCount <= 1 ? "not-allowed" : "pointer",
                              opacity: fAddCfg.roomCount <= 1 ? 0.5 : 1,
                            }}
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={fAddCfg.roomCount}
                            onChange={(e) => setFloorAddConfig(fc.floorIndex, { roomCount: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                            className="cms-stepper-input"
                            style={{
                              width: 40,
                              height: 34,
                              minHeight: 34,
                              textAlign: "center",
                              fontSize: 12,
                              fontWeight: 800,
                              lineHeight: "34px",
                              borderTop: "1px solid var(--cms-border)",
                              borderBottom: "1px solid var(--cms-border)",
                              borderLeft: "none",
                              borderRight: "none",
                              background: "var(--cms-surface)",
                              color: "var(--cms-text)",
                              padding: "0 2px",
                              margin: 0,
                              boxSizing: "border-box",
                              appearance: "textfield",
                              MozAppearance: "textfield",
                              WebkitAppearance: "none",
                              outline: "none",
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setFloorAddConfig(fc.floorIndex, { roomCount: fAddCfg.roomCount + 1 })}
                            style={{
                              width: 28,
                              height: 34,
                              borderRadius: "0 6px 6px 0",
                              border: "1px solid var(--cms-border)",
                              background: "var(--cms-surface)",
                              color: "var(--cms-text)",
                              fontWeight: 800,
                              fontSize: 14,
                              cursor: "pointer",
                            }}
                          >
                            +
                          </button>
                        </div>

                        {/* Tariff */}
                        <div style={{ width: 105, flexShrink: 0 }}>
                          <input
                            value={fAddCfg.tariff || ""}
                            onChange={(e) => setFloorAddConfig(fc.floorIndex, { tariff: e.target.value })}
                            className="cms-alloc-modal-input"
                            style={{ height: 34, fontSize: 11.5, fontWeight: 700, padding: "0 6px" }}
                            placeholder="Tariff"
                          />
                        </div>

                        {/* Status */}
                        <div style={{ width: 100, flexShrink: 0, position: "relative" }}>
                          <select
                            value={fAddCfg.status || "Active"}
                            onChange={(e) => setFloorAddConfig(fc.floorIndex, { status: e.target.value })}
                            className="cms-alloc-modal-select"
                            style={{ height: 34, fontSize: 11.5, fontWeight: 700, padding: "0 20px 0 6px" }}
                          >
                            <option value="Active">Active</option>
                            <option value="Inactive">Inactive</option>
                            <option value="Maintenance">Maint.</option>
                          </select>
                          <div className="cms-alloc-modal-chevron" style={{ right: 4 }}><ChevronDown size={12} /></div>
                        </div>

                        {/* Inline Add Button */}
                        <button
                          type="button"
                          className="cms-btn cms-btn-primary"
                          onClick={() => {
                            const chosen = getChosenOption(fAddCfg.sharingKey);
                            handleAddRoomsDirect(fc.floorIndex, chosen, fAddCfg.acType, fAddCfg.roomCount, fAddCfg.tariff, fAddCfg.status);
                          }}
                          style={{
                            height: 34,
                            padding: "0 12px",
                            fontSize: 11.5,
                            fontWeight: 800,
                            borderRadius: 6,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                            boxShadow: "0 1px 4px rgba(82, 110, 52, 0.2)",
                          }}
                        >
                          <Plus size={14} /> Add
                        </button>
                      </div>
                    </div>

                    {/* Configured Categories Table on this floor */}
                    {floorAllocs.length === 0 ? (
                      <div
                        style={{
                          padding: "16px",
                          textAlign: "center",
                          background: "var(--cms-subtle)",
                          borderRadius: 10,
                          border: "1.5px dashed var(--cms-border)",
                        }}
                      >
                        <p style={{ margin: 0, fontSize: 12, color: "var(--cms-muted)", fontWeight: 600 }}>
                          💡 No room categories added on {fc.floorLabel} yet. Select sharing layout &amp; AC / Non-AC above and click <strong style={{ color: "var(--cms-primary)" }}>"+ Add"</strong>.
                        </p>
                      </div>
                    ) : (
                      <div style={{ overflowX: "auto", borderRadius: 8, border: "1px solid var(--cms-border)" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                          <thead>
                            <tr style={{ background: "var(--cms-subtle)", borderBottom: "1px solid var(--cms-border)" }}>
                              <th style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)", width: 28 }}>#</th>
                              <th style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)" }}>Sharing Layout</th>
                              <th style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)", width: 110 }}>Classification</th>
                              <th style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)", width: 115 }}>Rooms (Qty)</th>
                              <th style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)", width: 115 }}>Floor</th>
                              <th style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)", width: 105 }}>Monthly Tariff</th>
                              <th style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)", width: 95 }}>Status</th>
                              <th style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)" }}>Bed Capacity</th>
                              <th style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)" }}>Room Numbers</th>
                              <th style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)", textAlign: "center", width: 44 }}>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {floorAllocs.map((alloc, aIdx) => {
                              const isAc = alloc.acType === "AC";
                              const rCount = Number(alloc.rooms || 0);
                              const cap = Number(alloc.capacity || 1);
                              const tBeds = rCount * cap;

                              // Compute room numbers for this slice
                              let startSlice = 0;
                              for (let k = 0; k < aIdx; k++) {
                                startSlice += Number(floorAllocs[k].rooms || 0);
                              }
                              const slicePills = floorRoomPills.slice(startSlice, startSlice + rCount);
                              const startRNum = slicePills[0]?.roomNum;
                              const endRNum = slicePills[slicePills.length - 1]?.roomNum;
                              const roomRangeStr = rCount === 1 ? `Room #${startRNum}` : `Rooms #${startRNum}–#${endRNum}`;

                              return (
                                <tr key={alloc.id || aIdx} style={{ borderBottom: "1px solid var(--cms-border)" }}>
                                  <td style={{ padding: "7px 10px", fontWeight: 700, color: "var(--cms-muted)" }}>{aIdx + 1}</td>
                                  {/* Sharing Layout Dropdown */}
                                  <td style={{ padding: "7px 10px" }}>
                                    <select
                                      value={String(cap)}
                                      onChange={(e) => updateFloorCategory(fc.floorIndex, alloc.id, { capacity: Number(e.target.value) })}
                                      style={{
                                        padding: "3px 6px",
                                        borderRadius: 6,
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                        border: "1px solid var(--cms-border)",
                                        background: "var(--cms-surface)",
                                        color: "var(--cms-text)",
                                        cursor: "pointer",
                                      }}
                                    >
                                      {sharingOptions.map((opt) => (
                                        <option key={opt.key} value={String(opt.capacity)}>
                                          {opt.icon} {opt.label} ({opt.capacity} Bed{opt.capacity > 1 ? "s" : ""})
                                        </option>
                                      ))}
                                      {!sharingOptions.some((o) => Number(o.capacity) === Number(cap)) && (
                                        <option value={String(cap)}>
                                          🛏️x{cap} {cap}-Share ({cap} Beds)
                                        </option>
                                      )}
                                    </select>
                                  </td>
                                  {/* Classification Dropdown */}
                                  <td style={{ padding: "7px 10px" }}>
                                    <select
                                      value={alloc.acType}
                                      onChange={(e) => updateFloorCategory(fc.floorIndex, alloc.id, { acType: e.target.value })}
                                      style={{
                                        padding: "3px 6px",
                                        borderRadius: 6,
                                        fontSize: 11,
                                        fontWeight: 800,
                                        border: isAc ? "1px solid #2563eb" : "1px solid #64748b",
                                        background: isAc ? "rgba(37,99,235,0.08)" : "rgba(100,116,139,0.08)",
                                        color: isAc ? "#2563eb" : "#334155",
                                        cursor: "pointer",
                                      }}
                                    >
                                      <option value="AC">❄️ AC Room</option>
                                      <option value="Non-AC">💨 Non-AC Room</option>
                                    </select>
                                  </td>
                                  {/* Rooms Stepper */}
                                  <td style={{ padding: "7px 10px" }}>
                                    <div style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                      <button
                                        type="button"
                                        disabled={rCount <= 1}
                                        onClick={() => updateFloorCategory(fc.floorIndex, alloc.id, { rooms: Math.max(1, rCount - 1) })}
                                        style={{
                                          width: 22,
                                          height: 24,
                                          borderRadius: 4,
                                          border: "1px solid var(--cms-border)",
                                          background: "var(--cms-surface)",
                                          color: "var(--cms-text)",
                                          fontWeight: 800,
                                          cursor: rCount <= 1 ? "not-allowed" : "pointer",
                                          opacity: rCount <= 1 ? 0.5 : 1,
                                        }}
                                      >
                                        -
                                      </button>
                                      <input
                                        type="number"
                                        min={1}
                                        max={100}
                                        value={rCount}
                                        className="cms-stepper-input"
                                        onChange={(e) => {
                                          const v = Math.max(1, parseInt(e.target.value, 10) || 1);
                                          updateFloorCategory(fc.floorIndex, alloc.id, { rooms: v });
                                        }}
                                        style={{
                                          width: 38,
                                          height: 24,
                                          lineHeight: "24px",
                                          textAlign: "center",
                                          fontSize: 12,
                                          fontWeight: 800,
                                          borderRadius: 4,
                                          border: "1px solid var(--cms-border)",
                                          background: "var(--cms-surface)",
                                          color: "var(--cms-text)",
                                          boxSizing: "border-box",
                                          padding: 0,
                                        }}
                                      />
                                      <button
                                        type="button"
                                        onClick={() => updateFloorCategory(fc.floorIndex, alloc.id, { rooms: rCount + 1 })}
                                        style={{
                                          width: 22,
                                          height: 24,
                                          borderRadius: 4,
                                          border: "1px solid var(--cms-border)",
                                          background: "var(--cms-surface)",
                                          color: "var(--cms-text)",
                                          fontWeight: 800,
                                          cursor: "pointer",
                                        }}
                                      >
                                        +
                                      </button>
                                    </div>
                                  </td>
                                  {/* Floor Selection */}
                                  <td style={{ padding: "7px 10px" }}>
                                    <select
                                      value={String(fc.floorIndex)}
                                      onChange={(e) => handleMoveCategoryFloor(fc.floorIndex, Number(e.target.value), alloc.id)}
                                      style={{
                                        padding: "3px 6px",
                                        borderRadius: 6,
                                        fontSize: 11,
                                        fontWeight: 700,
                                        border: "1px solid var(--cms-border)",
                                        background: "var(--cms-surface)",
                                        color: "var(--cms-text)",
                                        cursor: "pointer",
                                        maxWidth: 105,
                                      }}
                                    >
                                      {floorConfigs.map((fOption) => (
                                        <option key={fOption.floorIndex} value={String(fOption.floorIndex)}>
                                          {fOption.floorLabel}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  {/* Monthly Tariff */}
                                  <td style={{ padding: "7px 10px" }}>
                                    <input
                                      value={alloc.tariff || ""}
                                      onChange={(e) => updateFloorCategory(fc.floorIndex, alloc.id, { tariff: e.target.value })}
                                      style={{
                                        width: 95,
                                        height: 24,
                                        fontSize: 11,
                                        fontWeight: 700,
                                        borderRadius: 4,
                                        border: "1px solid var(--cms-border)",
                                        background: "var(--cms-surface)",
                                        color: "var(--cms-text)",
                                        padding: "0 4px",
                                      }}
                                    />
                                  </td>
                                  {/* Status */}
                                  <td style={{ padding: "7px 10px" }}>
                                    <select
                                      value={alloc.status || "Active"}
                                      onChange={(e) => updateFloorCategory(fc.floorIndex, alloc.id, { status: e.target.value })}
                                      style={{
                                        padding: "3px 6px",
                                        borderRadius: 6,
                                        fontSize: 11,
                                        fontWeight: 700,
                                        border: "1px solid var(--cms-border)",
                                        background: "var(--cms-surface)",
                                        color: "var(--cms-text)",
                                        cursor: "pointer",
                                      }}
                                    >
                                      <option value="Active">Active</option>
                                      <option value="Inactive">Inactive</option>
                                      <option value="Maintenance">Maint.</option>
                                    </select>
                                  </td>
                                  {/* Bed Capacity with live badges */}
                                  <td style={{ padding: "7px 10px" }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                                      <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--cms-text)" }}>
                                        {tBeds} Beds ({cap} B/Rm)
                                      </span>
                                      <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
                                        {Array.from({ length: Math.min(cap, 4) }, (_, bi) => (
                                          <span
                                            key={bi}
                                            style={{
                                              fontSize: 9.5,
                                              padding: "1px 5px",
                                              borderRadius: 4,
                                              background: "var(--cms-green-soft)",
                                              color: "var(--cms-green)",
                                              border: "1px solid var(--cms-green)",
                                              fontWeight: 700,
                                            }}
                                          >
                                            BED-{bi + 1}
                                          </span>
                                        ))}
                                        {cap > 4 && <span style={{ fontSize: 9.5, color: "var(--cms-muted)" }}>+{cap - 4}</span>}
                                      </div>
                                    </div>
                                  </td>
                                  {/* Room Numbers */}
                                  <td style={{ padding: "7px 10px", fontSize: 11.5, fontWeight: 700, color: "var(--cms-primary)" }}>
                                    {roomRangeStr}
                                  </td>
                                  {/* Action (Remove unsaved configuration) */}
                                  <td style={{ padding: "7px 10px", textAlign: "center" }}>
                                    <button
                                      type="button"
                                      onClick={() => removeFloorCategory(fc.floorIndex, alloc.id)}
                                      title="Remove this configuration from floor"
                                      style={{
                                        background: "transparent",
                                        border: "none",
                                        cursor: "pointer",
                                        color: "var(--cms-red, #ef4444)",
                                        padding: "3px",
                                        display: "inline-flex",
                                        alignItems: "center",
                                      }}
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Generated Room Pills Preview */}
                    {floorRooms > 0 && (
                      <div style={{ padding: "8px 10px", background: "var(--cms-subtle)", borderRadius: 8, border: "1px dashed var(--cms-border)" }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--cms-text)", marginBottom: 6 }}>
                          Generated Rooms on {fc.floorLabel} ({floorRooms} Rooms • {floorBeds} Beds):
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {floorRoomPills.map((rp) => {
                            const isAc = rp.ac === "AC";
                            return (
                              <span
                                key={rp.roomNum}
                                style={{
                                  padding: "3px 8px",
                                  borderRadius: 6,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  background: isAc ? "rgba(37, 99, 235, 0.08)" : "rgba(100, 116, 139, 0.08)",
                                  border: isAc ? "1px solid rgba(37, 99, 235, 0.3)" : "1px solid rgba(100, 116, 139, 0.3)",
                                  color: isAc ? "#2563eb" : "#334155",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                }}
                              >
                                <span>Room #{rp.roomNum}</span>
                                <span style={{ fontSize: 10, color: "var(--cms-muted)" }}>• {rp.categoryName}</span>
                                <span style={{ fontSize: 9.5, fontWeight: 800, padding: "1px 4px", borderRadius: 3, background: isAc ? "#2563eb" : "#475569", color: "#fff" }}>
                                  {isAc ? "AC" : "Non-AC"}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 5. Live Auto-Provisioned Beds Preview Box (Screenshot Style) */}
            <div className="cms-alloc-modal-field">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <label className="cms-alloc-modal-label" style={{ margin: 0 }}>
                  Auto-Provisioned Beds Preview ({bulkSummary.totBeds} Total Beds across {bulkSummary.totRooms} Room{bulkSummary.totRooms !== 1 ? "s" : ""})
                </label>
                <span style={{ fontSize: 11, color: "var(--cms-muted)", fontWeight: 600 }}>
                  ❄️ {bulkSummary.totAcBeds} AC Beds • 💨 {bulkSummary.totNonAcBeds} Non-AC Beds
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  maxHeight: 130,
                  overflowY: "auto",
                  padding: "8px 10px",
                  background: "var(--cms-subtle)",
                  borderRadius: 8,
                  border: "1px solid var(--cms-border)",
                }}
              >
                {bulkSummary.totRooms === 0 ? (
                  <span style={{ fontSize: 12, color: "var(--cms-muted)", fontStyle: "italic" }}>
                    Configure rooms on any floor above to preview generated beds.
                  </span>
                ) : (
                  floorConfigs.flatMap((fc) => computeFloorRoomPills(fc)).map((rp) => (
                    <div
                      key={`${rp.floorIndex}-${rp.roomNum}`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "4px 8px",
                        borderRadius: 6,
                        background: rp.ac === "AC" ? "rgba(37, 99, 235, 0.08)" : "rgba(100, 116, 139, 0.08)",
                        border: rp.ac === "AC" ? "1px solid rgba(37, 99, 235, 0.3)" : "1px solid rgba(100, 116, 139, 0.3)",
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    >
                      <strong style={{ color: "var(--cms-text)" }}>#{rp.roomNum}:</strong>
                      <span>{rp.ac === "AC" ? "❄️" : "💨"}</span>
                      {Array.from({ length: rp.capacity }, (_, bi) => (
                        <span
                          key={bi}
                          style={{
                            fontSize: 10,
                            padding: "2px 6px",
                            borderRadius: 4,
                            background: "var(--cms-green-soft)",
                            color: "var(--cms-green)",
                            border: "1px solid var(--cms-green)",
                            fontWeight: 700,
                          }}
                        >
                          BED-{bi + 1} • Available
                        </span>
                      ))}
                    </div>
                  ))
                )}
              </div>
              <p style={{ fontSize: 11, color: "var(--cms-muted)", margin: "4px 0 0 0" }}>
                All bed records will be automatically created in the database and linked to each generated room and floor.
              </p>
            </div>

            {/* 6. Multi-Floor Overview Card */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))",
                gap: 8,
                padding: "10px 14px",
                borderRadius: 10,
                background: "var(--cms-subtle)",
                border: "1px solid var(--cms-border)",
                textAlign: "center",
              }}
            >
              <div>
                <div style={{ fontSize: 10.5, color: "var(--cms-muted)", fontWeight: 700 }}>TOTAL FLOORS</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "var(--cms-text)", marginTop: 2 }}>{floorConfigs.length}</div>
              </div>
              <div>
                <div style={{ fontSize: 10.5, color: "var(--cms-muted)", fontWeight: 700 }}>TOTAL ROOMS</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "var(--cms-primary)", marginTop: 2 }}>{bulkSummary.totRooms}</div>
              </div>
              <div>
                <div style={{ fontSize: 10.5, color: "var(--cms-muted)", fontWeight: 700 }}>BED CAPACITY</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "var(--cms-text)", marginTop: 2 }}>{bulkSummary.totBeds} Beds</div>
              </div>
              <div>
                <div style={{ fontSize: 10.5, color: "var(--cms-muted)", fontWeight: 700 }}>AC ROOMS</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#2563eb", marginTop: 2 }}>{bulkSummary.totAc} ({bulkSummary.totAcBeds} Beds)</div>
              </div>
              <div>
                <div style={{ fontSize: 10.5, color: "var(--cms-muted)", fontWeight: 700 }}>NON-AC ROOMS</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#475569", marginTop: 2 }}>{bulkSummary.totNonAc} ({bulkSummary.totNonAcBeds} Beds)</div>
              </div>
            </div>

            {/* 7. Footer Buttons */}
            <div className="cms-alloc-modal-footer" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="cms-alloc-modal-cancel-btn"
                onClick={closeModal}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="cms-alloc-modal-submit-btn"
                disabled={isSubmitting || bulkSummary.totRooms === 0}
                style={bulkSummary.totRooms === 0 ? { opacity: 0.6, cursor: "not-allowed" } : {}}
                onClick={async () => {
                  if (!handleSaveRoomSharingConfig) return;
                  if (bulkSummary.totRooms === 0) {
                    showToast("Please add at least 1 room before saving.", "warning");
                    return;
                  }
                  setIsSubmitting(true);
                  try {
                    await handleSaveRoomSharingConfig({
                      block: selectedBlock,
                      floorConfigs,
                    });
                    closeModal();
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
              >
                {isSubmitting ? "Saving Room & Beds..." : "Save Room & Beds"}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

// Warden Modal (Matching Screenshot 2: exactly 3 fields)
function WardenModal({ modal, closeModal, blocks, wardens, candidateStaff, isTenantCollege = false, curCampusId = null, handleSaveWarden, showToast }) {
    const isView = modal.mode === "view";
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Dedicated load for Hostel department staff
    const [hostelStaff, setHostelStaff] = useState([]);
    useEffect(() => {
      let isMounted = true;
      if (isTenantCollege && !curCampusId) {
        setHostelStaff([]);
        return;
      }
      const campusParams = curCampusId ? { campusId: curCampusId } : undefined;
      // Fetch fresh Hostel department staff
      apiClient.get("/api/v1/staff?Department=hostel&pageSize=500", { params: campusParams, skipGlobalLoader: true, optionalAuth: true, skipErrorLog: true })
        .catch(() => apiClient.get("/api/v1/staff?Department=hostel", { params: campusParams, skipGlobalLoader: true, optionalAuth: true, skipErrorLog: true }))
        .then((res) => {
          if (isMounted && res?.data) {
            const items = extractCollection(res.data);
            if (Array.isArray(items) && items.length > 0) setHostelStaff(items);
          }
        })
        .catch(() => {});
      return () => { isMounted = false; };
    }, [isTenantCollege, curCampusId]);

    const effectiveStaff = useMemo(() => {
      const merged = [];
      const seen = new Set();
      const addStaff = (s) => {
        if (!s) return;
        const sId = Number(s.staffId || s.id);
        if (sId && !seen.has(sId)) {
          seen.add(sId);
          merged.push(s);
        }
      };
      (hostelStaff || []).forEach(addStaff);
      (candidateStaff || []).forEach(addStaff);
      return merged;
    }, [hostelStaff, candidateStaff]);

    // Warden candidates list strictly from Hostel & Warden staff
    const wardenCandidates = useMemo(() => {
      const list = [];
      const seen = new Set();
      const staffSource = (effectiveStaff && effectiveStaff.length > 0) ? effectiveStaff : [];

      staffSource.forEach((s) => {
        if (!s) return;
        const sId = Number(s.staffId || s.id);
        if (!sId || seen.has(sId)) return;

        const dept = String(s.department || s.departmentName || "").toLowerCase().trim();
        const desig = String(s.designation || s.role || "").toLowerCase().trim();

        // 1. HARD EXCLUSION: Reject non-warden roles (drivers, conductors, accountants, librarians, teachers, peons, etc.)
        const isExcluded = /driver|conductor|transport|librarian|accountant|accounts|finance|principal|electrician|plumber|mechanic|peon|cleaner|sweeper|cook|faculty|lecturer|professor/i.test(desig) ||
          /transport|library|accounts|finance/i.test(dept);
        if (isExcluded) return;

        // 2. HARD INCLUSION: Must be Warden, Assistant Warden, Chief Warden, Caretaker, or in Hostel department
        const isWarden = /warden|caretaker/i.test(desig) || dept.includes("hostel");
        if (!isWarden) return;

        seen.add(sId);
        const empId = s.employeeId || s.empId || s.code || `MNT-${sId}`;
        const fullName = [s.firstName, s.middleName, s.lastName].filter(Boolean).join(" ") || s.fullName || s.name || `Staff #${empId}`;

        // Find active blocks currently assigned to this warden (supports multiple hostels)
        const activeAssignments = wardens.filter(
          (w) => Number(w.staffId) === sId && String(w.status || "").toLowerCase() === "active"
        );
        const assignedBlocks = activeAssignments
          .map((w) => w.assignedHostels || w.blockName || (w.hostelId ? `Block #${w.hostelId}` : ""))
          .filter(Boolean);
        const assignedBlock = assignedBlocks.length > 0 ? Array.from(new Set(assignedBlocks)).join(", ") : null;

        list.push({
          staffId: sId,
          empId,
          name: fullName,
          designation: s.designation || s.role || "Hostel Warden",
          department: s.department || "Hostel",
          phone: s.mobileNumber || s.phone || s.mobile || s.primaryMobileNumber || "",
          email: s.email || "",
          assignedBlocks,
          assignedBlock,
          isAssigned: Boolean(assignedBlock),
        });
      });

      // If editing, ensure currently edited warden is in the list
      if (modal.mode === "edit" && modal.data) {
        const currStaffId = Number(modal.data.staffId);
        if (currStaffId && !list.some((c) => c.staffId === currStaffId)) {
          list.unshift({
            staffId: currStaffId,
            empId: modal.data.empId || `MNT-${currStaffId}`,
            name: modal.data.name,
            designation: modal.data.designation || "Hostel Warden",
            department: modal.data.department || "Hostel",
            phone: modal.data.phone || "",
            email: modal.data.email || "",
            assignedBlock: null,
            isAssigned: false,
          });
        }
      }

      // Sort alphabetically by name
      return list.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    }, [effectiveStaff, wardens, modal.mode, modal.data]);

    const [form, setForm] = useState(() => {
      if (modal.data) {
        return {
          ...modal.data,
          assignmentDate: modal.data.assignmentDate ? modal.data.assignmentDate.split("T")[0] : new Date().toISOString().split("T")[0],
          assignedHostels: modal.data.assignedHostels || modal.data.hostelName || modal.data.blockName || "",
          hostelId: modal.data.hostelId || "",
        };
      }
      return {
        staffId: "",
        empId: "",
        name: "",
        designation: "Hostel Warden",
        phone: "",
        email: "",
        assignedHostels: "",
        hostelId: "",
        assignmentDate: new Date().toISOString().split("T")[0],
        status: "Active",
      };
    });

    const handleCandidateChange = (selectedStaffId) => {
      const candidate = wardenCandidates.find((c) => String(c.staffId) === String(selectedStaffId));
      if (candidate) {
        setForm((prev) => ({
          ...prev,
          staffId: candidate.staffId,
          name: candidate.name,
          empId: candidate.empId,
          designation: candidate.designation,
          phone: candidate.phone,
          email: candidate.email,
        }));
      } else {
        setForm((prev) => ({
          ...prev,
          staffId: "",
          name: "",
          empId: "",
          designation: "",
          phone: "",
          email: "",
        }));
      }
    };

    return (
      <Modal
        title={
          isView
            ? `Warden Details: ${form.name}`
            : modal.mode === "edit"
            ? "Edit Warden"
            : "Assign Warden"
        }
        onClose={closeModal}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!form.staffId) {
              if (typeof showToast === "function") showToast("Please select a hostel warden.", "warning");
              return;
            }
            if (!form.assignedHostels && !form.hostelId) {
              if (typeof showToast === "function") showToast("Please select a hostel block.", "warning");
              return;
            }
            if (isSubmitting) return;
            setIsSubmitting(true);
            try {
              await handleSaveWarden(form);
              closeModal();
            } finally {
              setIsSubmitting(false);
            }
          }}
        >
          <div className="cms-alloc-modal-form">
            {/* 1. Select Hostel Warden * */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Select Hostel Warden <span style={{ color: "var(--cms-red)" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <select
                  required
                  disabled={isView}
                  value={form.staffId ? String(form.staffId) : ""}
                  onChange={(e) => handleCandidateChange(e.target.value)}
                  className="cms-alloc-modal-select"
                  style={{ color: form.name ? "var(--cms-text)" : "var(--cms-muted)" }}
                >
                  <option value="" disabled>
                    {wardenCandidates.length === 0 ? "No hostel warden staff found..." : "Select Hostel Warden..."}
                  </option>
                  {wardenCandidates.map((c) => (
                    <option key={c.staffId} value={String(c.staffId)}>
                      {c.name} ({c.empId} • {c.designation}{c.assignedBlock ? ` • Assigned: ${c.assignedBlock}` : ""})
                    </option>
                  ))}
                </select>
                <div className="cms-alloc-modal-chevron">
                  <ChevronDown size={16} />
                </div>
              </div>
              <p style={{ fontSize: 11, color: "var(--cms-muted)", margin: "3px 0 0 0" }}>
                Dedicated Hostel Warden directory loaded for assignment.
              </p>
            </div>

            {/* 2. Select Hostel Block * */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Select Hostel Block <span style={{ color: "var(--cms-red)" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <select
                  required
                  disabled={isView}
                  value={form.assignedHostels}
                  onChange={(e) => {
                    const blk = blocks.find((b) => b.name === e.target.value || String(b.id) === e.target.value);
                    setForm({
                      ...form,
                      assignedHostels: blk ? blk.name : e.target.value,
                      hostelId: blk ? blk.id : form.hostelId,
                    });
                  }}
                  className="cms-alloc-modal-select"
                  style={{ color: form.assignedHostels ? "var(--cms-text)" : "var(--cms-muted)" }}
                >
                  <option value="" disabled>Select hostel block...</option>
                  {blocks.map((b) => {
                    const currentWarden = wardens.find(
                      (w) => (w.assignedHostels === b.name || Number(w.hostelId) === Number(b.id)) && (w.status || "").toLowerCase() === "active"
                    );
                    const isCurrentThisWarden = currentWarden && Number(currentWarden.staffId) === Number(form.staffId);
                    return (
                      <option key={b.id || b.name} value={b.name}>
                        {b.name} ({b.type} Hostel){isCurrentThisWarden ? " (Currently assigned to this warden)" : currentWarden ? ` - Current: ${currentWarden.name}` : ""}
                      </option>
                    );
                  })}
                </select>
                <div className="cms-alloc-modal-chevron">
                  <ChevronDown size={16} />
                </div>
              </div>
            </div>

            {/* 3. Assignment Date */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Assignment Date
              </label>
              <input
                type="date"
                disabled={isView}
                value={form.assignmentDate || new Date().toISOString().split("T")[0]}
                onChange={(e) => setForm({ ...form, assignmentDate: e.target.value })}
                className="cms-alloc-modal-input"
              />
            </div>
          </div>

          {/* Footer buttons matching Screenshot 3 */}
          <div className="cms-alloc-modal-footer">
            <button
              type="button"
              className="cms-alloc-modal-cancel-btn"
              onClick={closeModal}
              disabled={isSubmitting}
            >
              {isView ? "Close" : "Cancel"}
            </button>
            {!isView && (
              <button
                type="submit"
                disabled={isSubmitting}
                className="cms-alloc-modal-submit-btn"
                style={isSubmitting ? { opacity: 0.6, cursor: "not-allowed" } : {}}
              >
                {isSubmitting ? "Saving..." : "Save"}
              </button>
            )}
          </div>
        </form>
      </Modal>
    );
  }

;

// Student Allocation Modal - Matches Screenshot 2 exactly
function AllocationModal({
  modal,
  closeModal,
  blocks,
  rooms,
  beds,
  categories = [],
  feeConfigs = [],
  allocations,
  transfers = [],
  candidateAdmissions,
  candidateStudents,
  canAccessAdminEndpoints = false,
  isTenantCollege = false,
  curCampusId = null,
  handleSaveAllocation,
  handleSaveStudentAllocationFee,
  showToast,
}) {
    const isView = modal.mode === "view";
    const isEdit = modal.mode === "edit";
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isFeeManualOverride, setIsFeeManualOverride] = useState(() => Boolean(modal.data?.isFeeOverridden));
    const [customFeeInput, setCustomFeeInput] = useState(() => {
      if (
        modal.data?.isFeeOverridden &&
        modal.data?.customMonthlyFee !== null &&
        modal.data?.customMonthlyFee !== undefined
      ) {
        return String(modal.data.customMonthlyFee);
      }
      if (
        modal.data?.isFeeConfigured &&
        modal.data?.monthlyFee !== "" &&
        modal.data?.monthlyFee !== null &&
        modal.data?.monthlyFee !== undefined
      ) {
        return String(modal.data.monthlyFee);
      }
      return "";
    });
    const [feeAdjustmentInput, setFeeAdjustmentInput] = useState(() => {
      if (modal.data?.isFeeOverridden && Number.isFinite(Number(modal.data?.feeAdjustment))) {
        return String(Number(modal.data.feeAdjustment));
      }
      return "0";
    });
    const [feeEditActive, setFeeEditActive] = useState(() => !isView);
    const [feeSaveError, setFeeSaveError] = useState("");
    const [feeSaveSuccess, setFeeSaveSuccess] = useState("");
    const [isSavingFeeOnly, setIsSavingFeeOnly] = useState(false);
    const [form, setForm] = useState(() => {
      if (!modal.data) {
        return {
          admissionNo: "",
          studentName: "",
          blockName: "",
          blockCode: "",
          hostelId: null,
          floor: "",
          room: "",
          roomId: null,
          bed: "",
          bedId: null,
          prevBedId: null,
          joinDate: getTodayDateStr(),
          status: "Active",
        };
      }
      const d = modal.data;
      const matchedBlk = blocks.find(
        (b) =>
          (d.hostelId && Number(b.id) === Number(d.hostelId)) ||
          (d.blockName && b.name === d.blockName) ||
          (d.blockCode && b.code === d.blockCode)
      );
      const rawRoom = cleanRoomNumber(d.roomNumber || d.room);
      const matchedRm = rooms.find(
        (r) =>
          (d.roomId && Number(r.id) === Number(d.roomId)) ||
          (matchedBlk &&
            Number(r.hostelId) === Number(matchedBlk.id) &&
            rawRoom &&
            cleanRoomNumber(r.roomNo || r.roomNumber) === rawRoom)
      );
      const resolvedFloor = d.floor
        ? normalizeFloorName(d.floor)
        : matchedRm?.floor
        ? normalizeFloorName(matchedRm.floor)
        : "";
      const resolvedRoomNo = matchedRm ? cleanRoomNumber(matchedRm.roomNo || matchedRm.roomNumber) : rawRoom;
      const matchedBd = beds.find(
        (b) =>
          (d.bedId && Number(b.id) === Number(d.bedId)) ||
          (matchedRm &&
            Number(b.roomId) === Number(matchedRm.id) &&
            (b.bedNumber === d.bed || b.bedNumber === d.bedDisplay))
      );
      return {
        ...d,
        blockName: matchedBlk?.name || d.blockName || "",
        blockCode: matchedBlk?.code || d.blockCode || "",
        hostelId: matchedBlk?.id || d.hostelId || null,
        floor: resolvedFloor,
        room: resolvedRoomNo || "",
        roomId: matchedRm?.id || d.roomId || null,
        bed: matchedBd?.bedNumber || d.bedNumber || (d.bed && d.bed !== "-" ? d.bed : ""),
        bedId: matchedBd?.id || d.bedId || null,
        prevBedId: matchedBd?.id || d.bedId || null,
        joinDate: d.joinDate && d.joinDate !== "-" ? d.joinDate : getTodayDateStr(),
        status: d.status || "Active",
      };
    });

    const [studentSearch, setStudentSearch] = useState(modal.data?.studentName || "");
    const [isStudentDropdownOpen, setIsStudentDropdownOpen] = useState(false);

    // Map of active/allocated hostel allocations by student ID and admission number
    const activeAllocationsMap = useMemo(() => {
      const map = new Map();
      allocations.forEach((a) => {
        if (isActiveAllocationStatus(a.status) && (modal.mode !== "edit" || Number(a.id) !== Number(modal.data?.id))) {
          if (a.studentId) map.set(String(a.studentId), a);
          if (a.admissionNo) map.set(String(a.admissionNo).trim().toLowerCase(), a);
        }
      });
      return map;
    }, [allocations, modal.mode, modal.data?.id]);

    // Set of students who vacated their room & bed (must never appear in candidate selection)
    const vacatedStudentsSet = useMemo(() => {
      const set = new Set();
      const addKeys = (sid, adm, name) => {
        if (sid) {
          set.add(String(sid));
          set.add(`sid-${sid}`);
        }
        if (adm) {
          const raw = String(adm).trim().toLowerCase();
          set.add(raw);
          set.add(`adm-${raw}`);
          const stripped = raw.replace(/[^a-z0-9]/gi, "");
          if (stripped) set.add(stripped);
        }
        if (name) {
          const rawName = String(name).trim().toLowerCase();
          set.add(rawName);
          set.add(`name-${rawName}`);
        }
      };

      // 1. From allocations state: any record with Vacated status or isVacated flag
      if (Array.isArray(allocations)) {
        allocations.forEach((a) => {
          const st = String(a.status || "").trim().toLowerCase();
          if (st.includes("vacat") || a.isVacated || (a.isActive === false && st !== "active")) {
            addKeys(a.studentId, a.admissionNo, a.studentName);
          }
        });
      }

      // 2. From transfers list: any request with actionType/requestType 'Vacate' or status 'Vacated'
      if (Array.isArray(transfers)) {
        transfers.forEach((t) => {
          const reqType = String(t.requestType || t.actionType || "").toLowerCase();
          const st = String(t.status || t.approvalStatus || "").toLowerCase();
          if (reqType.includes("vacat") || st.includes("vacat")) {
            addKeys(t.studentId, t.admissionNo, t.studentName);
          }
        });
      }

      // If student has a currently active allocation, remove them from vacated set
      activeAllocationsMap.forEach((alloc) => {
        if (alloc.studentId) {
          set.delete(String(alloc.studentId));
          set.delete(`sid-${alloc.studentId}`);
        }
        if (alloc.admissionNo) {
          const raw = String(alloc.admissionNo).trim().toLowerCase();
          set.delete(raw);
          set.delete(`adm-${raw}`);
          const stripped = raw.replace(/[^a-z0-9]/gi, "");
          if (stripped) set.delete(stripped);
        }
        if (alloc.studentName) {
          const rawName = String(alloc.studentName).trim().toLowerCase();
          set.delete(rawName);
          set.delete(`name-${rawName}`);
        }
      });

      return set;
    }, [allocations, transfers, activeAllocationsMap]);

    // Fallback load for admissions & students if not yet loaded in parent state
    const [modalAdmissions, setModalAdmissions] = useState([]);
    const [modalStudents, setModalStudents] = useState([]);

    useEffect(() => {
      let cancelled = false;
      if (isTenantCollege && !curCampusId) {
        setModalAdmissions([]);
        setModalStudents([]);
        return;
      }
      const needAdm = !candidateAdmissions || candidateAdmissions.length === 0;
      const needStu = !candidateStudents || candidateStudents.length === 0;
      const campusParams = curCampusId ? { campusId: curCampusId } : undefined;
      if (canAccessAdminEndpoints && (needAdm || needStu)) {
        Promise.allSettled([
          needAdm ? apiClient.get("/api/v1/student-admissions", { params: campusParams, skipGlobalLoader: true, skipErrorLog: true }).catch(() => null) : Promise.resolve(null),
          needStu ? (
            apiClient.get("/api/v1/students/active", { params: campusParams, skipGlobalLoader: true, skipErrorLog: true })
              .catch(() => apiClient.get("/api/v1/students?pageSize=500", { params: campusParams, skipGlobalLoader: true, skipErrorLog: true }).catch(() => null))
          ) : Promise.resolve(null),
          needStu ? (
            apiClient.get("/api/v1/certificates/students-dropdown", { params: campusParams, skipGlobalLoader: true, skipErrorLog: true }).catch(() => null)
          ) : Promise.resolve(null),
        ]).then(([admR, stuActiveR, stuCertR]) => {
          if (cancelled) return;
          if (admR?.status === "fulfilled" && admR.value?.data) {
            const c = extractCollection(admR.value.data);
            if (Array.isArray(c) && c.length > 0) setModalAdmissions(c);
          }
          let combinedStudents = [];
          if (stuActiveR?.status === "fulfilled" && stuActiveR.value?.data) {
            const act = extractCollection(stuActiveR.value.data);
            if (Array.isArray(act) && act.length > 0) {
              combinedStudents = act.map((s) => ({ ...s, isEnrolled: true }));
            }
          }
          if (stuCertR?.status === "fulfilled" && stuCertR.value?.data) {
            const cert = extractCollection(stuCertR.value.data);
            if (Array.isArray(cert) && cert.length > 0) {
              const existingIds = new Set(combinedStudents.map((s) => Number(s.studentId || s.id)));
              cert.forEach((cs) => {
                const csId = Number(cs.studentId || cs.id);
                if (!csId || !existingIds.has(csId)) {
                  combinedStudents.push({ ...cs, isEnrolled: !isUnenrolledAdmissionCandidate(cs) });
                }
              });
            }
          }
          if (combinedStudents.length > 0) {
            setModalStudents(combinedStudents);
          }
        }).catch(() => {});
      }
      return () => { cancelled = true; };
    }, [canAccessAdminEndpoints, candidateAdmissions, candidateStudents]);

    const effectiveAdmissions = useMemo(() => {
      return (candidateAdmissions && candidateAdmissions.length > 0) ? candidateAdmissions : modalAdmissions;
    }, [candidateAdmissions, modalAdmissions]);

    const effectiveStudents = useMemo(() => {
      return (candidateStudents && candidateStudents.length > 0) ? candidateStudents : modalStudents;
    }, [candidateStudents, modalStudents]);

    // Student candidate suggestions: prioritized by Hostel opt-in during admission
    const allCandidates = useMemo(() => {
      if (isTenantCollege && !curCampusId) {
        return [];
      }

      const admissionsMap = new Map();
      const registerAdmission = (ca) => {
        if (!ca) return;
        const sId = getVal(ca, "studentId", "StudentId", "id", "Id", "studentAdmissionId", "StudentAdmissionId", "admissionId", "AdmissionId");
        if (sId) admissionsMap.set(String(sId), ca);
        const admNo = getVal(ca, "admissionNo", "AdmissionNo", "admissionNumber", "AdmissionNumber", "regNo", "RegNo");
        if (admNo) {
          const rawStr = String(admNo).trim().toLowerCase();
          admissionsMap.set(rawStr, ca);
          admissionsMap.set(rawStr.replace(/[^a-z0-9]/gi, ""), ca);
        }
        const sName = getVal(ca, "studentName", "StudentName", "fullName", "FullName") || [getVal(ca, "firstName", "FirstName"), getVal(ca, "lastName", "LastName")].filter(Boolean).join(" ");
        if (sName) {
          admissionsMap.set(sName.trim().toLowerCase(), ca);
        }
      };

      if (Array.isArray(effectiveAdmissions)) {
        effectiveAdmissions.forEach(registerAdmission);
      }

      const checkHostelOpted = (student, admission) => {
        const sId = getVal(student, "studentId", "StudentId", "id", "Id") || getVal(admission, "studentId", "StudentId", "id", "Id");
        const rawAdmNo = String(getVal(student, "admissionNo", "AdmissionNo", "admissionNumber", "AdmissionNumber") || getVal(admission, "admissionNo", "AdmissionNo", "admissionNumber", "AdmissionNumber") || "").trim();
        const sName = String(getVal(student, "studentName", "StudentName", "fullName", "FullName") || getVal(admission, "studentName", "StudentName", "fullName", "FullName") || "").trim().toLowerCase();

        const adm = admission
          || (sId ? admissionsMap.get(String(sId)) : null)
          || (rawAdmNo ? admissionsMap.get(rawAdmNo.toLowerCase()) : null)
          || (rawAdmNo ? admissionsMap.get(rawAdmNo.replace(/[^a-z0-9]/gi, "").toLowerCase()) : null)
          || (sName ? admissionsMap.get(sName) : null);

        const sources = [admission, adm, student].filter(Boolean);

        let isHostel = false;
        let isDayScholar = false;
        let prefBlock = "";
        let prefRoom = "";
        let prefHostelId = "";

        for (const src of sources) {
          const typeVal = String(getVal(src, "studentType", "StudentType", "facilityType", "FacilityType", "residential", "Residential", "residentialType", "ResidentialType", "residence", "Residence", "residentialStatus", "ResidentialStatus", "studentCategory", "StudentCategory") || "").trim().toLowerCase();
          if (["hostel", "residential", "hosteller", "residence"].includes(typeVal)) {
            isHostel = true;
          }
          if (["non-residential", "non residential", "day scholar", "dayscholar", "day-scholar"].includes(typeVal)) {
            isDayScholar = true;
          }

          const isRes = src.isResidential ?? src.IsResidential;
          if (isRes === true || isRes === 1 || String(isRes).toLowerCase() === "true" || String(isRes).toLowerCase() === "yes") {
            isHostel = true;
          }
          if (isRes === false || isRes === 0 || String(isRes).toLowerCase() === "false" || String(isRes).toLowerCase() === "no") {
            isDayScholar = true;
          }

          const hReq = String(getVal(src, "hostelRequired", "HostelRequired", "isHostelRequired", "IsHostelRequired") || "").trim().toLowerCase();
          if (["yes", "true", "1", "y"].includes(hReq)) {
            isHostel = true;
          }
          if (["no", "false", "0", "n"].includes(hReq)) {
            isDayScholar = true;
          }

          const tReq = String(getVal(src, "transportRequired", "TransportRequired") || "").trim().toLowerCase();
          if (["yes", "true", "1", "y"].includes(tReq)) {
            isDayScholar = true;
          }

          const hId = getVal(src, "hostelId", "HostelId", "hostelBlockId", "HostelBlockId");
          if (hId && String(hId) !== "0" && String(hId).trim() !== "" && String(hId).toLowerCase() !== "null" && String(hId).toLowerCase() !== "none") {
            isHostel = true;
            prefHostelId = String(hId);
          }

          const hBlock = getVal(src, "hostelBlock", "HostelBlock", "fetchedHostelBlock", "FetchedHostelBlock", "hostelBlockName", "HostelBlockName", "blockName", "BlockName", "block", "Block");
          if (hBlock && String(hBlock).trim() !== "" && String(hBlock).toLowerCase() !== "none" && String(hBlock).toLowerCase() !== "null") {
            isHostel = true;
            if (!prefBlock) prefBlock = String(hBlock).trim();
          }

          const hRoom = getVal(src, "hostelRoom", "HostelRoom", "fetchedHostelRoom", "FetchedHostelRoom", "hostelRoomName", "HostelRoomName", "roomTypeName", "RoomTypeName", "roomType", "RoomType");
          if (hRoom && String(hRoom).trim() !== "" && String(hRoom).toLowerCase() !== "none" && String(hRoom).toLowerCase() !== "null") {
            isHostel = true;
            if (!prefRoom) prefRoom = String(hRoom).trim();
          }
        }

        // Strictly enforce: if student is a day scholar and did not choose hostel block/room, they are not hostel-opted
        if (isDayScholar && !prefBlock && !prefRoom && !prefHostelId) {
          isHostel = false;
        }

        if (prefBlock && blocks && blocks.length > 0) {
          const blkMatch = blocks.find((b) => String(b.id) === String(prefBlock) || b.code?.toLowerCase() === prefBlock.toLowerCase() || b.name?.toLowerCase() === prefBlock.toLowerCase());
          if (blkMatch) {
            prefBlock = blkMatch.name;
            prefHostelId = String(blkMatch.id);
          }
        }

        return { isHostel, isDayScholar, prefBlock, prefRoom, prefHostelId, adm };
      };

      const hostelCandidates = [];
      const seen = new Set();

      const processCandidate = (st, admissionObj = null) => {
        let sId = getVal(st, "studentId", "StudentId");
        if (!sId && st) {
          sId = getVal(st, "id", "Id");
        }
        let admNo = getVal(st, "admissionNo", "AdmissionNo", "admissionNumber", "AdmissionNumber") || getVal(admissionObj, "admissionNo", "AdmissionNo", "admissionNumber", "AdmissionNumber") || "";
        const sName = getVal(st, "studentName", "StudentName", "fullName", "FullName")
          || [getVal(st, "firstName", "FirstName"), getVal(st, "middleName", "MiddleName"), getVal(st, "lastName", "LastName")].filter(Boolean).join(" ")
          || getVal(admissionObj, "studentName", "StudentName", "fullName", "FullName")
          || [getVal(admissionObj, "firstName", "FirstName"), getVal(admissionObj, "middleName", "MiddleName"), getVal(admissionObj, "lastName", "LastName")].filter(Boolean).join(" ");

        let rawNumericId = sId && !isNaN(Number(sId)) && Number(sId) > 0 ? Number(sId) : null;
        let isEnrolled = false;
        let numericStudentId = null;

        // Verify if candidate is genuinely enrolled in the Students master table
        const isUnenrolled = isUnenrolledAdmissionCandidate(st || admissionObj);
        if (st && rawNumericId && !isUnenrolled && st.isEnrolled !== false) {
          isEnrolled = true;
          numericStudentId = rawNumericId;
        }

        // If from admissionObj or an unenrolled candidate, try to match to a genuine enrolled student in Students
        if (admissionObj || isUnenrolled) {
          if (Array.isArray(effectiveStudents) && effectiveStudents.length > 0) {
            const matchedEnrolled = effectiveStudents.find((es) => {
              if (isUnenrolledAdmissionCandidate(es)) return false;
              const esId = Number(getVal(es, "studentId", "StudentId", "id", "Id"));
              if (!esId) return false;
              const esAdm = String(getVal(es, "admissionNo", "AdmissionNo", "admissionNumber", "AdmissionNumber") || "").trim().toLowerCase();
              const esName = String(getVal(es, "studentName", "StudentName", "fullName", "FullName") || "").trim().toLowerCase();
              return (admNo && esAdm && esAdm === String(admNo).trim().toLowerCase()) ||
                     (sName && esName && esName === String(sName).trim().toLowerCase());
            });
            if (matchedEnrolled) {
              numericStudentId = Number(getVal(matchedEnrolled, "studentId", "StudentId", "id", "Id"));
              isEnrolled = true;
              if (!admNo && matchedEnrolled.admissionNo) admNo = matchedEnrolled.admissionNo;
            }
          }
        }

        const cleanNameKey = sName ? `name-${String(sName).trim().toLowerCase()}` : null;
        const cleanAdmKey = admNo ? `adm-${String(admNo).trim().toLowerCase()}` : null;
        const cleanSidKey = numericStudentId ? `sid-${numericStudentId}` : null;

        const dedupeKey = cleanSidKey || cleanAdmKey || cleanNameKey;
        if (!dedupeKey || seen.has(dedupeKey)) return;
        if (cleanSidKey && seen.has(cleanSidKey)) return;
        if (cleanAdmKey && seen.has(cleanAdmKey)) return;
        if (cleanNameKey && seen.has(cleanNameKey)) return;

        // CRITICAL REQUIREMENT: Once a student vacates their room/bed, their name must NOT appear in candidate selection
        const isVacatedStudent =
          (cleanSidKey && vacatedStudentsSet.has(cleanSidKey)) ||
          (numericStudentId && vacatedStudentsSet.has(String(numericStudentId))) ||
          (cleanAdmKey && vacatedStudentsSet.has(cleanAdmKey)) ||
          (admNo && vacatedStudentsSet.has(String(admNo).trim().toLowerCase())) ||
          (admNo && vacatedStudentsSet.has(String(admNo).trim().toLowerCase().replace(/[^a-z0-9]/gi, ""))) ||
          (cleanNameKey && vacatedStudentsSet.has(cleanNameKey)) ||
          (sName && vacatedStudentsSet.has(String(sName).trim().toLowerCase()));

        if (isVacatedStudent) {
          return;
        }

        // Check active allocation status for this student
        const existingAlloc = (numericStudentId && activeAllocationsMap.get(String(numericStudentId))) ||
                              (admNo && activeAllocationsMap.get(String(admNo).trim().toLowerCase())) || null;
        const isAllocated = Boolean(existingAlloc);

        const optCheck = checkHostelOpted(st, admissionObj);

        // HARD REQUIREMENT: Day scholars must never appear. Only students who selected hostel in admissions or active residents!
        if (optCheck.isDayScholar && !isAllocated && !optCheck.prefBlock && !optCheck.prefRoom) {
          return;
        }
        if (!optCheck.isHostel && !isAllocated) {
          return;
        }

        seen.add(dedupeKey);
        if (cleanSidKey) seen.add(cleanSidKey);
        if (cleanAdmKey) seen.add(cleanAdmKey);
        if (cleanNameKey) seen.add(cleanNameKey);

        const fullName = sName || (admNo ? `Student #${admNo}` : (numericStudentId ? `Student #${numericStudentId}` : "Student"));

        const cls = getVal(st, "programName", "ProgramName", "courseName", "CourseName", "sectionName", "SectionName", "groupName", "GroupName")
          || getVal(admissionObj, "programName", "ProgramName", "courseName", "CourseName", "branchName", "BranchName", "className", "ClassName")
          || (isEnrolled ? "Enrolled Student" : "Admission Applicant");

        const allocatedRoomDesc = existingAlloc
          ? `${existingAlloc.blockName || "Hostel"} • Room #${existingAlloc.room || existingAlloc.roomId || "-"}${existingAlloc.bed ? ` (Bed ${existingAlloc.bed})` : ""}`
          : "";

        const cand = {
          id: numericStudentId || admNo || dedupeKey,
          studentId: numericStudentId,
          name: fullName,
          admissionNo: admNo,
          isEnrolled,
          className: cls,
          gender: getVal(st, "gender", "Gender") || getVal(admissionObj, "gender", "Gender") || "",
          contact: getVal(st, "mobileNumber", "MobileNumber", "mobile", "Mobile") || getVal(admissionObj, "contactNumber", "ContactNumber", "mobileNumber", "MobileNumber") || "",
          isHostelOpted: true,
          preferredBlockName: optCheck.prefBlock || existingAlloc?.blockName || "",
          preferredRoomType: optCheck.prefRoom || "",
          hostelId: optCheck.prefHostelId || existingAlloc?.hostelId || "",
          isAllocated,
          allocatedRoom: allocatedRoomDesc,
          existingAlloc,
        };

        hostelCandidates.push(cand);
      };

      if (Array.isArray(effectiveStudents) && effectiveStudents.length > 0) {
        effectiveStudents.forEach((st) => processCandidate(st, null));
      }

      if (Array.isArray(effectiveAdmissions) && effectiveAdmissions.length > 0) {
        effectiveAdmissions.forEach((ca) => processCandidate(null, ca));
      }

      // Sort: Unallocated students first so they can be immediately assigned, followed by already allocated
      hostelCandidates.sort((a, b) => {
        if (!a.isAllocated && b.isAllocated) return -1;
        if (a.isAllocated && !b.isAllocated) return 1;
        return (a.name || "").localeCompare(b.name || "");
      });

      // Fallback for edit mode: keep currently selected student if not present
      if (
        modal.mode === "edit" &&
        modal.data?.studentId &&
        !hostelCandidates.some((c) => Number(c.studentId) === Number(modal.data.studentId))
      ) {
        hostelCandidates.unshift({
          id: modal.data.studentId,
          studentId: modal.data.studentId,
          name: modal.data.studentName || `Student #${modal.data.studentId}`,
          admissionNo: modal.data.admissionNo || "",
          className: modal.data.course || "Resident Hosteller",
          isHostelOpted: true,
          isEnrolled: true,
          isAllocated: false,
          allocatedRoom: "",
        });
      }

      return hostelCandidates;
    }, [effectiveStudents, effectiveAdmissions, activeAllocationsMap, modal.mode, modal.data, blocks, isTenantCollege, curCampusId]);

    // Handle student select change - matching Warden selection behavior
    const handleStudentChange = (selectedVal) => {
      if (!selectedVal) {
        setForm({
          ...form,
          studentId: null,
          studentName: "",
          admissionNo: "",
        });
        setStudentSearch("");
        return;
      }
      const st = allCandidates.find(
        (c) => String(c.studentId) === String(selectedVal) ||
               String(c.admissionNo) === String(selectedVal) ||
               String(c.id) === String(selectedVal)
      );
      if (!st) return;

      let nextBlock = form.blockName;
      let nextHostelId = form.hostelId;
      let nextBlockCode = form.blockCode;
      let nextFloor = form.floor;
      let nextRoom = form.room;
      let nextRoomId = form.roomId;

      if (st.preferredBlockName || st.hostelId) {
        const matchedBlk = blocks.find((b) =>
          (st.preferredBlockName && (String(b.name || "").toLowerCase() === String(st.preferredBlockName).toLowerCase() || String(b.code || "").toLowerCase() === String(st.preferredBlockName).toLowerCase())) ||
          (st.hostelId && String(b.id) === String(st.hostelId))
        );
        if (matchedBlk && !form.blockName) {
          nextBlock = matchedBlk.name;
          nextBlockCode = matchedBlk.code;
          nextHostelId = matchedBlk.id;
        }
      }

      if (st.preferredRoomType && nextBlock) {
        const prefRm = rooms.find((r) =>
          (r.blockName === nextBlock || r.block === nextBlock || String(r.hostelId) === String(nextHostelId)) &&
          (String(r.type || "").toLowerCase() === String(st.preferredRoomType).toLowerCase() || r.roomNo === st.preferredRoomType)
        );
        if (prefRm && !form.room) {
          nextRoom = prefRm.roomNo;
          nextRoomId = prefRm.id;
          if (prefRm.floor) nextFloor = normalizeFloorName(prefRm.floor);
        }
      }

      setForm({
        ...form,
        studentId: st.studentId || (Number(st.id) > 0 ? Number(st.id) : null),
        studentName: st.name,
        admissionNo: st.admissionNo || "",
        ...(nextBlock ? { blockName: nextBlock, blockCode: nextBlockCode, hostelId: nextHostelId } : {}),
        ...(nextFloor ? { floor: nextFloor } : {}),
        ...(nextRoom ? { room: nextRoom, roomId: nextRoomId, bed: "", bedId: null } : {}),
      });
      setStudentSearch(st.name);
    };

    // Compute dynamic floor list for selected block in allocation modal strictly deduplicated
    const modalAvailableFloors = useMemo(() => {
      if (!form.blockName) return [];
      const blk = blocks.find((b) => b.name === form.blockName || b.code === form.blockCode || String(b.id) === String(form.hostelId));
      const floorSet = new Set();
      if (blk) {
        const count = Math.max(1, Number(blk.floors || 2));
        for (let i = 0; i < count; i++) {
          floorSet.add(i === 0 ? "Ground Floor" : i === 1 ? "1st Floor" : i === 2 ? "2nd Floor" : i === 3 ? "3rd Floor" : `${i}th Floor`);
        }
      }
      rooms
        .filter((r) => r.blockName === form.blockName || r.block === form.blockName || (blk && (String(r.hostelId) === String(blk.id) || r.block === blk.code || r.block === blk.name || r.blockName === blk.name)))
        .forEach((r) => {
          if (r.floor) floorSet.add(normalizeFloorName(r.floor));
        });
      return sortFloorLabels(Array.from(floorSet));
    }, [form.blockName, form.blockCode, form.hostelId, blocks, rooms]);

    // Available rooms for selected block and optional floor filter strictly deduplicated
    const availableRooms = useMemo(() => {
      if (!form.blockName) return [];
      const blk = blocks.find((b) => b.name === form.blockName || b.code === form.blockCode || String(b.id) === String(form.hostelId));
      const seenR = new Set();
      const list = [];
      rooms.filter((r) => {
        const matchBlock =
          r.blockName === form.blockName ||
          r.block === form.blockName ||
          (blk && (
            String(r.hostelId) === String(blk.id) ||
            r.block === blk.code ||
            r.block === blk.name ||
            r.blockName === blk.name
          ));
        const matchFloor = !form.floor || form.floor === "all" || isFloorMatch(r.floor, form.floor);
        return matchBlock && matchFloor;
      }).forEach((r) => {
        const key = r.id ? `id-${r.id}` : `no-${cleanRoomNumber(r.roomNo)}`;
        if (!seenR.has(key)) {
          seenR.add(key);
          list.push(r);
        }
      });
      return list;
    }, [form.blockName, form.blockCode, form.hostelId, form.floor, rooms, blocks]);

    // All beds for selected room strictly deduplicated with occupancy status
    const availableBeds = useMemo(() => {
      if (!form.roomId && !form.room) return [];
      const blockRooms = rooms.filter(
        (r) =>
          (form.hostelId && String(r.hostelId) === String(form.hostelId)) ||
          (form.blockName && (r.blockName === form.blockName || r.block === form.blockName))
      );
      const selRoom =
        availableRooms.find(
          (r) =>
            (form.roomId && String(r.id) === String(form.roomId)) ||
            r.roomNo === form.room ||
            `Room #${r.roomNo}` === form.room ||
            cleanRoomNumber(r.roomNo) === cleanRoomNumber(form.room)
        ) ||
        blockRooms.find(
          (r) =>
            (form.roomId && String(r.id) === String(form.roomId)) ||
            r.roomNo === form.room ||
            `Room #${r.roomNo}` === form.room ||
            cleanRoomNumber(r.roomNo) === cleanRoomNumber(form.room)
        ) ||
        rooms.find(
          (r) =>
            (form.roomId && String(r.id) === String(form.roomId)) ||
            r.roomNo === form.room ||
            `Room #${r.roomNo}` === form.room ||
            cleanRoomNumber(r.roomNo) === cleanRoomNumber(form.room)
        );
      const rId = selRoom ? selRoom.id : form.roomId;
      if (!rId) return [];

      const rawBeds = [
        ...beds.filter((b) => String(b.roomId) === String(rId)),
        ...(Array.isArray(selRoom?.beds)
          ? selRoom.beds
              .filter((b) => !b.roomId || String(b.roomId) === String(rId))
              .map((b) => ({ ...b, id: b.id ?? b.bedId, roomId: b.roomId ?? rId }))
          : []),
      ];

      const uniqueBeds = [];
      const seenBedSet = new Set();
      for (const bd of rawBeds) {
        const bedNum = bd.bedNumber || `Bed #${uniqueBeds.length + 1}`;
        const k = bd.id ? `id-${bd.id}` : `num-${bedNum}`;
        if (!seenBedSet.has(k)) {
          seenBedSet.add(k);

          // Find active allocation for this bed (excluding the current edit record)
          const activeAlloc = allocations.find(
            (a) => isActiveAllocationStatus(a.status) &&
                   (modal.mode !== "edit" || Number(a.id) !== Number(modal.data?.id)) &&
                   ((bd.id && Number(a.bedId) === Number(bd.id)) ||
                    (form.room && (a.room === form.room || cleanRoomNumber(a.room) === cleanRoomNumber(form.room)) &&
                     (a.bed === bedNum || cleanRoomNumber(a.bed) === cleanRoomNumber(bedNum))))
          );

          const isOriginalBedForThisEdit =
            modal.mode === "edit" &&
            ((modal.data?.bedId && bd.id && Number(bd.id) === Number(modal.data.bedId)) ||
              (modal.data?.roomId &&
                Number(rId) === Number(modal.data.roomId) &&
                modal.data?.bed &&
                cleanRoomNumber(bd.bedNumber) === cleanRoomNumber(modal.data.bed)));

          const isOccupied = isOriginalBedForThisEdit
            ? false
            : ((bd.bedStatus || "").toLowerCase() === "occupied" || Boolean(activeAlloc));
          const occupiedBy = isOriginalBedForThisEdit ? null : (activeAlloc?.studentName || (isOccupied ? "Occupied" : null));

          uniqueBeds.push({
            ...bd,
            bedNumber: bedNum,
            isOccupied,
            occupiedBy,
            activeAlloc,
          });
        }
      }
      return uniqueBeds;
    }, [beds, availableRooms, form.hostelId, form.blockName, form.roomId, form.room, rooms, allocations, modal.mode, modal.data?.id]);

    const handleSubmit = async (e) => {
      e.preventDefault();
      if (isSubmitting) return;
      let studentId = Number(form.studentId);
      if (!studentId || isNaN(studentId) || studentId <= 0) {
        const found = allCandidates.find(
          (s) => s.isEnrolled && s.studentId && !isUnenrolledAdmissionCandidate(s) && (
            (form.admissionNo && String(s.admissionNo)?.trim().toLowerCase() === String(form.admissionNo)?.trim().toLowerCase()) ||
            (studentSearch && s.name?.trim().toLowerCase() === studentSearch?.trim().toLowerCase()) ||
            (form.studentName && s.name?.trim().toLowerCase() === form.studentName?.trim().toLowerCase())
          )
        );
        if (found?.studentId) {
          studentId = Number(found.studentId);
        }
      }

      if (!studentId || isNaN(studentId) || studentId <= 0 || isUnenrolledAdmissionCandidate({ studentId })) {
        showToast("Please select a registered, enrolled student from the dropdown list. Hostel beds can only be allocated to students enrolled in the Student Master database.", "warning");
        return;
      }

      // Check if student already has an active allocation
      const existingAlloc = allocations.find(
        (a) => isActiveAllocationStatus(a.status) && (
          (studentId && Number(a.studentId) === Number(studentId)) ||
          (form.admissionNo && String(a.admissionNo).trim().toLowerCase() === String(form.admissionNo).trim().toLowerCase())
        )
      );

      if (!form.blockName) {
        showToast("Please select a hostel block.", "error");
        return;
      }
      if (!form.room) {
        showToast("Please select a room.", "error");
        return;
      }
      if (!form.bed) {
        showToast("Please select a bed number.", "error");
        return;
      }

      const resolvedRoom =
        availableRooms.find(
          (r) =>
            (form.roomId && String(r.id) === String(form.roomId)) ||
            r.roomNo === form.room ||
            `Room #${r.roomNo}` === form.room ||
            cleanRoomNumber(r.roomNo) === cleanRoomNumber(form.room)
        ) || null;
      const targetRoomId = resolvedRoom?.id || form.roomId || null;
      const selBed =
        availableBeds.find((b) => b.bedNumber === form.bed) ||
        availableBeds.find((b) => form.bedId && String(b.id) === String(form.bedId));
      const matchedBedValidForRoom =
        selBed && (!targetRoomId || !selBed.roomId || Number(selBed.roomId) === Number(targetRoomId));
      let bedId = matchedBedValidForRoom && !isNaN(Number(selBed.id)) ? Number(selBed.id) : null;
      const isKeepingPrevBed = Boolean(existingAlloc && bedId && Number(existingAlloc.bedId) === Number(bedId));
      if (selBed && selBed.isOccupied && !isKeepingPrevBed) {
        showToast("The selected bed is already occupied by another student. Please select an available bed.", "warning");
        return;
      }

      if (isFeeManualOverride) {
        const parsedFee = Number(customFeeInput);
        if (customFeeInput === "" || !Number.isFinite(parsedFee) || parsedFee < 0) {
          setFeeSaveError("Please enter a valid non-negative Monthly Hostel Fee.");
          showToast("Please enter a valid non-negative Monthly Hostel Fee.", "warning");
          return;
        }
      }

      setIsSubmitting(true);
      try {
        await handleSaveAllocation({
          ...form,
          id: form.id || existingAlloc?.id,
          prevBedId: form.prevBedId || existingAlloc?.bedId || modal.data?.bedId || null,
          studentId,
          roomId: targetRoomId,
          bedId,
          feeOverridden: isFeeManualOverride,
          customMonthlyFee: isFeeManualOverride ? Math.round(Number(customFeeInput)) : null,
          useAutoDefault: !isFeeManualOverride,
        });
        closeModal();
      } finally {
        setIsSubmitting(false);
      }
    };

    const modalTitle = isEdit
      ? "Edit Student Allocation"
      : isView
      ? "Student Allocation Details"
      : "Allocate Room & Bed";

    return (
      <Modal title={modalTitle} onClose={closeModal} className="cms-hostel-modal-lg">
        <form onSubmit={handleSubmit}>
          <div className="cms-alloc-modal-form">
            {/* 1. Select Student (Hostel Opted) * */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Select Student (Hostel Opted) <span style={{ color: "var(--cms-red)" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <select
                  required
                  disabled={isView || isEdit}
                  value={form.studentId ? String(form.studentId) : (form.admissionNo || "")}
                  onChange={(e) => handleStudentChange(e.target.value)}
                  className="cms-alloc-modal-select"
                  style={{ color: form.studentName ? "var(--cms-text)" : "var(--cms-muted)" }}
                >
                  <option value="" disabled>
                    {allCandidates.length === 0
                      ? "No hostel-opted students found in admissions..."
                      : "Select Student (Hostel Opted)..."}
                  </option>
                  {allCandidates.map((st) => {
                    const isCurrentEditStudent = modal.mode === "edit" && (
                      (form.studentId && Number(st.studentId) === Number(form.studentId)) ||
                      (form.admissionNo && st.admissionNo === form.admissionNo)
                    );
                    const disabled = st.isAllocated && !isCurrentEditStudent;
                    const val = st.studentId ? String(st.studentId) : (st.admissionNo ? String(st.admissionNo) : String(st.id));
                    return (
                      <option
                        key={st.key || `st-cand-${st.id || st.admissionNo || st.studentId}`}
                        value={val}
                        disabled={disabled}
                      >
                        {st.name} ({st.admissionNo || `ID: ${st.studentId || st.id}`} • {st.className}
                        {st.isAllocated
                          ? ` • Already Allocated: ${st.allocatedRoom}`
                          : st.preferredBlockName
                          ? ` • Opted: ${st.preferredBlockName}`
                          : " • Hostel Opted"}
                        )
                      </option>
                    );
                  })}
                </select>
                <div className="cms-alloc-modal-chevron">
                  <ChevronDown size={16} />
                </div>
              </div>
              <p style={{ fontSize: 11, color: "var(--cms-muted)", margin: "3px 0 0 0" }}>
                Only students who selected Hostel accommodation in admission are listed. Day scholars are excluded.
              </p>
            </div>

            {/* 2. Select Hostel Block * */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Select Hostel Block <span style={{ color: "var(--cms-red)" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <select
                  required
                  value={form.blockName}
                  onChange={(e) => {
                    const blk = blocks.find((b) => b.name === e.target.value);
                    setForm({
                      ...form,
                      blockName: e.target.value,
                      blockCode: blk ? blk.code : e.target.value,
                      hostelId: blk ? blk.id : form.hostelId,
                      floor: "",
                      room: "",
                      roomId: null,
                      bed: "",
                      bedId: null,
                    });
                  }}
                  className="cms-alloc-modal-select"
                  style={{ color: form.blockName ? "var(--cms-text)" : "var(--cms-muted)" }}
                >
                  <option value="">Select Hostel Block</option>
                  {Array.from(new Map(blocks.map((b) => [String(b.id || b.name), b])).values()).map((b) => (
                    <option key={b.id || b.code || b.name} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <div className="cms-alloc-modal-chevron">
                  <ChevronDown size={16} />
                </div>
              </div>
            </div>

            {/* 2b. Floor Level (Cascaded with Block & Rooms) */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Floor Level
              </label>
              <div style={{ position: "relative" }}>
                <select
                  disabled={!form.blockName}
                  value={form.floor || "all"}
                  onChange={(e) => {
                    const selFloor = e.target.value === "all" ? "" : e.target.value;
                    setForm({
                      ...form,
                      floor: selFloor,
                      room: "",
                      roomId: null,
                      bed: "",
                      bedId: null,
                    });
                  }}
                  className="cms-alloc-modal-select"
                  style={{ color: form.floor ? "var(--cms-text)" : "var(--cms-muted)" }}
                >
                  <option value="all">
                    {!form.blockName ? "Select Hostel Block first..." : "All Floors"}
                  </option>
                  {modalAvailableFloors.map((fl) => (
                    <option key={fl} value={fl}>
                      {fl}
                    </option>
                  ))}
                </select>
                <div className="cms-alloc-modal-chevron">
                  <ChevronDown size={16} />
                </div>
              </div>
            </div>

            {/* 3. Row with 2 columns: Select Room * & Bed Number * */}
            <div className="cms-alloc-modal-grid">
              {/* Select Room * */}
              <div>
                <label className="cms-alloc-modal-label">
                  Select Room <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <div style={{ position: "relative" }}>
                  <select
                    required
                    disabled={isView}
                    value={form.room || ""}
                    onChange={(e) => {
                      const selRoomNo = e.target.value;
                      const selRoom = availableRooms.find(r => r.roomNo === selRoomNo || `Room #${r.roomNo}` === selRoomNo || String(r.id) === String(selRoomNo));
                      setForm({
                        ...form,
                        room: selRoom ? selRoom.roomNo : selRoomNo,
                        roomId: selRoom ? selRoom.id : null,
                        floor: selRoom?.floor ? normalizeFloorName(selRoom.floor) : form.floor,
                        bed: "",
                        bedId: null,
                      });
                    }}
                    className="cms-alloc-modal-select"
                    style={{ color: form.room ? "var(--cms-text)" : "var(--cms-muted)" }}
                  >
                    {!form.blockName ? (
                      <option value="">Select Hostel Block first...</option>
                    ) : (
                      <>
                        <option value="">Select Room...</option>
                        {availableRooms.map((rm, idx) => {
                          const rmBeds = beds.filter(b => Number(b.roomId) === Number(rm.id) || String(b.roomId) === String(rm.id)) || [];
                          const rmAllocs = allocations.filter(a => isActiveAllocationStatus(a.status) && (Number(a.roomId) === Number(rm.id) || cleanRoomNumber(rm.roomNo) === cleanRoomNumber(a.room)));
                          const cap = Number(rm.capacity) || rmBeds.length || 1;
                          const occupiedCount = Math.max(
                            rmAllocs.length,
                            rmBeds.filter(b => (b.bedStatus || "").toLowerCase() === "occupied").length
                          );
                          const isCurrentRoom = isEdit && (
                            (modal.data?.roomId && Number(rm.id) === Number(modal.data.roomId)) ||
                            (modal.data?.room && cleanRoomNumber(rm.roomNo) === cleanRoomNumber(modal.data.room))
                          );
                          const isFull = cap > 0 && occupiedCount >= cap;
                          return (
                            <option key={rm.id || rm.roomNo || `rm-${idx}`} value={rm.roomNo} disabled={isFull && !isCurrentRoom}>
                              Room #{rm.roomNo} {rm.type ? `(${rm.type})` : ""} • {occupiedCount}/{cap} Beds Assigned {isCurrentRoom ? "(Current Room)" : isFull ? "(Full)" : `(${cap - occupiedCount} Available)`}
                            </option>
                          );
                        })}
                      </>
                    )}
                  </select>
                  <div className="cms-alloc-modal-chevron">
                    <ChevronDown size={16} />
                  </div>
                </div>
              </div>

              {/* Bed Number * */}
              <div>
                <label className="cms-alloc-modal-label">
                  Bed Number <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <div style={{ position: "relative" }}>
                  <select
                    required
                    disabled={isView}
                    value={form.bed || ""}
                    onChange={(e) => {
                      const selBedNum = e.target.value;
                      const bd = availableBeds.find(b => b.bedNumber === selBedNum || String(b.id) === String(selBedNum));
                      setForm({
                        ...form,
                        bed: bd ? bd.bedNumber : selBedNum,
                        bedId: bd ? bd.id : null,
                      });
                    }}
                    className="cms-alloc-modal-select"
                    style={{ color: form.bed ? "var(--cms-text)" : "var(--cms-muted)" }}
                  >
                    {!form.room ? (
                      <option value="">Select Room first...</option>
                    ) : availableBeds.length === 0 ? (
                      <option value="" disabled>No beds registered for this room</option>
                    ) : (
                      <>
                        <option value="">Select Bed Number...</option>
                        {availableBeds.map((bd, idx) => {
                          const isCurrentBed = modal.mode === "edit" && (
                            (modal.data?.bedId && String(bd.id) === String(modal.data?.bedId)) ||
                            (modal.data?.bed && bd.bedNumber === modal.data?.bed)
                          );
                          const disabled = bd.isOccupied && !isCurrentBed;
                          return (
                            <option
                              key={bd.id || bd.bedNumber || `bd-${idx}`}
                              value={bd.bedNumber}
                              disabled={disabled}
                            >
                              {bd.bedNumber} {bd.isOccupied
                                ? `(Already Assigned • Occupied: ${bd.occupiedBy || "Resident"})`
                                : "(Available)"}
                            </option>
                          );
                        })}
                      </>
                    )}
                  </select>
                  <div className="cms-alloc-modal-chevron">
                    <ChevronDown size={16} />
                  </div>
                </div>
              </div>
            </div>

            {/* 3b. Auto-Calculated Room Sharing & Individual Student Hostel Fee */}
            {(() => {
              if (!form.roomId && !form.room) return null;
              const selRoom =
                availableRooms.find(
                  (r) => String(r.id) === String(form.roomId) || r.roomNo === form.room || `Room #${r.roomNo}` === form.room
                ) ||
                rooms.find(
                  (r) => String(r.id) === String(form.roomId) || r.roomNo === form.room || `Room #${r.roomNo}` === form.room
                );
              if (!selRoom) return null;
              const feeInfo = resolveHostelSharingFee({
                room: selRoom,
                hostelId: form.hostelId || selRoom.hostelId,
                roomTypeId: selRoom.roomTypeId,
                feeConfigList: feeConfigs,
                categoryList: categories,
                roomList: rooms,
              });
              const autoAmount = feeInfo.isFeeConfigured ? Number(feeInfo.monthlyFee || 0) : 0;
              const effectiveMonthlyStr = isFeeManualOverride
                ? customFeeInput
                : autoAmount > 0
                  ? String(autoAmount)
                  : customFeeInput;
              const effectiveAdjStr = isFeeManualOverride
                ? feeAdjustmentInput
                : "0";
              const effectiveAllocationTarget =
                modal.data?.id
                  ? modal.data
                  : allocations.find(
                      (a) =>
                        isActiveAllocationStatus(a.status) &&
                        ((form.studentId && Number(a.studentId) === Number(form.studentId)) ||
                          (form.admissionNo && String(a.admissionNo || "").trim().toLowerCase() === String(form.admissionNo || "").trim().toLowerCase()))
                    ) || null;
              const canSaveFeeDirectly = Boolean(effectiveAllocationTarget?.id && handleSaveStudentAllocationFee);

              const handleMonthlyFeeInputChange = (rawVal) => {
                setFeeSaveError("");
                setFeeSaveSuccess("");
                setIsFeeManualOverride(true);
                setCustomFeeInput(rawVal);
                if (rawVal === "") {
                  setFeeAdjustmentInput("");
                  return;
                }
                const parsed = Number(rawVal);
                if (Number.isFinite(parsed)) {
                  setFeeAdjustmentInput(String(Math.round(parsed - autoAmount)));
                }
              };

              const handleAdjustmentInputChange = (rawAdj) => {
                setFeeSaveError("");
                setFeeSaveSuccess("");
                setIsFeeManualOverride(true);
                setFeeAdjustmentInput(rawAdj);
                if (rawAdj === "" || rawAdj === "-" || rawAdj === "+") return;
                const parsedAdj = Number(rawAdj);
                if (Number.isFinite(parsedAdj)) {
                  const nextMonthly = Math.round(autoAmount + parsedAdj);
                  setCustomFeeInput(String(nextMonthly));
                }
              };

              const handleResetFeeToAuto = () => {
                setFeeSaveError("");
                setFeeSaveSuccess("");
                setIsFeeManualOverride(false);
                setCustomFeeInput(autoAmount > 0 ? String(autoAmount) : "");
                setFeeAdjustmentInput("0");
              };

              const handleDirectSaveStudentFee = async () => {
                if (isSavingFeeOnly || !effectiveAllocationTarget?.id || !handleSaveStudentAllocationFee) return;
                const rawAmount = effectiveMonthlyStr;
                const parsedAmount = Number(rawAmount);
                if (rawAmount === "" || !Number.isFinite(parsedAmount) || parsedAmount < 0) {
                  setFeeSaveError("Please enter a valid non-negative monthly hostel fee.");
                  setFeeSaveSuccess("");
                  return;
                }
                setFeeSaveError("");
                setFeeSaveSuccess("");
                setIsSavingFeeOnly(true);
                try {
                  await handleSaveStudentAllocationFee({
                    allocation: {
                      ...effectiveAllocationTarget,
                      studentId: form.studentId || effectiveAllocationTarget.studentId,
                      hostelId: form.hostelId || selRoom.hostelId || effectiveAllocationTarget.hostelId,
                      roomId: selRoom.id || form.roomId || effectiveAllocationTarget.roomId,
                      bedId: form.bedId || effectiveAllocationTarget.bedId,
                      joinDate: form.joinDate || effectiveAllocationTarget.joinDate,
                      status: form.status || effectiveAllocationTarget.status,
                      sharingType: feeInfo.sharingType || effectiveAllocationTarget.sharingType,
                    },
                    monthlyFee: Math.round(parsedAmount),
                    autoCalculatedFee: autoAmount,
                    useAutoDefault: !isFeeManualOverride && autoAmount > 0,
                  });
                  setFeeSaveSuccess(
                    `Saved ₹${Math.round(parsedAmount).toLocaleString()}/mo for ${form.studentName || effectiveAllocationTarget.studentName || "this student"}.`
                  );
                  if (isView) setFeeEditActive(false);
                } catch (err) {
                  const errMsg =
                    err?.response?.data?.message ||
                    err?.response?.data?.title ||
                    (typeof err?.response?.data === "string" ? err.response.data : "") ||
                    err?.message ||
                    "Failed to save student hostel fee.";
                  setFeeSaveError(errMsg);
                } finally {
                  setIsSavingFeeOnly(false);
                }
              };

              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div
                    style={{
                      background: "var(--cms-subtle)",
                      border: "1px solid var(--cms-border)",
                      borderRadius: 10,
                      padding: "10px 14px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                      fontSize: 12.5,
                    }}
                  >
                    <div>
                      <span style={{ color: "var(--cms-muted)" }}>Sharing Configuration: </span>
                      <strong style={{ color: "var(--cms-text)" }}>
                        {feeInfo.sharingType} ({feeInfo.capacity} Bed{feeInfo.capacity === 1 ? "" : "s"}{feeInfo.acType ? ` • ${feeInfo.acType}` : ""})
                      </strong>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <div>
                        <span style={{ color: "var(--cms-muted)" }}>Auto-Calculated Hostel Fee: </span>
                        <strong style={{ color: feeInfo.isFeeConfigured ? "var(--cms-green)" : "var(--cms-amber)", fontSize: 13.5 }}>
                          {feeInfo.isFeeConfigured ? `₹${autoAmount.toLocaleString()} / ${feeInfo.feeFrequency}` : "Fee Not Configured"}
                        </strong>
                      </div>
                      {isView && effectiveAllocationTarget?.id && !feeEditActive && (
                        <button
                          type="button"
                          className="cms-btn cms-btn-outline"
                          style={{ height: 26, padding: "0 10px", fontSize: 11, fontWeight: 700, borderRadius: 6 }}
                          onClick={() => {
                            setFeeSaveError("");
                            setFeeSaveSuccess("");
                            setFeeEditActive(true);
                          }}
                        >
                          Edit Fee
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Individual Student Monthly Fee & Adjustment Panel */}
                  <div
                    style={{
                      background: "var(--cms-surface, #fff)",
                      border: "1px solid var(--cms-border)",
                      borderRadius: 10,
                      padding: "12px 14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: 12.5, color: "var(--cms-text)" }}>
                          Individual Student Fee Configuration
                        </strong>
                        {isFeeManualOverride && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              padding: "2px 7px",
                              borderRadius: 999,
                              background: "rgba(107, 70, 193, 0.12)",
                              color: "var(--cms-primary)",
                            }}
                          >
                            Custom Override Active
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: 11, color: "var(--cms-muted)" }}>
                        Auto-Calculated Fee:{" "}
                        <strong style={{ color: "var(--cms-text)" }}>
                          {autoAmount > 0 ? `₹${autoAmount.toLocaleString()}/mo` : "Not Configured"}
                        </strong>
                      </span>
                    </div>

                    {feeSaveError && (
                      <div
                        style={{
                          padding: "8px 10px",
                          borderRadius: 8,
                          background: "rgba(220, 38, 38, 0.08)",
                          border: "1px solid rgba(220, 38, 38, 0.25)",
                          color: "var(--cms-red, #dc2626)",
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        {feeSaveError}
                      </div>
                    )}
                    {feeSaveSuccess && (
                      <div
                        style={{
                          padding: "8px 10px",
                          borderRadius: 8,
                          background: "rgba(22, 163, 74, 0.08)",
                          border: "1px solid rgba(22, 163, 74, 0.25)",
                          color: "var(--cms-green, #16a34a)",
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        {feeSaveSuccess}
                      </div>
                    )}

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      <div className="cms-alloc-modal-field" style={{ margin: 0 }}>
                        <label className="cms-alloc-modal-label" style={{ fontSize: 11.5 }}>
                          Monthly Hostel Fee (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={!feeEditActive || isSavingFeeOnly}
                          placeholder={autoAmount > 0 ? String(autoAmount) : "Enter monthly fee"}
                          value={effectiveMonthlyStr}
                          onChange={(e) => handleMonthlyFeeInputChange(e.target.value)}
                          className="cms-alloc-modal-input"
                        />
                      </div>

                      <div className="cms-alloc-modal-field" style={{ margin: 0 }}>
                        <label className="cms-alloc-modal-label" style={{ fontSize: 11.5 }}>
                          Fee Adjustment (₹)
                        </label>
                        <input
                          type="number"
                          step="1"
                          disabled={!feeEditActive || isSavingFeeOnly}
                          placeholder="e.g. +1000 or -500"
                          value={effectiveAdjStr}
                          onChange={(e) => handleAdjustmentInputChange(e.target.value)}
                          className="cms-alloc-modal-input"
                        />
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                      <span style={{ fontSize: 11, color: "var(--cms-muted)" }}>
                        Applies only to {form.studentName || "this student"}. Other students remain unaffected.
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {feeEditActive && isFeeManualOverride && autoAmount > 0 && (
                          <button
                            type="button"
                            className="cms-btn cms-btn-outline"
                            disabled={isSavingFeeOnly}
                            style={{ height: 28, padding: "0 10px", fontSize: 11.5, fontWeight: 600, borderRadius: 6 }}
                            onClick={handleResetFeeToAuto}
                          >
                            Reset to Auto
                          </button>
                        )}
                        {feeEditActive && canSaveFeeDirectly && (
                          <button
                            type="button"
                            disabled={isSavingFeeOnly}
                            onClick={handleDirectSaveStudentFee}
                            className="cms-btn cms-btn-primary"
                            style={{
                              height: 28,
                              padding: "0 12px",
                              fontSize: 11.5,
                              fontWeight: 700,
                              borderRadius: 6,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              opacity: isSavingFeeOnly ? 0.65 : 1,
                            }}
                          >
                            <Save size={12} />
                            {isSavingFeeOnly ? "Saving..." : "Save Fee"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 4. Joining Date */}
            <div>
              <label className="cms-alloc-modal-label">
                Joining Date
              </label>
              <input
                type="date"
                disabled={isView}
                value={form.joinDate}
                onChange={(e) => setForm({ ...form, joinDate: e.target.value })}
                className="cms-alloc-modal-input"
              />
            </div>
          </div>

          {/* Footer Buttons matching Screenshot 2 */}
          <div className="cms-alloc-modal-footer">
            <button
              type="button"
              onClick={closeModal}
              className="cms-alloc-modal-cancel-btn"
              disabled={isSubmitting}
            >
              {isView ? "Close" : "Cancel"}
            </button>
            {!isView && (
              <button
                type="submit"
                disabled={isSubmitting}
                className="cms-alloc-modal-submit-btn"
                style={isSubmitting ? { opacity: 0.6, cursor: "not-allowed" } : {}}
              >
                {isSubmitting ? "Saving..." : "Save"}
              </button>
            )}
          </div>
        </form>
      </Modal>
    );
  }

;

// Vacate Bed Modal
function VacateModal({ modal, closeModal, handleVacateAllocation }) {
    const alloc = modal.data;
    const [reason, setReason] = useState("Switched to Day Scholar");
    const [isSubmitting, setIsSubmitting] = useState(false);

    if (!alloc) return null;

    const handleConfirm = async () => {
      if (isSubmitting) return;
      setIsSubmitting(true);
      try {
        await handleVacateAllocation(alloc, reason);
        closeModal();
      } finally {
        setIsSubmitting(false);
      }
    };

    return (
      <Modal title={`Vacate Bed: ${alloc.studentName}`} onClose={closeModal} className="cms-hostel-modal-lg">
        <div style={{ display: "grid", gap: 12 }}>
          <div className="cms-hostel-warning">
            <AlertTriangle size={16} />
            <span>
              This will officially vacate the bed ({alloc.roomBadge || alloc.room}) in {alloc.blockName} and update facility vacancy counts.
            </span>
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
              Reason for Vacating Bed
            </label>
            <input
              className="cms-hostel-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Course completion, relocated home..."
              disabled={isSubmitting}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
            <button type="button" className="cms-btn cms-btn-ghost" onClick={closeModal} disabled={isSubmitting}>
              Cancel
            </button>
            <button
              type="button"
              className="cms-btn cms-btn-primary"
              style={{ background: "var(--cms-red)", opacity: isSubmitting ? 0.6 : 1, cursor: isSubmitting ? "not-allowed" : "pointer" }}
              disabled={isSubmitting}
              onClick={handleConfirm}
            >
              {isSubmitting ? "Processing..." : "Confirm Vacate"}
            </button>
          </div>
        </div>
      </Modal>
    );
  };

const formatToDatetimeLocal = (val, offsetMs = 0, baseTimestamp = null) => {
  let d;
  if (!val) {
    const base = baseTimestamp !== null ? baseTimestamp : Date.now();
    d = new Date(base + offsetMs);
  } else {
    d = new Date(val);
    if (isNaN(d.getTime())) {
      const base = baseTimestamp !== null ? baseTimestamp : Date.now();
      d = new Date(base + offsetMs);
    }
  }
  const pad = (n) => String(n).padStart(2, "0");
  const YYYY = d.getFullYear();
  const MM = pad(d.getMonth() + 1);
  const DD = pad(d.getDate());
  const hh = pad(d.getHours());
  const mm = pad(d.getMinutes());
  return `${YYYY}-${MM}-${DD}T${hh}:${mm}`;
};

// Outpass Modal (Screenshot 4 - Theme-based & Exact Fields Only)
function OutpassModal({ modal, closeModal, allocations, outpasses = [], handleSaveOutpass, showToast }) {
    const isView = modal.mode === "view";
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [selectedStudentId, setSelectedStudentId] = useState(
      modal.data?.studentId ? String(modal.data.studentId) : (modal.data?.admissionNo || "")
    );
    const [outpassCategory, setOutpassCategory] = useState(
      modal.data?.outpassType || modal.data?.requestType || "Local Outpass (Same Day)"
    );

    const initialDep = modal.data
      ? formatToDatetimeLocal(modal.data?.fromDateTime || modal.data?.departureDate || modal.data?.outDate)
      : formatToDatetimeLocal(null, 0);

    const isLeaveInitial = (modal.data?.requestType || modal.data?.outpassType || outpassCategory || "").toLowerCase().includes("leave");
    const initialRet = modal.data
      ? formatToDatetimeLocal(modal.data?.toDateTime || modal.data?.returnDate)
      : formatToDatetimeLocal(null, isLeaveInitial ? 48 * 3600 * 1000 : 4 * 3600 * 1000);

    const [departureDateTime, setDepartureDateTime] = useState(initialDep);
    const [returnDateTime, setReturnDateTime] = useState(initialRet);
    const [reason, setReason] = useState(modal.data?.reason || "");

    const isDateInvalid = Boolean(
      departureDateTime &&
      returnDateTime &&
      new Date(returnDateTime).getTime() <= new Date(departureDateTime).getTime()
    );

    // Resident candidates for student dropdown strictly deduplicated
    const studentCandidates = useMemo(() => {
      const map = new Map();
      (allocations || []).forEach((a) => {
        if (isActiveAllocationStatus(a.status)) {
          const key = String(a.studentId || a.admissionNo || a.id);
          if (!map.has(key)) {
            map.set(key, {
              id: a.id,
              allocationId: a.id,
              studentId: a.studentId,
              admissionNo: a.admissionNo,
              name: a.studentName,
              blockName: a.blockName,
              hostelId: a.hostelId,
              room: a.room,
              roomId: a.roomId,
              bed: a.bed,
              bedId: a.bedId,
              wardenAssignmentId: a.wardenAssignmentId,
            });
          }
        }
      });
      return Array.from(map.values());
    }, [allocations]);

    const conflictingRequest = useMemo(() => {
      if (!selectedStudentId || !departureDateTime || !Array.isArray(outpasses)) {
        return null;
      }

      const studentObj = studentCandidates.find(
        (s) =>
          String(s.studentId) === String(selectedStudentId) ||
          s.admissionNo === selectedStudentId ||
          String(s.allocationId) === String(selectedStudentId) ||
          String(s.id) === String(selectedStudentId)
      );

      const newStartDay = String(departureDateTime).split("T")[0];
      const newEndDay = returnDateTime ? String(returnDateTime).split("T")[0] : newStartDay;
      if (!newStartDay) return null;

      return outpasses.find((op) => {
        if (modal.data?.id && (op.id === modal.data.id || op.requestId === modal.data.id)) return false;
        if (modal.data?.requestId && (op.requestId === modal.data.requestId || op.id === modal.data.requestId)) return false;

        const isSameStudent =
          (studentObj?.studentId && Number(op.studentId) === Number(studentObj.studentId)) ||
          (studentObj?.admissionNo && op.admissionNo && String(op.admissionNo).trim().toLowerCase() === String(studentObj.admissionNo).trim().toLowerCase()) ||
          (studentObj?.name && op.studentName && String(op.studentName).trim().toLowerCase() === String(studentObj.name).trim().toLowerCase()) ||
          String(op.studentId) === String(selectedStudentId) ||
          (op.admissionNo && op.admissionNo === selectedStudentId);

        if (!isSameStudent) return false;

        const status = String(op.approvalStatus || op.status || "").toLowerCase();
        const isActive = status === "pending" || status === "approved" || status === "active";
        if (!isActive) return false;

        const existingStartStr = op.departureDate || op.outDate || op.fromDateTime || "";
        const existingEndStr = op.returnDate || op.toDateTime || existingStartStr;
        const opStartDay = String(existingStartStr).split("T")[0];
        const opEndDay = String(existingEndStr).split("T")[0] || opStartDay;

        if (!opStartDay) return false;

        // Interval overlap: new [newStartDay, newEndDay] overlaps with existing [opStartDay, opEndDay]
        return newStartDay <= opEndDay && newEndDay >= opStartDay;
      });
    }, [selectedStudentId, departureDateTime, returnDateTime, outpasses, studentCandidates, modal.data]);

    const handleCategoryChange = (newCat) => {
      setOutpassCategory(newCat);
      if (isView) return;
      const depDate = departureDateTime ? new Date(departureDateTime) : new Date();
      const baseTime = isNaN(depDate.getTime()) ? Date.now() : depDate.getTime();
      const isLeave = String(newCat || "").toLowerCase().includes("leave") || String(newCat || "").toLowerCase().includes("home");
      const defaultDurationMs = isLeave ? 48 * 3600 * 1000 : 4 * 3600 * 1000;
      setReturnDateTime(formatToDatetimeLocal(null, defaultDurationMs, baseTime));
    };

    const handleDepartureChange = (newDep) => {
      setDepartureDateTime(newDep);
      if (!newDep) return;
      const newDepTime = new Date(newDep).getTime();
      const curRetTime = returnDateTime ? new Date(returnDateTime).getTime() : 0;
      if (isNaN(newDepTime)) return;
      if (!returnDateTime || isNaN(curRetTime) || curRetTime <= newDepTime) {
        const isLeave = String(outpassCategory || "").toLowerCase().includes("leave") || String(outpassCategory || "").toLowerCase().includes("home");
        const defaultDurationMs = isLeave ? 48 * 3600 * 1000 : 4 * 3600 * 1000;
        setReturnDateTime(formatToDatetimeLocal(null, defaultDurationMs, newDepTime));
      }
    };

    const handleSubmit = async (e) => {
      e.preventDefault();
      if (isSubmitting) return;

      if (!selectedStudentId) {
        showToast("Please select a registered resident student", "error");
        return;
      }
      const studentObj = studentCandidates.find(
        (s) => String(s.studentId) === String(selectedStudentId) || s.admissionNo === selectedStudentId || String(s.allocationId) === String(selectedStudentId)
      );

      if (!studentObj) {
        showToast("Please select an active resident hosteller.", "error");
        return;
      }

      if (!departureDateTime) {
        showToast("Please select Departure Date & Time.", "error");
        return;
      }

      if (!returnDateTime) {
        showToast("Please select Expected Return Date & Time.", "error");
        return;
      }

      const depMs = new Date(departureDateTime).getTime();
      const retMs = new Date(returnDateTime).getTime();
      if (isNaN(depMs) || isNaN(retMs)) {
        showToast("Please enter valid departure and return dates.", "error");
        return;
      }

      if (retMs <= depMs) {
        showToast("To date and time must be greater than From date and time.", "error");
        return;
      }

      if (conflictingRequest) {
        showToast("Student already has a pending or approved request for the selected date and time range.", "warning");
        return;
      }

      try {
        setIsSubmitting(true);
        await handleSaveOutpass({
          studentId: studentObj.studentId,
          studentName: studentObj.name,
          admissionNo: studentObj.admissionNo,
          hostelId: studentObj.hostelId,
          blockName: studentObj.blockName,
          roomId: studentObj.roomId,
          roomNo: studentObj.room,
          roomNumber: studentObj.room,
          bedId: studentObj.bedId,
          wardenAssignmentId: studentObj.wardenAssignmentId,
          outpassType: outpassCategory,
          requestType: outpassCategory,
          departureDate: departureDateTime,
          outDate: departureDateTime,
          returnDate: returnDateTime,
          reason: reason || "Outpass permission request",
          destination: "City",
        });
        closeModal();
      } finally {
        setIsSubmitting(false);
      }
    };

    return (
      <Modal
        title={isView ? `Outpass Details: ${modal.data?.studentName}` : "Apply Outpass / Leave"}
        onClose={closeModal}
        className="cms-hostel-modal-lg"
      >
        <form onSubmit={handleSubmit}>
          <div className="cms-alloc-modal-form">
            {/* 1. Select Student * */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Select Student <span style={{ color: "var(--cms-red)" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <select
                  required
                  disabled={isView || isSubmitting}
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="cms-alloc-modal-select"
                >
                  <option value="">Select Student...</option>
                  {studentCandidates.map((st, idx) => (
                    <option key={st.studentId ? `st-id-${st.studentId}` : (st.admissionNo ? `st-adm-${st.admissionNo}` : `st-${idx}`)} value={String(st.studentId || st.admissionNo || st.id)}>
                      {st.name} ({st.admissionNo || `ID: ${st.studentId}`}) — {st.blockName || ""} {st.room ? `Room ${st.room}` : ""}
                    </option>
                  ))}
                </select>
                <div className="cms-alloc-modal-chevron">
                  <ChevronDown size={16} />
                </div>
              </div>
            </div>

            {/* 2. Outpass Category * */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Outpass Category <span style={{ color: "var(--cms-red)" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <select
                  required
                  disabled={isView || isSubmitting}
                  value={outpassCategory}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="cms-alloc-modal-select"
                >
                  <option value="Local Outpass (Same Day)">Local Outpass (Same Day)</option>
                  <option value="Home Leave (Multiple Days)">Home Leave (Multiple Days)</option>
                  <option value="Emergency Outpass">Emergency Outpass</option>
                </select>
                <div className="cms-alloc-modal-chevron">
                  <ChevronDown size={16} />
                </div>
              </div>
            </div>

            {/* 3. Grid: Departure Date & Time * and Expected Return * */}
            <div className="cms-alloc-modal-grid">
              <div>
                <label className="cms-alloc-modal-label">
                  Departure Date &amp; Time <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <input
                  required
                  disabled={isView || isSubmitting}
                  type="datetime-local"
                  value={departureDateTime}
                  onChange={(e) => handleDepartureChange(e.target.value)}
                  className="cms-alloc-modal-input"
                  placeholder="dd-mm-yyyy --:--"
                />
              </div>

              <div>
                <label className="cms-alloc-modal-label">
                  Expected Return <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <input
                  required
                  disabled={isView || isSubmitting}
                  type="datetime-local"
                  min={departureDateTime || undefined}
                  value={returnDateTime}
                  onChange={(e) => setReturnDateTime(e.target.value)}
                  className="cms-alloc-modal-input"
                  style={isDateInvalid || conflictingRequest ? { borderColor: "var(--cms-red, #dc2626)" } : undefined}
                  placeholder="dd-mm-yyyy --:--"
                />
                {isDateInvalid && (
                  <span
                    style={{
                      color: "var(--cms-red, #dc2626)",
                      fontSize: "12px",
                      marginTop: "4px",
                      display: "block",
                      fontWeight: 500,
                    }}
                  >
                    To date and time must be greater than From date and time.
                  </span>
                )}
                {conflictingRequest && !isDateInvalid && (
                  <span
                    style={{
                      color: "var(--cms-warning-text, #b45309)",
                      fontSize: "12px",
                      marginTop: "4px",
                      display: "block",
                      fontWeight: 500,
                    }}
                  >
                    ⚠️ Conflict: Active ({conflictingRequest.approvalStatus || "Pending"}) request exists for this range.
                  </span>
                )}
              </div>
            </div>

            {conflictingRequest && !isDateInvalid && (
              <div
                style={{
                  padding: "8px 12px",
                  borderRadius: "6px",
                  backgroundColor: "rgba(234, 179, 8, 0.12)",
                  border: "1px solid rgba(234, 179, 8, 0.35)",
                  color: "var(--cms-warning-text, #b45309)",
                  fontSize: "12px",
                  lineHeight: "1.4",
                  fontWeight: 500,
                }}
              >
                ⚠️ Student already has an active ({conflictingRequest.approvalStatus || "Pending"}) request for this date/time range. Please select another date or time.
              </div>
            )}

            {/* 4. Reason */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Reason
              </label>
              <input
                disabled={isView || isSubmitting}
                placeholder="e.g. Medical appointment, family visit"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="cms-alloc-modal-input"
              />
            </div>
          </div>

          {/* Footer Buttons matching Screenshot 4 */}
          <div className="cms-alloc-modal-footer">
            <button
              type="button"
              className="cms-alloc-modal-cancel-btn"
              onClick={closeModal}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            {!isView && (
              <button
                type="submit"
                className="cms-alloc-modal-submit-btn"
                disabled={isDateInvalid || Boolean(conflictingRequest) || isSubmitting}
                style={isDateInvalid || Boolean(conflictingRequest) || isSubmitting ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
              >
                {isSubmitting ? "Saving..." : "Save"}
              </button>
            )}
          </div>
        </form>
      </Modal>
    );
  }

;

function TransferModal({
  modal,
  closeModal,
  blocks,
  rooms,
  beds,
  categories = [],
  feeConfigs = [],
  allocations,
  handleSaveTransfer,
  showToast,
}) {
    const isView = modal.mode === "view";
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [selectedStudentId, setSelectedStudentId] = useState(
      modal.data?.studentId ? String(modal.data.studentId) : (modal.data?.admissionNo || "")
    );
    const [actionType, setActionType] = useState(
      modal.data?.actionType || modal.data?.requestType || "Room Transfer (Change Room/Block)"
    );
    const [destinationBlock, setDestinationBlock] = useState(
      modal.data?.targetBlock || (blocks[0]?.name || "")
    );
    const [destinationRoom, setDestinationRoom] = useState(
      modal.data?.targetRoom || ""
    );
    const [destinationBed, setDestinationBed] = useState(
      modal.data?.targetBed || ""
    );
    const [reason, setReason] = useState(
      modal.data?.reason || ""
    );

    const isVacate = actionType === "Bed Vacate";

    const residentStudents = useMemo(() => {
      const map = new Map();
      if (modal?.data?.studentName) {
        const key = String(modal.data.studentId || modal.data.admissionNo || modal.data.id || "view-student");
        map.set(key, {
          id: modal.data.allocationId || modal.data.id,
          allocationId: modal.data.allocationId || modal.data.id,
          studentId: modal.data.studentId,
          name: modal.data.studentName,
          admissionNo: modal.data.admissionNo,
          blockName: modal.data.currentBlock || modal.data.fromHostelName || "Hostel",
          hostelId: modal.data.fromHostelId,
          room: modal.data.currentRoom || modal.data.fromRoomNumber || "-",
          roomId: modal.data.fromRoomId,
          bed: modal.data.fromBedId || "-",
          bedId: modal.data.fromBedId,
        });
      }
      allocations.forEach((a) => {
        if (isActiveAllocationStatus(a.status)) {
          const key = String(a.studentId || a.admissionNo || a.id);
          if (!map.has(key)) {
            map.set(key, {
              id: a.id,
              allocationId: a.id,
              studentId: a.studentId,
              name: a.studentName,
              admissionNo: a.admissionNo,
              blockName: a.blockName,
              hostelId: a.hostelId,
              room: a.room,
              roomId: a.roomId,
              bed: a.bed,
              bedId: a.bedId,
            });
          }
        }
      });
      return Array.from(map.values());
    }, [allocations, modal?.data]);

    // Destination block resolution
    const destBlockObj = useMemo(() => {
      return blocks.find((b) => b.name === destinationBlock || String(b.id) === String(destinationBlock)) || blocks[0] || null;
    }, [destinationBlock, blocks]);

    // Destination room options strictly deduplicated
    const destRooms = useMemo(() => {
      if (!destBlockObj) return [];
      const seen = new Set();
      const list = [];
      rooms.filter(
        (r) => r.blockName === destBlockObj.name || r.block === destBlockObj.name || r.block === destBlockObj.code || String(r.hostelId) === String(destBlockObj.id)
      ).forEach((r) => {
        const k = r.id ? `id-${r.id}` : `num-${cleanRoomNumber(r.roomNo)}`;
        if (!seen.has(k)) {
          seen.add(k);
          list.push(r);
        }
      });
      return list;
    }, [destBlockObj, rooms]);

    // Destination room resolution
    const destRoomObj = useMemo(() => {
      if (!destinationRoom) return null;
      return destRooms.find(
        (r) => r.roomNo === destinationRoom || `Room #${r.roomNo}` === destinationRoom || `Room ${r.roomNo}` === destinationRoom || cleanRoomNumber(r.roomNo) === cleanRoomNumber(destinationRoom) || String(r.id) === String(destinationRoom)
      ) || null;
    }, [destRooms, destinationRoom]);

    // Destination available beds (only real registered beds in database strictly deduplicated)
    const destBeds = useMemo(() => {
      if (!destRoomObj) return [];
      const rawBeds = [
        ...beds.filter((b) => String(b.roomId) === String(destRoomObj.id)),
        ...(Array.isArray(destRoomObj.beds) ? destRoomObj.beds : [])
      ];
      const avail = rawBeds.filter((b) => {
        const bStatus = (b.bedStatus || b.status || "").toLowerCase();
        return (bStatus === "available" || b.bedStatus === "Available") && !b.isOccupied;
      });
      const unique = [];
      const seen = new Set();
      for (const b of avail) {
        const k = b.id ? `id-${b.id}` : `num-${b.bedNumber}`;
        if (!seen.has(k)) {
          seen.add(k);
          unique.push(b);
        }
      }
      return unique;
    }, [beds, destRoomObj]);

    const handleSubmit = async (e) => {
      e.preventDefault();
      if (isSubmitting) return;
      const currentStudent = residentStudents.find(
        (s) => String(s.studentId) === String(selectedStudentId) || s.admissionNo === selectedStudentId
      );

      if (!currentStudent) {
        showToast("Please select an active resident student.", "warning");
        return;
      }

      let toBedId = null;
      if (!isVacate) {
        if (!destBlockObj) {
          showToast("Please select a destination hostel block.", "warning");
          return;
        }
        if (!destRoomObj) {
          showToast("Please select a destination room.", "warning");
          return;
        }
        const selBed = destBeds.find((b) => b.bedNumber === destinationBed);
        toBedId = selBed ? Number(selBed.id) : null;
        if (!toBedId) {
          showToast("Please select an available destination bed.", "warning");
          return;
        }
      }

      setIsSubmitting(true);
      try {
        await handleSaveTransfer({
          allocationId: currentStudent.allocationId,
          studentId: currentStudent.studentId,
          studentName: currentStudent.name,
          admissionNo: currentStudent.admissionNo,
          actionType: isVacate ? "Bed Vacate" : "Room Transfer",
          currentBlock: currentStudent.blockName,
          currentRoom: currentStudent.room,
          currentRoomDisplay: `${currentStudent.blockName} (#${currentStudent.room})`,
          fromHostelId: currentStudent.hostelId,
          fromRoomId: currentStudent.roomId,
          fromBedId: currentStudent.bedId,
          destinationBlock: destBlockObj?.name || destinationBlock,
          toHostelId: destBlockObj?.id || null,
          destinationRoom: destRoomObj ? `Room #${destRoomObj.roomNo}` : destinationRoom,
          toRoomId: destRoomObj?.id || null,
          destinationBed: destinationBed,
          toBedId,
          reason,
        });
        closeModal();
      } finally {
        setIsSubmitting(false);
      }
    };

    return (
      <Modal
        title={isView ? `Migration Details: ${modal.data?.studentName}` : "Request Transfer / Vacate Bed"}
        onClose={closeModal}
        className="cms-hostel-modal-lg"
      >
        <form onSubmit={handleSubmit}>
          <div className="cms-alloc-modal-form">
            {/* 1. Select Resident Student * */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Select Resident Student <span style={{ color: "var(--cms-red)" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <select
                  required
                  disabled={isView}
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="cms-alloc-modal-select"
                >
                  <option value="">Select Resident Student...</option>
                  {residentStudents.map((st) => (
                    <option key={st.studentId ? `rs-${st.studentId}` : (st.admissionNo ? `ra-${st.admissionNo}` : `ri-${st.id}`)} value={String(st.studentId || st.admissionNo || st.id)}>
                      {st.name} ({st.admissionNo || `ID: ${st.studentId}`} - {st.blockName} #{st.room})
                    </option>
                  ))}
                </select>
                <div className="cms-alloc-modal-chevron">
                  <ChevronDown size={16} />
                </div>
              </div>
            </div>

            {/* 2. Action Type * */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Action Type <span style={{ color: "var(--cms-red)" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <select
                  required
                  disabled={isView}
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value)}
                  className="cms-alloc-modal-select"
                >
                  <option value="Room Transfer (Change Room/Block)">Room Transfer (Change Room/Block)</option>
                  <option value="Bed Vacate">Bed Vacate</option>
                </select>
                <div className="cms-alloc-modal-chevron">
                  <ChevronDown size={16} />
                </div>
              </div>
            </div>

            {/* 3. Destination Hostel Block * (if not vacate) */}
            {!isVacate && (
              <div className="cms-alloc-modal-field">
                <label className="cms-alloc-modal-label">
                  Destination Hostel Block <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <div style={{ position: "relative" }}>
                  <select
                    disabled={isView}
                    value={destinationBlock}
                    onChange={(e) => {
                      setDestinationBlock(e.target.value);
                      setDestinationRoom("");
                      setDestinationBed("");
                    }}
                    className="cms-alloc-modal-select"
                  >
                    <option value="">Select Destination Block...</option>
                    {Array.from(new Map(blocks.map((b) => [String(b.id || b.name), b])).values()).map((b) => (
                      <option key={b.id || b.code || b.name} value={b.name}>
                        {b.name} ({b.type ? b.type + " Hostel" : "Hostel"})
                      </option>
                    ))}
                  </select>
                  <div className="cms-alloc-modal-chevron">
                    <ChevronDown size={16} />
                  </div>
                </div>
              </div>
            )}

            {/* 4. Grid: Destination Room * and Destination Bed Number * (if not vacate) */}
            {!isVacate && (
              <div className="cms-alloc-modal-grid">
                <div>
                  <label className="cms-alloc-modal-label">
                    Destination Room <span style={{ color: "var(--cms-red)" }}>*</span>
                  </label>
                  <div style={{ position: "relative" }}>
                    <select
                      disabled={isView}
                      value={destinationRoom}
                      onChange={(e) => {
                        setDestinationRoom(e.target.value);
                        setDestinationBed("");
                      }}
                      className="cms-alloc-modal-select"
                    >
                      <option value="">Select Room...</option>
                      {destRooms.map((r) => (
                        <option key={r.id || r.roomNo} value={r.roomNo}>
                          Room #{r.roomNo} {r.type ? `(${r.type})` : ""}
                        </option>
                      ))}
                    </select>
                    <div className="cms-alloc-modal-chevron">
                      <ChevronDown size={16} />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="cms-alloc-modal-label">
                    Destination Bed Number <span style={{ color: "var(--cms-red)" }}>*</span>
                  </label>
                  <div style={{ position: "relative" }}>
                    <select
                      disabled={isView}
                      value={destinationBed}
                      onChange={(e) => setDestinationBed(e.target.value)}
                      className="cms-alloc-modal-select"
                    >
                      {!destRoomObj ? (
                        <option value="">Select Room first...</option>
                      ) : destBeds.length === 0 ? (
                        <option value="">No beds available in this room</option>
                      ) : (
                        <>
                          <option value="">Select Bed Number...</option>
                          {destBeds.map((bd) => (
                            <option key={bd.id || bd.bedNumber} value={bd.bedNumber}>
                              {bd.bedNumber} ({bd.bedStatus || "Available"})
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                    <div className="cms-alloc-modal-chevron">
                      <ChevronDown size={16} />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 4b. Recalculated Sharing Fee Preview on Room Transfer */}
            {!isVacate && destRoomObj && (() => {
              const destFee = resolveHostelSharingFee({
                room: destRoomObj,
                hostelId: destBlockObj?.id || destRoomObj.hostelId,
                roomTypeId: destRoomObj.roomTypeId,
                feeConfigList: feeConfigs,
                categoryList: categories,
                roomList: rooms,
              });
              return (
                <div
                  style={{
                    background: "var(--cms-subtle)",
                    border: "1px solid var(--cms-border)",
                    borderRadius: 10,
                    padding: "9px 14px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 8,
                    fontSize: 12,
                  }}
                >
                  <span>
                    New Room Sharing: <strong>{destFee.sharingType}</strong> ({destFee.capacity} Bed{destFee.capacity === 1 ? "" : "s"})
                  </span>
                  <span>
                    Updated Hostel Fee: <strong style={{ color: destFee.isFeeConfigured ? "var(--cms-green)" : "var(--cms-amber)" }}>
                      {destFee.isFeeConfigured ? `₹${destFee.monthlyFee.toLocaleString()} / ${destFee.feeFrequency}` : "Fee Not Configured"}
                    </strong>
                  </span>
                </div>
              );
            })()}

            {/* 5. Reason */}
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Reason
              </label>
              <input
                disabled={isView}
                placeholder="e.g. Switched to Non-Residential / Day Scholar after 3 months"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="cms-alloc-modal-input"
              />
            </div>
          </div>

          {/* Footer Buttons matching Screenshot 3 */}
          <div className="cms-alloc-modal-footer">
            <button
              type="button"
              className="cms-alloc-modal-cancel-btn"
              onClick={closeModal}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            {!isView && (
              <button
                type="submit"
                disabled={isSubmitting}
                className="cms-alloc-modal-submit-btn"
                style={isSubmitting ? { opacity: 0.6, cursor: "not-allowed" } : {}}
              >
                {isSubmitting ? "Processing..." : "Approve & Release Bed"}
              </button>
            )}
          </div>
        </form>
      </Modal>
    );
  }



  // ── 12. HostelFeeConfigModal (Configure DB Sharing-Wise Fees via /api/v1/hostel/fees) ──
  function HostelFeeConfigModal({
    modal,
    closeModal,
    blocks = [],
    categories = [],
    rooms = [],
    allocations = [],
    feeConfigs = [],
    refreshCategories,
    handleSaveHostelFeeConfig,
    showToast,
  }) {
    const init = modal.data || {};
    const matchedInitRoom =
      (Array.isArray(rooms) ? rooms : []).find(
        (r) =>
          (init.roomId && Number(r.id) === Number(init.roomId)) ||
          (init.hostelId &&
            init.roomNumber &&
            Number(r.hostelId) === Number(init.hostelId) &&
            cleanRoomNumber(r.roomNo || r.roomNumber) === cleanRoomNumber(init.roomNumber))
      ) || null;
    const matchedInitBlock =
      (init.hostelId && blocks.find((b) => Number(b.id) === Number(init.hostelId))) ||
      (matchedInitRoom?.hostelId && blocks.find((b) => Number(b.id) === Number(matchedInitRoom.hostelId))) ||
      (init.blockName && blocks.find((b) => String(b.name || "").trim().toLowerCase() === String(init.blockName).trim().toLowerCase())) ||
      blocks[0] ||
      null;
    const defaultBlockId = init.hostelId || matchedInitRoom?.hostelId || matchedInitBlock?.id || "";

    const normAcVal = (val = "", extra = "") => {
      const text = `${val || ""} ${extra || ""}`.trim().toLowerCase();
      if (!text) return "";
      if (/non[-\s]?ac/.test(text)) return "non-ac";
      if (/\bac\b/.test(text)) return "ac";
      return "";
    };

    const buildBlockAwareCategories = (targetBlockId) => {
      const byId = new Map();
      const nonDeluxeMaster = (Array.isArray(categories) ? categories : []).filter(
        (c) => c && c.id !== undefined && c.id !== null && String(c.id).trim() !== "" && !isDeluxeCategory(c)
      );
      nonDeluxeMaster.forEach((c) => {
        const cap =
          inferHostelSharingCapacity(c.name || c.specification || c.roomTypeSpecification, c.capacity || c.bedCapacity || 0) || 1;
        const acLabel = c.acType || (normAcVal(c.name || c.specification || c.type) === "ac" ? "AC" : "Non-AC");
        byId.set(String(c.id), {
          ...c,
          capacity: cap,
          acType: acLabel,
          name: sanitizeNonDeluxeLabel(c.name || c.specification, acLabel, cap),
        });
      });

      const blockRooms = (Array.isArray(rooms) ? rooms : []).filter(
        (r) => !targetBlockId || Number(r.hostelId) === Number(targetBlockId)
      );
      const blockAllocs = (Array.isArray(allocations) ? allocations : []).filter(
        (a) => !targetBlockId || Number(a.hostelId) === Number(targetBlockId)
      );

      const blockRoomTypeIds = new Set();
      const blockTierKeys = new Set();
      const registerBlockTier = (capVal, acVal) => {
        if (capVal) blockTierKeys.add(`${Number(capVal)}|${normAcVal(acVal)}`);
      };

      const addDerivedRoomType = (rtId, rawSpec, rawCap, rawAc) => {
        if (rtId === undefined || rtId === null || String(rtId).trim() === "") return;
        const key = String(rtId);
        blockRoomTypeIds.add(key);
        const origCat = (Array.isArray(categories) ? categories : []).find((c) => Number(c.id) === Number(rtId));
        const specCandidate =
          rawSpec || origCat?.roomTypeSpecification || origCat?.name || origCat?.specification || "";
        const cap =
          inferHostelSharingCapacity(specCandidate, rawCap || origCat?.capacity || origCat?.bedCapacity || 0) || 1;
        const acNorm = normAcVal(rawAc || origCat?.acType, specCandidate);
        const acLabel = acNorm === "ac" ? "AC" : "Non-AC";
        registerBlockTier(cap, acLabel);
        if (!byId.has(key)) {
          byId.set(key, {
            id: rtId,
            name: sanitizeNonDeluxeLabel(specCandidate, acLabel, cap),
            specification: sanitizeNonDeluxeLabel(specCandidate, acLabel, cap),
            capacity: cap,
            acType: acLabel,
            status: origCat?.status || "Active",
          });
        }
      };

      blockRooms.forEach((r) => {
        const cap = inferHostelSharingCapacity(r.type || r.roomTypeSpecification, r.capacity || r.bedCapacity || 0);
        registerBlockTier(cap, r.acType || r.type);
        if (r.roomTypeId) {
          addDerivedRoomType(r.roomTypeId, r.type || r.roomTypeSpecification, cap, r.acType);
        }
      });

      blockAllocs.forEach((a) => {
        const cap = inferHostelSharingCapacity(
          a.roomTypeSpecification || a.sharingType,
          a.sharingCapacity || a.bedCapacity || 0
        );
        registerBlockTier(cap, a.acType || a.roomTypeSpecification);
        if (a.roomTypeId) {
          addDerivedRoomType(a.roomTypeId, a.roomTypeSpecification || a.sharingType, cap, a.acType);
        }
      });

      if (matchedInitRoom?.roomTypeId && (!targetBlockId || Number(matchedInitRoom.hostelId) === Number(targetBlockId))) {
        addDerivedRoomType(
          matchedInitRoom.roomTypeId,
          matchedInitRoom.type || init.roomTypeSpecification || init.sharingType,
          matchedInitRoom.capacity || init.capacity,
          matchedInitRoom.acType || init.acType
        );
      }

      if (init.roomTypeId && (!targetBlockId || !init.hostelId || Number(init.hostelId) === Number(targetBlockId))) {
        addDerivedRoomType(
          init.roomTypeId,
          init.roomTypeSpecification || init.sharingType,
          init.capacity,
          init.acType
        );
      }

      const list = Array.from(byId.values());
      if (targetBlockId && (blockRoomTypeIds.size > 0 || blockTierKeys.size > 0)) {
        list.sort((a, b) => {
          const aBlockHit =
            blockRoomTypeIds.has(String(a.id)) ||
            blockTierKeys.has(`${Number(a.capacity || 0)}|${normAcVal(a.acType, a.name)}`)
              ? 0
              : 1;
          const bBlockHit =
            blockRoomTypeIds.has(String(b.id)) ||
            blockTierKeys.has(`${Number(b.capacity || 0)}|${normAcVal(b.acType, b.name)}`)
              ? 0
              : 1;
          if (aBlockHit !== bBlockHit) return aBlockHit - bBlockHit;
          return Number(a.capacity || 0) - Number(b.capacity || 0);
        });
      }
      return list;
    };

    const resolveBestCategoryId = (optionList, preferredRtId = "") => {
      if (!Array.isArray(optionList) || optionList.length === 0) return "";
      const targetRtId = preferredRtId || init.roomTypeId || matchedInitRoom?.roomTypeId || "";
      if (targetRtId && optionList.some((c) => Number(c.id) === Number(targetRtId))) {
        return String(targetRtId);
      }
      const targetCap =
        inferHostelSharingCapacity(
          init.sharingType || init.roomTypeSpecification || matchedInitRoom?.type,
          init.capacity || matchedInitRoom?.capacity || 0
        ) || null;
      const targetAcNorm = normAcVal(init.acType || matchedInitRoom?.acType, init.roomTypeSpecification || matchedInitRoom?.type);
      const exactCapAndAc = optionList.find(
        (c) =>
          targetCap &&
          Number(c.capacity) === Number(targetCap) &&
          (!targetAcNorm || normAcVal(c.acType, c.name) === targetAcNorm)
      );
      if (exactCapAndAc) return String(exactCapAndAc.id);
      const capOrLabelMatch = optionList.find(
        (c) =>
          (targetCap && Number(c.capacity) === Number(targetCap)) ||
          (init.sharingType &&
            getSharingTypeLabel(c.capacity, c.name || c.specification).toLowerCase() ===
              String(init.sharingType).toLowerCase())
      );
      return String((capOrLabelMatch || optionList[0])?.id || "");
    };

    const initialCategories = buildBlockAwareCategories(defaultBlockId);
    const defaultRoomTypeId = resolveBestCategoryId(initialCategories);

    const existingConfig = feeConfigs.find(
      (f) =>
        (!defaultBlockId || Number(f.hostelId) === Number(defaultBlockId)) &&
        Number(f.roomTypeId) === Number(defaultRoomTypeId)
    );

    const [hostelId, setHostelId] = useState(String(defaultBlockId || ""));
    const [roomTypeId, setRoomTypeId] = useState(String(defaultRoomTypeId || ""));
    const [feeFrequency, setFeeFrequency] = useState(existingConfig?.feeFrequency || "Monthly");
    const [hostelFeeAmount, setHostelFeeAmount] = useState(
      existingConfig?.hostelFeeAmount !== undefined ? String(existingConfig.hostelFeeAmount) : ""
    );
    const [securityDeposit, setSecurityDeposit] = useState(
      existingConfig?.securityDeposit !== undefined ? String(existingConfig.securityDeposit) : "0"
    );
    const [effectiveDate, setEffectiveDate] = useState(() => getTodayDateStr());
    const [submitError, setSubmitError] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    const activeCategories = buildBlockAwareCategories(hostelId);

    useEffect(() => {
      if (categories.length === 0 && typeof refreshCategories === "function") {
        refreshCategories();
      }
    }, [categories.length, refreshCategories]);

    const syncMatchedConfig = (nextHostelId, nextRoomTypeId) => {
      const match = feeConfigs.find(
        (f) =>
          (!nextHostelId || Number(f.hostelId) === Number(nextHostelId)) &&
          Number(f.roomTypeId) === Number(nextRoomTypeId)
      );
      if (match) {
        setHostelFeeAmount(String(match.hostelFeeAmount ?? ""));
        setSecurityDeposit(String(match.securityDeposit ?? "0"));
        if (match.feeFrequency) setFeeFrequency(match.feeFrequency);
      } else {
        setHostelFeeAmount("");
        setSecurityDeposit("0");
      }
    };

    useEffect(() => {
      if (activeCategories.length === 0) return;
      const isCurrentValid =
        roomTypeId && activeCategories.some((c) => String(c.id) === String(roomTypeId));
      if (!isCurrentValid) {
        const nextRtId = resolveBestCategoryId(activeCategories);
        if (nextRtId && nextRtId !== String(roomTypeId)) {
          setRoomTypeId(nextRtId);
          syncMatchedConfig(hostelId, nextRtId);
        }
      }
    }, [hostelId, categories, rooms]);

    const currentMatchedConfig = feeConfigs.find(
      (f) =>
        (!hostelId || Number(f.hostelId) === Number(hostelId)) &&
        Number(f.roomTypeId) === Number(roomTypeId)
    );

    const handleSubmit = async (e) => {
      e.preventDefault();
      if (isSubmitting) return;
      setSubmitError("");

      if (!hostelId) {
        setSubmitError("Please select a hostel block.");
        return;
      }
      if (!roomTypeId) {
        setSubmitError("Please select a room sharing category.");
        return;
      }
      const amt = parseFloat(hostelFeeAmount);
      if (isNaN(amt) || amt < 0) {
        setSubmitError("Please enter a valid non-negative hostel fee amount.");
        return;
      }

      setIsSubmitting(true);
      try {
        await handleSaveHostelFeeConfig({
          id: currentMatchedConfig?.id,
          feeConfigId: currentMatchedConfig?.feeConfigId,
          hostelId: Number(hostelId),
          roomTypeId: Number(roomTypeId),
          feeFrequency,
          hostelFeeAmount: amt,
          securityDeposit: parseFloat(securityDeposit) || 0,
          effectiveDate,
          status: "Active",
        });
        closeModal();
      } catch (err) {
        const msg = getApiErrorMessage(err) || err?.message || "Failed to save hostel fee configuration.";
        setSubmitError(msg);
        showToast(msg, "error");
      } finally {
        setIsSubmitting(false);
      }
    };

    return (
      <Modal isOpen={true} onClose={closeModal} title="Configure Sharing-Wise Hostel Fee" size="md">
        <form onSubmit={handleSubmit} className="cms-alloc-modal-form">
          <div className="cms-alloc-modal-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {submitError && (
              <div
                style={{
                  background: "var(--cms-red-soft)",
                  border: "1px solid var(--cms-red)",
                  color: "var(--cms-red)",
                  borderRadius: 8,
                  padding: "8px 12px",
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {submitError}
              </div>
            )}

            <div className="cms-hostel-form-grid">
              <div className="cms-alloc-modal-field">
                <label className="cms-alloc-modal-label">
                  Hostel Block <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <select
                  required
                  className="cms-alloc-modal-select"
                  value={hostelId}
                  onChange={(e) => {
                    const nextHostelId = e.target.value;
                    setHostelId(nextHostelId);
                    const nextOpts = buildBlockAwareCategories(nextHostelId);
                    const nextRtId = resolveBestCategoryId(nextOpts, roomTypeId);
                    setRoomTypeId(nextRtId);
                    syncMatchedConfig(nextHostelId, nextRtId);
                  }}
                >
                  <option value="">Select Hostel Block...</option>
                  {blocks.map((b) => (
                    <option key={b.id} value={String(b.id)}>
                      {b.name} {b.code ? `(${b.code})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cms-alloc-modal-field">
                <label className="cms-alloc-modal-label">
                  Room Sharing Type <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <select
                  required
                  className="cms-alloc-modal-select"
                  value={roomTypeId}
                  onChange={(e) => {
                    setRoomTypeId(e.target.value);
                    syncMatchedConfig(hostelId, e.target.value);
                  }}
                >
                  <option value="">Select Room Sharing Type...</option>
                  {activeCategories.map((c) => {
                    const label = getSharingTypeLabel(c.capacity, c.name || c.specification);
                    return (
                      <option key={c.id} value={String(c.id)}>
                        {c.name || label} — {label} ({c.capacity || 1} Bed{Number(c.capacity) === 1 ? "" : "s"})
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {activeCategories.length === 0 && (
              <div style={{ fontSize: 12, color: "var(--cms-amber)", fontWeight: 600 }}>
                No room sharing types found. Create room sharing types under Hostel Master Setup first.
              </div>
            )}

            <div className="cms-hostel-form-grid">
              <div className="cms-alloc-modal-field">
                <label className="cms-alloc-modal-label">
                  Hostel Fee Amount (₹) <span style={{ color: "var(--cms-red)" }}>*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  className="cms-alloc-modal-input"
                  value={hostelFeeAmount}
                  onChange={(e) => setHostelFeeAmount(e.target.value)}
                  placeholder="Enter sharing fee amount"
                />
              </div>

              <div className="cms-alloc-modal-field">
                <label className="cms-alloc-modal-label">Fee Frequency</label>
                <select
                  className="cms-alloc-modal-select"
                  value={feeFrequency}
                  onChange={(e) => setFeeFrequency(e.target.value)}
                >
                  <option value="Monthly">Monthly</option>
                  <option value="Quarterly">Quarterly</option>
                  <option value="Semester">Semester</option>
                  <option value="Annual">Annual</option>
                </select>
              </div>
            </div>

            <div className="cms-hostel-form-grid">
              <div className="cms-alloc-modal-field">
                <label className="cms-alloc-modal-label">Security Deposit (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="cms-alloc-modal-input"
                  value={securityDeposit}
                  onChange={(e) => setSecurityDeposit(e.target.value)}
                />
              </div>

              <div className="cms-alloc-modal-field">
                <label className="cms-alloc-modal-label">Effective Date</label>
                <input
                  type="date"
                  className="cms-alloc-modal-input"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="cms-alloc-modal-footer">
            <button
              type="button"
              className="cms-alloc-modal-cancel-btn"
              onClick={closeModal}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || activeCategories.length === 0}
              className="cms-alloc-modal-submit-btn"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: "var(--cms-primary)",
                color: "#fff",
              }}
            >
              <Save size={14} />
              {isSubmitting ? "Saving..." : currentMatchedConfig ? "Update Fee Config" : "Save Fee Config"}
            </button>
          </div>
        </form>
      </Modal>
    );
  }

// Student-Wise Individual Hostel Fee Modal (Set Fee / Edit Fee without touching other students)
function StudentHostelFeeModal({
  modal,
  closeModal,
  rooms = [],
  categories = [],
  feeConfigs = [],
  handleSaveStudentAllocationFee,
}) {
  const alloc = modal.data || {};
  const matchedRoom =
    rooms.find((r) => Number(r.id) === Number(alloc.roomId)) ||
    rooms.find((r) => String(r.roomNo || "") === String(alloc.roomNumber || ""));
  const resolvedFeeInfo = resolveHostelSharingFee({
    allocation: alloc,
    room: matchedRoom,
    hostelId: alloc.hostelId || matchedRoom?.hostelId,
    roomTypeId: alloc.roomTypeId || matchedRoom?.roomTypeId,
    feeConfigList: feeConfigs,
    categoryList: categories,
    roomList: rooms,
  });
  const autoAmount =
    Number(alloc.autoCalculatedFee) > 0
      ? Number(alloc.autoCalculatedFee)
      : resolvedFeeInfo.isFeeConfigured
        ? Number(resolvedFeeInfo.monthlyFee || 0)
        : 0;
  const initialFee =
    alloc.isFeeOverridden && alloc.customMonthlyFee !== null && alloc.customMonthlyFee !== undefined
      ? String(alloc.customMonthlyFee)
      : alloc.isFeeConfigured && alloc.monthlyFee !== "" && alloc.monthlyFee !== null && alloc.monthlyFee !== undefined
        ? String(alloc.monthlyFee)
        : autoAmount > 0
          ? String(autoAmount)
          : "";
  const initialAdj =
    initialFee !== "" && Number.isFinite(Number(initialFee))
      ? String(Math.round(Number(initialFee) - autoAmount))
      : "0";

  const [monthlyFeeInput, setMonthlyFeeInput] = useState(initialFee);
  const [adjustmentInput, setAdjustmentInput] = useState(initialAdj);
  const [useAutoDefault, setUseAutoDefault] = useState(false);
  const [isCustomModified, setIsCustomModified] = useState(Boolean(alloc.isFeeOverridden));
  const [errorMsg, setErrorMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleMonthlyChange = (val) => {
    setErrorMsg("");
    setUseAutoDefault(false);
    setIsCustomModified(true);
    setMonthlyFeeInput(val);
    if (val === "") {
      setAdjustmentInput("");
      return;
    }
    const parsed = Number(val);
    if (Number.isFinite(parsed)) {
      setAdjustmentInput(String(Math.round(parsed - autoAmount)));
    }
  };

  const handleAdjustmentChange = (val) => {
    setErrorMsg("");
    setUseAutoDefault(false);
    setIsCustomModified(true);
    setAdjustmentInput(val);
    if (val === "" || val === "-" || val === "+") return;
    const parsedAdj = Number(val);
    if (Number.isFinite(parsedAdj)) {
      setMonthlyFeeInput(String(Math.round(autoAmount + parsedAdj)));
    }
  };

  const handleResetToAuto = () => {
    setErrorMsg("");
    setUseAutoDefault(true);
    setIsCustomModified(false);
    setMonthlyFeeInput(autoAmount > 0 ? String(autoAmount) : "");
    setAdjustmentInput("0");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const parsed = Number(monthlyFeeInput);
    if (monthlyFeeInput === "" || !Number.isFinite(parsed) || parsed < 0) {
      setErrorMsg("Please enter a valid non-negative Monthly Hostel Fee.");
      return;
    }

    setErrorMsg("");
    setIsSubmitting(true);
    try {
      await handleSaveStudentAllocationFee({
        allocation: alloc,
        monthlyFee: Math.round(parsed),
        autoCalculatedFee: autoAmount,
        useAutoDefault: useAutoDefault && autoAmount > 0,
      });
      closeModal();
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.title ||
        (typeof err?.response?.data === "string" ? err.response.data : "") ||
        err?.message ||
        "Failed to save student hostel fee.";
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      title={alloc.isFeeConfigured !== false ? "Edit Student Hostel Fee" : "Set Student Hostel Fee"}
      onClose={closeModal}
      className="cms-hostel-modal-md"
    >
      <form onSubmit={handleSubmit}>
        <div className="cms-alloc-modal-form">
          {errorMsg && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "rgba(220, 38, 38, 0.08)",
                border: "1px solid rgba(220, 38, 38, 0.25)",
                color: "var(--cms-red, #dc2626)",
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              {errorMsg}
            </div>
          )}

          {/* Read-only Individual Student Summary */}
          <div
            style={{
              background: "var(--cms-subtle)",
              border: "1px solid var(--cms-border)",
              borderRadius: 10,
              padding: "12px 14px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              fontSize: 12.5,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 14, color: "var(--cms-text)" }}>
                {alloc.studentName || "Student"}
              </strong>
              <span style={{ fontSize: 11.5, color: "var(--cms-muted)", fontWeight: 600 }}>
                {alloc.admissionNo || `ID: ${alloc.studentId || "-"}`}
              </span>
            </div>
            <div style={{ color: "var(--cms-muted)", fontSize: 12 }}>
              {alloc.blockName || "-"} • {alloc.room || (alloc.roomNumber ? `Room #${alloc.roomNumber}` : "-")} •{" "}
              {alloc.bed || alloc.bedNumber || "-"} •{" "}
              <strong style={{ color: "var(--cms-text)" }}>
                {alloc.sharingType || resolvedFeeInfo.sharingType || "Room Allocation"}
              </strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 4, borderTop: "1px dashed var(--cms-border)" }}>
              <span style={{ color: "var(--cms-muted)" }}>Auto-Calculated Fee:</span>
              <strong style={{ color: autoAmount > 0 ? "var(--cms-green)" : "var(--cms-amber)" }}>
                {autoAmount > 0 ? `₹${autoAmount.toLocaleString()} / Monthly` : "Not Configured"}
              </strong>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Monthly Hostel Fee (₹) <span style={{ color: "var(--cms-red)" }}>*</span>
              </label>
              <input
                type="number"
                min="0"
                step="1"
                required
                disabled={isSubmitting}
                placeholder="Enter student fee amount"
                value={monthlyFeeInput}
                onChange={(e) => handleMonthlyChange(e.target.value)}
                className="cms-alloc-modal-input"
              />
            </div>

            <div className="cms-alloc-modal-field">
              <label className="cms-alloc-modal-label">
                Fee Adjustment (₹)
              </label>
              <input
                type="number"
                step="1"
                disabled={isSubmitting}
                placeholder="e.g. +1000 or -500"
                value={adjustmentInput}
                onChange={(e) => handleAdjustmentChange(e.target.value)}
                className="cms-alloc-modal-input"
              />
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <span style={{ fontSize: 11.5, color: "var(--cms-muted)" }}>
              Changes save for <strong>{alloc.studentName || "this student"}</strong> only.
            </span>
            {isCustomModified && autoAmount > 0 && (
              <button
                type="button"
                className="cms-btn cms-btn-outline"
                disabled={isSubmitting}
                style={{ height: 28, padding: "0 10px", fontSize: 11.5, fontWeight: 600, borderRadius: 6 }}
                onClick={handleResetToAuto}
              >
                Reset to Auto (₹{autoAmount.toLocaleString()})
              </button>
            )}
          </div>
        </div>

        <div className="cms-alloc-modal-footer">
          <button
            type="button"
            className="cms-alloc-modal-cancel-btn"
            onClick={closeModal}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="cms-alloc-modal-submit-btn"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "var(--cms-primary)",
              color: "#fff",
              opacity: isSubmitting ? 0.65 : 1,
            }}
          >
            <Save size={14} />
            {isSubmitting ? "Saving..." : "Save Fee"}
          </button>
        </div>
      </form>
    </Modal>
  );
}



