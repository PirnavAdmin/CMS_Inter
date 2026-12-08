import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  RefreshCw,
  Trash2,
  Upload,
  UploadCloud,
} from "lucide-react";
import { ConfirmDialog, Modal } from "../../../../shared/components/Ui.jsx";
import {
  ALLOWED_PAPER_EXTENSIONS,
  ALLOWED_PAPER_MIME_TYPES,
  MAX_PAPER_FILE_SIZE_BYTES,
  buildSequentialPaperFilename,
  formatFileSize,
  getAcademicLevelsForBoard,
  getApiErrorMessage,
  isPreviewablePdf,
  uploadExamPapers,
} from "./examPaperService";
import "./UploadExamPaper.css";

const EXAM_CATEGORY_OPTIONS = ["Board Exams", "Competitive", "Others"];
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const getOptionId = (item) => String(item?.id ?? item?.value ?? "");
const getOptionLabel = (item) =>
  item?.name || item?.title || item?.label || item?.yearName || item?.code || `Item ${getOptionId(item)}`;
const getSubjectId = (item) => String(item?.subjectId ?? item?.id ?? "");
const getSubjectName = (item) =>
  item?.subjectName || item?.name || item?.title || `Subject ${getSubjectId(item)}`;

const buildBoardPaperBaseName = (month, year, subjectLabel) => {
  const parts = [month, year, String(subjectLabel || "").trim().replace(/\s+/g, "_"), "paper"].filter(
    Boolean
  );
  return parts.join("_");
};

const buildCompetitivePaperBaseName = (examName, isoDate) => {
  const cleanExam = String(examName || "competitive")
    .trim()
    .replace(/\s+/g, "_");
  if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [yyyy, mm, dd] = isoDate.split("-");
    return `${cleanExam}_${dd}_${mm}_${yyyy}_paper`;
  }
  return `${cleanExam}_paper`;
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
  const replaceInputRef = useRef(null);
  const replaceTargetRef = useRef(null); // { mode: "competitive" | "subject", sid?: string, index: number }
  const subjectInputRefs = useRef({});
  const previewUrlRef = useRef(null);
  const programMenuRef = useRef(null);
  const levelMenuRef = useRef(null);
  const monthYearMenuRef = useRef(null);
  const subjectMenuRef = useRef(null);

  const now = new Date();
  const currentCalendarYear = now.getFullYear();
  const currentCalendarMonthIdx = now.getMonth();
  const todayIso = `${currentCalendarYear}-${String(currentCalendarMonthIdx + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;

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
  const [examinationMonth, setExaminationMonth] = useState(
    editingRecord?.examinationMonth || ""
  );
  const [examinationDate, setExaminationDate] = useState(
    editingRecord?.examinationDate || ""
  );
  const [monthYearOpen, setMonthYearOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => {
    const parsed = Number(editingRecord?.examinationYear);
    if (Number.isFinite(parsed) && parsed >= 1950 && parsed <= currentCalendarYear) {
      return parsed;
    }
    return currentCalendarYear;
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

  const [selectedSubjectIds, setSelectedSubjectIds] = useState(() =>
    editingRecord?.subjectId ? [String(editingRecord.subjectId)] : []
  );
  const [subjectDropdownOpen, setSubjectDropdownOpen] = useState(false);

  const [subjectFilesMap, setSubjectFilesMap] = useState(() => {
    if (editingRecord?.subjectId && Array.isArray(editingRecord.files)) {
      const initialFiles = editingRecord.files.map((f) => f.rawFile).filter(Boolean);
      if (initialFiles.length > 0) {
        return { [String(editingRecord.subjectId)]: initialFiles };
      }
    }
    return {};
  });

  const [competitiveFiles, setCompetitiveFiles] = useState(() => {
    if (
      editingRecord &&
      (editingRecord.examCategoryType === "Competitive" || editingRecord.examCategory === "Competitive") &&
      Array.isArray(editingRecord.files)
    ) {
      return editingRecord.files.map((f) => f.rawFile).filter(Boolean);
    }
    return [];
  });

  const [boardLevels, setBoardLevels] = useState(() =>
    academicLevels.filter(
      (lvl) => !navbarBoardId || !lvl.boardId || String(lvl.boardId) === navbarBoardId
    )
  );
  const [loadingLevels, setLoadingLevels] = useState(false);

  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState("");

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [previewTarget, setPreviewTarget] = useState(null);
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);

  const isCompetitive = examCategory === "Competitive";

  // Close popovers on outside click or Escape
  useEffect(() => {
    if (!programDropdownOpen && !levelDropdownOpen && !monthYearOpen && !subjectDropdownOpen) {
      return undefined;
    }
    const handlePointerDown = (e) => {
      if (programMenuRef.current && !programMenuRef.current.contains(e.target)) {
        setProgramDropdownOpen(false);
      }
      if (levelMenuRef.current && !levelMenuRef.current.contains(e.target)) {
        setLevelDropdownOpen(false);
      }
      if (monthYearMenuRef.current && !monthYearMenuRef.current.contains(e.target)) {
        setMonthYearOpen(false);
      }
      if (subjectMenuRef.current && !subjectMenuRef.current.contains(e.target)) {
        setSubjectDropdownOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setProgramDropdownOpen(false);
        setLevelDropdownOpen(false);
        setMonthYearOpen(false);
        setSubjectDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [programDropdownOpen, levelDropdownOpen, monthYearOpen, subjectDropdownOpen]);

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

  const selectedSubjectObjects = useMemo(
    () =>
      filteredSubjects.filter((s) => selectedSubjectIds.includes(getSubjectId(s))),
    [filteredSubjects, selectedSubjectIds]
  );

  const hasAnySelectedFiles = useMemo(() => {
    if (isCompetitive) return competitiveFiles.length > 0;
    return Object.values(subjectFilesMap).some((list) => Array.isArray(list) && list.length > 0);
  }, [isCompetitive, competitiveFiles.length, subjectFilesMap]);

  const isDirty = useMemo(() => {
    return (
      hasAnySelectedFiles ||
      Boolean(examCategory) ||
      Boolean(customCategory.trim()) ||
      Boolean(examinationName.trim()) ||
      selectedSubjectIds.length > 0 ||
      Boolean(examinationYear.trim()) ||
      Boolean(examinationDate) ||
      Boolean(groupId) ||
      selectedProgramIds.length > 0 ||
      selectedAcademicLevelIds.length > 0
    );
  }, [
    hasAnySelectedFiles,
    examCategory,
    customCategory,
    examinationName,
    selectedSubjectIds.length,
    examinationYear,
    examinationDate,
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

  const toggleSubjectSelection = (sid) => {
    setSelectedSubjectIds((prev) => {
      const exists = prev.includes(sid);
      const next = exists ? prev.filter((id) => id !== sid) : [...prev, sid];
      if (next.length > 0) {
        setFieldErrors((fe) => ({ ...fe, subjects: "", files: "" }));
      }
      return next;
    });
  };

  const allSubjectsSelected =
    filteredSubjects.length > 0 && selectedSubjectIds.length === filteredSubjects.length;

  const toggleAllSubjects = () => {
    if (allSubjectsSelected) {
      setSelectedSubjectIds([]);
    } else {
      setSelectedSubjectIds(filteredSubjects.map(getSubjectId));
      setFieldErrors((fe) => ({ ...fe, subjects: "", files: "" }));
    }
  };

  const subjectTriggerLabel = useMemo(() => {
    if (filteredSubjects.length === 0) return "No subjects available";
    if (selectedSubjectIds.length === 0) return "Select Subjects";
    if (allSubjectsSelected) return `All Subjects (${filteredSubjects.length})`;
    if (selectedSubjectIds.length <= 2) {
      return filteredSubjects
        .filter((s) => selectedSubjectIds.includes(getSubjectId(s)))
        .map(getSubjectName)
        .join(", ");
    }
    return `${selectedSubjectIds.length} subjects selected`;
  }, [filteredSubjects, selectedSubjectIds, allSubjectsSelected]);

  const validateSinglePdf = (file) => {
    const lowerName = file.name.toLowerCase();
    const hasValidExt = ALLOWED_PAPER_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    const hasValidMime = !file.type || ALLOWED_PAPER_MIME_TYPES.has(file.type);
    if (!hasValidExt || !hasValidMime) {
      return `"${file.name}" is not a valid PDF file. Only PDF format is allowed.`;
    }
    if (file.size > MAX_PAPER_FILE_SIZE_BYTES) {
      return `"${file.name}" exceeds the 20 MB maximum file size.`;
    }
    return "";
  };

  const validateIncomingPdfFiles = (incomingList, existingFiles = []) => {
    const incoming = Array.from(incomingList || []);
    const errors = [];
    const nextFiles = [...existingFiles];

    incoming.forEach((file) => {
      const err = validateSinglePdf(file);
      if (err) {
        errors.push(err);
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

    return { nextFiles, errorText: errors.join(" ") };
  };

  const handleAddCompetitiveFiles = (incomingList) => {
    const { nextFiles, errorText } = validateIncomingPdfFiles(incomingList, competitiveFiles);
    setCompetitiveFiles(nextFiles);
    setFileError(errorText);
    if (nextFiles.length > 0) {
      setFieldErrors((prev) => ({ ...prev, files: "" }));
    }
  };

  const handleAddSubjectFiles = (sid, incomingList) => {
    const existing = subjectFilesMap[sid] || [];
    const { nextFiles, errorText } = validateIncomingPdfFiles(incomingList, existing);
    setSubjectFilesMap((prev) => ({ ...prev, [sid]: nextFiles }));
    setFileError(errorText);
    if (nextFiles.length > 0) {
      setFieldErrors((prev) => ({ ...prev, files: "" }));
    }
  };

  const handleRemoveCompetitiveFile = (indexToRemove) => {
    setCompetitiveFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setFileError("");
  };

  const handleRemoveSubjectFile = (sid, indexToRemove) => {
    setSubjectFilesMap((prev) => ({
      ...prev,
      [sid]: (prev[sid] || []).filter((_, idx) => idx !== indexToRemove),
    }));
    setFileError("");
  };

  const triggerReplaceFile = (target) => {
    replaceTargetRef.current = target;
    replaceInputRef.current?.click();
  };

  const handleReplaceFileChange = (e) => {
    const newFile = e.target.files?.[0];
    e.target.value = "";
    const target = replaceTargetRef.current;
    replaceTargetRef.current = null;
    if (!newFile || !target) return;

    const err = validateSinglePdf(newFile);
    if (err) {
      setFileError(err);
      showToast?.(err, "error");
      return;
    }

    setFileError("");
    if (target.mode === "competitive") {
      setCompetitiveFiles((prev) =>
        prev.map((f, idx) => (idx === target.index ? newFile : f))
      );
    } else if (target.mode === "subject" && target.sid) {
      setSubjectFilesMap((prev) => ({
        ...prev,
        [target.sid]: (prev[target.sid] || []).map((f, idx) =>
          idx === target.index ? newFile : f
        ),
      }));
    }
    showToast?.("File replaced successfully.", "success");
  };

  const openFilePreview = (file, displayName, index) => {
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
      displayName,
    });
  };

  const closeFilePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewTarget(null);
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

    if (isCompetitive) {
      if (!examinationDate) {
        errs.examinationDate = "Examination Date is required.";
      } else if (examinationDate > todayIso) {
        errs.examinationDate = "Future dates are not allowed.";
      }
    } else {
      if (!examinationMonth || !examinationYear.trim()) {
        errs.examinationYear = "Examination Month & Year is required.";
      } else if (Number(examinationYear.trim()) > currentCalendarYear) {
        errs.examinationYear = `Future years (after ${currentCalendarYear}) are not allowed.`;
      }
    }

    if (!examinationName.trim()) {
      errs.examinationName = "Examination Name is required.";
    }

    if (isCompetitive) {
      if (competitiveFiles.length === 0) {
        errs.files = "Select at least one PDF question paper file.";
      }
    } else {
      if (selectedSubjectIds.length === 0) {
        errs.subjects = "Select at least one subject.";
      } else {
        const missingSubjects = selectedSubjectObjects.filter(
          (sub) => (subjectFilesMap[getSubjectId(sub)] || []).length === 0
        );
        if (missingSubjects.length > 0) {
          errs.files = `Upload at least one PDF file for: ${missingSubjects
            .map(getSubjectName)
            .join(", ")}.`;
        }
      }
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

    const resolvedExamYear = isCompetitive
      ? examinationDate.slice(0, 4)
      : examinationYear.trim();

    const sharedMetadata = {
      campusId: effectiveCampusId,
      boardId: navbarBoardId,
      academicYearId: navbarAcademicYearId,
      academicYearName: activeYearObj ? getOptionLabel(activeYearObj) : "—",
      examCategory: resolvedCategory,
      examCategoryType: examCategory,
      examinationYear: resolvedExamYear,
      examinationMonth: isCompetitive ? "" : examinationMonth,
      examinationDate: isCompetitive ? examinationDate : "",
      examinationName: examinationName.trim(),
      groupId,
      groupName: selectedGroupObj ? getOptionLabel(selectedGroupObj) : "",
      programIds: effectiveProgramObjs.map(getOptionId),
      programNames: effectiveProgramObjs.map(getOptionLabel),
      academicLevelIds: effectiveLevelObjs.map(getOptionId),
      academicLevelNames: effectiveLevelObjs.map(getOptionLabel),
    };

    setUploading(true);
    setUploadProgress(0);
    try {
      if (isCompetitive) {
        const autoBase = buildCompetitivePaperBaseName(examinationName, examinationDate);
        const result = await uploadExamPapers({
          metadata: {
            ...sharedMetadata,
            existingId: editingRecord?.id,
            fileName: autoBase,
            subjectId: "",
            subjectName: "—",
            subjectCode: "",
          },
          files: competitiveFiles,
          onUploadProgress: (pct) => setUploadProgress(pct),
        });

        showToast?.(
          editingRecord
            ? "Question paper details updated successfully."
            : result.message || `Uploaded ${competitiveFiles.length} question paper(s) successfully.`,
          "success"
        );
        onUploadSuccess?.(result.record);
        return;
      }

      const uploadedRecords = [];
      let totalFileCount = 0;

      for (const sub of selectedSubjectObjects) {
        const sid = getSubjectId(sub);
        const subName = getSubjectName(sub);
        const subCode = sub.subjectCode || sub.code || "";
        const subFiles = subjectFilesMap[sid] || [];
        if (subFiles.length === 0) continue;

        totalFileCount += subFiles.length;
        const autoBase = buildBoardPaperBaseName(examinationMonth, resolvedExamYear, subName);
        const existingId =
          editingRecord && String(editingRecord.subjectId) === sid
            ? editingRecord.id
            : undefined;

        const result = await uploadExamPapers({
          metadata: {
            ...sharedMetadata,
            existingId,
            fileName: autoBase,
            subjectId: sid,
            subjectName: subName,
            subjectCode: subCode,
          },
          files: subFiles,
          onUploadProgress: (pct) => setUploadProgress(pct),
        });
        if (result.record) uploadedRecords.push(result.record);
      }

      showToast?.(
        editingRecord
          ? "Question paper details updated successfully."
          : `Uploaded ${totalFileCount} question paper(s) across ${uploadedRecords.length} subject(s) successfully.`,
        "success"
      );
      onUploadSuccess?.(uploadedRecords);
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

      <input
        ref={replaceInputRef}
        type="file"
        accept={ALLOWED_PAPER_EXTENSIONS.join(",")}
        style={{ display: "none" }}
        onChange={handleReplaceFileChange}
      />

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
                  if (val === "Competitive") {
                    setSelectedSubjectIds([]);
                    setSubjectDropdownOpen(false);
                  }
                  setFieldErrors((prev) => ({
                    ...prev,
                    examCategory: "",
                    customCategory: "",
                    examinationYear: "",
                    examinationDate: "",
                    subjects: "",
                    files: "",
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

            {isCompetitive ? (
              <div className={`cms-field ${fieldErrors.examinationDate ? "has-error" : ""}`}>
                <label htmlFor="pyp-exam-date">
                  Examination Date <span className="req">*</span>
                </label>
                <input
                  id="pyp-exam-date"
                  type="date"
                  max={todayIso}
                  autoComplete="off"
                  value={examinationDate}
                  onChange={(e) => {
                    setExaminationDate(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, examinationDate: "" }));
                  }}
                  disabled={uploading}
                />
                {fieldErrors.examinationDate && (
                  <div className="pyp-field-error">{fieldErrors.examinationDate}</div>
                )}
              </div>
            ) : (
              <div
                className={`cms-field ${fieldErrors.examinationYear ? "has-error" : ""}`}
                ref={monthYearMenuRef}
              >
                <label id="pyp-exam-year-label">
                  Examination Month &amp; Year <span className="req">*</span>
                </label>
                <div className="pyp-multiselect">
                  <button
                    type="button"
                    aria-labelledby="pyp-exam-year-label"
                    aria-expanded={monthYearOpen}
                    className="pyp-multiselect-trigger"
                    disabled={uploading}
                    onClick={() => setMonthYearOpen((open) => !open)}
                  >
                    <span
                      className={`pyp-multiselect-text ${
                        !examinationMonth || !examinationYear ? "is-placeholder" : ""
                      }`}
                    >
                      {examinationMonth && examinationYear
                        ? `${examinationMonth} ${examinationYear}`
                        : "Select Month & Year"}
                    </span>
                    <Calendar size={15} style={{ flexShrink: 0, color: "var(--cms-muted)" }} />
                  </button>

                  {monthYearOpen && (
                    <div
                      className="pyp-year-picker-menu"
                      role="dialog"
                      aria-label="Select examination month and year"
                    >
                      <div className="pyp-year-picker-head">
                        <button
                          type="button"
                          className="pyp-year-nav-btn"
                          aria-label="Previous year"
                          disabled={pickerYear <= 1950}
                          onClick={() => setPickerYear((y) => Math.max(1950, y - 1))}
                        >
                          <ChevronLeft size={14} />
                        </button>
                        <span className="pyp-year-picker-range">{pickerYear}</span>
                        <button
                          type="button"
                          className="pyp-year-nav-btn"
                          aria-label="Next year"
                          disabled={pickerYear >= currentCalendarYear}
                          onClick={() =>
                            setPickerYear((y) => Math.min(currentCalendarYear, y + 1))
                          }
                        >
                          <ChevronRight size={14} />
                        </button>
                      </div>
                      <div className="pyp-year-grid">
                        {MONTHS.map((m, mIdx) => {
                          const disabled =
                            pickerYear > currentCalendarYear ||
                            (pickerYear === currentCalendarYear &&
                              mIdx > currentCalendarMonthIdx);
                          const isSelected =
                            examinationMonth === m &&
                            String(examinationYear) === String(pickerYear);
                          return (
                            <button
                              key={m}
                              type="button"
                              className={`pyp-year-cell${isSelected ? " is-selected" : ""}`}
                              disabled={disabled}
                              onClick={() => {
                                setExaminationMonth(m);
                                setExaminationYear(String(pickerYear));
                                setFieldErrors((prev) => ({
                                  ...prev,
                                  examinationYear: "",
                                }));
                                setMonthYearOpen(false);
                              }}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
                {fieldErrors.examinationYear && (
                  <div className="pyp-field-error">{fieldErrors.examinationYear}</div>
                )}
              </div>
            )}

            <div className={`cms-field ${fieldErrors.examinationName ? "has-error" : ""}`}>
              <label htmlFor="pyp-examination">
                Examination Name <span className="req">*</span>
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
              <div
                className={`cms-field ${fieldErrors.subjects ? "has-error" : ""}`}
                ref={subjectMenuRef}
              >
                <label id="pyp-subjects-label">
                  Subject <span className="req">*</span>
                </label>
                <div className="pyp-multiselect">
                  <button
                    type="button"
                    aria-labelledby="pyp-subjects-label"
                    aria-expanded={subjectDropdownOpen}
                    className="pyp-multiselect-trigger"
                    disabled={uploading || filteredSubjects.length === 0}
                    onClick={() => setSubjectDropdownOpen((open) => !open)}
                  >
                    <span
                      className={`pyp-multiselect-text ${
                        selectedSubjectIds.length === 0 ? "is-placeholder" : ""
                      }`}
                    >
                      {subjectTriggerLabel}
                    </span>
                    <ChevronDown size={15} style={{ flexShrink: 0, color: "var(--cms-muted)" }} />
                  </button>

                  {subjectDropdownOpen && filteredSubjects.length > 0 && (
                    <div className="pyp-multiselect-menu" role="listbox" aria-multiselectable="true">
                      <label className="pyp-multiselect-option is-all">
                        <input
                          type="checkbox"
                          checked={allSubjectsSelected}
                          onChange={toggleAllSubjects}
                        />
                        <span>All Subjects</span>
                      </label>
                      {filteredSubjects.map((subject) => {
                        const sid = getSubjectId(subject);
                        const checked = selectedSubjectIds.includes(sid);
                        const code = subject.subjectCode || subject.code || "";
                        return (
                          <label key={sid} className="pyp-multiselect-option">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSubjectSelection(sid)}
                            />
                            <span>
                              {getSubjectName(subject)}
                              {code ? ` (${code})` : ""}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
                {fieldErrors.subjects && (
                  <div className="pyp-field-error">{fieldErrors.subjects}</div>
                )}
              </div>
            )}
          </div>

          <div className="pyp-upload-section">
            <label className="pyp-upload-label">
              Question Paper Files (PDF Only) <span className="req">*</span>
            </label>

            {isCompetitive ? (
              <>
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
                    if (!uploading) handleAddCompetitiveFiles(e.dataTransfer.files);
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
                      handleAddCompetitiveFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </div>

                {competitiveFiles.length > 0 && (
                  <div className="pyp-selected-files">
                    {competitiveFiles.map((file, idx) => {
                      const base = buildCompetitivePaperBaseName(
                        examinationName,
                        examinationDate
                      );
                      const displayName = buildSequentialPaperFilename(
                        base,
                        idx,
                        competitiveFiles.length,
                        file.name
                      );
                      return (
                        <div
                          key={`${file.name}-${file.size}-${file.lastModified}-${idx}`}
                          className="pyp-selected-file-row"
                        >
                          <div className="pyp-selected-file-meta">
                            <FileText size={16} className="pyp-selected-file-icon" />
                            <div className="pyp-selected-file-info">
                              <div className="pyp-selected-file-title" title={displayName}>
                                {displayName}
                              </div>
                              <div className="pyp-selected-file-sub">
                                Original: {file.name} • {formatFileSize(file.size)}
                              </div>
                            </div>
                          </div>
                          <div className="pyp-file-action-row">
                            <button
                              type="button"
                              className="pyp-icon-btn"
                              onClick={() => openFilePreview(file, displayName, idx)}
                              disabled={uploading}
                              title={`Preview: ${displayName}`}
                              aria-label={`Preview ${displayName}`}
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              type="button"
                              className="pyp-icon-btn"
                              onClick={() =>
                                triggerReplaceFile({ mode: "competitive", index: idx })
                              }
                              disabled={uploading}
                              title={`Replace: ${displayName}`}
                              aria-label={`Replace ${displayName}`}
                            >
                              <RefreshCw size={14} />
                            </button>
                            <button
                              type="button"
                              className="pyp-icon-btn"
                              onClick={() => handleRemoveCompetitiveFile(idx)}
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
              </>
            ) : selectedSubjectObjects.length === 0 ? (
              <div className="pyp-dropzone" style={{ cursor: "default" }}>
                <UploadCloud size={28} className="pyp-dropzone-icon" />
                <p className="pyp-dropzone-title">
                  Select one or more subjects above to upload question papers
                </p>
                <p className="pyp-dropzone-sub">
                  Each selected subject will show an Upload button, and files will be named automatically.
                </p>
              </div>
            ) : (
              <div className="pyp-subject-upload-list">
                {selectedSubjectObjects.map((subject) => {
                  const sid = getSubjectId(subject);
                  const subName = getSubjectName(subject);
                  const subFiles = subjectFilesMap[sid] || [];
                  const base = buildBoardPaperBaseName(
                    examinationMonth,
                    examinationYear,
                    subName
                  );
                  return (
                    <div key={sid} className="pyp-subject-upload-card">
                      <div className="pyp-subject-upload-head">
                        <div style={{ minWidth: 0 }}>
                          <div className="pyp-subject-upload-name" title={subName}>
                            {subName}
                          </div>
                          <div className="pyp-subject-upload-meta">
                            {subFiles.length === 0
                              ? "No PDF attached yet"
                              : `${subFiles.length} PDF file(s) attached`}
                          </div>
                        </div>
                        {subFiles.length === 0 && (
                          <div style={{ flexShrink: 0 }}>
                            <input
                              ref={(el) => {
                                subjectInputRefs.current[sid] = el;
                              }}
                              type="file"
                              multiple
                              accept={ALLOWED_PAPER_EXTENSIONS.join(",")}
                              style={{ display: "none" }}
                              onChange={(e) => {
                                handleAddSubjectFiles(sid, e.target.files);
                                e.target.value = "";
                              }}
                            />
                            <button
                              type="button"
                              className="cms-btn cms-btn-primary"
                              disabled={uploading}
                              onClick={() => subjectInputRefs.current[sid]?.click()}
                            >
                              <Upload size={14} /> Upload PDF
                            </button>
                          </div>
                        )}
                      </div>

                      {subFiles.length > 0 && (
                        <div className="pyp-selected-files" style={{ marginTop: 2 }}>
                          {subFiles.map((file, idx) => {
                            const displayName = buildSequentialPaperFilename(
                              base,
                              idx,
                              subFiles.length,
                              file.name
                            );
                            return (
                              <div
                                key={`${file.name}-${file.size}-${file.lastModified}-${idx}`}
                                className="pyp-selected-file-row"
                              >
                                <div className="pyp-selected-file-meta">
                                  <FileText size={16} className="pyp-selected-file-icon" />
                                  <div className="pyp-selected-file-info">
                                    <div className="pyp-selected-file-title" title={displayName}>
                                      {displayName}
                                    </div>
                                    <div className="pyp-selected-file-sub">
                                      {formatFileSize(file.size)}
                                    </div>
                                  </div>
                                </div>
                                <div className="pyp-file-action-row">
                                  <button
                                    type="button"
                                    className="pyp-icon-btn"
                                    onClick={() => openFilePreview(file, displayName, idx)}
                                    disabled={uploading}
                                    title={`Preview: ${displayName}`}
                                    aria-label={`Preview ${displayName}`}
                                  >
                                    <Eye size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className="pyp-icon-btn"
                                    onClick={() =>
                                      triggerReplaceFile({
                                        mode: "subject",
                                        sid,
                                        index: idx,
                                      })
                                    }
                                    disabled={uploading}
                                    title={`Replace: ${displayName}`}
                                    aria-label={`Replace ${displayName}`}
                                  >
                                    <RefreshCw size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className="pyp-icon-btn"
                                    onClick={() => handleRemoveSubjectFile(sid, idx)}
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
                    </div>
                  );
                })}
              </div>
            )}

            {fieldErrors.files && <div className="pyp-field-error">{fieldErrors.files}</div>}
            {fileError && <div className="pyp-field-error">{fileError}</div>}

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
