import { useEffect, useMemo, useState } from "react";
import { Building2, CalendarDays, CheckCircle2, Clock3, FilePlus2, IndianRupee, Lock, LogIn, LogOut, RefreshCw, Save, Send, ShieldCheck, Upload, UserRound, XCircle, List, Grid2X2, Eye } from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import ThemeSettingsCard from "@/shared/components/ThemeSettingsCard.jsx";
import apiClient from "@/api/axios.js";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import { attendanceService } from "@/api/attendanceService.js";
import reimbursementApi from "@/api/reimbursementApi.js";
import { submitClaim } from "@/services/reimbursementService.js";
import { getAuthUser } from "@/modules/auth/authStorage.js";
import holidayApi from "@/api/holidayApi.js";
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
  const [today, setToday] = useState(null); const [history, setHistory] = useState([]); const [requests, setRequests] = useState([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [period, setPeriod] = useState("month"); const [reason, setReason] = useState("");
  const load = async () => { setLoading(true); setError(""); try { const [t, h, r] = await Promise.all([attendanceService.getMyTodayStatus(), attendanceService.getMyAttendanceHistory(period), attendanceService.getRegularizations()]); setToday(unwrap(t)); setHistory(list(h)); setRequests(list(r)); } catch (err) { setError(err?.response?.data?.message || "Personal attendance records are unavailable. Please retry."); } finally { setLoading(false); } };
  useEffect(() => { load(); }, [period]);
  const punch = async (kind) => { setBusy(true); try { await (kind === "in" ? attendanceService.punchIn() : attendanceService.punchOut()); await load(); } catch (err) { setError(err?.response?.data?.message || "Attendance action could not be completed."); } finally { setBusy(false); } };
  const correction = async (event) => { event.preventDefault(); if (!reason.trim()) return; setBusy(true); try { const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()); await attendanceService.submitRegularization({ attendanceDate: istToday, requestType: today?.isMissedCheckout ? "Missed Checkout" : today?.isLate ? "Late Attendance" : "Absent", reason: reason.trim() }); setReason(""); await load(); } catch (err) { setError(err?.response?.data?.message || "Correction request could not be submitted."); } finally { setBusy(false); } };
  const state = value(today, "todayStatus", "status", "Status", "dutyStatus"); const hasCheckedIn = Boolean(today?.inTime || today?.InTime); const hasCheckedOut = Boolean(today?.outTime || today?.OutTime); const checkOutBlocked = Boolean(today?.isMissedCheckout || today?.IsMissedCheckout || today?.isCheckOutAllowed === false || today?.IsCheckOutAllowed === false); const present = history.filter((row) => /present|late/i.test(value(row, "status", "Status"))).length;
  return <Workspace title="My Attendance" subtitle="View and manage your personal hostel duty attendance."><div className="warden-toolbar"><label>Period <select value={period} onChange={(e) => setPeriod(e.target.value)}><option value="week">This week</option><option value="month">This month</option><option value="last_month">Last month</option></select></label><button className="warden-secondary" onClick={load}><RefreshCw size={15} /> Refresh</button></div>{error && <div className="warden-error">{error}</div>}<div className="warden-summary-grid"><Summary icon={CheckCircle2} label="Today’s Duty Status" tone="green">{loading ? "Loading…" : state}</Summary><Summary icon={LogIn} label="Check-in Time">{value(today, "inTime", "checkIn", "checkInTime")}</Summary><Summary icon={LogOut} label="Check-out Time" tone="violet">{value(today, "outTime", "checkOut", "checkOutTime")}</Summary><Summary icon={Clock3} label="Hours Worked" tone="amber">{value(today, "hours", "hoursWorked", "totalHours")}</Summary><Summary icon={CalendarDays} label="Present Days (period)">{loading ? "—" : present}</Summary></div><section className="warden-panel"><div className="warden-panel-head"><div><h2>Today’s Duty</h2><p>Shift: {value(today, "shift", "shiftName", "assignedShift")} · Hostel / Block: {value(today, "hostel", "block", "assignedBlock")}</p></div><div className="warden-actions"><button disabled={busy || hasCheckedIn} onClick={() => punch("in")} className="warden-primary"><LogIn size={15} /> Check In</button><button disabled={busy || !hasCheckedIn || hasCheckedOut || checkOutBlocked} onClick={() => punch("out")} className="warden-secondary"><LogOut size={15} /> Check Out</button></div></div><p className="warden-note">Check-in and check-out remain subject to the institution’s configured attendance policy.</p></section><section className="warden-panel"><div className="warden-panel-head"><div><h2>Attendance History</h2><p>Personal duty records only</p></div></div><Records rows={history} headers={["Date", "Shift", "Check-in", "Check-out", "Hours", "Status", "Source"]} render={(row, index) => <tr key={value(row, "id", "Id", "date", "Date", index)}><td>{value(row, "date", "Date", "displayDate")}</td><td>{value(row, "shift", "Shift")}</td><td>{value(row, "inTime", "checkIn", "InTime")}</td><td>{value(row, "outTime", "checkOut", "OutTime")}</td><td>{value(row, "hours", "Hours")}</td><td><Chip>{value(row, "status", "Status")}</Chip></td><td>{value(row, "source", "Source")}</td></tr>} empty="No personal attendance records for this period." /></section><section className="warden-panel"><div className="warden-panel-head"><div><h2>Attendance Correction Requests</h2><p>Original punches remain immutable; a designated reviewer decides requests.</p></div></div><form className="warden-inline-form" onSubmit={correction}><input aria-label="Correction reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for attendance correction" required /><button className="warden-primary" disabled={busy}><Send size={15} /> Request correction</button></form><Records rows={requests} headers={["Date", "Requested adjustment", "Reason", "Status", "Reviewer comments"]} render={(row, index) => <tr key={value(row, "id", "Id", index)}><td>{value(row, "date", "attendanceDate")}</td><td>{value(row, "proposedChanges", "requestedInTime")}</td><td>{value(row, "reason")}</td><td><Chip>{value(row, "status")}</Chip></td><td>{value(row, "reviewerComments", "comments")}</td></tr>} empty="No correction requests submitted." /></section></Workspace>;
}

function LeavesPage() {
  const [rows, setRows] = useState([]); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [form, setForm] = useState({ leaveType: "", startDate: "", endDate: "", reason: "", handover: "" });
  const load = async () => { try { setRows(list(await attendanceService.getMyLeaveHistory())); } catch (err) { setError(err?.response?.data?.message || "Leave history is unavailable. Please retry."); } };
  useEffect(() => { load(); }, []);
  const submit = async (event) => { event.preventDefault(); if (form.endDate < form.startDate) { setError("End date must be on or after the start date."); return; } setBusy(true); setError(""); try { await attendanceService.createLeaveRequest({ ...form, startDate: form.startDate, endDate: form.endDate }); setForm({ leaveType: "", startDate: "", endDate: "", reason: "", handover: "" }); await load(); } catch (err) { setError(err?.response?.data?.message || "Leave request could not be submitted."); } finally { setBusy(false); } };
  const pending = rows.filter((row) => /pending/i.test(value(row, "status"))).length; const approved = rows.filter((row) => /approved/i.test(value(row, "status"))).length;
  return <Workspace title="My Leaves" subtitle="Apply for duty leave and track your requests and balances.">{error && <div className="warden-error">{error}</div>}<div className="warden-summary-grid"><Summary icon={CalendarDays} label="Leave balance">Available from HR policy</Summary><Summary icon={Clock3} label="Pending Requests" tone="amber">{pending}</Summary><Summary icon={CheckCircle2} label="Approved Requests" tone="green">{approved}</Summary><Summary icon={XCircle} label="Rejected Requests" tone="rose">{rows.filter((row) => /rejected/i.test(value(row, "status"))).length}</Summary></div><section className="warden-panel"><div className="warden-panel-head"><div><h2>Apply Leave</h2><p>Requests are routed to an authorized reviewer. You cannot approve your own leave.</p></div></div><form className="warden-form" onSubmit={submit}><label>Leave type<input value={form.leaveType} onChange={(e) => setForm({ ...form, leaveType: e.target.value })} placeholder="Use an approved leave type" required /></label><label>Start date<input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} required /></label><label>End date<input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} required /></label><label className="wide">Reason<textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required /></label><label className="wide">Hostel duty handover notes<textarea value={form.handover} onChange={(e) => setForm({ ...form, handover: e.target.value })} /></label><div className="wide"><button className="warden-primary" disabled={busy}><Send size={15} /> Submit application</button></div></form></section><section className="warden-panel"><div className="warden-panel-head"><div><h2>My Applications</h2><p>Leave balances and dates are determined by the institutional HR policy.</p></div></div><Records rows={rows} headers={["Request ID", "Leave type", "From", "To", "Days", "Applied on", "Status", "Remarks"]} render={(row, index) => <tr key={value(row, "id", "leaveRequestId", index)}><td>{value(row, "id", "leaveRequestId", "requestId")}</td><td>{value(row, "leaveType", "type")}</td><td>{value(row, "startDate", "fromDate")}</td><td>{value(row, "endDate", "toDate")}</td><td>{value(row, "days", "duration")}</td><td>{value(row, "appliedOn", "createdAt")}</td><td><Chip>{value(row, "status")}</Chip></td><td>{value(row, "remarks", "comments")}</td></tr>} empty="No leave applications submitted." /></section></Workspace>;
}

function ExpensesPage() {
  const user = getAuthUser(); const [rows, setRows] = useState([]); const [summary, setSummary] = useState({}); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [form, setForm] = useState({ expenseDate: "", expenseCategory: "", amount: "", purpose: "", paymentMethod: "Personal funds", proof: null });
  const load = async () => { try { const claims = list(await reimbursementApi.getMyClaims()); setRows(claims); setSummary(unwrap(await reimbursementApi.getReimbursementSummary())); } catch (err) { setError(err?.response?.data?.message || "Expense claims are unavailable. Please retry."); } };
  useEffect(() => { load(); }, []);
  const submit = async (event) => { event.preventDefault(); setBusy(true); setError(""); try { await submitClaim({ ...form, facultyId: user?.id || user?.staffId, facultyName: user?.name || user?.fullName || "Authenticated warden", department: user?.department || "Hostel", designation: user?.designation || "Hostel Warden", declaration: true }); setForm({ expenseDate: "", expenseCategory: "", amount: "", purpose: "", paymentMethod: "Personal funds", proof: null }); await load(); } catch (err) { setError(err?.message || "Expense claim could not be submitted."); } finally { setBusy(false); } };
  return <Workspace title="Reimbursements" subtitle="Submit approved hostel-related expenses and track reimbursements.">{error && <div className="warden-error">{error}</div>}<div className="warden-summary-grid"><Summary icon={IndianRupee} label="Total Submitted">{formatMoney(summary.totalClaimedAmount)}</Summary><Summary icon={Clock3} label="Pending Verification" tone="amber">{summary.awaitingReviewCount || 0}</Summary><Summary icon={CheckCircle2} label="Approved Amount" tone="green">{formatMoney(summary.totalApprovedAmount)}</Summary><Summary icon={IndianRupee} label="Paid Amount" tone="violet">{formatMoney(summary.totalDisbursedAmount)}</Summary></div><section className="warden-panel"><div className="warden-panel-head"><div><h2>Submit Expense</h2><p>Receipts are uploaded after the claim is created and remain subject to verification.</p></div></div><form className="warden-form" onSubmit={submit}><label>Expense date<input type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} required /></label><label>Expense category<input value={form.expenseCategory} onChange={(e) => setForm({ ...form, expenseCategory: e.target.value })} placeholder="Configured category" required /></label><label>Amount (INR)<input type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required /></label><label>Payment method<select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}><option>Personal funds</option><option>Authorized advance</option><option>Institutional purchase</option></select></label><label className="wide">Business purpose<textarea value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} required /></label><label className="wide">Receipt / invoice <input type="file" accept=".pdf,image/png,image/jpeg" onChange={(e) => setForm({ ...form, proof: e.target.files?.[0] ? { rawFile: e.target.files[0] } : null })} /></label><div className="wide"><button className="warden-primary" disabled={busy}><FilePlus2 size={15} /> Submit claim</button></div></form></section><section className="warden-panel"><div className="warden-panel-head"><div><h2>My Claims</h2><p>Only your own reimbursement claims are shown.</p></div></div><Records rows={rows} headers={["Claim ID", "Expense date", "Category", "Description", "Claimed", "Approved", "Status", "Payment"]} render={(row) => <tr key={row.id || row.claimId}><td>{row.claimId || row.id}</td><td>{row.expenseDate}</td><td>{row.category}</td><td>{row.purpose || row.description}</td><td>{formatMoney(row.amount)}</td><td>{row.approvedAmount ? formatMoney(row.approvedAmount) : "—"}</td><td><Chip>{row.status}</Chip></td><td><Chip>{row.paymentStatus || "Not paid"}</Chip></td></tr>} empty="No reimbursement claims submitted." /></section></Workspace>;
}

const holidayDate = (holiday) => String(holiday?.startDate || holiday?.holidayDate || holiday?.date || "").slice(0, 10);
const holidayName = (holiday) => value(holiday, "holidayName", "name", "title");
const prettyDate = (date) => date ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${date}T00:00:00`)) : "—";
function HolidaysPage() {
  const { selectedAcademicYearId, selectedBoardId } = useAcademicContext(); const { selectedCampusId } = useCampusContext();
  const [holidays, setHolidays] = useState([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [query, setQuery] = useState(""); const [month, setMonth] = useState(""); const [view, setView] = useState(() => sessionStorage.getItem("warden-holiday-view") || "list"); const [selected, setSelected] = useState(null);
  const load = async () => { setLoading(true); setError(""); try { const response = await holidayApi.getHolidays({ campusId: selectedCampusId || undefined, academicYearId: selectedAcademicYearId || undefined, boardId: selectedBoardId || undefined, page: 1, pageSize: 250 }); if (!response) throw new Error("Holiday service did not return a response."); const payload = unwrap(response); const records = Array.isArray(payload) ? payload : payload.items ?? payload.records ?? payload.data ?? []; setHolidays(records.filter((item) => !item.publicationStatus || /published|active/i.test(item.publicationStatus || item.status || "published"))); } catch (err) { setError(err?.response?.data?.message || err?.message || "Published holidays are unavailable. Please retry."); } finally { setLoading(false); } };
  useEffect(() => { load(); }, [selectedAcademicYearId, selectedBoardId, selectedCampusId]);
  useEffect(() => { sessionStorage.setItem("warden-holiday-view", view); }, [view]);
  const filtered = useMemo(() => holidays.filter((holiday) => `${holidayName(holiday)} ${value(holiday, "description")}`.toLowerCase().includes(query.toLowerCase()) && (!month || holidayDate(holiday).startsWith(month))).sort((a, b) => holidayDate(a).localeCompare(holidayDate(b))), [holidays, query, month]);
  const today = new Date().toISOString().slice(0, 10); const upcoming = holidays.filter((holiday) => holidayDate(holiday) >= today).length; const open = holidays.filter((holiday) => /open|limited/i.test(value(holiday, "hostelStatus", "hostelOperationalStatus"))).length; const dutyRows = holidays.filter((holiday) => holiday.myDuty || holiday.dutyAssignment || holiday.assignedDuty);
  return <Workspace title="Holidays" subtitle="View college holidays, hostel operating arrangements, and your assigned holiday duties."><div className="warden-holiday-controls"><input aria-label="Search holidays" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search holiday name" /><input aria-label="Filter holidays by month" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /><span className="warden-view-toggle"><button className={view === "list" ? "active" : ""} onClick={() => setView("list")} aria-label="List view"><List size={16} /></button><button className={view === "calendar" ? "active" : ""} onClick={() => setView("calendar")} aria-label="Calendar view"><Grid2X2 size={16} /></button></span></div>{error && <div className="warden-error">{error}</div>}<div className="warden-summary-grid"><Summary icon={CalendarDays} label="Total Published Holidays">{loading ? "Loading…" : holidays.length}</Summary><Summary icon={Clock3} label="Upcoming Holidays" tone="amber">{loading ? "—" : upcoming}</Summary><Summary icon={CheckCircle2} label="Hostel-Open Holidays" tone="green">{loading ? "—" : open}</Summary><Summary icon={CalendarDays} label="My Holiday Duties" tone="violet">{loading ? "—" : dutyRows.length}</Summary></div><section className="warden-panel"><div className="warden-panel-head"><div><h2>{view === "list" ? "Published Holidays" : "Holiday Calendar"}</h2><p>College closure and hostel operations are kept separate.</p></div><button className="warden-secondary" onClick={load}><RefreshCw size={15} /> Refresh</button></div>{loading ? <Empty text="Loading published holidays…" /> : view === "calendar" ? <div className="warden-calendar-list">{filtered.length ? filtered.map((holiday) => <button className="warden-calendar-entry" key={value(holiday, "id", "holidayId")} onClick={() => setSelected(holiday)}><strong>{prettyDate(holidayDate(holiday))}</strong><span>{holidayName(holiday)}</span><small>{value(holiday, "hostelStatus", "hostelOperationalStatus")}</small></button>) : <Empty text="No published holidays found for the selected context." />}</div> : <Records rows={filtered} headers={["Date", "Day", "Holiday Name", "Type", "College Status", "Hostel Status", "My Duty", "Actions"]} render={(holiday) => <tr key={value(holiday, "id", "holidayId")}><td>{prettyDate(holidayDate(holiday))}</td><td>{holidayDate(holiday) ? new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(new Date(`${holidayDate(holiday)}T00:00:00`)) : "—"}</td><td>{holidayName(holiday)}</td><td>{value(holiday, "holidayType", "type")}</td><td>{value(holiday, "collegeStatus", "status")}</td><td><Chip>{value(holiday, "hostelStatus", "hostelOperationalStatus")}</Chip></td><td>{holiday.myDuty || holiday.dutyAssignment || holiday.assignedDuty ? <Chip>Assigned</Chip> : "Not assigned"}</td><td><button className="warden-icon-button" onClick={() => setSelected(holiday)} aria-label={`View ${holidayName(holiday)}`}><Eye size={16} /></button></td></tr>} empty="No published holidays found for the selected context." />}</section><section className="warden-panel"><div className="warden-panel-head"><div><h2>My Holiday Duties</h2><p>Read-only assignments are shown only when the authorized holiday record includes them.</p></div></div><Records rows={dutyRows} headers={["Date", "Holiday", "Shift / location", "Status", "Instructions"]} render={(holiday) => { const duty = holiday.myDuty || holiday.dutyAssignment || holiday.assignedDuty || {}; return <tr key={`duty-${value(holiday, "id", "holidayId")}`}><td>{prettyDate(holidayDate(holiday))}</td><td>{holidayName(holiday)}</td><td>{value(duty, "shift", "dutyShift", "location")}</td><td><Chip>{value(duty, "status")}</Chip></td><td>{value(duty, "instructions", "notes")}</td></tr>; }} empty="No holiday duty assignments are available." /></section>{selected && <HolidayDetails holiday={selected} onClose={() => setSelected(null)} />}</Workspace>;
}
function HolidayDetails({ holiday, onClose }) { const duty = holiday.myDuty || holiday.dutyAssignment || holiday.assignedDuty; return <div className="warden-dialog-backdrop" onMouseDown={onClose}><section className="warden-dialog" role="dialog" aria-modal="true" aria-label="Holiday details" onMouseDown={(event) => event.stopPropagation()}><button className="warden-dialog-close" onClick={onClose} aria-label="Close holiday details">×</button><h2>{holidayName(holiday)}</h2><p>{prettyDate(holidayDate(holiday))}</p><dl><dt>Type</dt><dd>{value(holiday, "holidayType", "type")}</dd><dt>College status</dt><dd>{value(holiday, "collegeStatus", "status")}</dd><dt>Hostel status</dt><dd>{value(holiday, "hostelStatus", "hostelOperationalStatus")}</dd><dt>Hostel instructions</dt><dd>{value(holiday, "hostelInstructions", "instructions", "description")}</dd>{duty && <><dt>My duty</dt><dd>{value(duty, "shift", "dutyShift", "location")}</dd><dt>Duty instructions</dt><dd>{value(duty, "instructions", "notes")}</dd></>}</dl></section></div>; }
function ProfilePage() {
  const user = getAuthUser() || {};
  const { selectedCampus } = useCampusContext();
  const [pwdForm, setPwdForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const displayName = user.fullName || user.name || user.displayName || user.unique_name || "Hostel Warden";
  const employeeId = user.employeeId || user.staffId || user.id || "—";
  const email = user.email || "—";
  const phone = user.phoneNumber || user.mobile || user.phone || "—";
  const designation = user.designation || user.Designation || "Hostel Warden";
  const department = user.department || user.Department || "Hostel Administration";
  const campusName = selectedCampus?.name || selectedCampus?.campusName || user.campusName || "Main Campus";

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (pwdForm.newPassword.length < 6) {
      setError("New password must be at least 6 characters long.");
      return;
    }
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setError("New password and confirm password do not match.");
      return;
    }
    setBusy(true);
    try {
      try {
        await apiClient.post(apiEndpoints.faculty.changePassword, pwdForm);
      } catch (innerErr) {
        if (innerErr?.response?.status && innerErr.response.status !== 404) throw innerErr;
        await apiClient.post(apiEndpoints.auth.changePassword, pwdForm);
      }
      setSuccess("Password updated successfully.");
      setPwdForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "Failed to update password. Please verify your current password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Workspace title="My Profile" subtitle="View your hostel warden account details and manage security credentials." section="Account">
      <div className="warden-summary-grid">
        <Summary icon={UserRound} label="Warden Name">{displayName}</Summary>
        <Summary icon={ShieldCheck} label="Employee ID" tone="violet">{employeeId}</Summary>
        <Summary icon={CheckCircle2} label="Role" tone="green">{designation}</Summary>
        <Summary icon={Building2} label="Campus" tone="amber">{campusName}</Summary>
      </div>
      <section className="warden-panel">
        <div className="warden-panel-head">
          <div>
            <h2>Account Information</h2>
            <p>Verified staff profile linked to your authenticated Hostel Warden account.</p>
          </div>
        </div>
        <div className="warden-form">
          <label>Full Name<input value={displayName} readOnly /></label>
          <label>Employee / Staff ID<input value={String(employeeId)} readOnly /></label>
          <label>Designation<input value={designation} readOnly /></label>
          <label>Department<input value={department} readOnly /></label>
          <label>Email Address<input value={email} readOnly /></label>
          <label>Phone / Mobile<input value={phone} readOnly /></label>
        </div>
      </section>
      <section className="warden-panel">
        <div className="warden-panel-head">
          <div>
            <h2>Account Security</h2>
            <p>Update your login password to keep your Hostel Warden account secure.</p>
          </div>
        </div>
        {error && <div className="warden-error">{error}</div>}
        {success && <p className="warden-note" role="status">{success}</p>}
        <form className="warden-form" onSubmit={handlePasswordSubmit}>
          <label>Current Password<input type="password" value={pwdForm.currentPassword} onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })} required autoComplete="current-password" /></label>
          <label>New Password<input type="password" value={pwdForm.newPassword} onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })} required autoComplete="new-password" /></label>
          <label>Confirm New Password<input type="password" value={pwdForm.confirmPassword} onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })} required autoComplete="new-password" /></label>
          <div className="wide"><button className="warden-primary" type="submit" disabled={busy}><Lock size={15} /> {busy ? "Updating…" : "Update Password"}</button></div>
        </form>
      </section>
    </Workspace>
  );
}

const WARDEN_SETTINGS_KEY = "warden-portal-settings";
function SettingsPage() {
  const [prefs, setPrefs] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(WARDEN_SETTINGS_KEY) || "null");
      if (saved && typeof saved === "object") return { emailAlerts: true, outpassAlerts: true, attendanceReminders: true, defaultHolidayView: "list", ...saved };
    } catch {}
    return { emailAlerts: true, outpassAlerts: true, attendanceReminders: true, defaultHolidayView: "list" };
  });
  const [savedNotice, setSavedNotice] = useState("");

  const handleSave = (event) => {
    event.preventDefault();
    try {
      localStorage.setItem(WARDEN_SETTINGS_KEY, JSON.stringify(prefs));
      sessionStorage.setItem("warden-holiday-view", prefs.defaultHolidayView);
    } catch {}
    setSavedNotice("Settings saved successfully.");
    setTimeout(() => setSavedNotice(""), 3000);
  };

  return (
    <Workspace title="Settings" subtitle="Customize your Hostel Warden portal appearance and operational preferences." section="Account">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "16px", alignItems: "start" }}>
        <ThemeSettingsCard />
        <section className="warden-panel" style={{ marginTop: 0 }}>
          <div className="warden-panel-head">
            <div>
              <h2>Portal Preferences</h2>
              <p>Configure notification alerts and workspace defaults for your hostel duties.</p>
            </div>
          </div>
          {savedNotice && <p className="warden-note" role="status" style={{ marginBottom: "12px" }}>{savedNotice}</p>}
          <form className="warden-form" onSubmit={handleSave} style={{ gridTemplateColumns: "1fr" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
              <input type="checkbox" checked={prefs.outpassAlerts} onChange={(e) => setPrefs({ ...prefs, outpassAlerts: e.target.checked })} />
              <span>Notify on new student outpass &amp; leave requests</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
              <input type="checkbox" checked={prefs.attendanceReminders} onChange={(e) => setPrefs({ ...prefs, attendanceReminders: e.target.checked })} />
              <span>Daily hostel night roll-call reminders</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
              <input type="checkbox" checked={prefs.emailAlerts} onChange={(e) => setPrefs({ ...prefs, emailAlerts: e.target.checked })} />
              <span>Email summary for pending hostel complaints</span>
            </label>
            <label>
              Default Holiday View
              <select value={prefs.defaultHolidayView} onChange={(e) => setPrefs({ ...prefs, defaultHolidayView: e.target.value })}>
                <option value="list">List View</option>
                <option value="calendar">Calendar View</option>
              </select>
            </label>
            <div>
              <button className="warden-primary" type="submit"><Save size={15} /> Save Preferences</button>
            </div>
          </form>
        </section>
      </div>
    </Workspace>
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
