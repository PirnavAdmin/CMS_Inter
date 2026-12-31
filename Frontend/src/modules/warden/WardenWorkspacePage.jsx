import { useEffect, useState } from "react";
import { useLiveModuleSync } from "@/hooks/useLiveModuleSync.js";
import { CalendarDays, CheckCircle2, Clock, Clock3, FilePlus2, IndianRupee } from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import FacultyMyAttendance from "@/modules/faculty/pages/FacultyMyAttendance.jsx";
import FacultyLeave from "@/modules/faculty/pages/FacultyLeave.jsx";
import FacultyHolidays from "@/modules/faculty/pages/FacultyHolidays.jsx";
import ExamCellProfile from "@/modules/exam-cell/pages/Profile.jsx";
import ExamCellSettingsPage from "@/modules/exam-cell/pages/ExamCellSettingsPage.jsx";
import ErrorBoundary from "@/shared/components/ErrorBoundary.jsx";
import "@/modules/admin/AdminAttendance/AttendancePage.css";
import "@/modules/admin/AdminAttendance/AttendanceTimingConfigPage.css";
import reimbursementApi from "@/api/reimbursementApi.js";
import { submitClaim } from "@/services/reimbursementService.js";
import { getAuthUser } from "@/modules/auth/authStorage.js";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import ReadOnlyAcademicCalendar from "@/shared/components/ReadOnlyAcademicCalendar/ReadOnlyAcademicCalendar.jsx";
import "./WardenWorkspacePage.css";

const unwrap = (value) => value?.data?.data ?? value?.data ?? value ?? {};
const list = (value) => {
  const result = unwrap(value);
  return Array.isArray(result) ? result : result.items ?? result.records ?? result.logs ?? [];
};
const value = (row, ...keys) => keys.map((key) => row?.[key]).find((entry) => entry !== undefined && entry !== null && entry !== "") ?? "—";
const statusClass = (status) => String(status).toLowerCase().replace(/[^a-z]+/g, "-");
const formatMoney = (amount) => Number(amount || 0).toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

function Chip({ children }) { return <span className={`warden-chip ${statusClass(children)}`}>{children}</span>; }
function Summary({ icon: Icon, label, children, tone = "blue" }) { return <article className="warden-summary"><span className={`warden-summary-icon ${tone}`}><Icon size={19} /></span><div><small>{label}</small><strong>{children}</strong></div></article>; }
function Empty({ text }) { return <div className="warden-empty"><CalendarDays size={28} /><p>{text}</p></div>; }

function AttendancePage() {
  return (
    <DashboardLayout
      title="My Attendance"
      subtitle="Track your daily biometric check-ins, campus shifts, and attendance history"
      breadcrumb={["Hostel Warden Portal", "My Workspace", "My Attendance"]}
    >
      <main className="attendance-module">
        <div className="cms-room-tabs att-staff-tabs" role="tablist" aria-label="Staff Attendance Modules">
          <button
            type="button"
            role="tab"
            aria-selected={true}
            className="cms-room-tab att-staff-tab cms-room-tab-active att-staff-tab-active"
          >
            <Clock size={15} /> My Attendance
          </button>
        </div>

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
      </main>
    </DashboardLayout>
  );
}

function LeavesPage() {
  return (
    <DashboardLayout hidePageHeader>
      <ErrorBoundary
        fallback={
          <div className="att-empty-state" style={{ padding: "48px 20px", textAlign: "center" }}>
            <p style={{ color: "var(--cms-muted, #64748b)" }}>
              Leave records are currently unavailable for this account.
            </p>
          </div>
        }
      >
        <FacultyLeave />
      </ErrorBoundary>
    </DashboardLayout>
  );
}

function ExpensesPage() {
  const user = getAuthUser(); const [rows, setRows] = useState([]); const [summary, setSummary] = useState({}); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [form, setForm] = useState({ expenseDate: "", expenseCategory: "", amount: "", purpose: "", paymentMethod: "Personal funds", proof: null });
  const load = async () => { try { const claims = list(await reimbursementApi.getMyClaims()); setRows(claims); setSummary(unwrap(await reimbursementApi.getReimbursementSummary())); } catch (err) { setError(err?.response?.data?.message || "Expense claims are unavailable. Please retry."); } };
  useEffect(() => { load(); }, []);
  useLiveModuleSync(["Hostel", "Reimbursements", "Leave"], load);
  const submit = async (event) => { event.preventDefault(); setBusy(true); setError(""); try { await submitClaim({ ...form, facultyId: user?.id || user?.staffId, facultyName: user?.name || user?.fullName || "Authenticated warden", department: user?.department || "Hostel", designation: user?.designation || "Hostel Warden", declaration: true }); setForm({ expenseDate: "", expenseCategory: "", amount: "", purpose: "", paymentMethod: "Personal funds", proof: null }); await load(); } catch (err) { setError(err?.message || "Expense claim could not be submitted."); } finally { setBusy(false); } };
  return <Workspace title="Reimbursements" subtitle="Submit approved hostel-related expenses and track reimbursements.">{error && <div className="warden-error">{error}</div>}<div className="warden-summary-grid"><Summary icon={IndianRupee} label="Total Submitted">{formatMoney(summary.totalClaimedAmount)}</Summary><Summary icon={Clock3} label="Pending Verification" tone="amber">{summary.awaitingReviewCount || 0}</Summary><Summary icon={CheckCircle2} label="Approved Amount" tone="green">{formatMoney(summary.totalApprovedAmount)}</Summary><Summary icon={IndianRupee} label="Paid Amount" tone="violet">{formatMoney(summary.totalDisbursedAmount)}</Summary></div><section className="warden-panel"><div className="warden-panel-head"><div><h2>Submit Expense</h2><p>Receipts are uploaded after the claim is created and remain subject to verification.</p></div></div><form className="warden-form" onSubmit={submit}><label>Expense date<input type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} required /></label><label>Expense category<input value={form.expenseCategory} onChange={(e) => setForm({ ...form, expenseCategory: e.target.value })} placeholder="Configured category" required /></label><label>Amount (INR)<input type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required /></label><label>Payment method<select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}><option>Personal funds</option><option>Authorized advance</option><option>Institutional purchase</option></select></label><label className="wide">Business purpose<textarea value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} required /></label><label className="wide">Receipt / invoice <input type="file" accept=".pdf,image/png,image/jpeg" onChange={(e) => setForm({ ...form, proof: e.target.files?.[0] ? { rawFile: e.target.files[0] } : null })} /></label><div className="wide"><button className="warden-primary" disabled={busy}><FilePlus2 size={15} /> Submit claim</button></div></form></section><section className="warden-panel"><div className="warden-panel-head"><div><h2>My Claims</h2><p>Only your own reimbursement claims are shown.</p></div></div><Records rows={rows} headers={["Claim ID", "Expense date", "Category", "Description", "Claimed", "Approved", "Status", "Payment"]} render={(row) => <tr key={row.id || row.claimId}><td>{row.claimId || row.id}</td><td>{row.expenseDate}</td><td>{row.category}</td><td>{row.purpose || row.description}</td><td>{formatMoney(row.amount)}</td><td>{row.approvedAmount ? formatMoney(row.approvedAmount) : "—"}</td><td><Chip>{row.status}</Chip></td><td><Chip>{row.paymentStatus || "Not paid"}</Chip></td></tr>} empty="No reimbursement claims submitted." /></section></Workspace>;
}

function HolidaysPage() {
  return (
    <DashboardLayout hidePageHeader>
      <ErrorBoundary
        fallback={
          <div className="att-empty-state" style={{ padding: "48px 20px", textAlign: "center" }}>
            <p style={{ color: "var(--cms-muted, #64748b)" }}>
              Holidays are currently unavailable for this account.
            </p>
          </div>
        }
      >
        <FacultyHolidays />
      </ErrorBoundary>
    </DashboardLayout>
  );
}
function ProfilePage() {
  return (
    <div className="warden-profile-theme">
      <ExamCellProfile subtitle="View and update your Hostel Warden staff profile." />
    </div>
  );
}

function SettingsPage() {
  return (
    <ExamCellSettingsPage
      subtitle="Manage your hostel warden account, profile settings, password, and appearance preferences."
      breadcrumb={["Hostel Warden Portal", "Account", "Settings"]}
    />
  );
}

function Records({ rows, headers, render, empty }) { return <div className="warden-table-wrap"><table><thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{rows.length ? rows.map(render) : <tr><td colSpan={headers.length}><Empty text={empty} /></td></tr>}</tbody></table></div>; }
function Workspace({ title, subtitle, section = "My Workspace", children }) { return <DashboardLayout hidePageHeader><main className="warden-workspace"><nav className="warden-breadcrumb">Hostel Warden Portal <span>›</span> {section} <span>›</span> {title}</nav><header className="warden-heading"><div><h1>{title}</h1><p>{subtitle}</p></div></header>{children}</main></DashboardLayout>; }
function AcademicCalendarSection() {
  const { selectedAcademicYearId, selectedAcademicYear, selectedBoardId } = useAcademicContext();
  const { selectedCampusId, selectedCampus } = useCampusContext();
  const scope = {
    campusId: selectedCampusId,
    boardId: selectedBoardId,
    academicYearId: selectedAcademicYearId,
  };
  const contextLabel = [
    selectedCampus?.name || selectedCampus?.campusName,
    selectedAcademicYear?.academicYearName || selectedAcademicYear?.name,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <DashboardLayout
      title="Academic Calendar"
      subtitle="View published campus events, staff schedules, and holidays."
      hidePageHeader
    >
      <ReadOnlyAcademicCalendar
        audienceGroup="staff"
        scope={scope}
        contextLabel={contextLabel}
        subtitle="View published campus events, staff schedules, and holidays."
        includeExaminations={false}
      />
    </DashboardLayout>
  );
}

export default function WardenWorkspacePage({ page }) {
  if (page === "academic-calendar") return <AcademicCalendarSection />;
  if (page === "leaves") return <LeavesPage />;
  if (page === "expenses") return <ExpensesPage />;
  if (page === "holidays") return <HolidaysPage />;
  if (page === "profile") return <ProfilePage />;
  if (page === "settings") return <SettingsPage />;
  return <AttendancePage />;
}
