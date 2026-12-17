import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CalendarClock, CalendarDays, ClipboardClock, Clock, Coffee, Download, FileSpreadsheet, Pencil, PieChart, Upload, UserCheck, UserX, Users } from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import Search3DIcon from "@/shared/components/Search3DIcon.jsx";
import { Modal, SkeletonPage, Toast } from "@/shared/components/Ui.jsx";
import ErrorBoundary from "@/shared/components/ErrorBoundary.jsx";
import apiClient, { getApiErrorMessage } from "@/api/apiClient.js";
import { admissionSequence, fetchAdminGroups, fetchAdminLevels, hasCompletedPlacement, list as extractStudentList } from "@/api/studentApi.js";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import holidayApi from "@/api/holidayApi.js";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { getAuthUser } from "@/modules/auth/authStorage.js";
import FacultyMyAttendance from "@/modules/faculty/pages/FacultyMyAttendance.jsx";
import StaffRegularizePanel from "./StaffRegularizePanel.jsx";
import useLiveModuleSync from "@/hooks/useLiveModuleSync.js";
import "./AttendancePage.css";
import "./AttendanceTimingConfigPage.css";
// Only explicit mismatches are rejected; older scoped DTOs omit scope fields.
function matchesAttendanceScope(row, scope) {
  if (!row || typeof row !== "object") return false;
  return Object.entries(scope).every(([key, expected]) => {
    if (expected == null || expected === "") return true;
    const actual = row[key] ?? row[key[0].toUpperCase() + key.slice(1)];
    return actual == null || actual === "" || String(actual) === String(expected);
  });
}
function isAllocatedStudentRow(row, allocatedIds = null) {
  if (!row || typeof row !== "object") return false;
  const studentId = String(get(row, "studentId", "StudentId", "id", "Id") ?? "").trim();
  if (!studentId) return false;
  if (allocatedIds instanceof Set && !allocatedIds.has(studentId)) return false;

  const rawRoll = String(get(row, "rollNumber", "RollNumber", "rollNo", "RollNo", "roll", "Roll") ?? "").trim();
  const hasRoll = Boolean(
    rawRoll && !["-", "—", "–", "null", "undefined", "n/a", "not assigned", "unassigned", "unallocated", "pending"].includes(rawRoll.toLowerCase()) && !/^0+$/.test(rawRoll),
  );
  if (!hasRoll) return false;

  const rawSectionId = get(row, "sectionId", "SectionId");
  const rawSectionName = String(get(row, "sectionName", "SectionName", "section", "Section") ?? "").trim();
  const hasSection = Boolean(
    (rawSectionId != null && rawSectionId !== "" && Number(rawSectionId) > 0)
    || (rawSectionName && !["-", "—", "–", "null", "undefined"].includes(rawSectionName.toLowerCase())),
  );
  return hasSection;
}
function attendanceEmptyMessage({ loading, setupMessage, error, searching, hasStudents, personLabel = "students" }) {
  if (setupMessage) return "No attendance records found";
  if (loading) return "Loading attendance records…";
  if (error) return "Attendance records could not be loaded. Please try again.";
  if (searching) return `No ${personLabel} found matching the selected filters.`;
  if (hasStudents === false) return `No ${personLabel} available`;
  return "No attendance records found";
}


const STUDENT_STATUSES = ["Present", "Absent", "Half Day"];
const STUDENT_SESSION_STATUSES = ["Present", "Absent"];
const dailyStudentStatus = (morning, afternoon) => {
  if (!STUDENT_SESSION_STATUSES.includes(morning) || !STUDENT_SESSION_STATUSES.includes(afternoon)) return "Select both sessions";
  return morning === afternoon ? morning : "Half Day";
};
const STAFF_STATUSES = ["Present", "Absent", "Leave", "Late"];
const STUDENT_LABEL = { 1: "Present", 2: "Absent", 4: "Half Day", 5: "Holiday" };
const STAFF_LABEL = {
  0: "Present",
  1: "Present",
  2: "Absent",
  3: "Late",
  4: "Leave",
  5: "Holiday",
  6: "Leave",
  Present: "Present",
  Absent: "Absent",
  Late: "Late",
  Leave: "Leave",
  Holiday: "Holiday",
  HalfDay: "Leave",
  "Half Day": "Leave",
  "Half-Day": "Leave"
};
const VALUE = {
  Present: 1,
  Absent: 2,
  Late: 3,
  Leave: 6,
  "Half Day": 4,
  "Half-Day": 4,
  Holiday: 5
};
const asList = (v) => (Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : Array.isArray(v?.Items) ? v.Items : Array.isArray(v?.records) ? v.records : Array.isArray(v?.data) ? v.data : []).filter((row) => row && typeof row === "object");
const body = (r) => r?.data?.data ?? r?.data ?? r ?? {};
const get = (o, ...keys) => keys.map((k) => o?.[k]).find((v) => v !== undefined && v !== null);
// Sort by most recent admission timestamp first, then latest Admission No sequence / Student ID descending.
export const getAdmissionTimestamp = (row, admissions = new Map()) => {
  const admissionNo = String(get(row, "admissionNo", "admissionNumber", "AdmissionNo") ?? "").trim();
  const studentId = String(get(row, "studentId", "StudentId", "id", "Id") ?? "").trim();
  const mapped = (admissionNo ? admissions.get(admissionNo) : null) || (studentId ? admissions.get(`id:${studentId}`) : null);
  const direct = get(row, "admissionDate", "AdmissionDate");
  const raw = direct || mapped;
  const str = String(raw || "").trim();
  const key = str.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key.startsWith("0001-")) return null;
  if (str.length > 10) {
    const parsed = Date.parse(str);
    if (Number.isFinite(parsed)) {
      const isMidnight = /^\d{4}-\d{2}-\d{2}[T ]00:00:00(?:\.0+)?(?:Z)?$/i.test(str);
      if (isMidnight && mapped && String(mapped).trim().slice(0, 10) === key) {
        const mappedParsed = Date.parse(String(mapped).trim());
        if (Number.isFinite(mappedParsed)) return mappedParsed;
      }
      return parsed;
    }
  }
  const timestamp = Date.parse(`${key}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === key ? timestamp : null;
};
export const compareAdmissionDates = (a, b, admissions = new Map()) => {
  const left = getAdmissionTimestamp(a, admissions), right = getAdmissionTimestamp(b, admissions);
  const seqDiff = admissionSequence(b) - admissionSequence(a);
  const idA = String(get(a, "studentId", "StudentId", "id", "Id") ?? "").trim();
  const idB = String(get(b, "studentId", "StudentId", "id", "Id") ?? "").trim();
  const tie = () => seqDiff || idB.localeCompare(idA, undefined, { numeric: true });
  if (left === null) return right === null ? tie() : 1;
  if (right === null) return -1;
  return right - left || tie();
};
const num = (v) => v === "" || v == null ? undefined : Number(v);
const getTodayDate = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};
const studentStatus = (v) => STUDENT_LABEL[v] ?? (v === "Half-Day" ? "Half Day" : v) ?? "—";
const staffStatus = (v) => {
  if (v == null || v === "" || v === "—") return "—";
  if (v === "Not Marked") return "Not Marked";
  return STAFF_LABEL[v] ?? STAFF_LABEL[Number(v)] ?? (STAFF_STATUSES.includes(v) ? v : "—");
};
const status = (v, staff = false) => staff ? staffStatus(v) : studentStatus(v);
const studentSessionStatus = (row, session) => {
  const capitalized = `${session[0].toUpperCase()}${session.slice(1)}`;
  return studentStatus(get(row, `${session}Status`, `${capitalized}Status`, `${session}AttendanceStatus`, `${capitalized}AttendanceStatus`, `${session}SessionStatus`, session, capitalized, `${session}Attendance`));
};
const attendancePercentage = (row) => {
  const parsed = Number.parseFloat(String(get(row, "attendancePercentage", "percentage") ?? 0).replace("%", ""));
  return Number.isFinite(parsed) ? parsed : 0;
};
const staffType = (v) => {
  if (v === "" || v == null) return undefined;
  const n = Number(v);
  if (n === 1 || n === 2) return n;
  return /non/i.test(String(v)) ? 2 : 1;
};
const ATTENDANCE_PAGE_SIZE = 5;
const ATTENDANCE_PAGE_SIZE_OPTIONS = [5, 10, 15, 25];
const Field = ({ label, children }) => <label className="att-field"><span>{label}</span>{children}</label>;
function Select({ label, value, onChange, items = [], all, disabled = false, mutedPlaceholder = false, error }) { return <Field label={label}><select className={mutedPlaceholder && !value ? "is-placeholder" : undefined} value={value} onChange={onChange} disabled={disabled}>{all ? <option value="">{all}</option> : null}{items.map((x) => { const id = get(x, "id", "Id", "sectionId", "programId", "groupId", "academicLevelId", "departmentId", "facultyId", "staffId", "academicYearId", "boardId") ?? x, name = get(x, "name", "Name", "sectionName", "programName", "programmeName", "groupName", "levelName", "departmentName", "staffName", "facultyName", "academicYearName", "boardName") ?? x; return <option key={String(id)} value={id}>{name}</option>; })}</select>{error && <small className="attendance-import-error" role="alert">{error}</small>}</Field>; }

function AttendancePagination({ page, totalRows, pageSize, onPageChange, onPageSizeChange, unit = "records" }) {
  const [customMode, setCustomMode] = useState(!ATTENDANCE_PAGE_SIZE_OPTIONS.includes(pageSize));
  const [customSize, setCustomSize] = useState(String(pageSize));
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const currentPage = Math.min(page, totalPages);
  const navStyle = { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: 8, minHeight: 60, padding: "8px 16px", borderTop: "1px solid var(--cms-border, #d5dfb7)", background: "var(--cms-primary-soft, #e9efd9)", color: "var(--cms-muted, #71815e)", fontSize: 14, fontWeight: 600 };
  const controlStyle = { height: 42, border: "1px solid var(--cms-border, #d5dfb7)", borderRadius: 10, background: "var(--cms-surface, #fff)", color: "var(--cms-text, #26311f)", font: "inherit" };
  return <nav className="att-pagination" aria-label={`Attendance ${unit} pagination`} style={navStyle}>
    <span className="cms-page-info" aria-live="polite" style={{ marginRight: "auto" }}>
      Showing {totalRows === 0 ? 0 : (currentPage - 1) * pageSize + 1}-{Math.min(currentPage * pageSize, totalRows)} of {totalRows} {unit}
    </span>
    <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>Per page:
      <select aria-label="Rows per page" value={customMode || !ATTENDANCE_PAGE_SIZE_OPTIONS.includes(pageSize) ? "custom" : pageSize} style={{ ...controlStyle, minWidth: 102, padding: "0 10px" }} onChange={(event) => {
        if (event.target.value === "custom") { setCustomMode(true); setCustomSize(String(pageSize)); return; }
        setCustomMode(false); onPageSizeChange(Number(event.target.value));
      }}>{ATTENDANCE_PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}<option value="custom">Custom</option></select>
      {customMode ? <input aria-label="Custom rows per page" title="Enter any positive number of rows, then press Enter or leave the field" type="number" min="1" step="1" value={customSize} style={{ ...controlStyle, width: 66, padding: "0 8px", textAlign: "center" }} onChange={(event) => setCustomSize(event.target.value)} onBlur={() => { if (/^[1-9]\d*$/.test(customSize)) onPageSizeChange(Number(customSize)); }} onKeyDown={(event) => { if (event.key === "Enter" && /^[1-9]\d*$/.test(customSize)) onPageSizeChange(Number(customSize)); }} /> : null}
    </label>
    <button type="button" disabled={currentPage <= 1} style={{ ...controlStyle, minWidth: 76, padding: "0 12px", opacity: currentPage <= 1 ? 0.48 : 1 }} onClick={() => onPageChange(currentPage - 1)}>Previous</button>
    <span aria-live="polite" style={{ minWidth: 36, textAlign: "center", whiteSpace: "nowrap" }}>{currentPage} / {totalPages}</span>
    <button type="button" disabled={currentPage >= totalPages} style={{ ...controlStyle, minWidth: 76, padding: "0 12px", opacity: currentPage >= totalPages ? 0.48 : 1 }} onClick={() => onPageChange(currentPage + 1)}>Next</button>
  </nav>;
}

export default function AttendancePage({ area: areaProp } = {}) {
  const { area: areaParam } = useParams();
  const location = useLocation();
  const resolvedArea = areaProp || areaParam || (location.pathname.includes("/attendance/staff") ? "staff" : "student");
  const staff = resolvedArea === "staff";
  const [searchParams, setSearchParams] = useSearchParams();
  const tabFromUrl = searchParams.get("tab");
  const authUser = getAuthUser();
  const isAdminWithoutStaff = Boolean(
    (authUser?.isAdmin || String(authUser?.role || "").toLowerCase().includes("admin")) && !authUser?.staffId
  );
  const normalizeStaffTab = (t) => {
    if (!t) {
      if (searchParams.get("view") === "regularize" || searchParams.get("regId")) return "staff-attendance";
      return isAdminWithoutStaff ? "staff-attendance" : "my-attendance";
    }
    const clean = String(t).trim().toLowerCase().replace(/\s+|_/g, "-");
    if (clean === "staff-attendance" || clean === "staff") return "staff-attendance";
    if (clean === "my-attendance" || clean === "my") return "my-attendance";
    return "my-attendance";
  };
  const activeStaffTab = normalizeStaffTab(tabFromUrl);

  const setActiveStaffTab = (tab) => {
    const normalized = normalizeStaffTab(tab);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", normalized);
        if (normalized !== "my-attendance") next.delete("regularize");
        return next;
      }
    );
  };

  const [notice, setNotice] = useState({ message: "", type: "success" });
  const importOpen = searchParams.get("modal") === "import";
  const setImportOpen = (open) => setSearchParams((previous) => {
    const params = new URLSearchParams(previous);
    if (open) params.set("modal", "import"); else params.delete("modal");
    if (open && attendanceDateRef.current) params.set("importDate", attendanceDateRef.current); else params.delete("importDate");
    return params;
  });
  const [studentAttendanceLocked, setStudentAttendanceLocked] = useState(true);
  const attendanceDateRef = useRef(null);
  const handleHolidayLockChange = useCallback((locked, date) => { setStudentAttendanceLocked(locked); attendanceDateRef.current = date; }, []);
  const say = useCallback((message, type = "success") => setNotice({ message, type }), []);

  const dynamicHeader = useMemo(() => {
    if (!staff) {
      return {
        title: "Student Attendance",
        subtitle: "View and manage student attendance records",
        breadcrumb: ["Operations", "Attendance"],
        showImport: true,
      };
    }
    if (activeStaffTab === "my-attendance") {
      return {
        title: "My Attendance",
        subtitle: "Track your daily biometric check-ins, campus shifts, and attendance history",
        breadcrumb: ["Operations", "Attendance", "My Attendance"],
        showImport: false,
      };
    }
    return {
      title: "Staff Attendance",
      subtitle: "View and manage teaching and non-teaching staff attendance",
      breadcrumb: ["Operations", "Attendance", "Staff Attendance"],
      showImport: true,
    };
  }, [staff, activeStaffTab]);

  return (
    <>
      <DashboardLayout
        title={dynamicHeader.title}
        subtitle={dynamicHeader.subtitle}
        breadcrumb={dynamicHeader.breadcrumb}
        actions={
          staff ? (
            <div className="cms-room-tabs att-staff-tabs att-staff-header-tabs" role="tablist" aria-label="Staff Attendance Modules">
              <button
                type="button"
                role="tab"
                aria-selected={activeStaffTab === "my-attendance"}
                className={`cms-room-tab att-staff-tab ${
                  activeStaffTab === "my-attendance" ? "cms-room-tab-active att-staff-tab-active" : ""
                }`}
                onClick={() => setActiveStaffTab("my-attendance")}
              >
                <Clock size={15} /> My Attendance
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeStaffTab === "staff-attendance"}
                className={`cms-room-tab att-staff-tab ${
                  activeStaffTab === "staff-attendance" ? "cms-room-tab-active att-staff-tab-active" : ""
                }`}
                onClick={() => setActiveStaffTab("staff-attendance")}
              >
                <Users size={15} /> Staff Attendance
              </button>
            </div>
          ) : null
        }
      >
        <main className="attendance-module">

          {staff && activeStaffTab === "my-attendance" ? (
            <ErrorBoundary
              fallback={
                <div className="att-empty-state" style={{ padding: "48px 20px", textAlign: "center" }}>
                  <p style={{ color: "var(--cms-muted, #64748b)" }}>
                    Attendance records are currently unavailable for this account.
                  </p>
                </div>
              }
            >
              <FacultyMyAttendance adminRouting />
            </ErrorBoundary>
          ) : (
            <ErrorBoundary
              fallback={
                <div className="att-empty-state" style={{ padding: "48px 20px", textAlign: "center" }}>
                  <p style={{ color: "var(--cms-muted, #64748b)" }}>
                    Failed to load attendance table. Please refresh or try again.
                  </p>
                </div>
              }
            >
              <Screen key={staff ? "staff" : "student"} staff={staff} say={say} onHolidayLockChange={handleHolidayLockChange} onImport={() => setImportOpen(true)} />
            </ErrorBoundary>
          )}
        </main>
      </DashboardLayout>
      {importOpen && dynamicHeader.showImport && (staff || !studentAttendanceLocked) && <AttendanceImportModal staff={staff} say={say} onClose={() => setImportOpen(false)} />}
      {importOpen && !staff && studentAttendanceLocked && <Modal title="Student Attendance Import" onClose={() => setImportOpen(false)}><p role="status">Attendance import is unavailable until this date is confirmed as an eligible working day. Close this dialog to review any holiday or loading error.</p></Modal>}
      <Toast message={notice.message} type={notice.type} onClose={() => setNotice({ message: "", type: "success" })} />
    </>
  );
}

function AttendanceImportModal({ staff, say, onClose }) {
  const [file, setFile] = useState(null), [fileError, setFileError] = useState(""), [validated, setValidated] = useState(false);
  const [busy, setBusy] = useState(false), [results, setResults] = useState(null);

  const label = staff ? "Staff" : "Student";
  const sheets = staff ? ["Instructions", "Staff Attendance", "Staff Master Data"] : ["Instructions", "Student Attendance", "Academic Master Data"];
  const columns = staff ? ["Attendance Date", "Staff ID", "Staff Name", "Department", "Designation", "Staff Type", "Check-In Time", "Check-Out Time", "Attendance Status", "Remarks"] : ["Attendance Date", "Admission No", "Student Name", "Session", "Attendance Status", "Remarks"];

  const downloadTemplate = async () => {
    try {
      const endpoint = staff ? apiEndpoints.staffAttendance.importTemplate : apiEndpoints.attendance.importTemplate;
      const response = await apiClient.get(endpoint, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', staff ? 'StaffAttendance_Template.xlsx' : 'StudentAttendance_Template.xlsx');
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (error) {
      say(getApiErrorMessage(error, "Failed to download template"), "error");
    }
  };

  const chooseFile = (event) => {
    const selected = event.target.files?.[0] || null;
    if (!selected) return;
    if (!/\.xlsx$/i.test(selected.name)) {
      setFile(null);
      setFileError("Choose a valid .xlsx Excel file.");
      return;
    }
    setFile(selected);
    setFileError("");
    setValidated(false);
    setResults(null);
  };

  const processFile = async (validateOnly) => {
    if (!file) { setFileError("Choose an Excel file first."); return; }
    
    setBusy(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const endpoint = staff ? apiEndpoints.staffAttendance.importExcel : apiEndpoints.attendance.importExcel;
      const res = await apiClient.post(`${endpoint}?validateOnly=${validateOnly}`, formData, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      const data = res.data.data || res.data;
      if (validateOnly) {
        setResults(data);
        setValidated(true);
      } else {
        say("Attendance imported successfully!", "success");
        onClose();
      }
    } catch (error) {
      say(getApiErrorMessage(error, "Import failed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const hasErrors = results && results.errors && results.errors.length > 0;

  return <Modal title={`${label} Attendance Import`} className="attendance-import-modal" onClose={onClose} footer={<><button type="button" className="cms-btn cms-btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="cms-btn cms-btn-primary" disabled={!validated || hasErrors || busy} onClick={() => processFile(false)}>{busy && validated ? "Importing..." : "Import Attendance"}</button></>}><div className="attendance-import-flow">
    <section><div className="attendance-import-step"><b>1</b><div><strong>Download Attendance Template</strong><p>Download the standard Excel format for bulk attendance upload.</p></div></div><button type="button" className="cms-btn cms-btn-ghost" onClick={downloadTemplate}><FileSpreadsheet size={16} /> Download Template</button></section>
    <section><div className="attendance-import-step"><b>2</b><div><strong>Upload Attendance File</strong><p>Choose one .xlsx file containing the attendance records.</p></div></div><label className="attendance-import-file"><Upload size={16} /><span>Choose Excel File</span><input type="file" accept=".xlsx" onChange={chooseFile} disabled={busy} /></label>{file && <small className="attendance-import-file-name">{file.name}</small>}{fileError && <small className="attendance-import-error">{fileError}</small>}</section>
    <section><div className="attendance-import-step"><b>3</b><div><strong>Validate File</strong><p>Run a dry validation preview before importing.</p></div></div><button type="button" className="cms-btn cms-btn-primary" disabled={!file || busy} onClick={() => processFile(true)}>{busy && !validated ? "Validating..." : "Validate File"}</button></section>
    <details className="attendance-import-template"><summary>Template Structure</summary><ol>{sheets.map((sheet) => <li key={sheet}>{sheet}</li>)}</ol><p>{columns.join(" · ")}</p></details>
    
    {validated && results && <section className="attendance-import-results">
      <div className="attendance-import-step"><b>4</b><div><strong>Validation Summary</strong><p>{hasErrors ? "Fix the errors below and upload again." : "Validation passed! You can now import the data."}</p></div></div>
      <div className="attendance-import-summary"><span>Total Rows <b>{results.total}</b></span><span className="is-valid">Valid Rows <b>{results.valid}</b></span><span className="is-error">Error Rows <b>{results.errors.length}</b></span></div>
      
      {hasErrors && <div className="att-scroll"><table className="cms-table"><thead><tr><th>Row</th><th>{staff ? "Staff ID" : "Admission No"}</th><th>{label} Name</th><th>Date</th><th>Result</th><th>Message</th></tr></thead><tbody>
        {results.errors.map(([row, id, name, date, message], idx) => <tr key={idx}><td>{row}</td><td>{id}</td><td>{name}</td><td>{date}</td><td><span className="attendance-import-badge error">Error</span></td><td>{message}</td></tr>)}
      </tbody></table></div>}
      {hasErrors && <small className="attendance-import-error">Fix validation errors before importing.</small>}
    </section>}
  </div></Modal>;
}

function useOptions(staff, boardId, campusId) { const [o, setO] = useState({}); useEffect(() => { if (!staff) return undefined; let mounted = true; const deptUrl = campusId ? `${apiEndpoints.departments.getAll}?includeInactive=false&campusId=${campusId}` : `${apiEndpoints.departments.getAll}?includeInactive=false`; const facUrl = boardId ? `${apiEndpoints.faculty.list}?boardId=${boardId}` : apiEndpoints.faculty.list; apiClient.get(deptUrl).then((r) => { if (mounted) setO((prev) => ({ ...prev, departments: asList(body(r)) })); }).catch(() => { if (mounted) setO((prev) => ({ ...prev, departments: [] })); }); apiClient.get(facUrl).then((r) => { if (mounted) setO((prev) => ({ ...prev, faculty: asList(body(r)) })); }).catch(() => { if (mounted) setO((prev) => ({ ...prev, faculty: [] })); }); return () => { mounted = false; }; }, [staff, boardId, campusId]); return o; }

function useStudentOptions(boardId, academicYearId, levelId, groupId, programId, campusId, setFilters) {
  const [options, setOptions] = useState({ levels: [], groups: [], programs: [], sections: [], loadingLevels: false, loadingGroups: false, groupsError: "", loadingPrograms: false, loadingSections: false });
  const scoped = (rows, selected, keys) => rows.filter((row) => {
    const rowValue = get(row, ...keys);
    return rowValue == null || rowValue === "" || String(rowValue) === String(selected);
  });
  const unique = (rows, keys) => {
    const seen = new Set();
    return rows.filter((row) => {
      const id = String(get(row, ...keys) ?? "");
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  };
  useEffect(() => {
    if (!boardId || !academicYearId || !campusId) { setOptions((value) => ({ ...value, levels: [], groups: [], programs: [], sections: [], loadingLevels: false })); return undefined; }
    let active = true;
    setOptions((value) => ({ ...value, levels: [], loadingLevels: true }));
    fetchAdminLevels({ boardId, academicYearId, campusId })
      .then((levels) => active && setOptions((value) => ({ ...value, levels: asList(levels).filter((row) => matchesAttendanceScope(row, { campusId, boardId, academicYearId })), loadingLevels: false })))
      .catch(() => active && setOptions((value) => ({ ...value, levels: [], loadingLevels: false })));
    return () => { active = false; };
  }, [boardId, academicYearId, campusId]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setOptions((current) => ({ ...current, groups: [], loadingGroups: Boolean(boardId), groupsError: "" }));
    if (!boardId || !academicYearId || !campusId) { setOptions((value) => ({ ...value, groups: [], loadingGroups: false })); return () => controller.abort(); }
    fetchAdminGroups({ boardId, academicYearId, academicLevelId: levelId, campusId }, { signal: controller.signal }).then((groups) => {
      if (!active) return;
      groups = asList(groups).filter((row) => matchesAttendanceScope(row, { campusId, boardId, academicYearId }));
      setOptions((current) => ({ ...current, groups, loadingGroups: false, groupsError: levelId && !groups.length ? "No active groups are available for this board and academic year." : "" }));
      setFilters((current) => current.group && !groups.some((group) => String(get(group, "groupId", "GroupId", "id", "Id")) === String(current.group))
        ? { ...current, group: "", program: "", section: "" } : current);
    }).catch((error) => {
      if (active) setOptions((current) => ({ ...current, groups: [], loadingGroups: false, groupsError: getApiErrorMessage(error) }));
    });
    return () => { active = false; controller.abort(); };
  }, [boardId, academicYearId, levelId, campusId, setFilters]);
  useEffect(() => {
    let active = true;
    if (!boardId || !academicYearId || !campusId) { setOptions((value) => ({ ...value, programs: [], loadingPrograms: false })); return undefined; }
    setOptions((value) => ({ ...value, programs: [], loadingPrograms: true }));
    const endpoint = groupId ? apiEndpoints.groups.programs(groupId) : apiEndpoints.programs.getAll;
    apiClient.get(endpoint, { params: { campusId, boardId, academicYearId } })
      .then((response) => {
        if (!active) return;
        let progRows = asList(body(response));
        progRows = progRows.filter((row) => matchesAttendanceScope(row, { campusId, boardId, academicYearId }));
        if (groupId) {
          progRows = scoped(progRows, groupId, ["groupId", "GroupId"]);
        }
        setOptions((value) => ({
          ...value,
          programs: unique(progRows, ["programId", "ProgramId", "programmeId", "ProgrammeId", "groupProgramId", "GroupProgramId", "id", "Id"]),
          loadingPrograms: false
        }));
      })
      .catch(() => active && setOptions((value) => ({ ...value, programs: [], loadingPrograms: false })));
    return () => { active = false; };
  }, [groupId, campusId, boardId, academicYearId]);
  useEffect(() => {
    let active = true;
    if (!boardId || !academicYearId || !campusId) { setOptions((value) => ({ ...value, sections: [], loadingSections: false })); return undefined; }
    if (groupId && (options.loadingGroups || options.groupsError)) {
      setOptions((current) => ({ ...current, loadingSections: false }));
      return undefined;
    }
    const selectedProgram = options.programs.find((program) => String(get(program, "id", "Id", "programId", "ProgramId", "programmeId", "ProgrammeId", "groupProgramId", "GroupProgramId")) === String(programId));
    const validProgramIds = new Set([programId, get(selectedProgram, "programId", "ProgramId", "programmeId", "ProgrammeId"), get(selectedProgram, "groupProgramId", "GroupProgramId")].filter((id) => id != null && id !== "").map(String));
    const selectedProgramName = String(get(selectedProgram, "programName", "ProgramName", "programmeName", "ProgrammeName", "name", "Name") ?? "").trim().toLowerCase();
    setOptions((value) => ({ ...value, sections: [], loadingSections: true }));
    const params = { campusId, boardId, academicYearId, isActive: true, IsActive: true };
    if (levelId) params.academicLevelId = levelId;
    if (groupId) params.groupId = groupId;
    if (programId) {
      params.programId = programId;
      params.ProgramId = programId;
    }
    apiClient.get(apiEndpoints.sections.list, { params }).then((response) => {
      if (!active) return;
      let sectionRows = asList(body(response));
      sectionRows = sectionRows.filter((row) => matchesAttendanceScope(row, { campusId, boardId, academicYearId }));
      sectionRows = scoped(scoped(scoped(scoped(sectionRows, boardId, ["boardId", "BoardId"]), academicYearId, ["academicYearId", "AcademicYearId"]), levelId, ["academicLevelId", "AcademicLevelId", "levelId", "LevelId"]), groupId, ["groupId", "GroupId"]);
      if (programId) {
        sectionRows = sectionRows.filter((section) => {
          const sectionProgramIds = [get(section, "programId", "ProgramId", "programmeId", "ProgrammeId"), get(section, "groupProgramId", "GroupProgramId")].filter((id) => id != null && id !== "").map(String);
          if (sectionProgramIds.length) return sectionProgramIds.some((id) => validProgramIds.has(id));
          const sectionProgramName = String(get(section, "programName", "ProgramName", "programmeName", "ProgrammeName", "programme", "Programme", "program", "Program") ?? "").trim().toLowerCase();
          return Boolean(selectedProgramName && sectionProgramName === selectedProgramName);
        });
      }
      const sections = unique(sectionRows.filter((section) => section?.isActive !== false && section?.IsActive !== false), ["sectionId", "SectionId", "id", "Id"]);
      setOptions((value) => ({ ...value, sections, loadingSections: false }));
      setFilters((current) => current.section && !sections.some((section) => String(get(section, "sectionId", "SectionId", "id", "Id")) === String(current.section))
        ? { ...current, section: "" } : current);
    }).catch(() => active && setOptions((value) => ({ ...value, sections: [], loadingSections: false })));
    return () => { active = false; };
  }, [campusId, boardId, academicYearId, levelId, groupId, programId, options.programs, options.loadingGroups, options.groupsError, setFilters]);
  return options;
}

function Screen({ staff = false, say, onHolidayLockChange, onImport }) {
 const navigate = useNavigate();
 const location = useLocation();
 const [editParams, setEditParams] = useSearchParams();
 const editRequested = editParams.has("edit");
 const editId = editParams.get("edit") || "";
 const editDate = editParams.get("date") || "";
 const validEditDate = /^\d{4}-\d{2}-\d{2}$/.test(editDate) && !Number.isNaN(Date.parse(editDate)) && new Date(editDate).toISOString().slice(0, 10) === editDate;
 const importDate = editParams.get("modal") === "import" ? editParams.get("importDate") || "" : "";
 const validImportDate = /^\d{4}-\d{2}-\d{2}$/.test(importDate) && !Number.isNaN(Date.parse(importDate)) && new Date(importDate).toISOString().slice(0, 10) === importDate;
 const { selectedBoardId: navbarBoardId, selectedAcademicYearId: navbarAcademicYearId, selectedBoard, selectedAcademicYear } = useAcademicContext();
 const campusCtx = useCampusContext();
 const navbarCampusId = campusCtx?.selectedCampus?.campusId || campusCtx?.selectedCampus?.id || null;
 const attendanceUser = getAuthUser() || {};
 const collegeId = attendanceUser.collegeId ?? attendanceUser.CollegeId;
 const campusCollegeId = campusCtx?.selectedCampus?.collegeId ?? campusCtx?.selectedCampus?.CollegeId;
 const assignedCampuses = attendanceUser.assignedCampusIds;
 const scopeInvalid = !staff && ((collegeId != null && [campusCollegeId, selectedBoard?.collegeId ?? selectedBoard?.CollegeId, selectedAcademicYear?.collegeId ?? selectedAcademicYear?.CollegeId].some((id) => id != null && String(id) !== String(collegeId))) || (Array.isArray(assignedCampuses) && assignedCampuses.length > 0 && navbarCampusId && !assignedCampuses.some((id) => String(id) === String(navbarCampusId))));
 const setupMessage = staff ? "" : scopeInvalid ? "Select a campus belonging to your college." : !navbarCampusId ? "Configure or select a campus for your college to load attendance." : !navbarBoardId ? "Configure or select a board for your college to load attendance." : !navbarAcademicYearId ? "No academic year is configured or selected. Set up an academic year for your college to load attendance." : "";
 const restoredState = !staff ? location.state?.attendanceState : null;
 const defaultFilters = { date: editId && validEditDate ? editDate : validImportDate ? importDate : getTodayDate(), level: !staff && editId ? editParams.get("editLevel") || "" : "", group: !staff && editId ? editParams.get("editGroup") || "" : "", section: !staff && editId ? editParams.get("editSection") || "" : "", program: !staff && editId ? editParams.get("editProgram") || "" : "", department: "", type: "", person: "", status: "" };
 const [filterState, setF] = useState(() => {
   const filters = { ...(restoredState?.filters || defaultFilters) };
   delete filters.view;
   return filters;
 });
 const viewParam = editParams.get(staff ? "view" : "tab");
 const viewNames = { attendance: "Attendance", "monthly-report": "Monthly Report", ...(staff ? { regularize: "Regularize" } : { defaulters: "Defaulters" }) };
 const selectedView = viewNames[viewParam] || (!viewParam && Object.values(viewNames).includes(restoredState?.filters?.view) ? restoredState.filters.view : "Attendance");
 const f = useMemo(() => ({ ...filterState, view: selectedView }), [filterState, selectedView]);
 const [rows, setRows] = useState([]);
 const [report, setReport] = useState(() => restoredState?.report || null);
 const [loaded, setLoaded] = useState(() => Boolean(restoredState?.loaded));
 const [busy, setBusy] = useState(false);
 const [loadError, setLoadError] = useState("");
 const [hasStudents, setHasStudents] = useState(null);
 const [dataScope, setDataScope] = useState("");
 const loadSequence = useRef(0);
 const requestScope = JSON.stringify([collegeId, navbarCampusId, navbarBoardId, navbarAcademicYearId, f.date, f.view, f.level, f.group, f.program, f.section]);
 const currentScope = useRef(requestScope);
 currentScope.current = requestScope;
 const attendanceScope = { collegeId, campusId: navbarCampusId, boardId: navbarBoardId, academicYearId: navbarAcademicYearId };
 const [editing, setEditing] = useState(null);
 const [editSaving, setEditSaving] = useState(false);
 const [editLoading, setEditLoading] = useState(false);
 const [restoredEditKey, setRestoredEditKey] = useState("");
 const [editError, setEditError] = useState("");
 const [editLoadAttempt, setEditLoadAttempt] = useState(0);
 const editingKeyRef = useRef("");
 const editKey = JSON.stringify([staff, editId, editDate, navbarCampusId, navbarBoardId, navbarAcademicYearId, ...(!staff ? ["editLevel", "editGroup", "editProgram", "editSection"].map((key) => editParams.get(key) || "") : [])]);
 const closeEdit = () => {
   setEditing(null);
   setRestoredEditKey("");
   editingKeyRef.current = "";
   setEditError("");
   const next = new URLSearchParams(editParams);
   ["edit", "date", "editLevel", "editGroup", "editProgram", "editSection"].forEach((key) => next.delete(key));
   setEditParams(next);
 };
 useEffect(() => {
   if (editRequested && restoredEditKey === editKey && editingKeyRef.current === editKey) return undefined;
   let active = true;
   setEditing(null);
   setEditLoading(false);
   setEditError("");
   if (!editRequested) {
     setRestoredEditKey("");
     editingKeyRef.current = "";
     return undefined;
   }
   if (!/^[1-9]\d*$/.test(editId) || !validEditDate) {
     setEditError("Invalid attendance edit link.");
     return undefined;
   }
   setF((current) => ({ ...current, date: editDate, ...(!staff ? { level: editParams.get("editLevel") || "", group: editParams.get("editGroup") || "", program: editParams.get("editProgram") || "", section: editParams.get("editSection") || "" } : {}) }));
   if (!navbarCampusId || !navbarBoardId || !navbarAcademicYearId) {
     setEditError("Campus, board, and academic year must be loaded before attendance details can be opened.");
     return undefined;
   }
   setEditLoading(true);
   const request = staff ? apiClient.post(apiEndpoints.staffAttendance.load, {
     date: editDate,
     campusId: num(navbarCampusId),
     boardId: num(navbarBoardId),
     academicYearId: num(navbarAcademicYearId),
     departmentId: undefined,
     staffType: undefined,
     facultyId: num(editId)
   }) : apiClient.get(apiEndpoints.attendance.studentAdminDaily, { params: {
     date: editDate, campusId: num(navbarCampusId), boardId: num(navbarBoardId), academicYearId: num(navbarAcademicYearId),
     academicLevelId: num(editParams.get("editLevel")), groupId: num(editParams.get("editGroup")), sectionId: num(editParams.get("editSection")),
     ...(editParams.get("editProgram") ? { programId: num(editParams.get("editProgram")) } : {})
   } });
   request.then((response) => {
     if (!active) return;
     const record = asList(body(response)).find((row) => String(staff ? get(row, "facultyId", "FacultyId", "staffId", "StaffId", "id", "Id") : get(row, "studentId", "StudentId", "id", "Id")) === editId);
     if (!record || (!staff && !isAllocatedStudentRow(record))) throw new Error("Attendance record is unavailable for this date and campus.");
     const status = staffStatus(record.status);
     setEditing(staff ? { record, status: STAFF_STATUSES.includes(status) ? status : "Present", inTime: get(record, "inTime") || "", outTime: get(record, "outTime") || "", remarks: get(record, "remarks", "remark") || "" }
       : { record, morning: studentSessionStatus(record, "morning"), afternoon: studentSessionStatus(record, "afternoon"), remarks: get(record, "remarks", "remark") || "" });
     editingKeyRef.current = editKey;
     setRestoredEditKey(editKey);
     setEditLoading(false);
   }).catch((error) => { if (active) setEditError(getApiErrorMessage(error) || "Unable to load attendance."); })
     .finally(() => { if (active) setEditLoading(false); });
   return () => { active = false; };
 }, [staff, editRequested, editId, editDate, validEditDate, editKey, restoredEditKey, editParams, navbarCampusId, navbarBoardId, navbarAcademicYearId, editLoadAttempt]);
 const [search, setSearch] = useState(() => restoredState?.search || "");
 const [page, setPage] = useState(() => restoredState?.page || 1);
 const [pageSize, setPageSize] = useState(ATTENDANCE_PAGE_SIZE);
 const changePageSize = (size) => { setPageSize(size); setPage(1); };
 const [attendanceThreshold, setAttendanceThreshold] = useState(75);
 const [activeHoliday, setActiveHoliday] = useState(() => restoredState?.activeHoliday || null);
 const [holidayCheckedKey, setHolidayCheckedKey] = useState("");
 const [holidayError, setHolidayError] = useState("");
 const holidayKey = `${navbarCampusId}:${navbarBoardId}:${navbarAcademicYearId}:${f.date}`;
 const holidayLocked = !staff && (Boolean(setupMessage) || holidayCheckedKey !== holidayKey || Boolean(activeHoliday) || Boolean(holidayError));
 useEffect(() => { onHolidayLockChange?.(holidayLocked || (!staff && (busy || dataScope !== requestScope || rows.length === 0)), f.date); }, [holidayLocked, staff, busy, dataScope, requestScope, rows.length, f.date, onHolidayLockChange]);
 const [dirty, setDirty] = useState(false);
 const saveInFlightRef = useRef(false);
 const holidaysCacheRef = useRef(new Map());
 const [admissionDates, setAdmissionDates] = useState(new Map());
 const initialAcademicContext = useRef(`${staff}:${navbarCampusId}:${navbarBoardId}:${navbarAcademicYearId}`);
 const skipInitialPageReset = useRef(true);
 const staffOptions = useOptions(staff, navbarBoardId, num(navbarCampusId)), studentOptions = useStudentOptions(staff || setupMessage ? "" : navbarBoardId, navbarAcademicYearId, f.level, f.group, f.program, navbarCampusId, setF);
 const options = staff ? staffOptions : setupMessage ? { levels: [], groups: [], programs: [], sections: [] } : studentOptions;

 const update = (key) => (e) => {
   setPage(1);
   setF((old) => ({ ...old, [key]: e.target.value, ...(key === "level" && !e.target.value ? { group: "", program: "", section: "" } : {}), ...(key === "group" ? { program: "", section: "" } : {}), ...(key === "program" ? { section: "" } : {}) }));
 };

 const switchView = (newView) => {
   setPage(1);
   setEditParams((previous) => {
     const params = new URLSearchParams(previous);
     params.set(staff ? "view" : "tab", newView === "Monthly Report" ? "monthly-report" : newView === "Defaulters" ? "defaulters" : newView === "Regularize" ? "regularize" : "attendance");
     if (newView !== "Regularize") params.delete("regId");
     return params;
   });
 };

 useEffect(() => {
   const currentAcademicContext = `${staff}:${navbarCampusId}:${navbarBoardId}:${navbarAcademicYearId}`;
   if (initialAcademicContext.current === currentAcademicContext) return;
   initialAcademicContext.current = currentAcademicContext;
   if (!staff) setF((old) => ({ ...old, level: "", group: "", program: "", section: "" }));
 }, [staff, navbarCampusId, navbarBoardId, navbarAcademicYearId]);

 const monthParams = () => {
   const [year, month] = f.date.slice(0, 7).split("-");
   return staff
     ? { month: Number(month), year: Number(year), campusId: num(navbarCampusId), boardId: num(navbarBoardId), academicYearId: num(navbarAcademicYearId), departmentId: num(f.department), staffType: staffType(f.type), ...(f.person ? { facultyId: num(f.person) } : {}) }
     : { month: Number(month), year: Number(year), campusId: num(navbarCampusId), boardId: num(navbarBoardId), academicYearId: num(navbarAcademicYearId), academicLevelId: num(f.level), groupId: num(f.group), sectionId: num(f.section), ...(f.program ? { programId: num(f.program) } : {}) };
 };

 const fetchAllocatedStudentRoster = async () => {
   const records = [];
   const fetchSize = 500;
   let previousPage = "";
   for (let pageNumber = 1; ; pageNumber += 1) {
     const response = await apiClient.get(apiEndpoints.students.list, {
       params: {
         campusId: num(navbarCampusId),
         boardId: num(navbarBoardId),
         academicYearId: num(navbarAcademicYearId),
         isAllocated: true,
         ...(f.level ? { academicLevelId: num(f.level) } : {}),
         ...(f.group ? { groupId: num(f.group) } : {}),
         ...(f.program ? { programId: num(f.program) } : {}),
         ...(f.section ? { sectionId: num(f.section) } : {}),
         pageNumber,
         pageSize: fetchSize,
       },
     });
     const payload = body(response);
     const batch = extractStudentList(payload);
     const fingerprint = JSON.stringify(batch.map((record) => get(record, "studentId", "StudentId", "id", "Id")));
     if (batch.length && fingerprint === previousPage) break;
     previousPage = fingerprint;
     records.push(...batch);
     const total = get(payload, "totalCount", "TotalCount") ?? get(response?.data, "totalCount", "TotalCount");
     if (!batch.length || (total != null ? records.length >= Number(total) : Array.isArray(payload) || batch.length < fetchSize)) {
       break;
     }
     if (pageNumber >= 100) break;
   }
   const allocatedStudents = records.filter(
     (record) => matchesAttendanceScope(record, attendanceScope) && hasCompletedPlacement(record),
   );
   const allocatedIds = new Set(
     allocatedStudents
       .map((record) => String(get(record, "studentId", "StudentId", "id", "Id") ?? "").trim())
       .filter(Boolean),
   );
   const dates = new Map();
   allocatedStudents.forEach((record) => {
     const admissionNo = String(get(record, "admissionNo", "AdmissionNo") ?? "").trim();
     const studentId = String(get(record, "studentId", "StudentId", "id", "Id") ?? "").trim();
     const admDate = get(record, "admissionDate", "AdmissionDate", "createdAt", "CreatedAt");
     if (admDate) {
       if (admissionNo) dates.set(admissionNo, admDate);
       if (studentId) dates.set(`id:${studentId}`, admDate);
     }
   });
   return { allocatedStudents, allocatedIds, dates };
 };

 const load = async (overrideView) => {
   if (!staff && setupMessage) return;
   const sequence = ++loadSequence.current;
   const scopeKey = requestScope;
   const isCurrent = () => sequence === loadSequence.current && (staff || scopeKey === currentScope.current);
   const applyRows = (value, allocatedIds = null) => {
     if (isCurrent()) {
       setRows(
         staff
           ? value
           : value.filter((row) => matchesAttendanceScope(row, attendanceScope) && isAllocatedStudentRow(row, allocatedIds)),
       );
       setDataScope(scopeKey);
     }
   };
   const applyReport = (value, allocatedIds = null) => {
     if (!isCurrent()) return;
     if (!staff && value && typeof value === "object") {
       value = { ...value };
       for (const key of ["studentRows", "rows"]) {
         if (Array.isArray(value[key])) {
           value[key] = value[key].filter(
             (row) => matchesAttendanceScope(row, attendanceScope) && isAllocatedStudentRow(row, allocatedIds),
           );
         }
       }
     }
     setReport(value); setDataScope(scopeKey);
   };
   const currentView = typeof overrideView === "string" ? overrideView : f.view;
   if (staff && currentView === "Regularize") {
     setLoaded(true);
     setBusy(false);
     return;
   }
   setPage(1);
   setBusy(true);
   if (!staff) { setRows([]); setReport(null); setHasStudents(null); setLoadError(""); }
   else setLoadError("");
   setDirty(false);
   try {
     const holidayPromise = (async () => {
       try {
         const holidays = await holidayApi.getHolidays({ campusId: num(navbarCampusId), boardId: num(navbarBoardId), academicYearId: num(navbarAcademicYearId), pageSize: 10000 });
         if (!isCurrent()) return;
         if (holidays == null) throw new Error("Holiday calendar is unavailable");
         const holidayList = asList(holidays).filter((row) => staff || matchesAttendanceScope(row, attendanceScope));
         const targetDate = f.date.slice(0, 10);
         const match = holidayList.find((h) => {
           if (h.isActive === false || h.IsActive === false || /^(inactive|cancelled|canceled)$/i.test(String(h.status ?? h.Status ?? ""))) return false;
           const start = (h.startDate || h.StartDate || "").slice(0, 10);
           const end = (h.endDate || h.EndDate || start).slice(0, 10);
           return targetDate >= start && targetDate <= end;
         });
         setActiveHoliday(match || null);
         setHolidayError("");
         setHolidayCheckedKey(holidayKey);
       } catch {
         if (!isCurrent()) return;
         setActiveHoliday(null);
         setHolidayError("Holiday calendar could not be checked. Attendance is disabled until it can be verified.");
         setHolidayCheckedKey(holidayKey);
       }
     })();

     const rosterPromise = staff ? Promise.resolve(null) : fetchAllocatedStudentRoster().catch(() => null);

     const fetchPromise = (async () => {
       if (currentView === "Monthly Report") {
         const [r, roster] = await Promise.all([
           apiClient.get(staff ? apiEndpoints.staffAttendance.monthlyReport : apiEndpoints.attendance.studentMonthlyReport, { params: monthParams() }),
           rosterPromise,
         ]);
         const allocatedIds = roster?.allocatedIds ?? null;
         if (!staff && isCurrent() && roster?.dates) setAdmissionDates(roster.dates);
         const monthlyReport = body(r);
         const studentRowsKey = monthlyReport?.studentRows ? "studentRows" : "rows";
         const monthlyStudents = monthlyReport?.[studentRowsKey];
         if (!staff && Array.isArray(monthlyStudents) && monthlyStudents.some((row) => !get(row, "admissionNo", "admissionNumber"))) {
           const rosterAdm = new Map(
             (roster?.allocatedStudents || []).map((row) => [String(get(row, "studentId", "StudentId", "id", "Id")), get(row, "admissionNo", "AdmissionNo")]),
           );
           applyReport(
             {
               ...monthlyReport,
               [studentRowsKey]: monthlyStudents.map((row) => ({
                 ...row,
                 admissionNo: get(row, "admissionNo", "admissionNumber") || rosterAdm.get(String(get(row, "studentId", "id"))) || "",
               })),
             },
             allocatedIds,
           );
         } else {
           applyReport(monthlyReport, allocatedIds);
         }
       } else if (!staff && currentView === "Defaulters") {
         const [r, roster] = await Promise.all([
           apiClient.get(apiEndpoints.attendance.studentDefaulters, { params: { ...monthParams(), threshold: attendanceThreshold === "" ? 0 : Number(attendanceThreshold) } }),
           rosterPromise,
         ]);
         const allocatedIds = roster?.allocatedIds ?? null;
         if (isCurrent() && roster?.dates) setAdmissionDates(roster.dates);
         applyRows(asList(body(r)), allocatedIds);
       } else if (staff) {
         const r = await apiClient.post(apiEndpoints.staffAttendance.load, {
           date: f.date,
           campusId: num(navbarCampusId),
           boardId: num(navbarBoardId),
           academicYearId: num(navbarAcademicYearId),
           departmentId: num(f.department),
           staffType: staffType(f.type),
           ...(f.status ? { status: VALUE[f.status] } : {}),
           ...(f.person ? { facultyId: num(f.person) } : {})
         });
         applyRows(asList(body(r)).map((row) => ({ ...row,
           status: Number(row.status) === 0 && row.isAttendanceMarked === false ? "Not Marked" : row.status,
         })));
       } else {
         const [r, roster] = await Promise.all([
           apiClient.get(apiEndpoints.attendance.studentAdminDaily, {
             params: {
               date: f.date,
               campusId: num(navbarCampusId),
               boardId: num(navbarBoardId),
               academicYearId: num(navbarAcademicYearId),
               academicLevelId: num(f.level),
               groupId: num(f.group),
               sectionId: num(f.section),
               ...(f.program ? { programId: num(f.program) } : {})
             }
           }),
           rosterPromise,
         ]);
         if (!isCurrent()) return;
         const allocatedIds = roster?.allocatedIds ?? null;
         if (roster?.dates) setAdmissionDates(roster.dates);
         const dailyRows = asList(body(r)).filter(
           (row) => matchesAttendanceScope(row, attendanceScope) && isAllocatedStudentRow(row, allocatedIds),
         );
         applyRows(dailyRows, allocatedIds);
         if (dailyRows.length) setHasStudents(true);
         else if (roster && !f.level && !f.group && !f.program && !f.section) {
           setHasStudents(roster.allocatedStudents.length > 0);
         } else {
           try {
             const fallbackRoster = await apiClient.get(apiEndpoints.students.list, { params: { ...attendanceScope, isAllocated: true, pageNumber: 1, pageSize: 1 } });
             if (!isCurrent()) return;
             const data = body(fallbackRoster);
             const students = asList(data).filter((row) => matchesAttendanceScope(row, attendanceScope) && hasCompletedPlacement(row));
             const total = get(data, "totalCount", "TotalCount");
             setHasStudents(students.length > 0 || (Number(total) > 0 && asList(data).length === 0));
           } catch {
             if (isCurrent()) { setHasStudents(null); setLoadError("Student availability could not be verified. Please reload attendance."); }
           }
         }
       }
     })();

     await Promise.all([holidayPromise, fetchPromise]);
     if (!isCurrent()) return;
     setLoaded(true);
   } catch (e) {
     if (!isCurrent()) return;
     setRows([]);
     setReport(null);
     setLoadError(getApiErrorMessage(e) || "Attendance could not be loaded.");
     setLoaded(true);
     say(getApiErrorMessage(e) || `Failed to load ${staff ? "staff" : "student"} attendance.`, "error");
   } finally {
     if (isCurrent()) setBusy(false);
   }
 };

 // Reuse the existing loader for the selected view, date and filters.
 const dailyLoader = useRef(load);
 dailyLoader.current = load;
 const defaulterThresholdDependency = f.view === "Defaulters" ? attendanceThreshold : null;
 useEffect(() => {
   if (!staff) { setRows([]); setReport(null); setDirty(false); setHasStudents(null); setLoadError(""); setBusy(false); }
   if (!staff && setupMessage) { setLoaded(true); return; }
   const timer = window.setTimeout(() => dailyLoader.current(), 200);
  

 return () => { window.clearTimeout(timer); loadSequence.current += 1; };
 }, [staff, collegeId, setupMessage, navbarCampusId, navbarBoardId, navbarAcademicYearId, f.date, f.level, f.group, f.program, f.section, f.department, f.type, f.person, f.view, defaulterThresholdDependency]);

  useLiveModuleSync({
    moduleName: ["Attendance", "Students"],
    campusId: navbarCampusId,
    onRefresh: () => {
      dailyLoader.current?.();
    }
  });


 const markAllPresent = () => {
   if (!staff && (setupMessage || busy || dataScope !== requestScope || rows.length === 0)) return;
   if (holidayLocked) return say("Attendance cannot be marked on a holiday or while the holiday calendar is unavailable.", "error");
   if (staff) {
     const updated = rows.map((r) => {
       const cur = staffStatus(r.status);
       if (cur === "Leave" || cur === "Holiday") return r;
       return { ...r, status: 1, isAttendanceMarked: true };
     });
     setRows(updated);
     setDirty(true);
     say("All eligible staff marked Present (except Leave/Holiday). Click 'Save Attendance' to persist.", "info");
   } else {
     const hasPendingChanges = rows.some((row) =>
       studentSessionStatus(row, "morning") !== "Present"
       || studentSessionStatus(row, "afternoon") !== "Present"
       || !row.isAttendanceMarked
     );
     const updated = rows.map((r) => ({
       ...r,
       morningStatus: 1,
       afternoonStatus: 1,
       isAttendanceMarked: true
     }));
     setRows(updated);
     if (hasPendingChanges) setDirty(true);
     say("All students marked Present for both sessions. Click 'Save Attendance' to persist.", "info");
   }
 };

 const saveAllAttendance = async () => {
   if (saveInFlightRef.current || (!staff && !dirty)) return;
   if (!staff && (setupMessage || busy || dataScope !== requestScope || rows.length === 0)) return;
   if (holidayLocked) return say("Attendance is disabled for this date.", "error");
   saveInFlightRef.current = true;
   setBusy(true);
   try {
     if (staff) {
       const payload = {
         attendanceDate: f.date,
         campusId: num(navbarCampusId),
         staffType: staffType(f.type) || 1,
         departmentId: num(f.department),
         staffAttendances: rows.map((r) => ({
           facultyId: get(r, "facultyId", "staffId", "id"),
           status: VALUE[staffStatus(r.status)] || 1,
           inTime: get(r, "inTime") || null,
           outTime: get(r, "outTime") || null,
           remarks: get(r, "remarks", "remark") || null
         }))
       };
       await apiClient.post(apiEndpoints.staffAttendance.bulk, payload);
       say("Staff attendance saved successfully!");
     } else {
       const payload = {
         attendanceDate: f.date,
         boardId: num(navbarBoardId),
         academicYearId: num(navbarAcademicYearId),
         academicLevelId: num(f.level),
         groupId: num(f.group),
         programId: num(f.program),
         sectionId: num(f.section),
         attendances: rows.map((r) => ({
           studentId: get(r, "studentId", "id"),
           morningStatus: VALUE[studentSessionStatus(r, "morning")] || 1,
           afternoonStatus: VALUE[studentSessionStatus(r, "afternoon")] || 1,
           remarks: get(r, "remarks", "remark") || "Daily attendance"
         }))
       };
       await apiClient.post(apiEndpoints.attendance.studentAdminBulkSave, payload);
       say("Student attendance saved successfully!");
     }
     setDirty(false);
     await load();
   } catch (e) {
     say(getApiErrorMessage(e) || "Failed to save attendance.", "error");
   } finally {
     saveInFlightRef.current = false;
     setBusy(false);
   }
 };

 const save = async () => {
   if (holidayLocked) return say("Attendance is disabled for this date.", "error");
   if (editSaving || !editing) return;
   const r = editing.record;
   if (!staff && (!STUDENT_SESSION_STATUSES.includes(editing.morning) || !STUDENT_SESSION_STATUSES.includes(editing.afternoon))) {
     return say("Choose Present or Absent for both sessions.", "error");
   }
   const changed = staff
     ? editing.status !== staffStatus(r.status) || (editing.inTime || "") !== (get(r, "inTime") || "") || (editing.outTime || "") !== (get(r, "outTime") || "")
     : editing.morning !== studentSessionStatus(r, "morning") || editing.afternoon !== studentSessionStatus(r, "afternoon");
   const remarkChanged = editing.remarks !== (get(r, "remarks", "remark") || "");
   if (!changed && !remarkChanged) return say("No attendance changes to save.", "info");
   const effectiveRemarks = editing.remarks?.trim() || (changed ? `Status changed to ${staff ? editing.status : dailyStudentStatus(editing.morning, editing.afternoon)}` : (get(r, "remarks", "remark") || "Updated"));
   setEditSaving(true);
   setBusy(true);
   try {
     if (staff) {
       const response = await apiClient.put(apiEndpoints.staffAttendance.update, {
         facultyId: get(r, "facultyId", "staffId", "id"),
         attendanceDate: f.date,
         campusId: num(navbarCampusId),
         departmentId: num(f.department) ?? get(r, "departmentId"),
         staffType: staffType(f.type) ?? get(r, "staffType") ?? 1,
         status: VALUE[editing.status] || 1,
         inTime: editing.inTime || null,
         outTime: editing.outTime || null,
         remarks: effectiveRemarks
       });
       if (response.data?.status === false || response.data?.success === false || response.data?.isSuccess === false) {
         throw new Error(response.data?.message || "Failed to update staff attendance.");
       }
     } else {
       const studentId = Number(get(r, "studentId", "StudentId", "id", "Id"));
       if (!Number.isInteger(studentId) || studentId <= 0) {
         throw new Error("This attendance record has no valid student ID. Refresh the attendance list and try again.");
       }
       const response = await apiClient.post(apiEndpoints.attendance.studentAdminBulkSave, {
         attendanceDate: f.date,
         boardId: num(navbarBoardId),
         academicYearId: num(navbarAcademicYearId),
         academicLevelId: num(f.level),
         groupId: num(f.group),
         programId: num(f.program),
         sectionId: num(f.section),
         attendances: [{
           studentId,
           morningStatus: VALUE[editing.morning],
           afternoonStatus: VALUE[editing.afternoon],
           remarks: editing.remarks
         }]
       });
       if (response.data?.status === false || response.data?.success === false || response.data?.isSuccess === false) {
         throw new Error(response.data?.message || "Failed to update student attendance.");
       }
     }
     await load();
     closeEdit();
     say(`${staff ? "Staff" : "Student"} attendance saved successfully.`);
   } catch (e) {
     say(getApiErrorMessage(e) || "Failed to update attendance.", "error");
   } finally {
     setEditSaving(false);
     setBusy(false);
   }
 };

 const exportReport = async (kind) => {
   setBusy(true);
   try {
     const endpoint = staff
       ? kind === "csv" ? apiEndpoints.staffAttendance.monthlyExportCsv : apiEndpoints.staffAttendance.monthlyExport
       : kind === "csv" ? apiEndpoints.attendance.studentMonthlyExportCsv : apiEndpoints.attendance.studentMonthlyExportExcel;
     const r = await apiClient.get(endpoint, { params: monthParams(), responseType: "blob" });
     let exportBlob = r.data;
     if (!staff) {
       // Reorder the existing export's rows only; retain backend-calculated values.
       const XLSX = await import("xlsx");
       const workbook = XLSX.read(await r.data.arrayBuffer(), { type: "array" });
       const sheetName = workbook.SheetNames[0];
       const sheet = workbook.Sheets[sheetName];
       const values = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
       const headers = values[0] || [];
       const rollIndex = headers.findIndex((value) => /^(rollnumber|rollno)$/.test(String(value).replace(/[^a-z]/gi, "").toLowerCase()));
       const nameIndex = headers.findIndex((value) => String(value).replace(/[^a-z]/gi, "").toLowerCase() === "studentname");
       if (rollIndex < 0 || nameIndex < 0) throw new Error("The report export does not contain the expected student identity columns.");
       const identity = (roll, name) => JSON.stringify([String(roll ?? ""), String(name ?? "")]);
       const reportRows = report?.studentRows ?? report?.rows ?? [];
       const lookup = new Map(reportRows.map((row) => [identity(get(row, "rollNo", "rollNumber"), get(row, "studentName", "name")), row]));
       const ordered = values.slice(1).map((cells) => ({ cells, student: lookup.get(identity(cells[rollIndex], cells[nameIndex])) || {} }))
         .sort((a, b) => compareAdmissionDates(a.student, b.student, admissionDates));
       workbook.Sheets[sheetName] = XLSX.utils.aoa_to_sheet([headers, ...ordered.map((row) => row.cells)]);
       exportBlob = new Blob([XLSX.write(workbook, { type: "array", bookType: kind === "csv" ? "csv" : "xlsx" })], { type: kind === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
     }
     const url = URL.createObjectURL(exportBlob), a = document.createElement("a");
     a.href = url;
     a.download = `${staff ? "staff" : "student"}-attendance-${f.date.slice(0, 7)}.${kind === "csv" ? "csv" : "xlsx"}`;
     a.click();
     URL.revokeObjectURL(url);
   } catch (e) {
     say(getApiErrorMessage(e) || "Failed to export monthly report.", "error");
   } finally {
     setBusy(false);
   }
 };

 const normalizedSearch = search.trim().toLowerCase();
 const scopedRows = staff ? rows : !setupMessage && dataScope === requestScope ? rows : [];
 const studentActionsDisabled = !staff && (Boolean(setupMessage) || busy || holidayLocked || scopedRows.length === 0);
 const visible = scopedRows.filter((r) => {
   if (!normalizedSearch) return true;
   if (staff) return `${get(r, "staffName", "facultyName")} ${get(r, "employeeId", "EmployeeId", "employeeCode", "EmployeeCode") || ""}`.toLowerCase().includes(normalizedSearch);
   return [get(r, "studentName", "name"), get(r, "rollNo", "rollNumber"), get(r, "admissionNo", "admissionNumber"), get(r, "studentId", "id")]
     .some((value) => String(value ?? "").toLowerCase().includes(normalizedSearch));
 }).filter((r) => staff ? (!f.status || staffStatus(r.status) === f.status) : (!f.status || [studentSessionStatus(r, "morning"), studentSessionStatus(r, "afternoon")].includes(f.status)));

 const normalizedThreshold = attendanceThreshold === "" ? 0 : Number(attendanceThreshold);
 if (!staff) visible.sort((a, b) => compareAdmissionDates(a, b, admissionDates));
 const defaulterRows = f.view === "Defaulters"
   ? visible.filter((row) => attendancePercentage(row) < normalizedThreshold)
   : visible;
 const totalPages = Math.max(1, Math.ceil(defaulterRows.length / pageSize));
 const currentPage = Math.min(page, totalPages);
 const pagedRows = defaulterRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

 useEffect(() => {
   if (skipInitialPageReset.current) {
     skipInitialPageReset.current = false;
     return;
   }
   setPage(1);
 }, [rows]);
 useEffect(() => { setPage((current) => Math.min(current, totalPages)); }, [totalPages]);

 const recordsToolbar = (<div className={`att-student-search att-records-search-toolbar ${staff ? "att-staff-table-toolbar" : ""}`}>
             <div className="att-student-search-box">
               <Search3DIcon size={18} />
               <input
                 type="search"
                 value={search}
                 onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                 placeholder={staff ? "Search by staff name or employee ID..." : "Search by student name, roll no. or admission no..."}
               />
             </div>
             <div className="att-toolbar-actions">
               {!staff && (
                 <>
                   <button
                     type="button"
                     className="cms-btn cms-btn-outline"
                     onClick={markAllPresent}
                     disabled={busy || holidayLocked || scopedRows.length === 0}
                     title="Mark all eligible records as Present"
                   >
                     <UserCheck size={16} /> Mark All Present
                   </button>
                   {dirty && <button
                     type="button"
                     className="cms-btn cms-btn-primary"
                     onClick={saveAllAttendance}
                     disabled={busy || holidayLocked || studentActionsDisabled}
                   >
                     {busy ? "Saving..." : "Save Attendance"}
                   </button>}
                 </>
               )}
               {staff ? (
                 <>
                   <button
                     type="button"
                     className="cms-btn cms-btn-ghost att-staff-export"
                     onClick={() => navigate("/admin-dashboard/settings/attendance-timing")}
                     title="Configure shifts, check-in thresholds and late rules"
                   >
                     <Clock size={16} /> Timing Settings
                   </button>
                   <button type="button" className="cms-btn cms-btn-ghost att-staff-export" disabled={busy} onClick={() => exportReport("excel")}>
                     <Download size={16} /> Export
                   </button>
                 </>
               ) : null}
             </div>
           </div>);

 return (
   <>
     <Filters f={f} update={update} o={options} staff={staff} busy={busy} load={load} exportReport={exportReport} search={search} onSearchChange={setSearch} switchView={switchView} onImport={onImport} onTimingSettings={() => navigate("/admin-dashboard/settings/attendance-timing")} onMarkAllPresent={markAllPresent} onSaveAttendance={saveAllAttendance} dirty={dirty} savingBlocked={studentActionsDisabled || dataScope !== requestScope} holidayLocked={holidayLocked} hasStudents={scopedRows.length > 0} />
     {loadError && <p className="att-card att-student-setup-message" role="alert">{loadError}</p>}

     {staff && f.view === "Regularize" ? (
       <StaffRegularizePanel departments={options.departments} campusId={num(navbarCampusId)} onNotify={say} />
     ) : (
       <>
     {staff && busy && !loaded ? <SkeletonPage variant="table" columns={6} rows={6} /> : null}
     {(loaded || !staff) && (f.view === "Monthly Report" ? (
     <Monthly data={staff || (!setupMessage && dataScope === requestScope) ? report : null} staff={staff} monthValue={f.date} page={page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={changePageSize} search={search} onSearchChange={setSearch} admissionDates={admissionDates} />
     ) : !staff && f.view === "Defaulters" ? (
       <Defaulters rows={pagedRows} totalRows={defaulterRows.length} page={currentPage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={changePageSize} threshold={attendanceThreshold} onThresholdChange={(value) => { setAttendanceThreshold(value); setPage(1); }} />
     ) : (
       <>
         {activeHoliday && (staff || (!setupMessage && holidayCheckedKey === holidayKey)) && (
           <div className="att-holiday-banner">
             <span className="att-holiday-banner-badge">Official Holiday</span>
             <strong>{activeHoliday.holidayName || activeHoliday.name}</strong>
             <span>({activeHoliday.holidayType || "General Holiday"}) — {staff ? "Official institution holiday; attendance is optional." : "Attendance is disabled for this holiday."}</span>
           </div>
         )}
         {staff ? <StaffSummary rows={visible} /> : <StudentSummary rows={visible} />}
         {!staff && f.view !== "Attendance" ? <section className="att-card att-student-record-controls">{recordsToolbar}<StudentAttendanceFilters f={f} update={update} o={options} /></section> : null}
         <section className={`att-card att-table-card ${staff ? "att-staff-table-card" : ""}`}>

           <DailyTable
             rows={pagedRows}
             staff={staff}
             holiday={!staff && holidayCheckedKey === holidayKey ? activeHoliday : null}
             disabled={busy || holidayLocked || studentActionsDisabled}
             emptyMessage={attendanceEmptyMessage({
               loading: busy || (!loaded && !setupMessage),
               setupMessage: staff ? "" : setupMessage,
               error: loadError,
               searching: staff
                 ? Boolean(normalizedSearch || f.department || f.status || f.type)
                 : Boolean(normalizedSearch || f.level || f.group || f.program || f.section || f.status),
               hasStudents: staff ? null : hasStudents,
               personLabel: staff ? "staff members" : "students",
             })}
             edit={(record) => {
               if (busy || holidayLocked) return;
               if (staff) {
                 const id = get(record, "facultyId", "staffId", "id");
                 if (id == null) return say("Staff attendance has no stable staff ID.", "error");
                 const next = new URLSearchParams(editParams);
                 next.set("edit", String(id)); next.set("date", f.date);
                 setEditParams(next);
                 return;
               }
               const s = staffStatus(record.status);
               const initialStatus = STAFF_STATUSES.includes(s) ? s : "Present";
               const studentId = get(record, "studentId", "StudentId", "id", "Id");
               if (studentId == null) return say("Student attendance has no stable student ID.", "error");
               const next = new URLSearchParams(editParams);
               next.set("edit", String(studentId)); next.set("date", f.date);
               Object.entries({ editLevel: f.level, editGroup: f.group, editProgram: f.program, editSection: f.section }).forEach(([key, value]) => { if (value) next.set(key, value); else next.delete(key); });
               const nextEditKey = JSON.stringify([staff, String(studentId), f.date, navbarCampusId, navbarBoardId, navbarAcademicYearId, ...["editLevel", "editGroup", "editProgram", "editSection"].map((key) => next.get(key) || "")]);
               editingKeyRef.current = nextEditKey;
               setRestoredEditKey(nextEditKey);
               setEditError("");
               setEditLoading(false);
               setEditParams(next);
               setEditing(
                 staff
                   ? { record, status: initialStatus, inTime: get(record, "inTime") || "", outTime: get(record, "outTime") || "", remarks: get(record, "remarks", "remark") || "" }
                   : { record, morning: studentSessionStatus(record, "morning"), afternoon: studentSessionStatus(record, "afternoon"), remarks: get(record, "remarks", "remark") || "" }
               );
             }}
             view={(record) => {
               const personId = staff ? get(record, "facultyId", "staffId", "id") : get(record, "studentId", "id");
               if (personId != null) navigate({ pathname: `/admin-dashboard/attendance/${staff ? "staff" : "student"}/${personId}/overview`, search: editParams.toString() }, {
                 state: staff ? undefined : {
                   attendanceState: { filters: f, rows, report, loaded, search, page: currentPage, activeHoliday }
                 }
               });
             }}
           />
           <AttendancePagination page={currentPage} totalRows={visible.length} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={changePageSize} unit={staff ? "staff" : "students"} />
         </section>
       </>
     ))}
       </>
     )}
     {!staff && holidayError ? <p role="alert" className="att-holiday-banner">{holidayError}</p> : null}
     {editRequested && (editLoading || !editing || restoredEditKey !== editKey || holidayLocked) ? <Modal title={`Edit ${staff ? "Staff" : "Student"} Attendance`} onClose={closeEdit}>{editError ? <><p role="alert">{editError}</p><button type="button" className="cms-btn cms-btn-outline" onClick={() => setEditLoadAttempt((attempt) => attempt + 1)}>Retry</button></> : (!staff && holidayError) || (!staff && activeHoliday) ? <p role="alert">{holidayError || "Attendance cannot be edited on this holiday."}</p> : <SkeletonPage variant="table" columns={2} rows={3} />}</Modal> : null}
     {editRequested && editing && restoredEditKey === editKey && !editLoading && !holidayLocked ? (
       <Edit editing={editing} setEditing={setEditing} staff={staff} date={f.date} save={save} close={() => { if (!editSaving) closeEdit(); }} busy={busy || editSaving} />
     ) : null}
   </>
 );
}

function Filters({ f, update, o, staff, busy, load, exportReport, search, onSearchChange, switchView, onImport, onTimingSettings, onMarkAllPresent, onSaveAttendance, dirty, savingBlocked, holidayLocked, hasStudents }) {
  const isMonth = f.view === "Monthly Report";
  const label = new Date(`${f.date.slice(0, 7)}-01T00:00:00`)
    .toLocaleDateString("en-US", { month: "long", year: "numeric" })
    .replace(" ", ", ");
  if (!staff) return <>
    <div className="att-student-tabs-row">
      <AttendanceViewSection view={f.view} update={switchView} staff={false} />
      <button type="button" className="cms-btn cms-btn-primary attendance-import-trigger" disabled={holidayLocked} title={holidayLocked ? "Attendance is unavailable for this date" : undefined} onClick={onImport}>
        <Upload size={16} /> Import Attendance
      </button>
    </div>
    {f.view === "Attendance" ? <section className="att-card att-student-attendance-filter-card">
      <div className="att-student-attendance-filter-grid">
        <Field label={<>Date <span className="req">*</span></>}><input type="date" value={f.date} onChange={update("date")} /></Field>
        <StudentAttendanceFilters f={f} update={update} o={o} />
      </div>
      <div className="att-student-attendance-actions">
        <label className="att-student-top-search"><Search3DIcon size={18} /><input type="search" aria-label="Search students" value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Search by student name, roll no. or admission no..." /></label>
        <button type="button" className="cms-btn cms-btn-outline" onClick={onMarkAllPresent} disabled={savingBlocked || holidayLocked || !hasStudents} title="Mark all eligible records as Present">
          <UserCheck size={16} /> Mark All Present
        </button>
        <button type="button" className={`cms-btn cms-btn-primary${dirty ? "" : " att-student-save-disabled"}`} onClick={onSaveAttendance} disabled={!dirty || savingBlocked || holidayLocked}>
          {busy && dirty ? "Saving..." : "Save Attendance"}
        </button>
      </div>
    </section> : isMonth ? <section className="att-card att-student-attendance-filter-card att-student-monthly-filter-card">
      <div className="att-student-attendance-filter-grid">
        <Field label="Month">
          <div className="att-month-picker">
            <span>{label}</span>
            <CalendarDays size={18} />
            <input type="month" value={f.date.slice(0, 7)} onChange={(event) => update("date")({ target: { value: `${event.target.value}-01` } })} />
          </div>
        </Field>
        <StudentAttendanceFilters f={f} update={update} o={o} />
      </div>
      <div className="att-student-attendance-actions">
        <label className="att-student-top-search">
          <Search3DIcon size={18} />
          <input type="search" aria-label="Search students" value={search} onChange={(e) => onSearchChange(e.target.value)} placeholder="Search by name, admission no, roll no..." />
        </label>
        <button type="button" className="cms-btn cms-btn-primary att-monthly-export-btn" disabled={busy} onClick={() => exportReport("excel")}>
          <Download size={16} /> Export
        </button>
      </div>
    </section> : <section className="att-card att-student-attendance-filter-card att-student-defaulters-filter-card">
      <div className="att-student-attendance-filter-grid">
        <Field label={<>Date <span className="req">*</span></>}><input type="date" value={f.date} onChange={update("date")} /></Field>
        <StudentAttendanceFilters f={f} update={update} o={o} />
      </div>
      <div className="att-student-attendance-actions">
        <label className="att-student-top-search">
          <Search3DIcon size={18} />
          <input type="search" aria-label="Search students" value={search} onChange={(e) => onSearchChange(e.target.value)} placeholder="Search by name, admission no, roll no..." />
        </label>
      </div>
    </section>}
  </>;
  const isRegularize = f.view === "Regularize";
  return (
    <section className={`att-card att-student-attendance-filter-card att-staff-attendance-filter-card att-staff-unified-card${isMonth ? " att-staff-monthly-filter-card" : ""}${isRegularize ? " is-regularize-only" : ""}`}>
      <div className="att-staff-unified-nav">
        <AttendanceViewSection view={f.view} update={switchView} staff={staff} />
        <button type="button" className="cms-btn cms-btn-primary attendance-import-trigger" onClick={onImport}>
          <Upload size={16} /> Import Attendance
        </button>
      </div>
      {f.view === "Attendance" ? (
        <>
          <div className="att-student-attendance-filter-grid">
            <Field label="Date"><input type="date" value={f.date} onChange={update("date")} /></Field>
            <StaffAttendanceFilters f={f} update={update} o={o} />
          </div>
          <div className="att-student-attendance-actions">
            <label className="att-student-top-search">
              <Search3DIcon size={18} />
              <input type="search" aria-label="Search staff" value={search} onChange={(e) => onSearchChange(e.target.value)} placeholder="Search by staff name or employee ID..." />
            </label>
            <button
              type="button"
              className="cms-btn cms-btn-primary att-staff-soft-btn"
              onClick={onTimingSettings}
              title="Configure shifts, check-in thresholds and late rules"
            >
              <Clock size={16} /> Timing Settings
            </button>
            <button type="button" className="cms-btn cms-btn-primary att-staff-soft-btn" disabled={busy} onClick={() => exportReport("excel")}>
              <Download size={16} /> Export
            </button>
          </div>
        </>
      ) : isMonth ? (
        <>
          <div className="att-student-attendance-filter-grid">
            <Field label="Month">
              <div className="att-month-picker">
                <span>{label}</span>
                <CalendarDays size={18} />
                <input type="month" value={f.date.slice(0, 7)} onChange={(event) => update("date")({ target: { value: `${event.target.value}-01` } })} />
              </div>
            </Field>
            <StaffAttendanceFilters f={f} update={update} o={o} />
          </div>
          <div className="att-student-attendance-actions">
            <label className="att-student-top-search">
              <Search3DIcon size={18} />
              <input type="search" aria-label="Search staff" value={search} onChange={(e) => onSearchChange(e.target.value)} placeholder="Search by staff name or staff ID..." />
            </label>
            <button type="button" className="cms-btn cms-btn-primary att-staff-soft-btn" disabled={busy} onClick={() => exportReport("excel")}>
              <Download size={16} /> Export
            </button>
          </div>
        </>
      ) : null}
    </section>
  );

}

function StaffAttendanceFilters({ f, update, o }) {
  return <div className="att-staff-relocated-filters">
    <Select label="Staff Type" value={f.type} onChange={update("type")} items={[{ id: "1", name: "Teaching" }, { id: "2", name: "Non-Teaching" }]} all="All Staff" />
    <Select label="Department" value={f.department} onChange={update("department")} items={o.departments} all="All Departments" />
    <Select label="Status" value={f.status} onChange={update("status")} items={STAFF_STATUSES} all="All Status" />
  </div>;
}

function StudentAttendanceFilters({ f, update, o }) {
  return <div className="att-student-relocated-filters">
    <Select label="Academic Level" value={f.level} onChange={update("level")} items={o.levels} all="All Academic Levels" disabled={o.loadingLevels} />
    <Select label="Group" value={f.group} onChange={update("group")} items={o.groups} all={o.loadingGroups ? "Loading groups..." : o.groupsError ? "Groups unavailable" : "All Groups"} error={o.groupsError} disabled={o.loadingGroups} />
    <Select label="Program" value={f.program} onChange={update("program")} items={o.programs} all="All Programs" disabled={o.loadingPrograms} />
    <Select label="Section" value={f.section} onChange={update("section")} items={o.sections} all="All Sections" disabled={o.loadingSections} />
    <Select label="Status" value={f.status} onChange={update("status")} items={STUDENT_STATUSES} all="All Status" />
  </div>;
}

function AttendanceViewSection({ view, update, staff }) {
  return <div className="attendance-view-section"><div className="attendance-view-tabs" role="tablist" aria-label="Attendance view"><button type="button" role="tab" aria-selected={view === "Attendance"} className={view === "Attendance" ? "active" : ""} onClick={() => update("Attendance")}>Attendance</button><button type="button" role="tab" aria-selected={view === "Monthly Report"} className={view === "Monthly Report" ? "active" : ""} onClick={() => update("Monthly Report")}>Monthly Report</button>{staff ? <button type="button" role="tab" aria-selected={view === "Regularize"} className={view === "Regularize" ? "active" : ""} onClick={() => update("Regularize")}>Regularize</button> : <button type="button" role="tab" aria-selected={view === "Defaulters"} className={view === "Defaulters" ? "active" : ""} onClick={() => update("Defaulters")}>Defaulters</button>}</div></div>;
}

function StudentSummary({ rows }) {
  const perStudent = rows.map((r) => {
    const m = studentSessionStatus(r, "morning");
    const a = studentSessionStatus(r, "afternoon");
    if (STUDENT_SESSION_STATUSES.includes(m) && STUDENT_SESSION_STATUSES.includes(a)) return dailyStudentStatus(m, a);
    if (m === "Half Day" || a === "Half Day") return "Half Day";
    if ((m === "Present" && a === "Absent") || (a === "Present" && m === "Absent")) return "Half Day";
    if (m === "Present" || a === "Present") return "Present";
    if (m === "Absent" || a === "Absent") return "Absent";
    if (m === "Holiday" || a === "Holiday") return "Holiday";
    return "—";
  }).filter((x) => x !== "—" && x !== "Holiday");
  const p = perStudent.filter((x) => x === "Present").length;
  const ab = perStudent.filter((x) => x === "Absent").length;
  const hd = perStudent.filter((x) => x === "Half Day").length;
  const total = perStudent.length;
  const pct = total ? `${Math.round((p + 0.5 * hd) * 100 / total)}%` : "0%";
  return (
    <Summary
      student
      data={[
        ["Total Students", rows.length],
        ["Present", p],
        ["Absent", ab],
        ["Half Day", hd],
        ["Attendance %", pct]
      ]}
    />
  );
}

const staffSummaryItems = [
  ["Total Staff", Users],
  ["Present", UserCheck],
  ["Absent", UserX],
  ["Leave", CalendarClock],
  ["Late", ClipboardClock],
];

function StaffSummary({ rows }) {
  return (
    <section className="att-staff-summary">
      {staffSummaryItems.map(([label, Icon]) => {
        const count = label === "Total Staff" ? rows.length : rows.filter((row) => staffStatus(row.status) === label).length;
        const tone = label.toLowerCase().replace(/\s+/g, "-");
        return (
          <article key={label} className={`att-staff-summary-card is-${tone}`}>
            <span className="att-staff-summary-icon"><Icon size={21} strokeWidth={2.1} /></span>
            <span className="att-staff-summary-copy"><small>{label}</small><strong>{count}</strong></span>
          </article>
        );
      })}
    </section>
  );
}

const studentSummaryIcons = {
  "Total Students": Users,
  "Total Staff": Users,
  Present: UserCheck,
  Absent: UserX,
  "Half Day": CalendarClock,
  Leave: Coffee,
  Late: ClipboardClock,
  "Attendance %": PieChart
};

function Summary({ data, student = false }) {
  return (
    <section className={`att-summary ${student ? "att-student-summary" : ""}`}>
      {data.map(([l, v]) => {
        const Icon = studentSummaryIcons[l];
        return (
          <div key={l} className={`att-summary-card att-summary-${String(l).toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "")}`}>
            {student && Icon ? <span className="att-summary-icon"><Icon size={25} strokeWidth={2.1} /></span> : null}
            <div className="att-summary-copy">
              <span>{l}</span>
              <b>{v}</b>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function DailyTable({ rows = [], staff, edit, view, emptyMessage, holiday, disabled }) {
  const roll = !staff;
  const admission = !staff;
  return (
    <div className="att-scroll">
      <table className="cms-table att-table">
        <thead>
          <tr>
            {staff ? (
              <>
                <th>Employee ID</th>
                <th>Staff Name</th>
                <th>Department</th>
                <th>Designation</th>
                <th>Status</th>
                <th>In Time</th>
                <th>Out Time</th>
              </>
            ) : (
              <>
                <th>Student Name</th>
                {roll ? <th>Roll No</th> : null}
                {admission ? <th>Admission No</th> : null}
                <th>Group</th>
                <th>Section</th>
                <th>Morning</th>
                <th>Afternoon</th>
              </>
            )}
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((r, i) => (
              <tr key={get(r, staff ? "facultyId" : "studentId", "id") ?? i}>
                {staff ? (
                  <>
                    <td>{get(r, "employeeId", "EmployeeId", "employeeCode", "EmployeeCode") || "—"}</td>
                    <td><button type="button" className="att-name-link" onClick={() => view(r)}>{get(r, "staffName", "facultyName")}</button></td>
                    <td>{get(r, "departmentName", "department") || "—"}</td>
                    <td>{get(r, "designationName", "staffTypeName") || "—"}</td>
                    <td>
                      <Pill value={staffStatus(r.status)} staff={true} />
                      {r.isMissedCheckout && !r.isMissedCheckoutResolved ? <span className="att-time-tag is-missed">Missed Checkout</span> : null}
                      {r.isMissedCheckoutResolved ? <span className="att-time-tag is-resolved">Regularized</span> : null}
                    </td>
                    <td>
                      <span className={r.isLate || staffStatus(r.status) === "Late" ? "att-time-late" : ""}>{get(r, "inTime") || "—"}</span>
                      {(r.isLate || staffStatus(r.status) === "Late") && get(r, "inTime") ? <span className="att-time-tag is-late">Late</span> : null}
                    </td>
                    <td>
                      <span className={r.isEarlyCheckout || /early checkout/i.test(r.remarks || "") ? "att-time-early" : ""}>{get(r, "outTime") || "—"}</span>
                      {(r.isEarlyCheckout || /early checkout/i.test(r.remarks || "")) && get(r, "outTime") ? <span className="att-time-tag is-early">Early</span> : null}
                      {r.isMissedCheckout && !r.isMissedCheckoutResolved && !get(r, "outTime") ? <span className="att-time-tag is-missed">Missed</span> : null}
                    </td>
                  </>
                ) : (
                  <>
                    <td><button type="button" className="att-name-link" onClick={() => view(r)}>{get(r, "studentName", "name")}</button></td>
                    {roll ? <td>{get(r, "rollNo", "rollNumber") || "—"}</td> : null}
                    {admission ? <td>{get(r, "admissionNo", "admissionNumber") || "—"}</td> : null}
                    <td>{get(r, "groupName") || "—"}</td>
                    <td>{get(r, "sectionName") || "—"}</td>
                    <td>{holiday ? <span title={holiday.holidayName || holiday.name || "Holiday"}><Pill value="Holiday" /></span> : <Pill value={studentSessionStatus(r, "morning")} staff={false} />}</td>
                    <td>{holiday ? <span title={holiday.holidayName || holiday.name || "Holiday"}><Pill value="Holiday" /></span> : <Pill value={studentSessionStatus(r, "afternoon")} staff={false} />}</td>
                  </>
                )}
                <td>
                  {(() => {
                    const noStaffRecord = staff && !r.staffAttendanceId && !r.isAttendanceMarked;
                    return (
                      <button
                        className="cms-action-btn"
                        disabled={disabled || noStaffRecord}
                        title={noStaffRecord ? "Only existing attendance records can be edited; missing punches must go through Regularization." : holiday ? "Holiday — attendance disabled" : "Edit Attendance"}
                        aria-label="Edit Attendance"
                        onClick={() => edit(r)}
                      >
                        <Pencil size={16} />
                      </button>
                    );
                  })()}
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={8}>
                <div className="cms-empty" role="status">{emptyMessage || "No attendance records match the selected filters."}</div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Pill({ value, staff = false }) {
  const norm = String(value || "").trim();
  let code = "—";
  let cls = "att-month-off";
  if (norm === "Present" || norm === "P") {
    code = "P";
    cls = "att-month-p";
  } else if (norm === "Absent" || norm === "A") {
    code = "A";
    cls = "att-month-a";
  } else if (norm === "Half Day" || norm === "Half-Day" || norm === "HD" || norm === "HalfDay") {
    if (staff) {
      code = "L";
      cls = "att-month-lv";
    } else {
      code = "HD";
      cls = "att-month-hd";
    }
  } else if (norm === "Leave" || norm === "LV" || norm === "L") {
    code = "L";
    cls = "att-month-lv";
  } else if (norm === "Late" || norm === "LT") {
    code = "LT";
    cls = "att-month-l";
  } else if (norm === "Holiday" || norm === "H") {
    code = "H";
    cls = "att-month-h";
  }
  return <span className={`att-status-pill ${cls}`}>{code}</span>;
}

function StaffTimeInput({ label, value, onChange, disabled }) {
  const match = String(value || "").match(/^(\d{1,2}):(\d{2})/);
  const period = match ? (Number(match[1]) >= 12 ? "PM" : "AM") : "—";
  return <Field label={label}><div className="att-staff-time-input">
    <input type="time" aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
    <span className="att-time-period" aria-label={`${label} period`}>{period}</span>
  </div></Field>;
}

function Edit({ editing, setEditing, staff, date, save, close, busy }) {
  const r = editing.record;
  return (
    <Modal
      title={`Edit ${staff ? "Staff" : "Student"} Attendance`}
      className={staff ? "" : "att-student-edit-modal"}
      onClose={close}
      footer={
        <>
          <button className="cms-btn cms-btn-ghost" disabled={busy} onClick={close}>Cancel</button>
          <button className="cms-btn cms-btn-primary" disabled={busy} onClick={save}>{busy ? "Saving..." : "Save Changes"}</button>
        </>
      }
    >
      <div className="att-modal-fields">
        <p><b>{get(r, staff ? "staffName" : "studentName", staff ? "StaffName" : "StudentName", "name", "Name")}</b></p>
        <p>{staff ? `Employee ID: ${get(r, "employeeId", "EmployeeId", "employeeCode", "EmployeeCode") || "—"}` : `Roll No: ${get(r, "rollNo", "rollNumber", "RollNumber") || "—"} · Admission No: ${get(r, "admissionNo", "admissionNumber", "AdmissionNumber") || "—"}`} · Date: {date}</p>
        <p>{staff ? `Department: ${get(r, "departmentName", "DepartmentName") || "—"} · Designation: ${get(r, "designationName", "DesignationName") || "—"}` : `Group: ${get(r, "groupName", "GroupName") || "—"} · Section: ${get(r, "sectionName", "SectionName") || "—"}`}</p>
        {staff ? (
          <>
            <p>Current Status: {staffStatus(r.status)}</p>
            <Select
              label="New Status"
              value={STAFF_STATUSES.includes(editing.status) ? editing.status : "Present"}
              onChange={(e) => setEditing({ ...editing, status: e.target.value })}
              items={STAFF_STATUSES}
            />
            <div className="att-time-fields">
              <StaffTimeInput label="In Time" value={editing.inTime} disabled={busy} onChange={(value) => setEditing({ ...editing, inTime: value })} />
              <StaffTimeInput label="Out Time" value={editing.outTime} disabled={busy || (Boolean(r.isMissedCheckout) && !r.isMissedCheckoutResolved)} onChange={(value) => setEditing({ ...editing, outTime: value })} />
            </div>
            {r.isMissedCheckout && !r.isMissedCheckoutResolved && (
              <p className="att-reg-unreviewed-note">Out Time cannot be fabricated for an unresolved Missed Checkout. Use Staff Attendance → Regularize to review the staff member's regularization request.</p>
            )}
          </>
        ) : (
          <>
            <div className="att-detail-history">
              <b>Session Attendance</b>
              <div className="att-time-fields">
                <Select
                  label="Morning"
                  value={STUDENT_SESSION_STATUSES.includes(editing.morning) ? editing.morning : ""}
                  all={STUDENT_SESSION_STATUSES.includes(editing.morning) ? undefined : "Choose session status"}
                  onChange={(e) => setEditing({ ...editing, morning: e.target.value })}
                  items={STUDENT_SESSION_STATUSES}
                />
                <Select
                  label="Afternoon"
                  value={STUDENT_SESSION_STATUSES.includes(editing.afternoon) ? editing.afternoon : ""}
                  all={STUDENT_SESSION_STATUSES.includes(editing.afternoon) ? undefined : "Choose session status"}
                  onChange={(e) => setEditing({ ...editing, afternoon: e.target.value })}
                  items={STUDENT_SESSION_STATUSES}
                />
              </div>
              <p role="status">Daily Status: <strong>{dailyStudentStatus(editing.morning, editing.afternoon)}</strong></p>
            </div>
          </>
        )}
        <Field label="Reason / Remark"><textarea value={editing.remarks} onChange={(e) => setEditing({ ...editing, remarks: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function monthlyDate(header, index, monthValue) {
  const raw = get(header, "date", "Date") ?? header;
  const parsed = new Date(`${String(raw).slice(0, 10)}T00:00:00`);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  const [year, month] = String(monthValue || "").slice(0, 7).split("-").map(Number);
  return new Date(year || new Date().getFullYear(), (month || 1) - 1, index + 1);
}

function MonthlyPill({ value, staff }) {
  const raw = String(value ?? "-").trim().toUpperCase();
  const normalized = (raw === "PRESENT" || raw === "P") ? "P"
    : (raw === "ABSENT" || raw === "A") ? "A"
    : (raw === "H" || raw === "HOLIDAY") ? "H"
    : (raw === "HD" || raw === "HALFDAY" || raw === "HALF-DAY") ? (staff ? "L" : "HD")
    : (raw === "LEAVE" || raw === "LV" || raw === "L") ? (staff ? "L" : "HD")
    : (raw === "LATE" || raw === "LT") ? (staff ? "LT" : "L")
    : "-";
  const type = normalized === "P" ? "att-month-p"
    : normalized === "A" ? "att-month-a"
    : normalized === "HD" ? "att-month-hd"
    : normalized === "L" ? "att-month-lv"
    : normalized === "LT" ? "att-month-l"
    : normalized === "H" ? "att-month-h"
    : "att-month-off";
  return <span className={`att-month-status ${type}`}>{normalized}</span>;
}

function Monthly({ data, staff, monthValue, page, pageSize, onPageChange, onPageSizeChange, search = "", onSearchChange = () => {}, admissionDates = new Map() }) {
  const headers = data?.dayHeaders ?? data?.headers ?? [], rawRows = data?.studentRows ?? data?.staffRows ?? data?.rows ?? [];
  const normalizedSearch = search.trim().toLowerCase();
  const rows = rawRows.filter((r) => {
    if (!normalizedSearch) return true;
    if (staff) return `${get(r, "staffName", "facultyName")} ${get(r, "employeeId", "EmployeeId", "employeeCode", "EmployeeCode") || ""}`.toLowerCase().includes(normalizedSearch);
    return [get(r, "studentName", "name"), get(r, "rollNo", "rollNumber"), get(r, "admissionNo", "admissionNumber"), get(r, "studentId", "id")]
      .some((value) => String(value ?? "").toLowerCase().includes(normalizedSearch));
  });
  if (!staff) rows.sort((a, b) => compareAdmissionDates(a, b, admissionDates));
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const monthlyLegend = (<div className="att-month-legend">
          <span><i className="att-month-p">P</i> Present</span>
          <span><i className="att-month-a">A</i> Absent</span>
          {staff ? (
            <>
              <span><i className="att-month-lv">L</i> Leave</span>
              <span><i className="att-month-l">LT</i> Late</span>
            </>
          ) : (
            <span><i className="att-month-hd">HD</i> Half Day</span>
          )}
          <span><i className="att-month-h">H</i> Holiday</span>
          <span><i className="att-month-off">-</i> Non-working day</span>
        </div>);
  return (
    <section className={`att-card att-month-card${staff ? " att-staff-month-card" : ""}`}>
      <header className="att-month-header">
        <div>
          <h3>{staff ? "Staff" : "Student"} Monthly Attendance</h3>
          <p>{headers.length} days · {rows.length} {staff ? "staff" : "students"}</p>
        </div>
        {monthlyLegend}
      </header>
      <div className="att-month-scroll">
        <table className="cms-table att-month-table">
          <thead>
            <tr>
              <th className="att-sticky-roll">{staff ? "Employee ID" : "Admission No"}</th>
              <th className="att-sticky-name">{staff ? "Staff Name" : "Student Name"}</th>
              {headers.map((h, i) => {
                const date = monthlyDate(h, i, monthValue);
                return <th key={i} className="att-month-day"><b>{date.getDate()}</b><small>{date.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase()}</small></th>;
              })}
              <th>Present</th>
              <th>Absent</th>
              {staff ? (
                <>
                  <th>Leave</th>
                  <th>Late</th>
                  <th>Working Days</th>
                </>
              ) : (
                <th>Half Day</th>
              )}
              <th>Attendance %</th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.length ? (
              pagedRows.map((r, i) => <MonthRow key={get(r, staff ? "facultyId" : "studentId", "id") ?? i} r={r} headers={headers} staff={staff} />)
            ) : (
              <tr>
                <td colSpan={headers.length + (staff ? 8 : 6)}>
                  <div className="cms-empty">No attendance records match the selected filters.</div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <AttendancePagination page={currentPage} totalRows={rows.length} pageSize={pageSize} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} unit={staff ? "staff" : "students"} />
    </section>
  );
}

function MonthRow({ r, headers, staff }) {
  const ds = r.dailyStatus ?? r.statuses ?? [];
  const p = r.present ?? r.presentCount ?? ds.filter((x) => x === "P").length;
  const a = r.absent ?? r.absentCount ?? ds.filter((x) => x === "A").length;
  const lv = r.leave ?? r.leaveCount ?? ds.filter((x) => x === "LV" || x === "L").length;
  const hd = r.halfDays ?? r.halfDayCount ?? ds.filter((x) => x === "HD").length;
  const l = r.late ?? r.lateCount ?? ds.filter((x) => x === "LT").length;
  const work = r.workingDays ?? ds.filter((x) => !["-", "H"].includes(x)).length;
  const pc = r.attendancePercentage ?? (work ? Math.round((p + (staff ? l : 0.5 * hd)) * 100 / work) : 0);
  return (
    <tr>
      <td className="att-sticky-roll">{staff ? get(r, "employeeId", "EmployeeId", "employeeCode", "EmployeeCode") || "—" : get(r, "admissionNo", "admissionNumber") || "—"}</td>
      <td className="att-sticky-name">{get(r, staff ? "staffName" : "studentName", "name")}</td>
      {headers.map((_, i) => <td key={i} className="att-month-day"><MonthlyPill value={ds[i] ?? "-"} staff={staff} /></td>)}
      <td>{p}</td>
      <td>{a}</td>
      {staff ? (
        <>
          <td>{lv}</td>
          <td>{l}</td>
          <td>{work}</td>
        </>
      ) : (
        <td>{hd}</td>
      )}
      <td>{pc}%</td>
    </tr>
  );
}

function Defaulters({ rows, totalRows, page, pageSize, onPageChange, onPageSizeChange, threshold, onThresholdChange }) {
  const normalizedThreshold = threshold === "" ? 0 : Number(threshold);
  return (
    <>
      <section className="att-card att-defaulter-threshold">
        <label className="att-field">
          <span>Attendance Threshold</span>
          <div className="att-threshold-input">
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              inputMode="numeric"
              value={threshold}
              onChange={(event) => {
                const next = event.target.value;
                if (next === "") return onThresholdChange("");
                const numberValue = Number(next);
                if (Number.isFinite(numberValue)) onThresholdChange(Math.min(100, Math.max(0, numberValue)));
              }}
            />
            <span>%</span>
          </div>
        </label>
      </section>
      <section className="att-card att-table-card">
      <div className="att-scroll">
        <table className="cms-table att-table">
          <thead>
            <tr>
              <th>Student Name</th>
              <th>Roll No</th>
              <th>Admission No</th>
              <th>Group</th>
              <th>Section</th>
              <th>Attendance %</th>
              <th>Shortage %</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((r, i) => (
                <tr key={get(r, "studentId", "id") ?? i}>
                  <td>{get(r, "studentName", "name")}</td>
                  <td>{get(r, "rollNo", "rollNumber") || "—"}</td>
                  <td>{get(r, "admissionNo", "admissionNumber") || "—"}</td>
                  <td>{get(r, "groupName") || "—"}</td>
                  <td>{get(r, "sectionName") || "—"}</td>
                  <td>{attendancePercentage(r)}%</td>
                  <td>{Math.max(0, normalizedThreshold - attendancePercentage(r)).toFixed(1)}%</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="7">
                  <div className="cms-empty">No students are below this threshold.</div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <AttendancePagination page={page} totalRows={totalRows} pageSize={pageSize} onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} unit="students" />
    </section>
    </>
  );
}
