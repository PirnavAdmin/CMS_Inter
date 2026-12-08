import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Pencil, Eye, Trash2, Copy, CheckCircle, BookOpen, Clock, ListChecks, AlertTriangle, Layers, ArrowUp, ArrowDown, RefreshCw, FileText, X } from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { Modal, Toast } from "@/shared/components/Ui.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { syllabusApi } from "@/api/syllabusApi.js";
import "@/modules/admin/AdminFees/FeeManagementPage.css";
import "./SyllabusManagementPage.css";

const tabs = [["overview", "Overview"], ["setup", "Syllabus Setup"], ["teaching-plan", "Teaching Plan"], ["progress", "Progress Tracking"]];
const fields = [["academicLevelId", "Academic Level", "academicLevels"], ["groupId", "Group", "groups"], ["programId", "Program", "programs"], ["subjectId", "Subject", "subjects"], ["sectionId", "Section", "sections"]];
const blank = () => ({ academicLevelId: "", groupId: "", programId: "", subjectId: "", sectionId: "", facultyStaffId: "", status: "" });
const clean = (object) => Object.fromEntries(Object.entries(object).filter(([, v]) => v !== "" && v != null));
const id = (value) => Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
const message = (err) => err?.response?.data?.message || err?.message || "Something went wrong";
const date = (value) => value ? String(value).slice(0, 10) : "";
const ordered = (items) => [...(items || [])].sort((a, b) => (a.sequenceNo || 0) - (b.sequenceNo || 0));
const newChapter = () => ({ chapterId: null, chapterName: "", description: "", estimatedPeriods: "", topics: [] });
const newSyllabus = () => ({ ...blank(), title: "", version: "", description: "", textbookReference: "", chapters: [newChapter()], pdf: null });
function validateLookupRows(rows, collection, idKey, nameKey, problems) {
  if (rows == null) return rows;
  if (!Array.isArray(rows)) { problems.push(collection + " must be an array"); return []; }
  const seen = new Set();
  return rows.filter((row) => {
    if (!row || !id(row[idKey]) || typeof row[nameKey] !== "string" || !row[nameKey].trim()) { problems.push(collection + " has a missing or invalid " + idKey + " or " + nameKey); return false; }
    const key = String(id(row[idKey]));
    if (seen.has(key)) { problems.push(collection + " has duplicate " + idKey + " " + key); return false; }
    seen.add(key); return true;
  });
}
function validateLookups(data) {
  const problems = []; const result = { ...data };
  for (const [, , collection] of fields) result[collection] = validateLookupRows(result[collection], collection, "id", "name", problems);
  result.faculty = validateLookupRows(result.faculty, "faculty", "staffId", "fullName", problems);
  result.publishedSyllabi = validateLookupRows(result.publishedSyllabi, "publishedSyllabi", "syllabusId", "title", problems)?.map((row) => ({ ...row, chapters: validateLookupRows(row.chapters, "publishedSyllabi.chapters", "chapterId", "chapterName", problems) }));
  return { data: result, error: problems.length ? "Invalid /api/v1/syllabus/lookups response: " + [...new Set(problems)].join("; ") : "" };
}
function applyAcademicMappings(lookup, mappings, params) {
  const result = { ...lookup, ...mappings };
  if (!params.academicLevelId) result.groups = [];
  if (!params.groupId) result.programs = [];
  if (!params.academicLevelId || !params.groupId || !params.programId) result.subjects = [];
  if (!params.subjectId || !params.programId) { result.sections = []; result.faculty = []; }
  if (!params.sectionId) result.faculty = [];
  result.publishedSyllabi = (lookup.publishedSyllabi || []).filter((row) => ["academicLevelId", "groupId", "programId", "subjectId"].every((key) => params[key] && String(row[key]) === String(params[key])));
  return result;
}
function Select({ label, value, onChange, rows = [], idKey, nameKey, disabled, all, mappedOnly = false }) {
  const present = rows.some((r) => String(r[idKey]) === String(value));
  return <label className="cms-field">{label}<select value={mappedOnly && !present ? "" : value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)}><option value="">{all ? "All " : "Select "}{label}</option>{!mappedOnly && value && !present ? <option value={value}>Current {label} ({value})</option> : null}{rows.map((r) => <option key={r[idKey]} value={r[idKey]}>{r[nameKey]}{idKey === "staffId" && r.isAllocatedToSubject ? " · Subject allocated" : ""}{idKey === "staffId" && r.isAssignedToSectionTimetable ? " · Timetable assigned" : ""}</option>)}</select></label>;
}
function Bar({ value }) { return <div className="cms-syllabus-bar-wrap"><div className="cms-syllabus-bar"><span style={{ width: Math.max(0, Math.min(100, Number(value) || 0)) + "%" }} /></div><span>{value ?? 0}%</span></div>; }
function Cards({ items }) { const icons = [BookOpen, Layers, CheckCircle, Clock, ListChecks, AlertTriangle]; return <div className="cms-syllabus-stats">{items.map(([label, value], index) => { const Icon = icons[index % icons.length]; return <div className="cms-card cms-card-body" key={label}><Icon size={18} /><span>{label}</span><strong>{value ?? 0}</strong></div>; })}</div>; }
function Table({ columns, result, page, setPage }) {
  const rows = result?.items || []; const totalPages = Math.max(1, result?.totalPages || 1); const current = result?.pageNumber || page;
  return <><div className="cms-table-wrap"><table className="cms-table"><thead><tr>{columns.map((c) => <th key={c.label}>{c.label}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={row.teachingPlanId || row.syllabusId || i}>{columns.map((c) => <td key={c.label}>{c.render ? c.render(row) : row[c.key] ?? "—"}</td>)}</tr>)}{!rows.length && <tr><td colSpan={columns.length}>No matching records.</td></tr>}</tbody></table></div><div className="cms-syllabus-pagination"><button className="cms-btn cms-btn-ghost" disabled={current <= 1} onClick={() => setPage(current - 1)}>Previous</button><span>Page {current} of {totalPages}</span><button className="cms-btn cms-btn-ghost" disabled={current >= totalPages} onClick={() => setPage(current + 1)}>Next</button></div></>;
}
function useLookups(scope, values, revision, enabled = true) {
  const [state, setState] = useState({ key: "", data: {}, error: "" });
  const [base, setBase] = useState({ key: "", data: {}, error: "" });
  const [dependent, setDependent] = useState({ key: "", data: {}, error: "" });
  const baseQuery = JSON.stringify(scope);
  const dependentQuery = JSON.stringify(clean({ ...scope, academicLevelId: id(values?.academicLevelId), groupId: id(values?.groupId) }));
  const currentMappings = dependent.key === dependentQuery && !dependent.error ? dependent.data : {};
  const validProgram = (currentMappings.programs || []).some((row) => String(row.id) === String(values?.programId));
  const validSubject = validProgram && (currentMappings.subjects || []).some((row) => String(row.id) === String(values?.subjectId));
  const query = JSON.stringify(clean({ ...scope, academicLevelId: id(values?.academicLevelId), groupId: id(values?.groupId), programId: validProgram ? id(values?.programId) : null, subjectId: validSubject ? id(values?.subjectId) : null, sectionId: validSubject ? id(values?.sectionId) : null }));
  useEffect(() => { if (!enabled) return undefined; const controller = new AbortController(); syllabusApi.academicBase(JSON.parse(baseQuery), controller.signal).then((data) => { if (!controller.signal.aborted) setBase({ key: baseQuery, data, error: "" }); }).catch((err) => { if (!controller.signal.aborted && err?.code !== "ERR_CANCELED") setBase({ key: baseQuery, data: {}, error: message(err) }); }); return () => controller.abort(); }, [baseQuery, enabled]);
  useEffect(() => { if (!enabled) return undefined; const controller = new AbortController(); syllabusApi.academicMappings(JSON.parse(dependentQuery), controller.signal).then((data) => { if (!controller.signal.aborted) setDependent({ key: dependentQuery, data, error: "" }); }).catch((err) => { if (!controller.signal.aborted && err?.code !== "ERR_CANCELED") setDependent({ key: dependentQuery, data: {}, error: message(err) }); }); return () => controller.abort(); }, [dependentQuery, enabled]);
  useEffect(() => { if (!enabled) return undefined; const controller = new AbortController(); syllabusApi.lookups(JSON.parse(query), controller.signal).then((data) => { if (!controller.signal.aborted) setState({ key: query, ...validateLookups(data || {}) }); }).catch((err) => { if (!controller.signal.aborted && err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") setState((previous) => ({ key: query, data: previous.key === query ? previous.data : {}, error: message(err) })); }); return () => controller.abort(); }, [query, revision, enabled]);
  const baseData = base.key === baseQuery ? base.data : {};
  const dependentData = dependent.key === dependentQuery ? dependent.data : {};
  const lookupData = state.key === query ? state.data : {};
  return { data: applyAcademicMappings(lookupData, { ...baseData, ...dependentData }, JSON.parse(query)), error: (base.key === baseQuery && base.error) || (dependent.key === dependentQuery && dependent.error) || (state.key === query && state.error) || "", ready: enabled && base.key === baseQuery && dependent.key === dependentQuery && state.key === query };
}
function Filters({ values, setValues, lookup, plan, filter, locked }) {
  return <div className="cms-syllabus-grid">{fields.slice(0, plan ? 5 : 4).map(([key, label, collection]) => <Select key={key} label={label} value={values[key]} rows={lookup[collection] || []} idKey="id" nameKey="name" mappedOnly={key === "programId"} all={filter} disabled={locked} onChange={(v) => setValues((old) => ({ ...old, [key]: v }))} />)}{plan && <Select label="Faculty" value={values.facultyStaffId} rows={lookup.faculty || []} idKey="staffId" nameKey="fullName" all={filter} onChange={(v) => setValues((old) => ({ ...old, facultyStaffId: v }))} />}{filter && <label className="cms-field">Status<select value={values.status} onChange={(e) => setValues((old) => ({ ...old, status: e.target.value }))}><option value="">All Status</option>{(plan ? ["Not Started", "In Progress", "Completed", "Delayed"] : ["Draft", "Published", "Inactive"]).map((s) => <option key={s}>{s}</option>)}</select></label>}</div>;
}
function useReconcileSelections(values, setValues, lookup, plan, enabled) {
  useEffect(() => {
    if (!enabled || !values || !lookup.ready || lookup.error) return;
    const relevant = fields.slice(0, plan ? 5 : 4);
    const invalidIndex = relevant.findIndex(([key, , collection]) => values[key] && !(lookup.data[collection] || []).some((row) => String(row.id) === String(values[key])));
    if (invalidIndex >= 0) {
      setValues((old) => old && ({ ...old, ...Object.fromEntries(relevant.slice(invalidIndex).map(([key]) => [key, ""])), facultyStaffId: "", syllabusId: "", chapterId: "" }));
      return;
    }
    if (plan && values.facultyStaffId && !(lookup.data.faculty || []).some((row) => String(row.staffId) === String(values.facultyStaffId))) setValues((old) => old && ({ ...old, facultyStaffId: "" }));
    if (plan && values.syllabusId && !values.teachingPlanId && !(lookup.data.publishedSyllabi || []).some((row) => String(row.syllabusId) === String(values.syllabusId))) setValues((old) => old && ({ ...old, syllabusId: "", chapterId: "" }));
  }, [values, setValues, lookup, plan, enabled]);
}
const planColumns = [{ label: "Subject", key: "subjectName" }, { label: "Chapter", key: "chapterName" }, { label: "Section", key: "sectionName" }, { label: "Faculty", key: "facultyName" }, { label: "Planned Start", key: "plannedStartDate" }, { label: "Planned Completion", key: "plannedCompletionDate" }, { label: "Periods", key: "estimatedPeriods" }, { label: "Progress", render: (r) => <Bar value={r.progressPercentage} /> }, { label: "Status", render: (r) => r.displayStatus || r.status }];
export const SYLLABUS_PDF_MAX_BYTES = 10 * 1024 * 1024;
export const formatSyllabusFileSize = (bytes) => bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
export function validateSyllabusPdf(file) {
  if (!file) return "Select a PDF file.";
  if (!/\.pdf$/i.test(file.name || "") || file.type !== "application/pdf") return "Unsupported file. Select a PDF file.";
  if (file.size > SYLLABUS_PDF_MAX_BYTES) return "The PDF exceeds the 10 MB upload limit.";
  return "";
}
export function withSelectedSyllabusPdf(form, file) {
  return { ...form, pdf: file, removePdf: false };
}
export function withoutSelectedSyllabusPdf(form) {
  return { ...form, pdf: null, removePdf: form.pdf ? false : Boolean(form.hasPdf) };
}
export function moveSyllabusItem(items, fromIndex, toIndex) {
  if (toIndex < 0 || toIndex >= items.length || fromIndex < 0 || fromIndex >= items.length) return items;
  const moved = [...items];
  const [item] = moved.splice(fromIndex, 1);
  moved.splice(toIndex, 0, item);
  return moved;
}
export function updateSyllabusReviewChapter(chapters, index, update) {
  return chapters.map((chapter, i) => i === index ? update(chapter) : chapter);
}
export function updateSyllabusReviewTopic(chapters, chapterIndex, topicIndex, update) {
  return updateSyllabusReviewChapter(chapters, chapterIndex, (chapter) => ({
    ...chapter,
    topics: chapter.topics.map((topic, i) => i === topicIndex ? update(topic) : topic),
  }));
}
export function addSyllabusReviewChapter(chapters) {
  return [...chapters, { chapterName: "", topics: [] }];
}
export function addSyllabusReviewTopic(chapters, chapterIndex) {
  return updateSyllabusReviewChapter(chapters, chapterIndex, (chapter) => ({ ...chapter, topics: [...chapter.topics, { topicName: "" }] }));
}
export function removeSyllabusReviewChapter(chapters, index) {
  return chapters.filter((_, i) => i !== index);
}
export function removeSyllabusReviewTopic(chapters, chapterIndex, topicIndex) {
  return updateSyllabusReviewChapter(chapters, chapterIndex, (chapter) => ({ ...chapter, topics: chapter.topics.filter((_, i) => i !== topicIndex) }));
}
export function applySyllabusReview(chapters) {
  return chapters.map((chapter) => ({
    chapterId: null,
    chapterName: chapter.chapterName.trim(),
    description: chapter.description ?? "",
    estimatedPeriods: chapter.estimatedPeriods ?? "",
    sequenceNo: chapter.sequenceNo,
    topics: chapter.topics.map((topic) => ({ topicId: null, topicName: topic.topicName.trim(), description: topic.description ?? "", sequenceNo: topic.sequenceNo })),
  }));
}
export function isValidExtractedTopicName(value) {
  if (typeof value !== "string") return false;
  const title = value.trim().replace(/\s+/g, " ");
  if (!title) return false;

  const comparable = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const tableHeadings = new Set([
    "topic", "topics", "topic no", "topic number", "topic title", "topic name",
    "topic no title", "topic number title", "topic no topic title", "topic number topic title",
    "topic title topic no", "topic title topic number", "title", "number", "no",
    "s no", "sno", "sl no", "slno", "serial no", "serial number", "no title", "number title",
  ]);
  if (tableHeadings.has(comparable)) return false;

  // Standalone list/table numbering, period metadata, and common page furniture.
  if (/^\d+(?:\.\d+)*[.)]?$/.test(title)) return false;
  if (/^(?:estimated\s+)?(?:total\s+)?(?:teaching\s+)?periods?\s*[:=\-–—]?\s*\d+(?:\s*(?:periods?|hours?|hrs?))?$/i.test(title)) return false;
  if (/^\d+\s*(?:estimated\s+)?periods?$/i.test(title)) return false;
  if (/^(?:page\s*)?\d+\s*(?:of|\/|\|)\s*\d+$/i.test(title) || /^page\s*[:#-]?\s*\d+$/i.test(title)) return false;
  if (/^(?:continued|contd\.?|continued from previous page|continued on next page)$/i.test(title)) return false;
  if (/^(?:copyright\b|all rights reserved\b|confidential\b|https?:\/\/|www\.)/i.test(title)) return false;

  return true;
}
export function normalizeExtractedSyllabus(result) {
  const chapters = result?.chapters;
  if (!Array.isArray(chapters) || chapters.length === 0) throw new Error("The extraction service returned no chapters. Check the PDF or try another file.");
  const normalized = chapters.map((chapter, chapterIndex) => {
    if (typeof chapter?.chapterName !== "string" || !chapter.chapterName.trim() || !Array.isArray(chapter.topics)) throw new Error("The extraction service returned an invalid chapter or topic structure.");
    return {
      chapterName: chapter.chapterName,
      description: chapter.description ?? "",
      estimatedPeriods: chapter.estimatedPeriods ?? "",
      sequenceNo: Number.isFinite(Number(chapter.sequenceNo)) && Number(chapter.sequenceNo) > 0 ? Number(chapter.sequenceNo) : chapterIndex + 1,
      topics: chapter.topics.filter((topic) => isValidExtractedTopicName(topic?.topicName)).map((topic, topicIndex) => ({
        topicName: topic.topicName.trim().replace(/\s+/g, " "),
        description: topic.description ?? "",
        sequenceNo: Number.isFinite(Number(topic.sequenceNo)) && Number(topic.sequenceNo) > 0 ? Number(topic.sequenceNo) : topicIndex + 1,
      })),
    };
  });
  return { chapters: normalized, extractionMode: result.extractionMode, fileName: result.fileName, fileSizeBytes: result.fileSizeBytes, pageCount: result.pageCount, warnings: Array.isArray(result.warnings) ? result.warnings.filter((warning) => typeof warning === "string" && warning.trim()) : [] };
}
export function hasSyllabusDraftContent(chapters = []) {
  return chapters.some((chapter) => Boolean(chapter.chapterName?.trim() || chapter.description?.trim() || chapter.estimatedPeriods !== "" && chapter.estimatedPeriods != null || chapter.topics?.some((topic) => topic.topicName?.trim() || topic.description?.trim())));
}
export function appendExtractedSyllabus(existing, extracted) {
  const nextSequence = existing.reduce((max, chapter, index) => Math.max(max, Number(chapter.sequenceNo) || index + 1), 0);
  return [...existing, ...extracted.map((chapter, index) => ({ ...chapter, chapterId: null, sequenceNo: nextSequence + index + 1, topics: chapter.topics.map((topic, topicIndex) => ({ ...topic, topicId: null, sequenceNo: topicIndex + 1 })) }))];
}
export function extractionModeLabel(mode) {
  return ({ Text: "Extracted from Text PDF", Ocr: "Extracted via OCR", Mixed: "Extracted using Text and OCR" })[mode] || "Extracted syllabus structure";
}
export async function runSyllabusExtraction(file, extractionService, setState) {
  setState({ status: "loading", chapters: [], error: "", warnings: [], extractionMode: "", pageCount: null });
  try {
    const result = normalizeExtractedSyllabus(await extractionService(file));
    setState({ status: "success", ...result, error: "" });
    return result;
  } catch (err) {
    const status = err?.response?.status;
    const error = err?.response?.data?.message
      || (status === 401 ? "Your session may have expired. Sign in again and retry extraction."
        : status === 403 ? "You do not have permission to extract this syllabus PDF."
          : status === 415 ? "Unsupported file type. Select a PDF file."
            : ["ECONNABORTED", "ETIMEDOUT"].includes(err?.code) ? "PDF extraction timed out. Check your connection and retry."
              : !err?.response && (err?.code === "ERR_NETWORK" || err?.message === "Network Error") ? "Could not reach the extraction service. Check your connection and retry."
                : message(err) || "Failed to extract chapters from PDF.");
    setState({ status: "error", chapters: [], error, warnings: [], extractionMode: "", pageCount: null });
    return null;
  }
}
async function requestSyllabusPdfExtraction(file) { return syllabusApi.extractFromPdf(file); }
function Workspace({ scope, names }) {
  const [params, setParams] = useSearchParams(); const tab = tabs.some(([key]) => key === params.get("tab")) ? params.get("tab") : "overview";
  const [filters, setFilters] = useState(blank); const [search, setSearch] = useState(""); const [searchTerm, setSearchTerm] = useState(""); const [page, setPage] = useState(1); const [sectionPage, setSectionPage] = useState(1); const [delayPage, setDelayPage] = useState(1);
  const [loaded, setLoaded] = useState(null); const [loadError, setLoadError] = useState(""); const [loading, setLoading] = useState(false); const [revision, setRevision] = useState(0); const request = useRef(0); const inFlight = useRef(false); const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null); const [planForm, setPlanForm] = useState(null); const [tracking, setTracking] = useState(null); const [view, setView] = useState(null); const [error, setError] = useState(""); const [toast, setToast] = useState("");
  const [extraction, setExtraction] = useState({ status: "idle", chapters: [], error: "" });
  const extractionStructureLocked = Boolean(form?.syllabusId) && form?.isStructureLocked !== false;
  const lookup = useLookups(scope, filters, revision); const modalLookup = useLookups(scope, form || planForm || {}, revision, Boolean(form || planForm));
  useReconcileSelections(filters, setFilters, lookup, tab !== "setup", tab !== "overview");
  useReconcileSelections(form, setForm, modalLookup, false, Boolean(form));
  useReconcileSelections(planForm, setPlanForm, modalLookup, true, Boolean(planForm));
  useEffect(() => { const timer = setTimeout(() => setSearchTerm(search), 300); return () => clearTimeout(timer); }, [search]);
  const filterProgramValid = (lookup.data.programs || []).some((row) => String(row.id) === String(filters.programId));
  const filterSubjectValid = filterProgramValid && (lookup.data.subjects || []).some((row) => String(row.id) === String(filters.subjectId));
  const query = JSON.stringify(clean({ ...scope, ...Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, key === "programId" && !filterProgramValid ? null : ["subjectId", "sectionId", "facultyStaffId"].includes(key) && !filterSubjectValid ? null : key.endsWith("Id") ? id(value) : value])), pageNumber: page, pageSize: 5, ...(tab === "setup" ? { search: searchTerm } : {}) }));
  const requestQuery = tab === "overview" ? JSON.stringify({ ...scope, sectionPage, sectionPageSize: 5, delayedPage: delayPage, delayedPageSize: 5 }) : query;
  const dataKey = tab + ":" + requestQuery;
  const data = loaded?.key === dataKey ? loaded.value : null;
  useEffect(() => {
    const controller = new AbortController(); const sequence = ++request.current; setLoading(true); setLoadError("");
    const requestParams = JSON.parse(requestQuery);
    const operation = tab === "overview" ? syllabusApi.overview(requestParams, controller.signal) : (tab === "setup" ? syllabusApi.list : tab === "teaching-plan" ? syllabusApi.plans : syllabusApi.progress)(requestParams, controller.signal);
    operation.then((result) => { if (controller.signal.aborted || sequence !== request.current) return; const paged = tab === "setup" ? result : tab === "teaching-plan" ? result?.plans : tab === "progress" ? result?.items : null; if (paged && requestParams.pageNumber > Math.max(1, paged.totalPages || 1)) setPage(Math.max(1, paged.totalPages || 1)); else setLoaded({ key: dataKey, value: result }); }).catch((err) => { if (!controller.signal.aborted && sequence === request.current && err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") setLoadError(message(err)); }).finally(() => { if (!controller.signal.aborted && sequence === request.current) setLoading(false); });
    return () => { controller.abort(); request.current += 1; };
  }, [tab, requestQuery, dataKey, revision]);
  const run = async (operation, success, close) => { if (inFlight.current) return; inFlight.current = true; setBusy(true); setError(""); try { await operation(); close?.(); setRevision((v) => v + 1); setToast(success); } catch (err) { setError(message(err)); setToast(message(err)); } finally { inFlight.current = false; setBusy(false); } };
  const open = async (type, recordId, edit = false) => { if (inFlight.current) return; inFlight.current = true; setBusy(true); setError(""); try { const row = await (type === "syllabus" ? syllabusApi.details(recordId) : syllabusApi.plan(recordId)); if (type === "syllabus" && edit) { setExtraction({ status: "idle", chapters: [], error: "" }); setForm({ ...row, chapters: ordered(row.chapters).map((c) => ({ ...c, topics: ordered(c.topics) })), pdf: null }); } else if (type === "plan" && edit) setPlanForm({ ...row, plannedStartDate: date(row.plannedStartDate), plannedCompletionDate: date(row.plannedCompletionDate) }); else if (type === "progress") setTracking({ ...row, topics: ordered(row.topics), completedTopicIds: (row.topics || []).filter((t) => t.isCompleted).map((t) => t.topicId), actualPeriods: row.actualPeriods ?? "", actualCompletionDate: date(row.actualCompletionDate), teachingRemarks: row.teachingRemarks || "" }); else setView({ type, row }); } catch (err) { setToast(message(err)); } finally { inFlight.current = false; setBusy(false); } };
  const saveSyllabus = async (publish) => {
    if (form.savedWithoutId) return setError("The syllabus was saved but its ID was not returned. Close this form and refresh the list before making changes.");
    if (!form.title?.trim() || !["academicLevelId", "groupId", "programId", "subjectId"].every((key) => id(form[key])) || !form.chapters.length || form.chapters.some((c) => !c.chapterName?.trim() || c.estimatedPeriods === "" || Number(c.estimatedPeriods) < 0 || c.topics.some((t) => !t.topicName?.trim()))) return setError("Complete the academic fields, title, chapters, periods and topic names.");
    if (!form.savedId && (modalLookup.error || fields.slice(0, 4).some(([key, , collection]) => !(modalLookup.data[collection] || []).some((row) => String(row.id) === String(form[key]))))) return setError("The selected academic options could not be verified for this context. Wait for the mappings to load or select valid options.");
    if (form.pdf && validateSyllabusPdf(form.pdf)) return setError(validateSyllabusPdf(form.pdf));
    const payload = { ...scope, ...Object.fromEntries(["academicLevelId", "groupId", "programId", "subjectId"].map((key) => [key, id(form[key])])), title: form.title, version: form.version || "", description: form.description || "", textbookReference: form.textbookReference || "", status: publish ? "Published" : "Draft", chapters: form.chapters.map((c, index) => ({ chapterId: c.chapterId || null, chapterName: c.chapterName, description: c.description || "", estimatedPeriods: Number(c.estimatedPeriods), sequenceNo: index + 1, topics: c.topics.map((t, n) => ({ topicId: t.topicId || null, topicName: t.topicName, description: t.description || "", sequenceNo: n + 1 })) })) };
    if (inFlight.current) return; inFlight.current = true; setBusy(true); setError(""); let savedId = form.savedId || form.syllabusId;
    try {
      if (!form.savedId) { const saved = savedId ? await syllabusApi.update(savedId, payload) : await syllabusApi.create(payload); savedId = savedId || saved?.syllabusId; if (!savedId) { setForm((f) => ({ ...f, savedWithoutId: true })); setRevision((v) => v + 1); throw new Error("Syllabus saved, but the server did not return its ID. Close this form and refresh the list before making changes."); } setForm((f) => ({ ...f, savedId })); }
      if (form.pdf) { try { await syllabusApi.uploadPdf(savedId, form.pdf); } catch (err) { setError("Syllabus saved successfully, but PDF upload failed. Please retry the PDF upload. " + message(err)); setRevision((v) => v + 1); return; } }
      else if (form.removePdf) { try { await syllabusApi.removePdf(savedId); } catch (err) { setError("Syllabus saved, but PDF removal failed. " + message(err)); setRevision((v) => v + 1); return; } }
      setForm(null); setRevision((v) => v + 1); setToast("Syllabus saved successfully. Refreshing the list.");
    } catch (err) { setError(message(err)); } finally { inFlight.current = false; setBusy(false); }
  };
  const savePlan = () => {
    if (!["syllabusId", "chapterId", "sectionId", "facultyStaffId"].every((key) => id(planForm[key])) || !planForm.plannedStartDate || !planForm.plannedCompletionDate || planForm.estimatedPeriods === "" || Number(planForm.estimatedPeriods) < 0) return setError("Complete all required teaching plan fields.");
    if (modalLookup.error || fields.some(([key, , collection]) => !(modalLookup.data[collection] || []).some((row) => String(row.id) === String(planForm[key]))) || !(modalLookup.data.faculty || []).some((row) => String(row.staffId) === String(planForm.facultyStaffId))) return setError("The selected academic options could not be verified for this context. Wait for the mappings to load or select valid options.");
    if (!planForm.teachingPlanId && (!(modalLookup.data.publishedSyllabi || []).some((row) => String(row.syllabusId) === String(planForm.syllabusId)) || !(selectedSyllabus?.chapters || []).some((row) => String(row.chapterId) === String(planForm.chapterId)))) return setError("Select an applicable published syllabus and chapter.");
    if (planForm.plannedCompletionDate < planForm.plannedStartDate) return setError("The completion date cannot be earlier than the start date.");
    const payload = { ...Object.fromEntries(["syllabusId", "chapterId", "sectionId", "facultyStaffId"].map((key) => [key, id(planForm[key])])), plannedStartDate: planForm.plannedStartDate, plannedCompletionDate: planForm.plannedCompletionDate, estimatedPeriods: Number(planForm.estimatedPeriods), remarks: planForm.remarks || "" };
    run(() => planForm.teachingPlanId ? syllabusApi.updatePlan(planForm.teachingPlanId, payload) : syllabusApi.createPlan(payload), "Teaching plan saved. Refreshing the list.", () => setPlanForm(null));
  };
  const saveProgress = () => {
    if (tracking.actualPeriods !== "" && (!Number.isFinite(Number(tracking.actualPeriods)) || Number(tracking.actualPeriods) < 0)) return setError("Enter valid actual periods.");
    const payload = { completedTopicIds: tracking.completedTopicIds, chapterCompleted: Boolean(tracking.chapterCompleted), actualPeriods: tracking.actualPeriods === "" ? null : Number(tracking.actualPeriods), actualCompletionDate: tracking.actualCompletionDate || null, teachingRemarks: tracking.teachingRemarks || "" };
    run(() => syllabusApi.updateProgress(tracking.teachingPlanId, payload), "Teaching progress updated. Refreshing the list.", () => setTracking(null));
  };
  const selectPdf = (file) => {
    if (!file) return;
    const validation = validateSyllabusPdf(file);
    if (validation) { setError(validation); return; }
    setError("");
    setExtraction({ status: "idle", chapters: [], error: "" });
    setForm((old) => withSelectedSyllabusPdf(old, file));
  };
  const removeSelectedPdf = () => {
    setForm((old) => withoutSelectedSyllabusPdf(old));
    setExtraction({ status: "idle", chapters: [], error: "" });
  };
  const extractPdf = async () => {
    if (!form?.pdf || busy || inFlight.current || extraction.status === "loading") return;
    const validation = validateSyllabusPdf(form.pdf);
    if (validation) { setError(validation); return; }
    setError("");
    inFlight.current = true; setBusy(true);
    try { await runSyllabusExtraction(form.pdf, requestSyllabusPdfExtraction, setExtraction); }
    finally { inFlight.current = false; setBusy(false); }
  };
  const handleApplyExtraction = (mode) => {
    if (!extraction.chapters.length || form?.savedId || extractionStructureLocked) return;
    setForm((old) => ({ ...old, chapters: mode === "append" ? appendExtractedSyllabus(old.chapters, extraction.chapters) : applySyllabusReview(extraction.chapters) }));
    setExtraction({ status: "idle", chapters: [], error: "", warnings: [], extractionMode: "", pageCount: null });
    setToast(mode === "append" ? "Extracted chapters appended to the existing syllabus draft." : "Reviewed chapters and topics added to the syllabus form. Complete estimated periods before saving.");
  };
  const updateReviewChapter = (index, update) => setExtraction((old) => ({ ...old, chapters: updateSyllabusReviewChapter(old.chapters, index, update) }));
  const updateReviewTopic = (chapterIndex, topicIndex, update) => setExtraction((old) => ({ ...old, chapters: updateSyllabusReviewTopic(old.chapters, chapterIndex, topicIndex, update) }));
  const moveReviewChapter = (fromIndex, toIndex) => setExtraction((old) => ({ ...old, chapters: moveSyllabusItem(old.chapters, fromIndex, toIndex) }));
  const moveReviewTopic = (chapterIndex, fromIndex, toIndex) => updateReviewChapter(chapterIndex, (chapter) => ({ ...chapter, topics: moveSyllabusItem(chapter.topics, fromIndex, toIndex) }));
  const pdfAction = async (row, preview) => { let url; try { const blob = await syllabusApi.downloadPdf(row.syllabusId); url = URL.createObjectURL(blob); if (preview) { if (!window.open(url, "_blank")) throw new Error("Allow pop-ups to preview the PDF."); } else { const link = document.createElement("a"); link.href = url; link.download = row.pdfFileName || "syllabus.pdf"; link.click(); } } catch (err) { setToast(message(err)); } finally { if (url) setTimeout(() => URL.revokeObjectURL(url), 60000); } };
  const switchTab = (next) => { setParams((old) => { const copy = new URLSearchParams(old); copy.set("tab", next); return copy; }); setPage(1); setFilters(blank()); setSearch(""); setSearchTerm(""); };
  const action = (row, type) => <div className="cms-syllabus-actions"><button title="View" disabled={busy} onClick={() => open(type, type === "syllabus" ? row.syllabusId : row.teachingPlanId)}><Eye size={15} /></button><button title="Edit" disabled={busy} onClick={() => open(type, type === "syllabus" ? row.syllabusId : row.teachingPlanId, true)}><Pencil size={15} /></button>{type === "syllabus" && <><button title="Duplicate" disabled={busy} onClick={() => run(() => syllabusApi.duplicate(row.syllabusId), "Syllabus duplicated. Refreshing the list.")}><Copy size={15} /></button>{row.status === "Draft" && <button title="Publish" disabled={busy} onClick={() => run(() => syllabusApi.publish(row.syllabusId), "Syllabus published. Refreshing the list.")}><CheckCircle size={15} /></button>}<button title="Change status" disabled={busy} onClick={() => run(() => syllabusApi.changeStatus(row.syllabusId, row.status === "Inactive" ? "Draft" : "Inactive"), "Syllabus status updated. Refreshing the list.")}>{row.status === "Inactive" ? "Activate" : "Deactivate"}</button></>}<button title="Delete" disabled={busy} onClick={() => { if (window.confirm("Delete this record?")) run(() => type === "syllabus" ? syllabusApi.delete(row.syllabusId) : syllabusApi.deletePlan(row.teachingPlanId), "Deleted. Refreshing the list."); }}><Trash2 size={15} /></button></div>;
  const k = data?.kpis || {};
  const selectedSyllabus = (modalLookup.data.publishedSyllabi || []).find((s) => String(s.syllabusId) === String(planForm?.syllabusId));
  const chapterUpdate = (index, fn) => setForm((old) => ({ ...old, chapters: old.chapters.map((c, i) => i === index ? fn(c) : c) }));
  return <><div className="cms-fee-tabs" role="tablist" aria-label="Syllabus Management">{tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={"cms-fee-tab " + (tab === key ? "is-active" : "")} onClick={() => switchTab(key)}>{label}</button>)}</div><div className="cms-syllabus-stack">
    {loading && <p>Loading syllabus data...</p>}{loadError && <p className="cms-alert cms-alert-error" role="alert">Could not refresh syllabus data: {loadError}</p>}
    {tab === "overview" && data && <><Cards items={[["Total Subjects", k.totalSubjects], ["Total Chapters", k.totalChapters], ["Completed Planned Chapters", k.completedPlannedChapters], ["Pending Planned Chapters", k.pendingPlannedChapters], ["Overall Syllabus Completion", (k.overallSyllabusCompletionPercentage ?? 0) + "%"], ["Delayed Teaching Plans", k.delayedTeachingPlans]]} /><div className="cms-card cms-card-body"><h2>Subject-wise Syllabus Completion</h2><div className="cms-syllabus-subjects">{(data.subjectCompletion || []).map((s) => <div key={s.subjectId}><strong>{s.subjectName}</strong><span>{s.completedChapters} / {s.totalPlannedChapters} chapters</span><Bar value={s.completionPercentage} /></div>)}</div></div><div className="cms-card cms-card-body"><h2>Section-wise Progress</h2><Table page={sectionPage} setPage={setSectionPage} result={data.sectionProgress} columns={[{ label: "Academic Level", key: "academicLevelName" }, { label: "Group", key: "groupName" }, { label: "Program", key: "programName" }, { label: "Section", key: "sectionName" }, { label: "Subject", key: "subjectName" }, { label: "Faculty", key: "facultyName" }, { label: "Total Chapters", key: "totalChapters" }, { label: "Completed", key: "completedChapters" }, { label: "Progress", render: (r) => <Bar value={r.progressPercentage} /> }, { label: "Status", key: "status" }]} /></div><div className="cms-card cms-card-body"><h2>Delayed Teaching Plans</h2><Table page={delayPage} setPage={setDelayPage} result={data.delayedPlans} columns={[...planColumns.filter((c) => ["Subject", "Chapter", "Section", "Faculty", "Planned Completion", "Progress", "Status"].includes(c.label)), { label: "Days Overdue", key: "daysOverdue" }]} /></div></>}
    {tab !== "overview" && <div className="cms-card"><div className="cms-card-head"><h2>{tabs.find(([key]) => key === tab)?.[1]}</h2>{tab === "setup" && <button className="cms-btn cms-btn-primary" onClick={() => { setError(""); setExtraction({ status: "idle", chapters: [], error: "" }); setForm(newSyllabus()); }}><Plus size={15} /> Add Syllabus</button>}{tab === "teaching-plan" && <button className="cms-btn cms-btn-primary" onClick={() => { setError(""); setPlanForm({ ...blank(), syllabusId: "", chapterId: "", plannedStartDate: "", plannedCompletionDate: "", estimatedPeriods: "", remarks: "" }); }}><Plus size={15} /> Add Teaching Plan</button>}</div><div className="cms-card-body">{tab === "setup" && <label className="cms-field cms-syllabus-search">Search<input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search syllabus or subject" /></label>}{lookup.error && <p className="cms-alert cms-alert-error">{lookup.error}</p>}<Filters values={filters} setValues={(fn) => { setFilters(fn); setPage(1); }} lookup={lookup.data} plan={tab !== "setup"} filter />
      {data && tab === "setup" && <Table page={page} setPage={setPage} result={data} columns={[{ label: "Subject", key: "subjectName" }, { label: "Academic Level", key: "academicLevelName" }, { label: "Group", key: "groupName" }, { label: "Program", key: "programName" }, { label: "Version", key: "version" }, { label: "Chapters", key: "chapterCount" }, { label: "Topics", key: "topicCount" }, { label: "Periods", key: "totalEstimatedPeriods" }, { label: "Last Updated", key: "lastUpdated" }, { label: "Status", key: "status" }, { label: "Actions", render: (r) => action(r, "syllabus") }]} />}
      {data && tab === "teaching-plan" && <><Cards items={[["Total Teaching Plans", k.totalTeachingPlans], ["Not Started", k.notStartedCount], ["In Progress", k.inProgressCount], ["Completed", k.completedCount], ["Delayed", k.delayedCount]]} /><Table page={page} setPage={setPage} result={data.plans} columns={[...planColumns, { label: "Actions", render: (r) => action(r, "plan") }]} /></>}
      {data && tab === "progress" && <><Cards items={[["Total Planned Chapters", k.totalPlannedChapters], ["Completed", k.completedCount], ["In Progress", k.inProgressCount], ["Not Started", k.notStartedCount], ["Overall Completion", (k.overallCompletionPercentage ?? 0) + "%"]]} /><Table page={page} setPage={setPage} result={data.items} columns={[{ label: "No.", key: "chapterSequenceNo" }, { label: "Chapter", key: "chapterName" }, { label: "Subject", key: "subjectName" }, { label: "Section", key: "sectionName" }, { label: "Faculty", key: "facultyName" }, { label: "Topics", key: "topicCount" }, { label: "Completed", key: "completedTopicCount" }, { label: "Planned", key: "plannedCompletionDate" }, { label: "Actual", key: "actualCompletionDate" }, { label: "Progress", render: (r) => <Bar value={r.progressPercentage} /> }, { label: "Status", render: (r) => r.displayStatus || r.status }, { label: "Actions", render: (r) => <button className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => open("progress", r.teachingPlanId)}>Update Progress</button> }]} /></>}
    </div></div>}
  </div>
  {view && <Modal title={view.type === "syllabus" ? "Syllabus Details" : "Teaching Plan"} onClose={() => setView(null)}>{view.type === "syllabus" ? <><h3>{view.row.title}</h3><p>{names.campus} · {names.board} · {names.year}</p><p>{view.row.academicLevelName} · {view.row.groupName} · {view.row.programName} · {view.row.subjectName}</p><p>{view.row.version} · {view.row.status}</p><p>{view.row.description}</p><p>Reference: {view.row.textbookReference || "—"}</p>{ordered(view.row.chapters).map((c) => <details key={c.chapterId}><summary>{c.chapterName} · {c.estimatedPeriods} periods</summary><p>{c.description}</p><ol>{ordered(c.topics).map((t) => <li key={t.topicId}>{t.topicName} {t.description}</li>)}</ol></details>)}{view.row.hasPdf && <p>{view.row.pdfFileName} <button className="cms-btn cms-btn-ghost" onClick={() => pdfAction(view.row, true)}>Preview</button><button className="cms-btn cms-btn-ghost" onClick={() => pdfAction(view.row, false)}>Download</button></p>}</> : <><p>{view.row.subjectName} · {view.row.chapterName} · {view.row.sectionName} · {view.row.facultyName}</p><p>{date(view.row.plannedStartDate)} to {date(view.row.plannedCompletionDate)} · {view.row.estimatedPeriods} periods</p><Bar value={view.row.progressPercentage} /><p>{view.row.remarks}</p></>}</Modal>}
  {form && <Modal title={form.syllabusId ? "Edit Syllabus" : "Add Syllabus"} className="cms-syllabus-modal" onClose={() => !busy && setForm(null)} footer={<><button className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => setForm(null)}>Cancel</button><button className="cms-btn cms-btn-outline" disabled={busy} onClick={() => saveSyllabus(false)}>{form.savedId ? "Retry PDF" : "Save Draft"}</button>{!form.savedId && <button className="cms-btn cms-btn-primary" disabled={busy} onClick={() => saveSyllabus(true)}>Publish Syllabus</button>}</>}>
    {error && <p className="cms-alert cms-alert-error" role="alert">{error}</p>}{modalLookup.error && <p className="cms-alert cms-alert-error">{modalLookup.error}</p>}{form.isStructureLocked && <p className="cms-alert">This syllabus is linked to teaching plans. Duplicate it to revise its structure.</p>}
    <h3>Academic Information</h3><div className="cms-syllabus-grid"><label className="cms-field">Campus<input readOnly value={names.campus} /></label><label className="cms-field">Board<input readOnly value={names.board} /></label><label className="cms-field">Academic Year<input readOnly value={names.year} /></label></div><Filters values={form} setValues={setForm} lookup={modalLookup.data} locked={form.isStructureLocked || Boolean(form.savedId)} />
    <h3>Syllabus Information</h3><div className="cms-syllabus-grid">{[["title", "Syllabus Title"], ["version", "Version / Board Reference"], ["description", "Description"], ["textbookReference", "Textbook / Reference Material"]].map(([key, label]) => <label className="cms-field" key={key}>{label}<input disabled={Boolean(form.savedId)} value={form[key] || ""} onChange={(e) => setForm((old) => ({ ...old, [key]: e.target.value }))} /></label>)}</div>
    <h3>Chapters and Topics</h3>{form.chapters.map((c, index) => <details key={c.chapterId || "new-" + index}><summary>Chapter {index + 1}: {c.chapterName || "New chapter"}</summary><div className="cms-syllabus-grid">{[["chapterName", "Chapter / Unit Name", "text"], ["description", "Description", "text"], ["estimatedPeriods", "Estimated Periods", "number"]].map(([key, label, type]) => <label className="cms-field" key={key}>{label}<input type={type} min={type === "number" ? 0 : undefined} disabled={Boolean(form.savedId)} value={c[key] ?? ""} onChange={(e) => chapterUpdate(index, (old) => ({ ...old, [key]: e.target.value }))} /></label>)}</div>{c.topics.map((topic, n) => <div className="cms-syllabus-topic" key={topic.topicId || "new-" + n}>{[["topicName", "Topic " + (n + 1)], ["description", "Description"]].map(([key, label]) => <label className="cms-field" key={key}>{label}<input disabled={Boolean(form.savedId)} value={topic[key] || ""} onChange={(e) => chapterUpdate(index, (old) => ({ ...old, topics: old.topics.map((t, i) => i === n ? { ...t, [key]: e.target.value } : t) }))} /></label>)}<button className="cms-btn cms-btn-ghost" disabled={form.isStructureLocked || Boolean(form.savedId)} onClick={() => chapterUpdate(index, (old) => ({ ...old, topics: old.topics.filter((_, i) => i !== n) }))}>Remove Topic</button></div>)}<button className="cms-btn cms-btn-ghost" disabled={form.isStructureLocked || Boolean(form.savedId)} onClick={() => chapterUpdate(index, (old) => ({ ...old, topics: [...old.topics, { topicId: null, topicName: "", description: "" }] }))}>Add Topic</button><button className="cms-btn cms-btn-ghost" disabled={form.isStructureLocked || Boolean(form.savedId)} onClick={() => { if (window.confirm("Remove this chapter?")) setForm((old) => ({ ...old, chapters: old.chapters.filter((_, i) => i !== index) })); }}>Remove Chapter</button></details>)}<button className="cms-btn cms-btn-outline" disabled={form.isStructureLocked || Boolean(form.savedId)} onClick={() => setForm((old) => ({ ...old, chapters: [...old.chapters, newChapter()] }))}><Plus size={14} /> Add Chapter</button><h3>Syllabus Summary</h3><p>{form.chapters.length} chapters · {form.chapters.reduce((n, c) => n + c.topics.length, 0)} topics · {form.chapters.reduce((n, c) => n + (Number(c.estimatedPeriods) || 0), 0)} periods</p>
    <h3>Official Syllabus PDF</h3>
    <label className="cms-field">{form.pdf ? "Replace PDF" : form.hasPdf && !form.removePdf ? "Replace existing PDF" : "Select a PDF"}<input type="file" accept="application/pdf,.pdf" disabled={busy || extraction.status === "loading"} onClick={(e) => { e.currentTarget.value = ""; }} onChange={(e) => { selectPdf(e.target.files?.[0]); e.target.value = ""; }} /></label>
    {form.pdf && <small className="cms-syllabus-upload-note">The selected PDF is uploaded when you save this syllabus.</small>}
    {form.pdf && <div className="cms-syllabus-pdf-file"><FileText size={17} /><span><strong>{form.pdf.name}</strong><small>{formatSyllabusFileSize(form.pdf.size)}</small></span><button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={removeSelectedPdf} aria-label="Remove selected PDF" title="Remove selected PDF"><X size={15} /> Remove</button></div>}
    {!form.pdf && form.hasPdf && !form.removePdf && <div className="cms-syllabus-pdf-file"><FileText size={17} /><span><strong>{form.pdfFileName || "Existing syllabus PDF"}</strong><small>Previously uploaded file</small></span><button type="button" className="cms-btn cms-btn-ghost" onClick={() => pdfAction(form, true)}>Preview</button><button type="button" className="cms-btn cms-btn-ghost" onClick={() => pdfAction(form, false)}>Download</button><button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => { if (window.confirm("Remove this PDF after saving?")) removeSelectedPdf(); }}>Remove</button></div>}
    {form.removePdf && <p className="cms-alert">The existing PDF will be removed after you save.</p>}
    <div className="cms-syllabus-extraction">
      <button type="button" className="cms-btn cms-btn-outline" disabled={!form.pdf || busy || extraction.status === "loading" || Boolean(form.savedId) || extractionStructureLocked} onClick={extractPdf}><FileText size={15} /> Extract Chapters &amp; Topics</button>
      {!form.pdf && <small>Select a valid PDF to start the extraction workflow.</small>}
      {form.syllabusId && form.isStructureLocked === true && <p className="cms-alert">Chapters and topics cannot be replaced because teaching plans already exist. Use Duplicate to create a syllabus with a modified structure.</p>}
      {form.syllabusId && form.isStructureLocked !== true && form.isStructureLocked !== false && <p className="cms-alert">The chapter and topic lock status could not be verified, so extraction is disabled. Refresh the syllabus or use Duplicate to create a modified structure.</p>}
      {extraction.status === "loading" && <p role="status" aria-live="polite"><RefreshCw size={15} className="cms-syllabus-spin" /> Processing syllabus PDF…</p>}
      {extraction.status === "error" && <div className="cms-alert cms-alert-error" role="alert"><span>{extraction.error}</span><button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={extractPdf}><RefreshCw size={14} /> Retry extraction</button></div>}
      {extraction.status === "success" && <section className="cms-syllabus-review" aria-label="Review extracted chapters and topics">
        <div className="cms-syllabus-review-head"><div><h4>Review extracted content</h4><p>{extractionModeLabel(extraction.extractionMode)}{["Ocr", "Mixed"].includes(extraction.extractionMode) && extraction.pageCount != null ? ` · ${extraction.pageCount} pages` : ""} · {extraction.chapters.length} chapters · {extraction.chapters.reduce((total, chapter) => total + chapter.topics.length, 0)} topics</p></div><button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => setExtraction({ status: "idle", chapters: [], error: "", warnings: [], extractionMode: "", pageCount: null })}>Discard review</button></div>
        {extraction.warnings.length > 0 && <div className="cms-alert" role="status"><strong>Extraction notes</strong><ul>{extraction.warnings.map((warning, index) => <li key={`warning-${index}`}>{warning}</li>)}</ul></div>}
        {["Ocr", "Mixed"].includes(extraction.extractionMode) && <p className="cms-alert" role="status">Please verify the extracted OCR content before saving.</p>}
        {!extraction.chapters.length ? <p className="cms-syllabus-review-empty">No chapters were returned. Retry extraction or continue with manual chapter entry.</p> : extraction.chapters.map((chapter, chapterIndex) => <article className="cms-syllabus-review-chapter" key={`review-chapter-${chapterIndex}`}>
          <div className="cms-syllabus-review-row"><label className="cms-field">Chapter {chapterIndex + 1}<input value={chapter.chapterName} disabled={Boolean(form.savedId) || Boolean(form.isStructureLocked)} onChange={(e) => updateReviewChapter(chapterIndex, (old) => ({ ...old, chapterName: e.target.value }))} /></label><div className="cms-syllabus-review-actions"><button type="button" className="cms-btn cms-btn-ghost" title="Move chapter up" aria-label={`Move chapter ${chapterIndex + 1} up`} disabled={chapterIndex === 0 || busy} onClick={() => moveReviewChapter(chapterIndex, chapterIndex - 1)}><ArrowUp size={15} /></button><button type="button" className="cms-btn cms-btn-ghost" title="Move chapter down" aria-label={`Move chapter ${chapterIndex + 1} down`} disabled={chapterIndex === extraction.chapters.length - 1 || busy} onClick={() => moveReviewChapter(chapterIndex, chapterIndex + 1)}><ArrowDown size={15} /></button><button type="button" className="cms-btn cms-btn-ghost" disabled={busy || Boolean(form.savedId) || Boolean(form.isStructureLocked)} onClick={() => setExtraction((old) => ({ ...old, chapters: removeSyllabusReviewChapter(old.chapters, chapterIndex) }))}>Delete Chapter</button></div></div>
          <div className="cms-syllabus-review-topics"><strong>Topics ({chapter.topics.length})</strong>{!chapter.topics.length && <p className="cms-syllabus-review-empty">No topics in this chapter.</p>}{chapter.topics.map((topic, topicIndex) => <div className="cms-syllabus-review-row" key={`review-topic-${chapterIndex}-${topicIndex}`}><label className="cms-field">Topic {topicIndex + 1}<input value={topic.topicName} disabled={Boolean(form.savedId) || Boolean(form.isStructureLocked)} onChange={(e) => updateReviewTopic(chapterIndex, topicIndex, (old) => ({ ...old, topicName: e.target.value }))} /></label><div className="cms-syllabus-review-actions"><button type="button" className="cms-btn cms-btn-ghost" title="Move topic up" aria-label={`Move topic ${topicIndex + 1} up`} disabled={topicIndex === 0 || busy} onClick={() => moveReviewTopic(chapterIndex, topicIndex, topicIndex - 1)}><ArrowUp size={15} /></button><button type="button" className="cms-btn cms-btn-ghost" title="Move topic down" aria-label={`Move topic ${topicIndex + 1} down`} disabled={topicIndex === chapter.topics.length - 1 || busy} onClick={() => moveReviewTopic(chapterIndex, topicIndex, topicIndex + 1)}><ArrowDown size={15} /></button><button type="button" className="cms-btn cms-btn-ghost" disabled={busy || Boolean(form.savedId) || Boolean(form.isStructureLocked)} onClick={() => setExtraction((old) => ({ ...old, chapters: removeSyllabusReviewTopic(old.chapters, chapterIndex, topicIndex) }))}>Delete Topic</button></div></div>)}<button type="button" className="cms-btn cms-btn-ghost" disabled={busy || Boolean(form.savedId) || Boolean(form.isStructureLocked)} onClick={() => setExtraction((old) => ({ ...old, chapters: addSyllabusReviewTopic(old.chapters, chapterIndex) }))}><Plus size={14} /> Add Topic</button></div>
        </article>)}
        <div className="cms-syllabus-review-footer"><button type="button" className="cms-btn cms-btn-outline" disabled={busy || Boolean(form.savedId) || extractionStructureLocked} onClick={() => setExtraction((old) => ({ ...old, chapters: addSyllabusReviewChapter(old.chapters) }))}><Plus size={14} /> Add Chapter</button>{hasSyllabusDraftContent(form.chapters) ? <><button type="button" className="cms-btn cms-btn-ghost" disabled={!extraction.chapters.length || busy || Boolean(form.savedId) || extractionStructureLocked} onClick={() => handleApplyExtraction("replace")}>Replace Existing Chapters</button><button type="button" className="cms-btn cms-btn-primary" disabled={!extraction.chapters.length || busy || Boolean(form.savedId) || extractionStructureLocked} onClick={() => handleApplyExtraction("append")}>Append Extracted Chapters</button></> : <button type="button" className="cms-btn cms-btn-primary" disabled={!extraction.chapters.length || busy || Boolean(form.savedId) || extractionStructureLocked} onClick={() => handleApplyExtraction("replace")}>Confirm &amp; Use Extracted Content</button>}</div>
      </section>}
    </div>
  </Modal>}
  {planForm && <Modal title="Teaching Plan" className="cms-syllabus-modal" onClose={() => !busy && setPlanForm(null)} footer={<><button className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => setPlanForm(null)}>Cancel</button><button className="cms-btn cms-btn-primary" disabled={busy} onClick={savePlan}>Save Plan</button></>}>
    {error && <p className="cms-alert cms-alert-error" role="alert">{error}</p>}{modalLookup.error && <p className="cms-alert cms-alert-error">{modalLookup.error}</p>}<p>Select a published syllabus, chapter, section and faculty.</p><Filters values={planForm} setValues={setPlanForm} lookup={modalLookup.data} plan locked={Boolean(planForm.teachingPlanId)} /><div className="cms-syllabus-grid">{["academicLevelId", "groupId", "programId", "subjectId"].every((key) => id(planForm[key])) && Array.isArray(modalLookup.data.publishedSyllabi) && !modalLookup.data.publishedSyllabi.length && !modalLookup.error && <p>No published syllabi are available for the selected academic context.</p>}<Select label="Published Syllabus" value={planForm.syllabusId} rows={modalLookup.data.publishedSyllabi || []} idKey="syllabusId" nameKey="title" disabled={Boolean(planForm.teachingPlanId)} onChange={(v) => setPlanForm((p) => ({ ...p, syllabusId: v, chapterId: "" }))} /><Select label="Chapter" value={planForm.chapterId} rows={selectedSyllabus?.chapters || []} idKey="chapterId" nameKey="chapterName" disabled={Boolean(planForm.teachingPlanId)} onChange={(v) => { const c = selectedSyllabus?.chapters?.find((row) => String(row.chapterId) === v); setPlanForm((p) => ({ ...p, chapterId: v, estimatedPeriods: c?.estimatedPeriods ?? "" })); }} />{[["plannedStartDate", "Planned Start Date", "date"], ["plannedCompletionDate", "Planned Completion Date", "date"], ["estimatedPeriods", "Estimated Periods", "number"], ["remarks", "Remarks", "text"]].map(([key, label, type]) => <label className="cms-field" key={key}>{label}<input type={type} min={type === "number" ? 0 : undefined} value={planForm[key] ?? ""} onChange={(e) => setPlanForm((old) => ({ ...old, [key]: e.target.value }))} /></label>)}</div>
  </Modal>}
  {tracking && <Modal title="Update Progress" className="cms-syllabus-modal" onClose={() => !busy && setTracking(null)} footer={<><button className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => setTracking(null)}>Cancel</button><button className="cms-btn cms-btn-primary" disabled={busy} onClick={saveProgress}>Save Progress</button></>}>
    {error && <p className="cms-alert cms-alert-error" role="alert">{error}</p>}<p><strong>{tracking.subjectName} · {tracking.chapterName}</strong><br />{tracking.sectionName} · {tracking.facultyName} · Planned {date(tracking.plannedCompletionDate)}</p>{tracking.topics.length ? tracking.topics.map((t) => <label className="cms-syllabus-check" key={t.topicId}><input type="checkbox" checked={tracking.completedTopicIds.includes(t.topicId)} onChange={(e) => setTracking((old) => ({ ...old, completedTopicIds: e.target.checked ? [...old.completedTopicIds, t.topicId] : old.completedTopicIds.filter((v) => v !== t.topicId) }))} /> {t.topicName}</label>) : <label className="cms-syllabus-check"><input type="checkbox" checked={Boolean(tracking.chapterCompleted)} onChange={(e) => setTracking((old) => ({ ...old, chapterCompleted: e.target.checked }))} /> Chapter completed</label>}<p>Completed topics: {tracking.completedTopicIds.length} / {tracking.topics.length}</p><Bar value={tracking.topics.length ? Math.round(tracking.completedTopicIds.length * 100 / tracking.topics.length) : tracking.chapterCompleted ? 100 : 0} /><div className="cms-syllabus-grid">{[["actualPeriods", "Actual Teaching Periods", "number"], ["actualCompletionDate", "Actual Completion Date", "date"], ["teachingRemarks", "Teaching Remarks", "text"]].map(([key, label, type]) => <label className="cms-field" key={key}>{label}<input type={type} value={tracking[key] ?? ""} onChange={(e) => setTracking((old) => ({ ...old, [key]: e.target.value }))} /></label>)}</div>
  </Modal>}
  <Toast message={toast} onClose={() => setToast("")} /></>;
}
export default function SyllabusManagementPage() {
  const { selectedCampus, selectedCampusId } = useCampusContext();
  const { selectedBoard, selectedBoardId, selectedAcademicYear, selectedAcademicYearId } = useAcademicContext();
  const campusId = id(selectedCampusId ?? selectedCampus?.campusId ?? selectedCampus?.id); const boardId = id(selectedBoardId); const academicYearId = id(selectedAcademicYearId);
  const scope = { campusId, boardId, academicYearId };
  const names = { campus: selectedCampus?.campusName || selectedCampus?.name || campusId, board: selectedBoard?.boardName || selectedBoard?.name || boardId, year: selectedAcademicYear?.name || selectedAcademicYear?.label || academicYearId };
  return <DashboardLayout title="Syllabus Management" subtitle="Manage academic syllabus, chapter planning and teaching progress." breadcrumb={["Administration"]}>{campusId && boardId && academicYearId ? <Workspace key={JSON.stringify(scope)} scope={scope} names={names} /> : <div className="cms-alert cms-alert-error">Select a campus, board and academic year in the navbar.</div>}</DashboardLayout>;
}
