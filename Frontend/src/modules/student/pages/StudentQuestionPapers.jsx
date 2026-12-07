import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Eye, FileText, Search } from "lucide-react";
import { getApiErrorMessage } from "@/api/axios.js";
import { Modal, SkeletonPage, Toast } from "@/shared/components/Ui.jsx";
import StudentCard from "../components/StudentCard.jsx";
import StudentDataTable from "../components/StudentDataTable.jsx";
import StudentEmptyState from "../components/StudentEmptyState.jsx";
import StudentPageHeader from "../components/StudentPageHeader.jsx";
import "./StudentQuestionPapers.css";
import { useStudentProfile } from "../context/StudentProfileContext.jsx";
import { downloadExamPaper, fetchExamPaperBlob, getPreviousYearPapers, isPreviewableImage, isPreviewablePdf } from "../../admin/AdminExaminations/PreviousYearPapers/examPaperService.js";

const DEFAULT_PAGE_SIZE = 5;
export default function StudentQuestionPapers() {
  const { profile: student, loading: profileLoading, error: profileError } = useStudentProfile();
  const [papers, setPapers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [isCustomPageSize, setIsCustomPageSize] = useState(false);
  const [customPageSizeInput, setCustomPageSizeInput] = useState(String(DEFAULT_PAGE_SIZE));
  const [toast, setToast] = useState(null);
  const [previewState, setPreviewState] = useState(null);
  const previewUrlRef = useRef(null);

  useEffect(() => {
    if (profileLoading) return undefined;
    if (!student?.campusId) {
      setPapers([]);
      setLoading(false);
      setError(profileError || "Your campus details are unavailable. Please contact the college office.");
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    getPreviousYearPapers({ campusId: student.campusId, boardId: student.boardId, academicYearId: student.academicYearId }, controller.signal)
      .then((rows) => { if (!controller.signal.aborted) setPapers(rows); })
      .catch((err) => { if (!controller.signal.aborted) { setError(getApiErrorMessage(err, "Unable to load previous year papers.")); setPapers([]); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [profileLoading, profileError, student?.campusId, student?.boardId, student?.academicYearId]);

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return papers.flatMap((record) => (record.files || []).map((file, fileIndex) => ({ record, file, fileIndex })))
      .filter(({ record, file }) => !query || [record.examinationName, record.examCategory, record.examinationYear, record.groupName, record.programName, record.academicLevelName, record.subjectName, file.fileName].some((value) => String(value || "").toLowerCase().includes(query)));
  }, [papers, search]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = rows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const rangeStart = rows.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(rows.length, safePage * pageSize);
  const closePreview = () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setPreviewState(null);
  };
  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
  }, []);
  const preview = async ({ record, file }) => {
    closePreview();
    setPreviewState({ record, file, url: "", loading: true, error: "" });
    try {
      const blob = await fetchExamPaperBlob(file);
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreviewState({ record, file, url, loading: false, error: "" });
    } catch (err) { setPreviewState({ record, file, url: "", loading: false, error: getApiErrorMessage(err, "Unable to preview this paper.") }); }
  };
  const download = async ({ record, file, fileIndex }) => {
    try { await downloadExamPaper(file, record.examinationName, fileIndex); }
    catch (err) { setToast({ message: getApiErrorMessage(err, "Unable to download this paper."), type: "error" }); }
  };

  if (profileLoading || loading) return <div className="sp-page"><SkeletonPage variant="table" columns={9} rows={6} /></div>;
  if (error) return <div className="sp-page"><StudentPageHeader title="Previous Year Papers" subtitle="Browse and download previous year examination question papers." /><StudentEmptyState icon={FileText} title="Papers could not be loaded" text={error} /></div>;

  return <div className="sp-page">
    <div style={{ display: "flex", flexDirection: "row", gap: "1rem", justifyContent: "space-between" }}>
      <StudentPageHeader title="Previous Year Papers" subtitle="Browse, preview, and download previous year examination question papers." />
      <div className="sp-paper-search"><Search size={18} /><input aria-label="Search previous year papers" placeholder="Search examination, year, group, program, or subject..." value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></div>
    </div>

    {rows.length ? <StudentDataTable columns={["S.No.", "Examination Name", "Exam Category", "Examination Year", "Group / Program", "Academic Level", "Subject", "Uploaded Paper", "Actions"]} rows={pageRows} empty="No previous year question papers have been uploaded for your campus yet." renderCell={(value, row, column, index) => {
      const { record, file } = row;
      if (index === 0) return (safePage - 1) * pageSize + pageRows.indexOf(row) + 1;
      if (index === 1) return record.examinationName;
      if (index === 2) return record.examCategory;
      if (index === 3) return record.examinationYear;
      if (index === 4) return [record.groupName, record.programName].filter(Boolean).join(" / ") || "—";
      if (index === 5) return record.academicLevelName;
      if (index === 6) return record.subjectName;
      if (index === 7) return <span className="sp-paper-file"><FileText size={16} />{file.fileName}</span>;
      return <span className="sp-paper-actions"><button className="sp-btn" aria-label={`Preview ${file.fileName}`} title="Preview" onClick={() => preview(row)}><Eye size={16} /></button><button className="sp-btn" aria-label={`Download ${file.fileName}`} title="Download" onClick={() => download(row)}><Download size={16} /></button></span>;
    }} /> : <StudentEmptyState icon={FileText} title={search ? "No matching papers" : "No previous year papers available"} text={search ? "Try changing your search terms." : "Previous year question papers uploaded for your campus will appear here."} />}
    {rows.length > 0 ? (
      <footer className="sp-paper-pagination">
        <span className="sp-paper-page-info">
          Showing {rangeStart}–{rangeEnd} of {rows.length} records
        </span>
        <div className="sp-paper-pagination-actions">
          <div className="sp-paper-page-size-wrap">
            <span className="sp-paper-page-size-label">Per page:</span>
            <select
              className="sp-paper-page-size-select"
              aria-label="Papers per page"
              value={isCustomPageSize ? "custom" : pageSize}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "custom") {
                  setIsCustomPageSize(true);
                  setCustomPageSizeInput(String(pageSize));
                } else {
                  setIsCustomPageSize(false);
                  setPageSize(Number(val));
                  setPage(1);
                }
              }}
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={15}>15</option>
              <option value={25}>25</option>
              <option value="custom">Custom</option>
            </select>
            {isCustomPageSize && (
              <input
                type="number"
                min="1"
                max="200"
                className="sp-paper-page-size-custom-input"
                value={customPageSizeInput}
                placeholder="Qty"
                aria-label="Custom papers per page"
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomPageSizeInput(val);
                  const num = parseInt(val, 10);
                  if (Number.isInteger(num) && num > 0) {
                    setPageSize(Math.min(num, 200));
                    setPage(1);
                  }
                }}
              />
            )}
          </div>
          <button
            type="button"
            className="sp-paper-page-btn"
            disabled={safePage <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            Previous
          </button>
          <span className="sp-paper-page-counter">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            className="sp-paper-page-btn"
            disabled={safePage >= totalPages}
            onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
          >
            Next
          </button>
        </div>
      </footer>
    ) : null}
    {previewState ? <Modal title={`Preview: ${previewState.file.fileName}`} className="sp-paper-preview-modal" onClose={closePreview} footer={<button className="sp-btn" onClick={() => download({ record: previewState.record, file: previewState.file, fileIndex: 0 })}><Download size={15} /> Download Paper</button>}>
      <div className="sp-paper-preview-body">{previewState.loading ? <div className="sp-paper-preview-fallback">Loading paper preview...</div> : previewState.error ? <div className="sp-paper-preview-fallback">{previewState.error}</div> : isPreviewablePdf(previewState.file.mimeType, previewState.file.fileName) ? <iframe title={previewState.file.fileName} src={`${previewState.url}#toolbar=0&navpanes=0&view=FitH`} className="sp-paper-preview-frame" /> : isPreviewableImage(previewState.file.mimeType, previewState.file.fileName) ? <img src={previewState.url} alt={previewState.file.fileName} className="sp-paper-preview-image" /> : <div className="sp-paper-preview-fallback">Inline preview is unavailable for this file format. Use Download to open it.</div>}</div>
    </Modal> : null}
    {toast ? <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} /> : null}
  </div>;
}
