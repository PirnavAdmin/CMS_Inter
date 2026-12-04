import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { ConfirmDialog, Modal } from "../../../../shared/components/Ui.jsx";
import {
  ALLOWED_PAPER_EXTENSIONS,
  ALLOWED_PAPER_MIME_TYPES,
  MAX_PAPER_FILE_SIZE_BYTES,
  buildPaperDownloadFilename,
  buildSequentialPaperFilename,
  downloadExamPaper,
  fetchExamPaperBlob,
  formatFileSize,
  getAcademicLevelsForBoard,
  getApiErrorMessage,
  isPreviewablePdf,
  uploadExamPapers,
} from "./examPaperService";
import "./UploadExamPaper.css";

const EXAM_CATEGORY_OPTIONS = ["Board Exams", "Competitive", "Others"];

const getOptionId = (item) => String(item?.id ?? item?.value ?? "");
const getOptionLabel = (item) =>
  item?.name || item?.title || item?.label || item?.yearName || item?.code || `Item ${getOptionId(item)}`;

const getBaseFileName = (record) => {
  if (!record) return "";
  if (record.baseFileName) return record.baseFileName;
  const first = record.files?.[0]?.fileName || "";
  return first.replace(/_\d+\.pdf$/i, "").replace(/\.pdf$/i, "");
};

export default function UploadExamPaper({
  effectiveCampusId = "",
  selectedBoardId = "",
  selectedAcademicYearId = "",
  academicYears = [],
  groups = [],
  programs = [],
  academicLevels = [],
  subjects = [],
  editingRecord = null,
  onBack,
  onUploadSuccess,
  showToast,
}) {
  const fileInputRef = useRef(null);
  const previewUrlRef = useRef(null);
  const programMenuRef = useRef(null);
  const levelMenuRef = useRef(null);
  const yearMenuRef = useRef(null);

  const currentCalendarYear = new Date().getFullYear();
  const maxAllowedYear = currentCalendarYear;

  const navbarBoardId = selectedBoardId ? String(selectedBoardId) : "";
  const navbarAcademicYearId = selectedAcademicYearId ? String(selectedAcademicYearId) : "";

  const initialCategoryType = editingRecord
    ? EXAM_CATEGORY_OPTIONS.includes(editingRecord.examCategoryType || editingRecord.examCategory)
      ? editingRecord.examCategoryType || editingRecord.examCategory
      : "Others"
    : "";
  const initialCustomCategory =
    editingRecord && initialCategoryType === "Others"
      ? editingRecord.examCategory || ""
      : "";

  const [examCategory, setExamCategory] = useState(initialCategoryType);
  const [customCategory, setCustomCategory] = useState(initialCustomCategory);
  const [examinationYear, setExaminationYear] = useState(
    editingRecord?.examinationYear && editingRecord.examinationYear !== "—"
      ? String(editingRecord.examinationYear)
      : ""
  );
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const [yearWindowEnd, setYearWindowEnd] = useState(() => {
    const parsed = Number(editingRecord?.examinationYear);
    if (Number.isFinite(parsed) && parsed > 1900 && parsed <= maxAllowedYear) {
      return Math.min(maxAllowedYear, parsed + 5);
    }
    return maxAllowedYear;
  });
  const [examinationName, setExaminationName] = useState(
    editingRecord?.examinationName && editingRecord.examinationName !== "—"
      ? editingRecord.examinationName
      : ""
  );
  const [groupId, setGroupId] = useState(editingRecord?.groupId ? String(editingRecord.groupId) : "");
  const [selectedProgramIds, setSelectedProgramIds] = useState(
    Array.isArray(editingRecord?.programIds) ? editingRecord.programIds.map(String) : []
  );
  const [programDropdownOpen, setProgramDropdownOpen] = useState(false);
  const [selectedAcademicLevelIds, setSelectedAcademicLevelIds] = useState(
    Array.isArray(editingRecord?.academicLevelIds) ? editingRecord.academicLevelIds.map(String) : []
  );
  const [levelDropdownOpen, setLevelDropdownOpen] = useState(false);
  const [subjectId, setSubjectId] = useState(editingRecord?.subjectId ? String(editingRecord.subjectId) : "");
  const [fileName, setFileName] = useState(getBaseFileName(editingRecord));

  const [boardLevels, setBoardLevels] = useState(() =>
    academicLevels.filter(
      (lvl) => !navbarBoardId || !lvl.boardId || String(lvl.boardId) === navbarBoardId
    )
  );
  const [loadingLevels, setLoadingLevels] = useState(false);

  const [existingFiles, setExistingFiles] = useState(() =>
    Array.isArray(editingRecord?.files)
      ? editingRecord.files.filter((f) => f && !f.rawFile)
      : []
  );
  const [selectedFiles, setSelectedFiles] = useState(() =>
    Array.isArray(editingRecord?.files)
      ? editingRecord.files.map((f) => f.rawFile).filter(Boolean)
      : []
  );
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState("");

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [previewTarget, setPreviewTarget] = useState(null);
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);

  const isCompetitive = examCategory === "Competitive";

  // Close multi-select & year picker popovers on outside click or Escape
  useEffect(() => {
    if (!programDropdownOpen && !levelDropdownOpen && !yearPickerOpen) return undefined;
    const handlePointerDown = (e) => {
      if (programMenuRef.current && !programMenuRef.current.contains(e.target)) {
        setProgramDropdownOpen(false);
      }
      if (levelMenuRef.current && !levelMenuRef.current.contains(e.target)) {
        setLevelDropdownOpen(false);
      }
      if (yearMenuRef.current && !yearMenuRef.current.contains(e.target)) {
        setYearPickerOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setProgramDropdownOpen(false);
        setLevelDropdownOpen(false);
        setYearPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [programDropdownOpen, levelDropdownOpen, yearPickerOpen]);

  // Load academic levels strictly for the active navbar Board
  useEffect(() => {
    let active = true;
    if (!navbarBoardId) {
      setBoardLevels(academicLevels);
      return undefined;
    }

    const loadLevels = async () => {
      setLoadingLevels(true);
      const getFallbackLevels = () => {
        const matched = academicLevels.filter(
          (lvl) => !navbarBoardId || !lvl.boardId || String(lvl.boardId) === navbarBoardId
        );
        return matched.length > 0 ? matched : academicLevels;
      };
      try {
        const levels = await getAcademicLevelsForBoard({
          campusId: effectiveCampusId,
          boardId: navbarBoardId,
        });
        if (!active) return;
        const resolved = Array.isArray(levels) && levels.length > 0 ? levels : getFallbackLevels();
        setBoardLevels(resolved);
        setSelectedAcademicLevelIds((current) =>
          current.filter((id) => resolved.some((lvl) => getOptionId(lvl) === String(id)))
        );
      } catch {
        if (!active) return;
        setBoardLevels(getFallbackLevels());
      } finally {
        if (active) setLoadingLevels(false);
      }
    };

    loadLevels();
    return () => {
      active = false;
    };
  }, [effectiveCampusId, navbarBoardId, academicLevels]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  // Deduplicated groups belonging to active navbar Board (only groups, never programs)
  const filteredGroups = useMemo(() => {
    const map = new Map();
    groups.forEach((g) => {
      if (g?.isActive === false) return;
      if (navbarBoardId && g.boardId && String(g.boardId) !== navbarBoardId) return;
      const gid = getOptionId(g);
      if (gid && !map.has(gid)) {
        map.set(gid, g);
      }
    });
    return Array.from(map.values());
  }, [groups, navbarBoardId]);

  // Programs strictly for the selected Group
  const groupPrograms = useMemo(() => {
    if (!groupId) return [];
    const selectedGroup = filteredGroups.find((g) => getOptionId(g) === String(groupId));
    const fromGroup = Array.isArray(selectedGroup?.programs) ? selectedGroup.programs : [];
    const fromMaster = programs.filter(
      (p) => p?.isActive !== false && String(p.groupId) === String(groupId)
    );
    const source = fromMaster.length > 0 ? fromMaster : fromGroup;
    const map = new Map();
    source.forEach((p) => {
      if (p?.isActive === false) return;
      const pid = getOptionId(p);
      if (pid && !map.has(pid)) {
        map.set(pid, p);
      }
    });
    return Array.from(map.values());
  }, [groupId, filteredGroups, programs]);

  const filteredSubjects = useMemo(() => {
    if (!Array.isArray(subjects)) return [];
    const narrowed = subjects.filter((subject) => {
      const sGroups = Array.isArray(subject.groupIds) ? subject.groupIds.map(String) : [];
      const sPrograms = Array.isArray(subject.programIds) ? subject.programIds.map(String) : [];
      const sLevels = Array.isArray(subject.academicLevelIds)
        ? subject.academicLevelIds.map(String)
        : [];

      if (groupId && sGroups.length > 0 && !sGroups.includes(String(groupId))) return false;
      if (
        selectedProgramIds.length > 0 &&
        sPrograms.length > 0 &&
        !selectedProgramIds.some((pid) => sPrograms.includes(String(pid)))
      ) {
        return false;
      }
      if (
        selectedAcademicLevelIds.length > 0 &&
        sLevels.length > 0 &&
        !selectedAcademicLevelIds.some((lid) => sLevels.includes(String(lid)))
      ) {
        return false;
      }
      return true;
    });
    return narrowed.length > 0 ? narrowed : subjects;
  }, [subjects, groupId, selectedProgramIds, selectedAcademicLevelIds]);

  const isDirty = useMemo(() => {
    return (
      selectedFiles.length > 0 ||
      Boolean(examCategory) ||
      Boolean(customCategory.trim()) ||
      Boolean(examinationName.trim()) ||
      Boolean(fileName.trim()) ||
      Boolean(subjectId) ||
      Boolean(examinationYear.trim()) ||
      Boolean(groupId) ||
      selectedProgramIds.length > 0 ||
      selectedAcademicLevelIds.length > 0
    );
  }, [
    selectedFiles.length,
    examCategory,
    customCategory,
    examinationName,
    fileName,
    subjectId,
    examinationYear,
    groupId,
    selectedProgramIds.length,
    selectedAcademicLevelIds.length,
  ]);

  const handleGroupChange = (value) => {
    setGroupId(value);
    setSelectedProgramIds([]);
    setProgramDropdownOpen(false);
  };

  const toggleProgramSelection = (pid) => {
    setSelectedProgramIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const allGroupProgramsSelected =
    groupPrograms.length > 0 && selectedProgramIds.length === groupPrograms.length;

  const toggleAllPrograms = () => {
    if (allGroupProgramsSelected) {
      setSelectedProgramIds([]);
    } else {
      setSelectedProgramIds(groupPrograms.map(getOptionId));
    }
  };

  const programTriggerLabel = useMemo(() => {
    if (!groupId) return "Select a group first";
    if (groupPrograms.length === 0) return "No programs available";
    if (selectedProgramIds.length === 0 || allGroupProgramsSelected) {
      return `All Programs (${groupPrograms.length})`;
    }
    if (selectedProgramIds.length <= 2) {
      return groupPrograms
        .filter((p) => selectedProgramIds.includes(getOptionId(p)))
        .map(getOptionLabel)
        .join(", ");
    }
    return `${selectedProgramIds.length} programs selected`;
  }, [groupId, groupPrograms, selectedProgramIds, allGroupProgramsSelected]);

  const toggleLevelSelection = (lid) => {
    setSelectedAcademicLevelIds((prev) =>
      prev.includes(lid) ? prev.filter((id) => id !== lid) : [...prev, lid]
    );
  };

  const allBoardLevelsSelected =
    boardLevels.length > 0 && selectedAcademicLevelIds.length === boardLevels.length;

  const toggleAllLevels = () => {
    if (allBoardLevelsSelected) {
      setSelectedAcademicLevelIds([]);
    } else {
      setSelectedAcademicLevelIds(boardLevels.map(getOptionId));
    }
  };

  const levelTriggerLabel = useMemo(() => {
    if (loadingLevels) return "Loading academic levels...";
    if (boardLevels.length === 0) return "No academic levels available";
    if (selectedAcademicLevelIds.length === 0 || allBoardLevelsSelected) {
      return `All Academic Levels (${boardLevels.length})`;
    }
    if (selectedAcademicLevelIds.length <= 2) {
      return boardLevels
        .filter((lvl) => selectedAcademicLevelIds.includes(getOptionId(lvl)))
        .map(getOptionLabel)
        .join(", ");
    }
    return `${selectedAcademicLevelIds.length} levels selected`;
  }, [loadingLevels, boardLevels, selectedAcademicLevelIds, allBoardLevelsSelected]);

  const validateAndAddFiles = (incomingList) => {
    const incoming = Array.from(incomingList || []);
    if (incoming.length === 0) return;

    const errors = [];
    const nextFiles = [...selectedFiles];

    incoming.forEach((file) => {
      const lowerName = file.name.toLowerCase();
      const hasValidExt = ALLOWED_PAPER_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
      const hasValidMime = !file.type || ALLOWED_PAPER_MIME_TYPES.has(file.type);

      if (!hasValidExt || !hasValidMime) {
        errors.push(`"${file.name}" is not a valid PDF file. Only PDF format is allowed.`);
        return;
      }

      if (file.size > MAX_PAPER_FILE_SIZE_BYTES) {
        errors.push(`"${file.name}" exceeds the 20 MB maximum file size.`);
        return;
      }

      const duplicate = nextFiles.some(
        (existing) =>
          existing.name === file.name &&
          existing.size === file.size &&
          existing.lastModified === file.lastModified
      );
      if (duplicate) {
        errors.push(`"${file.name}" is already selected.`);
        return;
      }

      nextFiles.push(file);
    });

    setSelectedFiles(nextFiles);
    setFileError(errors.join(" "));
    if (nextFiles.length > 0) {
      setFieldErrors((prev) => ({ ...prev, files: "" }));
    }
  };

  const handleRemoveFile = (indexToRemove) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setFileError("");
  };

  const handleRemoveExistingFile = (fileIdToRemove) => {
    setExistingFiles((prev) => prev.filter((f) => String(f.id) !== String(fileIdToRemove)));
    setFileError("");
  };

  const openExistingFilePreview = async (file, index) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    try {
      const blob = await fetchExamPaperBlob(file);
      const objectUrl = URL.createObjectURL(blob);
      previewUrlRef.current = objectUrl;
      setPreviewTarget({
        file,
        url: objectUrl,
        index,
        displayName: file.fileName,
      });
    } catch (err) {
      showToast?.(getApiErrorMessage(err, "Failed to load file preview."), "error");
    }
  };

  const handleDownloadExistingFile = async (file, index = 0) => {
    try {
      await downloadExamPaper(file, examinationName, index);
    } catch (err) {
      showToast?.(getApiErrorMessage(err, "Failed to download question paper."), "error");
    }
  };

  const getResolvedFileName = (file, index) =>
    buildSequentialPaperFilename(
      fileName,
      existingFiles.length + index,
      existingFiles.length + selectedFiles.length,
      file?.name
    );

  const openFilePreview = (file, index) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    const objectUrl = URL.createObjectURL(file);
    previewUrlRef.current = objectUrl;
    setPreviewTarget({
      file,
      url: objectUrl,
      index,
      displayName: getResolvedFileName(file, index),
    });
  };

  const closeFilePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewTarget(null);
  };

  const handleDownloadLocalFile = (file, url, index = 0) => {
    const downloadUrl = url || URL.createObjectURL(file);
    const resolvedName = getResolvedFileName(file, index);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = buildPaperDownloadFilename(
      { fileName: resolvedName },
      examinationName,
      index
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (!url) {
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    }
  };

  const handleBackClick = () => {
    if (uploading) return;
    if (isDirty) {
      setShowUnsavedConfirm(true);
      return;
    }
    onBack?.();
  };

  const validateForm = () => {
    const errs = {};
    if (!examCategory) {
      errs.examCategory = "Exam Category is required.";
    } else if (examCategory === "Others" && !customCategory.trim()) {
      errs.customCategory = "Custom Category is required.";
    }
    if (!examinationYear.trim()) {
      errs.examinationYear = "Examination Year is required.";
    } else if (!/^(19|20)\d{2}$/.test(examinationYear.trim())) {
      errs.examinationYear = "Select a valid 4-digit year.";
    } else if (Number(examinationYear.trim()) > currentCalendarYear) {
      errs.examinationYear = `Future years (after ${currentCalendarYear}) are not allowed.`;
    }
    if (!examinationName.trim()) {
      errs.examinationName = "Examination name is required.";
    }
    if (!isCompetitive && !subjectId) {
      errs.subjectId = "Subject is required.";
    }
    if (!fileName.trim()) {
      errs.fileName = "File Name is required.";
    }
    if (selectedFiles.length === 0 && existingFiles.length === 0) {
      errs.files = "Select at least one PDF question paper file.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (uploading) return;
    setSubmitError("");

    if (!validateForm()) return;

    const resolvedCategory =
      examCategory === "Others" ? customCategory.trim() : examCategory;

    const activeYearObj = academicYears.find(
      (y) => getOptionId(y) === navbarAcademicYearId
    );
    const selectedGroupObj = filteredGroups.find(
      (g) => getOptionId(g) === String(groupId)
    );
    const effectiveProgramObjs =
      groupId && groupPrograms.length > 0
        ? selectedProgramIds.length > 0
          ? groupPrograms.filter((p) => selectedProgramIds.includes(getOptionId(p)))
          : groupPrograms
        : [];
    const effectiveLevelObjs =
      boardLevels.length > 0
        ? selectedAcademicLevelIds.length > 0
          ? boardLevels.filter((l) => selectedAcademicLevelIds.includes(getOptionId(l)))
          : boardLevels
        : [];
    const selectedSubjectObj = !isCompetitive
      ? filteredSubjects.find((s) => String(s.subjectId ?? s.id ?? "") === String(subjectId))
      : null;

    setUploading(true);
    setUploadProgress(0);
    try {
      const result = await uploadExamPapers({
        metadata: {
          existingId: editingRecord?.id,
          campusId: effectiveCampusId,
          boardId: navbarBoardId,
          academicYearId: navbarAcademicYearId,
          academicYearName: activeYearObj ? getOptionLabel(activeYearObj) : "—",
          examCategory: resolvedCategory,
          examCategoryType: examCategory,
          examinationYear: examinationYear.trim(),
          examinationName: examinationName.trim(),
          fileName: fileName.trim(),
          groupId,
          groupName: selectedGroupObj ? getOptionLabel(selectedGroupObj) : "",
          programIds: effectiveProgramObjs.map(getOptionId),
          programNames: effectiveProgramObjs.map(getOptionLabel),
          academicLevelIds: effectiveLevelObjs.map(getOptionId),
          academicLevelNames: effectiveLevelObjs.map(getOptionLabel),
          subjectId: isCompetitive ? "" : subjectId,
          subjectName: selectedSubjectObj
            ? selectedSubjectObj.subjectName || selectedSubjectObj.name || "—"
            : "—",
          subjectCode: selectedSubjectObj
            ? selectedSubjectObj.subjectCode || selectedSubjectObj.code || ""
            : "",
        },
        files: selectedFiles,
        retainedFileIds: editingRecord
          ? existingFiles
              .map((f) => Number(f.fileId ?? f.id))
              .filter((n) => Number.isFinite(n) && n > 0)
          : null,
        onUploadProgress: (pct) => setUploadProgress(pct),
      });

      showToast?.(
        editingRecord
          ? "Question paper details updated successfully."
          : result.message || `Uploaded ${selectedFiles.length} question paper(s) successfully.`,
        "success"
      );
      onUploadSuccess?.(result.record);
    } catch (err) {
      const message = getApiErrorMessage(err, "Failed to upload previous year question papers.");
      setSubmitError(message);
      showToast?.(message, "error");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="pyp-upload-page">
      <div className="pyp-upload-header">
        <button
          type="button"
          className="pyp-back-btn"
          onClick={handleBackClick}
          disabled={uploading}
        >
          <ArrowLeft size={16} /> Back to Previous Papers
        </button>
      </div>

      <form className="cms-card" onSubmit={handleSubmit} autoComplete="off">
        <div className="cms-card-head">
          <div>
            <h2>Examination Details</h2>
            <p className="pyp-upload-subtitle">
              Upload previous year annual, board, or competitive question papers using the active navbar Board and Academic Year.
            </p>
          </div>
        </div>

        <div className="cms-card-body">
          <div className="pyp-form-grid">
            <div className={`cms-field ${fieldErrors.examCategory ? "has-error" : ""}`}>
              <label htmlFor="pyp-exam-category">
                Exam Category <span className="req">*</span>
              </label>
              <select
                id="pyp-exam-category"
                autoComplete="off"
                value={examCategory}
                onChange={(e) => {
                  const val = e.target.value;
                  setExamCategory(val);
                  if (val !== "Others") setCustomCategory("");
                  if (val === "Competitive") setSubjectId("");
                  setFieldErrors((prev) => ({
                    ...prev,
                    examCategory: "",
                    customCategory: "",
                    subjectId: "",
                  }));
                }}
                disabled={uploading}
              >
                <option value="">Select Exam Category</option>
                {EXAM_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              {fieldErrors.examCategory && (
                <div className="pyp-field-error">{fieldErrors.examCategory}</div>
              )}
            </div>

            {examCategory === "Others" && (
              <div className={`cms-field ${fieldErrors.customCategory ? "has-error" : ""}`}>
                <label htmlFor="pyp-custom-category">
                  Custom Category <span className="req">*</span>
                </label>
                <input
                  id="pyp-custom-category"
                  type="text"
                  autoComplete="off"
                  placeholder="Enter custom category"
                  value={customCategory}
                  onChange={(e) => {
                    setCustomCategory(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, customCategory: "" }));
                  }}
                  disabled={uploading}
                />
                {fieldErrors.customCategory && (
                  <div className="pyp-field-error">{fieldErrors.customCategory}</div>
                )}
              </div>
            )}

            <div
              className={`cms-field ${fieldErrors.examinationYear ? "has-error" : ""}`}
              ref={yearMenuRef}
            >
              <label id="pyp-exam-year-label">
                Examination Year <span className="req">*</span>
              </label>
              <div className="pyp-multiselect">
                <button
                  type="button"
                  aria-labelledby="pyp-exam-year-label"
                  aria-expanded={yearPickerOpen}
                  className="pyp-multiselect-trigger"
                  disabled={uploading}
                  onClick={() => setYearPickerOpen((open) => !open)}
                >
                  <span className={`pyp-multiselect-text ${!examinationYear ? "is-placeholder" : ""}`}>
                    {examinationYear || `Select Examination Year (≤ ${maxAllowedYear})`}
                  </span>
                  <Calendar size={15} style={{ flexShrink: 0, color: "var(--cms-muted)" }} />
                </button>

                {yearPickerOpen && (
                  <div className="pyp-year-picker-menu" role="dialog" aria-label="Select examination year">
                    <div className="pyp-year-picker-head">
                      <button
                        type="button"
                        className="pyp-year-nav-btn"
                        aria-label="Previous years"
                        disabled={yearWindowEnd - 12 < 1950}
                        onClick={() => setYearWindowEnd((end) => Math.max(1961, end - 12))}
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <span className="pyp-year-picker-range">
                        {yearWindowEnd - 11} – {yearWindowEnd}
                      </span>
                      <button
                        type="button"
                        className="pyp-year-nav-btn"
                        aria-label="Next years"
                        disabled={yearWindowEnd >= maxAllowedYear}
                        onClick={() =>
                          setYearWindowEnd((end) => Math.min(maxAllowedYear, end + 12))
                        }
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                    <div className="pyp-year-grid">
                      {Array.from({ length: 12 }, (_, idx) => yearWindowEnd - 11 + idx).map(
                        (yr) => {
                          const disabled = yr > maxAllowedYear || yr < 1950;
                          const isSelected = String(yr) === String(examinationYear);
                          return (
                            <button
                              key={yr}
                              type="button"
                              className={`pyp-year-cell${isSelected ? " is-selected" : ""}`}
                              disabled={disabled}
                              onClick={() => {
                                setExaminationYear(String(yr));
                                setFieldErrors((prev) => ({ ...prev, examinationYear: "" }));
                                setYearPickerOpen(false);
                              }}
                            >
                              {yr}
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>
                )}
              </div>
              {fieldErrors.examinationYear && (
                <div className="pyp-field-error">{fieldErrors.examinationYear}</div>
              )}
            </div>

            <div className={`cms-field ${fieldErrors.examinationName ? "has-error" : ""}`}>
              <label htmlFor="pyp-examination">
                Examination <span className="req">*</span>
              </label>
              <input
                id="pyp-examination"
                type="text"
                autoComplete="off"
                placeholder="e.g. Annual Exam, JEE Mains"
                value={examinationName}
                onChange={(e) => {
                  setExaminationName(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, examinationName: "" }));
                }}
                disabled={uploading}
              />
              {fieldErrors.examinationName && (
                <div className="pyp-field-error">{fieldErrors.examinationName}</div>
              )}
            </div>

            <div className="cms-field">
              <label htmlFor="pyp-group">Group</label>
              <select
                id="pyp-group"
                autoComplete="off"
                value={groupId}
                onChange={(e) => handleGroupChange(e.target.value)}
                disabled={uploading}
              >
                <option value="">All Groups</option>
                {filteredGroups.map((group) => (
                  <option key={getOptionId(group)} value={getOptionId(group)}>
                    {getOptionLabel(group)}
                  </option>
                ))}
              </select>
            </div>

            <div className="cms-field" ref={programMenuRef}>
              <label id="pyp-programs-label">Programs</label>
              <div className="pyp-multiselect">
                <button
                  type="button"
                  aria-labelledby="pyp-programs-label"
                  aria-expanded={programDropdownOpen}
                  className="pyp-multiselect-trigger"
                  disabled={uploading || !groupId || groupPrograms.length === 0}
                  onClick={() => setProgramDropdownOpen((open) => !open)}
                >
                  <span
                    className={`pyp-multiselect-text ${
                      !groupId || groupPrograms.length === 0 ? "is-placeholder" : ""
                    }`}
                  >
                    {programTriggerLabel}
                  </span>
                  <ChevronDown size={15} style={{ flexShrink: 0, color: "var(--cms-muted)" }} />
                </button>

                {programDropdownOpen && groupId && groupPrograms.length > 0 && (
                  <div className="pyp-multiselect-menu" role="listbox" aria-multiselectable="true">
                    <label className="pyp-multiselect-option is-all">
                      <input
                        type="checkbox"
                        checked={allGroupProgramsSelected || selectedProgramIds.length === 0}
                        onChange={toggleAllPrograms}
                      />
                      <span>All Programs</span>
                    </label>
                    {groupPrograms.map((program) => {
                      const pid = getOptionId(program);
                      const checked = selectedProgramIds.includes(pid);
                      return (
                        <label key={pid} className="pyp-multiselect-option">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProgramSelection(pid)}
                          />
                          <span>{getOptionLabel(program)}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="cms-field" ref={levelMenuRef}>
              <label id="pyp-levels-label">Academic Level</label>
              <div className="pyp-multiselect">
                <button
                  type="button"
                  aria-labelledby="pyp-levels-label"
                  aria-expanded={levelDropdownOpen}
                  className="pyp-multiselect-trigger"
                  disabled={uploading || loadingLevels}
                  onClick={() => setLevelDropdownOpen((open) => !open)}
                >
                  <span
                    className={`pyp-multiselect-text ${
                      loadingLevels ? "is-placeholder" : ""
                    }`}
                  >
                    {levelTriggerLabel}
                  </span>
                  <ChevronDown size={15} style={{ flexShrink: 0, color: "var(--cms-muted)" }} />
                </button>

                {levelDropdownOpen && !loadingLevels && boardLevels.length > 0 && (
                  <div className="pyp-multiselect-menu" role="listbox" aria-multiselectable="true">
                    <label className="pyp-multiselect-option is-all">
                      <input
                        type="checkbox"
                        checked={allBoardLevelsSelected || selectedAcademicLevelIds.length === 0}
                        onChange={toggleAllLevels}
                      />
                      <span>All Academic Levels</span>
                    </label>
                    {boardLevels.map((level) => {
                      const lid = getOptionId(level);
                      const checked = selectedAcademicLevelIds.includes(lid);
                      return (
                        <label key={lid} className="pyp-multiselect-option">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleLevelSelection(lid)}
                          />
                          <span>{getOptionLabel(level)}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {!isCompetitive && (
              <div className={`cms-field ${fieldErrors.subjectId ? "has-error" : ""}`}>
                <label htmlFor="pyp-subject">
                  Subject <span className="req">*</span>
                </label>
                <select
                  id="pyp-subject"
                  autoComplete="off"
                  value={subjectId}
                  onChange={(e) => {
                    setSubjectId(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, subjectId: "" }));
                  }}
                  disabled={uploading}
                >
                  <option value="">Select Subject</option>
                  {filteredSubjects.map((subject) => {
                    const sid = String(subject.subjectId ?? subject.id ?? "");
                    const label =
                      subject.subjectName || subject.name || subject.title || `Subject ${sid}`;
                    const code = subject.subjectCode || subject.code || "";
                    return (
                      <option key={sid} value={sid}>
                        {label}
                        {code ? ` (${code})` : ""}
                      </option>
                    );
                  })}
                </select>
                {fieldErrors.subjectId && (
                  <div className="pyp-field-error">{fieldErrors.subjectId}</div>
                )}
              </div>
            )}

            <div className={`cms-field ${fieldErrors.fileName ? "has-error" : ""}`}>
              <label htmlFor="pyp-file-name">
                File Name <span className="req">*</span>
              </label>
              <input
                id="pyp-file-name"
                type="text"
                autoComplete="off"
                placeholder="e.g. maths_2025_paper"
                value={fileName}
                onChange={(e) => {
                  setFileName(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, fileName: "" }));
                }}
                disabled={uploading}
              />
              {fieldErrors.fileName && (
                <div className="pyp-field-error">{fieldErrors.fileName}</div>
              )}
            </div>
          </div>

          <div className="pyp-upload-section">
            <label className="pyp-upload-label">
              Question Paper Files (PDF Only) <span className="req">*</span>
            </label>
            <div
              className={`pyp-dropzone ${isDragging ? "is-dragging" : ""}`}
              onClick={() => !uploading && fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                if (!uploading) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (!uploading) validateAndAddFiles(e.dataTransfer.files);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !uploading) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
            >
              <UploadCloud size={28} className="pyp-dropzone-icon" />
              <p className="pyp-dropzone-title">
                Click to select PDF files or drag and drop question papers here
              </p>
              <p className="pyp-dropzone-sub">
                Supports multiple PDF files only (max 20 MB per file)
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ALLOWED_PAPER_EXTENSIONS.join(",")}
                style={{ display: "none" }}
                onChange={(e) => {
                  validateAndAddFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>

            {fieldErrors.files && <div className="pyp-field-error">{fieldErrors.files}</div>}
            {fileError && <div className="pyp-field-error">{fileError}</div>}

            {existingFiles.length > 0 && (
              <div className="pyp-selected-files">
                {existingFiles.map((file, idx) => (
                  <div key={`existing-${file.id}`} className="pyp-selected-file-row">
                    <div className="pyp-selected-file-meta">
                      <FileText size={18} className="pyp-selected-file-icon" />
                      <div className="pyp-selected-file-info">
                        <div className="pyp-selected-file-title" title={file.fileName}>
                          {file.fileName}
                        </div>
                        <div className="pyp-selected-file-sub">
                          Saved on server • {file.mimeType || "application/pdf"} •{" "}
                          {formatFileSize(file.fileSize)}
                        </div>
                      </div>
                    </div>
                    <div className="pyp-file-action-row">
                      <button
                        type="button"
                        className="pyp-icon-btn"
                        onClick={() => openExistingFilePreview(file, idx)}
                        disabled={uploading}
                        title={`Preview: ${file.fileName}`}
                        aria-label={`Preview ${file.fileName}`}
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        type="button"
                        className="pyp-icon-btn"
                        onClick={() => handleDownloadExistingFile(file, idx)}
                        disabled={uploading}
                        title={`Download: ${file.fileName}`}
                        aria-label={`Download ${file.fileName}`}
                      >
                        <Download size={14} />
                      </button>
                      <button
                        type="button"
                        className="pyp-icon-btn"
                        onClick={() => handleRemoveExistingFile(file.id)}
                        disabled={uploading}
                        title={`Remove: ${file.fileName}`}
                        aria-label={`Remove ${file.fileName}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {selectedFiles.length > 0 && (
              <div className="pyp-selected-files">
                {selectedFiles.map((file, idx) => {
                  const displayName = getResolvedFileName(file, idx);
                  return (
                    <div
                      key={`${file.name}-${file.size}-${file.lastModified}`}
                      className="pyp-selected-file-row"
                    >
                      <div className="pyp-selected-file-meta">
                        <FileText size={18} className="pyp-selected-file-icon" />
                        <div className="pyp-selected-file-info">
                          <div className="pyp-selected-file-title" title={displayName}>
                            {displayName}
                          </div>
                          <div className="pyp-selected-file-sub">
                            {fileName.trim() ? `Original: ${file.name} • ` : ""}
                            {file.type || "application/pdf"} • {formatFileSize(file.size)}
                          </div>
                        </div>
                      </div>
                      <div className="pyp-file-action-row">
                        <button
                          type="button"
                          className="pyp-icon-btn"
                          onClick={() => openFilePreview(file, idx)}
                          disabled={uploading}
                          title={`Preview: ${displayName}`}
                          aria-label={`Preview ${displayName}`}
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          className="pyp-icon-btn"
                          onClick={() => handleDownloadLocalFile(file, null, idx)}
                          disabled={uploading}
                          title={`Download: ${displayName}`}
                          aria-label={`Download ${displayName}`}
                        >
                          <Download size={14} />
                        </button>
                        <button
                          type="button"
                          className="pyp-icon-btn"
                          onClick={() => handleRemoveFile(idx)}
                          disabled={uploading}
                          title={`Remove: ${displayName}`}
                          aria-label={`Remove ${displayName}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {uploading && (
              <div className="pyp-progress-wrap">
                <div className="pyp-progress-header">
                  <span>Uploading question papers...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="pyp-progress-bar">
                  <div className="pyp-progress-fill" style={{ width: `${uploadProgress}%` }} />
                </div>
              </div>
            )}

            {submitError && (
              <div className="pyp-field-error" style={{ marginTop: 12 }}>
                {submitError}
              </div>
            )}
          </div>

          <div className="pyp-form-actions">
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              onClick={handleBackClick}
              disabled={uploading}
            >
              Cancel
            </button>
            <button type="submit" className="cms-btn cms-btn-primary" disabled={uploading}>
              {editingRecord
                ? uploading
                  ? "Saving..."
                  : "Save Changes"
                : uploading
                ? "Uploading..."
                : "Upload Exam Paper"}
            </button>
          </div>
        </div>
      </form>

      {previewTarget && (
        <Modal
          title={`Preview: ${previewTarget.displayName || previewTarget.file.name}`}
          className="pyp-preview-modal"
          onClose={closeFilePreview}
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className="cms-btn cms-btn-ghost"
                onClick={closeFilePreview}
              >
                Close
              </button>
              <button
                type="button"
                className="cms-btn cms-btn-primary"
                onClick={() =>
                  handleDownloadLocalFile(
                    previewTarget.file,
                    previewTarget.url,
                    previewTarget.index
                  )
                }
              >
                <Download size={14} /> Download
              </button>
            </div>
          }
        >
          <div className="pyp-preview-body">
            {isPreviewablePdf(previewTarget.file.type, previewTarget.file.name) ? (
              <iframe
                title={previewTarget.file.name}
                src={`${previewTarget.url}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
                className="pyp-preview-frame"
              />
            ) : (
              <div className="pyp-preview-fallback">
                <FileText size={32} />
                <div>
                  <strong>{previewTarget.file.name}</strong>
                </div>
                <div>Only PDF inline preview is supported.</div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {showUnsavedConfirm && (
        <ConfirmDialog
          title="Discard unsaved upload?"
          message="You have selected files or examination details that have not been uploaded yet. Leave this screen anyway?"
          confirmLabel="Discard"
          danger
          onCancel={() => setShowUnsavedConfirm(false)}
          onConfirm={() => {
            setShowUnsavedConfirm(false);
            onBack?.();
          }}
        />
      )}
    </div>
  );
}
