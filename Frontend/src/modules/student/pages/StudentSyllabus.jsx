import { useEffect, useMemo, useState } from "react";
import { BookOpen, Download, Eye, Search, X } from "lucide-react";
import { getApiErrorMessage } from "@/api/axios.js";
import { SkeletonPage } from "@/shared/components/Ui.jsx";
import StudentCard from "../components/StudentCard.jsx";
import StudentEmptyState from "../components/StudentEmptyState.jsx";
import StudentPageHeader from "../components/StudentPageHeader.jsx";
import { useStudentProfile } from "../context/StudentProfileContext.jsx";
import { syllabusApi } from "@/api/syllabusApi.js";

const PAGE_SIZE = 5;
const REQUEST_PAGE_SIZE = 200;
const read = (row, ...keys) => keys.map((key) => row?.[key]).find((value) => value !== undefined && value !== null && value !== "");
const positiveId = (value) => Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
const studentScope = (student) => ({
  campusId: positiveId(read(student, "campusId", "CampusId")),
  boardId: positiveId(read(student, "boardId", "BoardId")),
  academicYearId: positiveId(read(student, "academicYearId", "AcademicYearId")),
  academicLevelId: positiveId(read(student, "academicLevelId", "AcademicLevelId")),
  groupId: positiveId(read(student, "groupId", "GroupId")),
  programId: positiveId(read(student, "programId", "ProgramId")),
});
const hasCompleteScope = (scope) => Object.values(scope).every(Boolean);
const recordMatchesScope = (row, scope) => Object.entries(scope).every(([key, value]) => {
  const recordValue = read(row, key, key[0].toUpperCase() + key.slice(1));
  return recordValue != null && String(Number(recordValue)) === String(value);
});
const isPublished = (row) => String(read(row, "status", "Status") || "").trim().toLowerCase() === "published";
const pagedRows = (result) => Array.isArray(result?.items) ? result.items : Array.isArray(result?.Items) ? result.Items : null;
const loadProgressPages = async (scope, sectionId, allowedSyllabusIds, signal) => {
  const plans = new Map();
  let pageNumber = 1;
  let totalPages = 1;
  do {
    const response = await syllabusApi.progress({ ...scope, sectionId, pageNumber, pageSize: REQUEST_PAGE_SIZE }, signal);
    const page = read(response, "items", "Items");
    const rows = pagedRows(page);
    if (!rows) throw new Error("The progress API returned an invalid paginated response.");
    rows.filter((row) => {
      const syllabusId = positiveId(read(row, "syllabusId", "SyllabusId"));
      return syllabusId && allowedSyllabusIds.has(String(syllabusId))
        && recordMatchesScope(row, { campusId: scope.campusId, academicLevelId: scope.academicLevelId, groupId: scope.groupId, programId: scope.programId })
        && positiveId(read(row, "sectionId", "SectionId")) === sectionId;
    }).forEach((row) => {
      const id = positiveId(read(row, "teachingPlanId", "TeachingPlanId"));
      if (id) plans.set(id, row);
    });
    const reportedPages = Number(read(page, "totalPages", "TotalPages"));
    totalPages = Number.isInteger(reportedPages) && reportedPages > 0 ? reportedPages : rows.length === REQUEST_PAGE_SIZE ? pageNumber + 1 : pageNumber;
    pageNumber += 1;
    if (pageNumber > 101) throw new Error("Could not load complete progress data. Please refresh and try again.");
  } while (pageNumber <= totalPages);
  return [...plans.values()];
};
const readPages = async (scope, signal) => {
  const records = new Map();
  let pageNumber = 1;
  let totalPages = 1;
  do {
    const result = await syllabusApi.list({ ...scope, status: "Published", pageNumber, pageSize: REQUEST_PAGE_SIZE }, signal);
    const items = pagedRows(result);
    if (!items) throw new Error("The syllabus list returned an invalid paginated response.");
    items.filter((row) => recordMatchesScope(row, scope) && isPublished(row)).forEach((row) => {
      const syllabusId = positiveId(read(row, "syllabusId", "SyllabusId"));
      if (syllabusId) records.set(syllabusId, row);
    });
    const reportedPages = Number(read(result, "totalPages", "TotalPages"));
    totalPages = Number.isInteger(reportedPages) && reportedPages > 0 ? reportedPages : items.length === REQUEST_PAGE_SIZE ? pageNumber + 1 : pageNumber;
    pageNumber += 1;
    if (pageNumber > 101) throw new Error("Could not load the complete syllabus list. Please refresh and try again.");
  } while (pageNumber <= totalPages);
  return [...records.values()];
};
const subjectIdsFrom = (student) => {
  const assigned = read(student, "subjects", "Subjects", "studentSubjects", "StudentSubjects", "enrolledSubjects", "EnrolledSubjects");
  if (!Array.isArray(assigned) || !assigned.length) return null;
  const ids = assigned.map((subject) => positiveId(typeof subject === "object" ? read(subject, "subjectId", "SubjectId", "id", "Id") : subject)).filter(Boolean);
  return ids.length ? new Set(ids.map(String)) : null;
};
const formatDate = (value) => value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export default function StudentSyllabus({ profileOverride, pageTitle = "My Syllabus", showPageHeader = true } = {}) {
  const studentProfile = useStudentProfile();
  const student = profileOverride ?? studentProfile?.profile;
  const profileLoading = profileOverride ? false : Boolean(studentProfile?.loading);
  const profileError = profileOverride ? "" : studentProfile?.error;
  const scope = useMemo(() => studentScope(student), [student]);
  const scopeKey = JSON.stringify(scope);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [activeTab, setActiveTab] = useState("syllabus");
  const [progressRecords, setProgressRecords] = useState([]);
  const [progressLoading, setProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState("");
  const [progressPage, setProgressPage] = useState(1);
  const assignedSubjectIds = useMemo(() => subjectIdsFrom(student), [student]);
  const sectionId = positiveId(read(student, "sectionId", "SectionId"));
  const allowedSyllabusIds = useMemo(() => new Set(records.map((row) => String(read(row, "syllabusId", "SyllabusId")))), [records]);
  const allowedSyllabusKey = [...allowedSyllabusIds].sort().join(",");

  useEffect(() => {
    if (profileLoading) return undefined;
    const controller = new AbortController();
    let active = true;
    setRecords([]);
    setPage(1);
    setSubjectFilter("");
    setDetail(null);
    setLoading(true);
    setError("");
    if (!hasCompleteScope(scope)) {
      setLoading(false);
      setError("Your campus, board, academic year, academic level, group, or program is not assigned. Please contact your college office.");
      return () => { active = false; controller.abort(); };
    }
    readPages(scope, controller.signal).then((rows) => {
      if (active) setRecords(rows.filter((row) => !assignedSubjectIds || assignedSubjectIds.has(String(read(row, "subjectId", "SubjectId")))));
    }).catch((requestError) => {
      if (active && requestError?.code !== "ERR_CANCELED" && requestError?.name !== "CanceledError") setError(getApiErrorMessage(requestError));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [profileLoading, scope, scopeKey, assignedSubjectIds]);

  useEffect(() => {
    if (profileLoading || activeTab !== "progress") return undefined;
    const controller = new AbortController();
    let active = true;
    setProgressRecords([]);
    setProgressPage(1);
    setProgressLoading(true);
    setProgressError("");
    if (!hasCompleteScope(scope) || !sectionId) {
      setProgressLoading(false);
      setProgressError("Your academic placement or section is not assigned. Please contact your college office.");
      return () => { active = false; controller.abort(); };
    }
    if (!allowedSyllabusIds.size) {
      setProgressLoading(false);
      return () => { active = false; controller.abort(); };
    }
    loadProgressPages(scope, sectionId, allowedSyllabusIds, controller.signal).then((rows) => {
      if (active) setProgressRecords(rows);
    }).catch((requestError) => {
      if (active && requestError?.code !== "ERR_CANCELED" && requestError?.name !== "CanceledError") setProgressError(getApiErrorMessage(requestError));
    }).finally(() => { if (active) setProgressLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [activeTab, profileLoading, scope, scopeKey, sectionId, allowedSyllabusIds, allowedSyllabusKey]);

  useEffect(() => {
    if (!detail?.syllabusId) return undefined;
    const controller = new AbortController();
    let active = true;
    setDetailLoading(true);
    setDetailError("");
    syllabusApi.details(detail.syllabusId, controller.signal).then((row) => {
      if (!active) return;
      if (!recordMatchesScope(row, scope) || !isPublished(row)) throw new Error("This syllabus is not available for your current academic placement.");
      setDetail(row);
    }).catch((requestError) => {
      if (active && requestError?.code !== "ERR_CANCELED" && requestError?.name !== "CanceledError") setDetailError(getApiErrorMessage(requestError));
    }).finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [detail?.syllabusId, scope, scopeKey]);

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return records.filter((row) => (!subjectFilter || String(read(row, "subjectId", "SubjectId")) === subjectFilter)
      && (!term || ["subjectName", "subjectCode", "title", "version"].some((key) => String(read(row, key, key[0].toUpperCase() + key.slice(1)) || "").toLowerCase().includes(term))));
  }, [records, search, subjectFilter]);
  const totalPages = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
  const pageRows = visibleRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const progressTotalPages = Math.max(1, Math.ceil(progressRecords.length / PAGE_SIZE));
  const progressPageRows = progressRecords.slice((progressPage - 1) * PAGE_SIZE, progressPage * PAGE_SIZE);
  const progressCompleted = progressRecords.filter((row) => read(row, "chapterCompleted", "ChapterCompleted") === true || String(read(row, "status", "Status", "displayStatus", "DisplayStatus") || "").toLowerCase() === "completed").length;
  const progressInProgress = progressRecords.filter((row) => String(read(row, "status", "Status", "displayStatus", "DisplayStatus") || "").toLowerCase() === "in progress").length;
  const progressNotStarted = Math.max(0, progressRecords.length - progressCompleted - progressInProgress);
  const overallProgress = progressRecords.length ? Math.round(progressRecords.reduce((sum, row) => sum + Math.max(0, Math.min(100, Number(read(row, "progressPercentage", "ProgressPercentage") || 0))), 0) / progressRecords.length) : 0;
  const subjects = useMemo(() => [...new Map(records.map((row) => [String(read(row, "subjectId", "SubjectId")), {
    id: read(row, "subjectId", "SubjectId"), name: read(row, "subjectName", "SubjectName"), code: read(row, "subjectCode", "SubjectCode"),
  }])).values()].filter((subject) => subject.id && subject.name), [records]);
  const detailChapters = read(detail, "chapters", "Chapters");
  const subtitle = [read(student, "academicLevelName", "AcademicLevelName"), read(student, "groupName", "GroupName"), read(student, "programName", "ProgramName")].filter(Boolean).join(" · ") || "Published syllabi for your academic program.";

  const downloadPdf = async () => {
    if (!read(detail, "hasPdf", "HasPdf") || pdfBusy) return;
    setPdfBusy(true);
    try {
      const blob = await syllabusApi.downloadPdf(detail.syllabusId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = read(detail, "pdfFileName", "PdfFileName") || "syllabus.pdf";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (requestError) {
      setDetailError(getApiErrorMessage(requestError));
    } finally { setPdfBusy(false); }
  };

  if (profileLoading || loading) return <div className="sp-page sp-syllabus-page"><SkeletonPage variant="table" columns={6} rows={5} /></div>;
  return <div className="sp-page sp-syllabus-page">
    {showPageHeader ? <StudentPageHeader title={pageTitle} subtitle={subtitle} icon={BookOpen} /> : null}
    {profileError || error ? <div className="sp-api-state is-error" role="alert">{profileError || error}</div> : null}
    {!profileError && !error && <>
      <div className="sp-syllabus-tabs" role="tablist" aria-label="Syllabus views">
        <button type="button" role="tab" aria-selected={activeTab === "syllabus"} className={activeTab === "syllabus" ? "is-active" : ""} onClick={() => setActiveTab("syllabus")}><BookOpen size={16} /> My Syllabus</button>
        <button type="button" role="tab" aria-selected={activeTab === "progress"} className={activeTab === "progress" ? "is-active" : ""} onClick={() => setActiveTab("progress")}><Eye size={16} /> Progress Tracking</button>
      </div>
      {activeTab === "syllabus" ? <>
      <StudentCard className="sp-syllabus-card" title="Published Syllabi" subtitle="View chapters and topics assigned to your academic program.">
        <div className="sp-syllabus-filters"><label className="sp-syllabus-search-field"><span className="sp-sr-only">Search syllabi</span><span className="sp-syllabus-search-control"><Search size={16} aria-hidden="true" /><input aria-label="Search syllabi" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Subject or syllabus title" /></span></label><label className="sp-syllabus-subject-field"><span>Subject</span><select aria-label="Filter by subject" value={subjectFilter} onChange={(event) => { setSubjectFilter(event.target.value); setPage(1); }}><option value="">All subjects</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}{subject.code ? ` (${subject.code})` : ""}</option>)}</select></label></div>
        {!records.length ? <StudentEmptyState icon={BookOpen} title="No published syllabus available" text="A published syllabus has not been added for your current group and program yet." /> : !pageRows.length ? <StudentEmptyState icon={BookOpen} title="No matching syllabus" text="Try a different search or subject filter." /> : <>
          <div className="sp-table-wrap"><table className="sp-table"><thead><tr><th>Subject</th><th>Syllabus</th><th>Version</th><th>Chapters</th><th>Topics</th><th>Updated</th><th>Action</th></tr></thead><tbody>{pageRows.map((row) => <tr key={read(row, "syllabusId", "SyllabusId")}><td><strong>{read(row, "subjectName", "SubjectName")}</strong>{read(row, "subjectCode", "SubjectCode") ? <small>{read(row, "subjectCode", "SubjectCode")}</small> : null}</td><td>{read(row, "title", "Title") || "—"}</td><td>{read(row, "version", "Version") || "—"}</td><td>{read(row, "chapterCount", "ChapterCount") ?? "—"}</td><td>{read(row, "topicCount", "TopicCount") ?? "—"}</td><td>{formatDate(read(row, "lastUpdated", "LastUpdated"))}</td><td><button className="sp-btn" type="button" onClick={() => setDetail({ syllabusId: read(row, "syllabusId", "SyllabusId"), hasPdf: Boolean(read(row, "hasPdf", "HasPdf")), pdfFileName: read(row, "pdfFileName", "PdfFileName"), title: read(row, "title", "Title") })}><Eye size={15} /> View</button></td></tr>)}</tbody></table></div>
          <div className="sp-pagination"><span>Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, visibleRows.length)} of {visibleRows.length}</span><div><button type="button" className="sp-btn" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button><span>Page {page} of {totalPages}</span><button type="button" className="sp-btn" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>Next</button></div></div>
        </>}
      </StudentCard>
      </> : <StudentCard className="sp-syllabus-card" title="Syllabus Progress" subtitle="Read-only teaching progress for your current section.">
        {progressLoading ? <div role="status" className="sp-api-state">Loading syllabus progress…</div> : progressError ? <div className="sp-api-state is-error" role="alert">{progressError}</div> : !progressRecords.length ? <StudentEmptyState icon={BookOpen} title="No progress available" text="Teaching progress has not been recorded for your section yet." /> : <>
          <div className="sp-progress-summary" aria-label="Syllabus progress summary">
            <article><span>Planned Chapters</span><strong>{progressRecords.length}</strong></article>
            <article><span>Completed</span><strong>{progressCompleted}</strong></article>
            <article><span>In Progress</span><strong>{progressInProgress}</strong></article>
            <article><span>Not Started</span><strong>{progressNotStarted}</strong></article>
            <article><span>Overall Progress</span><strong>{overallProgress}%</strong></article>
          </div>
          <div className="sp-table-wrap"><table className="sp-table"><thead><tr><th>Subject</th><th>Chapter</th><th>Topics Covered</th><th>Progress</th><th>Status</th><th>Planned Completion</th><th>Completed On</th></tr></thead><tbody>{progressPageRows.map((row) => { const topicCount = Number(read(row, "topicCount", "TopicCount") || 0); const completedCount = Number(read(row, "completedTopicCount", "CompletedTopicCount") || 0); const percentage = Math.max(0, Math.min(100, Number(read(row, "progressPercentage", "ProgressPercentage") || 0))); return <tr key={read(row, "teachingPlanId", "TeachingPlanId")}><td>{read(row, "subjectName", "SubjectName") || "—"}</td><td>{read(row, "chapterSequenceNo", "ChapterSequenceNo")}. {read(row, "chapterName", "ChapterName")}</td><td>{completedCount} / {topicCount}</td><td><div className="sp-progress-cell"><span>{percentage}%</span><div><i style={{ width: `${percentage}%` }} /></div></div></td><td><span className="sp-badge">{read(row, "displayStatus", "DisplayStatus", "status", "Status") || "Not Started"}</span></td><td>{formatDate(read(row, "plannedCompletionDate", "PlannedCompletionDate"))}</td><td>{formatDate(read(row, "actualCompletionDate", "ActualCompletionDate"))}</td></tr>; })}</tbody></table></div>
          <div className="sp-pagination"><span>Showing {(progressPage - 1) * PAGE_SIZE + 1}–{Math.min(progressPage * PAGE_SIZE, progressRecords.length)} of {progressRecords.length}</span><div><button type="button" className="sp-btn" disabled={progressPage <= 1} onClick={() => setProgressPage((current) => current - 1)}>Previous</button><span>Page {progressPage} of {progressTotalPages}</span><button type="button" className="sp-btn" disabled={progressPage >= progressTotalPages} onClick={() => setProgressPage((current) => current + 1)}>Next</button></div></div>
        </>}
      </StudentCard>}
    </>}
    {detail ? <section className="sp-card sp-syllabus-detail" aria-label="Syllabus details"><header className="sp-card-head"><div><h2>{read(detail, "title", "Title") || "Syllabus Details"}</h2><p>{read(detail, "subjectName", "SubjectName") || "Subject"} · {read(detail, "version", "Version") || ""}</p></div><button className="sp-btn" type="button" onClick={() => { setDetail(null); setDetailError(""); }} aria-label="Close syllabus details"><X size={16} /> Close</button></header><div className="sp-card-body">{detailLoading ? <p role="status">Loading syllabus chapters…</p> : detailError ? <div className="sp-api-state is-error" role="alert">{detailError}</div> : detail ? <>
      {read(detail, "description", "Description") ? <p>{read(detail, "description", "Description")}</p> : null}
      {read(detail, "hasPdf", "HasPdf") ? <button type="button" className="sp-btn" disabled={pdfBusy} onClick={downloadPdf}><Download size={15} /> {pdfBusy ? "Preparing PDF…" : "Download official PDF"}</button> : null}
      {Array.isArray(detailChapters) && detailChapters.length ? <div className="sp-syllabus-chapters">{detailChapters.map((chapter, index) => { const topics = read(chapter, "topics", "Topics") || []; return <details key={read(chapter, "chapterId", "ChapterId") || index}><summary><strong>{read(chapter, "sequenceNo", "SequenceNo") || index + 1}. {read(chapter, "chapterName", "ChapterName")}</strong><span>{topics.length} topics · {read(chapter, "estimatedPeriods", "EstimatedPeriods") ?? 0} periods</span></summary>{read(chapter, "description", "Description") ? <p>{read(chapter, "description", "Description")}</p> : null}<ol>{topics.map((topic, topicIndex) => <li key={read(topic, "topicId", "TopicId") || topicIndex}>{read(topic, "topicName", "TopicName")}</li>)}</ol></details>; })}</div> : <StudentEmptyState icon={BookOpen} title="No chapters available" text="This published syllabus does not contain chapter details yet." />}
    </> : null}</div></section> : null}
  </div>;
}
