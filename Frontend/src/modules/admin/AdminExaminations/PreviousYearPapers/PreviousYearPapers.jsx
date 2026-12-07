import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  MoreVertical,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { ConfirmDialog, Modal } from "../../../../shared/components/Ui.jsx";
import {
  ALLOWED_PAPER_EXTENSIONS,
  ALLOWED_PAPER_MIME_TYPES,
  MAX_PAPER_FILE_SIZE_BYTES,
  downloadExamPaper,
  fetchExamPaperBlob,
  formatFileSize,
  getApiErrorMessage,
  isPreviewableImage,
  isPreviewablePdf,
  sortPapersByRecentUpload,
} from "./examPaperService";
import "./PreviousYearPapers.css";

const DEFAULT_PAGE_SIZE = 5;

const formatTimestamp = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const renderStatusBadge = (status) => {
  if (!status) {
    return <span className="pyp-status-pill pyp-status-unknown">—</span>;
  }
  if (status === "Uploaded") {
    return <span className="pyp-status-pill pyp-status-uploaded">Uploaded</span>;
  }
  if (status === "Partially Uploaded") {
    return <span className="pyp-status-pill pyp-status-partial">Partially Uploaded</span>;
  }
  return <span className="pyp-status-pill pyp-status-not-uploaded">Not Uploaded</span>;
};

export default function PreviousYearPapers({
  records = [],
  loading = false,
  onOpenUpload,
  onDeleteFile,
  onReplaceFile,
  showToast,
}) {
  const previewUrlRef = useRef(null);
  const replaceInputRef = useRef(null);
  const replaceTargetRef = useRef(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [examYearFilter, setExamYearFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [programFilter, setProgramFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [isCustomPageSize, setIsCustomPageSize] = useState(false);
  const [customPageSizeInput, setCustomPageSizeInput] = useState(String(DEFAULT_PAGE_SIZE));

  const [previewState, setPreviewState] = useState(null);
  const [replacingFile, setReplacingFile] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null); // { recordId, file }
  const [deletingFile, setDeletingFile] = useState(false);
  const [moreMenu, setMoreMenu] = useState(null); // { recordId, file, top, left }

  useEffect(() => {
    if (!moreMenu) return undefined;
    const handlePointerDown = (e) => {
      if (e.target.closest?.(".pyp-more-menu") || e.target.closest?.(".cms-action-btn.more")) {
        return;
      }
      setMoreMenu(null);
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setMoreMenu(null);
    };
    const handleScroll = () => setMoreMenu(null);
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [moreMenu]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const categoryOptions = useMemo(() => {
    const set = new Set(["Board Exams", "Competitive"]);
    records.forEach((row) => {
      if (row.examCategory && row.examCategory !== "—") {
        set.add(String(row.examCategory));
      }
    });
    return Array.from(set);
  }, [records]);

  const examYearOptions = useMemo(() => {
    const set = new Set();
    records.forEach((row) => {
      if (row.examinationYear && row.examinationYear !== "—") {
        set.add(String(row.examinationYear));
      }
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [records]);

  const groupOptions = useMemo(() => {
    const set = new Set();
    records.forEach((row) => {
      if (row.groupName) set.add(String(row.groupName));
    });
    return Array.from(set).sort();
  }, [records]);

  const programOptions = useMemo(() => {
    const set = new Set();
    records.forEach((row) => {
      if (groupFilter && String(row.groupName) !== groupFilter) return;
      if (Array.isArray(row.programNames) && row.programNames.length > 0) {
        row.programNames.forEach((name) => {
          if (name) set.add(String(name));
        });
      } else if (row.programName) {
        set.add(String(row.programName));
      }
    });
    return Array.from(set).sort();
  }, [records, groupFilter]);

  const subjectOptions = useMemo(() => {
    const set = new Set();
    records.forEach((row) => {
      if (row.subjectName && row.subjectName !== "—") {
        set.add(String(row.subjectName));
      }
    });
    return Array.from(set).sort();
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = records.filter((row) => {
      if (q) {
        const haystack = [
          row.examinationName,
          row.examinationCode,
          row.examCategory,
          row.subjectName,
          row.subjectCode,
          ...(Array.isArray(row.files) ? row.files.map((f) => f.fileName) : []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (categoryFilter && String(row.examCategory) !== categoryFilter) {
        return false;
      }

      if (examYearFilter && String(row.examinationYear) !== examYearFilter) {
        return false;
      }

      if (groupFilter && String(row.groupName) !== groupFilter) {
        return false;
      }

      if (programFilter) {
        const rowPrograms =
          Array.isArray(row.programNames) && row.programNames.length > 0
            ? row.programNames.map(String)
            : row.programName
            ? [String(row.programName)]
            : [];
        if (!rowPrograms.includes(programFilter)) return false;
      }

      if (subjectFilter && String(row.subjectName) !== subjectFilter) {
        return false;
      }

      return true;
    });

    return sortPapersByRecentUpload(filtered);
  }, [
    records,
    searchQuery,
    categoryFilter,
    examYearFilter,
    groupFilter,
    programFilter,
    subjectFilter,
  ]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, categoryFilter, examYearFilter, groupFilter, programFilter, subjectFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRecords = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, safePage, pageSize]);

  const rangeStart = filteredRecords.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(filteredRecords.length, safePage * pageSize);

  const hasActiveFilters = Boolean(
    searchQuery ||
      categoryFilter ||
      examYearFilter ||
      groupFilter ||
      programFilter ||
      subjectFilter
  );

  const clearFilters = () => {
    setSearchQuery("");
    setCategoryFilter("");
    setExamYearFilter("");
    setGroupFilter("");
    setProgramFilter("");
    setSubjectFilter("");
  };

  const closePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewState(null);
  };

  const handlePreviewFile = async (file, examinationName = "", fileIndex = 0, recordId = null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }

    setPreviewState({
      recordId,
      file,
      examinationName,
      fileIndex,
      url: "",
      loading: true,
      error: "",
    });
    try {
      const blob = await fetchExamPaperBlob(file);
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreviewState({
        recordId,
        file,
        examinationName,
        fileIndex,
        url,
        loading: false,
        error: "",
      });
    } catch (err) {
      setPreviewState({
        recordId,
        file,
        examinationName,
        fileIndex,
        url: "",
        loading: false,
        error: getApiErrorMessage(err, "Failed to load file preview."),
      });
    }
  };

  const triggerReplaceFile = (recordId, file) => {
    if (replacingFile) return;
    replaceTargetRef.current = { recordId, file };
    replaceInputRef.current?.click();
  };

  const handleReplaceFileSelect = async (e) => {
    const newFile = e.target.files?.[0];
    e.target.value = "";
    const target = replaceTargetRef.current;
    replaceTargetRef.current = null;
    if (!newFile || !target || replacingFile) return;

    const lowerName = newFile.name.toLowerCase();
    const hasValidExt = ALLOWED_PAPER_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    const hasValidMime = !newFile.type || ALLOWED_PAPER_MIME_TYPES.has(newFile.type);

    if (!hasValidExt || !hasValidMime) {
      showToast?.(`"${newFile.name}" is not a valid PDF file. Only PDF format is allowed.`, "error");
      return;
    }
    if (newFile.size > MAX_PAPER_FILE_SIZE_BYTES) {
      showToast?.(`"${newFile.name}" exceeds the 20 MB maximum file size.`, "error");
      return;
    }

    setReplacingFile(true);
    try {
      await onReplaceFile?.(target.recordId, target.file.id, newFile);
      showToast?.(`Replaced "${target.file.fileName}" successfully.`, "success");
    } catch (err) {
      showToast?.(getApiErrorMessage(err, "Failed to replace question paper file."), "error");
    } finally {
      setReplacingFile(false);
    }
  };

  const handleDownloadFile = async (file, examinationName = "", fileIndex = 0) => {
    setDownloadingId(file.id);
    try {
      await downloadExamPaper(file, examinationName, fileIndex);
    } catch (err) {
      showToast?.(getApiErrorMessage(err, "Failed to download question paper."), "error");
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="cms-card pyp-list-card">
      <div className="pyp-table-toolbar">
        <div className="pyp-filters">
          <div className="pyp-search-wrap">
            <Search size={15} className="pyp-search-icon" />
            <input
              type="text"
              autoComplete="off"
              className="pyp-search-input"
              placeholder="Search by exam name, file name, or subject..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="pyp-clear-search"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
    </div>

          <select
            className="pyp-filter-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by exam category"
          >
            <option value="">All Categories</option>
            {categoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            className="pyp-filter-select"
            value={examYearFilter}
            onChange={(e) => setExamYearFilter(e.target.value)}
            aria-label="Filter by examination year"
          >
            <option value="">All Exam Years</option>
            {examYearOptions.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>

          <select
            className="pyp-filter-select"
            value={groupFilter}
            onChange={(e) => {
              setGroupFilter(e.target.value);
              setProgramFilter("");
            }}
            aria-label="Filter by group"
          >
            <option value="">All Groups</option>
            {groupOptions.map((grp) => (
              <option key={grp} value={grp}>
                {grp}
              </option>
            ))}
          </select>

          <select
            className="pyp-filter-select"
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            aria-label="Filter by program"
          >
            <option value="">All Programs</option>
            {programOptions.map((prog) => (
              <option key={prog} value={prog}>
                {prog}
              </option>
            ))}
          </select>

          <select
            className="pyp-filter-select"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter by subject"
          >
            <option value="">All Subjects</option>
            {subjectOptions.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>

          <input
            ref={replaceInputRef}
            type="file"
            accept={ALLOWED_PAPER_EXTENSIONS.join(",")}
            style={{ display: "none" }}
            onChange={handleReplaceFileSelect}
          />

          {hasActiveFilters && (
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              onClick={clearFilters}
            >
              <X size={14} /> Clear
            </button>
          )}
        </div>
      </div>

      {loading && records.length === 0 ? (
        <div className="pyp-empty-state">
          <div className="pyp-empty-icon">
            <FileText size={24} />
    </div>
          <h4>Loading previous year exam papers...</h4>
          <p>Fetching question paper records from the server.</p>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="pyp-empty-state">
          <div className="pyp-empty-icon">
            <FileText size={24} />
    </div>
          <h4>
            {records.length === 0
              ? "No previous year exam papers uploaded yet"
              : "No matching question papers found"}
          </h4>
          <p>
            {records.length === 0
              ? "Upload previous year question papers by examination, subject, and year so administrators can preview and download them from one place."
              : "Try clearing or adjusting your search query and filters."}
          </p>
          {records.length === 0 && (
            <button
              type="button"
              className="cms-btn cms-btn-primary"
              style={{ marginTop: 8 }}
              onClick={onOpenUpload}
            >
              <Upload size={15} /> Upload Exam Paper
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="cms-table-wrap">
            <table className="cms-table pyp-table">
              <thead>
                <tr>
                  <th>S.No.</th>
                  <th>Examination Name</th>
                  <th>Exam Category</th>
                  <th>Examination Year</th>
                  <th>Group / Program</th>
                  <th>Academic Level</th>
                  <th>Subject</th>
                  <th>Uploaded Papers</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedRecords.map((row, idx) => {
                  const programDisplay =
                    Array.isArray(row.programNames) && row.programNames.length > 0
                      ? row.programNames.join(", ")
                      : row.programName || "";
                  const groupProgram =
                    [row.groupName, programDisplay].filter(Boolean).join(" / ") || "—";
                  const academicLevelDisplay =
                    Array.isArray(row.academicLevelNames) && row.academicLevelNames.length > 0
                      ? row.academicLevelNames.join(", ")
                      : row.academicLevelName || "—";
                  const serialNo = (safePage - 1) * pageSize + idx + 1;

                  return (
                    <tr key={row.id}>
                      <td>{serialNo}</td>
                      <td className="cms-strong">
                        <span
                          className="pyp-truncate-cell pyp-exam-name"
                          title={row.examinationName || "—"}
                        >
                          {row.examinationName || "—"}
                        </span>
                      </td>
                      <td>
                        <span
                          className="pyp-truncate-cell"
                          title={row.examCategory || "—"}
                        >
                          {row.examCategory || "—"}
                        </span>
                      </td>
                      <td>{row.examinationYear || "—"}</td>
                      <td>
                        <span className="pyp-truncate-cell" title={groupProgram}>
                          {groupProgram}
                        </span>
                      </td>
                      <td>
                        <span
                          className="pyp-truncate-cell"
                          title={academicLevelDisplay}
                        >
                          {academicLevelDisplay}
                        </span>
                      </td>
                      <td>
                        <span
                          className="pyp-truncate-cell"
                          title={row.subjectName || "—"}
                        >
                          {row.subjectName || "—"}
                        </span>
                      </td>
                      <td>
                        {row.files.length === 0 ? (
                          <span style={{ color: "var(--cms-muted)" }}>No files</span>
                        ) : (
                          <div className="pyp-files-cell">
                            {row.files.map((file) => (
                              <div key={file.id} className="pyp-file-item" title={file.fileName}>
                                <FileText size={13} className="pyp-file-icon" />
                                <span className="pyp-file-name">{file.fileName}</span>
                                {file.fileSize > 0 && (
                                  <span className="pyp-file-size">
                                    {formatFileSize(file.fileSize)}
                                  </span>
                                )}
                        </div>
                            ))}
                    </div>
                        )}
                      </td>
                      <td>
                        {row.files.length === 0 ? (
                          <span style={{ color: "var(--cms-muted)" }}>—</span>
                        ) : (
                          <div className="pyp-actions-cell">
                            {row.files.map((file, fileIdx) => {
                              const menuKey = `${row.id}_${file.id}`;
                              const isOpen = moreMenu?.key === menuKey;
                              return (
                                <div key={file.id} className="pyp-file-action-row">
                                  <button
                                    type="button"
                                    className="cms-action-btn view"
                                    onClick={() =>
                                      handlePreviewFile(file, row.examinationName, fileIdx, row.id)
                                    }
                                    title={`Preview: ${file.fileName}`}
                                    aria-label={`Preview ${file.fileName}`}
                                  >
                                    <Eye size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    className="cms-action-btn print"
                                    onClick={() =>
                                      handleDownloadFile(file, row.examinationName, fileIdx)
                                    }
                                    disabled={downloadingId === file.id}
                                    title={`Download: ${file.fileName}`}
                                    aria-label={`Download ${file.fileName}`}
                                  >
                                    <Download size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    className="cms-action-btn more"
                                    aria-label="More actions"
                                    title="More actions"
                                    aria-haspopup="menu"
                                    aria-expanded={isOpen}
                                    onClick={(event) => {
                                      if (isOpen) {
                                        setMoreMenu(null);
                                        return;
                                      }
                                      const rect = event.currentTarget.getBoundingClientRect();
                                      const openAbove = rect.bottom + 100 > window.innerHeight;
                                      setMoreMenu({
                                        key: menuKey,
                                        recordId: row.id,
                                        file,
                                        top: openAbove ? rect.top - 92 : rect.bottom + 6,
                                        left: Math.max(8, rect.right - 170),
                                      });
                                    }}
                                  >
                                    <MoreVertical size={15} />
                                  </button>
                          </div>
                              );
                            })}
                    </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
    </div>

          <div className="cms-pagination">
            <span className="cms-page-info">
              Showing {rangeStart}–{rangeEnd} of {filteredRecords.length} records
            </span>
            <div className="cms-pagination-actions">
              <div className="pyp-page-size-wrap">
                <span className="pyp-page-size-label">Per page:</span>
                <select
                  className="pyp-page-size-select"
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
                    className="pyp-page-size-custom-input"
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
                className="cms-page-btn"
                disabled={safePage === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="pyp-page-counter">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                className="cms-page-btn"
                disabled={safePage === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      {previewState && (
        <Modal
          title={`Preview: ${previewState.file.fileName}`}
          className="pyp-preview-modal"
          onClose={closePreview}
        >
          <div className="pyp-preview-body">
            {previewState.loading ? (
              <div className="pyp-preview-fallback">Loading file preview...</div>
            ) : previewState.error ? (
              <div className="pyp-preview-fallback">
                <AlertCircle size={28} />
                <div>{previewState.error}</div>
        </div>
            ) : isPreviewablePdf(previewState.file.mimeType, previewState.file.fileName) ? (
              <iframe
                title={previewState.file.fileName}
                src={`${previewState.url}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
                className="pyp-preview-frame"
              />
            ) : isPreviewableImage(previewState.file.mimeType, previewState.file.fileName) ? (
              <img
                src={previewState.url}
                alt={previewState.file.fileName}
                className="pyp-preview-img"
              />
            ) : (
              <div className="pyp-preview-fallback">
                <FileText size={32} />
                <div>
                  <strong>{previewState.file.fileName}</strong>
          </div>
                <div>
                  Inline preview is unavailable for this file format. Use Download to open it locally.
          </div>
        </div>
            )}
    </div>
        </Modal>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete question paper?"
          message={`Are you sure you want to delete "${deleteTarget.file.fileName}"?`}
          confirmLabel={deletingFile ? "Deleting..." : "Delete"}
          danger
          onCancel={() => !deletingFile && setDeleteTarget(null)}
          onConfirm={async () => {
            if (deletingFile) return;
            setDeletingFile(true);
            try {
              await onDeleteFile?.(deleteTarget.recordId, deleteTarget.file.id);
              showToast?.(`Deleted "${deleteTarget.file.fileName}".`, "success");
              setDeleteTarget(null);
            } catch (err) {
              showToast?.(getApiErrorMessage(err, "Failed to delete question paper file."), "error");
            } finally {
              setDeletingFile(false);
            }
          }}
        />
      )}
      {moreMenu && typeof document !== "undefined"
        ? createPortal(
            <div
              className="pyp-more-menu"
              role="menu"
              style={{ top: moreMenu.top, left: moreMenu.left }}
            >
              <button
                type="button"
                className="pyp-more-item"
                role="menuitem"
                onClick={() => {
                  const { recordId, file } = moreMenu;
                  setMoreMenu(null);
                  triggerReplaceFile(recordId, file);
                }}
              >
                <RefreshCw size={15} aria-hidden="true" /> Replace File
              </button>
              <button
                type="button"
                className="pyp-more-item danger"
                role="menuitem"
                onClick={() => {
                  const { recordId, file } = moreMenu;
                  setMoreMenu(null);
                  setDeleteTarget({ recordId, file });
                }}
              >
                <Trash2 size={15} aria-hidden="true" /> Delete File
              </button>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
