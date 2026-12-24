import { Fragment, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Pencil, Eye, Trash2, Copy, CheckCircle, BookOpen, Clock, ListChecks, AlertTriangle, Layers, ArrowUp, ArrowDown, RefreshCw, FileText, X, ChevronDown, ChevronRight, UploadCloud } from "lucide-react";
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
function Select({ label, value, onChange, rows = [], idKey, nameKey, disabled, all }) {
  const present = rows.some((r) => String(r[idKey]) === String(value));
  return <label className="cms-field">{label}<select value={present ? value ?? "" : ""} disabled={disabled} onChange={(e) => onChange(e.target.value)}><option value="">{all ? "All " : "Select "}{label}</option>{rows.map((r) => <option key={r[idKey]} value={r[idKey]}>{r[nameKey]}{idKey === "staffId" && r.isAllocatedToSubject ? " · Subject allocated" : ""}{idKey === "staffId" && r.isAssignedToSectionTimetable ? " · Timetable assigned" : ""}</option>)}</select></label>;
}
function Bar({ value }) { return <div className="cms-syllabus-bar-wrap"><div className="cms-syllabus-bar"><span style={{ width: Math.max(0, Math.min(100, Number(value) || 0)) + "%" }} /></div><span>{value ?? 0}%</span></div>; }
function Cards({ items }) { const icons = [BookOpen, Layers, CheckCircle, Clock, ListChecks, AlertTriangle]; return <div className="cms-syllabus-stats">{items.map(([label, value], index) => { const Icon = icons[index % icons.length]; return <div className="cms-card cms-card-body" key={label}><Icon size={18} /><span>{label}</span><strong>{value ?? 0}</strong></div>; })}</div>; }
function Table({ columns, result, page, setPage }) {
  const rows = result?.items || []; const totalPages = Math.max(1, result?.totalPages || 1); const current = result?.pageNumber || page;
  return <><div className="cms-table-wrap"><table className="cms-table"><thead><tr>{columns.map((c) => <th key={c.label}>{c.label}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={row.teachingPlanId || row.syllabusId || i}>{columns.map((c) => <td key={c.label}>{c.render ? c.render(row) : row[c.key] ?? "—"}</td>)}</tr>)}{!rows.length && <tr><td colSpan={columns.length}>No matching records.</td></tr>}</tbody></table></div><div className="cms-syllabus-pagination"><button className="cms-btn cms-btn-ghost" disabled={current <= 1} onClick={() => setPage(current - 1)}>Previous</button><span>Page {current} of {totalPages}</span><button className="cms-btn cms-btn-ghost" disabled={current >= totalPages} onClick={() => setPage(current + 1)}>Next</button></div></>;
}
function TeachingPlanGroups({ result, page, setPage, renderActions }) {
  const [expandedSubjects, setExpandedSubjects] = useState(() => new Set());
  const rows = result?.items || [];
  const programs = new Map();
  rows.forEach((row) => {
    const programKey = String(row.programId ?? row.programName ?? "program");
    const subjectKey = String(row.subjectId ?? row.subjectName ?? "subject");
    if (!programs.has(programKey)) programs.set(programKey, { name: row.programName || "Program not specified", subjects: new Map() });
    const program = programs.get(programKey);
    if (!program.subjects.has(subjectKey)) program.subjects.set(subjectKey, { name: row.subjectName || "Subject not specified", rows: [] });
    program.subjects.get(subjectKey).rows.push(row);
  });
  const totalPages = Math.max(1, result?.totalPages || 1);
  const current = result?.pageNumber || page;
  const toggleSubject = (key) => setExpandedSubjects((currentSet) => {
    const next = new Set(currentSet);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  return <>
    <div className="cms-syllabus-plan-programs">
      {[...programs.entries()].map(([programKey, program]) => <section className="cms-syllabus-plan-program" key={programKey}>
        <header><Layers size={17} /><h3>{program.name}</h3><span>{program.subjects.size} {program.subjects.size === 1 ? "subject" : "subjects"}</span></header>
        {[...program.subjects.entries()].map(([subjectKey, subject]) => {
          const key = `${programKey}:${subjectKey}`;
          const expanded = expandedSubjects.has(key);
          return <article className="cms-syllabus-plan-subject" key={key}>
            <button type="button" className="cms-syllabus-plan-subject-toggle" aria-expanded={expanded} onClick={() => toggleSubject(key)}>
              {expanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
              <strong>{subject.name}</strong><span>{subject.rows.length} {subject.rows.length === 1 ? "chapter" : "chapters"}</span>
            </button>
            {expanded && <div className="cms-table-wrap"><table className="cms-table"><thead><tr>{["Chapter", "Section", "Faculty", "Planned Start", "Planned Completion", "Periods", "Progress", "Status", "Actions"].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>
              {subject.rows.map((row) => <tr key={row.teachingPlanId}><td>{row.chapterName || "—"}</td><td>{row.sectionName || "—"}</td><td>{row.facultyName || "—"}</td><td>{date(row.plannedStartDate)}</td><td>{date(row.plannedCompletionDate)}</td><td>{row.estimatedPeriods ?? "—"}</td><td><Bar value={row.progressPercentage} /></td><td>{row.displayStatus || row.status || "—"}</td><td>{renderActions(row)}</td></tr>)}
            </tbody></table></div>}
          </article>;
        })}
      </section>)}
      {!rows.length && <p className="cms-syllabus-plan-empty">No matching teaching plans.</p>}
    </div>
    <div className="cms-syllabus-pagination"><button className="cms-btn cms-btn-ghost" disabled={current <= 1} onClick={() => setPage(current - 1)}>Previous</button><span>Page {current} of {totalPages}</span><button className="cms-btn cms-btn-ghost" disabled={current >= totalPages} onClick={() => setPage(current + 1)}>Next</button></div>
  </>;
}
function ProgressTrackingGroups({ result, page, setPage, renderActions }) {
  const [expandedSubjects, setExpandedSubjects] = useState(() => new Set());
  const [expandedChapters, setExpandedChapters] = useState(() => new Set());
  const [topicCache, setTopicCache] = useState({});
  const [topicErrors, setTopicErrors] = useState({});
  const rows = result?.items || [];
  const programs = new Map();
  rows.forEach((row) => {
    const programKey = String(row.programId ?? row.programName ?? "program");
    const subjectKey = String(row.subjectId ?? row.subjectName ?? "subject");
    if (!programs.has(programKey)) programs.set(programKey, { name: row.programName || "Program not specified", subjects: new Map() });
    const program = programs.get(programKey);
    if (!program.subjects.has(subjectKey)) program.subjects.set(subjectKey, { name: row.subjectName || "Subject not specified", rows: [] });
    program.subjects.get(subjectKey).rows.push(row);
  });
  const totalPages = Math.max(1, result?.totalPages || 1);
  const current = result?.pageNumber || page;
  const toggle = (setter, key) => setter((previous) => {
    const next = new Set(previous);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const expandChapter = async (row, key) => {
    const willExpand = !expandedChapters.has(key);
    toggle(setExpandedChapters, key);
    const planId = row.teachingPlanId;
    if (!willExpand || topicCache[planId] || topicErrors[planId]) return;
    try {
      const plan = await syllabusApi.plan(planId);
      setTopicCache((previous) => ({ ...previous, [planId]: ordered(plan.topics) }));
    } catch (err) {
      setTopicErrors((previous) => ({ ...previous, [planId]: message(err) }));
    }
  };
  return <>
    <div className="cms-syllabus-plan-programs">
      {[...programs.entries()].map(([programKey, program]) => <section className="cms-syllabus-plan-program" key={programKey}>
        <header><Layers size={17} /><h3>{program.name}</h3><span>{program.subjects.size} {program.subjects.size === 1 ? "subject" : "subjects"}</span></header>
        {[...program.subjects.entries()].map(([subjectKey, subject]) => {
          const subjectGroupKey = `${programKey}:${subjectKey}`;
          const expanded = expandedSubjects.has(subjectGroupKey);
          return <article className="cms-syllabus-plan-subject" key={subjectGroupKey}>
            <button type="button" className="cms-syllabus-plan-subject-toggle" aria-expanded={expanded} onClick={() => toggle(setExpandedSubjects, subjectGroupKey)}>
              {expanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
              <strong>{subject.name}</strong><span>{subject.rows.length} {subject.rows.length === 1 ? "chapter" : "chapters"}</span>
            </button>
            {expanded && <div className="cms-table-wrap"><table className="cms-table"><thead><tr>{["Chapter", "Section", "Faculty", "Topics", "Completed", "Planned", "Actual", "Progress", "Status", "Actions"].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>
              {subject.rows.map((row) => {
                const chapterKey = `${subjectGroupKey}:${row.teachingPlanId}`;
                const chapterExpanded = expandedChapters.has(chapterKey);
                const topics = topicCache[row.teachingPlanId];
                return <Fragment key={chapterKey}>
                  <tr key={chapterKey}>
                    <td><button type="button" className="cms-syllabus-progress-chapter-toggle" aria-expanded={chapterExpanded} onClick={() => expandChapter(row, chapterKey)}>{chapterExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}{row.chapterName || "—"}</button></td>
                    <td>{row.sectionName || "—"}</td><td>{row.facultyName || "—"}</td><td>{row.topicCount ?? 0}</td><td>{row.completedTopicCount ?? 0}</td><td>{date(row.plannedCompletionDate)}</td><td>{date(row.actualCompletionDate) || "—"}</td><td><Bar value={row.progressPercentage} /></td><td>{row.displayStatus || row.status || "—"}</td><td>{renderActions(row)}</td>
                  </tr>
                  {chapterExpanded && <tr className="cms-syllabus-progress-topic-row" key={`${chapterKey}:topics`}><td colSpan={10}>
                    {topicErrors[row.teachingPlanId] ? <p className="cms-syllabus-plan-empty">Could not load topics: {topicErrors[row.teachingPlanId]}</p> : !topics ? <p className="cms-syllabus-plan-empty">Loading topics…</p> : topics.length ? <ol>{topics.map((topic) => <li key={topic.topicId}>{topic.topicName}{topic.isCompleted ? <span> · Completed</span> : null}</li>)}</ol> : <p className="cms-syllabus-plan-empty">No topics are configured for this chapter.</p>}
                  </td></tr>}
                </Fragment>;
              })}
            </tbody></table></div>}
          </article>;
        })}
      </section>)}
      {!rows.length && <p className="cms-syllabus-plan-empty">No matching progress records.</p>}
    </div>
    <div className="cms-syllabus-pagination"><button className="cms-btn cms-btn-ghost" disabled={current <= 1} onClick={() => setPage(current - 1)}>Previous</button><span>Page {current} of {totalPages}</span><button className="cms-btn cms-btn-ghost" disabled={current >= totalPages} onClick={() => setPage(current + 1)}>Next</button></div>
  </>;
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
  // Keep list filters focused on the academic scope; subject, section and faculty
  // remain visible in the results and are still selectable in the plan editor.
  const visibleFields = fields.slice(0, plan ? (filter ? 3 : 5) : 4);
  const updateField = (key, value) => setValues((old) => {
    const next = { ...old, [key]: value };
    const downstream = {
      academicLevelId: ["groupId", "programId", "subjectId", "sectionId", "facultyStaffId", "syllabusId", "chapterId"],
      groupId: ["programId", "subjectId", "sectionId", "facultyStaffId", "syllabusId", "chapterId"],
      programId: ["subjectId", "sectionId", "facultyStaffId", "syllabusId", "chapterId"],
      subjectId: ["sectionId", "facultyStaffId"],
      sectionId: ["facultyStaffId"],
    }[key] || [];
    downstream.forEach((dependentKey) => { next[dependentKey] = ""; });
    return next;
  });
  return <div className="cms-syllabus-grid">{visibleFields.map(([key, label, collection]) => <Select key={key} label={label} value={values[key]} rows={lookup[collection] || []} idKey="id" nameKey="name" all={filter} disabled={locked} onChange={(v) => updateField(key, v)} />)}{plan && !filter && <Select label="Faculty" value={values.facultyStaffId} rows={lookup.faculty || []} idKey="staffId" nameKey="fullName" onChange={(v) => updateField("facultyStaffId", v)} />}{filter && <label className="cms-field">Status<select value={values.status} onChange={(e) => updateField("status", e.target.value)}><option value="">All Status</option>{(plan ? ["Not Started", "In Progress", "Completed", "Delayed"] : ["Draft", "Published", "Inactive"]).map((s) => <option key={s}>{s}</option>)}</select></label>}</div>;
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
export function buildTeachingPlanPayloads(form, chapters) {
  return chapters.map((chapter) => {
    const chapterId = id(chapter.chapterId);
    const estimatedPeriods = form.allChapters
      ? form.chapterPeriods?.[String(chapterId)] ?? chapter.estimatedPeriods ?? chapter.EstimatedPeriods ?? ""
      : form.estimatedPeriods;
    return {
      syllabusId: id(form.syllabusId),
      chapterId,
      sectionId: id(form.sectionId),
      facultyStaffId: id(form.facultyStaffId),
      plannedStartDate: form.plannedStartDate,
      plannedCompletionDate: form.plannedCompletionDate,
      estimatedPeriods: Number(estimatedPeriods),
      remarks: form.remarks || "",
    };
  });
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
function stripRedundantTopicOrdinal(value, topicIndex) {
  const expected = topicIndex + 1;
  const prefix = new RegExp(`^\\s*(?:topic\\s*)?${expected}(?:[.)\\]:-]\\s*|\\s+)`, "i");
  return String(value ?? "").replace(prefix, "").trim();
}
export function normalizeExtractedSyllabus(result) {
  const chapters = result?.chapters;
  if (!Array.isArray(chapters) || chapters.length === 0) throw new Error("The extraction service returned no chapters. Check the PDF or try another file.");
  const normalized = chapters.map((chapter, chapterIndex) => {
    if (typeof chapter?.chapterName !== "string" || !chapter.chapterName.trim() || !Array.isArray(chapter.topics)) throw new Error("The extraction service returned an invalid chapter or topic structure.");
    return {
      chapterName: chapter.chapterName,
      description: chapter.description ?? "",
      estimatedPeriods: chapter.estimatedPeriods ?? chapter.EstimatedPeriods ?? "",
      sequenceNo: Number.isFinite(Number(chapter.sequenceNo)) && Number(chapter.sequenceNo) > 0 ? Number(chapter.sequenceNo) : chapterIndex + 1,
      topics: chapter.topics.filter((topic) => isValidExtractedTopicName(topic?.topicName)).map((topic, topicIndex) => ({
        topicName: stripRedundantTopicOrdinal(topic.topicName.trim().replace(/\s+/g, " "), topicIndex),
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
  const editorMode = params.get("syllabusMode"); const editorId = id(params.get("syllabusId"));
  const [filters, setFilters] = useState(blank); const [search, setSearch] = useState(""); const [searchTerm, setSearchTerm] = useState(""); const [page, setPage] = useState(1); const [sectionPage, setSectionPage] = useState(1); const [delayPage, setDelayPage] = useState(1);
  const [loaded, setLoaded] = useState(null); const [loadError, setLoadError] = useState(""); const [loading, setLoading] = useState(false); const [revision, setRevision] = useState(0); const request = useRef(0); const inFlight = useRef(false); const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null); const [planForm, setPlanForm] = useState(null); const [tracking, setTracking] = useState(null); const [view, setView] = useState(null); const [error, setError] = useState(""); const [toast, setToast] = useState(""); const [editorLoading, setEditorLoading] = useState(false); const [editorLoadError, setEditorLoadError] = useState(""); const [expandedChapter, setExpandedChapter] = useState(null); const [expandedExtractionChapter, setExpandedExtractionChapter] = useState(null); const pdfInputRef = useRef(null);
  const editorLoadedId = useRef(null); const formRef = useRef(form); formRef.current = form;
  const [extraction, setExtraction] = useState({ status: "idle", chapters: [], error: "" });
  const extractionStructureLocked = Boolean(form?.syllabusId) && form?.isStructureLocked !== false;
  const lookup = useLookups(scope, filters, revision); const modalLookup = useLookups(scope, form || planForm || {}, revision, Boolean(form || planForm));
  useReconcileSelections(filters, setFilters, lookup, tab !== "setup", tab !== "overview");
  useReconcileSelections(form, setForm, modalLookup, false, Boolean(form));
  useReconcileSelections(planForm, setPlanForm, modalLookup, true, Boolean(planForm));
  useEffect(() => { const timer = setTimeout(() => setSearchTerm(search), 300); return () => clearTimeout(timer); }, [search]);
  useEffect(() => {
    if (!editorMode) { editorLoadedId.current = null; setEditorLoading(false); setEditorLoadError(""); setForm(null); return undefined; }
    if (editorMode === "add") { if (!formRef.current || formRef.current.syllabusId) setForm(newSyllabus()); setEditorLoading(false); return undefined; }
    if (editorMode !== "edit" || !editorId) { setEditorLoading(false); setEditorLoadError("A valid syllabus ID is required to edit this record."); setForm(null); return undefined; }
    if (editorLoadedId.current === String(editorId)) return undefined;
    const controller = new AbortController(); setEditorLoading(true); setEditorLoadError(""); setForm(null);
    syllabusApi.details(editorId, controller.signal).then((row) => {
      if (controller.signal.aborted) return;
      setExtraction({ status: "idle", chapters: [], error: "", warnings: [], extractionMode: "", pageCount: null });
      setExpandedChapter(null); setExpandedExtractionChapter(null);
      setForm({ ...row, chapters: ordered(row.chapters).map((chapter) => ({ ...chapter, topics: ordered(chapter.topics).map((topic, topicIndex) => ({ ...topic, topicName: stripRedundantTopicOrdinal(topic.topicName, topicIndex) })) })), pdf: null });
      editorLoadedId.current = String(editorId);
    }).catch((err) => { if (!controller.signal.aborted && err?.code !== "ERR_CANCELED") setEditorLoadError(message(err)); }).finally(() => { if (!controller.signal.aborted) setEditorLoading(false); });
    return () => controller.abort();
  }, [editorMode, editorId]);
  const filterProgramValid = (lookup.data.programs || []).some((row) => String(row.id) === String(filters.programId));
  const filterSubjectValid = filterProgramValid && (lookup.data.subjects || []).some((row) => String(row.id) === String(filters.subjectId));
  const query = JSON.stringify(clean({ ...scope, ...Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, key === "programId" && !filterProgramValid ? null : ["subjectId", "sectionId", "facultyStaffId"].includes(key) && !filterSubjectValid ? null : key.endsWith("Id") ? id(value) : value])), pageNumber: page, pageSize: ["teaching-plan", "progress"].includes(tab) ? 100 : 5, ...(tab === "setup" ? { search: searchTerm } : {}) }));
  const requestQuery = tab === "overview" ? JSON.stringify({ ...scope, sectionPage, sectionPageSize: 5, delayedPage: delayPage, delayedPageSize: 5 }) : query;
  const dataKey = tab + ":" + requestQuery;
  const scopeKey = JSON.stringify(scope);
  const data = loaded?.key === dataKey ? loaded.value : loaded?.tab === tab && loaded?.scopeKey === scopeKey ? loaded.value : null;
  const showingPreviousData = Boolean(data && loaded?.key !== dataKey);
  useEffect(() => {
    if (editorMode) { setLoading(false); return undefined; }
    const controller = new AbortController(); const sequence = ++request.current; setLoading(true); setLoadError("");
    const requestParams = JSON.parse(requestQuery);
    const operation = tab === "overview" ? syllabusApi.overview(requestParams, controller.signal) : (tab === "setup" ? syllabusApi.list : tab === "teaching-plan" ? syllabusApi.plans : syllabusApi.progress)(requestParams, controller.signal);
    operation.then((result) => { if (controller.signal.aborted || sequence !== request.current) return; const paged = tab === "setup" ? result : tab === "teaching-plan" ? result?.plans : tab === "progress" ? result?.items : null; if (paged && requestParams.pageNumber > Math.max(1, paged.totalPages || 1)) setPage(Math.max(1, paged.totalPages || 1)); else setLoaded({ key: dataKey, tab, scopeKey, value: result }); }).catch((err) => { if (!controller.signal.aborted && sequence === request.current && err?.code !== "ERR_CANCELED" && err?.name !== "CanceledError") setLoadError(message(err)); }).finally(() => { if (!controller.signal.aborted && sequence === request.current) setLoading(false); });
    return () => { controller.abort(); request.current += 1; };
  }, [tab, requestQuery, dataKey, revision, editorMode, scopeKey]);
  const run = async (operation, success, close) => { if (inFlight.current) return; inFlight.current = true; setBusy(true); setError(""); try { await operation(); close?.(); setRevision((v) => v + 1); setToast(success); } catch (err) { setError(message(err)); setToast(message(err)); } finally { inFlight.current = false; setBusy(false); } };
  const beginAddSyllabus = () => { setError(""); setEditorLoadError(""); setExtraction({ status: "idle", chapters: [], error: "", warnings: [], extractionMode: "", pageCount: null }); setExpandedChapter(null); setExpandedExtractionChapter(null); setForm(newSyllabus()); setParams((old) => { const next = new URLSearchParams(old); next.set("tab", "setup"); next.set("syllabusMode", "add"); next.delete("syllabusId"); return next; }); };
  const exitSyllabusEditor = () => { setForm(null); setExpandedChapter(null); setParams((old) => { const next = new URLSearchParams(old); next.delete("syllabusMode"); next.delete("syllabusId"); next.set("tab", "setup"); return next; }); };
  const open = async (type, recordId, edit = false) => { if (type === "syllabus" && edit) { setError(""); setEditorLoadError(""); setForm(null); setParams((old) => { const next = new URLSearchParams(old); next.set("tab", "setup"); next.set("syllabusMode", "edit"); next.set("syllabusId", String(recordId)); return next; }); return; } if (inFlight.current) return; inFlight.current = true; setBusy(true); setError(""); try { const row = await (type === "syllabus" ? syllabusApi.details(recordId) : syllabusApi.plan(recordId)); if (type === "plan" && edit) setPlanForm({ ...row, plannedStartDate: date(row.plannedStartDate), plannedCompletionDate: date(row.plannedCompletionDate) }); else if (type === "progress") setTracking({ ...row, topics: ordered(row.topics), completedTopicIds: (row.topics || []).filter((t) => t.isCompleted).map((t) => t.topicId), actualPeriods: row.actualPeriods ?? "", actualCompletionDate: date(row.actualCompletionDate), teachingRemarks: row.teachingRemarks || "" }); else setView({ type, row }); } catch (err) { setToast(message(err)); } finally { inFlight.current = false; setBusy(false); } };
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
      setForm(null); setRevision((v) => v + 1); setToast("Syllabus saved successfully. Refreshing the list."); exitSyllabusEditor();
    } catch (err) { setError(message(err)); } finally { inFlight.current = false; setBusy(false); }
  };
  const savePlan = async () => {
    const selectedChapters = planForm.allChapters ? (selectedSyllabus?.chapters || []) : (selectedSyllabus?.chapters || []).filter((chapter) => String(chapter.chapterId) === String(planForm.chapterId));
    if (!id(planForm.syllabusId) || (!planForm.allChapters && !id(planForm.chapterId)) || !id(planForm.sectionId) || !id(planForm.facultyStaffId) || !planForm.plannedStartDate || !planForm.plannedCompletionDate || !selectedChapters.length) return setError("Complete all required teaching plan fields and select a chapter or all chapters.");
    if (modalLookup.error || fields.some(([key, , collection]) => !(modalLookup.data[collection] || []).some((row) => String(row.id) === String(planForm[key]))) || !(modalLookup.data.faculty || []).some((row) => String(row.staffId) === String(planForm.facultyStaffId))) return setError("The selected academic options could not be verified for this context. Wait for the mappings to load or select valid options.");
    if (!planForm.teachingPlanId && (!(modalLookup.data.publishedSyllabi || []).some((row) => String(row.syllabusId) === String(planForm.syllabusId)) || selectedChapters.some((chapter) => !(selectedSyllabus?.chapters || []).some((row) => String(row.chapterId) === String(chapter.chapterId))))) return setError("Select an applicable published syllabus and chapter.");
    if (planForm.plannedCompletionDate < planForm.plannedStartDate) return setError("The completion date cannot be earlier than the start date.");
    const payloads = buildTeachingPlanPayloads(planForm, selectedChapters);
    if (payloads.some((payload) => !Number.isInteger(payload.estimatedPeriods) || payload.estimatedPeriods < 0)) return setError("Enter valid estimated periods for every selected chapter.");
    if (!planForm.allChapters) {
      const payload = payloads[0];
      return run(() => planForm.teachingPlanId ? syllabusApi.updatePlan(planForm.teachingPlanId, payload) : syllabusApi.createPlan(payload), "Teaching plan saved. Refreshing the list.", () => setPlanForm(null));
    }
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError("");
    const completedIds = new Set((planForm.completedChapterIds || []).map(String));
    const failures = [];
    try {
      for (const payload of payloads) {
        if (completedIds.has(String(payload.chapterId))) continue;
        const chapter = selectedChapters.find((item) => String(item.chapterId) === String(payload.chapterId));
        try {
          await syllabusApi.createPlan(payload);
          completedIds.add(String(payload.chapterId));
          setPlanForm((current) => current && ({ ...current, completedChapterIds: [...completedIds] }));
        } catch (err) {
          failures.push(`${chapter?.chapterName || `Chapter ${payload.chapterId}`}: ${message(err)}`);
        }
      }
      setRevision((value) => value + 1);
      if (failures.length) {
        const summary = `${completedIds.size} of ${payloads.length} chapter plans were created. Failed plans remain available to retry. ${failures.join("; ")}`;
        setError(summary); setToast(summary);
      } else {
        setPlanForm(null); setToast(`${payloads.length} teaching plans saved successfully. Refreshing the list.`);
      }
    } finally { inFlight.current = false; setBusy(false); }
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
    setExtraction({ status: "idle", chapters: [], error: "", warnings: [], extractionMode: "", pageCount: null });
    setForm((old) => withSelectedSyllabusPdf(old, file));
  };
  const removeSelectedPdf = () => {
    setForm((old) => withoutSelectedSyllabusPdf(old));
    setExtraction({ status: "idle", chapters: [], error: "", warnings: [], extractionMode: "", pageCount: null });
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
  const addFormChapter = () => { const index = form.chapters.length; setForm((old) => ({ ...old, chapters: [...old.chapters, newChapter()] })); setExpandedChapter(index); setTimeout(() => document.getElementById(`syllabus-chapter-name-${index}`)?.focus(), 0); };
  const addFormTopic = (chapterIndex) => { const topicIndex = form.chapters[chapterIndex].topics.length; chapterUpdate(chapterIndex, (chapter) => ({ ...chapter, topics: [...chapter.topics, { topicId: null, topicName: "", description: "" }] })); setExpandedChapter(chapterIndex); setTimeout(() => document.getElementById(`syllabus-topic-name-${chapterIndex}-${topicIndex}`)?.focus(), 0); };
  const removeFormChapter = (index) => { if (!window.confirm("Remove this chapter?")) return; setForm((old) => ({ ...old, chapters: old.chapters.filter((_, i) => i !== index) })); setExpandedChapter((expanded) => expanded === index ? null : expanded > index ? expanded - 1 : expanded); };
  const moveFormChapter = (fromIndex, toIndex) => { setForm((old) => ({ ...old, chapters: moveSyllabusItem(old.chapters, fromIndex, toIndex) })); setExpandedChapter((expanded) => expanded === fromIndex ? toIndex : expanded === toIndex ? fromIndex : expanded); };
  const moveFormTopic = (chapterIndex, fromIndex, toIndex) => chapterUpdate(chapterIndex, (chapter) => ({ ...chapter, topics: moveSyllabusItem(chapter.topics, fromIndex, toIndex) }));
  const topicCount = (form?.chapters || []).reduce((total, chapter) => total + (chapter.topics || []).length, 0);
  const estimatedPeriodTotal = (form?.chapters || []).reduce((total, chapter) => total + (Number(chapter.estimatedPeriods) || 0), 0);
  if (planForm) return <div className="cms-syllabus-editor cms-syllabus-plan-editor">
    <header className="cms-syllabus-editor-header">
      <button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => { setError(""); setPlanForm(null); }}><ChevronRight className="cms-syllabus-back-icon" size={17} /> Back to Syllabus Management</button>
      <div><h1>{planForm.teachingPlanId ? "Edit Teaching Plan" : "Add Teaching Plan"}</h1><p className="cms-syllabus-editor-subtitle">Select the published syllabus, assign teaching details, and review the plan before saving.</p></div>
      <div className="cms-syllabus-context-pills"><span>{names.campus}</span><span>{names.board}</span><span>{names.year}</span></div>
    </header>
    {error && <p className="cms-alert cms-alert-error" role="alert">{error}</p>}
    {modalLookup.error && <p className="cms-alert cms-alert-error" role="alert">{modalLookup.error}</p>}
    <section className="cms-card cms-syllabus-editor-section">
      <div className="cms-syllabus-section-title"><BookOpen size={19} /><div><h2>Teaching Plan Details</h2><p>Select a published syllabus, chapter, section and faculty. You can also create plans for every chapter in one save.</p></div></div>
      <Filters values={planForm} setValues={setPlanForm} lookup={modalLookup.data} plan locked={Boolean(planForm.teachingPlanId)} />
      <div className="cms-syllabus-grid">
        {["academicLevelId", "groupId", "programId", "subjectId"].every((key) => id(planForm[key])) && Array.isArray(modalLookup.data.publishedSyllabi) && !modalLookup.data.publishedSyllabi.length && !modalLookup.error && <p>No published syllabi are available for the selected academic context.</p>}
        <Select label="Published Syllabus" value={planForm.syllabusId} rows={modalLookup.data.publishedSyllabi || []} idKey="syllabusId" nameKey="title" disabled={Boolean(planForm.teachingPlanId)} onChange={(value) => setPlanForm((current) => ({ ...current, syllabusId: value, chapterId: "", estimatedPeriods: "", allChapters: false, chapterPeriods: {}, completedChapterIds: [] }))} />
        {!planForm.teachingPlanId && selectedSyllabus?.chapters?.length > 1 && <label className="cms-syllabus-bulk-toggle"><input type="checkbox" checked={Boolean(planForm.allChapters)} onChange={(event) => setPlanForm((current) => ({ ...current, allChapters: event.target.checked, chapterId: "", estimatedPeriods: "", chapterPeriods: {} }))} /><span>Create a teaching plan for all {selectedSyllabus.chapters.length} chapters</span></label>}
        {planForm.allChapters ? <div className="cms-syllabus-bulk-chapters"><p>Each chapter gets its own plan using the selected section, faculty and dates. Verify the estimated periods shown for each chapter.</p>{selectedSyllabus?.chapters?.map((chapter) => { const created = (planForm.completedChapterIds || []).includes(String(chapter.chapterId)); return <label key={chapter.chapterId}><span>{chapter.chapterName}</span><span>{created ? "Plan created" : `${chapter.topicCount ?? 0} topics`}</span><input aria-label={`Estimated periods for ${chapter.chapterName}`} type="number" min="0" disabled={busy || created} value={planForm.chapterPeriods?.[String(chapter.chapterId)] ?? chapter.estimatedPeriods ?? chapter.EstimatedPeriods ?? ""} onChange={(event) => setPlanForm((current) => ({ ...current, chapterPeriods: { ...current.chapterPeriods, [String(chapter.chapterId)]: event.target.value } }))} /></label>; })}</div> : <>
          <Select label="Chapter" value={planForm.chapterId} rows={selectedSyllabus?.chapters || []} idKey="chapterId" nameKey="chapterName" disabled={Boolean(planForm.teachingPlanId)} onChange={(value) => { const chapter = selectedSyllabus?.chapters?.find((row) => String(row.chapterId) === value); setPlanForm((current) => ({ ...current, chapterId: value, estimatedPeriods: chapter?.estimatedPeriods ?? chapter?.EstimatedPeriods ?? "" })); }} />
          <label className="cms-field">Estimated Periods<input type="number" min="0" value={planForm.estimatedPeriods ?? ""} onChange={(event) => setPlanForm((current) => ({ ...current, estimatedPeriods: event.target.value }))} /></label>
        </>}
        {[ ["plannedStartDate", "Planned Start Date", "date"], ["plannedCompletionDate", "Planned Completion Date", "date"], ["remarks", "Remarks", "text"] ].map(([key, label, type]) => <label className="cms-field" key={key}>{label}<input type={type} value={planForm[key] ?? ""} onChange={(event) => setPlanForm((current) => ({ ...current, [key]: event.target.value }))} /></label>)}
      </div>
    </section>
    <div className="cms-syllabus-save-bar"><span>Review the teaching plan details before saving.</span><div><button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => { setError(""); setPlanForm(null); }}>Cancel</button><button type="button" className="cms-btn cms-btn-primary" disabled={busy} onClick={savePlan}>{busy ? "Saving…" : "Save Plan"}</button></div></div>
    <Toast message={toast} onClose={() => setToast("")} />
  </div>;
  if (editorMode) return <div className="cms-syllabus-editor">
    <header className="cms-syllabus-editor-header">
      <button type="button" className="cms-btn cms-btn-ghost" onClick={exitSyllabusEditor}><ChevronRight className="cms-syllabus-back-icon" size={17} /> Back to Syllabus Management</button>
      <div><p className="cms-syllabus-editor-subtitle">Set the academic context, organize chapters, and review content before saving.</p></div>
      <div className="cms-syllabus-context-pills"><span>{names.campus}</span><span>{names.board}</span><span>{names.year}</span></div>
    </header>
    {editorLoading && <div className="cms-card cms-card-body" role="status">Loading syllabus details…</div>}
    {editorLoadError && <div className="cms-alert cms-alert-error" role="alert">Could not load this syllabus: {editorLoadError}<button type="button" className="cms-btn cms-btn-ghost" onClick={exitSyllabusEditor}>Back to Syllabus Management</button></div>}
    {form && <>
      {error && <p className="cms-alert cms-alert-error" role="alert">{error}</p>}{modalLookup.error && <p className="cms-alert cms-alert-error" role="alert">{modalLookup.error}</p>}
      {form.isStructureLocked && <p className="cms-alert">This syllabus is linked to teaching plans. Its chapter and topic structure cannot be changed; duplicate it to revise that structure.</p>}
      <section className="cms-card cms-syllabus-editor-section">
        <div className="cms-syllabus-section-title"><BookOpen size={19} /><div><h2>Syllabus Information</h2><p>Enter syllabus details and select the academic level, group, program, and subject.</p></div></div>
        <Filters values={form} setValues={setForm} lookup={modalLookup.data} locked={Boolean(form.isStructureLocked || form.savedId)} />
        <div className="cms-syllabus-grid">{[["title", "Syllabus Title"], ["version", "Version / Board Reference"], ["description", "Description"], ["textbookReference", "Textbook / Reference Material"]].map(([key, label]) => <label className="cms-field" key={key}>{label}<input disabled={Boolean(form.savedId)} value={form[key] || ""} onChange={(event) => setForm((old) => ({ ...old, [key]: event.target.value }))} /></label>)}</div>
      </section>

      <section className="cms-card cms-syllabus-editor-section">
        <div className="cms-syllabus-section-title"><Layers size={19} /><div><h2>Chapters and Topics</h2><p>Open a chapter to edit its topics and estimated periods.</p></div><span className="cms-syllabus-section-count">{form.chapters.length} chapters</span></div>
        <div className="cms-syllabus-chapter-list">{form.chapters.map((chapter, index) => {
          const expanded = expandedChapter === index;
          const locked = Boolean(form.isStructureLocked || form.savedId);
          return <article className={`cms-syllabus-chapter-card${expanded ? " is-expanded" : ""}`} key={chapter.chapterId || `chapter-${index}`}>
            <div className="cms-syllabus-chapter-heading">
              <button type="button" className="cms-syllabus-chapter-toggle" aria-expanded={expanded} aria-label={`${expanded ? "Collapse" : "Expand"} chapter ${index + 1}`} onClick={() => setExpandedChapter(expanded ? null : index)}>{expanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}<span className="cms-syllabus-chapter-index">{index + 1}</span><span className="cms-syllabus-chapter-title"><strong>{chapter.chapterName || `Chapter ${index + 1}`}</strong><small>{chapter.topics.length} {chapter.topics.length === 1 ? "Topic" : "Topics"} <span>·</span> {Number(chapter.estimatedPeriods) || 0} Periods</small></span></button>
              <div className="cms-syllabus-chapter-actions"><button type="button" className="cms-btn cms-btn-ghost" title="Move chapter up" aria-label={`Move chapter ${index + 1} up`} disabled={locked || index === 0} onClick={() => moveFormChapter(index, index - 1)}><ArrowUp size={15} /></button><button type="button" className="cms-btn cms-btn-ghost" title="Move chapter down" aria-label={`Move chapter ${index + 1} down`} disabled={locked || index === form.chapters.length - 1} onClick={() => moveFormChapter(index, index + 1)}><ArrowDown size={15} /></button><button type="button" className="cms-btn cms-btn-ghost" title="Edit chapter" aria-label={`Edit chapter ${index + 1}`} onClick={() => { setExpandedChapter(index); setTimeout(() => document.getElementById(`syllabus-chapter-name-${index}`)?.focus(), 0); }}><Pencil size={15} /></button><button type="button" className="cms-btn cms-btn-ghost cms-syllabus-delete-action" title="Delete chapter" aria-label={`Delete chapter ${index + 1}`} disabled={locked} onClick={() => removeFormChapter(index)}><Trash2 size={15} /></button></div>
            </div>
            {expanded && <div className="cms-syllabus-chapter-content"><div className="cms-syllabus-chapter-fields"><label className="cms-field">Chapter / Unit Name<input id={`syllabus-chapter-name-${index}`} disabled={locked} value={chapter.chapterName ?? ""} onChange={(event) => chapterUpdate(index, (old) => ({ ...old, chapterName: event.target.value }))} /></label><label className="cms-field">Estimated Periods<input type="number" min="0" disabled={locked} value={chapter.estimatedPeriods ?? ""} onChange={(event) => chapterUpdate(index, (old) => ({ ...old, estimatedPeriods: event.target.value }))} /></label></div>
              <div className="cms-syllabus-topic-list"><div className="cms-syllabus-topic-list-head"><strong>Topics</strong><span>{chapter.topics.length} total</span></div>{chapter.topics.length ? chapter.topics.map((topic, topicIndex) => <div className="cms-syllabus-topic-row" key={topic.topicId || `topic-${index}-${topicIndex}`}><span className="cms-syllabus-topic-number">{topicIndex + 1}</span><input id={`syllabus-topic-name-${index}-${topicIndex}`} aria-label={`Topic ${topicIndex + 1} title`} disabled={locked} value={topic.topicName ?? ""} placeholder="Enter topic title" onChange={(event) => chapterUpdate(index, (old) => ({ ...old, topics: old.topics.map((item, itemIndex) => itemIndex === topicIndex ? { ...item, topicName: event.target.value } : item) }))} /><button type="button" className="cms-btn cms-btn-ghost" title="Move topic up" aria-label={`Move topic ${topicIndex + 1} up`} disabled={locked || topicIndex === 0} onClick={() => moveFormTopic(index, topicIndex, topicIndex - 1)}><ArrowUp size={14} /></button><button type="button" className="cms-btn cms-btn-ghost" title="Move topic down" aria-label={`Move topic ${topicIndex + 1} down`} disabled={locked || topicIndex === chapter.topics.length - 1} onClick={() => moveFormTopic(index, topicIndex, topicIndex + 1)}><ArrowDown size={14} /></button><button type="button" className="cms-btn cms-btn-ghost cms-syllabus-delete-action" title="Remove topic" aria-label={`Remove topic ${topicIndex + 1}`} disabled={locked} onClick={() => chapterUpdate(index, (old) => ({ ...old, topics: old.topics.filter((_, itemIndex) => itemIndex !== topicIndex) }))}><X size={16} /></button></div>) : <p className="cms-syllabus-empty-topics">No topics yet. Add a topic to this chapter.</p>}
                <button type="button" className="cms-btn cms-btn-ghost cms-syllabus-add-topic" disabled={locked} onClick={() => addFormTopic(index)}><Plus size={15} /> Add Topic</button>
              </div>
            </div>}
          </article>;
        })}</div>
        <button type="button" className="cms-btn cms-btn-outline cms-syllabus-add-chapter" disabled={Boolean(form.isStructureLocked || form.savedId)} onClick={addFormChapter}><Plus size={16} /> Add Chapter</button>
      </section>

      <section className="cms-card cms-syllabus-editor-section cms-syllabus-import-section">
        <div className="cms-syllabus-section-title"><FileText size={19} /><div><h2>Syllabus PDF</h2><p>Upload the document and optionally extract chapters and topics from it.</p></div></div>
        <p className="cms-syllabus-helper">You can skip extraction and enter chapters and topics manually. Any selected PDF is attached when you save the syllabus.</p>
        <div className="cms-syllabus-dropzone" onClick={(event) => { if (event.target.closest("a, button")) return; if (!busy && extraction.status !== "loading" && !form.savedId) pdfInputRef.current?.click(); }}><UploadCloud size={24} /><div><strong>{form.pdf ? "Selected syllabus PDF" : form.hasPdf && !form.removePdf ? "Existing syllabus PDF attached" : "Select a syllabus PDF"}</strong><small>PDF only · Maximum file size 10 MB</small></div><button type="button" className="cms-btn cms-btn-outline" disabled={busy || extraction.status === "loading" || Boolean(form.savedId)} onClick={(event) => { event.stopPropagation(); pdfInputRef.current?.click(); }}>{form.pdf || form.hasPdf ? "Replace PDF" : "Choose PDF"}</button><input ref={pdfInputRef} className="cms-syllabus-file-input" type="file" accept="application/pdf,.pdf" disabled={busy || extraction.status === "loading" || Boolean(form.savedId)} onClick={(event) => { event.currentTarget.value = ""; }} onChange={(event) => { selectPdf(event.target.files?.[0]); event.target.value = ""; }} /><a className="cms-btn cms-btn-outline cms-syllabus-sample-link" href="/syllabus-format-sample.pdf" target="_blank" rel="noreferrer">View Sample PDF</a></div>
        {form.pdf && <div className="cms-syllabus-pdf-file"><FileText size={17} /><span><strong>{form.pdf.name}</strong><small>{formatSyllabusFileSize(form.pdf.size)} · Uploaded with syllabus when you save</small></span><button type="button" className="cms-btn cms-btn-ghost" disabled={busy || extraction.status === "loading"} onClick={removeSelectedPdf}><X size={15} /> Remove</button></div>}
        {!form.pdf && form.hasPdf && !form.removePdf && <div className="cms-syllabus-pdf-file"><FileText size={17} /><span><strong>{form.pdfFileName || "Existing syllabus PDF"}</strong><small>Attached document</small></span><button type="button" className="cms-btn cms-btn-ghost" onClick={() => pdfAction(form, true)}>Preview</button><button type="button" className="cms-btn cms-btn-ghost" onClick={() => pdfAction(form, false)}>Download</button><button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => { if (window.confirm("Remove this PDF after saving?")) removeSelectedPdf(); }}>Remove</button></div>}
        {form.removePdf && <p className="cms-alert">The existing PDF will be removed after you save.</p>}
        {form.syllabusId && form.isStructureLocked === true && <p className="cms-alert">Chapters and topics cannot be replaced because teaching plans already exist. Use Duplicate to create a new syllabus structure.</p>}
        {form.syllabusId && form.isStructureLocked !== true && form.isStructureLocked !== false && <p className="cms-alert">The structure lock status is unavailable, so extraction is disabled to protect existing teaching plans. Refresh or use Duplicate to create a new structure.</p>}
        <button type="button" className="cms-btn cms-btn-outline" disabled={!form.pdf || busy || Boolean(form.savedId) || extractionStructureLocked} onClick={extractPdf}><RefreshCw size={15} className={extraction.status === "loading" ? "cms-syllabus-spin" : ""} /> {extraction.status === "loading" ? "Extracting Chapters & Topics…" : "Extract Chapters & Topics"}</button>
        {extraction.status === "error" && <div className="cms-alert cms-alert-error" role="alert"><span>{extraction.error}</span><button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={extractPdf}><RefreshCw size={14} /> Retry extraction</button></div>}
        {extraction.status === "success" && <div className="cms-syllabus-extraction-result"><div className="cms-syllabus-review-head"><div><h3>{extractionModeLabel(extraction.extractionMode)}</h3><p>{extraction.chapters.length} chapters · {extraction.chapters.reduce((total, chapter) => total + chapter.topics.length, 0)} topics{["Ocr", "Mixed"].includes(extraction.extractionMode) && extraction.pageCount != null ? ` · ${extraction.pageCount} pages` : ""}</p></div><button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => setExtraction({ status: "idle", chapters: [], error: "", warnings: [], extractionMode: "", pageCount: null })}>Discard results</button></div>
          {extraction.warnings.length > 0 && <div className="cms-alert" role="status"><strong>Extraction notes</strong><ul>{extraction.warnings.map((warning, index) => <li key={`extract-warning-${index}`}>{warning}</li>)}</ul></div>}{["Ocr", "Mixed"].includes(extraction.extractionMode) && <p className="cms-alert">Please verify extracted OCR content before using it.</p>}
          {extraction.chapters.map((chapter, chapterIndex) => <article className={`cms-syllabus-chapter-card cms-syllabus-extracted-card${expandedExtractionChapter === chapterIndex ? " is-expanded" : ""}`} key={`extracted-${chapterIndex}`}><div className="cms-syllabus-chapter-heading"><button type="button" className="cms-syllabus-chapter-toggle" aria-expanded={expandedExtractionChapter === chapterIndex} onClick={() => setExpandedExtractionChapter((expanded) => expanded === chapterIndex ? null : chapterIndex)}>{expandedExtractionChapter === chapterIndex ? <ChevronDown size={18} /> : <ChevronRight size={18} />}<span className="cms-syllabus-chapter-index">{chapterIndex + 1}</span><span className="cms-syllabus-chapter-title"><strong>{chapter.chapterName || `Chapter ${chapterIndex + 1}`}</strong><small>{chapter.topics.length} Topics <span>·</span> {Number(chapter.estimatedPeriods) || 0} Periods</small></span></button><div className="cms-syllabus-chapter-actions"><button type="button" className="cms-btn cms-btn-ghost" title="Move chapter up" disabled={chapterIndex === 0 || busy} onClick={() => setExtraction((old) => ({ ...old, chapters: moveSyllabusItem(old.chapters, chapterIndex, chapterIndex - 1) }))}><ArrowUp size={15} /></button><button type="button" className="cms-btn cms-btn-ghost" title="Move chapter down" disabled={chapterIndex === extraction.chapters.length - 1 || busy} onClick={() => setExtraction((old) => ({ ...old, chapters: moveSyllabusItem(old.chapters, chapterIndex, chapterIndex + 1) }))}><ArrowDown size={15} /></button><button type="button" className="cms-btn cms-btn-ghost cms-syllabus-delete-action" disabled={busy} title="Delete extracted chapter" onClick={() => setExtraction((old) => ({ ...old, chapters: removeSyllabusReviewChapter(old.chapters, chapterIndex) }))}><Trash2 size={15} /></button></div></div>
            {expandedExtractionChapter === chapterIndex && <div className="cms-syllabus-chapter-content"><div className="cms-syllabus-chapter-fields"><label className="cms-field">Chapter / Unit Name<input value={chapter.chapterName} onChange={(event) => updateReviewChapter(chapterIndex, (old) => ({ ...old, chapterName: event.target.value }))} /></label><label className="cms-field">Estimated Periods<input type="number" min="0" value={chapter.estimatedPeriods ?? ""} onChange={(event) => updateReviewChapter(chapterIndex, (old) => ({ ...old, estimatedPeriods: event.target.value }))} /></label></div><div className="cms-syllabus-topic-list"><div className="cms-syllabus-topic-list-head"><strong>Topics</strong><span>{chapter.topics.length} total</span></div>{chapter.topics.map((topic, topicIndex) => <div className="cms-syllabus-topic-row" key={`extracted-topic-${chapterIndex}-${topicIndex}`}><span className="cms-syllabus-topic-number">{topicIndex + 1}</span><input aria-label={`Extracted topic ${topicIndex + 1}`} value={topic.topicName} onChange={(event) => updateReviewTopic(chapterIndex, topicIndex, (old) => ({ ...old, topicName: event.target.value }))} /><button type="button" className="cms-btn cms-btn-ghost" title="Move topic up" disabled={topicIndex === 0 || busy} onClick={() => moveReviewTopic(chapterIndex, topicIndex, topicIndex - 1)}><ArrowUp size={14} /></button><button type="button" className="cms-btn cms-btn-ghost" title="Move topic down" disabled={topicIndex === chapter.topics.length - 1 || busy} onClick={() => moveReviewTopic(chapterIndex, topicIndex, topicIndex + 1)}><ArrowDown size={14} /></button><button type="button" className="cms-btn cms-btn-ghost cms-syllabus-delete-action" title="Remove topic" onClick={() => setExtraction((old) => ({ ...old, chapters: removeSyllabusReviewTopic(old.chapters, chapterIndex, topicIndex) }))}><X size={15} /></button></div>)}{!chapter.topics.length && <p className="cms-syllabus-empty-topics">No topics in this chapter.</p>}<button type="button" className="cms-btn cms-btn-ghost cms-syllabus-add-topic" onClick={() => setExtraction((old) => ({ ...old, chapters: addSyllabusReviewTopic(old.chapters, chapterIndex) }))}><Plus size={15} /> Add Topic</button></div></div>}
          </article>)}
          {hasSyllabusDraftContent(form.chapters) ? <div className="cms-syllabus-extraction-choices"><p>Existing chapter content is present. Choose how to use the reviewed extraction:</p><button type="button" className="cms-btn cms-btn-outline" disabled={busy || Boolean(form.savedId) || extractionStructureLocked} onClick={() => handleApplyExtraction("replace")}>Replace Existing Chapters</button><button type="button" className="cms-btn cms-btn-primary" disabled={busy || Boolean(form.savedId) || extractionStructureLocked} onClick={() => handleApplyExtraction("append")}>Append Extracted Chapters</button></div> : <button type="button" className="cms-btn cms-btn-primary" disabled={!extraction.chapters.length || busy || Boolean(form.savedId) || extractionStructureLocked} onClick={() => handleApplyExtraction("replace")}>Confirm &amp; Use Extracted Content</button>}
        </div>}
      </section>

      <section className="cms-card cms-syllabus-summary"><div className="cms-syllabus-section-title"><ListChecks size={19} /><div><h2>Syllabus Summary</h2><p>Updates as you edit chapters and topics.</p></div></div><div className="cms-syllabus-summary-grid"><div><Layers size={18} /><span>Total Chapters</span><strong>{form.chapters.length}</strong></div><div><BookOpen size={18} /><span>Total Topics</span><strong>{topicCount}</strong></div><div><Clock size={18} /><span>Estimated Periods</span><strong>{estimatedPeriodTotal}</strong></div></div></section>

      <div className="cms-syllabus-save-bar"><span>{editorMode === "edit" ? "Changes are saved only when you choose an action." : "Review your syllabus before saving."}</span><div><button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={exitSyllabusEditor}>Cancel</button><button type="button" className="cms-btn cms-btn-outline" disabled={busy || form.savedWithoutId} onClick={() => saveSyllabus(false)}>{form.savedId ? "Retry PDF" : "Save Draft"}</button>{!form.savedId && <button type="button" className="cms-btn cms-btn-primary" disabled={busy} onClick={() => saveSyllabus(true)}>Publish Syllabus</button>}</div></div>
    </>}
  </div>;
  return <><div className="cms-fee-tabs" role="tablist" aria-label="Syllabus Management">{tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={"cms-fee-tab " + (tab === key ? "is-active" : "")} onClick={() => switchTab(key)}>{label}</button>)}</div><div className="cms-syllabus-stack">
    {loadError && <p className="cms-alert cms-alert-error" role="alert">Could not refresh syllabus data: {loadError}{showingPreviousData ? " Previous results are still displayed." : ""}</p>}
    {tab === "overview" && !data && !loadError && <section className="cms-card cms-syllabus-overview-loading" role="status" aria-live="polite" aria-label="Loading syllabus overview">
      <div className="cms-syllabus-loading-heading"><span className="cms-syllabus-loading-mark" /><span>Loading syllabus overview…</span></div>
      <div className="cms-syllabus-loading-stats" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <div className="cms-syllabus-loading-card" key={index}><i /><i /><i /></div>)}</div>
      <div className="cms-syllabus-loading-panel" aria-hidden="true"><i /><i /><i /></div>
      <div className="cms-syllabus-loading-panel is-wide" aria-hidden="true"><i /><i /></div>
    </section>}
    {tab === "overview" && data && <><Cards items={[["Total Subjects", k.totalSubjects], ["Total Chapters", k.totalChapters], ["Completed Planned Chapters", k.completedPlannedChapters], ["Pending Planned Chapters", k.pendingPlannedChapters], ["Overall Syllabus Completion", (k.overallSyllabusCompletionPercentage ?? 0) + "%"], ["Delayed Teaching Plans", k.delayedTeachingPlans]]} /><div className="cms-card cms-card-body"><h2>Subject-wise Syllabus Completion</h2><div className="cms-syllabus-subjects">{(data.subjectCompletion || []).map((s) => <div key={s.subjectId}><strong>{s.subjectName}</strong><span>{s.completedChapters} / {s.totalPlannedChapters} chapters</span><Bar value={s.completionPercentage} /></div>)}</div></div><div className="cms-card cms-card-body"><h2>Section-wise Progress</h2><Table page={sectionPage} setPage={setSectionPage} result={data.sectionProgress} columns={[{ label: "Academic Level", key: "academicLevelName" }, { label: "Group", key: "groupName" }, { label: "Program", key: "programName" }, { label: "Section", key: "sectionName" }, { label: "Subject", key: "subjectName" }, { label: "Faculty", key: "facultyName" }, { label: "Total Chapters", key: "totalChapters" }, { label: "Completed", key: "completedChapters" }, { label: "Progress", render: (r) => <Bar value={r.progressPercentage} /> }, { label: "Status", key: "status" }]} /></div><div className="cms-card cms-card-body"><h2>Delayed Teaching Plans</h2><Table page={delayPage} setPage={setDelayPage} result={data.delayedPlans} columns={[...planColumns.filter((c) => ["Subject", "Chapter", "Section", "Faculty", "Planned Completion", "Progress", "Status"].includes(c.label)), { label: "Days Overdue", key: "daysOverdue" }]} /></div></>}
    {tab !== "overview" && <div className="cms-card" aria-busy={loading}><div className="cms-card-head"><h2>{tabs.find(([key]) => key === tab)?.[1]}</h2>{loading && <span className="cms-syllabus-refresh-status" role="status">{data ? "Updating results…" : "Loading…"}</span>}{tab === "setup" && <button className="cms-btn cms-btn-primary" onClick={beginAddSyllabus}><Plus size={15} /> Add Syllabus</button>}{tab === "teaching-plan" && <button className="cms-btn cms-btn-primary" onClick={() => { setError(""); setPlanForm({ ...blank(), syllabusId: "", chapterId: "", plannedStartDate: "", plannedCompletionDate: "", estimatedPeriods: "", remarks: "", allChapters: false, chapterPeriods: {}, completedChapterIds: [] }); }}><Plus size={15} /> Add Teaching Plan</button>}</div><div className="cms-card-body">{tab === "setup" && <label className="cms-field cms-syllabus-search">Search<input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search syllabus or subject" /></label>}{lookup.error && <p className="cms-alert cms-alert-error">{lookup.error}</p>}<Filters values={filters} setValues={(fn) => { setFilters(fn); setPage(1); }} lookup={lookup.data} plan={tab !== "setup"} filter />
      {data && tab === "setup" && <Table page={page} setPage={setPage} result={data} columns={[{ label: "Subject", key: "subjectName" }, { label: "Academic Level", key: "academicLevelName" }, { label: "Group", key: "groupName" }, { label: "Program", key: "programName" }, { label: "Version", key: "version" }, { label: "Chapters", key: "chapterCount" }, { label: "Topics", key: "topicCount" }, { label: "Periods", key: "totalEstimatedPeriods" }, { label: "Last Updated", key: "lastUpdated" }, { label: "Status", key: "status" }, { label: "Actions", render: (r) => action(r, "syllabus") }]} />}
      {data && tab === "teaching-plan" && <><Cards items={[["Total Teaching Plans", k.totalTeachingPlans], ["Not Started", k.notStartedCount], ["In Progress", k.inProgressCount], ["Completed", k.completedCount], ["Delayed", k.delayedCount]]} /><TeachingPlanGroups page={page} setPage={setPage} result={data.plans} renderActions={(row) => action(row, "plan")} /></>}
      {data && tab === "progress" && <><Cards items={[["Total Planned Chapters", k.totalPlannedChapters], ["Completed", k.completedCount], ["In Progress", k.inProgressCount], ["Not Started", k.notStartedCount], ["Overall Completion", (k.overallCompletionPercentage ?? 0) + "%"]]} /><ProgressTrackingGroups page={page} setPage={setPage} result={data.items} renderActions={(row) => <button className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => open("progress", row.teachingPlanId)}>Update Progress</button>} /></>}
    </div></div>}
  </div>
  {view && <Modal title={view.type === "syllabus" ? "Syllabus Details" : "Teaching Plan"} onClose={() => setView(null)}>{view.type === "syllabus" ? <><h3>{view.row.title}</h3><p>{names.campus} · {names.board} · {names.year}</p><p>{view.row.academicLevelName} · {view.row.groupName} · {view.row.programName} · {view.row.subjectName}</p><p>{view.row.version} · {view.row.status}</p><p>{view.row.description}</p><p>Reference: {view.row.textbookReference || "—"}</p>{ordered(view.row.chapters).map((c) => <details key={c.chapterId}><summary>{c.chapterName} · {c.estimatedPeriods} periods</summary><p>{c.description}</p><ol>{ordered(c.topics).map((t) => <li key={t.topicId}>{t.topicName} {t.description}</li>)}</ol></details>)}{view.row.hasPdf && <p>{view.row.pdfFileName} <button className="cms-btn cms-btn-ghost" onClick={() => pdfAction(view.row, true)}>Preview</button><button className="cms-btn cms-btn-ghost" onClick={() => pdfAction(view.row, false)}>Download</button></p>}</> : <><p>{view.row.subjectName} · {view.row.chapterName} · {view.row.sectionName} · {view.row.facultyName}</p><p>{date(view.row.plannedStartDate)} to {date(view.row.plannedCompletionDate)} · {view.row.estimatedPeriods} periods</p><Bar value={view.row.progressPercentage} /><p>{view.row.remarks}</p></>}</Modal>}
  {tracking && <Modal title="Update Progress" className="cms-syllabus-modal" onClose={() => !busy && setTracking(null)} footer={<><button className="cms-btn cms-btn-ghost" disabled={busy} onClick={() => setTracking(null)}>Cancel</button><button className="cms-btn cms-btn-primary" disabled={busy} onClick={saveProgress}>Save Progress</button></>}>
    {error && <p className="cms-alert cms-alert-error" role="alert">{error}</p>}<p><strong>{tracking.subjectName} · {tracking.chapterName}</strong><br />{tracking.sectionName} · {tracking.facultyName} · Planned {date(tracking.plannedCompletionDate)}</p>{tracking.topics.length ? tracking.topics.map((t) => <label className="cms-syllabus-check" key={t.topicId}><input type="checkbox" checked={tracking.completedTopicIds.includes(t.topicId)} onChange={(e) => setTracking((old) => ({ ...old, completedTopicIds: e.target.checked ? [...old.completedTopicIds, t.topicId] : old.completedTopicIds.filter((v) => v !== t.topicId) }))} /> {t.topicName}</label>) : <label className="cms-syllabus-check"><input type="checkbox" checked={Boolean(tracking.chapterCompleted)} onChange={(e) => setTracking((old) => ({ ...old, chapterCompleted: e.target.checked }))} /> Chapter completed</label>}<p>Completed topics: {tracking.completedTopicIds.length} / {tracking.topics.length}</p><Bar value={tracking.topics.length ? Math.round(tracking.completedTopicIds.length * 100 / tracking.topics.length) : tracking.chapterCompleted ? 100 : 0} /><div className="cms-syllabus-grid">{[["actualPeriods", "Actual Teaching Periods", "number"], ["actualCompletionDate", "Actual Completion Date", "date"], ["teachingRemarks", "Teaching Remarks", "text"]].map(([key, label, type]) => <label className="cms-field" key={key}>{label}<input type={type} value={tracking[key] ?? ""} onChange={(e) => setTracking((old) => ({ ...old, [key]: e.target.value }))} /></label>)}</div>
  </Modal>}
  <Toast message={toast} onClose={() => setToast("")} /></>;
}
export default function SyllabusManagementPage({ embedded = false }) {
  const [searchParams] = useSearchParams();
  const { selectedCampus, selectedCampusId } = useCampusContext();
  const { selectedBoard, selectedBoardId, selectedAcademicYear, selectedAcademicYearId } = useAcademicContext();
  const campusId = id(selectedCampusId ?? selectedCampus?.campusId ?? selectedCampus?.id); const boardId = id(selectedBoardId); const academicYearId = id(selectedAcademicYearId);
  const scope = { campusId, boardId, academicYearId };
  const names = { campus: selectedCampus?.campusName || selectedCampus?.name || campusId, board: selectedBoard?.boardName || selectedBoard?.name || boardId, year: selectedAcademicYear?.name || selectedAcademicYear?.label || academicYearId };
  const syllabusMode = searchParams.get("syllabusMode");
  const pageTitle = syllabusMode === "add" ? "Add Syllabus" : syllabusMode === "edit" ? "Edit Syllabus" : "Syllabus Management";
  const breadcrumb = syllabusMode ? ["Administration", "Syllabus Management", pageTitle] : ["Administration"];
  const content = campusId && boardId && academicYearId ? <Workspace key={JSON.stringify(scope)} scope={scope} names={names} /> : <div className="cms-alert cms-alert-error">Select a campus, board and academic year in the navbar.</div>;
  if (embedded) return <div className="cms-page-content"><header className="cms-syllabus-portal-header"><h1>{pageTitle}</h1><p>{syllabusMode ? "Build and review the syllabus structure before saving." : "Manage academic syllabus, chapter planning and teaching progress."}</p></header>{content}</div>;
  return <DashboardLayout title={pageTitle} subtitle={syllabusMode ? "Build and review the syllabus structure before saving." : "Manage academic syllabus, chapter planning and teaching progress."} breadcrumb={breadcrumb}>{content}</DashboardLayout>;
}
