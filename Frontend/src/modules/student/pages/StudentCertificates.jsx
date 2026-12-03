import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2, Clock3, Download, Plus, X, XCircle } from "lucide-react";
import apiClient, { getApiErrorMessage } from "@/api/axios.js";
import { SkeletonPage, Toast } from "@/shared/components/Ui.jsx";
import StudentCard from "../components/StudentCard.jsx";
import StudentDataTable from "../components/StudentDataTable.jsx";
import StudentEmptyState from "../components/StudentEmptyState.jsx";
import StudentPageHeader from "../components/StudentPageHeader.jsx";
import StudentStatusBadge from "../components/StudentStatusBadge.jsx";
import { useStudentProfile, useStudentNavigation, studentRouteValue, validStudentPage } from "../context/StudentProfileContext.jsx";
import studentApiEndpoints from "../api/studentApiEndpoints.js";

const unwrap = (data) => data?.data?.data ?? data?.data ?? data?.Data ?? data ?? {};
const PAGE_SIZE = 5;
const read = (row, ...keys) => keys.map((key) => row?.[key]).find((value) => value != null && value !== "");
const list = (data, keys) => { const value = unwrap(data); if (Array.isArray(value)) return value; for (const key of keys) if (Array.isArray(value?.[key])) return value[key]; return []; };
const date = (value) => value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const saveFile = (blob, filename) => { const url = URL.createObjectURL(blob instanceof Blob ? blob : new Blob([blob])); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url); };

function CertificateStatusBadge({ value }) {
  const status = String(value ?? "").trim();
  const normalized = status.toLowerCase();
  const variants = {
    issued: { label: "Issued", className: "is-issued", Icon: CheckCircle2 },
    cancelled: { label: "Cancelled", className: "is-cancelled", Icon: XCircle },
    requested: { label: "Requested", className: "is-requested", Icon: Clock3 },
  };
  const variant = variants[normalized];
  if (!variant) return <StudentStatusBadge value={status || "Pending"} />;
  const { label, className, Icon } = variant;
  return <span className={`sp-certificate-status ${className}`} data-status={normalized}><Icon size={14} aria-hidden="true"/>{label}</span>;
}

export default function StudentCertificates() {
  const navigation = useStudentNavigation();
  const [page, setPage] = studentRouteValue(navigation, "page", 1, validStudentPage);
  const location = useLocation();
  const navigate = useNavigate();
  const consumedRequest = useRef(null);
  const { profile: student, loading: profileLoading, error: profileError } = useStudentProfile();
  const [rows, setRows] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState("");
  const [error, setError] = useState("");
  const [requestError, setRequestError] = useState("");
  const [success, setSuccess] = useState("");
  const open = navigation.params.get("action") === "request";
  const highlightedCertificateId = String(navigation.params.get("certificateId") || "").trim();
  const updateNavigation = navigation.update;
  const setOpen = useCallback((value) => updateNavigation({ action: value ? "request" : null }), [updateNavigation]);
  const [form, setForm] = useState({ type: "", purpose: "", notes: "" });
  const [typeOptionsOpen, setTypeOptionsOpen] = useState(false);
  const [highlightedTypeIndex, setHighlightedTypeIndex] = useState(0);
  const typeFieldRef = useRef(null);
  const typeOptionsRef = useRef(null);

  const load = useCallback(async (showLoading = true) => {
    if (!student?.studentId) { setLoading(false); return; }
    if (showLoading) setLoading(true);
    setError("");
    const [certResult, typeResult] = await Promise.allSettled([
      apiClient.get(studentApiEndpoints.certificates.list, { params: { search: student.admissionNo || student.studentId } }),
      apiClient.get(studentApiEndpoints.certificates.activeTemplates),
    ]);
    if (certResult.status === "fulfilled") {
      const records = list(certResult.value.data, ["items", "Items", "records", "Records", "certificates", "Certificates"]);
      setRows(records.filter((item) => String(read(item, "studentId", "StudentId") ?? "") === String(student.studentId) || (student.admissionNo && String(read(item, "admissionNo", "AdmissionNo") ?? "").toLowerCase() === String(student.admissionNo).toLowerCase())));
    }
    if (typeResult.status === "fulfilled") {
      const records = list(typeResult.value.data, ["items", "Items", "records", "Records", "templates", "Templates", "certificates", "Certificates"]);
      const filtered = records.filter((item) => {
        const active = read(item, "isActive", "IsActive");
        const status = String(read(item, "status", "Status") || "").toLowerCase();
        const campus = read(item, "campusId", "CampusId");
        return ![false, 0, "false", "0"].includes(active) && status !== "cancelled" && status !== "inactive"
          && (student.campusId == null || campus == null || String(campus) === String(student.campusId));
      });
      setTemplates(filtered);
    } else {
      setTemplates([]);
    }
    if (certResult.status === "rejected") setError(getApiErrorMessage(certResult.reason));
    setLoading(false);
  }, [student]);

  useEffect(() => { if (!profileLoading) load(); }, [load, profileLoading]);
  useEffect(() => {
    const refresh = () => { if (!profileLoading) load(false); };
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    const onNotifNavigate = (event) => {
      const typeLower = String(event?.detail?.type || "").toLowerCase();
      const targetUrl = String(event?.detail?.actionUrl || "").toLowerCase();
      if (typeLower.includes("certif") || targetUrl.includes("certificate")) {
        refresh();
      }
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("cms-notification-navigate", onNotifNavigate);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("cms-notification-navigate", onNotifNavigate);
    };
  }, [load, profileLoading]);

  useEffect(() => {
    if (!highlightedCertificateId || !rows.length) return;
    const matchIndex = rows.findIndex((row) =>
      [read(row, "certificateId", "CertificateId", "id", "Id"), read(row, "certificateNumber", "CertificateNumber")]
        .some((v) => v != null && String(v).trim() === highlightedCertificateId)
    );
    if (matchIndex >= 0) {
      const targetPage = Math.floor(matchIndex / PAGE_SIZE) + 1;
      if (targetPage !== page) setPage(targetPage);
    }
  }, [highlightedCertificateId, rows, page, setPage]);

  useEffect(() => {
    let channel;
    try {
      channel = new BroadcastChannel("cms_notifications");
      channel.onmessage = (event) => {
        const data = event.data;
        if (data?.type === "CERTIFICATE_STATUS_UPDATED") {
          const studentAdm = String(student?.admissionNo || "").trim().toLowerCase();
          const msgAdm = String(data?.admissionNo || "").trim().toLowerCase();
          if (studentAdm && msgAdm && studentAdm === msgAdm) {
            setSuccess(`Your ${data.certificateType} certificate has been ${String(data.status).toLowerCase()} by administration.`);
            load(false);
          }
        }
      };
    } catch {}
    return () => {
      try { channel?.close(); } catch {}
    };
  }, [student?.admissionNo, load]);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const admissionNo = String(student?.admissionNo || "").trim();
    if (!admissionNo) return setRequestError("Your admission number is unavailable. Please contact the college administrator.");
    if (!form.type || !form.purpose.trim()) return setRequestError("Select a certificate type and enter its purpose.");
    setSaving(true); setRequestError("");
    try {
      await apiClient.post(studentApiEndpoints.certificates.studentRequest, { admissionNo, certificateType: form.type, purpose: form.purpose.trim(), remarks: form.notes.trim() || null, requestDate: new Date().toISOString() });
      try {
        const channel = new BroadcastChannel('cms_notifications');
        channel.postMessage({
          type: 'NEW_CERTIFICATE_REQUEST',
          admissionNo,
          studentName: student?.name || student?.studentName || admissionNo,
          certificateType: form.type,
          purpose: form.purpose.trim(),
          timestamp: new Date().toISOString()
        });
        channel.close();
      } catch {
        // Fallback if BroadcastChannel unavailable
      }
      setOpen(false); setForm({ type: "", purpose: "", notes: "" }); setSuccess("Certificate request submitted successfully."); await load();
    } catch (failure) { setRequestError(getApiErrorMessage(failure)); }
    finally { setSaving(false); }
  };

  const download = async (row) => {
    const id = read(row, "certificateId", "CertificateId", "id", "Id");
    if (!id || downloading) return;
    setDownloading(String(id));
    try {
      const response = await apiClient.get(studentApiEndpoints.certificates.download(id), { responseType: "blob" });
      saveFile(response.data, `${read(row, "certificateNumber", "CertificateNumber") || `certificate-${id}`}.pdf`);
    } catch (requestError) { setError(getApiErrorMessage(requestError)); }
    finally { setDownloading(""); }
  };

  const templatesReady = [...new Set(templates
    .filter((item) => typeof item === "string" || ![false, 0, "false", "0", "Inactive"].includes(read(item, "isActive", "IsActive", "status", "Status")))
    .map((item) => String(typeof item === "string" ? item : read(item, "certificateType", "CertificateType", "title", "Title", "templateTitle", "TemplateTitle", "name", "Name", "templateCode", "TemplateCode") || "").trim())
    .filter(Boolean))];
  const certificateTypeOptions = ["", ...templatesReady];
  const defaultCertificateType = templatesReady[0] || "";

  useEffect(() => {
    if (!typeOptionsOpen) return undefined;
    const closeOnOutsidePointer = (event) => {
      if (!typeFieldRef.current?.contains(event.target)) setTypeOptionsOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [typeOptionsOpen]);

  useEffect(() => {
    if (!typeOptionsOpen) return;
    typeOptionsRef.current?.querySelector(".is-highlighted")?.scrollIntoView({ block: "nearest" });
  }, [typeOptionsOpen, highlightedTypeIndex]);

  const chooseCertificateType = (type) => {
    setForm((current) => ({ ...current, type }));
    setTypeOptionsOpen(false);
  };

  const handleCertificateTypeKeyDown = (event) => {
    if (event.key === "Tab") {
      setTypeOptionsOpen(false);
      return;
    }
    if (event.key === "Escape") {
      setTypeOptionsOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      if (!certificateTypeOptions.length) return;
      const currentIndex = typeOptionsOpen ? highlightedTypeIndex : Math.max(0, certificateTypeOptions.indexOf(form.type));
      const nextIndex = event.key === "Home" ? 0
        : event.key === "End" ? certificateTypeOptions.length - 1
          : typeOptionsOpen
            ? (currentIndex + (event.key === "ArrowDown" ? 1 : -1) + certificateTypeOptions.length) % certificateTypeOptions.length
            : currentIndex;
      setHighlightedTypeIndex(nextIndex);
      setTypeOptionsOpen(true);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (typeOptionsOpen && certificateTypeOptions[highlightedTypeIndex] !== undefined) {
        chooseCertificateType(certificateTypeOptions[highlightedTypeIndex]);
      } else {
        setHighlightedTypeIndex(Math.max(0, certificateTypeOptions.indexOf(form.type)));
        setTypeOptionsOpen(true);
      }
    }
  };

  const openRequestCertificate = useCallback(() => {
    setRequestError("");
    setForm((current) => ({ ...current, type: defaultCertificateType }));
    setOpen(true);
  }, [defaultCertificateType]);

  useEffect(() => {
    if (!location.state?.openRequestCertificate || profileLoading || loading
      || consumedRequest.current === location.key) return;
    consumedRequest.current = location.key;
    openRequestCertificate();
    const { openRequestCertificate: consumed, ...remainingState } = location.state;
    navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, {
      replace: true,
      state: Object.keys(remainingState).length ? remainingState : null,
    });
  }, [location, navigate, profileLoading, loading, defaultCertificateType, openRequestCertificate]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const visibleRows = rows.slice(pageStart, pageStart + PAGE_SIZE);

  if (profileLoading || loading) return <div className="sp-page"><SkeletonPage variant="table" columns={5} rows={5}/></div>;

  return (
    <div className="sp-page sp-certificates-page">
      <StudentPageHeader title="Certificates" subtitle="View and request your student certificates." action={<button className="sp-btn primary" type="button" onClick={openRequestCertificate}><Plus size={16}/> Request Certificate</button>}/>
      {success ? <Toast message={success} type="success" onClose={() => setSuccess("")}/> : null}
      {!templatesReady.length && !error ? <div className="sp-api-state">No admin-created certificate types are available for your academic context. Please contact the college administrator.</div> : null}
      {profileError || error ? <div className="sp-api-state is-error">{profileError || error}</div> : null}
      <StudentCard title="Certificate Requests" subtitle={`${rows.length} certificate request${rows.length === 1 ? "" : "s"}`}>
        {!rows.length && !error ? <StudentEmptyState title="No certificate requests" text="Your certificate requests and issued certificates will appear here."/> : <StudentDataTable columns={["Certificate No.", "Certificate Type", "Requested Date", "Purpose", "Status", "Action"]} rows={visibleRows} empty="No certificate requests found for this student." renderCell={(value, row, column, index) => {
          if (index === 0) {
            const num = read(row, "certificateNumber", "CertificateNumber") || "—";
            const cid = String(read(row, "certificateId", "CertificateId", "id", "Id") || "").trim();
            const isHighlighted = highlightedCertificateId && (cid === highlightedCertificateId || String(num).trim() === highlightedCertificateId);
            return isHighlighted ? <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, color: "var(--cms-primary, #4f6b2f)" }}>{num}<span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 999, background: "rgba(99, 134, 56, 0.14)", color: "#3f5920" }}>Selected</span></span> : num;
          }
          if (index === 1) return read(row, "certificateType", "CertificateType", "templateTitle", "TemplateTitle") || "—";
          if (index === 2) return date(read(row, "requestDate", "RequestDate", "generatedAt", "GeneratedAt"));
          if (index === 3) return read(row, "purpose", "Purpose") || "—";
          if (index === 4) return <CertificateStatusBadge value={read(row, "status", "Status") || "Pending"}/>;
          const issued = /issued/i.test(String(read(row, "status", "Status") || ""));
          const id = String(read(row, "certificateId", "CertificateId", "id", "Id") || "");
          return <button type="button" className="sp-icon-action" title={issued ? "Download certificate" : "Certificate is not issued yet"} aria-label="Download certificate" disabled={!issued || downloading === id} onClick={() => download(row)}><Download size={16}/></button>;
        }}/>}
        {rows.length > 0 ? <footer className="sp-pagination">
          <span>Showing {pageStart + 1}-{Math.min(pageStart + PAGE_SIZE, rows.length)} of {rows.length} certificate requests</span>
          <div>
            <button type="button" className="sp-btn" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
            <strong>Page {currentPage} of {totalPages}</strong>
            <button type="button" className="sp-btn" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}>Next</button>
          </div>
        </footer> : null}
      </StudentCard>
      {open ? (
        <div className="sp-modal-backdrop">
          <form className="sp-modal" onSubmit={submit}>
            <header>
              <div>
                <h2>Request Certificate</h2>
                <p>Submit a certificate request for review.</p>
              </div>
              <button type="button" className="sp-icon-btn" disabled={saving} onClick={() => setOpen(false)}><X size={18}/></button>
            </header>
            {requestError ? <div className="sp-api-state is-error" role="alert">{requestError}</div> : null}
            {!templatesReady.length ? <div className="sp-api-state" role="status">{error || "No admin-created certificate types are available for your academic context. Please contact the college administrator."}</div> : null}
            <label className="sp-certificate-type-field" ref={typeFieldRef}>
              <span>Certificate Type</span>
              <select
                required
                value={form.type}
                aria-haspopup="listbox"
                aria-expanded={typeOptionsOpen}
                aria-controls="sp-certificate-type-options"
                aria-activedescendant={typeOptionsOpen ? `sp-certificate-type-option-${highlightedTypeIndex}` : undefined}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.currentTarget.focus();
                  setHighlightedTypeIndex(Math.max(0, certificateTypeOptions.indexOf(form.type)));
                  setTypeOptionsOpen((current) => !current);
                }}
                onKeyDown={handleCertificateTypeKeyDown}
                onChange={(event) => setForm((current) => ({ ...current, type: event.target.value }))}
              >
                <option value="">Select certificate type</option>
                {templatesReady.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
              {typeOptionsOpen ? (
                <div id="sp-certificate-type-options" className="sp-certificate-type-options" role="listbox" ref={typeOptionsRef}>
                  {certificateTypeOptions.map((type, index) => (
                    <div
                      key={type}
                      id={`sp-certificate-type-option-${index}`}
                      role="option"
                      aria-selected={form.type === type}
                      className={highlightedTypeIndex === index ? "is-highlighted" : ""}
                      onMouseEnter={() => setHighlightedTypeIndex(index)}
                      onPointerDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        chooseCertificateType(type);
                      }}
                    >
                      {type || "Select certificate type"}
                    </div>
                  ))}
                </div>
              ) : null}
            </label>
            <label>
              <span>Purpose</span>
              <input required value={form.purpose} onChange={(event) => setForm((current) => ({ ...current, purpose: event.target.value }))}/>
            </label>
            <label>
              <span>Additional Notes</span>
              <textarea rows="3" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}/>
            </label>
            <footer>
              <button type="button" className="sp-btn" disabled={saving} onClick={() => setOpen(false)}>Cancel</button>
              <button className="sp-btn primary" disabled={saving || !templatesReady.length}>{saving ? "Submitting..." : "Submit Request"}</button>
            </footer>
          </form>
        </div>
      ) : null}
    </div>
  );
}
