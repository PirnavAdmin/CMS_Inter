import { SkeletonTable } from "@/shared/components/Skeleton.jsx";
// Examination Management Component
// getCatalogGroups replaced with direct resilient groups loader
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  CalendarDays,
  Eye,
  Pencil,
  Plus,
  Printer,
  Trash2,
  X,
  Search,
  ChevronDown,
  Check,
  Layers,
  BookOpen,
  Sparkles,
  CheckSquare,
  Square,
  Wand2,
  Clock,
  Award,
  Lock,
  Unlock,
  Users,
  Ban,
  RefreshCw,
  FileSpreadsheet,
  MoreVertical,
  Upload,
} from "lucide-react";
import * as XLSX from "xlsx";
import apiClient, { getApiErrorMessage } from "@/api/axios.js";
import { generateNextNumber } from "@/api/numberSeriesApi.js";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import DashboardLayout from "../../../shared/layouts/DashboardLayout/DashboardLayout.jsx";
import Search3DIcon from "@/shared/components/Search3DIcon.jsx";
import { ConfirmDialog, Modal, SkeletonRow, StatusBadge, Toast } from "../../../shared/components/Ui.jsx";
import PreviousYearPapers from "./PreviousYearPapers/PreviousYearPapers.jsx";
import UploadExamPaper from "./PreviousYearPapers/UploadExamPaper.jsx";
import {
  deleteExamPaperFile,
  getPreviousYearPapers,
  replaceExamPaperFile,
} from "./PreviousYearPapers/examPaperService.js";
import "./ExaminationPage.css";
import useLiveModuleSync from "@/hooks/useLiveModuleSync.js";

const PAGE_SIZE = 5;

// Normalize inconsistent casing for display only. Keep intentional short
// uppercase acronyms (for example, MPC and NEET) intact.
const formatDisplayLabel = (value) =>
  String(value ?? "").replace(/[A-Za-z][A-Za-z'-]*/g, (word) => {
    if (/^[A-Z]{2,6}$/.test(word)) return word;
    const normalized = word.toLowerCase();
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
  });

// Use the shared table-row skeleton for the examination table's ten columns.
const ExaminationTableSkeleton = () =>
  Array.from({ length: PAGE_SIZE }, (_, index) => (
    <SkeletonRow key={index} columns={10} />
  ));

/* Examination loading change log (2026-09-23):
 * - Render the examination list when its own request finishes; unrelated master,
 *   student and room requests no longer keep the table skeleton visible.
 * - Start the list request first, load students/rooms together, and start the
 *   program lookup alongside masters instead of after students and rooms.
 * - Cancel initial master/student/room requests on cleanup, including React's
 *   development effect replay, and ignore their late results.
 * - Limit background schedule hydration to three requests at a time, retaining
 *   all active examinations for the existing occupancy/conflict checks.
 * Existing endpoints, normalization, mutations, UI markup and CSS are retained.
 * These changes remove frontend waits; server/proxy response latency still
 * requires Network Timing/backend measurements and is not fixed by this file.
 */

const EMPTY_ARRAY = Object.freeze([]);

const settleWithConcurrency = async (items, limit, task, signal) => {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length && !signal.aborted) {
      const index = next++;
      try {
        results[index] = { status: "fulfilled", value: await task(items[index]) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }));
  return results;
};

import {
  ensureArray,
  unwrap,
  d,
  normalizeId,
  normalizeStatus,
  normalizeCodePart,
  canonicalDate,
  formatTimeOnly,
  parseTimeToMinutes,
  hasTimeOverlap,
  requiredInvigilatorCount,
  isCombinedExamination as isCombinedExaminationBase,
  isRegularExamination as isRegularExaminationBase,
  getExaminationScheduleMode as getExaminationScheduleModeBase,
  getResolvedExamCategory as getResolvedExamCategoryBase,
  isLanguageSubject,
  getGroupStudents,
  getRequiredCandidateStrength,
  canonicalizeScope,
} from "@/utils/examinationUtils.js";

// Canonical Record-Aware Examination Strategy Classification
const isCombinedExamination = (examOrForm) => {
  if (!examOrForm) return false;
  const mode = normalizeStatus(examOrForm.scheduleMode);
  if (mode === "PATTERN_WISE" || mode === "COMBINED_OBJECTIVE") return true;

  const examMode = normalizeStatus(examOrForm.examMode || examOrForm.mode);
  if (examMode === "OBJECTIVE") return true;

  const cat = String(
    examOrForm.examCategory ||
    examOrForm.category ||
    examOrForm.examinationCategory ||
    examOrForm.exam_category ||
    examOrForm.categoryName ||
    examOrForm.rawCategory ||
    ""
  ).trim().toLowerCase();
  if (cat === "objective" || cat === "combined" || cat.includes("objective") || cat.includes("combined")) return true;
  if (cat === "others" && examOrForm.customCategoryName) {
    const customLower = String(examOrForm.customCategoryName).trim().toLowerCase();
    if (customLower.includes("objective") || customLower.includes("pattern")) return true;
  }

  // Check pattern indicator (Mains pattern, JEE Main, NEET, etc.)
  const isRegularPat = (p) => {
    const s = String(p || "").trim().toLowerCase();
    return !s || ["regular", "regular pattern", "regular academic", "regular academic pattern", "regular_academic", "none", "standard", "default"].includes(s);
  };
  const pat = String(examOrForm.examPattern || examOrForm.pattern || examOrForm.patternName || "").trim().toLowerCase();
  if (pat && !isRegularPat(pat)) {
    return true;
  }

  // Check group patterns
  if (examOrForm.selectedGroupPatterns && typeof examOrForm.selectedGroupPatterns === "object") {
    const grpPats = Object.values(examOrForm.selectedGroupPatterns)
      .flat()
      .map((p) => String(p).trim().toLowerCase());
    if (grpPats.some((p) => p && !isRegularPat(p))) {
      return true;
    }
  }

  // Check if start date and end date are the same (single-day objective exam) with non-regular pattern or objective signals
  const sDate = canonicalDate(examOrForm.startDate);
  const eDate = canonicalDate(examOrForm.endDate);
  if (sDate && eDate && sDate === eDate) {
    if (pat && !isRegularPat(pat)) return true;
    const name = String(examOrForm.name || examOrForm.examName || examOrForm.code || examOrForm.examCode || "").trim().toLowerCase();
    if (name.includes("mains") || name.includes("jee") || name.includes("neet") || name.includes("objective")) {
      return true;
    }
  }

  // Check exam name or code indicators (e.g. OBJECTIVE_MPC_002, Mains sample test)
  const name = String(examOrForm.name || examOrForm.examName || examOrForm.code || examOrForm.examCode || "").trim().toLowerCase();
  if (name.includes("objective") || name.includes("combined") || name.includes("mains") || name.includes("neet") || name.includes("jee")) {
    if (pat && !isRegularPat(pat)) return true;
  }

  // Check schedules if any schedule has PATTERN_WISE, patternName, examMode === Objective, or includedSubjectIds
  if (Array.isArray(examOrForm.schedules) && examOrForm.schedules.length > 0) {
    if (examOrForm.schedules.some((s) =>
      s && (
        normalizeStatus(s.scheduleMode) === "PATTERN_WISE" ||
        normalizeStatus(s.mode) === "OBJECTIVE" ||
        normalizeStatus(s.examMode) === "OBJECTIVE" ||
        (s.patternName && !isRegularPat(s.patternName)) ||
        (Array.isArray(s.includedSubjectIds) && s.includedSubjectIds.length > 1)
      )
    )) {
      return true;
    }
  }

  return isCombinedExaminationBase(examOrForm);
};

const isRegularExamination = (examOrForm) => !isCombinedExamination(examOrForm);

const getResolvedExamCategory = (examOrForm) => {
  if (!examOrForm) return "Regular";
  if (isCombinedExamination(examOrForm)) return "Objective";
  const cat = String(examOrForm.examCategory || examOrForm.category || "").trim();
  if (cat.toLowerCase() === "others") return "Others";
  return "Regular";
};

const getExaminationScheduleMode = (examOrForm) => {
  return isCombinedExamination(examOrForm) ? "PATTERN_WISE" : "SUBJECT_WISE";
};


// Local Fisher-Yates shuffle helper for randomized allocation among equally eligible faculty
const shuffleArray = (values = []) => {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[randomIndex]] = [
      result[randomIndex],
      result[index],
    ];
  }
  return result;
};

const nameOf = (items = [], id, fallback = "—") => {
  const safeItems = ensureArray(items);
  if (!safeItems.length) return fallback;
  const strId = normalizeId(id);
  const found = safeItems.find(
    (x) =>
      normalizeId(x.id) === strId ||
      normalizeId(x.boardId) === strId ||
      normalizeId(x.academicYearId) === strId ||
      normalizeId(x.academicLevelId) === strId ||
      normalizeId(x.groupId) === strId ||
      normalizeId(x.programId) === strId ||
      normalizeId(x.facultyId) === strId ||
      normalizeId(x.staffId) === strId ||
      normalizeId(x.roomId) === strId
  );
  return (
    found?.name ||
    found?.groupName ||
    found?.academicYearName ||
    found?.academicLevelName ||
    found?.programName ||
    found?.fullName ||
    fallback
  );
};

const getExamCodeSeries = async (campusId, board, academicYear) => {
  const params = {
    campusId,
    ...(board ? { board } : {}),
    ...(academicYear ? { academicYear } : {}),
  };
  const response = await apiClient.get("/api/v1/settings/number-series/EXAM_CODE", { params });
  const body = response?.data?.data ?? response?.data;
  if (Array.isArray(body)) return body.find((item) => item?.seriesCode === "EXAM_CODE" || item?.slug === "exam-code") || null;
  return body?.seriesCode === "EXAM_CODE" || body?.slug === "exam-code" ? body : body?.data ?? null;
};

const getExamCodePreview = (series) => series?.livePreview ?? series?.nextCode ?? series?.preview ?? "";

const codeOf = (items = [], id, fallback = "—") => {
  const safeItems = ensureArray(items);
  if (!safeItems.length) return fallback;
  const strId = normalizeId(id);
  const found = safeItems.find(
    (x) =>
      normalizeId(x.id) === strId ||
      normalizeId(x.boardId) === strId ||
      normalizeId(x.academicYearId) === strId ||
      normalizeId(x.academicLevelId) === strId ||
      normalizeId(x.groupId) === strId ||
      normalizeId(x.programId) === strId ||
      normalizeId(x.facultyId) === strId ||
      normalizeId(x.staffId) === strId ||
      normalizeId(x.roomId) === strId
  );
  return (
    found?.code ||
    found?.boardCode ||
    found?.groupCode ||
    found?.programCode ||
    found?.levelCode ||
    fallback
  );
};

const getProgramsForGroups = (programs = [], groupIds = [], groupsList = []) => {
  const normalizedGroupIds = ensureArray(groupIds).map(normalizeId);
  const fromProgs = ensureArray(programs).filter(
    (p) => p.isActive !== false && normalizedGroupIds.includes(normalizeId(p.groupId)),
  );
  if (fromProgs.length > 0) return fromProgs;
  const fromGroups = ensureArray(groupsList)
    .filter((g) => normalizedGroupIds.includes(normalizeId(g.id)))
    .flatMap((g) => ensureArray(g.programs));
  return fromGroups.filter((p) => p.isActive !== false);
};

// Standardize pattern resolution so each group tab resolves its relevant patterns
const resolveGroupPatterns = (group, examCategory = "", masterPatterns = []) => {
  const options = ensureArray(masterPatterns).filter((pattern) =>
    typeof pattern === "string" ||
    (pattern.isActive !== false && (!pattern.groupId || normalizeId(pattern.groupId) === normalizeId(group?.id)) &&
      (!pattern.examCategory || normalizeStatus(pattern.examCategory) === normalizeStatus(examCategory)))
  ).map((pattern) => {
    const name = typeof pattern === "string" ? pattern : pattern.name || pattern.patternName || "";
    return { id: name, name };
  }).filter((pattern) => pattern.name);
  return [...options, { id: "Others", name: "Others" }];
};

const isEntityActive = (item, isGuaranteedActiveEndpoint = false) => {
  if (!item) return false;
  const inactiveValues = [false, 0, "false", "0", "inactive", "Inactive", "INACTIVE", "disabled", "Disabled"];
  const activeValues = [true, 1, "true", "1", "active", "Active", "ACTIVE", "enabled", "Enabled"];

  const checkVal = (v) => {
    if (v === undefined || v === null || v === "") return null;
    if (inactiveValues.includes(v)) return false;
    if (activeValues.includes(v)) return true;
    return null;
  };

  const statusVal = checkVal(item.status);
  const isActiveVal = checkVal(item.isActive);
  const activeFieldVal = checkVal(item.active);

  if (statusVal === false || isActiveVal === false || activeFieldVal === false) {
    return false;
  }
  if (statusVal === true || isActiveVal === true || activeFieldVal === true) {
    return true;
  }
  if (isGuaranteedActiveEndpoint) return true;
  return false;
};


const getEligibleSubjects = (exam, subjectsList = []) => {
  if (!exam) return [];
  const levelIds = ensureArray(exam.levelIds || exam.academicLevelIds || [exam.levelId || exam.academicLevelId]).filter(Boolean).map(normalizeId);
  const groupIds = ensureArray(exam.groupIds || (Array.isArray(exam.groups) ? exam.groups.map((g) => g.id || g.groupId) : null) || [exam.groupId]).filter(Boolean).map(normalizeId);
  const programIds = ensureArray(exam.programIds || [exam.programId]).filter(Boolean).map(normalizeId);
  const category = String(exam.examCategory || exam.category || "").trim().toLowerCase();
  const isObjective = category === "objective" || isCombinedExamination(exam);
  const isRegular = category === "regular";

  const seenIds = new Set();
  return ensureArray(subjectsList).filter((s) => {
    const sId = normalizeId(s.id ?? s.subjectId);
    if (sId && seenIds.has(sId)) return false;
    if (s.isActive === false) return false;
    // For objective, exclude language subjects (core subjects only). For regular, display all subjects.
    if (isObjective && !isRegular && isLanguageSubject(s)) return false;
    const sLevelIds = ensureArray(s.academicLevelIds || (s.academicLevelId ? [s.academicLevelId] : [])).map(normalizeId);
    const sGroupIds = ensureArray(s.groupIds || (s.groupId ? [s.groupId] : [])).map(normalizeId);
    const sProgramIds = ensureArray(s.programIds || (s.programId ? [s.programId] : [])).map(normalizeId);

    const matchesLevel = !levelIds.length || !sLevelIds.length || sLevelIds.some((id) => levelIds.includes(id));
    const matchesGroup = !groupIds.length || !sGroupIds.length || sGroupIds.some((id) => groupIds.includes(id));
    const matchesProgram = !sProgramIds.length || !programIds.length || sProgramIds.some((id) => programIds.includes(id));
    if (matchesLevel && matchesGroup && matchesProgram) {
      if (sId) seenIds.add(sId);
      return true;
    }
    return false;
  });
};

const getSelectedSubjectsForExam = (exam, targetGroupId = null, subjectsList = []) => {
  if (!exam) return [];
  const allEligible = getEligibleSubjects(exam, subjectsList);
  const rawSel =
    exam?.groupSubjectSelections?.[normalizeId(targetGroupId)] ??
    exam?.selectedSubjectIds ??
    exam?.allocatedSubjectIds ??
    exam?.subjectIds;

  const selIds = ensureArray(rawSel).map(normalizeId).filter(Boolean);
  let subjects = allEligible;
  if (selIds.length > 0) {
    subjects = subjects.filter((s) => selIds.includes(normalizeId(s.id)));
  }

  if (targetGroupId) {
    const targetGid = normalizeId(targetGroupId);
    subjects = subjects.filter((s) => {
      const sGroupIds = ensureArray(s.groupIds || (s.groupId ? [s.groupId] : [])).map(normalizeId);
      return !sGroupIds.length || sGroupIds.includes(targetGid);
    });
  }

  if (!subjects.length && subjectsList && subjectsList.length > 0) {
    subjects = ensureArray(subjectsList).filter((s) => {
      if (s.isActive === false) return false;
      if (isCombinedExamination(exam) && isLanguageSubject(s)) return false;
      if (targetGroupId) {
        const sGroupIds = ensureArray(s.groupIds || (s.groupId ? [s.groupId] : [])).map(normalizeId);
        return !sGroupIds.length || sGroupIds.includes(normalizeId(targetGroupId));
      }
      return true;
    });
  }

  return subjects;
};



const getScheduleHallIds = (schedule) => {
  if (!schedule) return [];
  const assigned = (schedule.hallAssignments || [])
    .map((a) => normalizeId(a.hallId))
    .filter((id) => id && id !== "0" && id !== "undefined" && id !== "null");
  if (assigned.length > 0) return assigned;
  if (schedule.hallId || schedule.roomId) {
    const hid = normalizeId(schedule.hallId || schedule.roomId);
    if (hid && hid !== "0" && hid !== "undefined" && hid !== "null") return [hid];
  }
  return [];
};

const resolveRoomId = (rooms = [], ...values) => {
  const candidates = values.map((value) => String(value ?? "").trim()).filter(Boolean);
  if (!candidates.length) return "";
  const normalized = candidates.map((value) => normalizeId(value));
  const lowered = candidates.map((value) => value.toLowerCase());
  const room = ensureArray(rooms).find((item) => {
    const ids = [item.id, item.roomId].map(normalizeId);
    const labels = [item.roomNumber, item.roomName, item.name, item.roomCode].map((value) => String(value ?? "").trim().toLowerCase());
    return ids.some((id) => normalized.includes(id)) || labels.some((label) => lowered.includes(label));
  });
  return room ? normalizeId(room.id ?? room.roomId) : normalized[0];
};

const findRoomMatch = (roomsList = [], assignment = {}) => {
  const candidates = [
    assignment?.hallId,
    assignment?.roomId,
    assignment?.hallName,
    assignment?.roomName,
    assignment?.roomNumber,
    assignment?.name,
  ]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean);
  if (!candidates.length) return null;
  const normalizedIds = candidates.map(normalizeId).filter(Boolean);
  const loweredLabels = candidates.map((v) => v.toLowerCase());
  return (
    ensureArray(roomsList).find((r) => {
      const ids = [r.id, r.roomId, r.hallId].map(normalizeId).filter(Boolean);
      const labels = [r.roomNumber, r.roomName, r.name, r.roomCode]
        .map((v) => String(v ?? "").trim().toLowerCase())
        .filter(Boolean);
      return ids.some((id) => normalizedIds.includes(id)) || labels.some((l) => loweredLabels.includes(l));
    }) || null
  );
};

const isoToDdmmyyyy = (iso) => {
  const s = String(iso || "").trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};

const ddmmyyyyToIso = (val) => {
  const s = String(val || "").trim();
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (!m) return "";
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  const yyyy = Number(m[3]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return "";
  const d = new Date(yyyy, mm - 1, dd);
  if (d.getFullYear() !== yyyy || d.getMonth() !== mm - 1 || d.getDate() !== dd) return "";
  return `${String(yyyy).padStart(4, "0")}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
};

const isValidExamName = (name) => {
  const trimmed = String(name || "").trim();
  if (!trimmed || trimmed.length < 2 || !/[a-zA-Z]/.test(trimmed)) return false;
  const connectors = new Set(["of", "and", "for", "in", "on", "the", "to", "at", "by", "or"]);
  const words = trimmed.split(/[\s_-]+/);
  for (let i = 0; i < words.length; i += 1) {
    const clean = words[i].replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "");
    if (!clean) continue;
    if (/^\d+$/.test(clean)) continue;
    if (!/^[a-zA-Z]/.test(clean)) continue;
    if (i > 0 && connectors.has(clean.toLowerCase()) && clean === clean.toLowerCase()) continue;

    // Reject toggle case patterns (e.g., mAtHs, MaThS, TeSt, tEsT, eXaM, mathS)
    if (
      /^[a-z][A-Z]/.test(clean) ||
      /[a-z][A-Z]$/.test(clean) ||
      /[a-z][A-Z][a-z][A-Z]/.test(clean) ||
      /[A-Z][a-z][A-Z][a-z]/.test(clean) ||
      /^[A-Z][a-z]+[A-Z]$/.test(clean)
    ) {
      return false;
    }

    // Allow ALL CAPS (Capital Case), Title Case, PascalCase, or camelCase
    const isAllCaps = /^[A-Z0-9]+$/.test(clean);
    const isTitleOrPascal = /^[A-Z][a-z0-9]*(?:[A-Z][a-z0-9]+)*$/.test(clean);
    const isCamelCase = /^[a-z]{2,}[0-9]*(?:[A-Z][a-z0-9]+|[A-Z]{2,}[0-9]*)+$/.test(clean);
    if (!isAllCaps && !isTitleOrPascal && !isCamelCase) {
      return false;
    }
  }
  return true;
};

const keepAssignedRooms = (eligibleRooms = [], allRooms = [], assignments = []) => {
  const options = [...ensureArray(eligibleRooms)];
  const optionIds = new Set(options.map((room) => normalizeId(room.id ?? room.roomId)));

  ensureArray(assignments).forEach((assignment) => {
    const rawId = normalizeId(assignment.hallId ?? assignment.roomId);
    const rawName = String(assignment.hallName || assignment.roomNumber || assignment.roomName || assignment.name || rawId || "").trim();
    if (!rawId && !rawName) return;

    // Check if already in options
    const inOptions = options.some((opt) => {
      const oIds = [opt.id, opt.roomId].map(normalizeId);
      const oNames = [opt.roomNumber, opt.roomName, opt.name, opt.roomCode].map((v) => String(v ?? "").trim().toLowerCase());
      return (rawId && oIds.includes(rawId)) || (rawName && oNames.includes(rawName.toLowerCase()));
    });
    if (inOptions) return;

    // Search in allRooms
    const roomInAll = ensureArray(allRooms).find((r) => {
      const ids = [r.id, r.roomId].map(normalizeId);
      const names = [r.roomNumber, r.roomName, r.name, r.roomCode].map((v) => String(v ?? "").trim().toLowerCase());
      return (rawId && ids.includes(rawId)) || (rawName && names.includes(rawName.toLowerCase()));
    });

    if (roomInAll) {
      const mId = normalizeId(roomInAll.id ?? roomInAll.roomId);
      if (!optionIds.has(mId)) {
        options.push(roomInAll);
        optionIds.add(mId);
      }
    } else {
      // Synthesize assigned room option so SearchableSingleSelect has an option to match and display
      const synthId = rawId || rawName;
      if (!optionIds.has(synthId)) {
        options.push({
          id: synthId,
          roomId: synthId,
          name: rawName || `Room ${synthId}`,
          roomName: rawName || `Room ${synthId}`,
          roomNumber: rawName || `Room ${synthId}`,
          capacity: Number(assignment.candidateCount) || 40,
          roomType: "Classroom",
          type: "Classroom",
          isActive: true,
          status: "Active",
        });
        optionIds.add(synthId);
      }
    }
  });

  return options;
};

const getScheduleInvigilatorIds = (schedule) => {
  if (!schedule) return [];
  const assigned = (schedule.hallAssignments || [])
    .flatMap((a) => a.invigilatorIds || [])
    .map(normalizeId)
    .filter((id) => id && id !== "0" && id !== "undefined" && id !== "null");
  if (assigned.length > 0) return assigned;
  const single = schedule.invigilatorId || schedule.facultyId;
  if (single) {
    const fid = normalizeId(single);
    if (fid && fid !== "0" && fid !== "undefined" && fid !== "null") return [fid];
  }
  return [];
};

const getRoomAllocatedCount = (schedules, roomId, date, startTime, endTime, editingId = null) => {
  const cDate = canonicalDate(date);
  return schedules
    .filter(
      (s) =>
        (!editingId || normalizeId(s.id) !== normalizeId(editingId)) &&
        canonicalDate(s.date || s.examDate) === cDate &&
        hasTimeOverlap(startTime, endTime, s.startTime, s.endTime),
    )
    .flatMap((s) => s.hallAssignments || [])
    .filter((a) => normalizeId(a.hallId) === normalizeId(roomId))
    .reduce((sum, a) => sum + (Number(a.candidateCount) || 0), 0);
};

// Helper to identify if schedule s is the one currently being edited or a sibling in the same combined session
const isSameSessionOrSelf = (s, entry, editingId = null, exam = null) => {
  if (!s || !entry) return false;
  const sId = normalizeId(s.id || s.examScheduleId || s.scheduleId);
  const eId = normalizeId(editingId || entry.id || entry.examScheduleId || entry.scheduleId);
  if (eId && sId && sId === eId) return true;

  const targetIds = ensureArray(entry.allScheduleIds).map(normalizeId);
  if (sId && targetIds.includes(sId)) return true;

  const sTargetIds = ensureArray(s.allScheduleIds).map(normalizeId);
  if (eId && sTargetIds.includes(eId)) return true;

  if (s.sessionId && entry.sessionId && String(s.sessionId) === String(entry.sessionId)) return true;

  const isEditingContext = Boolean(editingId || (entry.id && !String(entry.id).startsWith("draft-")));
  if (isEditingContext) {
    const sExamId = normalizeId(s.examId || s.examinationId);
    const entryExamId = normalizeId(entry.examId || entry.examinationId || exam?.id);
    const sGroupId = normalizeId(s.groupId);
    const entryGroupId = normalizeId(entry.groupId);

    if (sExamId && entryExamId && sExamId === entryExamId && sGroupId && entryGroupId && sGroupId === entryGroupId) {
      const sSubId = normalizeId(s.subjectId);
      const entrySubId = normalizeId(entry.subjectId);
      if (sSubId && entrySubId && sSubId === entrySubId) {
        return true;
      }
      const sPat = String(s.patternName || "").trim().toLowerCase();
      const entryPat = String(entry.patternName || "").trim().toLowerCase();
      if (sPat && entryPat && sPat === entryPat) {
        return true;
      }
    }
  }

  if (
    Boolean(editingId || entry.id) &&
    exam &&
    (isCombinedExamination(exam) || s.scheduleMode === "PATTERN_WISE" || entry.scheduleMode === "PATTERN_WISE") &&
    normalizeId(s.examId || s.examinationId) === normalizeId(exam.id) &&
    (!s.groupId || !entry.groupId || normalizeId(s.groupId) === normalizeId(entry.groupId)) &&
    (
      (s.sessionId && entry.sessionId && String(s.sessionId) === String(entry.sessionId)) ||
      (
        canonicalDate(s.scheduleDate || s.date || s.examDate) === canonicalDate(entry.scheduleDate || entry.date || entry.examDate) &&
        formatTimeOnly(s.startTime) === formatTimeOnly(entry.startTime) &&
        formatTimeOnly(s.endTime) === formatTimeOnly(entry.endTime)
      ) ||
      (s.patternName && entry.patternName && String(s.patternName).trim().toLowerCase() === String(entry.patternName).trim().toLowerCase())
    )
  ) {
    return true;
  }
  return false;
};

// Verification helper: Checks if a room/venue is suitable for examination conduction (Active Classrooms and Examination Halls)
const isExamEligibleRoom = (room) => {
  if (!room) return false;
  const isAct =
    room.isActive !== false &&
    !["INACTIVE", "DISABLED", "0", "FALSE"].includes(normalizeStatus(room.status));
  if (!isAct) return false;

  const cap = Number(room.capacity);
  if (isNaN(cap) || cap <= 0) return false;

  if (room.isAssignedToSection === true) return false;

  const type = String(room.roomType || room.type || "").trim().toLowerCase();
  const name = String(room.name || room.roomName || room.roomNumber || "").trim().toLowerCase();

  // Exclude non-exam venues: Laboratories, computer labs, libraries, staff rooms, offices, canteens, restrooms
  const isExcluded = ["laboratory", "lab", "computer lab", "library", "staff room", "office", "store", "canteen", "restroom"].some(
    (ex) => type === ex || (type.includes(ex) && !type.includes("hall") && !type.includes("exam"))
  );
  if (isExcluded) return false;

  // Must be a Classroom, Examination Hall, Exam Hall, Seminar Hall, Auditorium, or general classroom/room
  const isClassroomOrHall =
    !type ||
    type.includes("class") ||
    type.includes("exam") ||
    type.includes("hall") ||
    type.includes("auditorium") ||
    type === "room" ||
    name.includes("room") ||
    name.includes("hall") ||
    name.includes("class");

  return isClassroomOrHall;
};

// Strict Hall Conflict Semantics: Room is UNAVAILABLE if another schedule uses it during overlapping time
const getEligibleRooms = (schedules, entry, editingId = null, exam = null, roomsList = []) => {
  const selectedLevels = (exam?.levelIds || [exam?.levelId]).filter(Boolean).map(normalizeId);
  const entryDate = canonicalDate(entry?.scheduleDate || entry?.date || entry?.examDate);
  return ensureArray(roomsList).filter((room) => {
    if (!room) return false;
    // Must be active and suitable for examinations (Classroom or Examination Hall)
    if (!isExamEligibleRoom(room)) return false;

    // Level filtering: If room is level specific (not ALL, not 0, not empty), exam must include that level
    const roomLevel = normalizeStatus(room.levelId);
    if (room.levelId && !["ALL", "0", "", "NULL", "UNDEFINED"].includes(roomLevel)) {
      if (selectedLevels.length > 0 && !selectedLevels.includes(normalizeId(room.levelId))) {
        return false;
      }
    }
    // Strict Hall conflict check: Cannot share Hall with any other concurrent schedule
    if (!entryDate || !entry?.startTime || !entry?.endTime) return true;
    const isOccupiedByAnotherSchedule = schedules.some(
      (s) =>
        !isSameSessionOrSelf(s, entry, editingId, exam) &&
        canonicalDate(s.scheduleDate || s.date || s.examDate) === entryDate &&
        hasTimeOverlap(entry.startTime, entry.endTime, s.startTime, s.endTime) &&
        (
          getScheduleHallIds(s).includes(normalizeId(room.id)) ||
          (s.roomId && normalizeId(s.roomId) === normalizeId(room.id)) ||
          (s.roomIdentifier && (
            normalizeId(room.id) === normalizeId(s.roomIdentifier) ||
            String(room.roomNumber ?? "").trim().toLowerCase() === String(s.roomIdentifier).trim().toLowerCase() ||
            String(room.name ?? "").trim().toLowerCase() === String(s.roomIdentifier).trim().toLowerCase() ||
            String(room.code ?? "").trim().toLowerCase() === String(s.roomIdentifier).trim().toLowerCase()
          ))
        ),
    );
    return !isOccupiedByAnotherSchedule;
  });
};

const getSelectedProgramsForGroup = (exam, groupId) => {
  const gid = normalizeId(groupId);
  const selections = exam?.groupProgramSelections;
  if (Array.isArray(selections)) {
    const selection = selections.find((item) => normalizeId(item?.groupId) === gid);
    if (selection) return [...new Set(ensureArray(selection.programIds).map(normalizeId).filter(Boolean))];
  } else if (selections && typeof selections === "object") {
    if (Object.prototype.hasOwnProperty.call(selections, gid)) {
      return [...new Set(ensureArray(selections[gid]).map(normalizeId).filter(Boolean))];
    }
  }
  const allPrograms = !exam?.programId && !ensureArray(exam?.programIds).length;
  return allPrograms ? [] : [...new Set(ensureArray(exam?.programIds || (exam?.programId ? [exam.programId] : [])).map(normalizeId).filter(Boolean))];
};

const getScopedGroupStudents = (exam, groupId, programs = [], students = []) => {
  const programIds = getSelectedProgramsForGroup(exam, groupId);
  const scopedExam = {
    ...exam,
    programId: programIds[0] || "",
    programIds,
    groupProgramSelections: { [normalizeId(groupId)]: programIds },
  };
  return getGroupStudents(scopedExam, {
    groupId: normalizeId(groupId),
    academicLevelIds: exam?.academicLevelIds || exam?.levelIds || (exam?.levelId ? [exam.levelId] : []),
    programIds,
  }, programs, students);
};

const getScopedCandidateStrength = (exam, groupId, programs = [], students = []) =>
  getScopedGroupStudents(exam, groupId, programs, students).length;

// Active invigilators must be available for the full session.
const getEligibleInvigilators = (schedules, entry, editingId = null, facultyList = [], subjectsList = [], exam = null) => {
  const entrySubjectIds = [
    entry?.subjectId,
    ...(entry?.includedSubjectIds || []),
  ].map(normalizeId).filter(Boolean);
  const entryDate = canonicalDate(entry?.scheduleDate || entry?.date || entry?.examDate);

  return facultyList.filter((f) => {
    if (f.isActive === false || f.status === "Inactive") return false;
    if (f.isTeaching === false || f.type === "NON_TEACHING" || (f.role && String(f.role).toLowerCase().includes("non-teaching"))) return false;
    const fId = normalizeId(f.id);

    // Safeguard: Own-subject faculty exclusion
    // An invigilator cannot be assigned to an examination for the subject they teach.
    if (entrySubjectIds.length > 0 && Array.isArray(f.subjectsTaught) && f.subjectsTaught.length > 0) {
      const teachesThisSubject = entrySubjectIds.some((sId) =>
        f.subjectsTaught.map(normalizeId).includes(sId),
      );
      if (teachesThisSubject) return false;
    }

    if (entryDate) {
      const isAssignedConcurrently = schedules.some(
        (s) => {
          if (isSameSessionOrSelf(s, entry, editingId, exam)) return false;
          const sDate = canonicalDate(s.scheduleDate || s.date || s.examDate);
          if (!sDate || sDate !== entryDate) return false;

          const sStart = formatTimeOnly(s.startTime);
          const sEnd = formatTimeOnly(s.endTime);
          const entryStart = formatTimeOnly(entry?.startTime);
          const entryEnd = formatTimeOnly(entry?.endTime);

          if (entryStart && entryEnd && sStart && sEnd) {
            if (!hasTimeOverlap(entryStart, entryEnd, sStart, sEnd)) return false;
          }

          const sInvIds = getScheduleInvigilatorIds(s);
          if (sInvIds.includes(fId)) return true;
          if (s.invigilatorId && normalizeId(s.invigilatorId) === fId) return true;
          if (s.facultyId && normalizeId(s.facultyId) === fId) return true;
          if (s.facultyIdentifier) {
            const normIdent = normalizeId(s.facultyIdentifier);
            if (normIdent && normIdent === fId) return true;
            const sIdentClean = String(s.facultyIdentifier).trim().toLowerCase().replace(/[^a-z0-9]/g, "");
            const fNameClean = String(f.name ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
            const fFullNameClean = String(f.fullName ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
            if (sIdentClean && (sIdentClean === fNameClean || sIdentClean === fFullNameClean)) return true;
          }
          return false;
        }
      );
      if (isAssignedConcurrently) return false;
    }

    return true;
  });
};

// Extract room/hall or invigilator booking collision details from backend error responses
const parseBookingConflict = (error, roomsList = [], facultyList = []) => {
  const rawMsg =
    error?.response?.data?.details ||
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.response?.data?.detail ||
    (typeof error?.response?.data === "string" ? error.response.data : "") ||
    error?.message ||
    "";

  if (!rawMsg) return null;

  const regex = /(?:Room\/Hall|Room|Hall|Faculty|Invigilator)\s*['"]?([^'"]+?)['"]?\s+is already (?:booked|assigned).*?during\s*([0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?)\s*-\s*([0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?)\s*on\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/i;
  const match = String(rawMsg).match(regex);
  if (!match) return null;

  const rawIdentifier = match[1].trim();
  const startTime = match[2].slice(0, 5);
  const endTime = match[3].slice(0, 5);
  const date = match[4].trim();

  const isRoomConflict = /Room|Hall/i.test(rawMsg);
  const isFacultyConflict = /Faculty|Invigilator/i.test(rawMsg);

  let roomId = null;
  const roomIdentifier = rawIdentifier.trim();
  let facultyId = null;
  const facultyIdentifier = rawIdentifier.trim();

  if (isRoomConflict || !isFacultyConflict) {
    const target = rawIdentifier.trim().toLowerCase();
    const strippedTarget = target.replace(/^(?:room\/hall|room|hall)\s+/i, "").trim();
    const cleanTarget = strippedTarget.replace(/[^a-z0-9]/g, "");

    const matchedRoom = (roomsList || []).find((r) => {
      if (!r) return false;
      const id = normalizeId(r.id ?? r.roomId).trim().toLowerCase();
      const num = String(r.roomNumber ?? "").trim().toLowerCase();
      const name = String(r.name ?? r.roomName ?? "").trim().toLowerCase();
      const code = String(r.code ?? r.roomCode ?? "").trim().toLowerCase();

      if (id && (id === target || id === strippedTarget)) return true;
      if (num && (num === target || num === strippedTarget)) return true;
      if (name && (name === target || name === strippedTarget)) return true;
      if (code && (code === target || code === strippedTarget)) return true;

      const cleanNum = num.replace(/[^a-z0-9]/g, "");
      const cleanName = name.replace(/[^a-z0-9]/g, "");
      const cleanCode = code.replace(/[^a-z0-9]/g, "");
      if (cleanTarget && cleanTarget.length >= 2) {
        if (cleanNum && cleanNum === cleanTarget) return true;
        if (cleanName && cleanName === cleanTarget) return true;
        if (cleanCode && cleanCode === cleanTarget) return true;
      }

      if (cleanTarget.length >= 2) {
        if (cleanName && cleanName.includes(cleanTarget)) return true;
        if (cleanNum && cleanTarget.includes(cleanNum) && cleanNum.length >= 2) return true;
      }

      return false;
    });

    if (matchedRoom) {
      roomId = normalizeId(matchedRoom.id ?? matchedRoom.roomId);
    }
  }

  if (isFacultyConflict) {
    const target = rawIdentifier.trim().toLowerCase();
    const cleanTarget = target.replace(/[^a-z0-9]/g, "");

    const matchedFaculty = (facultyList || []).find((f) => {
      if (!f) return false;
      const id = normalizeId(f.id).trim().toLowerCase();
      const name = String(f.name ?? "").trim().toLowerCase();
      const fullName = String(f.fullName ?? "").trim().toLowerCase();
      const composed = `${f.firstName || ""} ${f.lastName || ""}`.trim().toLowerCase();

      if (id && id === target) return true;
      if (name && name === target) return true;
      if (fullName && fullName === target) return true;
      if (composed && composed === target) return true;

      const cleanName = name.replace(/[^a-z0-9]/g, "");
      const cleanFull = fullName.replace(/[^a-z0-9]/g, "");
      const cleanComposed = composed.replace(/[^a-z0-9]/g, "");
      if (cleanTarget && cleanTarget.length >= 2) {
        if (cleanName && cleanName === cleanTarget) return true;
        if (cleanFull && cleanFull === cleanTarget) return true;
        if (cleanComposed && cleanComposed === cleanTarget) return true;
      }

      if (cleanTarget && cleanTarget.length >= 3) {
        if (cleanName && (cleanName.includes(cleanTarget) || cleanTarget.includes(cleanName))) return true;
        if (cleanFull && (cleanFull.includes(cleanTarget) || cleanTarget.includes(cleanFull))) return true;
        if (cleanComposed && (cleanComposed.includes(cleanTarget) || cleanTarget.includes(cleanComposed))) return true;
      }

      return false;
    });

    if (matchedFaculty) {
      facultyId = normalizeId(matchedFaculty.id);
    }
  }

  return {
    rawIdentifier,
    roomId,
    roomIdentifier,
    facultyId,
    facultyIdentifier,
    startTime,
    endTime,
    date,
    isRoomConflict,
    isFacultyConflict,
  };
};

// Cache & In-flight tracking for available-halls to prevent duplicate and repeated network hits
const availableHallsCache = new Map();
const availableHallsInFlight = new Map();
const clearAvailableHallsCache = () => {
  availableHallsCache.clear();
  availableHallsInFlight.clear();
};

const fetchBackendAvailableHalls = async (date, startTime, endTime, examId, campusId, excludeScheduleId = null) => {
  if (!date || !startTime || !endTime) return null;
  const cDate = canonicalDate(date);
  const formattedStart = startTime.length === 5 ? `${startTime}:00` : startTime;
  const formattedEnd = endTime.length === 5 ? `${endTime}:00` : endTime;
  const cacheKey = `${cDate}_${formattedStart}_${formattedEnd}_${normalizeId(examId)}_${normalizeId(campusId)}_${normalizeId(excludeScheduleId)}`;

  const cached = availableHallsCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < 180000) {
    return cached.data;
  }

  if (availableHallsInFlight.has(cacheKey)) {
    return availableHallsInFlight.get(cacheKey);
  }

  const fetchPromise = (async () => {
    try {
      const numExclude = Number(excludeScheduleId);
      const res = await apiClient.get("/api/v1/examinations/available-halls", {
        params: {
          date: cDate,
          examDate: cDate,
          startTime: formattedStart,
          endTime: formattedEnd,
          examinationId: examId ? Number(examId) || undefined : undefined,
          campusId: campusId ? Number(campusId) || undefined : undefined,
          excludeScheduleId: !isNaN(numExclude) && numExclude > 0 ? numExclude : undefined,
        },
        timeout: 15000,
      });
      const payload = res.data?.data ?? res.data ?? [];
      let result = null;
      if (Array.isArray(payload) && payload.length > 0) {
        const idSet = new Set();
        payload.forEach((h) => {
          if (!h) return;
          const id = normalizeId(h.id ?? h.roomId);
          if (id) idSet.add(id);
          const num = String(h.roomNumber ?? "").trim().toLowerCase();
          if (num) idSet.add(num);
          const name = String(h.roomName ?? h.name ?? "").trim().toLowerCase();
          if (name) idSet.add(name);
          const code = String(h.roomCode ?? h.code ?? "").trim().toLowerCase();
          if (code) idSet.add(code);
        });
        result = idSet;
      }
      availableHallsCache.set(cacheKey, { timestamp: Date.now(), data: result });
      return result;
    } catch {
      // Silently fallback to local eligibility filtering
      return null;
    } finally {
      availableHallsInFlight.delete(cacheKey);
    }
  })();

  availableHallsInFlight.set(cacheKey, fetchPromise);
  return fetchPromise;
};

// Complete-or-fail Automatic Hall and Invigilator Allocation
const autoAssignHallsAndInvigilators = (
  exam,
  targetGroupId,
  date,
  startTime,
  endTime,
  currentSchedules,
  currentScheduleId = null,
  roomsList = [],
  facultyList = [],
  programsList = [],
  subjectContext = null,
  studentsList = [],
  backendAvailableHallIds = null,
) => {
  const genuineStrength = getRequiredCandidateStrength(exam, targetGroupId, programsList, false, studentsList);
  if (genuineStrength <= 0) return null;
  const requiredStrength = genuineStrength;
  let eligibleRooms = getEligibleRooms(
    currentSchedules,
    { date, startTime, endTime },
    currentScheduleId,
    exam,
    roomsList,
  );

  // If backend provided verified available-halls for this slot, intersect with it
  if (backendAvailableHallIds && backendAvailableHallIds.size > 0) {
    const verified = eligibleRooms.filter((r) => {
      const id = normalizeId(r.id);
      const rid = normalizeId(r.roomId);
      const num = String(r.roomNumber ?? "").trim().toLowerCase();
      const name = String(r.name ?? r.roomName ?? "").trim().toLowerCase();
      const code = String(r.code ?? r.roomCode ?? "").trim().toLowerCase();
      return (
        backendAvailableHallIds.has(id) ||
        (rid && backendAvailableHallIds.has(rid)) ||
        (num && backendAvailableHallIds.has(num)) ||
        (name && backendAvailableHallIds.has(name)) ||
        (code && backendAvailableHallIds.has(code))
      );
    });
    if (verified.length > 0) {
      eligibleRooms = verified;
    }
  }

  const eligibleFaculty = getEligibleInvigilators(
    currentSchedules,
    {
      date,
      startTime,
      endTime,
      subjectId: subjectContext?.subjectId,
      includedSubjectIds: subjectContext?.includedSubjectIds,
    },
    currentScheduleId,
    facultyList,
    subjectContext?.subjectsList || [],
    exam,
  );

  // Compute duty count across current schedules for balanced faculty allocation
  const facultyDutyCounts = new Map();
  (currentSchedules || []).forEach((s) => {
    getScheduleInvigilatorIds(s).forEach((fid) => {
      facultyDutyCounts.set(fid, (facultyDutyCounts.get(fid) || 0) + 1);
    });
  });

  const shuffledEligible = shuffleArray(eligibleFaculty);
  const sortedFaculty = shuffledEligible.sort((a, b) => {
    const countA = facultyDutyCounts.get(normalizeId(a.id)) || 0;
    const countB = facultyDutyCounts.get(normalizeId(b.id)) || 0;
    return countA - countB;
  });

  let remaining = requiredStrength;
  const assignments = [];
  const usedFacultyIds = new Set();

  // Random room selection with capacity matching
  const singleFitRooms = eligibleRooms.filter((r) => (Number(r.capacity) || 0) >= requiredStrength);
  let sortedEligibleRooms = [];

  if (singleFitRooms.length > 0) {
    // Randomize among all eligible rooms that can accommodate the entire candidate strength
    sortedEligibleRooms = shuffleArray(singleFitRooms);
  } else {
    // If no single room fits, shuffle and sort so largest available combinations are used without fixed room bias
    sortedEligibleRooms = shuffleArray(eligibleRooms).sort(
      (a, b) => (Number(b.capacity) || 0) - (Number(a.capacity) || 0),
    );
  }

  for (const room of sortedEligibleRooms) {
    if (remaining <= 0) break;
    const roomCap = Number(room.capacity) || 0;
    if (roomCap <= 0) continue;

    const allocCount = Math.min(remaining, roomCap);
    const neededFacultyCount = requiredInvigilatorCount(allocCount);
    const roomFaculty = [];

    for (const f of sortedFaculty) {
      if (!usedFacultyIds.has(normalizeId(f.id))) {
        roomFaculty.push(normalizeId(f.id));
        usedFacultyIds.add(normalizeId(f.id));
        if (roomFaculty.length >= neededFacultyCount) break;
      }
    }

    // Every hall MUST receive the required number of invigilators
    if (roomFaculty.length < neededFacultyCount) {
      roomFaculty.forEach((fid) => usedFacultyIds.delete(fid));
      continue;
    }

    assignments.push({
      hallId: normalizeId(room.id),
      candidateCount: allocCount,
      invigilatorIds: roomFaculty,
    });

    remaining -= allocCount;
  }

  // Complete-or-fail verification: must allocate at least required candidate strength AND at least one room
  const totalAllocated = assignments.reduce((sum, a) => sum + (Number(a.candidateCount) || 0), 0);
  if (assignments.length === 0 || totalAllocated < requiredStrength) {
    return null;
  }

  return assignments;
};

const localDateTime = (date, time = "00:00") => {
  const [y, m, day] = String(date).split("-").map(Number);
  const [h, min] = String(time).split(":").map(Number);
  return new Date(y, m - 1, day, h || 0, min || 0);
};

const generateSequentialExamDates = (startDateStr, count = 1) => {
  const dates = [];
  let curr = new Date(startDateStr || new Date());
  while (dates.length < count) {
    if (curr.getDay() !== 0) {
      const yyyy = curr.getFullYear();
      const mm = String(curr.getMonth() + 1).padStart(2, "0");
      const dd = String(curr.getDate()).padStart(2, "0");
      dates.push(`${yyyy}-${mm}-${dd}`);
    }
    curr.setDate(curr.getDate() + 1);
  }
  return dates;
};

const calculateSuggestedEndDate = (startDateStr, subjectCount) => {
  if (!startDateStr) return "";
  const count = Math.max(1, subjectCount || 1);
  const dates = generateSequentialExamDates(startDateStr, count);
  return dates[dates.length - 1];
};

const resolveGroupText = (s, exam, groupsList = []) => {
  const safeGroups = ensureArray(groupsList);
  if (s?.groupName && s.groupName !== "—" && s.groupName !== "-") return s.groupName;
  if (s?.groupDisplay && s.groupDisplay !== "—" && s.groupDisplay !== "-") return s.groupDisplay;
  if (s?.groupId) {
    const byId = nameOf(safeGroups, s.groupId);
    if (byId && byId !== "—" && byId !== "-") return byId;
  }
  if (exam) {
    if (exam.groupName && exam.groupName !== "—" && exam.groupName !== "-") return exam.groupName;
    if (exam.group?.name && exam.group.name !== "—" && exam.group.name !== "-") return exam.group.name;
    if (exam.group?.groupName && exam.group.groupName !== "—") return exam.group.groupName;
    const ids = ensureArray(exam.groupIds || (exam.groupId ? [exam.groupId] : []));
    if (ids.length > 0) {
      const names = ids.map((gid) => nameOf(safeGroups, gid)).filter((n) => n && n !== "—" && n !== "-");
      if (names.length > 0) return names.join(", ");
    }
    if (Array.isArray(exam.groups) && exam.groups.length > 0) {
      const gNames = exam.groups.map((g) => g?.name || g?.groupName).filter(Boolean);
      if (gNames.length > 0) return gNames.join(", ");
    }
    const foundG = ["BIPC", "MPC", "CEC", "HEC", "MEC"].find((g) =>
      String(exam.name || exam.examName || "").toUpperCase().includes(g)
    );
    if (foundG) return foundG;
  }
  return "—";
};

const resolveProgramText = (s, exam, programsList = []) => {
  const safePrograms = ensureArray(programsList);
  if (s?.programName && s.programName !== "—" && s.programName !== "-") return s.programName;
  if (s?.programDisplay && s.programDisplay !== "—" && s.programDisplay !== "-") return s.programDisplay;
  if (s?.programId) {
    const byId = nameOf(safePrograms, s.programId);
    if (byId && byId !== "—" && byId !== "-") return byId;
  }
  if (exam) {
    if (exam.programName && exam.programName !== "—" && exam.programName !== "-") return exam.programName;
    if (exam.program?.name && exam.program.name !== "—" && exam.program.name !== "-") return exam.program.name;
    const ids = ensureArray(exam.programIds || (exam.programId ? [exam.programId] : []));
    if (ids.length > 0) {
      const names = ids.map((pid) => nameOf(safePrograms, pid)).filter((n) => n && n !== "—" && n !== "-");
      if (names.length > 0) return names.join(", ");
    }
    if (Array.isArray(exam.programs) && exam.programs.length > 0) {
      const pNames = exam.programs.map((p) => p?.name || p?.programName).filter(Boolean);
      if (pNames.length > 0) return pNames.join(", ");
    }
  }
  return "Regular";
};

// Format date to DD-MM-YYYY format matching Screenshot 2 reference
function formatDDMMYYYY(val) {
  if (!val) return "—";
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^\d{2}-\d{2}-\d{4}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      const parts = trimmed.split("T")[0].split("-");
      if (parts.length === 3) {
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
    }
  }
  try {
    const dObj = new Date(val);
    if (!isNaN(dObj.getTime())) {
      const day = String(dObj.getDate()).padStart(2, "0");
      const month = String(dObj.getMonth() + 1).padStart(2, "0");
      const year = dObj.getFullYear();
      return `${day}-${month}-${year}`;
    }
  } catch (_) {
    /* ignore date format error */
  }
  return String(val);
}

function resolveSubjectDisplay(s) {
  if (s.subjectName) return s.subjectName;
  if (s.patternName) return s.patternName;
  return s.subjectCode || "—";
}

function resolveExamDateDisplay(s, exam) {
  const rawDate = s.date || s.examDate || s.scheduleDate || s.examScheduleDate || exam?.startDate || exam?.date;
  return formatDDMMYYYY(rawDate);
}

function resolveInvigilatorDisplay(s) {
  if (s.invigilatorName && s.invigilatorName !== "—" && s.invigilatorName !== "-") {
    return s.invigilatorName;
  }
  const assigned = ensureArray(s.hallAssignments)
    .flatMap((a) => a.invigilatorNames || a.invigilatorIds || (a.invigilatorName ? [a.invigilatorName] : []))
    .filter(Boolean);
  if (assigned.length > 0) return assigned.join(", ");
  return s.invigilator && s.invigilator !== "—" ? s.invigilator : "—";
}

function resolveRoomDisplay(s) {
  if (s.roomName && s.roomName !== "—" && s.roomName !== "-") {
    return s.roomName;
  }
  const assigned = ensureArray(s.hallAssignments)
    .map((a) => a.hallName || a.roomNumber || a.roomName || a.hallId)
    .filter(Boolean);
  if (assigned.length > 0) return assigned.join(", ");
  return s.hall || s.roomNumber || "—";
}

function resolveModeDisplay(s) {
  const isObj = s.scheduleMode === "PATTERN_WISE" || Boolean(s.patternName) || s.mode === "Objective" || s.examMode === "Objective";
  if (isObj) return "Objective";
  const m = s.mode || s.examMode;
  if (!m || m === "Written" || m === "Subjective") return "Subjective";
  return m;
}

function directExportScheduleExcel(
  targetExams,
  schedules,
  groupsList = [],
  filename = "Examination_Schedules",
  programsList = [],
  academicYearsList = []
) {
  const safeExams = ensureArray(targetExams);
  const safeSchedules = ensureArray(schedules);

  if (!safeExams.length) return false;

  const aoa = [];
  const merges = [];
  const titleRowIndices = [];
  const genRowIndices = [];
  const sectionRowIndices = [];
  const headerRowIndices = [];

  const headers = [
    "Subject",
    "Exam Date",
    "Invigilator",
    "Exam Hall / Room",
    "Exam Mode",
  ];

  // 1. Top Title Row: "Examination Schedules" (Dark blue banner)
  const titleRowIdx = aoa.length;
  titleRowIndices.push(titleRowIdx);
  const mainTitleText = safeExams.length === 1 ? `${safeExams[0].name || safeExams[0].code || "Examination"} Schedule` : "Examination Schedules";
  aoa.push([mainTitleText, "", "", "", ""]);
  merges.push({ s: { r: titleRowIdx, c: 0 }, e: { r: titleRowIdx, c: 4 } });

  // 2. Subheader Row: "Generated On" | Date
  const genRowIdx = aoa.length;
  genRowIndices.push(genRowIdx);
  const todayFormatted = formatDDMMYYYY(new Date());
  aoa.push(["Generated On", todayFormatted, "", "", ""]);
  merges.push({ s: { r: genRowIdx, c: 1 }, e: { r: genRowIdx, c: 4 } });

  // Blank row separator below Generated On
  aoa.push([]);

  const THEMES = [
    { headerFg: "0F3567", headerBg: "CCE3FD", thBg: "E2EFFE" }, // Blue
    { headerFg: "134E28", headerBg: "CBEBD4", thBg: "E3F6EA" }, // Green
    { headerFg: "7A310C", headerBg: "FDE2CA", thBg: "FFF0E2" }, // Orange
    { headerFg: "4C1D95", headerBg: "E5DBF8", thBg: "F2EDFC" }, // Purple
  ];

  let hasAnyData = false;

  safeExams.forEach((exam, examIdx) => {
    let examSchedules = safeSchedules.filter((s) => {
      const sExamId = normalizeId(s.examId ?? s.examinationId);
      const eExamId = normalizeId(exam.id ?? exam.examinationId);
      return sExamId && eExamId ? sExamId === eExamId : true;
    });
    if (examSchedules.length === 0 && safeExams.length === 1) {
      examSchedules = safeSchedules;
    }

    const theme = THEMES[examIdx % THEMES.length];
    const examTitle = exam.name || exam.examName || "Examination";
    const yearName = nameOf(academicYearsList, exam.yearId || exam.academicYearId) !== "—"
      ? nameOf(academicYearsList, exam.yearId || exam.academicYearId)
      : (exam.academicYearName || exam.yearName || "");

    const examBanner = yearName && !examTitle.includes(yearName)
      ? `${examTitle} (${yearName})`
      : examTitle;

    // Exam Title Header Row
    const sectionRowIdx = aoa.length;
    sectionRowIndices.push({ idx: sectionRowIdx, theme });
    aoa.push([examBanner, "", "", "", ""]);
    merges.push({ s: { r: sectionRowIdx, c: 0 }, e: { r: sectionRowIdx, c: 4 } });

    // Table Column Header Row
    const headerRowIdx = aoa.length;
    headerRowIndices.push({ idx: headerRowIdx, theme });
    aoa.push([...headers]);

    // Data rows for this examination
    if (examSchedules.length > 0) {
      hasAnyData = true;
      examSchedules.forEach((s) => {
        const subjectText = resolveSubjectDisplay(s);
        const dateText = resolveExamDateDisplay(s, exam);
        const invigilatorText = resolveInvigilatorDisplay(s);
        const roomText = resolveRoomDisplay(s);
        const modeText = resolveModeDisplay(s);

        aoa.push([
          subjectText,
          dateText,
          invigilatorText,
          roomText,
          modeText,
        ]);
      });
    } else {
      const emptyRowIdx = aoa.length;
      aoa.push(["No sessions scheduled for this examination", "", "", "", ""]);
      merges.push({ s: { r: emptyRowIdx, c: 0 }, e: { r: emptyRowIdx, c: 4 } });
    }

    // Blank row separator before the next examination
    aoa.push([]);
  });

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet["!merges"] = merges;

  worksheet["!cols"] = [
    { wch: 34 }, // Subject
    { wch: 16 }, // Exam Date
    { wch: 28 }, // Invigilator
    { wch: 28 }, // Exam Hall / Room
    { wch: 18 }, // Exam Mode
  ];

  // Apply cell styling where supported
  const range = XLSX.utils.decode_range(worksheet["!ref"]);
  const borderThin = {
    top: { style: "thin", color: { rgb: "CBD5E1" } },
    bottom: { style: "thin", color: { rgb: "CBD5E1" } },
    left: { style: "thin", color: { rgb: "CBD5E1" } },
    right: { style: "thin", color: { rgb: "CBD5E1" } },
  };

  for (let R = range.s.r; R <= range.e.r; ++R) {
    const isMainTitle = titleRowIndices.includes(R);
    const isGenRow = genRowIndices.includes(R);
    const sectionMatch = sectionRowIndices.find((item) => item.idx === R);
    const headerMatch = headerRowIndices.find((item) => item.idx === R);

    for (let C = range.s.c; C <= range.e.c; ++C) {
      const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
      if (!worksheet[cellAddress]) continue;

      if (isMainTitle) {
        worksheet[cellAddress].s = {
          font: { bold: true, sz: 16, color: { rgb: "FFFFFF" } },
          fill: { fgColor: { rgb: "204070" } },
          alignment: { horizontal: "center", vertical: "center" },
        };
      } else if (isGenRow) {
        worksheet[cellAddress].s = {
          font: { bold: true, sz: 11, color: { rgb: "1E293B" } },
          border: borderThin,
          alignment: { horizontal: "left", vertical: "center" },
        };
      } else if (sectionMatch) {
        worksheet[cellAddress].s = {
          font: { bold: true, sz: 12, color: { rgb: sectionMatch.theme.headerFg } },
          fill: { fgColor: { rgb: sectionMatch.theme.headerBg } },
          border: borderThin,
          alignment: { horizontal: "left", vertical: "center" },
        };
      } else if (headerMatch) {
        worksheet[cellAddress].s = {
          font: { bold: true, sz: 11, color: { rgb: headerMatch.theme.headerFg } },
          fill: { fgColor: { rgb: headerMatch.theme.thBg } },
          border: borderThin,
          alignment: { horizontal: "left", vertical: "center" },
        };
      } else {
        worksheet[cellAddress].s = {
          font: { sz: 11, color: { rgb: "1E293B" } },
          border: borderThin,
          alignment: { horizontal: "left", vertical: "center" },
        };
      }
    }
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Examination_Schedules");
  XLSX.writeFile(workbook, `${filename.replace(/\s+/g, "_")}.xlsx`);
  return true;
}

// Exports examination schedules to PDF matching the reference schedule layout
async function directExportSchedulePdf(
  targetExams,
  schedules,
  groupsList = [],
  filename = "Examination_Schedules",
  programsList = [],
  academicYearsList = []
) {
  const safeExams = ensureArray(targetExams);
  const safeSchedules = ensureArray(schedules);
  if (!safeExams.length) return false;

  const [{ jsPDF }, autoTableModule, { resolvePdfCollegeBranding, renderJsPdfBrandingHeader }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    import("@/utils/pdfBranding.js"),
  ]);
  const branding = await resolvePdfCollegeBranding();
  const autoTable = autoTableModule?.default || autoTableModule;

  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 24;
  const contentWidth = pageWidth - margin * 2;
  const todayFormatted = formatDDMMYYYY(new Date());
  const pdfTitleText = safeExams.length === 1 ? `${safeExams[0].name || safeExams[0].code || "Examination"} Schedule` : "Examination Schedules";
  const { nextY } = renderJsPdfBrandingHeader(doc, branding, {
    unit: "pt",
    marginX: margin,
    topY: margin,
    documentTitle: pdfTitleText,
    documentSubtitle: `Generated On: ${todayFormatted}`,
  });
  let currentY = nextY + 6;

  const THEMES = [
    { headerBg: [204, 227, 253], thBg: [226, 239, 254], border: [158, 197, 247], text: [15, 53, 103] }, // Blue
    { headerBg: [203, 235, 212], thBg: [227, 246, 234], border: [153, 219, 171], text: [19, 78, 40] }, // Green
    { headerBg: [253, 226, 202], thBg: [255, 240, 226], border: [248, 190, 140], text: [122, 49, 12] }, // Orange
    { headerBg: [229, 219, 248], thBg: [242, 237, 252], border: [198, 180, 239], text: [76, 29, 149] }, // Purple
  ];

  // 1. Dark Blue Title Banner
  doc.setFillColor(32, 64, 112); // #204070
  doc.roundedRect(margin, currentY, contentWidth, 30, 3, 3, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfTitleText, pageWidth / 2, currentY + 20, { align: "center" });
  currentY += 36;

  // 2. Subheader Row: Generated On
  const genH = 22;
  doc.setDrawColor(148, 163, 184); // #94a3b8
  doc.setLineWidth(0.75);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, currentY, contentWidth, genH, "FD");

  const labelW = 140;
  doc.line(margin + labelW, currentY, margin + labelW, currentY + genH);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text("Generated On", margin + 10, currentY + 15);

  doc.setFont("helvetica", "bold");
  doc.text(todayFormatted, margin + labelW + 10, currentY + 15);
  currentY += genH + 14;

  // 3. Examination Blocks
  safeExams.forEach((exam, examIdx) => {
    let examSchedules = safeSchedules.filter((s) => {
      const sExamId = normalizeId(s.examId ?? s.examinationId);
      const eExamId = normalizeId(exam.id ?? exam.examinationId);
      return sExamId && eExamId ? sExamId === eExamId : true;
    });
    if (examSchedules.length === 0 && safeExams.length === 1) {
      examSchedules = safeSchedules;
    }

    const theme = THEMES[examIdx % THEMES.length];
    const examTitle = exam.name || exam.examName || "Examination";
    const yearName =
      nameOf(academicYearsList, exam.yearId || exam.academicYearId) !== "—"
        ? nameOf(academicYearsList, exam.yearId || exam.academicYearId)
        : exam.academicYearName || exam.yearName || "";

    const examBanner =
      yearName && !examTitle.includes(yearName)
        ? `${examTitle} (${yearName})`
        : examTitle;

    // Check page overflow
    if (currentY + 70 > pageHeight - margin) {
      doc.addPage();
      currentY = margin + 10;
    }

    // Exam Card Header
    const cardHeaderH = 22;
    doc.setFillColor(theme.headerBg[0], theme.headerBg[1], theme.headerBg[2]);
    doc.setDrawColor(theme.border[0], theme.border[1], theme.border[2]);
    doc.setLineWidth(0.75);
    doc.rect(margin, currentY, contentWidth, cardHeaderH, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(theme.text[0], theme.text[1], theme.text[2]);
    doc.text(examBanner, margin + 10, currentY + 15);
    currentY += cardHeaderH;

    // Table Data
    const tableBody =
      examSchedules.length > 0
        ? examSchedules.map((s) => [
            resolveSubjectDisplay(s),
            resolveExamDateDisplay(s, exam),
            resolveInvigilatorDisplay(s),
            resolveRoomDisplay(s),
            resolveModeDisplay(s),
          ])
        : [
            [
              {
                content: "No sessions scheduled for this examination",
                colSpan: 5,
                styles: { halign: "center", fontStyle: "italic", textColor: [100, 116, 139] },
              },
            ],
          ];

    const tableConfig = {
      startY: currentY,
      margin: { left: margin, right: margin },
      head: [["Subject", "Exam Date", "Invigilator", "Exam Hall / Room", "Exam Mode"]],
      body: tableBody,
      theme: "plain",
      headStyles: {
        fillColor: theme.thBg,
        textColor: theme.text,
        fontStyle: "bold",
        fontSize: 9,
        lineColor: theme.border,
        lineWidth: 0.5,
        cellPadding: 5,
      },
      bodyStyles: {
        fillColor: [255, 255, 255],
        textColor: [30, 41, 59],
        fontSize: 8.5,
        lineColor: theme.border,
        lineWidth: 0.5,
        cellPadding: 5,
      },
      columnStyles: {
        0: { cellWidth: contentWidth * 0.24 },
        1: { cellWidth: contentWidth * 0.16 },
        2: { cellWidth: contentWidth * 0.24 },
        3: { cellWidth: contentWidth * 0.22 },
        4: { cellWidth: contentWidth * 0.14 },
      },
      styles: {
        overflow: "linebreak",
      },
    };

    if (typeof autoTable === "function") {
      autoTable(doc, tableConfig);
    } else if (typeof doc.autoTable === "function") {
      doc.autoTable(tableConfig);
    }

    currentY = (doc.lastAutoTable?.finalY || currentY) + 14;
  });

  const dateStr = new Date().toISOString().split("T")[0];
  doc.save(`${filename.replace(/\s+/g, "_")}_${dateStr}.pdf`);
  return true;
}

// Validates hall assignments, capacity, and invigilator rules
function validateHallAssignments(
  assignments = [],
  exam,
  schedules,
  entry,
  editingId,
  targetGroupId,
  isFinalizing = false,
  roomsList = [],
  facultyList = [],
  subjectsList = [],
  programsList = [],
  studentsList = [],
) {
  const messages = [];
  const validAssignments = ensureArray(assignments);

  if (isFinalizing && !validAssignments.some((assignment) => assignment.hallId)) {
    messages.push("At least one examination hall must be assigned before finalizing.");
  }

  const seenHalls = new Set();
  const seenFaculty = new Set();

  validAssignments.forEach((a) => {
    if (!a.hallId) {
      if (isFinalizing || validAssignments.length > 1) {
        messages.push("Select a valid room for each hall assignment.");
      }
      return;
    }
    const room = findRoomMatch(roomsList, a);
    const resolvedHallId = normalizeId(room?.id ?? room?.roomId ?? a.hallId);
    if ((roomsList.length > 0 && !room) || (room && (normalizeStatus(room.status) === "INACTIVE" || room.isActive === false))) {
      messages.push("Select an active room.");
    }
    if (seenHalls.has(resolvedHallId)) messages.push("The same room cannot be added twice.");
    seenHalls.add(resolvedHallId);

    // Cross-Schedule Hall Validation: verify no classroom/hall is assigned to concurrent exam sessions
    const entryDate = canonicalDate(entry?.scheduleDate || entry?.date || entry?.examDate);
    if (entryDate && entry?.startTime && entry?.endTime && resolvedHallId) {
      const conflictingSchedule = schedules.find(
        (s) =>
          !isSameSessionOrSelf(s, entry, editingId, exam) &&
          canonicalDate(s.scheduleDate || s.date || s.examDate) === entryDate &&
          hasTimeOverlap(entry.startTime, entry.endTime, s.startTime, s.endTime) &&
          getScheduleHallIds(s).includes(resolvedHallId),
      );
      if (conflictingSchedule) {
        const roomTitle = room?.name || nameOf(roomsList, resolvedHallId, `Hall ${resolvedHallId}`);
        messages.push(
          `${roomTitle} is already assigned to another examination during ${conflictingSchedule.startTime}–${conflictingSchedule.endTime}.`,
        );
      }
    }

    const roomCap = Number(room?.capacity) || 0;
    const rawCandidateCount = Number(a.candidateCount);
    // Determine scoped candidate count for this hall assignment
    // Protect against stale backend count (e.g. 1920 total college active students)
    const effectiveGid = targetGroupId || entry?.groupId || exam?.groupIds?.[0] || exam?.groupId;
    const scopedStrength = (effectiveGid && exam)
      ? getScopedCandidateStrength(exam, effectiveGid, programsList, studentsList)
      : (Number(exam?.candidateCapacity || exam?.capacity || 0));

    let count = rawCandidateCount;
    if (scopedStrength > 0 && count > scopedStrength) {
      count = scopedStrength;
    }
    if (roomCap > 0 && count > roomCap && (scopedStrength > 0 ? scopedStrength <= roomCap : rawCandidateCount >= 100)) {
      count = scopedStrength > 0 ? Math.min(scopedStrength, roomCap) : roomCap;
    }

    if (!Number.isInteger(count) || count <= 0) messages.push(`${room?.name || "Room"} requires a positive candidate count.`);
    if (room && roomCap > 0 && count > roomCap) messages.push(`${room.name} capacity is ${room.capacity}.`);
    const validInvigilators = (a.invigilatorIds || []).filter(
      (id) => id && normalizeId(id) !== "0" && normalizeId(id) !== "undefined" && normalizeId(id) !== "null",
    );

    const neededInv = requiredInvigilatorCount(count);
    if (validInvigilators.length < neededInv) {
      if (isFinalizing || validInvigilators.length > 0) {
        messages.push(`${room?.name || "Room"} has ${count} candidates and requires at least ${neededInv} invigilator${neededInv > 1 ? "s" : ""}, but only ${validInvigilators.length} assigned.`);
      }
    }

    validInvigilators.forEach((id) => {
      const nid = normalizeId(id);
      const facMember = facultyList.find((f) => normalizeId(f.id) === nid);
      const facName = facMember?.name || a.invigilatorName || a.invigilator || entry?.invigilatorName || entry?.invigilator || nameOf(facultyList, id, `Faculty ${id}`);
      if (facMember) {
        if (facMember.isActive === false || normalizeStatus(facMember.status) === "INACTIVE") {
          messages.push("Select an active teaching faculty member.");
        }
      } else if (facultyList.length > 0 && !a.invigilatorName && !a.invigilator && !entry?.invigilatorName && !entry?.invigilator) {
        messages.push("Select an active teaching faculty member.");
      }

      // Same-session double room assignment check
      if (seenFaculty.has(nid)) {
        messages.push(`${facName} cannot cover two rooms simultaneously.`);
      }
      seenFaculty.add(nid);

      // Safeguard: Own-subject faculty exclusion
      const entrySubjectIds = [entry?.subjectId, ...(entry?.includedSubjectIds || [])].map(normalizeId).filter(Boolean);
      if (facMember && entrySubjectIds.length > 0 && Array.isArray(facMember?.subjectsTaught) && entrySubjectIds.some((sId) => facMember.subjectsTaught.map(normalizeId).includes(sId))) {
        messages.push(`${facName} teaches ${entry.subjectName || "this subject"} and cannot invigilate their own subject examination.`);
      }

      // Cross-schedule concurrent faculty assignment check
      if (entryDate && entry?.startTime && entry?.endTime) {
        const conflictingFacSchedule = schedules.find(
          (s) =>
            !isSameSessionOrSelf(s, entry, editingId, exam) &&
            canonicalDate(s.scheduleDate || s.date || s.examDate) === entryDate &&
            hasTimeOverlap(entry.startTime, entry.endTime, s.startTime, s.endTime) &&
            getScheduleInvigilatorIds(s).includes(nid),
        );
        if (conflictingFacSchedule) {
          const otherHall = conflictingFacSchedule.roomName || "another hall";
          messages.push(
            `${facName} is already assigned to invigilate in ${otherHall} during ${conflictingFacSchedule.startTime}–${conflictingFacSchedule.endTime}. Faculty cannot cover concurrent halls.`,
          );
        }
      }

    });
  });
  return messages;
}

function validateScheduleEntry(
  exam,
  entry,
  schedules,
  editingId,
  roomsList = [],
  facultyList = [],
  isFinalizing = false,
  subjectsList = [],
  groupsList = [],
  programsList = [],
  studentsList = [],
) {
  const messages = [];
  if (schedules.some((saved) => !isSameSessionOrSelf(saved, entry, editingId, exam) && normalizeId(saved.examId) === normalizeId(exam.id) && normalizeId(saved.groupId) === normalizeId(entry.groupId) && (entry.patternName ? saved.patternName === entry.patternName : entry.subjectId && normalizeId(saved.subjectId) === normalizeId(entry.subjectId)))) messages.push("This subject or pattern already has a schedule. Edit the saved entry to reschedule it.");
  const isCombined = isCombinedExamination(exam);
  const isRegular = isRegularExamination(exam);
  const entryDate = canonicalDate(entry?.scheduleDate || entry?.date || entry?.examDate);

  if (!entryDate || (exam.startDate && entryDate < canonicalDate(exam.startDate)) || (exam.endDate && entryDate > canonicalDate(exam.endDate)))
    messages.push("Exam date must be within the examination period.");

  // Cross-Schedule Multi-Group Time Sync
  if (isRegular && entry.subjectId && entryDate && entry.startTime && entry.endTime) {
    const parallelSameSubjectOtherGroup = schedules.find(
      (s) =>
        normalizeId(s.examId) === normalizeId(exam.id) &&
        (!editingId || normalizeId(s.id) !== normalizeId(editingId)) &&
        normalizeId(s.groupId) !== normalizeId(entry.groupId) &&
        normalizeId(s.subjectId) === normalizeId(entry.subjectId),
    );
    if (parallelSameSubjectOtherGroup) {
      if (
        canonicalDate(parallelSameSubjectOtherGroup.scheduleDate || parallelSameSubjectOtherGroup.date || parallelSameSubjectOtherGroup.examDate) !== entryDate ||
        parallelSameSubjectOtherGroup.startTime !== entry.startTime ||
        parallelSameSubjectOtherGroup.endTime !== entry.endTime
      ) {
        messages.push(
          `Same regular subject (${entry.subjectName || "Subject"}) scheduled across multiple groups must share identical examination date and time intervals.`,
        );
      }
    }
  }

  // Same-Day Subject Schedule Non-Overlap Validation per Group
  if (isRegular && entryDate && !isCombined && entry.startTime && entry.endTime) {
    const overlappingDateSchedule = schedules.find(
      (s) =>
        normalizeId(s.examId) === normalizeId(exam.id) &&
        !isSameSessionOrSelf(s, entry, editingId, exam) &&
        normalizeId(s.groupId) === normalizeId(entry.groupId) &&
        canonicalDate(s.scheduleDate || s.date || s.examDate) === entryDate &&
        hasTimeOverlap(entry.startTime, entry.endTime, s.startTime, s.endTime),
    );
    if (overlappingDateSchedule) {
      const groupName = nameOf(groupsList, entry.groupId, "this group");
      messages.push(
        `Time conflict on ${d(entryDate)} for ${groupName}: Overlaps with ${overlappingDateSchedule.subjectName || "another session"} (${overlappingDateSchedule.startTime}–${overlappingDateSchedule.endTime}).`,
      );
    }
  }

  if (isCombined) {
    if (isFinalizing && entry.combinedConfigurationVerified === false) messages.push("The server did not return the combined subjects, pattern and group. Backend persistence must be corrected before finalization.");
    if (!entry.patternName) {
      messages.push("Examination pattern is required.");
    }
    if (!entry.includedSubjectIds || ensureArray(entry.includedSubjectIds).length === 0) {
      messages.push("Included subjects are required for combined examination scheduling.");
    }
  }

  if (isRegular && !entry.subjectId) {
    messages.push("Subject is required.");
  }

  const sMin = parseTimeToMinutes(entry.startTime);
  const eMin = parseTimeToMinutes(entry.endTime);
  if (!entry.startTime || !entry.endTime || eMin <= sMin)
    messages.push("End time must be later than start time.");
  const totalMarksNum = Number(entry.totalMarks);
  if (!(totalMarksNum > 0)) messages.push("Total Marks must be a positive number.");
  const minPassMarks = totalMarksNum > 0 ? Math.ceil(totalMarksNum * 0.35) : 35;
  if (isCombined) {
    const pct = Number(entry.passPercentage);
    if (!Number.isFinite(pct) || pct < 35 || pct > 100) {
      messages.push("Pass Percentage must be between 35% and 100% (minimum 35% per board guidelines).");
    }
  } else {
    const passMarks = Number(entry.passingMarks);
    if (!Number.isFinite(passMarks) || passMarks < minPassMarks || passMarks > totalMarksNum) {
      messages.push(`Passing Marks must be at least ${minPassMarks} (35% of Total Marks) and at most ${totalMarksNum}.`);
    }
  }

  const effectiveAssignments = ensureArray(entry.hallAssignments);
  messages.push(...validateHallAssignments(effectiveAssignments, exam, schedules, entry, editingId, entry.groupId, isFinalizing, roomsList, facultyList, subjectsList, programsList, studentsList));

  // Points 7, 8, 9: Invigilator Validation (Availability, Time Overlap & Own-Subject Exclusion)
  if (facultyList && facultyList.length > 0) {
    const eligibleFacultyIds = getEligibleInvigilators(schedules, entry, editingId, facultyList, subjectsList, exam).map((f) => normalizeId(f.id));

    // Intra-entry duplicate check (same invigilator in multiple halls of same session)
    const rawAllHallInvs = effectiveAssignments
      .flatMap((a) => a.invigilatorIds || [])
      .map(normalizeId)
      .filter((id) => id && id !== "0" && id !== "undefined" && id !== "null");

    const seenInEntry = new Set();
    rawAllHallInvs.forEach((nid) => {
      if (seenInEntry.has(nid)) {
        const facultyMember = facultyList.find((f) => normalizeId(f.id) === nid);
        messages.push(`${facultyMember?.name || `Faculty #${nid}`} is assigned to multiple halls in the same schedule.`);
      }
      seenInEntry.add(nid);
    });

    const distinctEntryInvIds = Array.from(new Set([
      ...rawAllHallInvs,
      entry.invigilatorId,
      entry.facultyId,
    ].map(normalizeId).filter((id) => id && id !== "0" && id !== "undefined" && id !== "null")));

    distinctEntryInvIds.forEach((nid) => {
      const facultyMember = facultyList.find((f) => normalizeId(f.id) === nid);
      if (facultyMember && !eligibleFacultyIds.includes(nid)) {
        const isOverlapping = schedules.some(
          (s) =>
            !isSameSessionOrSelf(s, entry, editingId, exam) &&
            canonicalDate(s.scheduleDate || s.date || s.examDate) === entryDate &&
            hasTimeOverlap(entry.startTime, entry.endTime, s.startTime, s.endTime) &&
            getScheduleInvigilatorIds(s).includes(nid),
        );
        const entrySubjectIds = [entry?.subjectId, ...(entry?.includedSubjectIds || [])].map(normalizeId).filter(Boolean);
        const teachesSubject = entrySubjectIds.length > 0 && Array.isArray(facultyMember.subjectsTaught) && entrySubjectIds.some((sId) => facultyMember.subjectsTaught.map(normalizeId).includes(sId));
        if (teachesSubject) {
          messages.push(`${facultyMember.name || nameOf(facultyList, nid)} teaches ${entry.subjectName || "this subject"} and cannot invigilate their own subject examination.`);
        } else if (isOverlapping) {
          messages.push(`Invigilator is already assigned to another examination during the selected time: ${facultyMember.name || nameOf(facultyList, nid)}.`);
        } else {
          messages.push(`${facultyMember.name || nameOf(facultyList, nid)} is not an active, available invigilator.`);
        }
      }
    });
  }
  return messages;
}

const matchesScheduleGroup = (schedule, targetGroupId, exam = null, subjectsList = []) => {
  if (!schedule || !targetGroupId) return false;
  const targetGid = normalizeId(targetGroupId);
  const schedGid = normalizeId(schedule.groupId);
  if (schedGid && schedGid !== "0") return schedGid === targetGid;

  if (exam && isCombinedExamination(exam)) {
    const grpPatterns = ensureArray(exam.selectedGroupPatterns?.[targetGid]).filter(Boolean).map((p) => String(p).trim().toLowerCase());
    const schPattern = String(schedule.patternName || "").trim().toLowerCase();
    if (schPattern && grpPatterns.includes(schPattern)) return true;
  }

  if (schedule.subjectId && exam) {
    const groupSubs = getSelectedSubjectsForExam(exam, targetGid, subjectsList);
    if (groupSubs.some((sub) => normalizeId(sub.id) === normalizeId(schedule.subjectId))) return true;
  }

  const ids = ensureArray(exam?.groupIds || [exam?.groupId]).filter(Boolean).map(normalizeId);
  return ids.length === 1 && ids[0] === targetGid;
};

function validateScheduleReadiness(
  exam,
  schedules,
  groupsList = [],
  subjectsList = [],
  roomsList = [],
  facultyList = [],
  programsList = [],
  studentsList = [],
) {
  const entries = schedules.filter((s) => normalizeId(s.examId) === normalizeId(exam.id));
  const messages = [];
  const isCombined = isCombinedExamination(exam);
  const groupIds = (exam.groupIds || [exam.groupId]).filter(Boolean).map(normalizeId);

  if (isCombined) {
    const normalizePat = (v) => String(v || "").trim().toLowerCase();
    groupIds.forEach((gid) => {
      const groupName = nameOf(groupsList, gid, `Group ${gid}`);
      const configuredPatterns = ((exam.selectedGroupPatterns && exam.selectedGroupPatterns[gid]) || [exam.examPattern]).filter(Boolean);
      configuredPatterns.forEach((pName) => {
        const targetPat = normalizePat(pName);
        const hasPatternScheduled = entries.some((s) => {
          const inGroup =
            normalizeId(s.groupId) === gid ||
            matchesScheduleGroup(s, gid, exam, subjectsList) ||
            groupIds.length <= 1;
          if (!inGroup) return false;
          const sPat = normalizePat(s.patternName);
          const sSub = normalizePat(s.subjectName);
          if (sPat && targetPat && sPat === targetPat) return true;
          if (sSub && targetPat && sSub.includes(targetPat)) return true;
          if (
            configuredPatterns.length <= 1 &&
            (s.scheduleMode === "PATTERN_WISE" ||
              sSub === "core session" ||
              sSub === "combined pattern" ||
              normalizePat(s.mode) === "objective" ||
              !sPat)
          ) {
            return true;
          }
          return false;
        });
        if (!hasPatternScheduled) {
          messages.push(`[${groupName}] Pattern "${pName}" session has not been scheduled.`);
        }
      });
    });

    const combinedEntries = entries.filter((s) => s.scheduleMode === "PATTERN_WISE" || Boolean(s.patternName));
    if (combinedEntries.length > 0) {
      const canonicalExamDate = canonicalDate(exam.startDate);
      const referenceStart = formatTimeOnly(combinedEntries[0].startTime);
      const referenceEnd = formatTimeOnly(combinedEntries[0].endTime);

      combinedEntries.forEach((entry) => {
        const entryDate = canonicalDate(entry.date || entry.examDate);
        if (canonicalExamDate && entryDate !== canonicalExamDate) {
          const gName = nameOf(groupsList, entry.groupId, `Group ${entry.groupId}`);
          messages.push(`[${gName}] Objective schedule date (${entryDate || "unset"}) must match examination start date (${canonicalExamDate}).`);
        }
        if (formatTimeOnly(entry.startTime) !== referenceStart || formatTimeOnly(entry.endTime) !== referenceEnd) {
          const gName = nameOf(groupsList, entry.groupId, `Group ${entry.groupId}`);
          messages.push(`[${gName}] All Objective groups must share the exact same start time (${referenceStart}) and end time (${referenceEnd}).`);
        }
      });
    }
  } else {
    const selIds = ensureArray(exam.selectedSubjectIds).map(normalizeId).filter(Boolean);
    groupIds.forEach((gid) => {
      const groupName = nameOf(groupsList, gid, `Group ${gid}`);
      const groupSubs = getSelectedSubjectsForExam(exam, gid, subjectsList);
      const hasScheduledSecondLanguage = entries.some((s) => {
        const matchesGroup =
          !s.groupId ||
          normalizeId(s.groupId) === gid ||
          matchesScheduleGroup(s, gid, exam, subjectsList) ||
          groupIds.length <= 1;
        if (!matchesGroup) return false;
        const matchedSub = subjectsList.find(
          (sub) => normalizeId(sub.id ?? sub.subjectId) === normalizeId(s.subjectId)
        );
        const subName = matchedSub?.name || s.subjectName || "";
        return (matchedSub ? isLanguageSubject(matchedSub) : false) && !/^english/i.test(subName.trim());
      });

      groupSubs.forEach((subject) => {
        const subId = normalizeId(subject.id ?? subject.subjectId);
        const isScheduled = entries.some(
          (s) =>
            (normalizeId(s.subjectId) === subId ||
              (s.subjectCode && subject.code && String(s.subjectCode).toUpperCase() === String(subject.code).toUpperCase()) ||
              (s.subjectName && subject.name && String(s.subjectName).toLowerCase().includes(String(subject.name).toLowerCase()))) &&
            (!s.groupId || normalizeId(s.groupId) === gid || matchesScheduleGroup(s, gid, exam, subjectsList) || groupIds.length <= 1),
        );
        if (!isScheduled) {
          const isOptionalSecondLanguage =
            selIds.length === 0 &&
            isLanguageSubject(subject) &&
            !/^english/i.test(String(subject.name || "").trim()) &&
            hasScheduledSecondLanguage;
          if (!isOptionalSecondLanguage) {
            messages.push(`[${groupName}] ${subject.name || "Subject " + subId} has not been scheduled.`);
          }
        }
      });
    });
  }

  // Requirement 14: Capacity Validation
  groupIds.forEach((gid) => {
    const groupName = nameOf(groupsList, gid, `Group ${gid}`);
    const reqStrength = getScopedCandidateStrength(exam, gid, programsList, studentsList);
    if (reqStrength <= 0) {
      messages.push(
        `Candidate strength for ${groupName} could not be determined. Please verify active student enrollments, programs, and academic levels before finalizing.`,
      );
    } else {
      const grpEntries = entries.filter((s) => normalizeId(s.groupId) === gid || matchesScheduleGroup(s, gid, exam, subjectsList));
      grpEntries.forEach((entry) => {
        const allocatedStrength = ensureArray(entry.hallAssignments).reduce(
          (total, assignment) => total + (Number(assignment.candidateCount) || 0),
          0,
        );
        if (allocatedStrength < reqStrength) {
          messages.push(
            `${groupName} requires ${reqStrength} candidate seats, but only ${allocatedStrength} candidates are allocated for ${entry.subjectName || "session"}.`,
          );
        }
      });
    }
  });

  entries.forEach((entry) =>
    messages.push(...validateScheduleEntry(exam, entry, schedules, entry.id, roomsList, facultyList, true, subjectsList, groupsList, programsList, studentsList)),
  );
  return [...new Set(messages)];
}

const isGroupScheduleReady = (
  exam,
  groupId,
  schedules,
  subjectsList = [],
  roomsList = [],
  facultyList = [],
  programsList = [],
  groupsList = [],
  studentsList = [],
) => {
  if (!exam || !groupId) return false;
  const gid = normalizeId(groupId);
  const isCombined = isCombinedExamination(exam);
  const grpEntries = schedules.filter(
    (s) =>
      normalizeId(s.examId) === normalizeId(exam.id) &&
      (normalizeId(s.groupId) === gid || matchesScheduleGroup(s, gid, exam, subjectsList)),
  );
  if (!grpEntries.length) return false;

  // 1. Completeness: required subjects or pattern sessions
  if (isCombined) {
    const normalizePat = (v) => String(v || "").trim().toLowerCase();
    const configuredPatterns = ((exam.selectedGroupPatterns && exam.selectedGroupPatterns[gid]) || [exam.examPattern]).filter(Boolean);
    if (!configuredPatterns.length) return false;
    for (const pName of configuredPatterns) {
      const targetPat = normalizePat(pName);
      const matched = grpEntries.some((s) => {
        const sPat = normalizePat(s.patternName);
        const sSub = normalizePat(s.subjectName);
        if (sPat && targetPat && sPat === targetPat) return true;
        if (sSub && targetPat && sSub.includes(targetPat)) return true;
        if (
          configuredPatterns.length <= 1 &&
          (s.scheduleMode === "PATTERN_WISE" ||
            sSub === "core session" ||
            sSub === "combined pattern" ||
            normalizePat(s.mode) === "objective" ||
            !sPat)
        ) {
          return true;
        }
        return false;
      });
      if (!matched) {
        return false;
      }
    }
  } else {
    const groupSubs = getSelectedSubjectsForExam(exam, gid, subjectsList);
    if (!groupSubs.length) return false;
    for (const sub of groupSubs) {
      if (!grpEntries.some((s) => normalizeId(s.subjectId) === normalizeId(sub.id))) {
        return false;
      }
    }
  }

  // 2. Candidate strength calculation
  const reqStrength = getRequiredCandidateStrength(exam, gid, programsList, true, studentsList);
  if (reqStrength <= 0) return false;

  // 3. Detailed validation for every entry of this group
  for (const entry of grpEntries) {
    // Missing date or out of bounds
    if (!entry.date) return false;
    if (exam.startDate && entry.date < exam.startDate) return false;
    if (exam.endDate && entry.date > exam.endDate) return false;

    // Missing time or invalid time
    if (!entry.startTime || !entry.endTime || entry.startTime >= entry.endTime) return false;

    // Hall assignments must exist and not be empty
    let assignments = ensureArray(entry.hallAssignments);
    if (assignments.length === 0 && (entry.roomId || entry.hallId)) {
      assignments = [{ hallId: entry.roomId || entry.hallId }];
    }
    if (assignments.length === 0) return false;

    let totalAllocated = 0;
    const seenHalls = new Set();
    const seenFaculty = new Set();

    for (const a of assignments) {
      if (!a.hallId && !a.hallName && !a.roomNumber) return false;
      const room = findRoomMatch(roomsList, a);
      const hid = normalizeId(room?.id ?? room?.roomId ?? a.hallId);
      if (!hid || seenHalls.has(hid)) return false;
      seenHalls.add(hid);

      if ((roomsList.length > 0 && !room) || (room && (room.isActive === false || normalizeStatus(room.status) === "INACTIVE"))) return false;

      const count = Number(a.candidateCount);
      if (!Number.isInteger(count) || count <= 0) return false;
      const roomCap = Number(room.capacity) || 0;
      if (roomCap > 0 && count > roomCap) return false;
      totalAllocated += count;

      // Invigilator count rule: 1-60 -> 1, >60 -> 2
      const neededInv = requiredInvigilatorCount(count);
      const validInvIds = (a.invigilatorIds || [])
        .map(normalizeId)
        .filter((id) => id && id !== "0" && id !== "undefined" && id !== "null");
      if (validInvIds.length < neededInv) return false;

      for (const fid of validInvIds) {
        if (seenFaculty.has(fid)) return false; // same faculty in 2 rooms
        seenFaculty.add(fid);

        const fac = facultyList.find((f) => normalizeId(f.id) === fid);
        if (!fac || fac.isActive === false || normalizeStatus(fac.status) === "INACTIVE") return false;

        // Own-subject faculty exclusion
        const entrySubjectIds = [entry.subjectId, ...(entry.includedSubjectIds || [])].map(normalizeId).filter(Boolean);
        if (entrySubjectIds.length > 0 && Array.isArray(fac.subjectsTaught) && fac.subjectsTaught.length > 0) {
          if (entrySubjectIds.some((sId) => fac.subjectsTaught.map(normalizeId).includes(sId))) {
            return false;
          }
        }
      }
    }

    // Allocated capacity must be sufficient
    if (totalAllocated < reqStrength) return false;

    // Combined checks
    if (isCombined) {
      if (!entry.includedSubjectIds || ensureArray(entry.includedSubjectIds).length === 0) {
        return false;
      }
      if (canonicalDate(entry.date || entry.examDate) !== canonicalDate(exam.startDate)) return false;

      // Combined date/time differs across groups
      const otherGroupCombined = schedules.find(
        (s) =>
          normalizeId(s.examId) === normalizeId(exam.id) &&
          (!entry.id || normalizeId(s.id) !== normalizeId(entry.id)) &&
          (s.scheduleMode === "PATTERN_WISE" || Boolean(s.patternName)),
      );
      if (otherGroupCombined) {
        if (canonicalDate(otherGroupCombined.date || otherGroupCombined.examDate) !== canonicalDate(entry.date || entry.examDate)) return false;
        if (formatTimeOnly(otherGroupCombined.startTime) !== formatTimeOnly(entry.startTime) || formatTimeOnly(otherGroupCombined.endTime) !== formatTimeOnly(entry.endTime)) {
          return false;
        }
      }
    }

    // Run validateScheduleEntry (checking room overlaps, faculty overlaps, etc.)
    const errs = validateScheduleEntry(
      exam,
      entry,
      schedules,
      entry.id,
      roomsList,
      facultyList,
      true,
      subjectsList,
      groupsList,
    );
    if (errs.length > 0) return false;
  }

  return true;
};

const getGroupNames = (exam, groupsList = []) => {
  if (exam?.groupName && exam.groupName !== "—") return exam.groupName;
  if (exam?.group?.name && exam.group.name !== "—") return exam.group.name;
  const ids = ensureArray(exam?.groupIds || (exam?.groupId ? [exam?.groupId] : []));
  if (ids.length > 0) {
    const names = ids.map((gid) => nameOf(groupsList, gid)).filter((n) => n && n !== "—");
    if (names.length > 0) return names.join(", ");
  }
  return exam?.groupName || "—";
};

const getProgramNames = (exam, programsList = []) => {
  if (exam?.programName && exam.programName !== "—") return exam.programName;
  if (exam?.program?.name && exam.program.name !== "—") return exam.program.name;
  const ids = ensureArray(exam?.programIds || (exam?.programId ? [exam?.programId] : []));
  if (ids.length > 0) {
    const names = ids.map((pid) => nameOf(programsList, pid)).filter((n) => n && n !== "—");
    if (names.length > 0) return names.join(", ");
  }
  return exam?.programName || "—";
};

const getLevelNames = (exam, levelsList = []) => {
  if (exam?.academicLevelName && exam.academicLevelName !== "—") return exam.academicLevelName;
  if (exam?.levelName && exam.levelName !== "—") return exam.levelName;
  if (exam?.academicLevel?.name && exam.academicLevel.name !== "—") return exam.academicLevel.name;
  const ids = ensureArray(exam?.levelIds || (exam?.levelId ? [exam?.levelId] : []));
  if (ids.length > 0) {
    const names = ids.map((lid) => nameOf(levelsList, lid)).filter((n) => n && n !== "—");
    if (names.length > 0) return names.join(", ");
  }
  return exam?.academicLevelName || exam?.levelName || "—";
};

const normalizeScheduleRecord = (
  s,
  fallbackGroupId = null,
  examContext = null,
  allGroups = [],
  allSubjects = [],
  roomsList = [],
  facultyList = [],
  programsList = [],
  studentsList = [],
) => {
  const dateVal = s?.examDate ?? s?.date ?? s?.scheduleDate ?? s?.examScheduleDate ?? examContext?.startDate ?? examContext?.date;
  const formattedDate = dateVal ? String(dateVal).split("T")[0] : "";
  const maxMarksVal = s?.maxMarks ?? s?.totalMarks ?? "100";
  const passMarksVal = s?.passingMarks ?? "35";
  let roomNameVal = s?.hall ?? s?.roomNumber ?? s?.roomName ?? s?.hallNames ?? "";
  if (roomNameVal === "—" || roomNameVal === "-") roomNameVal = "";
  let invigilatorVal = s?.invigilatorName ?? s?.invigilator ?? s?.facultyNames ?? "";
  if (invigilatorVal === "—" || invigilatorVal === "-") invigilatorVal = "";
  const isRoomValue = (val) => {
    if (!val || val === "—" || val === "-") return false;
    const trimmed = String(val).trim();
    if (roomNameVal && trimmed.toLowerCase() === roomNameVal.toLowerCase()) return true;
    return ensureArray(roomsList).some(
      (r) =>
        String(r.id) === trimmed ||
        String(r.roomId) === trimmed ||
        String(r.roomNumber || "").trim().toLowerCase() === trimmed.toLowerCase() ||
        String(r.roomName || "").trim().toLowerCase() === trimmed.toLowerCase()
    );
  };
  if (isRoomValue(invigilatorVal)) {
    invigilatorVal = "";
  }
  const rawHallAssignments = ensureArray(s?.hallAssignments);

  const examGids = ensureArray(examContext?.groupIds || [examContext?.groupId]).filter(Boolean).map(normalizeId);
  const rawGid = normalizeId(s?.groupId);
  let resolvedGroupId = (rawGid && rawGid !== "0") ? rawGid : "";
  if (!resolvedGroupId && examGids.length === 1) resolvedGroupId = examGids[0];
  if (!resolvedGroupId && examContext?.selectedGroupPatterns) {
    const sPattern = String(s?.patternName || "").trim().toLowerCase();
    if (sPattern) {
      for (const gid of examGids) {
        const patterns = ensureArray(examContext.selectedGroupPatterns[gid]).map((p) => String(p).trim().toLowerCase());
        if (patterns.includes(sPattern)) {
          resolvedGroupId = gid;
          break;
        }
      }
    }
  }
  if (!resolvedGroupId && s?.subjectId) {
    const matchingGroups = new Set([...allSubjects, ...ensureArray(examContext?.selectedSubjectDetails)]
      .filter((subject) => typeof subject === "object" && normalizeId(subject.id ?? subject.subjectId) === normalizeId(s.subjectId))
      .flatMap((subject) => ensureArray(subject.groupIds || [subject.groupId]).map(normalizeId))
      .filter((id) => examGids.includes(id)));
    if (matchingGroups.size === 1) resolvedGroupId = [...matchingGroups][0];
  }
  if (!resolvedGroupId) resolvedGroupId = (fallbackGroupId && normalizeId(fallbackGroupId) !== "0" ? normalizeId(fallbackGroupId) : "") || examGids[0] || "";

  const enrolledStudents = (resolvedGroupId && examContext)
    ? getGroupStudents(examContext, resolvedGroupId, programsList, studentsList)
    : [];
  const groupReqStrength = (resolvedGroupId && examContext)
    ? getRequiredCandidateStrength(examContext, resolvedGroupId, programsList, false, studentsList)
    : 0;
  const genuineStrength = enrolledStudents.length > 0
    ? enrolledStudents.length
    : (groupReqStrength > 0 ? groupReqStrength : (Number(examContext?.candidateCapacity || examContext?.capacity || 0)));
  const fallbackStrength = genuineStrength > 0 ? genuineStrength : 30;

  // Reconstruct hallAssignments if missing or empty, checking roomNameVal, hallNames, hallId, roomId, etc.
  let hallAssignments = [];
  if (rawHallAssignments.length > 0) {
    let remainingCandidates = fallbackStrength > 0 ? fallbackStrength : 30;
    hallAssignments = rawHallAssignments.map((a) => {
      const rawHid = a?.hallId ?? a?.roomId;
      const validHid = resolveRoomId(roomsList, rawHid, a?.roomNumber, a?.roomName, a?.hallName, a?.name);
      const roomObj = ensureArray(roomsList).find((r) => normalizeId(r.id ?? r.roomId) === validHid);
      const roomCap = Number(roomObj?.capacity ?? a?.capacity ?? a?.roomCapacity) || 0;

      let candidateCount = Number(a?.candidateCount) > 0
        ? Number(a.candidateCount)
        : (Number(s?.candidateCount) > 0 ? Number(s.candidateCount) : 0);

      // If candidateCount <= 0, excessively large (>=300 whole-college count), or exceeds genuine group strength, scope to genuineStrength
      if (candidateCount <= 0 || candidateCount >= 300 || (genuineStrength > 0 && candidateCount > genuineStrength) || (roomCap > 0 && candidateCount > roomCap)) {
        if (rawHallAssignments.length === 1) {
          candidateCount = genuineStrength > 0 ? (roomCap > 0 ? Math.min(genuineStrength, roomCap) : genuineStrength) : (roomCap > 0 ? Math.min(fallbackStrength, roomCap) : fallbackStrength);
        } else {
          if (roomCap > 0) {
            candidateCount = Math.min(remainingCandidates, roomCap);
          } else {
            const defaultCap = Math.ceil((genuineStrength || fallbackStrength) / rawHallAssignments.length) || fallbackStrength;
            candidateCount = Math.min(remainingCandidates, defaultCap);
          }
          remainingCandidates = Math.max(0, remainingCandidates - candidateCount);
        }
      }
      if (roomCap > 0 && candidateCount > roomCap) {
        candidateCount = Math.min(candidateCount, roomCap);
      }

      return {
        hallId: validHid,
        hallName: a?.hallName || a?.roomName || a?.roomNumber || a?.name || (validHid && roomsList?.length ? nameOf(roomsList, validHid) : ""),
        candidateCount: candidateCount > 0 ? candidateCount : 0,
        invigilatorName: a?.invigilatorName || a?.invigilator || "",
        invigilator: a?.invigilatorName || a?.invigilator || "",
        invigilatorIds: ensureArray(a?.invigilatorIds || a?.facultyIds)
          .map(normalizeId)
          .filter((id) => id && id !== "0" && id !== "undefined" && id !== "null"),
      };
    });
  } else {
    const rawDirectHid = s?.hallId ?? s?.roomId;
    const directHid = resolveRoomId(roomsList, rawDirectHid, s?.roomNumber, s?.roomName, s?.hall, s?.venue);
    if (directHid) {
      const roomObj = ensureArray(roomsList).find((r) => normalizeId(r.id ?? r.roomId) === directHid);
      const roomCap = Number(roomObj?.capacity ?? s?.capacity ?? s?.roomCapacity) || 0;
      let initialCount = Number(s?.candidateCount) > 0 ? Number(s.candidateCount) : (fallbackStrength > 0 ? fallbackStrength : (roomCap > 0 ? roomCap : 30));
      if (initialCount <= 0 || initialCount >= 300 || (genuineStrength > 0 && initialCount > genuineStrength) || (roomCap > 0 && initialCount > roomCap)) {
        initialCount = genuineStrength > 0 ? (roomCap > 0 ? Math.min(genuineStrength, roomCap) : genuineStrength) : (roomCap > 0 ? Math.min(fallbackStrength, roomCap) : fallbackStrength);
      }
      if (roomCap > 0 && initialCount > roomCap) {
        initialCount = Math.min(initialCount, roomCap);
      }
      const rawInvIds = ensureArray(
        s?.invigilatorIds || s?.facultyIds || (s?.invigilatorId ? [s.invigilatorId] : []) || (s?.facultyId ? [s.facultyId] : []),
      )
        .map(normalizeId)
        .filter((id) => id && id !== "0" && id !== "undefined" && id !== "null");

      hallAssignments = [
        {
          hallId: directHid,
          hallName: roomNameVal || (roomsList?.length ? nameOf(roomsList, directHid) : ""),
          candidateCount: initialCount > 0 ? initialCount : 0,
          invigilatorIds: rawInvIds,
          invigilatorName: invigilatorVal || s?.invigilatorName || s?.invigilator || "",
          invigilator: invigilatorVal || s?.invigilatorName || s?.invigilator || "",
        },
      ];
    } else {
      hallAssignments = [];
      roomNameVal = "—";
      invigilatorVal = "—";
    }
  }

  if (hallAssignments.length > 0) {
    if (!roomNameVal || roomNameVal === "—") {
      roomNameVal = hallAssignments.map((a) => a.hallName).filter(Boolean).join(", ") || "—";
    }
    if (!invigilatorVal || invigilatorVal === "—") {
      const invIds = hallAssignments.flatMap((a) => a.invigilatorIds || []);
      if (invIds.length > 0 && facultyList?.length > 0) {
        invigilatorVal = invIds.map((id) => nameOf(facultyList, id)).filter((n) => n && n !== "—").join(", ") || "—";
      } else if (s?.invigilatorId && facultyList?.length > 0) {
        invigilatorVal = nameOf(facultyList, s.invigilatorId) || "—";
      }
    }
  } else {
    roomNameVal = "—";
    invigilatorVal = "—";
  }

  const rawId = s?.examinationScheduleId ?? s?.examScheduleId ?? s?.scheduleId ?? s?.id;
  const stableId = rawId !== undefined && rawId !== null && String(rawId).trim() !== ""
    ? normalizeId(rawId)
    : `sch-${normalizeId(s?.examinationId ?? s?.examId ?? examContext?.id)}-${resolvedGroupId}-${normalizeId(s?.subjectId || s?.patternName || formattedDate)}`;

  const totalCandidatesAlloc = hallAssignments.reduce((sum, a) => sum + (Number(a.candidateCount) || 0), 0);
  const finalCandidateCount = totalCandidatesAlloc > 0 ? totalCandidatesAlloc : (fallbackStrength > 0 ? fallbackStrength : 0);

  const isRegular = isRegularExamination(examContext) || String(examContext?.examCategory || "").toLowerCase() === "regular";
  const combined = !isRegular && (
    ["PATTERN_WISE", "COMBINED_OBJECTIVE"].includes(normalizeStatus(s?.scheduleMode)) ||
    normalizeStatus(s?.examMode) === "OBJECTIVE" ||
    normalizeStatus(s?.mode) === "OBJECTIVE" ||
    (Array.isArray(s?.includedSubjectIds) && s.includedSubjectIds.length > 1) ||
    isCombinedExamination(examContext)
  );
  const configuredPattern = ensureArray(examContext?.selectedGroupPatterns?.[resolvedGroupId])[0] || examContext?.examPattern || "";
  const patternName = s?.patternName || (combined ? configuredPattern : "");

  const rawIncludedSubjectIds = s?.includedSubjectIds ?? s?.subjectIds;
  let includedSubjectIds = ensureArray(rawIncludedSubjectIds).map(normalizeId).filter(Boolean);

  if (combined && includedSubjectIds.length === 0 && examContext) {
    const groupSubs = getSelectedSubjectsForExam(examContext, resolvedGroupId, allSubjects);
    if (groupSubs.length > 0) {
      includedSubjectIds = groupSubs.map((sub) => normalizeId(sub.id));
    }
  }

  // Strict verification: only true if backend response contains complete persisted scope
  let isVerified = false;
  if (combined) {
    const hasValidGroup = Boolean(resolvedGroupId && examGids.includes(resolvedGroupId));
    const hasPattern = Boolean(patternName);
    const hasIncludedSubs = Array.isArray(includedSubjectIds) && includedSubjectIds.length > 0;
    const hasValidDate = Boolean(formattedDate && (!examContext?.startDate || formattedDate === canonicalDate(examContext.startDate)));
    const hasValidTime = Boolean(s?.startTime && s?.endTime);
    const hasHalls = hallAssignments.length > 0;
    isVerified = hasValidGroup && hasPattern && hasValidDate && hasValidTime;
  } else {
    const hasValidGroup = Boolean(resolvedGroupId && examGids.includes(resolvedGroupId));
    const hasSubject = Boolean(s?.subjectId);
    const hasValidDate = Boolean(formattedDate);
    const hasValidTime = Boolean(s?.startTime && s?.endTime);
    const hasHalls = hallAssignments.length > 0;
    isVerified = hasValidGroup && hasSubject && hasValidDate && hasValidTime;
  }

  const subjectsSource = [...allSubjects, ...ensureArray(examContext?.selectedSubjectDetails)];
  const includedNames = includedSubjectIds.map((id) => nameOf(subjectsSource, id, "")).filter(Boolean);
  const includedCodes = includedSubjectIds.map((id) => codeOf(subjectsSource, id, "")).filter(Boolean);
  const combinedSessionName = patternName || "Combined Pattern";
  const combinedSessionCodes = includedCodes.length > 0 ? includedCodes.join(" + ") : (s?.subjectCode || "");
  const combinedSessionSubjects = includedNames.length > 0 ? includedNames.join(" + ") : "";

  return {
    id: stableId,
    examId: normalizeId(s?.examinationId ?? s?.examId ?? examContext?.id),
    groupId: resolvedGroupId,
    subjectId: normalizeId(s?.subjectId),
    patternName,
    includedSubjectIds,
    combinedConfigurationVerified: isVerified,
    subjectName: combined ? combinedSessionName : (s?.subjectName && s.subjectName !== "Regular" && s.subjectName !== "Subject" ? s.subjectName : (nameOf(subjectsSource, s?.subjectId, "") || s?.subjectName || "Subject")),
    subjectCode: combined ? combinedSessionCodes : (s?.subjectCode && s.subjectCode !== "—" ? s.subjectCode : (codeOf(subjectsSource, s?.subjectId, "") || s?.subjectCode || "")),
    combinedSubjectsDisplay: combined ? combinedSessionSubjects : "",
    date: formattedDate,
    startTime: s?.startTime ? String(s.startTime).substring(0, 5) : "09:00",
    endTime: s?.endTime ? String(s.endTime).substring(0, 5) : "12:00",
    totalMarks: String(maxMarksVal),
    passingMarks: String(passMarksVal),
    passPercentage: String(
      s?.passPercentage || Math.round((Number(passMarksVal) / (Number(maxMarksVal) || 100)) * 100) || "35",
    ),
    candidateCount: finalCandidateCount,
    roomName: roomNameVal || "—",
    hallAssignments,
    roomId: hallAssignments[0]?.hallId ? Number(hallAssignments[0].hallId) || hallAssignments[0].hallId : (s?.roomId ? Number(s.roomId) || s.roomId : null),
    hallId: hallAssignments[0]?.hallId ? Number(hallAssignments[0].hallId) || hallAssignments[0].hallId : (s?.hallId ? Number(s.hallId) || s.hallId : null),
    invigilatorId: hallAssignments[0]?.invigilatorIds?.[0] ? Number(hallAssignments[0].invigilatorIds[0]) || hallAssignments[0].invigilatorIds[0] : (s?.invigilatorId ? Number(s.invigilatorId) || s.invigilatorId : null),
    facultyId: hallAssignments[0]?.invigilatorIds?.[0] ? Number(hallAssignments[0].invigilatorIds[0]) || hallAssignments[0].invigilatorIds[0] : (s?.facultyId ? Number(s.facultyId) || s.facultyId : null),
    invigilator: invigilatorVal || s?.invigilatorName || s?.invigilator || "—",
    invigilatorName: invigilatorVal || s?.invigilatorName || s?.invigilator || "—",
    mode: s?.examMode ?? s?.mode ?? (combined ? "Objective" : "Written"),
    scheduleMode: s?.scheduleMode || (s?.patternName || combined ? "PATTERN_WISE" : "SUBJECT_WISE"),
  };
};

// Validate strict schedule payload before submitting to backend to prevent 400 Bad Request
const validateSchedulePayload = (dto, isObj = false) => {
  const errors = [];

  // Examination ID
  const examId = Number(dto.examinationId);
  if (!examId || isNaN(examId) || examId <= 0) {
    errors.push("Examination ID is required and must be greater than zero.");
  }

  // Subject ID
  const subId = Number(dto.subjectId);
  if (!isObj) {
    if (!subId || isNaN(subId) || subId <= 0) {
      errors.push("Subject ID is required and must be a valid positive number.");
    }
  } else {
    const hasIncluded = Array.isArray(dto.includedSubjectIds) && dto.includedSubjectIds.some((id) => Number(id) > 0);
    const hasSubjectIds = Array.isArray(dto.subjectIds) && dto.subjectIds.some((id) => Number(id) > 0);
    if ((!subId || isNaN(subId) || subId <= 0) && !hasIncluded && !hasSubjectIds) {
      errors.push("At least one valid Subject ID is required for objective examination schedule.");
    }
  }

  // Date validation (scheduleDate, examDate, date)
  const dateVal = dto.scheduleDate || dto.examDate || dto.date;
  if (!dateVal || typeof dateVal !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateVal.trim())) {
    errors.push("Schedule date is required and must be in YYYY-MM-DD format.");
  }

  // Time validation (startTime, endTime)
  if (!dto.startTime || typeof dto.startTime !== "string" || !/^\d{2}:\d{2}:\d{2}$/.test(dto.startTime.trim())) {
    errors.push("Start time is required and must be in HH:mm:ss format (e.g. 09:00:00).");
  }
  if (!dto.endTime || typeof dto.endTime !== "string" || !/^\d{2}:\d{2}:\d{2}$/.test(dto.endTime.trim())) {
    errors.push("End time is required and must be in HH:mm:ss format (e.g. 12:00:00).");
  }
  if (dto.startTime && dto.endTime && dto.endTime <= dto.startTime) {
    errors.push("End Time must be later than Start Time.");
  }

  // Group ID: if present, must be positive number > 0, never 0 or NaN
  if (dto.groupId !== undefined && dto.groupId !== null) {
    const gid = Number(dto.groupId);
    if (isNaN(gid) || gid <= 0) {
      errors.push("Group ID must be a valid positive number.");
    }
  }

  // Academic Level ID: if present, must be positive number > 0, never 0 or NaN
  if (dto.academicLevelId !== undefined && dto.academicLevelId !== null) {
    const lid = Number(dto.academicLevelId);
    if (isNaN(lid) || lid <= 0) {
      errors.push("Academic Level ID must be a valid positive number.");
    }
  }

  // Room ID: if present, must be positive number > 0, never 0 or NaN
  if (dto.roomId !== undefined && dto.roomId !== null) {
    const rid = Number(dto.roomId);
    if (isNaN(rid) || rid <= 0) {
      errors.push("Room ID must be a valid positive number.");
    }
  }

  // Invigilator ID: if present, must be positive number > 0, never 0 or NaN
  if (dto.invigilatorId !== undefined && dto.invigilatorId !== null) {
    const fid = Number(dto.invigilatorId);
    if (isNaN(fid) || fid <= 0) {
      errors.push("Invigilator ID must be a valid positive number.");
    }
  }

  // Examination Pattern ID: if present, must be positive number > 0, never 0 or NaN
  if (dto.examinationPatternId !== undefined && dto.examinationPatternId !== null) {
    const pid = Number(dto.examinationPatternId);
    if (isNaN(pid) || pid <= 0) {
      errors.push("Examination Pattern ID must be a valid positive number.");
    }
  }

  // Pattern Name for Objective examinations
  if (isObj && !dto.patternName) {
    errors.push("Examination pattern is required for objective examination.");
  }

  return errors;
};

// Format schedule entry to strict backend API DTO matching CreateExamScheduleRequest contract
const formatScheduleDto = (s, targetExamId, facultyList = [], roomsList = [], targetCampusId = null, examContext = null, masterPatterns = []) => {
  const isRegularExamContext = examContext && (
    String(examContext.examCategory || examContext.category || "").trim().toLowerCase() === "regular" ||
    examContext.scheduleMode === "SUBJECT_WISE"
  );
  const isObj = !isRegularExamContext && (
    isCombinedExamination(examContext) ||
    s.scheduleMode === "PATTERN_WISE" ||
    normalizeStatus(s.examMode) === "OBJECTIVE" ||
    normalizeStatus(s.mode) === "OBJECTIVE"
  );

  // 1. Examination ID (Number > 0)
  const examNumericId = Number(targetExamId || s.examId || s.examinationId || examContext?.id);
  const validExamId = !isNaN(examNumericId) && examNumericId > 0 ? examNumericId : 0;

  // 2. Campus ID (Number > 0)
  const effectiveCampusNum = Number(targetCampusId || s.campusId || examContext?.campusId) || 1;

  // 3. Group ID (Number > 0 or null, avoid string or NaN or 0)
  const groupNumericId = Number(s.groupId);
  const validGroupId = !isNaN(groupNumericId) && groupNumericId > 0 ? groupNumericId : null;

  // 4. Academic Level ID (Number > 0 or null)
  const rawLevelId = s.academicLevelId || s.levelId || examContext?.academicLevelId || examContext?.levelId || examContext?.levelIds?.[0] || examContext?.academicLevelIds?.[0];
  const numLevelId = Number(rawLevelId);
  const validLevelId = !isNaN(numLevelId) && numLevelId > 0 ? numLevelId : null;

  // 5. Subject ID (Number > 0, or first subject from includedSubjectIds if objective)
  const rawSubId = Number(s.subjectId);
  let subjectNumericId = !isNaN(rawSubId) && rawSubId > 0 ? rawSubId : 0;
  if (subjectNumericId <= 0 && Array.isArray(s.includedSubjectIds) && s.includedSubjectIds.length > 0) {
    const firstSub = Number(s.includedSubjectIds[0]);
    if (!isNaN(firstSub) && firstSub > 0) {
      subjectNumericId = firstSub;
    }
  }

  // 6. Examination Pattern ID (Number > 0 or null)
  const rawPatternId = s.examinationPatternId || s.examPatternId || examContext?.examPatternId || examContext?.examinationPatternId || examContext?.patternId;
  let validPatternId = null;
  if (rawPatternId) {
    const numPat = Number(rawPatternId);
    if (!isNaN(numPat) && numPat > 0) {
      validPatternId = numPat;
    }
  }
  if (!validPatternId && s.patternName && Array.isArray(masterPatterns) && masterPatterns.length > 0) {
    const matchedPat = masterPatterns.find((p) => (p.name || p.patternName) === s.patternName);
    if (matchedPat) {
      const pNum = Number(matchedPat.id || matchedPat.patternId);
      if (!isNaN(pNum) && pNum > 0) {
        validPatternId = pNum;
      }
    }
  }

  // 7. Hall / Room mappings
  const assignments = ensureArray(s.hallAssignments);
  const firstAssignment = assignments[0];
  const rawRoomId = firstAssignment?.hallId ?? firstAssignment?.roomId ?? s.roomId ?? s.hallId;
  const numRoomId = Number(rawRoomId);
  const validRoomId = !isNaN(numRoomId) && numRoomId > 0 ? numRoomId : null;

  // Resolve room name from firstAssignment, roomsList, or schedule
  const resolvedRoomObj = (roomsList.length && validRoomId)
    ? roomsList.find((r) => normalizeId(r.id) === normalizeId(validRoomId) || normalizeId(r.roomId) === normalizeId(validRoomId))
    : null;
  const resolvedRoomName = resolvedRoomObj?.roomNumber || resolvedRoomObj?.roomName || resolvedRoomObj?.name || (validRoomId && roomsList.length ? nameOf(roomsList, validRoomId, "") : "");

  const assignmentsHallNames = assignments
    .map((a) => a.hallName || a.roomName || a.roomNumber || (roomsList.length ? nameOf(roomsList, a.hallId ?? a.roomId, "") : ""))
    .filter(Boolean)
    .join(", ");

  const hallName =
    (assignments.length > 0
      ? (firstAssignment?.hallName ||
        firstAssignment?.roomName ||
        firstAssignment?.roomNumber ||
        resolvedRoomName ||
        assignmentsHallNames ||
        "")
      : "") ||
    (s.roomName && s.roomName !== "—" && s.roomName !== "-" ? s.roomName : "") ||
    s.roomNumber ||
    s.hall ||
    null;

  // 8. Invigilator mappings
  const rawInvId = firstAssignment?.invigilatorIds?.[0] ?? firstAssignment?.facultyId ?? s.invigilatorId;
  const numInvId = Number(rawInvId);
  const validInvId = !isNaN(numInvId) && numInvId > 0 ? numInvId : null;

  const resolvedInvObj = (facultyList.length && validInvId)
    ? facultyList.find((f) => normalizeId(f.id) === normalizeId(validInvId))
    : null;
  const resolvedInvName = resolvedInvObj?.name || (validInvId && facultyList.length ? nameOf(facultyList, validInvId, "") : "");

  const assignmentsInvNames = assignments
    .map((a) =>
      ensureArray(a.invigilatorIds || a.facultyIds)
        .map((id) => (facultyList.length ? nameOf(facultyList, id, "") : ""))
        .filter(Boolean)
        .join(", ")
    )
    .filter(Boolean)
    .join(" | ");

  const invName =
    (assignments.length > 0
      ? (firstAssignment?.invigilatorName ||
        firstAssignment?.invigilator ||
        resolvedInvName ||
        assignmentsInvNames ||
        "")
      : "") ||
    (s.invigilatorName && s.invigilatorName !== "—" && s.invigilatorName !== "-" ? s.invigilatorName : "") ||
    s.invigilator ||
    null;

  // 9. Date formatting: strictly YYYY-MM-DD
  const rawDate = s.scheduleDate || s.examDate || s.date;
  const formattedDate = canonicalDate(rawDate);

  // 10. Time formatting: strictly HH:mm:ss
  const formattedStartTime = formatTimeOnly(s.startTime);
  const formattedEndTime = formatTimeOnly(s.endTime, formattedStartTime);

  // 11. Marks and percentages
  const maxMarksNum = Number(s.maxMarks ?? s.totalMarks) || (isObj ? 300 : 100);
  const passMarksNum = s.passingMarks !== undefined && s.passingMarks !== null && s.passingMarks !== "" ? Number(s.passingMarks) : 28;
  const passPctNum = Number(s.passPercentage) || (isObj ? 40 : 35);

  // 12. Included Subjects (for Objective examinations only)
  const validIncludedSubjectIds = isObj
    ? ensureArray(s.includedSubjectIds)
      .map(Number)
      .filter((id) => !isNaN(id) && id > 0)
    : null;

  return {
    id: s.id ? normalizeId(s.id) : undefined,
    allScheduleIds: s.allScheduleIds || (s.id ? [s.id] : undefined),
    examinationId: validExamId,
    campusId: effectiveCampusNum,
    groupId: validGroupId,
    academicLevelId: validLevelId,
    subjectId: subjectNumericId > 0 ? subjectNumericId : undefined,
    scheduleDate: formattedDate,
    examDate: formattedDate,
    date: formattedDate,
    startTime: formattedStartTime,
    endTime: formattedEndTime,
    scheduleMode: isObj ? "PATTERN_WISE" : "SUBJECT_WISE",
    examMode: isObj ? "Objective" : (s.examMode || s.mode || "Written"),
    mode: isObj ? "Objective" : (s.examMode || s.mode || "Written"),
    sessionId: s.sessionId || (isObj ? `SESSION-${s.patternName || "PATTERN"}-${validGroupId || ""}` : null),
    patternName: isObj ? (s.patternName || null) : null,
    examinationPatternId: isObj ? validPatternId : null,
    roomId: validRoomId,
    hall: hallName,
    roomNumber: hallName,
    invigilatorId: validInvId,
    invigilator: invName,
    invigilatorName: invName,
    maxMarks: maxMarksNum,
    totalMarks: maxMarksNum,
    passingMarks: passMarksNum,
    passPercentage: passPctNum,
    candidateCount: assignments.reduce((sum, a) => sum + (Number(a.candidateCount) || 0), 0) || (Number(s.candidateCount) > 0 ? Number(s.candidateCount) : null),
    candidatesCount: assignments.reduce((sum, a) => sum + (Number(a.candidateCount) || 0), 0) || (Number(s.candidateCount) > 0 ? Number(s.candidateCount) : null),
    capacity: assignments.reduce((sum, a) => sum + (Number(a.candidateCount) || 0), 0) || (Number(s.candidateCount) > 0 ? Number(s.candidateCount) : null),
    includedSubjectIds: validIncludedSubjectIds && validIncludedSubjectIds.length > 0 ? validIncludedSubjectIds : null,
    subjectIds: validIncludedSubjectIds && validIncludedSubjectIds.length > 0 ? validIncludedSubjectIds : null,
    hallAssignments: assignments.map((a) => {
      const hallNum = Number(a.hallId ?? a.roomId);
      const hId = !isNaN(hallNum) && hallNum > 0 ? hallNum : null;
      const hName = a.hallName || a.roomName || a.roomNumber || (hId && roomsList.length ? nameOf(roomsList, hId, "") : "");
      return {
        hallId: hId,
        roomId: hId,
        hallName: hName,
        roomName: hName,
        roomNumber: hName,
        candidateCount: Number(a.candidateCount) || 0,
        invigilatorIds: ensureArray(a.invigilatorIds || a.facultyIds)
          .map(Number)
          .filter((id) => !isNaN(id) && id > 0),
      };
    }),
  };
};

// Strict DTO Sanitizer conforming to CreateExamScheduleRequest (additionalProperties: false)
const sanitizeCreateScheduleDto = (dto) => {
  const allowedKeys = new Set([
    "examinationId", "campusId", "groupId", "boardId", "academicLevelId",
    "subjectId", "examDate", "date", "startTime", "startTimeString",
    "endTime", "endTimeString", "sessionId", "scheduleMode", "roomId",
    "invigilatorId", "hall", "roomNumber", "venue", "invigilator",
    "invigilatorName", "examMode", "mode", "maxMarks", "totalMarks",
    "passingMarks", "passPercentage", "patternName", "candidateCount",
    "candidatesCount", "capacity", "hallAssignments", "subjectIds",
    "includedSubjectIds", "schedules"
  ]);
  const sanitized = {};
  for (const [key, value] of Object.entries(dto || {})) {
    if (allowedKeys.has(key) && value !== undefined) {
      sanitized[key] = value;
    }
  }
  return sanitized;
};

// Strict DTO Sanitizer conforming to UpdateExamScheduleRequest for PUT /api/v1/examinations/{examId}/schedules/{scheduleId}
const sanitizeUpdateScheduleDto = (dto) => {
  const allowedKeys = new Set([
    "campusId",
    "subjectId",
    "examDate",
    "startTime",
    "endTime",
    "sessionId",
    "scheduleMode",
    "roomId",
    "invigilatorId",
    "hall",
    "roomNumber",
    "venue",
    "invigilator",
    "invigilatorName",
    "examMode",
    "maxMarks",
    "passingMarks",
    "hallAssignments",
  ]);
  const sanitized = {};
  for (const [key, value] of Object.entries(dto || {})) {
    if (allowedKeys.has(key) && value !== undefined && value !== null) {
      if (key === "hallAssignments") {
        sanitized[key] = typeof value === "string" ? value : JSON.stringify(value);
      } else {
        sanitized[key] = value;
      }
    }
  }
  if (sanitized.campusId !== undefined) sanitized.campusId = Number(sanitized.campusId) || 1;
  if (sanitized.subjectId !== undefined) sanitized.subjectId = Number(sanitized.subjectId) || 0;
  if (sanitized.roomId !== undefined) sanitized.roomId = Number(sanitized.roomId) || 0;
  if (sanitized.invigilatorId !== undefined) sanitized.invigilatorId = Number(sanitized.invigilatorId) || 0;
  if (sanitized.maxMarks !== undefined) sanitized.maxMarks = Number(sanitized.maxMarks) || 100;
  if (sanitized.passingMarks !== undefined) sanitized.passingMarks = Number(sanitized.passingMarks) || 28;
  if (sanitized.startTime && sanitized.startTime.length === 5) sanitized.startTime = `${sanitized.startTime}:00`;
  if (sanitized.endTime && sanitized.endTime.length === 5) sanitized.endTime = `${sanitized.endTime}:00`;
  return sanitized;
};

// Strict DTO Sanitizer conforming to UpdateExaminationRequest (additionalProperties: false)
const sanitizeUpdateExamDto = (examObj, desiredStatus = null) => {
  const allowed = new Set([
    "examCode", "campusId", "examName", "boardId", "academicYearId",
    "academicLevelIds", "academicLevelId", "academicLevel", "groupIds",
    "groupId", "programIds", "programId", "assessmentTypeId", "examType",
    "examCategory", "category", "customCategoryName", "startDate", "endDate",
    "examPattern", "examPatternId", "totalMarks", "passPercentage",
    "description", "status", "scheduleMode", "selectedSubjectIds",
    "allocatedSubjectIds"
  ]);
  const dto = {};
  for (const [key, value] of Object.entries(examObj || {})) {
    if (allowed.has(key) && value !== undefined) {
      if (key === "campusId" || key === "boardId" || key === "academicYearId" || key === "academicLevelId" || key === "groupId" || key === "programId" || key === "assessmentTypeId" || key === "totalMarks") {
        const num = Number(value);
        dto[key] = !isNaN(num) && num > 0 ? num : (value === null ? null : undefined);
      } else if (key === "passPercentage") {
        const num = Number(value);
        dto[key] = !isNaN(num) ? num : undefined;
      } else if (key === "academicLevelIds" || key === "groupIds" || key === "programIds" || key === "selectedSubjectIds" || key === "allocatedSubjectIds") {
        if (Array.isArray(value)) {
          dto[key] = value.map(Number).filter((id) => !isNaN(id) && id > 0);
        }
      } else {
        dto[key] = value;
      }
    }
  }
  if (desiredStatus) {
    dto.status = desiredStatus;
  } else if (!dto.status && examObj?.status) {
    dto.status = examObj.status;
  }
  return dto;
};

// Validate no duplicate or overlapping invigilator, room, or time slot collisions in payload
const validateScheduleCollisions = (
  schedulesToSubmit,
  existingSchedules = [],
  facultyList = [],
  roomsList = [],
  examContext = null,
) => {
  const errors = [];
  const list = ensureArray(schedulesToSubmit);

  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    const aDate = canonicalDate(a.scheduleDate || a.examDate || a.date);
    const aStart = formatTimeOnly(a.startTime);
    const aEnd = formatTimeOnly(a.endTime);
    const aSubId = normalizeId(a.subjectId);
    const aGid = normalizeId(a.groupId);

    const aInvIds = Array.from(new Set([
      a.invigilatorId,
      ...(ensureArray(a.hallAssignments).flatMap((h) => h.invigilatorIds || [])),
    ].map(normalizeId).filter((id) => id && id !== "0" && id !== "undefined" && id !== "null")));

    const aRoomIds = Array.from(new Set([
      a.roomId,
      a.hallId,
      ...(ensureArray(a.hallAssignments).map((h) => h.hallId || h.roomId)),
    ].map(normalizeId).filter((id) => id && id !== "0" && id !== "undefined" && id !== "null")));

    // Intra-schedule duplicate invigilator check
    const rawAllAInvs = [
      ...(ensureArray(a.hallAssignments).flatMap((h) => h.invigilatorIds || [])),
    ].map(normalizeId).filter((id) => id && id !== "0" && id !== "undefined" && id !== "null");
    const seenIntra = new Set();
    for (const invId of rawAllAInvs) {
      if (seenIntra.has(invId)) {
        const fObj = facultyList.find((f) => normalizeId(f.id) === invId);
        errors.push(`Invigilator Conflict: ${fObj?.name || `Faculty #${invId}`} is assigned multiple times within the same examination schedule.`);
        break;
      }
      seenIntra.add(invId);
    }

    // Compare with subsequent schedules in current submission batch
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      const bDate = canonicalDate(b.scheduleDate || b.examDate || b.date);
      const bStart = formatTimeOnly(b.startTime);
      const bEnd = formatTimeOnly(b.endTime);
      const bSubId = normalizeId(b.subjectId);
      const bGid = normalizeId(b.groupId);

      const sameDate = aDate && bDate && aDate === bDate;
      const overlaps = sameDate && hasTimeOverlap(aStart, aEnd, bStart, bEnd);

      if (sameDate && aSubId && bSubId && aSubId === bSubId && aGid === bGid) {
        errors.push(`Duplicate subject schedule: Subject ID ${aSubId} is scheduled more than once for Group #${aGid} on ${aDate}.`);
      }

      if (overlaps) {
        if (aGid && bGid && aGid === bGid && a.scheduleMode !== "PATTERN_WISE" && b.scheduleMode !== "PATTERN_WISE") {
          errors.push(`Time conflict: Group #${aGid} has multiple examinations scheduled in overlapping time slots (${aStart} - ${aEnd} and ${bStart} - ${bEnd}) on ${aDate}.`);
        }

        const bInvIds = Array.from(new Set([
          b.invigilatorId,
          ...(ensureArray(b.hallAssignments).flatMap((h) => h.invigilatorIds || [])),
        ].map(normalizeId).filter((id) => id && id !== "0" && id !== "undefined" && id !== "null")));

        for (const invId of aInvIds) {
          if (bInvIds.includes(invId)) {
            const fObj = facultyList.find((f) => normalizeId(f.id) === invId);
            const invName = fObj?.name || `Invigilator #${invId}`;
            errors.push(`Invigilator is already assigned to another examination during the selected time: ${invName} on ${aDate} (${aStart} - ${aEnd}).`);
            break;
          }
        }

        const bRoomIds = Array.from(new Set([
          b.roomId,
          b.hallId,
          ...(ensureArray(b.hallAssignments).map((h) => h.hallId || h.roomId)),
        ].map(normalizeId).filter((id) => id && id !== "0" && id !== "undefined" && id !== "null")));

        for (const roomId of aRoomIds) {
          if (bRoomIds.includes(roomId)) {
            const rObj = roomsList.find((r) => normalizeId(r.id) === roomId || normalizeId(r.roomId) === roomId);
            const rName = rObj?.roomNumber || rObj?.roomName || rObj?.name || `Room #${roomId}`;
            errors.push(`Room/Hall is already booked for another examination during the selected time: ${rName} on ${aDate} (${aStart} - ${aEnd}).`);
            break;
          }
        }
      }
    }

    // Compare with existingSchedules already saved in system/DB
    if (existingSchedules.length > 0 && aDate) {
      for (const existing of existingSchedules) {
        if (!existing) continue;
        if (isSameSessionOrSelf(existing, a, a.id, examContext)) continue;
        const eId = normalizeId(existing.id || existing.examScheduleId || existing.scheduleId);
        const aId = normalizeId(a.id || a.examScheduleId || a.scheduleId);
        if (eId && aId && eId === aId) continue;

        // An entry being submitted cannot collide with its own subject/pattern in the same exam and group
        const isSameExamAndSubject =
          normalizeId(existing.examId || existing.examinationId) === normalizeId(a.examinationId || a.examId || examContext?.id) &&
          normalizeId(existing.groupId) === normalizeId(a.groupId) &&
          (
            (a.subjectId && normalizeId(existing.subjectId) === normalizeId(a.subjectId)) ||
            (a.patternName && String(existing.patternName || "").trim().toLowerCase() === String(a.patternName).trim().toLowerCase())
          );
        if (isSameExamAndSubject) continue;

        const eDate = canonicalDate(existing.scheduleDate || existing.date || existing.examDate);
        if (!eDate || eDate !== aDate) continue;

        const eStart = formatTimeOnly(existing.startTime);
        const eEnd = formatTimeOnly(existing.endTime);
        if (!hasTimeOverlap(aStart, aEnd, eStart, eEnd)) continue;

        const eInvIds = getScheduleInvigilatorIds(existing);
        for (const invId of aInvIds) {
          if (eInvIds.includes(invId)) {
            const fObj = facultyList.find((f) => normalizeId(f.id) === invId);
            const invName = fObj?.name || `Invigilator #${invId}`;
            const conflictSubject = existing.subjectName || "existing examination";
            errors.push(`Invigilator is already assigned to another examination during the selected time: ${invName} is assigned to "${conflictSubject}" on ${aDate} (${eStart} - ${eEnd}).`);
            break;
          }
        }

        const eRoomIds = getScheduleHallIds(existing);
        for (const roomId of aRoomIds) {
          if (eRoomIds.includes(roomId)) {
            const rObj = roomsList.find((r) => normalizeId(r.id) === roomId || normalizeId(r.roomId) === roomId);
            const rName = rObj?.roomNumber || rObj?.roomName || rObj?.name || `Room #${roomId}`;
            const conflictSubject = existing.subjectName || "existing examination";
            errors.push(`Room/Hall is already booked for another examination during the selected time: ${rName} is booked for "${conflictSubject}" on ${aDate} (${eStart} - ${eEnd}).`);
            break;
          }
        }
      }
    }
  }

  return errors;
};

// Persist bulk or single examination schedules to backend DB
const saveSchedulesToBackend = async (examId, schedulesList, facultyList = [], roomsList = [], targetCampusId = null, examContext = null, masterPatterns = [], existingSchedules = []) => {
  if (!schedulesList || !schedulesList.length) {
    return [];
  }

  const results = [];
  const standardDtoList = [];

  for (const s of schedulesList) {
    const effectiveCampusNum = Number(targetCampusId || s.campusId) || 1;
    const isRegularContext = examContext && (
      String(examContext.examCategory || examContext.category || "").trim().toLowerCase() === "regular" ||
      examContext.scheduleMode === "SUBJECT_WISE"
    );
    const isCombinedSchedule = !isRegularContext && (

      isCombinedExamination(examContext) ||
      (Array.isArray(s.includedSubjectIds) && s.includedSubjectIds.length > 1)
    );





    if (isCombinedSchedule && Array.isArray(s.includedSubjectIds) && s.includedSubjectIds.length > 0) {
      const validSubIds = s.includedSubjectIds
        .map(Number)
        .filter((id) => !isNaN(id) && id > 0);

      const dto = formatScheduleDto(s, examId, facultyList, roomsList, effectiveCampusNum, examContext, masterPatterns);

      // Validate batch entry before sending
      const valErrors = validateSchedulePayload(dto, true);
      if (valErrors.length > 0) {
        console.error("Batch Schedule Validation Failed", valErrors);
        throw new Error(valErrors[0]);
      }

      const batchCollisionErrors = validateScheduleCollisions([dto], existingSchedules, facultyList, roomsList, examContext);
      if (batchCollisionErrors.length > 0) {
        console.error("Batch Schedule Collision Detected", batchCollisionErrors);
        throw new Error(batchCollisionErrors[0]);
      }

      const rawBatchPayload = {
        campusId: effectiveCampusNum,
        examinationId: Number(examId),
        groupId: dto.groupId,
        academicLevelId: dto.academicLevelId,
        subjectIds: validSubIds,
        examDate: dto.examDate,
        date: dto.date,
        startTime: dto.startTime,
        endTime: dto.endTime,
        scheduleMode: "PATTERN_WISE",
        sessionId: dto.sessionId,
        patternName: dto.patternName || "",
        roomId: dto.roomId,
        hall: dto.hall,
        roomNumber: dto.roomNumber,
        venue: dto.hall,
        invigilatorId: dto.invigilatorId,
        invigilator: dto.invigilator,
        invigilatorName: dto.invigilatorName,
        hallAssignments: dto.hallAssignments,
        examMode: "Objective",
        mode: "Objective",
        maxMarks: dto.maxMarks,
        totalMarks: dto.totalMarks,
        passingMarks: dto.passingMarks,
        passPercentage: dto.passPercentage,
        candidateCount: dto.candidateCount,
        candidatesCount: dto.candidatesCount,
        capacity: dto.capacity,
      };

      try {
        const batchRes = await apiClient.post(`/api/v1/examinations/${examId}/schedules/batch`, rawBatchPayload);
        const created = batchRes.data?.data ?? batchRes.data ?? [];
        results.push(...ensureArray(created));
      } catch (batchErr) {
        console.warn("Batch endpoint failed, falling back to standard schedules endpoint:", batchErr);
        const fallbackDto = sanitizeCreateScheduleDto(dto);
        const fallbackRes = await apiClient.post(`/api/v1/examinations/${examId}/schedules`, fallbackDto);
        const created = fallbackRes.data?.data ?? fallbackRes.data ?? [];
        results.push(...ensureArray(created));
      }
    } else {
      const effectiveCampusNum = Number(targetCampusId || s.campusId) || 1;
      const isObj = s.scheduleMode === "PATTERN_WISE" || Boolean(s.patternName);
      const dto = formatScheduleDto(s, examId, facultyList, roomsList, effectiveCampusNum, examContext, masterPatterns);

      // Validate single/standard entry before sending
      const valErrors = validateSchedulePayload(dto, isObj);
      if (valErrors.length > 0) {
        console.error("Schedule Validation Failed", valErrors);
        throw new Error(valErrors[0]);
      }

      standardDtoList.push(dto);
    }
  }

  if (standardDtoList.length > 0) {
    // Validate cross-schedule collisions before sending to API
    const collisionErrors = validateScheduleCollisions(standardDtoList, existingSchedules, facultyList, roomsList, examContext);
    if (collisionErrors.length > 0) {
      console.error("Schedule Collision Detected", collisionErrors);
      throw new Error(collisionErrors[0]);
    }

    const cleanDtos = standardDtoList.map(sanitizeCreateScheduleDto);
    const payload = cleanDtos.length === 1 ? cleanDtos[0] : cleanDtos;
    try {
      const res = await apiClient.post(`/api/v1/examinations/${examId}/schedules`, payload);
      const standardCreated = res.data?.data ?? res.data ?? [];
      results.push(...ensureArray(standardCreated));
    } catch (error) {
      console.error("Schedule API Error", error.response?.data);
      throw error;
    }
  }

  return results;
};

// Update existing schedule in backend DB
const updateScheduleInBackend = async (examId, scheduleId, scheduleData, facultyList = [], roomsList = [], targetCampusId = null, examContext = null, masterPatterns = [], existingSchedules = []) => {
  const effectiveCampusNum = Number(targetCampusId || scheduleData?.campusId) || 1;
  const targetIds = ensureArray(scheduleData?.allScheduleIds || [scheduleId]).filter(Boolean);

  // Extract and normalize numeric persistent schedule IDs
  const validNumericTargetIds = targetIds.filter((sId) => {
    return !isNaN(Number(sId)) && Number(sId) > 0 && !String(sId).startsWith("sch-") && !String(sId).startsWith("draft-");
  });

  if (validNumericTargetIds.length === 0) {
    throw new Error("Cannot update schedule: Missing valid persistent database schedule ID. Please refresh the schedules table.");
  }

  const primaryScheduleId = validNumericTargetIds[0];
  const targetIdsNorm = validNumericTargetIds.map(normalizeId);
  const otherSchedules = existingSchedules.filter((x) => {
    const xId = normalizeId(x.id || x.examScheduleId || x.scheduleId);
    const xAll = ensureArray(x.allScheduleIds).map(normalizeId);
    return !targetIdsNorm.includes(xId) && !xAll.some((id) => targetIdsNorm.includes(id));
  });

  // If there are multiple sibling schedule IDs representing this same session in the DB,
  // delete redundant sibling IDs so the primary schedule updates in place without room collisions.
  if (validNumericTargetIds.length > 1) {
    const siblingIdsToDelete = validNumericTargetIds.slice(1);
    for (const sibId of siblingIdsToDelete) {
      try {
        await apiClient.delete(`/api/v1/examinations/${examId}/schedules/${sibId}`);
      } catch (delErr) {
        console.warn("Could not remove sibling schedule", sibId, delErr);
      }
    }
  }

  const isObj = scheduleData?.scheduleMode === "PATTERN_WISE" || Boolean(scheduleData?.patternName);
  const dto = formatScheduleDto({
    ...scheduleData,
    id: primaryScheduleId,
    ...(scheduleData?.subjectId ? { subjectId: scheduleData.subjectId } : {}),
  }, examId, facultyList, roomsList, effectiveCampusNum, examContext, masterPatterns);

  const valErrors = validateSchedulePayload(dto, isObj);
  if (valErrors.length > 0) {
    console.error("Schedule Validation Failed", valErrors);
    throw new Error(valErrors[0]);
  }

  const collisionErrors = validateScheduleCollisions([dto], otherSchedules, facultyList, roomsList, examContext);
  if (collisionErrors.length > 0) {
    console.error("Schedule Collision Detected", collisionErrors);
    throw new Error(collisionErrors[0]);
  }

  const { id: _id, allScheduleIds: _aIds, ...cleanDto } = dto;
  const sanitizedPayload = sanitizeUpdateScheduleDto(cleanDto);

  let lastRes = null;
  try {
    console.log("Schedule Update Payload", sanitizedPayload);
    console.log("Examination ID", examId, "Schedule ID", primaryScheduleId);
    const res = await apiClient.put(`/api/v1/examinations/${examId}/schedules/${primaryScheduleId}`, sanitizedPayload);
    lastRes = res.data?.data ?? res.data;
  } catch (error) {
    console.error("Schedule API Error", error.response?.data);
    const errDetails = error.response?.data?.details || error.response?.data?.message || "";
    // If backend reports room conflict, check if collision is due to sibling schedules from the SAME examination
    if (typeof errDetails === "string" && errDetails.includes("already booked for another examination")) {
      try {
        const currentSchedRes = await apiClient.get(`/api/v1/examinations/${examId}/schedules`, {
          params: { campusId: effectiveCampusNum, _t: Date.now() },
        });
        const currentDbSchedules = unwrap(currentSchedRes);
        const targetDate = canonicalDate(sanitizedPayload.examDate);
        const targetStart = formatTimeOnly(sanitizedPayload.startTime);
        const targetRoom = normalizeId(sanitizedPayload.roomId);

        // Find sibling schedules of the SAME exam sharing the room/slot or session that are NOT primaryScheduleId
        const conflictingSiblings = currentDbSchedules.filter((s) => {
          const sId = normalizeId(s.examScheduleId || s.id);
          if (sId === normalizeId(primaryScheduleId)) return false;
          const sDate = canonicalDate(s.examDate || s.scheduleDate || s.date);
          const sStart = formatTimeOnly(s.startTime);
          const sRoom = normalizeId(s.roomId || s.hallId);
          const sameSession = Boolean(scheduleData?.sessionId && s.sessionId && s.sessionId === scheduleData.sessionId);
          const sameSlotAndRoom = sDate === targetDate && sStart === targetStart && sRoom === targetRoom;
          return sameSession || sameSlotAndRoom;
        });

        if (conflictingSiblings.length > 0) {
          for (const sib of conflictingSiblings) {
            const sibId = sib.examScheduleId || sib.id;
            if (sibId) {
              try {
                await apiClient.delete(`/api/v1/examinations/${examId}/schedules/${sibId}`);
              } catch (delSibErr) {
                console.warn("Could not delete colliding same-exam sibling", sibId, delSibErr);
              }
            }
          }
          // Retry the update now that same-exam siblings have been removed
          const retryRes = await apiClient.put(`/api/v1/examinations/${examId}/schedules/${primaryScheduleId}`, sanitizedPayload);
          lastRes = retryRes.data?.data ?? retryRes.data;
        } else {
          throw error;
        }
      } catch (recoveryErr) {
        if (recoveryErr.response?.data?.details || recoveryErr.response?.data?.message) {
          throw recoveryErr;
        }
        throw error;
      }
    } else {
      throw error;
    }
  }

  if (!lastRes) {
    throw new Error("Schedule update could not be completed. Please check the schedule details and try again.");
  }
  return lastRes;
};

// Delete schedule from backend DB
const deleteScheduleFromBackend = async (examId, scheduleId) => {
  if (!scheduleId) return;
  const isNumericScheduleId = !isNaN(Number(scheduleId)) && Number(scheduleId) > 0 && !String(scheduleId).startsWith("sch-") && !String(scheduleId).startsWith("draft-");
  if (isNumericScheduleId) {
    const res = await apiClient.delete(`/api/v1/examinations/${examId}/schedules/${scheduleId}`);
    return res.data;
  }
  return { success: true };
};

const normalizeExamRecord = (e, roomsList = [], facultyList = [], programsList = [], studentsList = []) => {
  const id = normalizeId(e?.examinationId ?? e?.id);
  const rawLevelList = (Array.isArray(e?.academicLevelIds) && e.academicLevelIds.length > 0)
    ? e.academicLevelIds
    : (Array.isArray(e?.levelIds) && e.levelIds.length > 0)
      ? e.levelIds
      : (Array.isArray(e?.academicLevels) && e.academicLevels.length > 0)
        ? e.academicLevels.map((l) => l.id || l.academicLevelId)
        : (e?.academicLevelId ? [e.academicLevelId] : (e?.levelId ? [e.levelId] : []));
  const levelIds = ensureArray(rawLevelList).map(normalizeId).filter(Boolean);
  const primaryLevelId = levelIds[0] || normalizeId(e?.academicLevelId ?? e?.levelId ?? "");
  const rawGroupList = (Array.isArray(e?.groupIds) && e.groupIds.length > 0)
    ? e.groupIds
    : (Array.isArray(e?.courseGroupIds) && e.courseGroupIds.length > 0)
      ? e.courseGroupIds
      : (Array.isArray(e?.groups) && e.groups.length > 0)
        ? e.groups.map((g) => g.id || g.groupId)
        : (Array.isArray(e?.groupProgramSelections) && e.groupProgramSelections.length > 0)
          ? e.groupProgramSelections.map((g) => g.groupId)
          : (e?.groupId ? [e.groupId] : (e?.courseGroupId ? [e.courseGroupId] : []));
  const groupIds = ensureArray(rawGroupList).map(normalizeId).filter(Boolean);
  const primaryGroupId = groupIds[0] || normalizeId(e?.groupId ?? e?.courseGroupId ?? "");
  const isAllPrograms = !e?.programId || String(e?.programName || "").trim().toLowerCase() === "all programs";
  const rawPrograms = isAllPrograms ? [] : (e?.programIds ?? (e?.programId ? [e.programId] : []));
  const programIds = ensureArray(rawPrograms).map(normalizeId).filter(Boolean);
  const rawSubjects = e?.selectedSubjectIds ?? e?.allocatedSubjectIds ?? e?.subjectIds;
  const selectedSubjectIds = ensureArray(rawSubjects).map(normalizeId);
  const rawSchedules = e?.schedules ?? e?.examinationSchedules;
  const rawCat =
    e?.examCategory ??
    e?.category ??
    e?.examinationCategory ??
    e?.exam_category ??
    e?.categoryName ??
    e?.rawCategory;

  const pat = e?.examPattern ?? e?.pattern ?? e?.patternName ?? "";
  const isPatObjective = Boolean(pat && String(pat).trim() !== "" && !["regular", "regular pattern", "regular academic pattern", "none"].includes(String(pat).trim().toLowerCase()));
  const hasObjectiveSched = Array.isArray(rawSchedules) && rawSchedules.some((s) =>
    normalizeStatus(s?.scheduleMode) === "PATTERN_WISE" ||
    normalizeStatus(s?.examMode) === "OBJECTIVE" ||
    normalizeStatus(s?.mode) === "OBJECTIVE" ||
    (Array.isArray(s?.includedSubjectIds) && s.includedSubjectIds.length > 0) ||
    Boolean(s?.patternName)
  );

  const isRegularPat = (p) => {
    const s = String(p || "").trim().toLowerCase();
    return !s || ["regular", "regular pattern", "regular academic", "regular academic pattern", "regular_academic", "none", "standard", "default"].includes(s);
  };
  const sDate = canonicalDate(e?.startDate);
  const eDate = canonicalDate(e?.endDate);
  const isSameDayWithPattern = Boolean(sDate && eDate && sDate === eDate && (isPatObjective || (pat && !isRegularPat(pat))));

  let resolvedExamCategory = "Regular";
  const catCandidate = rawCat ? String(rawCat).trim() : "";
  if (
    isCombinedExamination(e) ||
    catCandidate.toLowerCase() === "objective" ||
    catCandidate.toLowerCase().includes("objective") ||
    isPatObjective ||
    isSameDayWithPattern ||
    hasObjectiveSched ||
    normalizeStatus(e?.scheduleMode) === "PATTERN_WISE" ||
    normalizeStatus(e?.scheduleMode) === "COMBINED_OBJECTIVE" ||
    normalizeStatus(e?.examMode) === "OBJECTIVE" ||
    (e?.examName && (String(e.examName).toLowerCase().includes("objective") || String(e.examName).toLowerCase().includes("mains") || String(e.examName).toLowerCase().includes("neet") || String(e.examName).toLowerCase().includes("jee"))) ||
    (e?.name && (String(e.name).toLowerCase().includes("objective") || String(e.name).toLowerCase().includes("mains") || String(e.name).toLowerCase().includes("neet") || String(e.name).toLowerCase().includes("jee")))
  ) {
    resolvedExamCategory = "Objective";
  } else if (catCandidate.toLowerCase() === "others") {
    resolvedExamCategory = "Others";
  } else {
    resolvedExamCategory = "Regular";
  }

  const rawGroupPatterns = e?.selectedGroupPatterns || {};
  const selectedGroupPatterns = { ...rawGroupPatterns };
  if (pat) {
    groupIds.forEach((gid) => {
      if (!selectedGroupPatterns[String(gid)] || !selectedGroupPatterns[String(gid)].length) {
        selectedGroupPatterns[String(gid)] = [pat];
      }
    });
  }

  const rawCampusId = e?.campusId ?? e?.CampusId ?? e?.campus?.id ?? e?.campus?.campusId;
  const campusId = rawCampusId ? normalizeId(rawCampusId) : "";

  return {
    id,
    campusId: campusId || normalizeId(e?.campus?.id ?? e?.campus?.campusId ?? ""),
    code: e?.examCode ?? e?.code ?? "",
    examCode: e?.examCode ?? e?.code ?? "",
    name: e?.examName ?? e?.name ?? "Examination",
    examCategory: resolvedExamCategory,
    category: resolvedExamCategory,
    customCategoryName: e?.customCategoryName || "",
    boardId: normalizeId(e?.boardId ?? e?.BoardId),
    boardName: e?.boardName ?? e?.board?.name ?? e?.BoardName ?? "",
    yearId: normalizeId(e?.academicYearId ?? e?.yearId ?? e?.AcademicYearId ?? e?.YearId),
    academicYearId: normalizeId(e?.academicYearId ?? e?.yearId ?? e?.AcademicYearId ?? e?.YearId),
    academicYear: e?.academicYear ?? e?.academicYearName ?? e?.yearName ?? e?.AcademicYear ?? e?.AcademicYearName ?? "",
    academicYearName: e?.academicYearName ?? e?.academicYear ?? e?.yearName ?? e?.AcademicYearName ?? e?.AcademicYear ?? "",
    academicLevelIds: levelIds.length > 0 ? levelIds : (primaryLevelId ? [primaryLevelId] : []),
    levelIds: levelIds.length > 0 ? levelIds : (primaryLevelId ? [primaryLevelId] : []),
    academicLevelId: primaryLevelId,
    levelId: primaryLevelId,
    groupIds: groupIds.length > 0 ? groupIds : (primaryGroupId ? [primaryGroupId] : []),
    groupId: primaryGroupId,
    programIds: isAllPrograms ? [] : programIds,
    programId: isAllPrograms ? "" : (programIds[0] || ""),
    groupName: e?.groupName || e?.group?.name || "",
    programName: isAllPrograms ? "All Programs" : (e?.programName || e?.program?.name || ""),
    academicLevelName: e?.academicLevelName || e?.levelName || e?.academicLevel?.name || "",
    selectedSubjectIds,
    // List/detail DTOs can omit allocations; distinguish omission from an
    // explicitly empty selection so scheduling can retrieve the server scope.
    needsSubjectSelection: rawSubjects == null && e?.groupSubjectSelections == null,
    groupSubjectSelections: e?.groupSubjectSelections || {},
    selectedSubjectDetails: ensureArray(e?.selectedSubjectDetails),
    groupProgramSelections: e?.groupProgramSelections || [],
    examType: e?.examType || "",
    selectedGroupPatterns,
    examPattern: pat,
    startDate: e?.startDate ? String(e.startDate).split("T")[0] : "",
    endDate: e?.endDate ? String(e.endDate).split("T")[0] : "",
    description: e?.description || "",
    status: normalizeStatus(e?.status || "DRAFT"),
    scheduleMode:
      resolvedExamCategory === "Objective"
        ? "PATTERN_WISE"
        : (e?.scheduleMode || (resolvedExamCategory === "Regular" ? "SUBJECT_WISE" : getExaminationScheduleMode(e))),
    schedules: ensureArray(rawSchedules).map((entry) => ({
      ...normalizeScheduleRecord(entry, groupIds[0] || e?.groupId, e, [], selectedSubjectIds, roomsList, facultyList, programsList, studentsList),
      examId: id,
    })),
  };
};

export const pageConfig = {
  title: "Examination Management",
  subtitle: "Configure Intermediate college examinations and build conflict-free schedules.",
  breadcrumb: ["Examinations"],
};

// ---------- MAIN EXAMINATION PAGE COMPONENT ----------
export default function ExaminationPage() {
  const {
    campuses: contextCampuses = [],
    activeCampuses = [],
    selectedCampus = null,
    selectedCampusId = null,
  } = useCampusContext();

  const academicCtx = useAcademicContext();
  const {
    selectedBoard = null,
    selectedBoardId = null,
    setSelectedBoard = () => { },
    selectedAcademicYear = null,
    selectedAcademicYearId = null,
    setSelectedAcademicYear = () => { },
    boards: contextBoards = [],
    academicYears: contextAcademicYears = [],
  } = academicCtx;

  // Master state replacing static mock arrays
  const [campusesList, setCampusesList] = useState([]);
  const [boards, setBoards] = useState([]);
  const [academicYears, setAcademicYears] = useState([]);
  const [academicLevels, setAcademicLevels] = useState([]);
  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupsReady, setGroupsReady] = useState(false);
  const [programs, setPrograms] = useState([]);
  const [masterPatterns, setMasterPatterns] = useState([]);
  const [examTypes, setExamTypes] = useState([]);
  const [eligibleSubjects, setEligibleSubjects] = useState([]);
  const [rooms, setRooms] = useState([]);
  const roomFetchVersionRef = useRef(0);
  const [faculty, setFaculty] = useState([]);
  const [students, setStudents] = useState([]);

  const [exams, setExams] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const mutationRef = useRef(false);
  const [examsLoading, setExamsLoading] = useState(false);
  const [examsError, setExamsError] = useState(null);
  const loadExamsAbortRef = useRef(null);
  const isFetchingExamsRef = useRef(false);
  const lastFetchedExamsKeyRef = useRef("");
  const fetchedScheduleExamIdsRef = useRef(new Set());
  const loadSchedulesAbortRef = useRef(null);
  const prevFetchParamsRef = useRef({ campusId: null, boardId: null, yearId: null });

  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const facultyRef = useRef(faculty);
  facultyRef.current = faculty;
  const programsRef = useRef(programs);
  programsRef.current = programs;
  const studentsRef = useRef(students);
  studentsRef.current = students;
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const eligibleSubjectsRef = useRef(eligibleSubjects);
  eligibleSubjectsRef.current = eligibleSubjects;
  const examsRef = useRef(exams);
  examsRef.current = exams;

  // Clean React View State (No Window Router Hacks)
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const routeAction = searchParams.get("action") || "";
  const queryTab = (routeAction === "create" ? "create" : routeAction === "edit" ? "edit" : searchParams.get("tab")) || (location.pathname.endsWith("/add") ? "create" : "exams");
  const requestedEditId = searchParams.get("examId") || "";
  const editingExamId = queryTab === "edit" && /^[1-9]\d*$/.test(requestedEditId) ? requestedEditId : null;
  const viewMode = queryTab === "create" ? "add" : editingExamId ? "edit" : "list";
  const activeTab =
    queryTab === "schedule"
      ? "schedule"
      : queryTab === "previous-papers"
      ? "previous-papers"
      : "exams";
  const isUploadPaperView = activeTab === "previous-papers" && routeAction === "upload-paper";
  const [previousYearPapers, setPreviousYearPapers] = useState([]);
  const [loadingPreviousPapers, setLoadingPreviousPapers] = useState(false);
  const [editingPaperRecord, setEditingPaperRecord] = useState(null);
  const editingIdRef = useRef(editingExamId);
  useEffect(() => { editingIdRef.current = editingExamId; }, [editingExamId]);
  const setEditingExamId = useCallback((id) => { editingIdRef.current = id; }, []);
  const pendingNavigation = useRef(null);
  const updateExamNavigation = useCallback((update) => {
    const pending = pendingNavigation.current;
    const next = pending || new URLSearchParams(searchParams);
    update(next);
    pendingNavigation.current = next;
    if (pending) return;
    // Existing workflows set mode and tab together; create one history entry.
    queueMicrotask(() => {
      const target = pendingNavigation.current;
      pendingNavigation.current = null;
      if (target && target.toString() !== searchParams.toString()) setSearchParams(target);
    });
  }, [searchParams, setSearchParams]);
  const setActiveTab = useCallback((tab) => updateExamNavigation((next) => {
    if (tab === "schedule") next.set("tab", "schedule");
    else if (tab === "previous-papers") next.set("tab", "previous-papers");
    else if (location.pathname.endsWith("/add")) next.set("tab", "exams");
    else next.delete("tab");
    next.delete("examId"); next.delete("action"); next.delete("scheduleId");
  }), [location.pathname, updateExamNavigation]);

  const openUploadPaperScreen = useCallback(() => {
    setEditingPaperRecord(null);
    updateExamNavigation((next) => {
      next.set("tab", "previous-papers");
      next.set("action", "upload-paper");
      next.delete("examId"); next.delete("scheduleId");
    });
  }, [updateExamNavigation]);

  const handleEditPaperRecord = useCallback((record) => {
    setEditingPaperRecord(record);
    updateExamNavigation((next) => {
      next.set("tab", "previous-papers");
      next.set("action", "upload-paper");
      next.delete("examId"); next.delete("scheduleId");
    });
  }, [updateExamNavigation]);

  const backToPreviousPapers = useCallback((savedResult = null) => {
    if (savedResult) {
      const incomingList = Array.isArray(savedResult) ? savedResult : [savedResult];
      setPreviousYearPapers((prev) => {
        let next = [...prev];
        incomingList.forEach((savedRecord) => {
          const idx = next.findIndex((item) => String(item.id) === String(savedRecord.id));
          if (idx >= 0) {
            next[idx] = savedRecord;
          } else {
            next = [savedRecord, ...next];
          }
        });
        return next;
      });
    }
    setEditingPaperRecord(null);
    updateExamNavigation((next) => {
      next.set("tab", "previous-papers");
      next.delete("action"); next.delete("examId"); next.delete("scheduleId");
    });
  }, [updateExamNavigation]);

  const handleDeletePaperFile = useCallback(async (recordId, fileId) => {
    await deleteExamPaperFile(fileId);
    setPreviousYearPapers((prev) =>
      prev
        .map((record) => {
          if (String(record.id) !== String(recordId)) return record;
          const remainingFiles = (record.files || []).filter(
            (f) => String(f.id) !== String(fileId)
          );
          return { ...record, files: remainingFiles };
        })
        .filter((record) => (record.files || []).length > 0)
    );
  }, []);

  const handleReplacePaperFile = useCallback(async (recordId, fileId, newFile) => {
    const updatedFile = await replaceExamPaperFile(fileId, newFile);
    const now = updatedFile?.uploadedAt || new Date().toISOString();
    setPreviousYearPapers((prev) =>
      prev.map((record) => {
        if (String(record.id) !== String(recordId)) return record;
        return {
          ...record,
          lastUploadedAt: now,
          files: (record.files || []).map((f) =>
            String(f.id) === String(fileId) ? { ...f, ...updatedFile } : f
          ),
        };
      })
    );
    return updatedFile;
  }, []);
  const setViewMode = useCallback((mode) => updateExamNavigation((next) => {
    if (mode === "add") { next.set("tab", "examinations"); next.set("action", "create"); next.delete("examId"); }
    else if (mode === "edit" && editingIdRef.current) { next.set("tab", "examinations"); next.set("action", "edit"); next.set("examId", String(editingIdRef.current)); }
    else if (mode === "schedule") { next.set("tab", "schedule"); next.delete("action"); if (editingIdRef.current) next.set("examId", String(editingIdRef.current)); }
    else if (mode === "list") {
      next.delete("action"); next.delete("scheduleId");
      if (["create", "edit"].includes(next.get("tab")) || location.pathname.endsWith("/add")) next.set("tab", "exams");
      next.delete("examId");
    }
  }), [location.pathname, updateExamNavigation]);

  const navigateExamAction = (action, record, scheduleId) => updateExamNavigation((next) => {
    if (action) next.set("action", action); else next.delete("action");
    if (record) next.set("examId", String(record.id ?? record.examId));
    else if (activeTab !== "schedule") next.delete("examId");
    if (scheduleId) next.set("scheduleId", String(scheduleId)); else { next.delete("scheduleId"); next.delete("scheduleIds"); }
  });
  const [localExamId, setExamIdState] = useState("");
  const examId = activeTab === "schedule" ? requestedEditId : localExamId;
  const setExamId = (id) => {
    setExamIdState(id);
    if (activeTab === "schedule") updateExamNavigation((next) => {
      if (id) next.set("examId", String(id)); else next.delete("examId");
      next.delete("action"); next.delete("scheduleId"); next.delete("scheduleIds");
    });
  };
  const restorationRef = useRef("");
  const examActionLoaders = useRef({});
  const [detail, setDetailState] = useState(null);
  const setDetail = (value) => {
    setDetailState(value);
    if (!value && routeAction === "view") navigateExamAction(null);
  };
  const [globalPreviewModal, setGlobalPreviewModalState] = useState(null);
  const setGlobalPreviewModal = (value) => {
    setGlobalPreviewModalState(value);
    if (!value && routeAction === "preview") navigateExamAction(null);
  };
  const [editingExam, setEditingExamState] = useState(null);
  const setEditingExam = (value) => {
    if (value) { navigateExamAction("period", value); return; }
    setEditingExamState(null);
    if (routeAction === "period") navigateExamAction(null);
  };
  const [toast, setToast] = useState({ message: "", type: "success" });
  const [remove, setRemoveState] = useState(null);
  const setRemove = (value) => {
    if (value) { navigateExamAction("delete", value, null); return; }
    setRemoveState(value);
    if (!value && routeAction === "delete") navigateExamAction(null);
  };
  const [removeSchedule, setRemoveScheduleState] = useState(null);
  const setRemoveSchedule = (value) => {
    if (value) { navigateExamAction("delete-schedule", exams.find((exam) => String(exam.id) === String(value.examId)), value.id); updateExamNavigation((next) => next.set("scheduleIds", ensureArray(value.allScheduleIds || value.scheduleIds || [value.id]).join(","))); return; }
    setRemoveScheduleState(value);
    if (!value && routeAction === "delete-schedule") navigateExamAction(null);
  };
  const [cancelExamTarget, setCancelExamTargetState] = useState(null);
  const setCancelExamTarget = (value) => {
    if (value) { navigateExamAction("cancel", value, null); return; }
    setCancelExamTargetState(value);
    if (!value && routeAction === "cancel") navigateExamAction(null);
  };
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteScheduleLoading, setDeleteScheduleLoading] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [editing, setEditingState] = useState(null);
  const setEditing = (id) => {
    setEditingState(id);
    if (!id && routeAction === "edit-schedule") navigateExamAction(null);
  };

  const [moreMenu, setMoreMenu] = useState(null);
  const moreMenuRef = useRef(null);

  useEffect(() => {
    if (!moreMenu) return;
    const handleOutside = (event) => {
      if (!moreMenuRef.current || !moreMenuRef.current.contains(event.target)) {
        setMoreMenu(null);
      }
    };
    const handleScroll = () => setMoreMenu(null);
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [moreMenu]);

  const [sch, setSch] = useState({
    groupId: "",
    subjectId: "",
    patternName: "",
    date: "",
    startTime: "09:00",
    endTime: "12:00",
    totalMarks: "100",
    passingMarks: "28",
    passPercentage: "28",
    hallAssignments: [],
    mode: "Written",
  });
  const [errors, setErrors] = useState({});

  const [filters, setFilters] = useState({ groupId: "", programId: "", levelId: "" });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const showToast = useCallback((message, type = "success") => {
    setToast({ message, type });
  }, []);

  const effectiveCampuses = useMemo(() => {
    if (campusesList.length > 0) return campusesList;
    if (Array.isArray(activeCampuses) && activeCampuses.length > 0) return activeCampuses;
    return (contextCampuses || []).filter((c) => c && c.isActive !== false && String(c.status || "").toLowerCase() !== "inactive");
  }, [campusesList, activeCampuses, contextCampuses]);

  const effectiveCampus = useMemo(() => {
    const targetId = normalizeId(selectedCampusId ?? selectedCampus?.id ?? selectedCampus?.campusId);
    if (targetId) {
      const match = effectiveCampuses.find((c) => normalizeId(c.id) === targetId || normalizeId(c.campusId) === targetId);
      if (match) return match;
      if (selectedCampus && (normalizeId(selectedCampus.id) === targetId || normalizeId(selectedCampus.campusId) === targetId)) {
        return selectedCampus;
      }
      return { id: targetId, campusId: targetId, name: selectedCampus?.name || `Campus ${targetId}` };
    }
    return (
      selectedCampus ||
      effectiveCampuses.find((c) => c.isHQ) ||
      effectiveCampuses[0] ||
      null
    );
  }, [effectiveCampuses, selectedCampusId, selectedCampus]);

  const effectiveCampusId = useMemo(() => {
    const rawId = selectedCampusId ?? selectedCampus?.id ?? selectedCampus?.campusId ?? effectiveCampus?.campusId ?? effectiveCampus?.id;
    return normalizeId(rawId || "1");
  }, [effectiveCampus, selectedCampus, selectedCampusId]);

  useEffect(() => {
    if (activeTab !== "previous-papers" || isUploadPaperView) return undefined;
    const controller = new AbortController();
    let active = true;
    setLoadingPreviousPapers(true);
    getPreviousYearPapers(
      {
        campusId: effectiveCampusId,
        boardId: selectedBoardId,
        academicYearId: selectedAcademicYearId,
      },
      controller.signal
    )
      .then((rows) => {
        if (active) setPreviousYearPapers(rows);
      })
      .catch((err) => {
        if (!active || err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
        showToast?.(getApiErrorMessage(err, "Failed to load previous year question papers."), "error");
      })
      .finally(() => {
        if (active) setLoadingPreviousPapers(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeTab, isUploadPaperView, effectiveCampusId, selectedBoardId, selectedAcademicYearId, showToast]);

  const campusAffiliatedBoardIds = useMemo(() => {
    if (!effectiveCampus) return EMPTY_ARRAY;
    const ids = new Set();
    if (Array.isArray(effectiveCampus.boardIds)) {
      effectiveCampus.boardIds.forEach((id) => id && ids.add(normalizeId(id)));
    }
    if (Array.isArray(effectiveCampus.affiliatedBoards)) {
      effectiveCampus.affiliatedBoards.forEach((b) => {
        const bId = normalizeId(b.boardId ?? b.id);
        if (bId) ids.add(bId);
      });
    }
    return ids.size > 0 ? Array.from(ids) : EMPTY_ARRAY;
  }, [effectiveCampus]);

  const campusBoards = useMemo(() => {
    const masterBoardsPool = boards.length > 0 ? boards : (contextBoards.length > 0 ? contextBoards : []);
    if (!effectiveCampus) return masterBoardsPool;

    const affiliated = Array.isArray(effectiveCampus.affiliatedBoards) && effectiveCampus.affiliatedBoards.length > 0
      ? effectiveCampus.affiliatedBoards
      : [];
    const boardIds = campusAffiliatedBoardIds;

    if (!affiliated.length && !boardIds.length) {
      return masterBoardsPool;
    }

    const matched = masterBoardsPool.filter((b) => {
      const bId = normalizeId(b.id ?? b.boardId);
      const bCode = String(b.code || b.boardCode || "").trim().toLowerCase();
      const bName = String(b.name || b.boardName || "").trim().toLowerCase();

      const matchesAffiliated = affiliated.some((aff) => {
        const affId = normalizeId(aff.boardId ?? aff.id);
        const affCode = String(aff.boardCode ?? aff.code ?? "").trim().toLowerCase();
        const affName = String(aff.boardName ?? aff.name ?? "").trim().toLowerCase();
        return (affId && affId === bId) || (affCode && affCode === bCode) || (affName && affName === bName);
      });

      const matchesId = boardIds.length > 0 && boardIds.includes(bId);
      return matchesAffiliated || matchesId;
    });

    if (matched.length > 0) return matched;

    if (affiliated.length > 0) {
      return affiliated.map((item) => ({
        ...item,
        id: normalizeId(item.boardId ?? item.id),
        boardId: normalizeId(item.boardId ?? item.id),
        name: item.boardName ?? item.name,
        code: item.boardCode ?? item.code ?? "",
        isActive: true,
      }));
    }

    return masterBoardsPool;
  }, [boards, contextBoards, effectiveCampus, campusAffiliatedBoardIds]);

  // 1. Campus Change -> Cascade Board Change
  const prevCampusIdRef = useRef(effectiveCampusId);
  useEffect(() => {
    if (!effectiveCampusId || !campusBoards.length) return;

    const isCampusSwitched = prevCampusIdRef.current !== effectiveCampusId;
    prevCampusIdRef.current = effectiveCampusId;

    const currentBoardId = normalizeId(selectedBoardId ?? selectedBoard?.id ?? selectedBoard?.boardId);
    const isCurrentValid = currentBoardId && (
      (campusAffiliatedBoardIds.length > 0 && campusAffiliatedBoardIds.includes(currentBoardId)) ||
      campusBoards.some((b) => normalizeId(b.id ?? b.boardId) === currentBoardId)
    );

    // If current board is not affiliated with this campus, or campus just switched and board not in new campus, cascade
    if (!isCurrentValid || (isCampusSwitched && !campusAffiliatedBoardIds.includes(currentBoardId))) {
      const nextBoard = campusBoards[0];
      if (nextBoard && typeof setSelectedBoard === "function") {
        setSelectedBoard(nextBoard);
      }
    }
  }, [effectiveCampusId, campusBoards, campusAffiliatedBoardIds, selectedBoardId, selectedBoard, setSelectedBoard]);

  // 2. Board Change -> Cascade Academic Year Change
  const prevBoardIdRef = useRef(normalizeId(selectedBoardId ?? selectedBoard?.id ?? selectedBoard?.boardId));
  useEffect(() => {
    const currentBoardId = normalizeId(selectedBoardId ?? selectedBoard?.id ?? selectedBoard?.boardId);
    if (!currentBoardId) return;

    const isBoardSwitched = prevBoardIdRef.current !== currentBoardId;
    prevBoardIdRef.current = currentBoardId;

    const masterYears = academicYears.length > 0 ? academicYears : (contextAcademicYears.length > 0 ? contextAcademicYears : []);
    const boardYears = masterYears.filter((y) => {
      const yBoardId = normalizeId(y.boardId ?? y.BoardId);
      return !yBoardId || yBoardId === currentBoardId;
    });

    if (boardYears.length === 0) return;

    const currentYearId = normalizeId(selectedAcademicYearId ?? selectedAcademicYear?.id ?? selectedAcademicYear?.academicYearId);
    const isCurrentYearValid = currentYearId && boardYears.some((y) => normalizeId(y.id ?? y.academicYearId) === currentYearId);

    if (!isCurrentYearValid || isBoardSwitched) {
      const currentYearName = String(selectedAcademicYear?.name || selectedAcademicYear?.academicYearName || selectedAcademicYear?.code || "").trim();
      const matchingByName = currentYearName
        ? boardYears.find((y) => String(y.name || y.code || "").trim().toLowerCase() === currentYearName.toLowerCase())
        : null;
      const nextYear = matchingByName || boardYears.find((y) => y.isActive !== false) || boardYears[0];

      if (nextYear && typeof setSelectedAcademicYear === "function") {
        setSelectedAcademicYear(nextYear);
      }
    }
  }, [selectedBoardId, selectedBoard, academicYears, contextAcademicYears, selectedAcademicYearId, selectedAcademicYear, setSelectedAcademicYear]);

  useLiveModuleSync({
    moduleName: "Examinations",
    campusId: effectiveCampusId,
    onRefresh: () => {
      loadExaminations(true);
    }
  });

  const loadExaminations = useCallback(async (
    isRetry = false,
    targetCampusId = effectiveCampusId,
    targetBoardId = selectedBoardId,
    targetYearId = selectedAcademicYearId
  ) => {
    const effCampus = targetCampusId ?? effectiveCampusId;
    const effBoard = targetBoardId ?? selectedBoardId;
    const effYear = targetYearId ?? selectedAcademicYearId;
    const fetchKey = `${effCampus || ""}_${effBoard || ""}_${effYear || ""}`;

    if (!isRetry && isFetchingExamsRef.current && lastFetchedExamsKeyRef.current === fetchKey) {
      return;
    }

    loadExamsAbortRef.current?.abort();
    const controller = new AbortController();
    loadExamsAbortRef.current = controller;
    const { signal } = controller;
    isFetchingExamsRef.current = true;
    lastFetchedExamsKeyRef.current = fetchKey;
    setExamsLoading(true);
    setExamsError(null);
    try {
      const params = {};
      if (effCampus) {
        params.campusId = Number(effCampus) || effCampus;
      }
      if (effBoard) {
        params.boardId = Number(effBoard) || effBoard;
      }
      if (effYear) {
        params.AcademicYearId = Number(effYear) || effYear;
      }

      const headers = {
        ...(effCampus ? { "X-Campus-Id": String(effCampus) } : {}),
      };

      const response = await apiClient.get("/api/v1/examinations", { signal, params, headers });
      if (signal.aborted) return;
      let raw = unwrap(response);

      if (raw.length === 0 && (params.boardId || params.AcademicYearId)) {
        try {
          const fallbackParams = effCampus ? { campusId: Number(effCampus) || effCampus } : {};
          const fallbackRes = await apiClient.get("/api/v1/examinations", {
            signal,
            params: fallbackParams,
            headers,
          });
          if (!signal.aborted) {
            const fallbackRaw = unwrap(fallbackRes);
            if (fallbackRaw.length > 0) {
              raw = fallbackRaw;
            }
          }
        } catch {
          /* keep original raw */
        }
      }

      const normalized = raw.map((record) => normalizeExamRecord(record));

      const effCampusStr = effCampus ? normalizeId(effCampus) : "";
      const effBoardStr = effBoard ? normalizeId(effBoard) : "";
      const effYearStr = effYear ? normalizeId(effYear) : "";
      const effYearName = String(selectedAcademicYear?.name || selectedAcademicYear?.code || "").trim().toLowerCase();

      // Tenant isolation: match campus, board, and academic year
      const filteredExams = normalized.filter((exam) => {
        // 1. Campus isolation
        if (effCampusStr) {
          const examCampId = normalizeId(exam.campusId);
          if (examCampId) {
            if (examCampId !== effCampusStr) return false;
          } else if (campusAffiliatedBoardIds.length > 0 && exam.boardId) {
            if (!campusAffiliatedBoardIds.includes(normalizeId(exam.boardId))) {
              return false;
            }
          }
        }

        // 2. Board isolation
        if (effBoardStr && exam.boardId) {
          if (normalizeId(exam.boardId) !== effBoardStr) return false;
        }

        // 3. Academic Year isolation
        if (effYearStr) {
          const examYearId = normalizeId(exam.yearId ?? exam.academicYearId);
          const examYearName = String(exam.academicYearName || exam.academicYear || "").trim().toLowerCase();
          const idMatches = examYearId && examYearId === effYearStr;
          const nameMatches = effYearName && examYearName && (examYearName === effYearName || examYearName.includes(effYearName) || effYearName.includes(examYearName));
          if (examYearId && !idMatches && !nameMatches) {
            return false;
          }
        }

        return true;
      });

      // Graceful fallback: If strict Board/Year filtering excludes all examinations but normalized has records for this campus (or overall),
      // fallback to campus examinations so UI does not show a blank list due to navbar mismatch
      let finalExams = filteredExams;
      if (filteredExams.length === 0 && normalized.length > 0) {
        const campusFallback = normalized.filter((exam) => {
          if (!effCampusStr) return true;
          const examCampId = normalizeId(exam.campusId);
          return !examCampId || examCampId === effCampusStr;
        });
        finalExams = campusFallback.length > 0 ? campusFallback : normalized;
      }

      setExams((prev) => {
        const prevMap = new Map(prev.map((e) => [normalizeId(e.id), e]));
        return finalExams.map((exam) => {
          const existing = prevMap.get(normalizeId(exam.id));
          if (existing) {
            const isObj =
              exam.examCategory === "Objective" ||
              existing.examCategory === "Objective" ||
              isCombinedExamination(exam) ||
              isCombinedExamination(existing);
            return {
              ...exam,
              examCategory: isObj ? "Objective" : exam.examCategory,
              category: isObj ? "Objective" : exam.category,
              scheduleMode: isObj ? "PATTERN_WISE" : exam.scheduleMode,
              selectedSubjectIds: (exam.selectedSubjectIds && exam.selectedSubjectIds.length > 0)
                ? exam.selectedSubjectIds
                : (!exam.needsSubjectSelection ? [] : (existing.selectedSubjectIds || [])),
              groupSubjectSelections: (exam.groupSubjectSelections && Object.keys(exam.groupSubjectSelections).length > 0)
                ? exam.groupSubjectSelections
                : (existing.groupSubjectSelections || {}),
              selectedSubjectDetails: (exam.selectedSubjectDetails && exam.selectedSubjectDetails.length > 0)
                ? exam.selectedSubjectDetails
                : (existing.selectedSubjectDetails || []),
            };
          }
          return exam;
        });
      });
      const initialSchedules = finalExams.flatMap((exam, index) =>
        Array.isArray(exam?.schedules) || Array.isArray(raw[index]?.schedules) || Array.isArray(raw[index]?.examinationSchedules)
          ? (exam.schedules || []).map((entry) => ({ ...entry, examId: exam.id }))
          : []
      );
      if (initialSchedules.length > 0) {
        setSchedules((prev) => {
          const map = new Map();
          prev.forEach((s) => map.set(normalizeId(s.id), s));
          initialSchedules.forEach((s) => map.set(normalizeId(s.id), s));
          return Array.from(map.values());
        });
      }
      if (isRetry) showToast("Examinations reloaded successfully.", "success");
      return finalExams;
    } catch (error) {
      if (signal.aborted) return;
      setExams([]);
      setSchedules([]);
      setExamsError(getApiErrorMessage(error) || "Failed to load examinations. Please retry.");
    } finally {
      if (lastFetchedExamsKeyRef.current === fetchKey) {
        isFetchingExamsRef.current = false;
      }
      if (!signal.aborted) setExamsLoading(false);
    }
  }, [showToast, effectiveCampusId, selectedBoardId, selectedAcademicYearId, selectedAcademicYear, campusAffiliatedBoardIds]);

  // Dedicated background schedule loader for active exams (invoked on demand when scheduling)
  const loadActiveExamSchedules = useCallback(async (targetCampusId = effectiveCampusId, examList = exams) => {
    const effCampus = targetCampusId ?? effectiveCampusId;
    const effCampusStr = effCampus ? normalizeId(effCampus) : "";
    const activeExams = (examList || []).filter((e) => {
      if (effCampusStr) {
        const examCampId = normalizeId(e.campusId);
        if (examCampId && examCampId !== effCampusStr) return false;
      }
      return ["DRAFT", "SCHEDULED", "ONGOING", "ACTIVE", "PUBLISHED"].includes(normalizeStatus(e.status));
    });

    const examsToFetch = activeExams.filter((e) => !fetchedScheduleExamIdsRef.current.has(normalizeId(e.id)));
    if (examsToFetch.length === 0) return;

    loadSchedulesAbortRef.current?.abort();
    const controller = new AbortController();
    loadSchedulesAbortRef.current = controller;
    const { signal } = controller;

    try {
      const results = await settleWithConcurrency(
        examsToFetch,
        3,
        async (e) => {
          try {
            const res = await apiClient.get(`/api/v1/examinations/${e.id}/schedules`, {
              signal,
              params: effCampus ? { campusId: effCampus } : {},
              headers: effCampus ? { "X-Campus-Id": String(effCampus) } : {},
            });
            fetchedScheduleExamIdsRef.current.add(normalizeId(e.id));
            const sRaw = unwrap(res);
            const fallbackGid = e.groupIds?.[0] || e.groupId;
            return sRaw.map((entry) => ({
              ...normalizeScheduleRecord(entry, fallbackGid, e, groupsRef.current, eligibleSubjectsRef.current, roomsRef.current, facultyRef.current, programsRef.current, studentsRef.current),
              examId: e.id,
            }));
          } catch (err) {
            if (signal.aborted || err?.name === "CanceledError" || err?.code === "ERR_CANCELED") {
              return [];
            }
            return [];
          }
        },
        signal
      );

      if (signal.aborted) return;
      const fetchedSchedules = results
        .filter((r) => r.status === "fulfilled" && Array.isArray(r.value))
        .flatMap((r) => r.value);
      if (fetchedSchedules.length > 0) {
        setSchedules((prev) => {
          const map = new Map();
          prev.forEach((s) => map.set(normalizeId(s.id), s));
          fetchedSchedules.forEach((s) => map.set(normalizeId(s.id), s));
          return Array.from(map.values());
        });
      }
    } catch (_) {
      // Abort gracefully handled
    }
  }, [effectiveCampusId, exams]);

  // Robust Student Fetching & Enrichment from Students, Admissions, and Active Endpoints
  const fetchStudentsList = useCallback(async (signal) => {
    try {
      const scopeParams = {
        campusId: effectiveCampusId ? Number(effectiveCampusId) : undefined,
        boardId: selectedBoardId ? Number(selectedBoardId) : undefined,
        academicYearId: selectedAcademicYearId ? Number(selectedAcademicYearId) : undefined,
      };

      // Fetch all students across pages with academic scope
      const allStudents = [];
      const fetchPageSize = 100;
      for (let pageNumber = 1; ; pageNumber += 1) {
        if (signal?.aborted) return [];
        try {
          const res = await apiClient.get("/api/v1/students", {
            params: { ...scopeParams, pageNumber, pageSize: fetchPageSize },
            signal,
            skipGlobalLoader: true,
          });
          const payload = res.data?.data ?? res.data?.Data ?? res.data ?? {};
          const batch = Array.isArray(payload)
            ? payload
            : payload.items ?? payload.Items ?? payload.results ?? payload.Results ?? payload.$values ?? [];
          allStudents.push(...batch);
          const totalCount = payload.totalCount ?? payload.TotalCount;
          if (!batch.length || (totalCount != null ? allStudents.length >= Number(totalCount) : batch.length < fetchPageSize)) break;
          if (pageNumber >= 15) break; // Safeguard
        } catch (fetchErr) {
          console.warn("Notice: could not query page of students:", fetchErr);
          break;
        }
      }

      // Fetch admissions matching the academic scope
      let rawAdmissions = [];
      try {
        const admissionsRes = await apiClient.get("/api/v1/student-admissions", {
          params: scopeParams,
          signal,
          skipGlobalLoader: true,
        });
        rawAdmissions = unwrap(admissionsRes) || [];
      } catch (admErr) {
        console.warn("Notice: could not query student admissions:", admErr);
      }

      const admissionsByStudentId = new Map();
      const admissionsByNumber = new Map();
      const admissionsByName = new Map();

      ensureArray(rawAdmissions).forEach((adm) => {
        const sId = normalizeId(adm.studentId ?? adm.id);
        const admNo = String(adm.admissionNo ?? adm.admissionNumber ?? adm.AdmissionNo ?? "").trim();
        const admName = String(adm.studentName ?? adm.fullName ?? adm.name ?? "").trim().toLowerCase();
        if (sId) admissionsByStudentId.set(sId, adm);
        if (admNo) admissionsByNumber.set(admNo, adm);
        if (admName) admissionsByName.set(admName, adm);
      });

      const combinedRaw = allStudents.length > 0 ? allStudents : ensureArray(rawAdmissions);

      const seenIds = new Set();
      const normalizedStudents = [];

      for (const s of combinedRaw) {
        const id = normalizeId(s.studentId ?? s.id ?? s._id);
        const admNo = String(s.admissionNo ?? s.admissionNumber ?? s.AdmissionNo ?? "").trim();
        const sName = String(s.studentName ?? s.fullName ?? s.name ?? "Student").trim();
        const dedupKey = id || admNo || sName.toLowerCase();
        if (!dedupKey || seenIds.has(dedupKey)) continue;
        seenIds.add(dedupKey);

        const adm = admissionsByStudentId.get(id) || admissionsByNumber.get(admNo) || admissionsByName.get(sName.toLowerCase()) || {};

        const groupId = normalizeId(s.groupId ?? s.GroupId ?? s.group?.id ?? s.courseGroupId ?? adm.groupId ?? adm.GroupId);
        const groupName = s.groupName ?? s.GroupName ?? s.group?.name ?? adm.groupName ?? adm.group ?? "";
        const programId = normalizeId(s.programId ?? s.ProgramId ?? s.programmeId ?? s.ProgrammeId ?? s.program?.id ?? s.programme?.id ?? adm.programId ?? adm.ProgramId ?? adm.programmeId);
        const programName = s.programName ?? s.ProgramName ?? s.programmeName ?? s.programme?.name ?? s.program?.name ?? adm.programName ?? adm.programme ?? "";
        const academicLevelId = normalizeId(s.academicLevelId ?? s.AcademicLevelId ?? s.levelId ?? s.LevelId ?? s.academicLevel?.id ?? adm.academicLevelId ?? adm.AcademicLevelId);
        const academicYearId = normalizeId(s.academicYearId ?? s.AcademicYearId ?? adm.academicYearId ?? adm.AcademicYearId);
        const status = s.status ?? s.studentStatus ?? s.Status ?? adm.status ?? "Active";

        const rawCampus = s.campusId ?? s.CampusId ?? s.campus?.id ?? s.campus?.campusId ?? adm.campusId ?? adm.CampusId;
        const sCampusId = normalizeId(rawCampus);

        const admissionDate = s.admissionDate || s.dateOfAdmission || adm.admissionDate || adm.AdmissionDate || s.allocatedDate || null;

        normalizedStudents.push({
          id: id || admNo || `student-${dedupKey}`,
          studentId: id || admNo,
          campusId: sCampusId,
          name: sName,
          admissionNo: admNo,
          rollNo: s.rollNo ?? s.rollNumber ?? adm.rollNo ?? adm.rollNumber ?? "",
          academicLevelId,
          academicYearId,
          groupId,
          groupName,
          programId,
          programName,
          status,
          admissionDate: admissionDate ? String(admissionDate).slice(0, 10) : null,
          isActive: s.isActive !== false && normalizeStatus(status) !== "INACTIVE" && normalizeStatus(status) !== "SUSPENDED",
        });
      }

      setStudents(normalizedStudents);
      return normalizedStudents;
    } catch (e) {
      console.warn("fetchStudentsList error:", e);
      return [];
    }
  }, [effectiveCampusId, selectedBoardId, selectedAcademicYearId]);

  // Robust Room & Exam Hall Fetching via GET /api/v1/rooms
  const fetchRoomsList = useCallback(async (filters = {}, signal, targetCampusId = effectiveCampusId) => {
    const requestVersion = ++roomFetchVersionRef.current;
    try {
      const params = {};
      if (targetCampusId) params.campusId = targetCampusId;
      if (filters?.building) params.Building = filters.building;
      if (filters?.blockName || filters?.block) params.BlockName = filters.blockName || filters.block;
      if (filters?.floor) params.Floor = filters.floor;
      if (filters?.roomType) params.RoomType = filters.roomType;
      if (filters?.status) params.Status = filters.status;
      if (filters?.isActive !== undefined) params.IsActive = filters.isActive;
      if (filters?.search || filters?.searchTerm) params.SearchTerm = filters.search || filters.searchTerm;

      let response;
      try {
        response = await apiClient.get("/api/v1/rooms", {
          signal,
          params: Object.keys(params).length ? params : undefined,
        });
      } catch {
        if (signal?.aborted) return [];
        response = await apiClient.get("/api/v1/rooms/active", {
          signal,
          params: Object.keys(params).length ? params : undefined,
        });
      }

      if (signal?.aborted) return [];
      let rawRoomsList = unwrap(response);
      if (!rawRoomsList.length) {
        try {
          response = await apiClient.get("/api/v1/rooms/active", {
            signal,
            params: Object.keys(params).length ? params : undefined,
          });
          if (signal?.aborted) return [];
          rawRoomsList = unwrap(response);
        } catch {
          // Keep the primary endpoint's empty result when the active alias is unavailable.
        }
      }
      const seenKeys = new Set();
      const normalizedRooms = [];

      for (const r of rawRoomsList) {
        if (!r) continue;
        const id = normalizeId(r.roomId ?? r.RoomId ?? r.id ?? r.Id ?? r._id);
        const roomNo = String(r.roomNumber ?? r.RoomNumber ?? r.roomCode ?? r.RoomCode ?? r.roomNo ?? r.RoomNo ?? "").trim();
        const rawRoomCampusId = r.campusId ?? r.CampusId ?? r.campus?.id ?? r.campus?.campusId;
        const rCampusId = normalizeId(rawRoomCampusId ?? targetCampusId);
        if (targetCampusId && rawRoomCampusId && rCampusId !== normalizeId(targetCampusId)) continue;
        const dedupKey = id || roomNo.toLowerCase();
        if (!dedupKey || seenKeys.has(dedupKey)) continue;
        seenKeys.add(dedupKey);

        const rawName = String(r.roomName ?? r.RoomName ?? r.name ?? r.Name ?? "").trim();
        const roomName = rawName || (roomNo ? `Room ${roomNo}` : `Room ${id}`);
        const roomType = String(r.roomType ?? r.RoomType ?? r.type ?? r.Type ?? r.room_type ?? "Classroom").trim();
        const capacity = Number(r.capacity ?? r.Capacity ?? r.roomCapacity ?? r.maxCapacity ?? 0) || 0;
        const blockName = String(r.blockName ?? r.BlockName ?? r.buildingName ?? r.BuildingName ?? r.building ?? r.Building ?? r.block ?? r.Block ?? "").trim();
        const floor = String(r.floor ?? r.Floor ?? "").trim();

        const rawIsActive = r.isActive ?? r.IsActive;
        const rawStatus = r.status ?? r.Status;
        const isAct =
          rawIsActive === true ||
          String(rawIsActive) === "1" ||
          String(rawIsActive).toLowerCase() === "true" ||
          String(rawStatus || "").toLowerCase() === "active" ||
          String(rawStatus || "").toLowerCase() === "enabled" ||
          (rawIsActive == null && rawStatus == null);

        const status = isAct ? "Active" : "Inactive";

        normalizedRooms.push({
          id: id || `room-${dedupKey}`,
          roomId: id,
          campusId: rCampusId,
          name: roomName,
          roomName,
          roomNumber: roomNo || roomName,
          roomCode: String(r.roomCode ?? r.RoomCode ?? "").trim(),
          capacity: capacity || 40,
          roomType: roomType || "Classroom",
          type: roomType || "Classroom",
          blockName,
          block: blockName,
          building: blockName,
          buildingName: blockName,
          floor,
          levelId: r.levelId || r.LevelId ? normalizeId(r.levelId ?? r.LevelId) : "ALL",
          status,
          isActive: isAct,
        });
      }

      if (requestVersion === roomFetchVersionRef.current) setRooms(normalizedRooms);
      return normalizedRooms;
    } catch (e) {
      if (signal?.aborted) return [];
      console.warn("fetchRoomsList encountered an issue:", e);
      return [];
    }
  }, [effectiveCampusId]);

    useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (!selectedBoardId) {
      setGroupsReady(true);
      return;
    }
    setGroupsLoading(true);

    const loadMainGroups = async () => {
      try {
        let rows = [];
        try {
          const res = await apiClient.get(`/api/v1/groups/board/${encodeURIComponent(selectedBoardId)}`, {
            params: {
              isActive: true,
            },
            signal: controller.signal,
          });
          const raw = unwrap(res);
          if (Array.isArray(raw) && raw.length > 0) rows = raw;
        } catch {
          // fallback to /api/v1/groups
        }

        if (!rows.length) {
          try {
            const res = await apiClient.get("/api/v1/groups", {
              params: { boardId: selectedBoardId, isActive: true },
              signal: controller.signal,
            });
            const raw = unwrap(res);
            if (Array.isArray(raw) && raw.length > 0) rows = raw;
          } catch {
            // fallback
          }
        }

        if (!active) return;

        const loadedGroups = rows.map((group) => {
          const gid = normalizeId(group.groupId ?? group.id);
          const name = group.groupName ?? group.name ?? `Group ${gid}`;
          const code = group.groupCode ?? group.code ?? name;
          const progs = ensureArray(group.programs).map((program) => ({
            ...program,
            id: normalizeId(program.programId ?? program.id),
            name: program.programName ?? program.name ?? "",
            code: program.programCode ?? program.code ?? program.programName ?? "",
            candidateStrength: Number(program.candidateStrength ?? program.strength ?? program.capacity) || 0,
            capacity: Number(program.capacity ?? program.candidateStrength) || 0,
            objectivePatternCodes: program.objectivePatternCodes || [],
            groupId: gid,
            isActive: program.isActive !== false,
          }));
          return {
            ...group,
            id: gid,
            groupId: gid,
            name,
            groupName: name,
            code,
            groupCode: code,
            boardId: normalizeId(group.boardId),
            programs: progs,
            isActive: group.isActive !== false,
          };
        }).filter((g) => g.id);

        setGroups(loadedGroups);
        setGroupsReady(true);
        setPrograms((current) => [...new Map([...current, ...loadedGroups.flatMap((group) => group.programs)].map((program) => [program.groupId + "_" + program.id, program])).values()]);
        setFilters((current) => current.groupId && !loadedGroups.some((group) => group.id === normalizeId(current.groupId))
          ? { ...current, groupId: "", programId: "" } : current);
      } catch (error) {
        if (active) showToast(getApiErrorMessage(error) || "Unable to load groups.", "error");
      } finally {
        if (active) setGroupsLoading(false);
      }
    };

    loadMainGroups();
    return () => { active = false; controller.abort(); };
  }, [selectedBoardId, selectedAcademicYearId, effectiveCampusId, showToast]);

  const filterGroups = useMemo(() => groups.filter((group) => !filters.levelId || normalizeId(group.academicLevelId) === normalizeId(filters.levelId)), [groups, filters.levelId]);
  useEffect(() => {
    if (!groupsReady) return;
    setFilters((current) => current.groupId && !filterGroups.some((group) => group.id === normalizeId(current.groupId))
      ? { ...current, groupId: "", programId: "" } : current);
  }, [groupsReady, filterGroups]);

  // 1. Initial Mount: Active Boards, Patterns, Exam Types, Rooms, Faculty, Academic Levels, Groups, Students
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    const { signal } = controller;
    const fetchInitialMasterData = async () => {
      try {
        const [boardsRes, yearsRes, patternsRes, typesRes, facultyRes, levelsRes, groupsRes, subjectsRes, programsRes, campusesRes] =
          await Promise.allSettled([
            apiClient.get("/api/v1/boards/active", { signal }).catch((error) => {
              if (signal.aborted) throw error;
              return apiClient.get("/api/v1/boards", { signal });
            }),
            apiClient.get("/api/v1/academic-years", {
              signal,
              params: {
                ...(effectiveCampusId ? { campusId: effectiveCampusId, CampusId: effectiveCampusId } : {}),
                ...(selectedBoardId ? { boardId: selectedBoardId, BoardId: selectedBoardId } : {}),
                isActive: true,
              },
            }).catch(() => null),
            apiClient.get("/api/v1/examinations/patterns", { signal }),
            apiClient.get("/api/v1/examinations/types", { signal }),
            apiClient.get("/api/v1/staff/dropdown", { signal, params: { staffType: "Teaching" } }).catch(() => apiClient.get("/api/v1/staff", { signal, params: { staffType: "Teaching", pageSize: 1000 } })),
            apiClient.get("/api/v1/academic-levels", { signal }),
            apiClient.get("/api/v1/groups", { signal }).catch((err) => {
              if (signal?.aborted) throw err;
              return apiClient.get("/api/v1/groups/dropdown", { signal }).catch(() => null);
            }),
            apiClient.get("/api/v1/subjects", { signal }).catch(() => null),
            apiClient.get("/api/v1/programs", { signal }),
            apiClient.get("/api/v1/campuses", { signal, params: { isActive: true } }).catch(() => null),
          ]);

        if (!isMounted) return;

        // Independent enrichment must not delay publishing master data.
        void fetchStudentsList(signal);

        if (campusesRes?.status === "fulfilled" && campusesRes.value) {
          const rawCampuses = unwrap(campusesRes.value);
          const loadedCampuses = rawCampuses.map((c) => ({
            ...c,
            id: normalizeId(c.campusId ?? c.id),
            campusId: normalizeId(c.campusId ?? c.id),
            name: c.campusName ?? c.name,
            isActive: c.isActive !== false,
          })).filter((c) => c.id && c.isActive);
          if (loadedCampuses.length > 0) {
            setCampusesList(loadedCampuses);
          }
        }

        if (boardsRes.status === "fulfilled") {
          const rawBoards = unwrap(boardsRes.value);
          const isGuaranteedActive = Boolean(boardsRes.value?.config?.url?.includes("/active"));
          const activeBoards = rawBoards
            .filter((b) => isEntityActive(b, isGuaranteedActive))
            .map((b) => ({
              id: normalizeId(b.boardId ?? b.id),
              name: b.boardName ?? b.name,
              code: b.boardCode ?? b.code ?? "",
              status: b.status,
              isActive: true,
            }));
          setBoards(activeBoards);
        }

        if (yearsRes?.status === "fulfilled" && yearsRes.value) {
          const rawYears = unwrap(yearsRes.value);
          const mappedYears = rawYears
            .map((y) => ({
              id: normalizeId(y.academicYearId ?? y.id ?? y.AcademicYearId),
              name: y.academicYearName ?? y.yearName ?? y.name ?? y.AcademicYearName,
              code: y.code ?? y.academicYearName ?? y.name ?? y.AcademicYearName,
              boardId: normalizeId(y.boardId ?? y.BoardId),
              campusId: normalizeId(y.campusId ?? y.CampusId),
              isActive: y.isActive !== false,
            }))
            .filter((y) => y.name);
          if (mappedYears.length > 0) {
            setAcademicYears(mappedYears);
          }
        }

        if (patternsRes.status === "fulfilled") {
          setMasterPatterns(unwrap(patternsRes.value));
        }

        if (typesRes.status === "fulfilled") {
          setExamTypes(unwrap(typesRes.value));
        }

        if (facultyRes.status === "fulfilled") {
          const rawFaculty = unwrap(facultyRes.value);
          setFaculty(
            rawFaculty
              .map((f) => {
                const resolvedName = f.fullName || f.name || `${f.firstName || ""} ${f.lastName || ""}`.trim();
                return {
                  id: normalizeId(f.facultyId ?? f.staffId ?? f.id),
                  name: resolvedName,
                  fullName: f.fullName || resolvedName,
                  firstName: f.firstName || "",
                  lastName: f.lastName || "",
                  designation: f.designation || "Teaching Faculty",
                  isActive: f.isActive !== false && normalizeStatus(f.status) !== "INACTIVE" && (!f.staffType || normalizeStatus(f.staffType) === "TEACHING"),
                  subjectsTaught: (f.subjectsTaught || f.subjectIds || f.staffSubjectAllocations || []).map((s) => normalizeId(s.subjectId ?? s)),
                };
              })
              .filter((f) => f.isActive),
          );
        }


        if (levelsRes.status === "fulfilled") {
          const rawLevels = unwrap(levelsRes.value);
          setAcademicLevels(
            rawLevels.map((l) => ({
              id: normalizeId(l.academicLevelId ?? l.id),
              name: l.academicLevelName ?? l.levelName ?? l.name,
              code: l.levelCode ?? l.code ?? "",
              boardId: normalizeId(l.boardId),
            })),
          );
        }

        if (groupsRes.status === "fulfilled" && groupsRes.value) {
          const rawGroups = ensureArray(unwrap(groupsRes.value));
          const mappedGroups = rawGroups.map((g) => {
            const gid = normalizeId(g.groupId ?? g.id);
            const progs = ensureArray(g.programs).map((p) => ({
              id: normalizeId(p.programId ?? p.id),
              name: p.programName ?? p.name,
              code: p.programCode ?? p.code ?? "",
              groupId: gid,
              candidateStrength: Number(p.candidateStrength ?? p.strength ?? p.capacity) || 0,
              capacity: Number(p.capacity ?? p.candidateStrength) || 0,
              isActive: p.isActive !== false,
              objectivePatternCodes: p.objectivePatternCodes || [],
            }));
            return {
              id: gid,
              name: g.groupName ?? g.name,
              code: g.groupCode ?? g.code ?? "",
              boardId: normalizeId(g.boardId),
              programs: progs,
              isActive: g.isActive !== false,
            };
          });
          setGroups(mappedGroups);

          const extractedPrograms = mappedGroups.flatMap((g) => g.programs || []);
          if (extractedPrograms.length > 0) {
            setPrograms(extractedPrograms);
          }
        }

        try {
            if (programsRes.status === "rejected") throw programsRes.reason;
            const progsRes = programsRes.value;
            const rawProgs = unwrap(progsRes);
            if (Array.isArray(rawProgs) && rawProgs.length > 0) {
              setPrograms((prev) => {
                const map = new Map(prev.map((p) => [`${p.groupId}_${p.id}`, p]));
                rawProgs.forEach((rp) => {
                  const rId = normalizeId(rp.programId ?? rp.id);
                  const rGid = normalizeId(rp.groupId);
                  if (rGid) {
                    map.set(`${rGid}_${rId}`, {
                      id: rId,
                      name: rp.programName ?? rp.name,
                      code: rp.programCode ?? rp.code ?? "",
                      groupId: rGid,
                      candidateStrength: Number(rp.candidateStrength ?? rp.strength ?? rp.capacity) || 0,
                      capacity: Number(rp.capacity ?? rp.candidateStrength) || 0,
                      isActive: rp.isActive !== false,
                      objectivePatternCodes: rp.objectivePatternCodes || [],
                    });
                  } else {
                    // Enrich existing programs across groups without wiping out their groupId
                    Array.from(map.values()).forEach((p) => {
                      if (p.id === rId) {
                        if (rp.programName && !p.name) p.name = rp.programName;
                        if (rp.programCode && !p.code) p.code = rp.programCode;
                      }
                    });
                  }
                });
                return Array.from(map.values());
              });
            }
          } catch (error) { if (isMounted) showToast(getApiErrorMessage(error) || "Failed to load programs.", "error"); }

        if (subjectsRes?.status === "fulfilled" && subjectsRes.value) {
          const rawSubjects = unwrap(subjectsRes.value);
          setEligibleSubjects(
            ensureArray(rawSubjects).map((s) => ({
              id: normalizeId(s.subjectId ?? s.id),
              name: s.subjectName ?? s.name,
              code: s.subjectCode ?? s.code ?? "",
              academicLevelIds: ensureArray(s.academicLevelIds || (s.academicLevelId ? [s.academicLevelId] : [])).map(normalizeId),
              groupIds: ensureArray(s.groupIds || (s.groupId ? [s.groupId] : [])).map(normalizeId),
              programIds: ensureArray(s.programIds || (s.programId ? [s.programId] : [])).map(normalizeId),
              facultyIds: ensureArray(s.facultyIds || (s.facultyId ? [s.facultyId] : [])).map(normalizeId),
              isActive: s.isActive !== false,
            })),
          );
        }
      } catch (err) {
        if (isMounted) showToast("Failed to load initial master data.", "error");
      }
    };

    fetchInitialMasterData();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [showToast, fetchStudentsList, effectiveCampusId, selectedBoardId]);

  // Reactive refresh when navbar campus, board or year changes
  useEffect(() => {
    const campusKey = normalizeId(effectiveCampusId);
    const boardKey = normalizeId(selectedBoardId);
    const yearKey = normalizeId(selectedAcademicYearId);

    if (
      prevFetchParamsRef.current.campusId === campusKey &&
      prevFetchParamsRef.current.boardId === boardKey &&
      prevFetchParamsRef.current.yearId === yearKey
    ) {
      return;
    }
    prevFetchParamsRef.current = { campusId: campusKey, boardId: boardKey, yearId: yearKey };
    fetchedScheduleExamIdsRef.current.clear();

    setExamIdState("");
    setDetailState(null);
    setEditingExamState(null);
    loadExaminations(false, effectiveCampusId, selectedBoardId, selectedAcademicYearId);
    fetchRoomsList({ campusId: effectiveCampusId }, undefined, effectiveCampusId);
  }, [effectiveCampusId, selectedBoardId, selectedAcademicYearId, loadExaminations, fetchRoomsList]);

  // Lazy-load active exam schedules for collision detection when Exam Schedule tab is active
  useEffect(() => {
    if (activeTab === "schedule" && exams.length > 0) {
      loadActiveExamSchedules(effectiveCampusId, exams);
    }
  }, [activeTab, effectiveCampusId, exams, loadActiveExamSchedules]);

  const query = search.trim().toLowerCase();

  const list = exams.filter((exam) => {
    // 1. Campus isolation
    if (effectiveCampusId) {
      const examCampId = normalizeId(exam.campusId);
      if (examCampId) {
        if (examCampId !== normalizeId(effectiveCampusId)) return false;
      } else if (campusAffiliatedBoardIds.length > 0 && exam.boardId) {
        if (!campusAffiliatedBoardIds.includes(normalizeId(exam.boardId))) {
          return false;
        }
      }
    }

    // 2. Board isolation
    if (selectedBoardId && exam.boardId) {
      const hasBoardMatches = exams.some((e) => e.boardId && normalizeId(e.boardId) === normalizeId(selectedBoardId));
      if (hasBoardMatches && normalizeId(exam.boardId) !== normalizeId(selectedBoardId)) return false;
    }

    // 3. Academic Year isolation
    if (selectedAcademicYearId) {
      const selYearId = normalizeId(selectedAcademicYearId);
      const selYearName = String(selectedAcademicYear?.name || selectedAcademicYear?.code || "").trim().toLowerCase();
      const hasYearMatches = exams.some((e) => {
        const yId = normalizeId(e.yearId ?? e.academicYearId);
        const yName = String(e.academicYearName || e.academicYear || "").trim().toLowerCase();
        return (yId && yId === selYearId) || (selYearName && yName && (yName === selYearName || yName.includes(selYearName) || selYearName.includes(yName)));
      });

      if (hasYearMatches) {
        const examYearId = normalizeId(exam.yearId ?? exam.academicYearId);
        const examYearName = String(exam.academicYearName || exam.academicYear || "").trim().toLowerCase();
        const idMatches = examYearId && examYearId === selYearId;
        const nameMatches = selYearName && examYearName && (examYearName === selYearName || examYearName.includes(selYearName) || selYearName.includes(examYearName));
        if (examYearId && !idMatches && !nameMatches) {
          return false;
        }
      }
    }

    if (filters.groupId) {
      const gNorm = normalizeId(filters.groupId);
      const eGids = (exam.groupIds || [exam.groupId]).map(normalizeId).filter(Boolean);
      const targetGroupName = String(nameOf(groups, filters.groupId)).trim().toLowerCase();
      const examGroupName = String(exam.groupName || getGroupNames(exam, groups) || "").trim().toLowerCase();
      const groupMatches = eGids.includes(gNorm) || (targetGroupName && examGroupName && (examGroupName.includes(targetGroupName) || targetGroupName.includes(examGroupName)));
      if (!groupMatches) return false;
    }
    if (filters.programId) {
      const pIds = (exam.programIds || (exam.programId ? [exam.programId] : [])).map(normalizeId).filter(Boolean);
      if (pIds.length > 0 && !pIds.includes(filters.programId)) return false;
    }
    if (filters.levelId) {
      const examLevelIds = ensureArray(exam.levelIds || exam.academicLevelIds || [exam.levelId || exam.academicLevelId]).filter(Boolean).map(normalizeId);
      const targetLevelName = String(nameOf(academicLevels, filters.levelId)).trim().toLowerCase();
      const examLevelNames = String(exam.academicLevelName || exam.academicLevel || getLevelNames(exam, academicLevels)).toLowerCase();
      const normFilterLevel = normalizeId(filters.levelId);
      const idMatches = examLevelIds.includes(normFilterLevel);
      const nameMatches = targetLevelName && examLevelNames && (examLevelNames.includes(targetLevelName) || targetLevelName.includes(examLevelNames));
      const year1Match = normFilterLevel === "1" && (examLevelNames.includes("1st") || String(exam.name).toLowerCase().includes("1st") || String(exam.code).toLowerCase().includes("y1"));
      const year2Match = normFilterLevel === "2" && (examLevelNames.includes("2nd") || String(exam.name).toLowerCase().includes("2nd") || String(exam.code).toLowerCase().includes("y2"));
      if (examLevelIds.length > 0 && !idMatches && !nameMatches && !year1Match && !year2Match) return false;
    }

    if (query) {
      const matchesSearch = [
        exam.code,
        exam.name,
        codeOf(boards, exam.boardId),
        getGroupNames(exam, groups),
        getLevelNames(exam, academicLevels),
        exam.examCategory,
        exam.examPattern,
        exam.status,
      ].some((val) => String(val || "").toLowerCase().includes(query));
      if (!matchesSearch) return false;
    }

    return true;
  });

  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const shownExams = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const rangeStart = list.length ? (page - 1) * PAGE_SIZE + 1 : 0;
  const rangeEnd = Math.min(page * PAGE_SIZE, list.length);

  const initialLevelFilterCheckedRef = useRef(false);
  useEffect(() => {
    if (exams.length > 0 && !initialLevelFilterCheckedRef.current) {
      initialLevelFilterCheckedRef.current = true;
      if (filters.levelId) {
        const normFilterLevel = normalizeId(filters.levelId);
        const matchingExamsCount = exams.filter((e) => {
          const ids = ensureArray(e.levelIds || e.academicLevelIds || [e.levelId || e.academicLevelId]).filter(Boolean).map(normalizeId);
          return ids.includes(normFilterLevel);
        }).length;
        if (matchingExamsCount === 0) {
          setFilters((prev) => ({ ...prev, levelId: "" }));
        }
      }
    }
  }, [exams, filters.levelId]);

  useEffect(() => setPage(1), [filters, search]);

  const changeFilter = (n, v) => {
    setFilters((x) => ({
      ...x,
      [n]: v,
      ...(n === "groupId" ? { programId: "" } : {}),
    }));
  };

  const handleOpenDetails = async (exam, restoring = false) => {
    if (!restoring) { navigateExamAction("view", exam); return; }
    const routeKey = restorationRef.current;
    try {
      const response = await apiClient.get("/api/v1/examinations/" + exam.id + "/schedules");
      const fallbackGid = exam.groupIds?.[0] || exam.groupId || groups[0]?.id;
      const entries = unwrap(response).map((entry) => ({
        ...normalizeScheduleRecord(entry, fallbackGid, exam, groups, eligibleSubjects, rooms, faculty, programs, students),
        examId: exam.id,
      }));
      if (restorationRef.current !== routeKey) return;
      setSchedules((previous) => [...previous.filter((entry) => entry.examId !== exam.id), ...entries]);
      if (restorationRef.current === routeKey) setDetailState({ exam, schedules: entries });
    } catch (error) {
      showToast(getApiErrorMessage(error) || "Failed to load examination details.", "error");
    }
  };

  const currentExam = exams.find((e) => normalizeId(e.id ?? e.examinationId ?? e.examId) === normalizeId(examId));

  useEffect(() => {
    if (!currentExam?.needsSubjectSelection || !isRegularExamination(currentExam)) return;
    const controller = new AbortController();
    const selectedId = currentExam.id;
    apiClient.get(`/api/v1/examinations/${selectedId}/eligible-subjects`, {
      signal: controller.signal,
    }).then((response) => {
      if (controller.signal.aborted) return;
      const subjectIds = [...new Set(unwrap(response)
        .map((subject) => normalizeId(subject.subjectId ?? subject.id))
        .filter(Boolean))];
      setExams((prev) => prev.map((item) => item.id === selectedId
        ? { ...item, selectedSubjectIds: subjectIds, needsSubjectSelection: false }
        : item));
    }).catch((error) => {
      if (!controller.signal.aborted) {
        showToast(getApiErrorMessage(error) || "Failed to load examination subjects.", "error");
      }
    });
    return () => controller.abort();
  }, [currentExam, showToast]);

  // Preserves all draft schedules when navigating back to Examinations list
  const handleBackFromSchedule = () => {
    setExamId("");
    setSearch("");
    setFilters({ groupId: "", programId: "", levelId: "" });
    setPage(1);
    setActiveTab("exams");
    setEditing(null);
    setErrors({});
  };

  const handleExportExaminationList = () => {
    printSchedule();
  };

  const printSchedule = async (targetExam = null, restoring = false) => {
    if (!restoring) { navigateExamAction("preview", targetExam); return; }
    const previewRouteKey = restorationRef.current;
    let targetExams = [];
    if (targetExam) {
      targetExams = [targetExam];
    } else {
      const activeInList = (list.length > 0 ? list : exams).filter(
        (item) => normalizeStatus(item.status) !== "CANCELLED"
      );
      const scheduledInList = activeInList.filter(
        (item) => normalizeStatus(item.status) === "SCHEDULED"
      );
      targetExams = scheduledInList.length > 0 ? scheduledInList : activeInList;
    }

    if (!targetExams.length) {
      showToast("No examinations are available to export.", "warning");
      return;
    }

    // Open preview modal styled like reference template with Download Excel and Download PDF buttons
    setGlobalPreviewModal({
      targetExams,
      schedules: [],
      loading: true,
    });

    try {
      const results = await Promise.all(
        targetExams.map(async (e) => {
          if (Array.isArray(e.schedules) && e.schedules.length > 0) {
            return e.schedules.map((entry) => ({
              ...normalizeScheduleRecord(
                entry,
                e.groupIds?.[0] || e.groupId || groups[0]?.id,
                e,
                groups,
                eligibleSubjects,
                rooms,
                faculty,
                programs,
                students
              ),
              examId: e.id,
              examinationId: e.id,
              examCode: e.code,
              examName: e.name,
              examCategory: e.examCategory,
              startDate: e.startDate,
              endDate: e.endDate,
              programId: entry.programId || e.programIds?.[0] || e.programId,
              programName: entry.programName || e.programName || resolveProgramText(entry, e, programs),
              groupId: entry.groupId || e.groupIds?.[0] || e.groupId,
              groupName: entry.groupName || e.groupName || resolveGroupText(entry, e, groups),
            }));
          }
          const inState = schedules.filter(
            (s) => normalizeId(s.examId ?? s.examinationId) === normalizeId(e.id)
          );
          if (inState.length > 0) {
            return inState;
          }
          try {
            let schedRes;
            try {
              schedRes = await apiClient.get(`/api/v1/examinations/${e.id}/schedules`, {
                params: effectiveCampusId ? { campusId: effectiveCampusId } : {},
                headers: effectiveCampusId ? { "X-Campus-Id": String(effectiveCampusId) } : {},
              });
            } catch {
              schedRes = await apiClient.get(`/api/v1/examinations/${e.id}/schedules`);
            }
            return unwrap(schedRes).map((entry) => ({
              ...normalizeScheduleRecord(
                entry,
                e.groupIds?.[0] || e.groupId || groups[0]?.id,
                e,
                groups,
                eligibleSubjects,
                rooms,
                faculty,
                programs,
                students
              ),
              examId: e.id,
              examinationId: e.id,
              examCode: e.code,
              examName: e.name,
              examCategory: e.examCategory,
              startDate: e.startDate,
              endDate: e.endDate,
              programId: entry.programId || e.programIds?.[0] || e.programId,
              programName: entry.programName || e.programName || resolveProgramText(entry, e, programs),
              groupId: entry.groupId || e.groupIds?.[0] || e.groupId,
              groupName: entry.groupName || e.groupName || resolveGroupText(entry, e, groups),
            }));
          } catch {
            return [];
          }
        })
      );

      if (restorationRef.current !== previewRouteKey) return;
      const currentSchedules = results.flat();

      if (currentSchedules.length > 0) {
        setSchedules((prev) => [
          ...prev.filter(
            (entry) =>
              !targetExams.some(
                (te) => normalizeId(te.id) === normalizeId(entry.examId ?? entry.examinationId)
              )
          ),
          ...currentSchedules,
        ]);
      }

      setGlobalPreviewModal({
        targetExams,
        schedules: currentSchedules,
        loading: false,
      });
    } catch (err) {
      if (restorationRef.current !== previewRouteKey) return;
      setGlobalPreviewModal(null);
      showToast(getApiErrorMessage(err) || "Failed to load examination schedules.", "error");
    }
  };

  // Create or Update Examination API call
  const handleSaveExamRecord = async (newRecord, proceedToSchedule = false) => {
    if (mutationRef.current) return;
    mutationRef.current = true;
    try {
      if (editingExamId) {
        try {
          const original = newRecord._original || exams.find((exam) => normalizeId(exam.id) === normalizeId(editingExamId));
          if (!original || !["DRAFT", "SCHEDULED"].includes(normalizeStatus(original.status))) throw new Error("This examination is read-only.");
          if (newRecord.boardId && original.boardId && normalizeId(newRecord.boardId) !== normalizeId(original.boardId)) {
            throw new Error("Board cannot be changed when editing.");
          }
          const newYear = normalizeId(newRecord.yearId || newRecord.academicYearId);
          const origYear = normalizeId(original.yearId || original.academicYearId);
          if (newYear && origYear && newYear !== origYear) {
            throw new Error("Academic Year cannot be changed when editing.");
          }

          // 1. Detect if examination period (startDate / endDate) changed
          const origStart = canonicalDate(original.startDate);
          const newStart = canonicalDate(newRecord.startDate);
          const origEnd = canonicalDate(original.endDate);
          const newEnd = canonicalDate(newRecord.endDate);
          const periodChanged = Boolean(
            (origStart && newStart && origStart !== newStart) ||
            (origEnd && newEnd && origEnd !== newEnd)
          );

          // 2. Detect if new eligible subjects were added
          const origSubs = new Set(ensureArray(original.selectedSubjectIds).map(normalizeId).filter(Boolean));
          const newSubs = ensureArray(newRecord.selectedSubjectIds).map(normalizeId).filter(Boolean);
          const newlyAddedSubjects = newSubs.filter((id) => !origSubs.has(id));
          const subjectsAdded = newlyAddedSubjects.length > 0;

          // Rescheduling is required ONLY when period changes OR new subjects are added
          const needsRescheduling = periodChanged || subjectsAdded;

          const targetLevelId = Number(newRecord.levelIds?.[0] || newRecord.levelId) || undefined;
          const targetGroupId = Number(newRecord.groupIds?.[0] || newRecord.groupId) || undefined;
          const targetProgramId = (newRecord.programIds && newRecord.programIds.length === 1 && Number(newRecord.programIds[0]) > 0)
            ? Number(newRecord.programIds[0])
            : (newRecord.programId ? Number(newRecord.programId) : null);

          const sanitizedSubIds = newSubs.map(Number).filter((id) => !isNaN(id) && id > 0);

          const updatePayload = sanitizeUpdateExamDto({
            examCode: newRecord.examCode || newRecord.code || undefined,
            campusId: Number(effectiveCampusId) || 1,
            examName: (newRecord.name || newRecord.examName || "").trim(),
            boardId: Number(newRecord.boardId) || Number(original.boardId) || undefined,
            academicYearId: Number(newRecord.yearId || newRecord.academicYearId) || Number(original.academicYearId || original.yearId) || undefined,
            academicLevelIds: (newRecord.levelIds || []).map((id) => Number(id)).filter((id) => !isNaN(id) && id > 0),
            academicLevelId: targetLevelId,
            academicLevel: newRecord.academicLevelName || original.academicLevelName || undefined,
            groupIds: (newRecord.groupIds || []).map((id) => Number(id)).filter((id) => !isNaN(id) && id > 0),
            groupId: targetGroupId,
            programIds: (newRecord.programIds || []).map((id) => Number(id)).filter((id) => !isNaN(id) && id > 0),
            programId: targetProgramId,
            assessmentTypeId: Number(newRecord.assessmentTypeId) || Number(original.assessmentTypeId) || undefined,
            examType: newRecord.examType || original.examType || "Regular Exam",
            examCategory: newRecord.examCategory || original.examCategory || "Regular",
            category: newRecord.examCategory || original.examCategory || "Regular",
            customCategoryName: newRecord.customCategoryName || original.customCategoryName || undefined,
            startDate: newStart,
            endDate: newEnd,
            examPattern: newRecord.examPattern || original.examPattern || undefined,
            examPatternId: Number(newRecord.examPatternId) || Number(original.examPatternId) || undefined,
            totalMarks: Number(newRecord.totalMarks) || Number(original.totalMarks) || undefined,
            passPercentage: Number(newRecord.passPercentage) || Number(original.passPercentage) || undefined,
            description: newRecord.description !== undefined ? newRecord.description : (original.description || ""),
            status: original.status || newRecord.status || "DRAFT",
            scheduleMode: newRecord.scheduleMode || original.scheduleMode || (newRecord.examCategory === "Objective" ? "PATTERN_WISE" : "SUBJECT_WISE"),
            selectedSubjectIds: sanitizedSubIds,
            allocatedSubjectIds: sanitizedSubIds,
          });

          // Call PUT /api/v1/examinations/{editingExamId}
          const putRes = await apiClient.put(`/api/v1/examinations/${editingExamId}`, updatePayload);
          const putData = putRes?.data?.data ?? putRes?.data;

          // Update local state immediately with normalized entity
          const updatedNormalized = normalizeExamRecord({
            ...original,
            ...(putData && typeof putData === "object" ? putData : {}),
            name: updatePayload.examName,
            startDate: updatePayload.startDate,
            endDate: updatePayload.endDate,
            description: updatePayload.description,
            selectedSubjectIds: sanitizedSubIds,
            status: putData?.status ? normalizeStatus(putData.status) : normalizeStatus(original.status),
          });

          setExams((prev) => prev.map((exam) => normalizeId(exam.id) === normalizeId(editingExamId) ? updatedNormalized : exam));

          // Reload examinations from backend
          await loadExaminations(true, effectiveCampusId, selectedBoardId, selectedAcademicYearId);

          if (needsRescheduling) {
            // Part B: Direct user to schedule workflow to review/reschedule affected dates or new subjects
            await fetchSchedulesForExam(editingExamId);
            setExamId(String(editingExamId));
            setViewMode("schedule");
            setEditingExamId(null);
            if (periodChanged && subjectsAdded) {
              showToast("Examination updated. Examination period and subjects changed; please review the exam schedule.", "warning");
            } else if (periodChanged) {
              showToast("Examination updated. Examination period changed; please review and reschedule affected dates.", "warning");
            } else {
              showToast("Examination updated. New subjects added; please schedule the newly added subjects.", "info");
            }
          } else {
            // Scenario 1: Only ordinary details changed (name, description, etc.)
            setViewMode("list");
            setEditingExamId(null);
            showToast("Examination details updated successfully.", "success");
          }
        } catch (err) {
          const errMsg = getApiErrorMessage(err) || "Failed to update examination.";
          showToast(errMsg, "error");
        }
      } else {
        let resolvedExamCode = "";
        try {
          const parsedCampus = Number(effectiveCampusId);
          const targetCampus = Number.isInteger(parsedCampus) && parsedCampus > 0 ? parsedCampus : undefined;

          // Let the backend ExaminationService validate everything first and atomically allocate EXAM_CODE on commit.
          const res = await apiClient.post("/api/v1/examinations", {
            ...(targetCampus ? { campusId: targetCampus } : {}),
            examCode: "",
            code: "",
            examName: newRecord.name,
            name: newRecord.name,
            examCategory: newRecord.examCategory,
            category: newRecord.examCategory,
            examinationCategory: newRecord.examCategory,
            exam_category: newRecord.examCategory,
            categoryName: newRecord.examCategory,
            rawCategory: newRecord.rawCategory || newRecord.examCategory,
            customCategoryName: newRecord.customCategoryName,
            boardId: Number(newRecord.boardId) || newRecord.boardId,
            academicYearId: Number(newRecord.yearId || newRecord.academicYearId) || 0,
            yearId: Number(newRecord.yearId || newRecord.academicYearId) || 0,
            academicLevelIds: (newRecord.levelIds || []).map((id) => Number(id) || id),
            groupIds: (newRecord.groupIds || []).map((id) => Number(id) || id),
            programIds: (newRecord.programIds || []).map((id) => Number(id) || id),
            selectedSubjectIds: (newRecord.selectedSubjectIds || []).map((id) => Number(id) || id),
            groupProgramSelections: Array.isArray(newRecord.groupProgramSelections)
              ? newRecord.groupProgramSelections.map((item) => ({
                groupId: Number(item?.groupId) || item?.groupId,
                programIds: Array.isArray(item?.programIds)
                  ? item.programIds.map((pid) => Number(pid) || pid)
                  : [],
              }))
              : [],
            examPattern: newRecord.examPattern,
            pattern: newRecord.examPattern,
            examType: newRecord.examType,
            selectedGroupPatterns: newRecord.selectedGroupPatterns,
            startDate: newRecord.startDate,
            endDate: newRecord.endDate,
            description: newRecord.description,
            status: "DRAFT",
            scheduleMode: newRecord.scheduleMode,
          });

          const createdPayload = res.data?.data || res.data || {};
          resolvedExamCode = createdPayload.examCode ?? createdPayload.code ?? "";
          const createdId = normalizeId(createdPayload.examinationId ?? createdPayload.id);
          if (!createdId || createdId === "0") throw new Error("The backend did not return an examination ID. Reload before trying again.");

          let createdRecord = null;
          try {
            const detailRes = await apiClient.get(`/api/v1/examinations/${createdId}`, {
              params: { campusId: effectiveCampusId },
            });
            const backendExam = unwrap(detailRes);
            if (backendExam && (backendExam.id || backendExam.examinationId)) {
              createdRecord = normalizeExamRecord({
                ...newRecord,
                ...backendExam,
                examCategory: newRecord.examCategory || backendExam.examCategory,
                category: newRecord.examCategory || backendExam.category,
                examPattern: newRecord.examPattern || backendExam.examPattern,
                selectedGroupPatterns: newRecord.selectedGroupPatterns || backendExam.selectedGroupPatterns,
              });
            }
          } catch {
            // Fallback to normalized payload if direct fetch unavailable
          }

          const draftRecord = createdRecord || normalizeExamRecord({
            ...newRecord,
            ...createdPayload,
            examCategory: newRecord.examCategory,
            category: newRecord.examCategory,
            examCode: resolvedExamCode || newRecord.examCode || createdPayload.examCode,
            code: resolvedExamCode || newRecord.code || createdPayload.code,
            id: createdId,
            examinationId: createdId,
            status: "DRAFT",
          });

          setExams((prev) => [draftRecord, ...prev.filter((e) => normalizeId(e.id) !== createdId)]);
          await loadExaminations(false, effectiveCampusId, selectedBoardId, selectedAcademicYearId);
          setSearch("");
          setFilters({ groupId: "", programId: "", levelId: "" });
          setPage(1);

          if (proceedToSchedule) {
            showToast("Examination created. Proceeding to scheduling.", "success");
            setExamId(String(draftRecord.id));
            setViewMode("list");
            setActiveTab("schedule");
            updateExamNavigation((next) => next.set("examId", String(draftRecord.id)));
          } else {
            showToast(
              "Examination created and saved as Draft. You can schedule it anytime from the Examinations list.",
              "success",
            );
            setViewMode("list");
            setActiveTab("exams");
          }
        } catch (err) {
          const errDetails = String(err?.response?.data?.details || err?.response?.data?.message || err?.message || "");
          const isDuplicate = errDetails.includes("UX_Examinations_ExamCode") || errDetails.toLowerCase().includes("duplicate");
          const isTimeoutOrNetwork = errDetails.toLowerCase().includes("timeout") || errDetails.toLowerCase().includes("network") || !err?.response;

          if (isDuplicate || isTimeoutOrNetwork) {
            try {
              const listRes = await apiClient.get("/api/v1/examinations", {
                params: { campusId: effectiveCampusId },
              });
              const rawList = unwrap(listRes);
              const list = Array.isArray(rawList) ? rawList : (rawList?.items || rawList?.data || []);
              const alreadyCreated = list.find((e) =>
                (resolvedExamCode && (e.examCode === resolvedExamCode || e.code === resolvedExamCode)) ||
                (e.examName && e.examName === newRecord.name && e.startDate === newRecord.startDate)
              );
              if (alreadyCreated) {
                const createdId = normalizeId(alreadyCreated.examinationId ?? alreadyCreated.id);
                const draftRecord = normalizeExamRecord(alreadyCreated);
                setExams((prev) => [draftRecord, ...prev.filter((e) => normalizeId(e.id) !== createdId)]);
                await loadExaminations(false, effectiveCampusId, selectedBoardId, selectedAcademicYearId);
                setSearch("");
                setFilters({ groupId: "", programId: "", levelId: "" });
                setPage(1);

                if (proceedToSchedule) {
                  showToast("Examination created. Proceeding to scheduling.", "success");
                  setExamId(String(draftRecord.id));
                  setViewMode("list");
                  setActiveTab("schedule");
            updateExamNavigation((next) => next.set("examId", String(draftRecord.id)));
                } else {
                  showToast(
                    "Examination created and saved as Draft. You can schedule it anytime from the Examinations list.",
                    "success",
                  );
                  setViewMode("list");
                  setActiveTab("exams");
                }
                return;
              }
            } catch (recoveryErr) {
              console.warn("Could not auto-recover examination from backend:", recoveryErr);
            }
          }

          const errMsg = getApiErrorMessage(err) || "Failed to create examination.";
          showToast(errMsg, "error");
        }
      }
    } finally { mutationRef.current = false; }
  };

  const handleScheduleExam = (targetExam) => {
    if (!targetExam) return;
    const currentCtxBoardId = normalizeId(selectedBoardId ?? (selectedBoard?.boardId ?? selectedBoard?.id));
    const currentCtxYearId = normalizeId(selectedAcademicYearId ?? (selectedAcademicYear?.academicYearId ?? selectedAcademicYear?.id));
    if (targetExam.boardId && currentCtxBoardId && normalizeId(targetExam.boardId) !== currentCtxBoardId && setSelectedBoard) {
      setSelectedBoard(targetExam.boardId);
    }
    if (targetExam.yearId && currentCtxYearId && normalizeId(targetExam.yearId) !== currentCtxYearId && setSelectedAcademicYear) {
      setSelectedAcademicYear(targetExam.yearId);
    }
    setExamId(String(targetExam.id));
    setActiveTab("schedule");
    updateExamNavigation((next) => next.set("examId", String(targetExam.id)));
    setEditing(null);
  };

  const handleEditExamScope = (targetExam) => {
    if (!targetExam) return;
    const currentCtxBoardId = normalizeId(selectedBoardId ?? (selectedBoard?.boardId ?? selectedBoard?.id));
    const currentCtxYearId = normalizeId(selectedAcademicYearId ?? (selectedAcademicYear?.academicYearId ?? selectedAcademicYear?.id));
    if (targetExam.boardId && currentCtxBoardId && normalizeId(targetExam.boardId) !== currentCtxBoardId && setSelectedBoard) {
      setSelectedBoard(targetExam.boardId);
    }
    if (targetExam.yearId && currentCtxYearId && normalizeId(targetExam.yearId) !== currentCtxYearId && setSelectedAcademicYear) {
      setSelectedAcademicYear(targetExam.yearId);
    }
    setEditingExamId(String(targetExam.id));
    setViewMode("edit");
  };

  // Delete Examination API Call
  const handleDeleteExam = async () => {
    if (!remove || deleteLoading || mutationRef.current) return;
    try {
      mutationRef.current = true;
      setDeleteLoading(true);
      await apiClient.delete(`/api/v1/examinations/${remove.id}`, {
        params: { campusId: effectiveCampusId },
      });
      setExams((prev) => {
        const next = prev.filter((item) => String(item.id) !== String(remove.id));

        return next;
      });
      setSchedules((prev) => prev.filter((item) => String(item.examId) !== String(remove.id)));
      showToast(`Examination "${remove.name || ''}" deleted successfully.`, "success");
    } catch (err) {
      const errMsg = getApiErrorMessage(err) || "Failed to delete examination.";
      showToast(errMsg, "error");
    } finally {
      mutationRef.current = false;
      setDeleteLoading(false);
      setRemove(null);
    }
  };

  const handleCancelExam = async () => {
    if (!cancelExamTarget || cancelLoading || mutationRef.current) return;
    mutationRef.current = true;
    setCancelLoading(true);
    try {
      const response = await apiClient.patch(`/api/v1/examinations/${cancelExamTarget.id}/cancel`, {}, {
        params: { campusId: effectiveCampusId },
      });
      const record = response.data?.data ?? response.data;
      const returnedStatus = record?.status || record?.examinationStatus || "CANCELLED";
      setExams((previous) => previous.map((exam) => String(exam.id) === String(cancelExamTarget.id) ? { ...exam, status: normalizeStatus(returnedStatus) } : exam));
      await loadExaminations(false, effectiveCampusId, selectedBoardId, selectedAcademicYearId);
      showToast(`Examination "${cancelExamTarget.name}" cancelled successfully.`, "success");
    } catch (error) {
      try {
        await apiClient.put(`/api/v1/examinations/${cancelExamTarget.id}`, {
          ...cancelExamTarget,
          status: "CANCELLED",
        }, {
          params: { campusId: effectiveCampusId },
        });
        setExams((previous) => previous.map((exam) => String(exam.id) === String(cancelExamTarget.id) ? { ...exam, status: "CANCELLED" } : exam));
        await loadExaminations(false, effectiveCampusId, selectedBoardId, selectedAcademicYearId);
        showToast(`Examination "${cancelExamTarget.name}" cancelled successfully.`, "success");
      } catch (_err) {
        showToast(getApiErrorMessage(error) || "Failed to cancel examination.", "error");
      }
    } finally {
      mutationRef.current = false;
      setCancelLoading(false);
      setCancelExamTarget(null);
    }
  };

  // Finalize Schedule API Call (Transitions DRAFT -> SCHEDULED)
  const handleFinalizeSchedule = async (targetExam) => {
    const examToFinalize = targetExam || currentExam || exams.find((e) => String(e.id) === String(examId));
    if (mutationRef.current || (examToFinalize && normalizeStatus(examToFinalize.status) !== "DRAFT")) return;
    if (!examToFinalize) {
      setExamId("");
      setActiveTab("exams");
      return;
    }
    try {
      mutationRef.current = true;
      // Validate persisted schedule identities before publishing.
      const examEntries = schedules.filter((s) => normalizeId(s.examId) === normalizeId(examToFinalize.id));
      if (examEntries.length === 0) {
        showToast(`Cannot finalize: "${examToFinalize.name}" has no scheduled exam sessions.`, "error");
        return;
      }

      // If eligibleSubjects is empty in parent state, derive readiness subjects from scheduled entries
      let readinessSubjects = eligibleSubjects;
      if (!readinessSubjects || !readinessSubjects.length) {
        readinessSubjects = examEntries.map((s) => ({
          id: normalizeId(s.subjectId),
          name: s.subjectName,
          code: s.subjectCode,
          groupIds: s.groupId ? [normalizeId(s.groupId)] : [],
        }));
      }

      const readiness = validateScheduleReadiness(examToFinalize, schedules, groups, readinessSubjects, rooms, faculty, programs, students);
      if (readiness.length) throw new Error(readiness.join(" "));
      if (examEntries.some((entry) => !entry.id)) throw new Error("Reload schedules before finalizing.");

      // Format payload for finalize-schedule endpoint with schema sanitization
      const formattedSchedules = examEntries.map((entry) => {
        try {
          const rawDto = formatScheduleDto(entry, examToFinalize.id, faculty, rooms, effectiveCampusId, examToFinalize, masterPatterns);
          return sanitizeCreateScheduleDto(rawDto);
        } catch {
          return null;
        }
      }).filter(Boolean);

      let finalized = false;

      // 1. Try POST /finalize-schedule with sanitized schedules payload
      try {
        await apiClient.post(`/api/v1/examinations/${examToFinalize.id}/finalize-schedule`, {
          schedules: formattedSchedules,
        }, {
          params: { campusId: effectiveCampusId },
        });
        finalized = true;
      } catch (err1) {
        console.warn("finalize-schedule with schedules failed, trying fallback:", err1?.response?.data || err1.message);
      }

      // 2. Try POST /finalize-schedule with empty object / null schedules
      if (!finalized) {
        try {
          await apiClient.post(`/api/v1/examinations/${examToFinalize.id}/finalize-schedule`, {}, {
            params: { campusId: effectiveCampusId },
          });
          finalized = true;
        } catch (err2) {
          console.warn("finalize-schedule with empty payload failed, trying publish:", err2?.response?.data || err2.message);
        }
      }

      // 3. Try PATCH /api/v1/examinations/{id}/schedules/publish
      if (!finalized) {
        try {
          const validScheduleIds = examEntries
            .map((s) => Number(s.id))
            .filter((id) => !isNaN(id) && id > 0);
          await apiClient.patch(`/api/v1/examinations/${examToFinalize.id}/schedules/publish`, {
            examinationId: Number(examToFinalize.id),
            scheduleIds: validScheduleIds.length > 0 ? validScheduleIds : null,
            notifyStudents: false,
          }, {
            params: { campusId: effectiveCampusId },
          });
          finalized = true;
        } catch (err3) {
          console.warn("schedules/publish failed, trying clean PUT update:", err3?.response?.data || err3.message);
        }
      }

      // 4. Try PUT /api/v1/examinations/{id} with sanitized UpdateExaminationRequest DTO
      if (!finalized) {
        try {
          const sanitizedExamUpdate = sanitizeUpdateExamDto({
            ...examToFinalize,
            campusId: Number(effectiveCampusId) || 1,
            status: "SCHEDULED",
          }, "SCHEDULED");
          await apiClient.put(`/api/v1/examinations/${examToFinalize.id}`, sanitizedExamUpdate);
          finalized = true;
        } catch (err4) {
          console.warn("Clean PUT update failed:", err4?.response?.data || err4.message);
          throw err4;
        }
      }

      setExams((prev) =>
        prev.map((e) =>
          normalizeId(e.id) === normalizeId(examToFinalize.id)
            ? { ...e, status: "SCHEDULED" }
            : e
        )
      );

      setExamId("");
      setActiveTab("exams");
      showToast(`Schedule finalized for "${examToFinalize.name}"! Status updated to SCHEDULED.`, "success");
      try {
        await loadExaminations(true, effectiveCampusId, selectedBoardId, selectedAcademicYearId);
      } catch (refreshError) {
        console.warn("Schedule finalized, but the examination list could not be refreshed:", refreshError);
      }
    } catch (err) {
      const errMsg = getApiErrorMessage(err) || `Failed to finalize schedule for "${examToFinalize.name}". Finalization aborted.`;
      showToast(errMsg, "error");
    } finally {
      mutationRef.current = false;
    }
  };

  // Centralized, robust schedule retrieval ensuring immediate table refresh without stale/cached state
  const fetchSchedulesForExam = useCallback(async (targetExamId, newlySavedSchedules = [], savedBackendDtos = []) => {
    if (!targetExamId) return [];
    try {
      const effId = normalizeId(targetExamId);
      fetchedScheduleExamIdsRef.current.delete(effId);
      const res = await apiClient.get(`/api/v1/examinations/${effId}/schedules`, {
        params: {
          campusId: effectiveCampusId,
          _t: Date.now(),
        },
        headers: {
          "Cache-Control": "no-cache",
          "Pragma": "no-cache",
        },
        timeout: 8000,
      });

      const raw = unwrap(res);
      const examCtx = examsRef.current?.find((e) => normalizeId(e.id) === effId) || (normalizeId(currentExam?.id) === effId ? currentExam : null);
      const fallbackGid = examCtx?.groupIds?.[0] || examCtx?.groupId || groupsRef.current?.[0]?.id;

      let recordsToNormalize = Array.isArray(raw) ? raw : [];
      if (recordsToNormalize.length === 0 && (ensureArray(savedBackendDtos).length > 0 || ensureArray(newlySavedSchedules).length > 0)) {
        recordsToNormalize = ensureArray(savedBackendDtos).length > 0 ? ensureArray(savedBackendDtos) : ensureArray(newlySavedSchedules);
      }

      const normalizedRecords = recordsToNormalize.map((entry) => {
        const norm = normalizeScheduleRecord(
          entry,
          fallbackGid,
          examCtx,
          groupsRef.current,
          eligibleSubjectsRef.current,
          roomsRef.current,
          facultyRef.current,
          programsRef.current,
          studentsRef.current
        );

        const matched = ensureArray(newlySavedSchedules).find((ns) =>
          (normalizeId(ns.subjectId) && normalizeId(ns.subjectId) === normalizeId(norm.subjectId)) ||
          (ns.patternName && ns.patternName === norm.patternName) ||
          (ns.date && norm.date && canonicalDate(ns.date) === canonicalDate(norm.date) && normalizeId(ns.groupId) === normalizeId(norm.groupId))
        );

        if (matched) {
          if (matched.groupId) {
            norm.groupId = normalizeId(matched.groupId);
          }
          if (ensureArray(matched.hallAssignments).length > 0) {
            const clientTotal = ensureArray(matched.hallAssignments).reduce((sum, h) => sum + (Number(h.candidateCount) || 0), 0);
            if (clientTotal > 0) {
              norm.hallAssignments = matched.hallAssignments;
              norm.candidateCount = clientTotal;
              if (matched.roomName && matched.roomName !== "—") norm.roomName = matched.roomName;
              if (matched.invigilatorName && matched.invigilatorName !== "—") norm.invigilatorName = matched.invigilatorName;
            }
          }
          if (matched.patternName && !norm.patternName) {
            norm.patternName = matched.patternName;
          }
          if (Array.isArray(matched.includedSubjectIds) && matched.includedSubjectIds.length > 0) {
            norm.includedSubjectIds = matched.includedSubjectIds;
          }
          norm.combinedConfigurationVerified = true;
        }

        return {
          ...norm,
          examId: effId,
        };
      });

      const finalRecords = [...normalizedRecords];
      // Only inject newlySavedSchedules as fallback if the backend returned no records at all
      if (normalizedRecords.length === 0 && ensureArray(newlySavedSchedules).length > 0) {
        for (const ns of ensureArray(newlySavedSchedules)) {
          const clientNorm = normalizeScheduleRecord(
            ns,
            ns.groupId || fallbackGid,
            examCtx,
            groupsRef.current,
            eligibleSubjectsRef.current,
            roomsRef.current,
            facultyRef.current,
            programsRef.current,
            studentsRef.current
          );
          finalRecords.push({
            ...clientNorm,
            examId: effId,
            groupId: normalizeId(ns.groupId || clientNorm.groupId),
          });
        }
      }

      setSchedules((prev) => {
        const others = prev.filter((s) => normalizeId(s.examId) !== effId);
        return [...finalRecords, ...others];
      });

      return finalRecords;
    } catch (err) {
      console.warn("fetchSchedulesForExam error:", err);
      if (ensureArray(newlySavedSchedules).length > 0) {
        const effId = normalizeId(targetExamId);
        const examCtx = examsRef.current?.find((e) => normalizeId(e.id) === effId) || (normalizeId(currentExam?.id) === effId ? currentExam : null);
        const fallbackGid = examCtx?.groupIds?.[0] || examCtx?.groupId || groupsRef.current?.[0]?.id;
        const fallbackNorm = newlySavedSchedules.map((ns) => {
          const norm = normalizeScheduleRecord(
            ns,
            ns.groupId || fallbackGid,
            examCtx,
            groupsRef.current,
            eligibleSubjectsRef.current,
            roomsRef.current,
            facultyRef.current,
            programsRef.current,
            studentsRef.current
          );
          return {
            ...norm,
            examId: effId,
            groupId: normalizeId(ns.groupId || norm.groupId),
          };
        });
        setSchedules((prev) => {
          const others = prev.filter((s) => normalizeId(s.examId) !== effId);
          return [...fallbackNorm, ...others];
        });
      }
      return [];
    }
  }, [effectiveCampusId, currentExam]);

  // Load examination schedules from backend whenever examId changes
  useEffect(() => {
    if (!examId) return;
    let isCurrent = true;
    const loadExamSchedules = async () => {
      await fetchSchedulesForExam(examId);
    };
    loadExamSchedules();
    return () => {
      isCurrent = false;
    };
  }, [examId, fetchSchedulesForExam]);

  // Reactive schedule re-normalization: whenever students or programs or groups load/change,
  // re-normalize any existing schedules that have candidateCount <= 0 or missing hall candidate counts.
  useEffect(() => {
    if (!students.length && !programs.length) return;
    setSchedules((prevSchedules) => {
      if (!prevSchedules.length) return prevSchedules;
      let hasChanges = false;
      const updated = prevSchedules.map((schItem) => {
        const examCtx = examsRef.current?.find((e) => normalizeId(e.id) === normalizeId(schItem.examId)) || currentExam;
        const fallbackGid = (schItem.groupId && schItem.groupId !== "0") ? schItem.groupId : (examCtx?.groupIds?.[0] || examCtx?.groupId);
        const enrolled = fallbackGid ? getGroupStudents(examCtx, fallbackGid, programsRef.current, studentsRef.current).length : 0;
        const currentAlloc = ensureArray(schItem.hallAssignments).reduce((sum, h) => sum + (Number(h.candidateCount) || 0), 0);

        // If candidates unallocated (<=0), excessively large from whole-college count (>=300), OR exceeds group's actual enrolled students, re-normalize
        if (currentAlloc <= 0 || currentAlloc >= 300 || !schItem.candidateCount || Number(schItem.candidateCount) <= 0 || Number(schItem.candidateCount) >= 300 || (enrolled > 0 && (currentAlloc > enrolled || Number(schItem.candidateCount) > enrolled))) {
          hasChanges = true;
          const renorm = normalizeScheduleRecord(
            schItem,
            fallbackGid,
            examCtx,
            groupsRef.current,
            eligibleSubjectsRef.current,
            roomsRef.current,
            facultyRef.current,
            programsRef.current,
            studentsRef.current
          );
          return {
            ...schItem,
            candidateCount: renorm.candidateCount,
            hallAssignments: renorm.hallAssignments,
            roomName: renorm.roomName !== "—" ? renorm.roomName : schItem.roomName,
            invigilatorName: renorm.invigilatorName !== "—" ? renorm.invigilatorName : schItem.invigilatorName,
          };
        }
        return schItem;
      });
      return hasChanges ? updated : prevSchedules;
    });
  }, [students, programs, rooms, currentExam]);

  const handleSaveSchedules = async (newSchedules, isEditingId = null, throwOnError = false) => {
    if (!newSchedules || !newSchedules.length) {
      showToast("At least one exam schedule entry is required.", "warning");
      return false;
    }
    const effectiveExam = currentExam || exams.find((e) => normalizeId(e.id ?? e.examinationId ?? e.examId) === normalizeId(examId));
    const targetExamId = effectiveExam?.id || examId;
    if (!targetExamId || mutationRef.current) return false;
    const examStatus = normalizeStatus(effectiveExam?.status || "DRAFT");
    if (examStatus && !["DRAFT", "SCHEDULED", "ONGOING", "COMPLETED"].includes(examStatus)) {
      showToast?.(`Cannot modify schedules for examination with status ${examStatus}.`, "warning");
      return false;
    }
    mutationRef.current = true;
    try {
      const examCtx = effectiveExam || examsRef.current?.find((e) => normalizeId(e.id) === normalizeId(targetExamId));
      let savedBackendResults = [];
      // Determine if this is an update on an existing schedule record
      const firstSched = newSchedules[0];
      const rawFirstId = firstSched?.id || firstSched?.examScheduleId || firstSched?.scheduleId;
      const isPersistentFirstId = rawFirstId && !isNaN(Number(rawFirstId)) && Number(rawFirstId) > 0 && !String(rawFirstId).startsWith("sch-") && !String(rawFirstId).startsWith("draft-");
      const effectiveEditingId = isEditingId || (newSchedules.length === 1 && isPersistentFirstId ? rawFirstId : null);

      if (effectiveEditingId) {
        const editingNormId = normalizeId(effectiveEditingId);
        const targetScheduleAllIds = ensureArray(newSchedules[0]?.allScheduleIds || [effectiveEditingId]).map(normalizeId);
        const otherExisting = schedules.filter((entry) => {
          const entryId = normalizeId(entry.id || entry.examScheduleId || entry.scheduleId);
          const entryAllIds = ensureArray(entry.allScheduleIds).map(normalizeId);
          return entryId !== editingNormId && !targetScheduleAllIds.includes(entryId) && !entryAllIds.some((id) => targetScheduleAllIds.includes(id));
        });
        await updateScheduleInBackend(targetExamId, effectiveEditingId, newSchedules[0], faculty, rooms, effectiveCampusId, examCtx, masterPatterns, otherExisting);
      } else {
        const newSubIds = newSchedules.map((ns) => normalizeId(ns.subjectId)).filter(Boolean);
        const otherExisting = schedules.filter((entry) => {
          if (normalizeId(entry.examId) === normalizeId(targetExamId)) {
            if (newSubIds.includes(normalizeId(entry.subjectId))) return false;
          }
          return true;
        });
        savedBackendResults = await saveSchedulesToBackend(targetExamId, newSchedules, faculty, rooms, effectiveCampusId, examCtx, masterPatterns, otherExisting);
      }

      await fetchSchedulesForExam(targetExamId, newSchedules, savedBackendResults);

      setEditing(null);
      setSch((previous) => ({ ...previous, subjectId: "", patternName: "", date: "", hallAssignments: [] }));
      setErrors({});
      clearAvailableHallsCache();
      showToast(effectiveEditingId ? "Schedule updated successfully." : "Schedule saved successfully.", "success");
      return true;
    } catch (error) {
      console.error("Schedule API Error", error.response?.data);
      if (throwOnError) {
        throw error;
      }
      const apiMsg =
        error.response?.data?.message ||
        error.response?.data?.details ||
        getApiErrorMessage(error) ||
        error.message;
      showToast(apiMsg || "Failed to save schedules. Reload before retrying.", "error");
      return false;
    } finally {
      mutationRef.current = false;
    }
  };

  const handleUpdateScheduleHalls = async (updatedSchedule) =>
    handleSaveSchedules([updatedSchedule], updatedSchedule.id, true);

  // Delete schedule from backend DB
  const handleDeleteSchedule = async () => {
    if (!removeSchedule || deleteScheduleLoading || mutationRef.current) return;
    const owner = exams.find((exam) => exam.id === normalizeId(removeSchedule.examId || examId));
    if (!owner || !["DRAFT", "SCHEDULED"].includes(normalizeStatus(owner.status))) return;
    const targetExamId = removeSchedule.examId || examId;
    try {
      mutationRef.current = true;
      setDeleteScheduleLoading(true);
      const idsToDelete = ensureArray(removeSchedule.allScheduleIds || removeSchedule.scheduleIds || [removeSchedule.id]).filter(Boolean);
      for (const sId of idsToDelete) {
        await deleteScheduleFromBackend(targetExamId, sId);
      }
      setSchedules((prev) => prev.filter((item) => !idsToDelete.map(String).includes(String(item.id))));
      clearAvailableHallsCache();
      await fetchSchedulesForExam(targetExamId);
      showToast("Schedule removed successfully.", "success");
    } catch (err) {
      const message = getApiErrorMessage(err) || "Failed to remove schedule.";
      showToast(message, "error");
    } finally {
      mutationRef.current = false;
      setDeleteScheduleLoading(false);
      setRemoveSchedule(null);
    }
  };

    const restoreScheduleEditor = (s) => {
              setExamIdState(String(s.examId));
              const targetExam = exams.find((e) => normalizeId(e.id) === normalizeId(s.examId)) || currentExam;
              const reqStrength = getScopedCandidateStrength(targetExam, s.groupId, programs, students);
              const rawAssignments = ensureArray(s.hallAssignments);
              const enrolledCount = s.groupId ? getScopedGroupStudents(targetExam, s.groupId, programs, students).length : 0;
              const genuineStrength = enrolledCount > 0 ? enrolledCount : (reqStrength > 0 ? reqStrength : 0);

              const siblingScheduleIds = (isCombinedExamination(targetExam) || s.scheduleMode === "PATTERN_WISE" || Boolean(s.patternName))
                ? schedules
                  .filter((other) =>
                    normalizeId(other.examId) === normalizeId(s.examId) &&
                    (!s.groupId || !other.groupId || normalizeId(other.groupId) === normalizeId(s.groupId)) &&
                    (other.sessionId === s.sessionId || (
                      canonicalDate(other.date || other.examDate) === canonicalDate(s.date || s.examDate) &&
                      formatTimeOnly(other.startTime) === formatTimeOnly(s.startTime)
                    ))
                  )
                  .map((other) => other.id)
                  .filter(Boolean)
                : [s.id];

              let finalAssignments = rawAssignments.map((a) => {
                let count = Number(a.candidateCount) || Number(s.candidateCount) || genuineStrength || 0;
                if (genuineStrength > 0 && count > genuineStrength) count = genuineStrength;
                const rawCand = a.hallName || a.roomName || a.roomNumber || a.name || s.roomNumber || s.hall || s.roomName || s.venue || "";
                const assignedRoomId = resolveRoomId(rooms, a.hallId, a.roomId, rawCand);
                const assignedRoom = rooms.find((room) => {
                  const ids = [room.id, room.roomId].map(normalizeId);
                  const names = [room.roomNumber, room.roomName, room.name, room.roomCode].map((v) => String(v ?? "").trim().toLowerCase());
                  return ids.includes(normalizeId(assignedRoomId)) || (rawCand && names.includes(rawCand.trim().toLowerCase()));
                });
                const finalId = assignedRoom ? normalizeId(assignedRoom.id ?? assignedRoom.roomId) : (assignedRoomId || a.hallId || a.roomId || rawCand);
                const finalName = assignedRoom?.roomNumber || assignedRoom?.roomName || assignedRoom?.name || a.hallName || a.roomName || a.roomNumber || rawCand;
                const rawInvName = a.invigilatorName || a.invigilator || s.invigilatorName || s.invigilator || "";
                let invIds = (a.invigilatorIds && a.invigilatorIds.length > 0)
                  ? a.invigilatorIds.map(String)
                  : ((s.invigilatorId || s.facultyId) ? [String(s.invigilatorId || s.facultyId)] : []);
                if (!invIds.length && rawInvName) {
                  const matchedFac = faculty.find((f) => {
                    const fn = String(f.name || f.fullName || "").trim().toLowerCase();
                    return fn && fn === rawInvName.trim().toLowerCase();
                  });
                  if (matchedFac) invIds = [String(matchedFac.id)];
                }
                return {
                  ...a,
                  hallId: finalId,
                  roomId: finalId,
                  hallName: finalName,
                  roomName: finalName,
                  roomNumber: finalName,
                  candidateCount: count,
                  invigilatorIds: invIds,
                  invigilatorName: rawInvName,
                  invigilator: rawInvName,
                };
              });

              if (finalAssignments.length === 0 && (s.roomId || s.hallId || s.roomNumber || s.roomName || s.hall || s.roomIdentifier || s.venue)) {
                let count = Number(s.candidateCount || s.allocatedCount || s.totalCandidates || genuineStrength) || genuineStrength || 0;
                if (genuineStrength > 0 && count > genuineStrength) count = genuineStrength;
                const rawCand = s.roomNumber || s.hall || s.roomName || s.roomIdentifier || s.venue || "";
                const assignedRoomId = resolveRoomId(rooms, s.roomId, s.hallId, rawCand);
                const assignedRoom = rooms.find((room) => {
                  const ids = [room.id, room.roomId].map(normalizeId);
                  const names = [room.roomNumber, room.roomName, room.name, room.roomCode].map((v) => String(v ?? "").trim().toLowerCase());
                  return ids.includes(normalizeId(assignedRoomId)) || (rawCand && names.includes(rawCand.trim().toLowerCase()));
                });
                const finalId = assignedRoom ? normalizeId(assignedRoom.id ?? assignedRoom.roomId) : (assignedRoomId || s.roomId || s.hallId || rawCand);
                const finalName = assignedRoom?.roomNumber || assignedRoom?.roomName || assignedRoom?.name || rawCand;
                const rawInvName = s.invigilatorName || s.invigilator || "";
                let invIds = (s.invigilatorId || s.facultyId) ? [String(s.invigilatorId || s.facultyId)] : [];
                if (!invIds.length && rawInvName) {
                  const matchedFac = faculty.find((f) => {
                    const fn = String(f.name || f.fullName || "").trim().toLowerCase();
                    return fn && fn === rawInvName.trim().toLowerCase();
                  });
                  if (matchedFac) invIds = [String(matchedFac.id)];
                }
                finalAssignments = [
                  {
                    id: `hall-${finalId || Date.now()}`,
                    hallId: finalId,
                    roomId: finalId,
                    hallName: finalName,
                    roomName: finalName,
                    roomNumber: finalName,
                    candidateCount: count,
                    invigilatorIds: invIds,
                    invigilatorName: rawInvName,
                    invigilator: rawInvName,
                  },
                ];
              }
              setSch({
                ...s,
                groupId: String(s.groupId || ""),
                subjectId: String(s.subjectId || ""),
                patternName: String(s.patternName || ""),
                date: s.date ? String(s.date).split("T")[0] : (s.examDate ? String(s.examDate).split("T")[0] : ""),
                startTime: s.startTime ? (s.startTime.length === 5 ? s.startTime : s.startTime.slice(0, 5)) : "09:00",
                endTime: s.endTime ? (s.endTime.length === 5 ? s.endTime : s.endTime.slice(0, 5)) : "12:00",
                totalMarks: String(s.totalMarks || s.maxMarks || "100"),
                passingMarks: String(s.passingMarks ?? "35"),
                passPercentage: String(s.passPercentage || "35"),
                hallAssignments: finalAssignments,
                allScheduleIds: s.allScheduleIds || (siblingScheduleIds.length > 0 ? siblingScheduleIds : [s.id]),
              });
              setEditing(s.id);
              setErrors({});
              try {
                window.scrollTo({ top: 0, behavior: "smooth" });
              } catch {
                /* ignore scroll error */
              }
  };
  examActionLoaders.current = { view: handleOpenDetails, preview: printSchedule, schedule: restoreScheduleEditor };
  useEffect(() => {
    const key = [routeAction, requestedEditId, searchParams.get("scheduleId"), activeTab].join(":");
    if (restorationRef.current === key) return;
    if (examsLoading || examsError) return;
    setDetailState(null); setGlobalPreviewModalState(null); setRemoveState(null); setRemoveScheduleState(null); setCancelExamTargetState(null); setEditingExamState(null);
    if (activeTab === "schedule") setExamIdState(requestedEditId);
    if (!routeAction || activeTab === "previous-papers" || ["create", "edit", "upload-paper"].includes(routeAction)) {
      if (activeTab === "schedule" && requestedEditId) {
        if (!exams.length) return;
        if (!exams.some((exam) => String(exam.id) === requestedEditId)) showToast("Selected examination is unavailable in this context.", "error");
      }
      restorationRef.current = key; return;
    }
    if (!exams.length) return;
    const exam = exams.find((item) => String(item.id) === requestedEditId);
    if (!exam && !(routeAction === "preview" && !requestedEditId)) {
      restorationRef.current = key; showToast("Examination is unavailable in the current context.", "error"); return;
    }
    const scheduleId = searchParams.get("scheduleId");
    const schedule = schedules.find((item) => String(item.id) === scheduleId && String(item.examId) === requestedEditId);
    if (["edit-schedule", "delete-schedule"].includes(routeAction) && !schedule) {
      if (fetchedScheduleExamIdsRef.current.has(normalizeId(requestedEditId))) { restorationRef.current = key; showToast("Selected examination schedule is unavailable.", "error"); }
      return;
    }
    restorationRef.current = key;
    if ((routeAction === "delete" && !["DRAFT", "CANCELLED"].includes(normalizeStatus(exam?.status))) || (routeAction === "cancel" && !["DRAFT", "SCHEDULED"].includes(normalizeStatus(exam?.status)))) { showToast("This examination action is unavailable for its current status.", "error"); return; }
    if (routeAction === "view") examActionLoaders.current.view(exam, true);
    else if (routeAction === "preview") examActionLoaders.current.preview(exam || null, true);
    else if (routeAction === "period") setEditingExamState(exam);
    else if (routeAction === "inline-halls") { /* Restored by the existing schedule table below. */ }
    else if (routeAction === "delete") setRemoveState(exam);
    else if (routeAction === "cancel") setCancelExamTargetState(exam);
    else if (routeAction === "delete-schedule") setRemoveScheduleState({ ...schedule, allScheduleIds: (searchParams.get("scheduleIds") || String(schedule.id)).split(",") });
    else if (routeAction === "edit-schedule") examActionLoaders.current.schedule(schedule);
    else showToast("Invalid examination action.", "error");
  }, [routeAction, requestedEditId, searchParams, activeTab, exams, schedules, examsLoading, examsError, showToast]);


  // Render Exam Scope Form (Create / Edit)
  if (viewMode === "add" || viewMode === "edit") {
    return (
      <ExamForm
        campusId={effectiveCampusId}
        exams={exams}
        schedules={schedules}
        editId={editingExamId}
        boards={campusBoards.length > 0 ? campusBoards : boards}
        academicYears={academicYears.length > 0 ? academicYears : contextAcademicYears}
        academicLevels={academicLevels}
        groups={groups}
        programs={programs}
        masterPatterns={masterPatterns}
        examTypes={examTypes}
        rooms={rooms}
        faculty={faculty}
        showToast={showToast}
        onCancel={() => {
          setViewMode("list");
          setEditingExamId(null);
        }}
        onSave={handleSaveExamRecord}
      />
    );
  }

  return (
    <DashboardLayout
      title={
        activeTab === "schedule"
          ? "Exam Schedule"
          : isUploadPaperView
          ? "Upload Exam Paper"
          : activeTab === "previous-papers"
          ? "Previous Year Papers"
          : "Examination Management"
      }
      subtitle={
        activeTab === "schedule"
          ? "Configure subject-wise or pattern-wise examination dates, timings, halls and invigilators."
          : isUploadPaperView
          ? "Upload previous year question paper files for an examination and subject."
          : activeTab === "previous-papers"
          ? "Browse, preview, download, and upload previous year examination question papers."
          : "Create and manage academic examinations for Intermediate students."
      }
      breadcrumb={
        activeTab === "schedule"
          ? ["Examinations", "Exam Schedule"]
          : isUploadPaperView
          ? ["Examinations", "Previous Year Papers", "Upload Exam Paper"]
          : activeTab === "previous-papers"
          ? ["Examinations", "Previous Year Papers"]
          : ["Examinations"]
      }
    >
      <div className="exam-tabs-row">
        <div className="exam-tabs" role="tablist" aria-label="Examination modules">
          <button
            role="tab"
            aria-selected={activeTab === "exams"}
            className={activeTab === "exams" ? "active" : ""}
            onClick={() => {
              if (activeTab === "schedule") {
                handleBackFromSchedule();
              } else {
                setActiveTab("exams");
              }
            }}
          >
            Examinations
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "schedule"}
            className={activeTab === "schedule" ? "active" : ""}
            onClick={() => setActiveTab("schedule")}
          >
            Exam Schedule
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "previous-papers"}
            className={activeTab === "previous-papers" ? "active" : ""}
            onClick={() => setActiveTab("previous-papers")}
          >
            Previous Year Papers
          </button>
        </div>
        {activeTab === "exams" && (
          <button
            className="cms-btn cms-btn-primary exam-header-create-btn"
            onClick={() => {
              setEditingExamId(null);
              setViewMode("add");
            }}
          >
            <Plus size={16} /> Create Examination
          </button>
        )}
        {activeTab === "previous-papers" && !isUploadPaperView && (
          <button
            className="cms-btn cms-btn-primary exam-header-create-btn"
            onClick={openUploadPaperScreen}
          >
            <Upload size={16} /> Upload Exam Paper
          </button>
        )}
      </div>

      {activeTab === "previous-papers" ? (
        isUploadPaperView ? (
          <UploadExamPaper
            key={editingPaperRecord?.id || "new-paper"}
            effectiveCampusId={effectiveCampusId}
            selectedBoardId={selectedBoardId}
            selectedAcademicYearId={selectedAcademicYearId}
            academicYears={academicYears}
            groups={groups}
            programs={programs}
            academicLevels={academicLevels}
            subjects={eligibleSubjects}
            editingRecord={editingPaperRecord}
            onBack={() => backToPreviousPapers(null)}
            onUploadSuccess={(savedRecord) => backToPreviousPapers(savedRecord)}
            showToast={showToast}
          />
        ) : (
          <PreviousYearPapers
            records={previousYearPapers}
            loading={loadingPreviousPapers}
            onOpenUpload={openUploadPaperScreen}
            onEditRecord={handleEditPaperRecord}
            onDeleteFile={handleDeletePaperFile}
            onReplaceFile={handleReplacePaperFile}
            showToast={showToast}
          />
        )
      ) : activeTab === "exams" ? (
        <div className="cms-card exam-list-card">
          <div className="exam-table-toolbar">
            <div className="exam-search">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by code, name, board, group, level, category or pattern..."
              />
            </div>

            <div className="exam-toolbar-filters">
              <div className="exam-toolbar-select">
                <SearchableSingleSelect
                  value={filters.groupId}
                  disabled={groupsLoading}
                  onChange={(v) => changeFilter("groupId", v)}
                  options={[
                    { id: "", name: "All Groups" },
                    ...filterGroups,
                  ]}
                  placeholder={groupsLoading ? "Loading groups..." : "Select Group"}
                />
              </div>
              <div className="exam-toolbar-select">
                <SearchableSingleSelect
                  value={filters.programId}
                  disabled={!filters.groupId}
                  onChange={(v) => changeFilter("programId", v)}
                  options={[{ id: "", name: "All Programs" }, ...getProgramsForGroups(programs, [filters.groupId], groups)]}
                  placeholder="Select Program"
                />
              </div>
              <div className="exam-toolbar-select">
                <SearchableSingleSelect
                  value={filters.levelId}
                  onChange={(v) => changeFilter("levelId", v)}
                  options={[{ id: "", name: "All Academic Levels" }, ...academicLevels]}
                  placeholder="Select Level"
                />
              </div>
              {Boolean(filters.groupId || filters.programId || filters.levelId || search) && (
                <button
                  type="button"
                  className="cms-btn cms-btn-ghost exam-clear-filters-btn"
                  onClick={() => {
                    setFilters({ groupId: "", programId: "", levelId: "" });
                    setSearch("");
                    setPage(1);
                  }}
                  title="Clear all filters"
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <X size={14} /> Clear Filters
                </button>
              )}
              <button
                type="button"
                className="cms-btn cms-btn-ghost exam-export-btn"
                onClick={handleExportExaminationList}
                title="Export Examination List"
              >
                <Printer size={15} /> Export
              </button>
            </div>
          </div>

          <div className="cms-table-wrap">
            <table className="cms-table exam-list-table">
              <thead>
                <tr>
                  <th>Exam Code</th>
                  <th>Exam Name</th>
                  <th>Academic Level(s)</th>
                  <th>Group(s)</th>
                  <th>Program(s)</th>
                  <th>Exam Category</th>
                  <th>Exam Pattern(s)</th>
                  <th>Exam Period</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {examsLoading ? (
                  <ExaminationTableSkeleton />
                ) : shownExams.length ? (
                  shownExams.map((e) => {
                    const examStatus = normalizeStatus(e.status) || "DRAFT";
                    const isDraft = examStatus === "DRAFT";
                    const isScheduled =
                      examStatus === "SCHEDULED" ||
                      examStatus === "ONGOING" ||
                      examStatus === "ACTIVE" ||
                      examStatus === "PUBLISHED";
                    const isCompleted = examStatus === "COMPLETED";
                    const isCancelled = examStatus === "CANCELLED";

                    return (
                      <tr key={e.id}>
                        <td>
                          <span className="exam-cell-two-lines" title={e.code}>
                            {e.code}
                          </span>
                        </td>
                        <td>
                          <span className="exam-cell-two-lines" title={formatDisplayLabel(e.name)}>
                            {formatDisplayLabel(e.name)}
                          </span>
                        </td>
                        <td>
                          <span className="exam-cell-two-lines exam-cell-academic-level" title={getLevelNames(e, academicLevels)}>
                            {getLevelNames(e, academicLevels)}
                          </span>
                        </td>
                        <td>
                          <span className="exam-cell-two-lines" title={getGroupNames(e, groups)}>
                            {getGroupNames(e, groups)}
                          </span>
                        </td>
                        <td>
                          <span
                            className="exam-cell-two-lines"
                            title={getProgramNames(e, programs)}
                          >
                            {getProgramNames(e, programs)}
                          </span>
                        </td>
                        <td>
                          <span className="exam-cell-two-lines">{e.examCategory || "Regular"}</span>
                        </td>
                        <td>
                          <span className="exam-cell-two-lines" title={e.examPattern || "Standard Pattern"}>
                            {e.examPattern || "Standard Pattern"}
                          </span>
                        </td>
                        <td>
                          {d(e.startDate)}
                          <small className="exam-muted"> to {d(e.endDate)}</small>
                        </td>
                        <td className="exam-status-cell">
                          <span className={`cms-badge exam-status-badge exam-status-${examStatus.toLowerCase()}`}>
                            {examStatus}
                          </span>
                        </td>
                        <td>
                          <div className="cms-actions">
                            <button
                              type="button"
                              className="cms-action-btn view"
                              title="View Details"
                              aria-label="View Details"
                              onClick={() => handleOpenDetails(e)}
                            >
                              <Eye size={15} />
                            </button>
                            {isDraft && (
                              <button
                                type="button"
                                className="cms-action-btn edit"
                                title="Edit Examination Scope"
                                aria-label="Edit Examination Scope"
                                onClick={() => handleEditExamScope(e)}
                              >
                                <Pencil size={15} />
                              </button>
                            )}
                            {(isScheduled || isCompleted) && (
                              <button
                                type="button"
                                className="cms-action-btn print"
                                title="Print / Export Examination Schedule"
                                aria-label="Print / Export Examination Schedule"
                                onClick={() => printSchedule(e)}
                              >
                                <Printer size={15} />
                              </button>
                            )}
                            {(isCancelled || isDraft) && (
                              <button
                                type="button"
                                className="cms-action-btn danger delete"
                                title={isCancelled ? "Delete Cancelled Examination" : "Delete Draft Examination"}
                                aria-label={isCancelled ? "Delete Cancelled Examination" : "Delete Draft Examination"}
                                onClick={() => setRemove(e)}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                            {(isDraft || isScheduled) && (
                              <button
                                type="button"
                                className="cms-action-btn more"
                                aria-label="More actions"
                                title="More actions"
                                aria-haspopup="menu"
                                aria-expanded={moreMenu?.id === String(e.id)}
                                onClick={(event) => {
                                  const id = String(e.id);
                                  if (moreMenu?.id === id) {
                                    setMoreMenu(null);
                                    return;
                                  }
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  const openAbove = rect.bottom + 190 > window.innerHeight;
                                  setMoreMenu({
                                    id,
                                    exam: e,
                                    style: openAbove
                                      ? { bottom: window.innerHeight - rect.top + 6, right: window.innerWidth - rect.right }
                                      : { top: rect.bottom + 6, right: window.innerWidth - rect.right },
                                  });
                                }}
                              >
                                <MoreVertical size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan="10">
                      <div className="cms-empty">
                        {examsError ? (
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px", padding: "12px 0" }}>
                            <span style={{ color: "var(--cms-danger, #ef4444)", fontWeight: 500 }}>{examsError}</span>
                            <button
                              type="button"
                              className="cms-btn cms-btn-primary"
                              onClick={() => loadExaminations(true, effectiveCampusId, selectedBoardId, selectedAcademicYearId)}
                              style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                            >
                              <RefreshCw size={14} /> Retry Fetching Examinations
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px", padding: "12px 0" }}>
                            <span>
                              {exams.length > 0
                                ? `No examinations match the current filters${filters.levelId ? ` (Level: ${nameOf(academicLevels, filters.levelId)})` : ""}.`
                                : "No examinations match the current filters."}
                            </span>
                            {exams.length > 0 && Boolean(filters.groupId || filters.programId || filters.levelId || search) && (
                              <button
                                type="button"
                                className="cms-btn cms-btn-primary"
                                onClick={() => {
                                  setFilters({ groupId: "", programId: "", levelId: "" });
                                  setSearch("");
                                  setPage(1);
                                }}
                                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                              >
                                <X size={14} /> Clear Filters to Show All Examinations ({exams.length})
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="exam-list-pagination">
            <span className="exam-record-summary">
              Showing {rangeStart}–{rangeEnd} of {list.length} records
            </span>
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              disabled={page === 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <span>
              {page} / {pages}
            </span>
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              disabled={page === pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            className="exam-schedule-back-link"
            onClick={handleBackFromSchedule}
          >
            <ArrowLeft size={15} /> Back to Examinations
          </button>
          <ScheduleSection
            campusId={effectiveCampusId}
            exam={currentExam}
            exams={exams}
            schedules={schedules}
            examId={examId}
            onUpdateSchedule={handleUpdateScheduleHalls}
            onBack={handleBackFromSchedule}
            onEditPeriod={(targetExam) => setEditingExam(targetExam)}
            setExamId={(v) => {
              setExamId(v);
              setEditing(null);
              setErrors({});
              setSch({
                groupId: "",
                subjectId: "",
                patternName: "",
                date: "",
                startTime: "09:00",
                endTime: "12:00",
                totalMarks: "100",
                passingMarks: "35",
                passPercentage: "40",
                hallAssignments: [],
                mode: "Written",
              });
            }}
            sch={sch}
            setSch={setSch}
            errors={errors}
            setErrors={setErrors}
            editing={editing}
            setEditing={setEditing}
            onEdit={(schedule) => navigateExamAction("edit-schedule", { id: schedule.examId }, schedule.id)}
            onCancelEdit={() => setEditing(null)}
            onSave={handleSaveSchedules}
            onRemove={(target) => setRemoveSchedule(target)}
            finalize={handleFinalizeSchedule}
            boards={boards}
            academicYears={academicYears}
            academicLevels={academicLevels}
            groups={groups}
            programs={programs}
            students={students}
            onRefreshStudents={async (eventOrManual = false) => {
              const res = await fetchStudentsList();
              const isManual = Boolean(
                eventOrManual === true ||
                eventOrManual?.nativeEvent ||
                eventOrManual?.isTrusted ||
                eventOrManual?.target
              );
              if (isManual) {
                showToast?.(`Synchronized ${res.length} student records from Admissions.`, "success");
              }
            }}
            rooms={rooms}
            onRefreshRooms={async (eventOrManual = false) => {
              const res = await fetchRoomsList();
              const isManual = Boolean(
                eventOrManual === true ||
                eventOrManual?.nativeEvent ||
                eventOrManual?.isTrusted ||
                eventOrManual?.target
              );
              if (isManual) {
                showToast?.(`Synchronized ${res.length} examination halls and capacities.`, "success");
              }
            }}
            setSchedules={setSchedules}
            onReloadSchedules={fetchSchedulesForExam}
            faculty={faculty}
            eligibleSubjects={eligibleSubjects}
            masterPatterns={masterPatterns}
            showToast={showToast}
          />
        </>
      )}

      {detail && (
        <ExamDetails
          exam={detail.exam}
          schedules={detail.schedules}
          boards={boards}
          academicYears={academicYears}
          academicLevels={academicLevels}
          groups={groups}
          programs={programs}
          close={() => setDetail(null)}
        />
      )}

      {globalPreviewModal && (
        <GlobalSchedulePreviewModal
          targetExams={globalPreviewModal.targetExams}
          schedules={globalPreviewModal.schedules}
          loading={globalPreviewModal.loading}
          groups={groups}
          programs={programs}
          academicYears={academicYears.length > 0 ? academicYears : contextAcademicYears}
          onClose={() => setGlobalPreviewModal(null)}
          onExportExcel={(filteredSchedules) => {
            const isSingle = globalPreviewModal.targetExams.length === 1;
            const singleExam = isSingle ? globalPreviewModal.targetExams[0] : null;
            const baseName = singleExam
              ? (singleExam.name || singleExam.code || "Examination")
              : "Examination_Schedules";
            const safeFileName = `${baseName.replaceAll("/", "_").replace(/[\\?%*:|"<>]/g, "_")}${isSingle ? "_Schedule" : ""}`;

            directExportScheduleExcel(
              globalPreviewModal.targetExams,
              filteredSchedules || globalPreviewModal.schedules,
              groups,
              safeFileName,
              programs,
              academicYears.length > 0 ? academicYears : contextAcademicYears
            );
            showToast(
              isSingle
                ? `Examination "${singleExam.name || singleExam.code}" schedule exported to Excel successfully.`
                : "Examination schedules exported to Excel successfully.",
              "success"
            );
          }}
          onExportPdf={async (filteredSchedules) => {
            const isSingle = globalPreviewModal.targetExams.length === 1;
            const singleExam = isSingle ? globalPreviewModal.targetExams[0] : null;
            const baseName = singleExam
              ? (singleExam.name || singleExam.code || "Examination")
              : "Examination_Schedules";
            const safeFileName = `${baseName.replaceAll("/", "_").replace(/[\\?%*:|"<>]/g, "_")}${isSingle ? "_Schedule" : ""}`;

            try {
              await directExportSchedulePdf(
                globalPreviewModal.targetExams,
                filteredSchedules || globalPreviewModal.schedules,
                groups,
                safeFileName,
                programs,
                academicYears.length > 0 ? academicYears : contextAcademicYears
              );
              showToast(
                isSingle
                  ? `Examination "${singleExam.name || singleExam.code}" schedule downloaded as PDF successfully.`
                  : "Examination schedules downloaded as PDF successfully.",
                "success"
              );
            } catch (err) {
              console.error("PDF generation error:", err);
              showToast("Failed to generate PDF schedule.", "error");
            }
          }}
        />
      )}

      {editingExam && (
        <EditExamModal
          exam={editingExam}
          schedules={schedules}
          onClose={() => setEditingExam(null)}
          onSave={async (period) => {
            try {
              const examId = editingExam.id;

              // 1. Update the examination record with the new examination period [startDate, endDate]
              await apiClient.put(`/api/v1/examinations/${examId}`, {
                campusId: Number(editingExam.campusId || effectiveCampusId) || 1,
                examName: editingExam.name || editingExam.examName,
                examCategory: editingExam.examCategory || "Regular",
                customCategoryName: editingExam.customCategoryName,
                boardId: Number(editingExam.boardId) || editingExam.boardId,
                academicYearId: Number(editingExam.yearId || editingExam.academicYearId) || 0,
                yearId: Number(editingExam.yearId || editingExam.academicYearId) || 0,
                academicLevelIds: (editingExam.levelIds || editingExam.academicLevelIds || []).map((id) => Number(id) || id),
                groupIds: (editingExam.groupIds || []).map((id) => Number(id) || id),
                programIds: (editingExam.programIds || []).map((id) => Number(id) || id),
                selectedSubjectIds: (editingExam.selectedSubjectIds || []).map((id) => Number(id) || id),
                groupProgramSelections: Array.isArray(editingExam.groupProgramSelections)
                  ? editingExam.groupProgramSelections.map((item) => ({
                    groupId: Number(item?.groupId) || item?.groupId,
                    programIds: Array.isArray(item?.programIds)
                      ? item.programIds.map((pid) => Number(pid) || pid)
                      : [],
                  }))
                  : [],
                examPattern: editingExam.examPattern,
                examType: editingExam.examType,
                selectedGroupPatterns: editingExam.selectedGroupPatterns,
                startDate: period.startDate,
                endDate: period.endDate,
                description: editingExam.description,
                status: editingExam.status,
                scheduleMode: editingExam.scheduleMode,
              });

              // Immediately sync exams in state with updated dates so currentExam reflects new period
              setExams((prev) =>
                prev.map((e) =>
                  normalizeId(e.id) === normalizeId(examId)
                    ? { ...e, startDate: period.startDate, endDate: period.endDate }
                    : e
                )
              );

              // 2. Automatically reschedule examination across the new updated period
              const isComb = isCombinedExamination(editingExam);
              const userStart = formatTimeOnly("09:00");
              const userEnd = formatTimeOnly("12:00", userStart);

              const targetGids = ensureArray(
                (editingExam.groupIds && editingExam.groupIds.length > 0)
                  ? editingExam.groupIds
                  : (editingExam.groupId ? [editingExam.groupId] : [])
              ).map((id) => Number(id) || id).filter(Boolean);

              const effectiveGids = targetGids.length > 0 ? targetGids : [Number(editingExam.groupId || 1)];

              let isFirstGroup = true;
              for (const gid of effectiveGids) {
                const selectedProgramIds = getSelectedProgramsForGroup(editingExam, gid);
                try {
                  await apiClient.post(`/api/v1/examinations/${examId}/auto-schedule`, {
                    groupId: Number(gid),
                    academicLevelId: Number(editingExam.academicLevelId || editingExam.academicLevelIds?.[0] || editingExam.levelIds?.[0] || 0),
                    academicLevelIds: ensureArray(editingExam.academicLevelIds || editingExam.levelIds || (editingExam.academicLevelId ? [editingExam.academicLevelId] : [])).map((id) => Number(id) || id),
                    programId: selectedProgramIds.length === 1 ? (Number(selectedProgramIds[0]) || selectedProgramIds[0]) : undefined,
                    programIds: selectedProgramIds.map((id) => Number(id) || id),
                    totalMarks: Number(editingExam.totalMarks || 100),
                    passingMarks: Number(editingExam.passingMarks || 35),
                    scheduleMode: isComb ? "PATTERN_WISE" : "SUBJECT_WISE",
                    defaultStartTime: userStart,
                    defaultEndTime: userEnd,
                    skipSundays: true,
                    campusId: Number(effectiveCampusId || editingExam.campusId || 1),
                    replaceExisting: isFirstGroup,
                  });
                  isFirstGroup = false;
                } catch (autoErr) {
                  console.warn(`Could not auto-schedule group ${gid} after period edit:`, autoErr);
                }
              }

              // 3. Reset form state if editing was active
              if (typeof setEditing === "function") setEditing(null);
              if (typeof setErrors === "function") setErrors({});
              setSch?.((prev) => ({
                ...prev,
                subjectId: "",
                patternName: "",
                date: "",
                hallAssignments: [],
              }));

              // 4. Reload fresh normalized schedules from backend
              const freshSchedRes = await apiClient.get(`/api/v1/examinations/${examId}/schedules`, {
                params: { campusId: effectiveCampusId, _t: Date.now() },
              });
              const freshSchedRaw = unwrap(freshSchedRes);
              const updatedExamObj = {
                ...editingExam,
                startDate: period.startDate,
                endDate: isComb ? period.startDate : period.endDate,
              };
              const normalizedFresh = freshSchedRaw.map((entry) => ({
                ...normalizeScheduleRecord(
                  entry,
                  effectiveGids[0] || editingExam.groupId,
                  updatedExamObj,
                  groups,
                  eligibleSubjects,
                  rooms,
                  faculty,
                  programs,
                  students
                ),
                examId,
              }));

              // Update global schedules state
              setSchedules((prev) => [
                ...prev.filter((s) => normalizeId(s.examId) !== normalizeId(examId)),
                ...normalizedFresh,
              ]);

              // Update detail modal state if currently open
              setDetail((prev) => {
                if (!prev || normalizeId(prev.exam?.id) !== normalizeId(examId)) return prev;
                return {
                  exam: updatedExamObj,
                  schedules: normalizedFresh,
                };
              });

              // 5. Reload examinations list
              await loadExaminations(false, effectiveCampusId, selectedBoardId, selectedAcademicYearId);

              setEditingExam(null);
              showToast("Examination period updated and schedules auto-scheduled successfully.", "success");
            } catch (err) {
              const errMsg = getApiErrorMessage(err) || "Failed to update examination period.";
              showToast(errMsg, "error");
            }
          }}
        />
      )}

      {remove && (
        <ConfirmDialog
          title={normalizeStatus(remove.status) === "CANCELLED" ? "Delete cancelled examination" : "Delete examination"}
          message={`Delete ${remove.name}? All associated schedules will be removed.`}
          onCancel={() => !deleteLoading && setRemove(null)}
          onConfirm={handleDeleteExam}
          loading={deleteLoading}
          confirmLabel="Delete"
          loadingLabel="Deleting..."
          danger={true}
        />
      )}

      {cancelExamTarget && (
        <ConfirmDialog
          title="Cancel Examination"
          message={`Are you sure you want to cancel "${cancelExamTarget.name}"? This examination will be marked as CANCELLED and will become read-only.`}
          onCancel={() => !cancelLoading && setCancelExamTarget(null)}
          onConfirm={handleCancelExam}
          loading={cancelLoading}
          confirmLabel="Confirm"
          loadingLabel="Confirming..."
        />
      )}

      {removeSchedule && (
        <ConfirmDialog
          title="Remove schedule"
          message={`Remove the schedule for ${removeSchedule.subjectName}?`}
          onCancel={() => !deleteScheduleLoading && setRemoveSchedule(null)}
          onConfirm={handleDeleteSchedule}
          loading={deleteScheduleLoading}
          confirmLabel="Confirm"
          loadingLabel="Confirming..."
          danger={true}
        />
      )}

      {moreMenu ? createPortal(
        <div ref={moreMenuRef} className="exam-row-more-menu" style={moreMenu.style} role="menu">
          {(() => {
            const rowExam = moreMenu.exam;
            const rowStatus = normalizeStatus(rowExam?.status) || "DRAFT";
            const rowIsDraft = rowStatus === "DRAFT";
            const rowIsScheduled =
              rowStatus === "SCHEDULED" ||
              rowStatus === "ONGOING" ||
              rowStatus === "ACTIVE" ||
              rowStatus === "PUBLISHED";
            const rowIsCancelled = rowStatus === "CANCELLED";

            return (
              <>
                {rowIsScheduled && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenu(null);
                        handleScheduleExam(rowExam);
                      }}
                    >
                      <CalendarDays size={16} aria-hidden="true" /> Reschedule Examination
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenu(null);
                        printSchedule(rowExam);
                      }}
                    >
                      <Printer size={16} aria-hidden="true" /> Print / Export Schedule
                    </button>
                    <div className="exam-row-more-divider" />
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={() => {
                        setMoreMenu(null);
                        if (normalizeStatus(rowExam.status) === "CANCELLED") {
                          showToast(`Examination "${rowExam.name}" is already cancelled.`, "info");
                          return;
                        }
                        setCancelExamTarget(rowExam);
                      }}
                    >
                      <Ban size={16} aria-hidden="true" /> Cancel Examination
                    </button>
                  </>
                )}

                {rowIsDraft && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenu(null);
                        handleScheduleExam(rowExam);
                      }}
                    >
                      <CalendarDays size={16} aria-hidden="true" /> Schedule Examination
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenu(null);
                        handleEditExamScope(rowExam);
                      }}
                    >
                      <Pencil size={16} aria-hidden="true" /> Edit Examination Scope
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenu(null);
                        if (normalizeStatus(rowExam.status) === "CANCELLED") {
                          showToast(`Examination "${rowExam.name}" is already cancelled.`, "info");
                          return;
                        }
                        setCancelExamTarget(rowExam);
                      }}
                    >
                      <Ban size={16} aria-hidden="true" /> Cancel Examination
                    </button>
                    <div className="exam-row-more-divider" />
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={() => {
                        setMoreMenu(null);
                        setRemove(rowExam);
                      }}
                    >
                      <Trash2 size={16} aria-hidden="true" /> Delete Examination
                    </button>
                  </>
                )}

                {rowIsCancelled && (
                  <button
                    type="button"
                    role="menuitem"
                    className="is-danger"
                    onClick={() => {
                      setMoreMenu(null);
                      setRemove(rowExam);
                    }}
                  >
                    <Trash2 size={16} aria-hidden="true" /> Delete Examination
                  </button>
                )}
              </>
            );
          })()}
        </div>,
        document.body,
      ) : null}

      <Toast
        message={typeof toast === "string" ? toast : toast.message}
        type={typeof toast === "string" ? "success" : toast.type}
        onClose={() => setToast({ message: "", type: "success" })}
      />
    </DashboardLayout>
  );
}

// ---------- SEARCHABLE SINGLE SELECT ----------
function SearchableSingleSelect({
  label,
  value,
  onChange,
  options = [],
  disabled = false,
  error,
  placeholder,
  showSearch = true,
  emptyText,
  onRefresh,
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef(null);

  const selectedOpt = useMemo(() => {
    if (!value && value !== 0) return null;
    const vStr = String(value).trim().toLowerCase();
    return options.find((o) => {
      const optId = String(o.id ?? "").trim().toLowerCase();
      const optRoomId = String(o.roomId ?? "").trim().toLowerCase();
      const optRoomNo = String(o.roomNumber ?? "").trim().toLowerCase();
      const optRoomName = String(o.roomName ?? "").trim().toLowerCase();
      const optCode = String(o.roomCode ?? o.code ?? "").trim().toLowerCase();
      const optOrigName = String(o.originalName ?? "").trim().toLowerCase();
      const optName = String(o.name ?? "").trim().toLowerCase();
      return (
        optId === vStr ||
        (optRoomId && optRoomId === vStr) ||
        (optRoomNo && optRoomNo === vStr) ||
        (optRoomName && optRoomName === vStr) ||
        (optCode && optCode === vStr) ||
        (optOrigName && optOrigName === vStr) ||
        (optName && (optName === vStr || optName.startsWith(vStr + " ") || optName.startsWith(vStr + " ·") || optName.includes(`(${vStr})`)))
      );
    });
  }, [options, value]);

  useEffect(() => {
    if (selectedOpt) {
      setSearch(selectedOpt.name || "");
    } else if (!value) {
      setSearch("");
    } else if (value && options.length > 0) {
      const v = String(value).trim().toLowerCase();
      const fuzzy = options.find((o) => {
        const rNo = String(o.roomNumber ?? "").toLowerCase();
        const rName = String(o.originalName ?? o.roomName ?? o.name ?? "").toLowerCase();
        const rId = String(o.id ?? o.roomId ?? "").toLowerCase();
        return rNo === v || rId === v || rName.startsWith(v) || rName.includes(`(${v})`);
      });
      if (fuzzy) setSearch(fuzzy.name);
    }
  }, [selectedOpt, value, options]);

  const commitMatch = useCallback((currentSearch) => {
    if (disabled) return;
    const q = (currentSearch ?? search ?? "").trim().toLowerCase();
    if (!q) {
      setSearch("");
      if (value) onChange?.("");
      return;
    }
    const exact = options.find((o) => o.name.toLowerCase() === q || String(o.id).toLowerCase() === q);
    if (exact) {
      setSearch(exact.name || "");
      if (String(exact.id) !== String(value)) {
        onChange?.(exact.id);
      }
    } else {
      const partial = options.find((o) => o.name.toLowerCase().includes(q));
      if (partial) {
        setSearch(partial.name || "");
        if (String(partial.id) !== String(value)) {
          onChange?.(partial.id);
        }
      } else if (selectedOpt) {
        setSearch(selectedOpt.name || "");
      } else {
        setSearch("");
      }
    }
  }, [search, options, selectedOpt, onChange, disabled, value]);

  useEffect(() => {
    if (disabled) return;
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
        if (!search.trim()) {
          if (value) onChange?.("");
          setSearch("");
        } else if (selectedOpt) {
          setSearch(selectedOpt.name || "");
        } else {
          setSearch("");
        }
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [selectedOpt, disabled, search, value, onChange]);

  const filteredOptions = useMemo(() => {
    const q = (search || "").trim().toLowerCase();
    if (!q || (selectedOpt && selectedOpt.name && selectedOpt.name.toLowerCase() === q)) {
      return options;
    }
    return options.filter((o) =>
      String(o.name || "").toLowerCase().includes(q),
    );
  }, [options, search, selectedOpt]);

  const handleSelect = (opt) => {
    setSearch(opt.name || "");
    onChange?.(opt.id);
    setOpen(false);
  };

  const dynamicPlaceholder = placeholder || `Search or select ${String(label || "option").toLowerCase().replace(" *", "")}...`;

  return (
    <div className={`cms-field ${error ? "has-error" : ""}`} ref={ref}>
      {label && <label>{label}</label>}
      <div className="cms-searchable-select">
        <div
          className={`cms-searchable-select-trigger staff-search-input-wrap ${open ? "is-active" : ""}`}
          style={{ ...(error ? { borderColor: "#ef4444" } : {}), cursor: disabled ? "not-allowed" : "pointer" }}
          onClick={() => {
            if (disabled) return;
            if (options.length === 0 && onRefresh) {
              onRefresh();
            }
            setOpen((prev) => !prev);
            const inputEl = ref.current?.querySelector("input");
            if (inputEl) inputEl.focus();
          }}
        >
          <Search className="staff-search-icon" aria-hidden="true" size={14} />
          <input
            type="text"
            disabled={disabled}
            value={search}
            onClick={(e) => {
              e.stopPropagation();
              if (!disabled) setOpen(true);
            }}
            onFocus={(e) => {
              if (disabled) return;
              setOpen(true);
              try {
                e.target.select();
              } catch {
                /* ignore focus error */
              }
            }}
            onChange={(e) => {
              const val = e.target.value;
              setSearch(val);
              setOpen(true);
              if (val.trim() === "") {
                onChange?.("");
                return;
              }
              const exact = options.find((o) => o.name.toLowerCase() === val.trim().toLowerCase());
              if (exact) {
                onChange?.(exact.id);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (filteredOptions.length > 0) {
                  handleSelect(filteredOptions[0]);
                } else {
                  commitMatch();
                  setOpen(false);
                }
              } else if (e.key === "Escape") {
                setOpen(false);
              }
            }}
            placeholder={dynamicPlaceholder}
            autoComplete="off"
          />
          {Boolean(value) && !disabled && (
            <X
              className="staff-dropdown-clear"
              size={13}
              style={{ cursor: "pointer", opacity: 0.6, marginRight: "4px" }}
              title="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                setSearch("");
                onChange?.("");
              }}
            />
          )}
          <ChevronDown
            className="staff-dropdown-caret"
            size={14}
            onClick={(e) => {
              e.stopPropagation();
              if (disabled) return;
              setOpen((prev) => !prev);
              const inputEl = ref.current?.querySelector("input");
              if (inputEl) inputEl.focus();
            }}
          />
        </div>

        {open && !disabled && (
          <div
            className="cms-searchable-select-dropdown"
            style={{
              backgroundColor: "#ffffff",
              background: "#ffffff",
              opacity: 1,
              zIndex: 100000,
              boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.18), 0 4px 10px rgba(0, 0, 0, 0.08)",
              border: "1.5px solid var(--cms-border, #d1d5db)",
              borderRadius: "12px",
              overflow: "hidden",
            }}
          >
            <div className="cms-searchable-select-options" role="listbox" style={{ background: "#ffffff", opacity: 1, maxHeight: "220px", overflowY: "auto" }}>
              {filteredOptions.length > 0 ? (
                filteredOptions.map((opt) => {
                  const isSelected = String(opt.id) === String(value);
                  return (
                    <div
                      key={opt.id}
                      className={`cms-searchable-select-option staff-search-dropdown-item ${isSelected ? "selected is-selected" : ""}`}
                      role="option"
                      aria-selected={isSelected}
                      title={opt.name}
                      style={{
                        backgroundColor: isSelected ? "var(--cms-primary-soft, #f0fdf4)" : "#ffffff",
                        color: isSelected ? "var(--cms-primary, #6F8400)" : "var(--cms-text, #1e293b)",
                        fontWeight: isSelected ? "600" : "normal",
                        cursor: "pointer",
                      }}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelect(opt);
                      }}
                    >
                      <span>{opt.name}</span>
                      {isSelected && <Check size={14} style={{ color: "var(--cms-primary)" }} />}
                    </div>
                  );
                })
              ) : (
                <div className="cms-searchable-no-options staff-search-dropdown-empty" style={{ backgroundColor: "#ffffff", padding: "12px 14px", display: "flex", flexDirection: "column", gap: "6px", alignItems: "center", textAlign: "center" }}>
                  <span>{emptyText || "No options found"}</span>
                  {onRefresh && (
                    <button
                      type="button"
                      className="cms-btn cms-btn-ghost"
                      style={{ fontSize: "11px", padding: "2px 8px", height: "auto", minHeight: "22px" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRefresh();
                      }}
                    >
                      <RefreshCw size={11} style={{ marginRight: "4px" }} /> Refresh Options
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {error && <span className="cms-error">{error}</span>}
    </div>
  );
}

// ---------- SEARCHABLE MULTI SELECT ----------
function SearchableMultiSelect({
  label,
  selectedIds = [],
  onChange,
  options = [],
  disabled = false,
  error,
  placeholder,
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedOptions = options.filter((o) => selectedIds.map(String).includes(String(o.id)));

  const toggleOption = (id) => {
    const strId = String(id);
    if (selectedIds.map(String).includes(strId)) {
      onChange(selectedIds.filter((item) => String(item) !== strId));
    } else {
      onChange([...selectedIds, strId]);
    }
  };

  const filteredOptions = options.filter(
    (o) =>
      String(o.name || "").toLowerCase().includes(search.toLowerCase()) ||
      String(o.designation || "").toLowerCase().includes(search.toLowerCase()) ||
      String(o.code || "").toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className={`cms-field ${error ? "has-error" : ""}`} ref={ref}>
      {label && <label>{label}</label>}
      <div className="cms-searchable-select">
        <button
          type="button"
          disabled={disabled}
          className="cms-searchable-select-trigger"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() =>
            setOpen((prev) => {
              if (prev) setSearch("");
              return !prev;
            })
          }
        >
          <span className="cms-truncate">
            {selectedOptions.length > 0
              ? selectedOptions.map((o) => o.name).join(", ")
              : placeholder || `Select ${label?.replace(" *", "") || "Option(s)"}`}
          </span>
          <ChevronDown size={15} style={{ color: "#64748b", flexShrink: 0 }} />
        </button>

        {open && (
          <div
            className="cms-searchable-select-dropdown cms-floating-faculty-dropdown"
            role="dialog"
            aria-label="Invigilator Selection"
            style={{
              position: "absolute",
              top: "calc(100% + 6px)",
              left: 0,
              width: "100%",
              minWidth: "290px",
              maxWidth: "440px",
              backgroundColor: "var(--cms-surface, #ffffff)",
              background: "var(--cms-surface, #ffffff)",
              opacity: 1,
              zIndex: 10050,
              boxShadow: "0 16px 36px -4px rgba(16, 32, 60, 0.18), 0 6px 14px rgba(16, 32, 60, 0.08)",
              border: "1.5px solid var(--cms-border, #d1d5db)",
              borderRadius: "12px",
              overflow: "hidden",
              isolation: "isolate",
            }}
          >
            <div className="cms-searchable-select-search" style={{ backgroundColor: "var(--cms-surface, #ffffff)" }}>
              <Search3DIcon size={14} />
              <input
                type="text"
                autoFocus
                placeholder="Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="cms-searchable-select-options" role="listbox" aria-multiselectable="true">
              {filteredOptions.length > 0 ? (
                filteredOptions.map((opt) => {
                  const isChecked = selectedIds.map(String).includes(String(opt.id));
                  return (
                    <div
                      key={opt.id}
                      className={`cms-searchable-select-option ${isChecked ? "selected" : ""}`}
                      role="option"
                      aria-selected={isChecked}
                      title={opt.name}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") toggleOption(opt.id);
                      }}
                      onClick={() => toggleOption(opt.id)}
                    >
                      <div>
                        <span>{opt.name}</span>
                        {opt.designation && (
                          <small style={{ color: "#64748b", display: "block", fontSize: "11px" }}>
                            {opt.designation}
                          </small>
                        )}
                        {opt.capacity && (
                          <small style={{ color: "#64748b", display: "block", fontSize: "11px" }}>
                            Cap: {opt.capacity} ({opt.type || "Room"})
                          </small>
                        )}
                      </div>
                      {isChecked && <Check size={14} style={{ color: "var(--cms-primary)" }} />}
                    </div>
                  );
                })
              ) : (
                <div className="cms-searchable-no-options">No matches for "{search}"</div>
              )}
            </div>
          </div>
        )}
      </div>
      {error && <span className="cms-error">{error}</span>}
    </div>
  );
}

// ---------- FORM COMPONENT WITH LIVE ACADEMIC CASCADING HIERARCHY ----------
function ExamForm({
  campusId = "",
  exams,
  schedules,
  editId,
  boards = [],
  academicYears = [],
  academicLevels = [],
  groups = [],
  programs = [],
  masterPatterns = [],
  examTypes = [],
  rooms = [],
  faculty = [],
  showToast,
  onSave,
  onCancel,
}) {
  const [formRoute, setFormRoute] = useSearchParams();
  const academicCtx = useAcademicContext();
  const {
    selectedBoard = null,
    selectedBoardId = null,
    selectedAcademicYear = null,
    selectedAcademicYearId = null,
    academicYears: contextAcademicYears = [],
  } = academicCtx;

  const existing = exams.find((e) => String(e.id) === String(editId));

  const initialGroupProgramSelections = useMemo(() => {
    if (!existing) return {};
    if (existing.groupProgramSelections && typeof existing.groupProgramSelections === "object" && !Array.isArray(existing.groupProgramSelections) && Object.keys(existing.groupProgramSelections).length > 0) {
      return existing.groupProgramSelections;
    }
    if (Array.isArray(existing.groupProgramSelections) && existing.groupProgramSelections.length > 0) {
      const map = {};
      existing.groupProgramSelections.forEach((item) => {
        if (item && item.groupId) {
          map[String(item.groupId)] = (item.programIds || []).map(String);
        }
      });
      if (Object.keys(map).length > 0) return map;
    }
    const resolvedGids = ensureArray(existing.groupIds || (existing.groupId ? [existing.groupId] : [])).map(String).filter(Boolean);
    const resolvedPids = ensureArray(existing.programIds || (existing.programId ? [existing.programId] : [])).map(String).filter(Boolean);
    if (resolvedGids.length > 0 && resolvedPids.length > 0) {
      const map = {};
      resolvedGids.forEach((gid) => {
        map[gid] = [...resolvedPids];
      });
      return map;
    }
    return {};
  }, [existing]);

  const contextBoardId = useMemo(() => {
    const raw = selectedBoardId ?? (selectedBoard?.boardId ?? selectedBoard?.id);
    return raw ? normalizeId(raw) : "";
  }, [selectedBoardId, selectedBoard]);

  const contextYearId = useMemo(() => {
    const raw = selectedAcademicYearId ?? (selectedAcademicYear?.academicYearId ?? selectedAcademicYear?.id);
    return raw ? normalizeId(raw) : "";
  }, [selectedAcademicYearId, selectedAcademicYear]);

  const isContextBoardActive = useMemo(() => {
    if (!contextBoardId) return false;
    if (boards.length === 0) return true;
    return boards.some((b) => normalizeId(b.id) === contextBoardId);
  }, [boards, contextBoardId]);

  const defaultBoardId = useMemo(() => {
    if (!contextBoardId) return "";
    if (boards.length > 0 && !boards.some((b) => normalizeId(b.id) === contextBoardId)) {
      return "";
    }
    return contextBoardId;
  }, [boards, contextBoardId]);

  const availableYears = useMemo(() => {
    const list = [...ensureArray(academicYears), ...ensureArray(contextAcademicYears)];
    if (selectedAcademicYear) {
      const curId = normalizeId(selectedAcademicYearId ?? selectedAcademicYear.id);
      const curName = selectedAcademicYear.name || selectedAcademicYear.code || selectedAcademicYear.academicYearName;
      if (curId && !list.some((y) => normalizeId(y.id) === curId)) {
        list.unshift({ id: curId, name: curName || `Academic Year ${curId}`, code: curName || `Academic Year ${curId}` });
      }
    }
    if (existing) {
      const exYearId = normalizeId(existing.yearId ?? existing.academicYearId);
      const exYearName = existing.academicYearName || existing.yearName || nameOf(academicYears, exYearId) || `Academic Year ${exYearId}`;
      if (exYearId && !list.some((y) => normalizeId(y.id) === exYearId)) {
        list.unshift({ id: exYearId, name: exYearName, code: exYearName });
      }
    }
    const seen = new Set();
    return list.filter((y) => {
      const k = normalizeId(y.id);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [academicYears, contextAcademicYears, selectedAcademicYear, selectedAcademicYearId, existing]);

  const defaultYearId = useMemo(() => {
    return contextYearId || "";
  }, [contextYearId]);

  const [formYears, setFormYears] = useState(availableYears);
  const [formLevels, setFormLevels] = useState([]);
  const [formGroups, setFormGroups] = useState([]);
  const [formGroupsLoading, setFormGroupsLoading] = useState(false);
  const [formGroupsError, setFormGroupsError] = useState("");
  const [formPrograms, setFormPrograms] = useState([]);
  const [formEligibleSubjects, setFormEligibleSubjects] = useState([]);
  const [subjectsLoading, setSubjectsLoading] = useState(false);
  const [subjectsError, setSubjectsError] = useState(null);
  const [hierarchyLoading, setHierarchyLoading] = useState(false);
  const [hierarchyError, setHierarchyError] = useState(null);
  const subjectRequestSeqRef = useRef("");
  const originalBackendRecordRef = useRef(null);
  const [loadingInitialData, setLoadingInitialData] = useState(Boolean(editId));

  const initialLevelIds = useMemo(() => {
    if (!existing) return [];
    const raw =
      (existing.levelIds?.length ? existing.levelIds : null) ??
      (existing.academicLevelIds?.length ? existing.academicLevelIds : null) ??
      (existing.levelId ? [existing.levelId] : null) ??
      (existing.academicLevelId ? [existing.academicLevelId] : null) ??
      (Array.isArray(existing.academicLevels) ? existing.academicLevels.map((l) => l.id || l.academicLevelId) : null);
    const ids = ensureArray(raw).map(normalizeId).filter(Boolean);
    if (ids.length > 0) return ids;
    if (existing.academicLevelName || existing.levelName) {
      const targetName = String(existing.academicLevelName || existing.levelName).trim().toLowerCase();
      const matched = (academicLevels || []).find(
        (l) => String(l.name || l.academicLevelName || "").trim().toLowerCase() === targetName,
      );
      if (matched) return [normalizeId(matched.id)];
    }
    return [];
  }, [existing, academicLevels]);

  const initialGroupPatterns = useMemo(() => {
    if (!existing) return {};
    const map = { ...(existing.selectedGroupPatterns || {}) };
    const pat = existing.examPattern || existing.pattern;
    if (pat) {
      const gids = ensureArray(existing.groupIds || (existing.groupId ? [existing.groupId] : []));
      gids.forEach((gid) => {
        const k = normalizeId(gid);
        if (!map[k] || !map[k].length) map[k] = [pat];
      });
    }
    return map;
  }, [existing]);

  const initialCategory = useMemo(() => {
    if (!existing) return "";
    const cat = existing.examCategory || "";
    if (["regular", "objective"].includes(cat.toLowerCase())) {
      return cat.charAt(0).toUpperCase() + cat.slice(1).toLowerCase();
    }
    if (isCombinedExamination(existing)) {
      return "Objective";
    }
    return "Others";
  }, [existing]);

  const initialCustomCategory = useMemo(() => {
    if (!existing) return "";
    const cat = existing.examCategory || "";
    if (["regular", "objective"].includes(cat.toLowerCase())) {
      return existing.customCategoryName || "";
    }
    return existing.customCategoryName || cat;
  }, [existing]);

  const [examCodePreview, setExamCodePreview] = useState("");



  const [form, setForm] = useState(() =>
    existing
      ? {
        ...existing,
        campusId: normalizeId(existing.campusId || campusId || "1"),
        boardId: normalizeId(existing.boardId || defaultBoardId),
        yearId: normalizeId(existing.yearId ?? existing.academicYearId ?? defaultYearId),
        academicYearId: normalizeId(existing.yearId ?? existing.academicYearId ?? defaultYearId),
        examCategory: initialCategory,
        customCategoryName: initialCustomCategory,
        levelIds: initialLevelIds,
        levelId: initialLevelIds[0] || "",
        groupIds: existing.groupIds || (existing.groupId ? [existing.groupId] : []),
        programIds: existing.programIds || (existing.programId ? [existing.programId] : []),
        selectedSubjectIds: existing.selectedSubjectIds || [],
        groupProgramSelections: initialGroupProgramSelections,
        selectedGroupPatterns: initialGroupPatterns,
        examPattern: existing.examPattern || existing.pattern || "",
        examType: existing.examType || "",
      }
      : {
        campusId: normalizeId(campusId || "1"),
        code: "",
        name: "",
        examCategory: "", // MANUAL SELECTION ONLY: starts empty so user must explicitly choose
        customCategoryName: "",
        boardId: defaultBoardId,
        yearId: defaultYearId,
        academicYearId: defaultYearId,
        levelId: "",
        levelIds: [],
        groupId: "",
        groupIds: [],
        programId: "",
        programIds: [],
        selectedSubjectIds: [],
        groupProgramSelections: {},
        selectedGroupPatterns: {},
        examPattern: "",
        examType: "",
        startDate: "",
        endDate: "",
        description: "",
        status: "DRAFT",
      },
  );

  useEffect(() => {
    if (existing) {
      setExamCodePreview("");
      return;
    }
    let active = true;
    const targetCampus = Number(campusId) || 1;
    const bName = nameOf(boards, form.boardId, "");
    const ayName = nameOf(academicYears, form.yearId, "");

    // Clear the previous campus' cached code before requesting the new preview.
    setExamCodePreview("");
    setForm((prev) => ({ ...prev, code: "" }));
    const loadPreview = async () => {
      try {
        const seriesData = await getExamCodeSeries(targetCampus, bName !== "—" ? bName : "", ayName !== "—" ? ayName : "");
        if (!active) return;
        const preview = getExamCodePreview(seriesData);
        if (preview && String(preview) !== "0000") {
          const code = String(preview);
          setExamCodePreview(code);
          setForm((prev) => ({ ...prev, code }));
        }
      } catch {
        // Keep the code empty when number-series lookup fails; save retries it.
      }
    };
    loadPreview();
    return () => {
      active = false;
    };
  }, [existing, campusId, form.boardId, form.yearId, boards, academicYears]);

  useEffect(() => {
    if (existing) return;
    setForm((previous) => {
      const nextBoardId = defaultBoardId || "";
      const nextYearId = defaultYearId || "";

      // If context board changes or clears:
      if (normalizeId(previous.boardId) !== normalizeId(nextBoardId)) {
        return {
          ...previous,
          boardId: nextBoardId,
          yearId: nextYearId,
          levelId: "",
          levelIds: [],
          groupId: "",
          groupIds: [],
          programId: "",
          programIds: [],
          selectedSubjectIds: [],
          groupProgramSelections: {},
          selectedGroupPatterns: {},
        };
      }

      // If only context year changes:
      if (normalizeId(previous.yearId) !== normalizeId(nextYearId)) {
        return {
          ...previous,
          yearId: nextYearId,
        };
      }

      return previous;
    });
  }, [defaultBoardId, defaultYearId, existing]);

  // Load fresh examination details and schedule subjects from backend when editing
  useEffect(() => {
    if (!editId) {
      originalBackendRecordRef.current = null;
      setLoadingInitialData(false);
      return;
    }
    let active = true;
    const fetchFreshExamData = async () => {
      try {
        setLoadingInitialData(true);
        const [examRes, schedRes] = await Promise.allSettled([
          apiClient.get(`/api/v1/examinations/${editId}`),
          apiClient.get(`/api/v1/examinations/${editId}/schedules`),
        ]);
        if (!active) return;

        let rawEntity = null;
        if (examRes.status === "fulfilled") {
          rawEntity = examRes.value?.data?.data ?? examRes.value?.data ?? examRes.value;
        }

        let rawScheds = [];
        if (schedRes.status === "fulfilled") {
          rawScheds = unwrap(schedRes.value);
        }

        const freshRecord = rawEntity && typeof rawEntity === "object" && !Array.isArray(rawEntity)
          ? normalizeExamRecord(rawEntity)
          : existing;

        if (freshRecord) {
          originalBackendRecordRef.current = freshRecord;

          let schedSubjectIds = [];
          if (Array.isArray(rawScheds) && rawScheds.length > 0) {
            schedSubjectIds = [
              ...new Set(
                rawScheds.flatMap((s) => [s.subjectId, ...(s.includedSubjectIds || [])])
                  .filter(Boolean)
                  .map(normalizeId)
              )
            ];
          }

          const resolvedSubjects = [
            ...new Set([
              ...(freshRecord.selectedSubjectIds || []).map(normalizeId),
              ...schedSubjectIds
            ])
          ];

          const resolvedLevelIds = (freshRecord.levelIds && freshRecord.levelIds.length > 0)
            ? freshRecord.levelIds
            : initialLevelIds;

          const resolvedGroupIds = (freshRecord.groupIds && freshRecord.groupIds.length > 0)
            ? freshRecord.groupIds
            : ensureArray(freshRecord.groupId ? [freshRecord.groupId] : []);

          setForm((prev) => ({
            ...prev,
            ...freshRecord,
            campusId: normalizeId(freshRecord.campusId || campusId || "1"),
            boardId: normalizeId(freshRecord.boardId || defaultBoardId),
            yearId: normalizeId(freshRecord.yearId ?? freshRecord.academicYearId ?? defaultYearId),
            academicYearId: normalizeId(freshRecord.yearId ?? freshRecord.academicYearId ?? defaultYearId),
            name: freshRecord.name || prev.name,
            code: freshRecord.code || prev.code,
            examCode: freshRecord.examCode || prev.examCode,
            examCategory: freshRecord.examCategory || prev.examCategory,
            customCategoryName: freshRecord.customCategoryName || prev.customCategoryName,
            levelIds: resolvedLevelIds,
            levelId: resolvedLevelIds[0] || "",
            groupIds: resolvedGroupIds,
            groupId: resolvedGroupIds[0] || "",
            programIds: freshRecord.programIds || prev.programIds,
            programId: freshRecord.programId || prev.programId,
            selectedSubjectIds: resolvedSubjects.length > 0 ? resolvedSubjects : prev.selectedSubjectIds,
            groupProgramSelections: Object.keys(freshRecord.groupProgramSelections || {}).length > 0
              ? freshRecord.groupProgramSelections
              : initialGroupProgramSelections,
            selectedGroupPatterns: Object.keys(freshRecord.selectedGroupPatterns || {}).length > 0
              ? freshRecord.selectedGroupPatterns
              : initialGroupPatterns,
            startDate: canonicalDate(freshRecord.startDate) || prev.startDate,
            endDate: canonicalDate(freshRecord.endDate) || prev.endDate,
            examPattern: freshRecord.examPattern || prev.examPattern,
            examType: freshRecord.examType || prev.examType,
            description: freshRecord.description !== undefined ? freshRecord.description : prev.description,
            status: freshRecord.status || prev.status,
            scheduleMode: freshRecord.scheduleMode || prev.scheduleMode,
          }));
        }
      } catch (err) {
        // Keep in-memory form values if backend fetch fails
      } finally {
        if (active) setLoadingInitialData(false);
      }
    };
    fetchFreshExamData();
    return () => { active = false; };
  }, [editId, campusId, defaultBoardId, defaultYearId, existing, initialGroupPatterns, initialGroupProgramSelections, initialLevelIds]);

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const isSubmittingRef = useRef(false);
  const todayStr = new Date().toISOString().split("T")[0];

  const groupLevelKey = JSON.stringify(form.levelIds || []);
  // Resolve hierarchy against backend records for the selected board.
  useEffect(() => {
    let active = true;
    if (!form.boardId) {
      setFormLevels([]);
      setFormGroups([]);
      setHierarchyLoading(false);
      setHierarchyError(null);
      return;
    }

    setHierarchyLoading(true);
    setHierarchyError(null);

    const load = async () => {
      try {
        const [yearsResponse, levelsResponse] = await Promise.allSettled([
          apiClient.get("/api/v1/academic-years", {
            params: {
              ...(campusId ? { campusId, CampusId: campusId } : {}),
              boardId: form.boardId,
              BoardId: form.boardId,
              isActive: true,
            },
          }),
          apiClient.get("/api/v1/academic-levels", {
            params: {
              ...(campusId ? { campusId, CampusId: campusId } : {}),
              boardId: form.boardId,
              BoardId: form.boardId,
            },
          }),
        ]);
        if (!active) return;

        const belongsToBoard = (item) => item && item.isActive !== false && (!item.boardId || normalizeId(item.boardId) === normalizeId(form.boardId));

        // Process years
        if (yearsResponse.status === "fulfilled") {
          const unwrappedYears = unwrap(yearsResponse.value).filter(belongsToBoard).map((year) => ({
            ...year,
            id: normalizeId(year.academicYearId ?? year.id),
            name: year.academicYearName ?? year.yearName ?? year.name,
          }));
          if (selectedAcademicYear) {
            const curId = normalizeId(selectedAcademicYearId ?? selectedAcademicYear.id);
            const curName = selectedAcademicYear.name || selectedAcademicYear.code || selectedAcademicYear.academicYearName;
            if (curId && !unwrappedYears.some((y) => normalizeId(y.id) === curId)) {
              unwrappedYears.unshift({ id: curId, name: curName || `Academic Year ${curId}`, code: curName || `Academic Year ${curId}` });
            }
          }
          if (existing) {
            const exYearId = normalizeId(existing.yearId ?? existing.academicYearId);
            const exYearName = existing.academicYearName || existing.yearName || nameOf(academicYears, exYearId) || `Academic Year ${exYearId}`;
            if (exYearId && !unwrappedYears.some((y) => normalizeId(y.id) === exYearId)) {
              unwrappedYears.unshift({ id: exYearId, name: exYearName, code: exYearName });
            }
          }
          setFormYears(unwrappedYears);
        }

        // Process levels
        if (levelsResponse.status === "fulfilled") {
          const unwrappedLevels = unwrap(levelsResponse.value).filter(belongsToBoard).map((level) => ({
            ...level,
            id: normalizeId(level.academicLevelId ?? level.id),
            name: level.academicLevelName ?? level.levelName ?? level.name,
          }));
          if (existing) {
            const exLevelIds = ensureArray(existing.levelIds || existing.academicLevelIds || (existing.levelId ? [existing.levelId] : [])).map(normalizeId);
            exLevelIds.forEach((lid) => {
              if (lid && !unwrappedLevels.some((l) => normalizeId(l.id) === lid)) {
                const lName = nameOf(academicLevels, lid) || existing.academicLevelName || `Academic Level ${lid}`;
                unwrappedLevels.push({ id: lid, name: lName });
              }
            });
          }
          setFormLevels(unwrappedLevels);
        } else {
          setFormLevels([]);
          setHierarchyError("Failed to load academic levels for the selected Board.");
        }

      } catch (error) {
        if (active) {
          setFormLevels([]);
          setFormGroups([]);
          setHierarchyError(getApiErrorMessage(error) || "Failed to load hierarchy.");
          showToast?.(getApiErrorMessage(error) || "Failed to load the selected Board's academic hierarchy.", "error");
        }
      } finally {
        if (active) setHierarchyLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [campusId, form.boardId, selectedAcademicYear, selectedAcademicYearId, showToast, existing, academicYears, academicLevels]);

    useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (!form.boardId) {
      setFormGroups([]);
      setFormGroupsLoading(false);
      return;
    }
    setFormGroupsError("");
    setFormGroupsLoading(true);

    const loadFormGroups = async () => {
      try {
        let rows = [];
        // 1. Try board-specific endpoint
        try {
          const res = await apiClient.get(`/api/v1/groups/board/${encodeURIComponent(form.boardId)}`, {
            params: {
              isActive: true,
            },
            signal: controller.signal,
          });
          const raw = unwrap(res);
          if (Array.isArray(raw) && raw.length > 0) rows = raw;
        } catch {
          // fallback
        }

        // 2. Try general groups endpoint
        if (!rows.length) {
          try {
            const res = await apiClient.get("/api/v1/groups", {
              params: { boardId: form.boardId, isActive: true },
              signal: controller.signal,
            });
            const raw = unwrap(res);
            if (Array.isArray(raw) && raw.length > 0) rows = raw;
          } catch {
            // fallback
          }
        }

        // 3. Fallback to groups prop passed from parent
        if (!rows.length && Array.isArray(groups) && groups.length > 0) {
          rows = groups;
        }

        if (!active) return;

        const mapped = rows.map((g) => {
          const gid = normalizeId(g.groupId ?? g.id);
          const name = g.groupName ?? g.name ?? (g.groupCode ? `Group ${g.groupCode}` : `Group ${gid}`);
          const code = g.groupCode ?? g.code ?? name;
          const progs = ensureArray(g.programs).map((p) => ({
            id: normalizeId(p.programId ?? p.id),
            name: p.programName ?? p.name ?? "",
            code: p.programCode ?? p.code ?? p.programName ?? "",
            groupId: gid,
            candidateStrength: Number(p.candidateStrength ?? p.strength ?? p.capacity) || 0,
            capacity: Number(p.capacity ?? p.candidateStrength) || 0,
            isActive: p.isActive !== false,
            objectivePatternCodes: p.objectivePatternCodes || [],
          }));
          return {
            ...g,
            id: gid,
            groupId: gid,
            name,
            groupName: name,
            code,
            groupCode: code,
            boardId: normalizeId(g.boardId),
            programs: progs,
            isActive: g.isActive !== false,
          };
        }).filter((g) => g.id);

        setFormGroups(mapped);

        // Pre-populate formPrograms with programs from the groups
        const initialProgs = mapped.flatMap((g) => g.programs || []);
        if (initialProgs.length > 0) {
          setFormPrograms((prev) => {
            const map = new Map();
            prev.forEach((p) => map.set(`${normalizeId(p.groupId)}_${normalizeId(p.id)}`, p));
            initialProgs.forEach((p) => map.set(`${normalizeId(p.groupId)}_${normalizeId(p.id)}`, p));
            return Array.from(map.values());
          });
        }
      } catch (error) {
        if (active) {
          if (Array.isArray(groups) && groups.length > 0) {
            setFormGroups(groups);
          } else {
            setFormGroupsError(getApiErrorMessage(error) || "Unable to load groups.");
          }
        }
      } finally {
        if (active) setFormGroupsLoading(false);
      }
    };

    loadFormGroups();
    return () => { active = false; controller.abort(); };
  }, [campusId, form.boardId, groups]);

  useEffect(() => {
    if (availableYears.length > 0) {
      setFormYears((prev) => {
        const merged = [...prev];
        availableYears.forEach((y) => {
          if (!merged.some((m) => normalizeId(m.id) === normalizeId(y.id))) {
            merged.push(y);
          }
        });
        return merged;
      });
    }
  }, [availableYears]);

  useEffect(() => {
    if (existing) return;
    const targetYearId = defaultYearId || normalizeId(selectedAcademicYearId ?? selectedAcademicYear?.id);
    if (!targetYearId) return;
    setForm((previous) => (previous.yearId === targetYearId ? previous : { ...previous, yearId: targetYearId }));
  }, [defaultYearId, selectedAcademicYearId, selectedAcademicYear, existing]);

  const availableGroups = useMemo(() => formGroups.filter((group) =>
    form.boardId && group.isActive !== false && (!group.boardId || normalizeId(group.boardId) === normalizeId(form.boardId))
  ), [formGroups, form.boardId]);

  const preferredGroupTab = useMemo(() => {
    if (existing) {
      const gid = existing.groupIds?.[0] || existing.groupId;
      if (gid) return normalizeId(gid);
    }
    return availableGroups[0]?.id || "";
  }, [existing, availableGroups]);

  // Group Tabs active tab state in Creation Form
  const [activeGroupTab, setActiveGroupTab] = useState(() => preferredGroupTab);

  useEffect(() => {
    if (availableGroups.length > 0) {
      const configuredGid = (form.groupIds || []).find((gid) =>
        availableGroups.some((g) => normalizeId(g.id) === normalizeId(gid)),
      );
      if (!activeGroupTab || !availableGroups.some((g) => normalizeId(g.id) === normalizeId(activeGroupTab))) {
        setActiveGroupTab(configuredGid ? normalizeId(configuredGid) : availableGroups[0].id);
      }
    }
  }, [availableGroups, activeGroupTab, form.groupIds]);

  const activeGroupObj = useMemo(() => {
    if (!availableGroups.length) return null;
    return availableGroups.find((g) => normalizeId(g.id) === normalizeId(activeGroupTab)) || availableGroups[0];
  }, [availableGroups, activeGroupTab]);

  // Group-scoped program selection helpers:
  const getSelectedProgramsForGroup = useCallback(
    (groupId) => {
      const gIdStr = String(groupId);
      const sel = form.groupProgramSelections || {};
      if (Array.isArray(sel)) {
        const found = sel.find((entry) => String(entry.groupId) === gIdStr);
        return found ? (found.programIds || []).map(String) : [];
      }
      return (sel[gIdStr] || []).map(String);
    },
    [form.groupProgramSelections],
  );

  const isProgramSelectedInGroup = useCallback(
    (groupId, programId) => {
      const progs = getSelectedProgramsForGroup(groupId);
      return progs.includes(String(programId));
    },
    [getSelectedProgramsForGroup],
  );

  const getGroupProgramCount = useCallback(
    (groupId) => {
      return getSelectedProgramsForGroup(groupId).length;
    },
    [getSelectedProgramsForGroup],
  );

  const toggleProgramInGroup = (groupId, programId) => {
    const gIdStr = String(groupId);
    const pIdStr = String(programId);
    setForm((prev) => {
      const currentMap = { ...(prev.groupProgramSelections && !Array.isArray(prev.groupProgramSelections) ? prev.groupProgramSelections : {}) };
      if (Array.isArray(prev.groupProgramSelections)) {
        prev.groupProgramSelections.forEach((entry) => {
          if (entry && entry.groupId) currentMap[String(entry.groupId)] = (entry.programIds || []).map(String);
        });
      }
      const existingInGroup = currentMap[gIdStr] || [];
      const updatedInGroup = existingInGroup.includes(pIdStr)
        ? existingInGroup.filter((id) => id !== pIdStr)
        : [...existingInGroup, pIdStr];

      if (updatedInGroup.length > 0) {
        currentMap[gIdStr] = updatedInGroup;
      } else {
        delete currentMap[gIdStr];
      }

      const activeGroupIds = Object.keys(currentMap);
      const allSelectedProgramIds = [...new Set(Object.values(currentMap).flat())];

      return {
        ...prev,
        groupProgramSelections: currentMap,
        selectedSubjectIds: prev.selectedSubjectIds || [],
        selectedGroupPatterns: prev.selectedGroupPatterns || {},
        examPattern: prev.examPattern || "",
        groupIds: activeGroupIds,
        programIds: allSelectedProgramIds,
        groupId: activeGroupIds[0] || "",
        programId: allSelectedProgramIds[0] || "",
      };
    });
    setErrors((prev) => ({ ...prev, groupIds: undefined, programIds: undefined }));
  };

  const selectAllProgramsForGroup = (groupId) => {
    const gIdStr = String(groupId);
    const targetGroup = availableGroups.find((g) => String(g.id) === gIdStr) || { id: groupId };
    const groupProgs = getProgramsForGroup(targetGroup);
    const allProgIds = groupProgs.map((p) => String(p.id));

    setForm((prev) => {
      const currentMap = { ...(prev.groupProgramSelections && !Array.isArray(prev.groupProgramSelections) ? prev.groupProgramSelections : {}) };
      if (Array.isArray(prev.groupProgramSelections)) {
        prev.groupProgramSelections.forEach((entry) => {
          if (entry && entry.groupId) currentMap[String(entry.groupId)] = (entry.programIds || []).map(String);
        });
      }
      const existingInGroup = currentMap[gIdStr] || [];
      const allSelected = allProgIds.length > 0 && allProgIds.every((pid) => existingInGroup.includes(pid));

      if (allSelected) {
        delete currentMap[gIdStr];
      } else {
        currentMap[gIdStr] = allProgIds;
      }

      const activeGroupIds = Object.keys(currentMap);
      const allSelectedProgramIds = [...new Set(Object.values(currentMap).flat())];

      return {
        ...prev,
        groupProgramSelections: currentMap,
        selectedSubjectIds: prev.selectedSubjectIds || [],
        selectedGroupPatterns: prev.selectedGroupPatterns || {},
        examPattern: prev.examPattern || "",
        groupIds: activeGroupIds,
        programIds: allSelectedProgramIds,
        groupId: activeGroupIds[0] || "",
        programId: allSelectedProgramIds[0] || "",
      };
    });
    setErrors((prev) => ({ ...prev, groupIds: undefined, programIds: undefined }));
  };

  // Load programs for all configured groups
  const groupIdsToFetchPrograms = useMemo(() => {
    const set = new Set();
    if (activeGroupTab) set.add(normalizeId(activeGroupTab));
    ensureArray(form.groupIds).forEach((gid) => gid && set.add(normalizeId(gid)));
    if (existing) {
      ensureArray(existing.groupIds).forEach((gid) => gid && set.add(normalizeId(gid)));
      if (existing.groupId) set.add(normalizeId(existing.groupId));
    }
    return Array.from(set);
  }, [activeGroupTab, form.groupIds, existing]);

  const groupIdsToFetchKey = useMemo(() => [...groupIdsToFetchPrograms].sort().join(","), [groupIdsToFetchPrograms]);

  useEffect(() => {
    if (!groupIdsToFetchPrograms.length || !form.boardId) return;
    let active = true;

    Promise.allSettled(
      groupIdsToFetchPrograms.map((gid) =>
        apiClient.get("/api/v1/groups/" + gid + "/programs").then((response) => {
          return unwrap(response)
            .filter((program) => program.isActive !== false && (!program.groupId || normalizeId(program.groupId) === normalizeId(gid)))
            .map((program) => ({
              ...program,
              id: normalizeId(program.programId ?? program.id),
              groupId: normalizeId(gid),
              name: program.programName ?? program.name,
              code: program.programCode ?? program.code,
            }));
        })
      )
    ).then((results) => {
      if (!active) return;
      const loaded = results
        .filter((r) => r.status === "fulfilled")
        .flatMap((r) => r.value);
      setFormPrograms((previous) => {
        const map = new Map();
        previous.forEach((p) => map.set(`${normalizeId(p.groupId)}_${normalizeId(p.id)}`, p));
        loaded.forEach((p) => map.set(`${normalizeId(p.groupId)}_${normalizeId(p.id)}`, p));
        return Array.from(map.values());
      });
      if (existing) {
        const isAll = !existing.programId || String(existing.programName || "").trim().toLowerCase() === "all programs";
        if (isAll) {
          setForm((prev) => {
            const currentMap = { ...(prev.groupProgramSelections && !Array.isArray(prev.groupProgramSelections) ? prev.groupProgramSelections : {}) };
            const effectiveGids = ensureArray(prev.groupIds || (existing.groupIds || (existing.groupId ? [existing.groupId] : []))).map(normalizeId).filter(Boolean);
            let mapChanged = false;
            effectiveGids.forEach((gid) => {
              if (!currentMap[gid] || currentMap[gid].length === 0) {
                const groupProgs = loaded.filter((p) => normalizeId(p.groupId) === gid).map((p) => String(p.id));
                if (groupProgs.length > 0) {
                  currentMap[gid] = groupProgs;
                  mapChanged = true;
                }
              }
            });
            if (!mapChanged) return prev;
            const allSelectedPids = [...new Set(Object.values(currentMap).flat())];
            return {
              ...prev,
              groupProgramSelections: currentMap,
              programIds: allSelectedPids,
              programId: allSelectedPids[0] || "",
            };
          });
        }
      }
    }).catch((error) => {
      if (active) showToast?.(getApiErrorMessage(error) || "Failed to load programs for the selected Groups.", "error");
    });

    return () => { active = false; };
  }, [groupIdsToFetchKey, groupIdsToFetchPrograms, form.boardId, showToast, existing]);

    const getProgramsForGroup = useCallback((group) => {
    if (!group) return [];
    const gid = normalizeId(group.id || group.groupId);

    // 1. Direct programs from group definition (e.g. Regular for BIPC, CA Foundation for CEC, JEE for MPC)
    const fromGroup = ensureArray(group.programs).filter((p) => p && p.isActive !== false).map((p) => ({
      ...p,
      id: normalizeId(p.programId ?? p.id),
      groupId: gid,
      name: p.programName ?? p.name ?? "",
      code: p.programCode ?? p.code ?? p.programName ?? "",
    }));
    if (fromGroup.length > 0) return fromGroup;

    // 2. Programs loaded in formPrograms for this specific group
    const fromForm = formPrograms.filter((program) =>
      program.isActive !== false && normalizeId(program.groupId) === gid
    );
    if (fromForm.length > 0) return fromForm;

    return [];
  }, [formPrograms]);

  const handleGroupTabClick = (groupId) => {
    const targetId = normalizeId(groupId);
    if (!targetId) return;
    setActiveGroupTab(targetId);
  };

  // 4. Context Subject Fetching
  const levelIdsKey = useMemo(
    () => (form.levelIds || []).map(normalizeId).sort().join(","),
    [form.levelIds],
  );

    const groupsToFetch = useMemo(() => {
    const set = new Set();
    Object.keys(form.groupProgramSelections || {}).forEach((gid) => {
      if ((form.groupProgramSelections[gid] || []).length > 0) set.add(normalizeId(gid));
    });
    ensureArray(form.groupIds).forEach((gid) => gid && set.add(normalizeId(gid)));
    if (form.groupId) set.add(normalizeId(form.groupId));
    if (activeGroupTab) set.add(normalizeId(activeGroupTab));
    if (set.size === 0 && availableGroups.length > 0) {
      availableGroups.forEach((g) => set.add(normalizeId(g.id)));
    }
    return Array.from(set);
  }, [form.groupProgramSelections, form.groupIds, form.groupId, activeGroupTab, availableGroups]);

  const groupsToFetchKey = useMemo(() => [...groupsToFetch].sort().join(","), [groupsToFetch]);

  useEffect(() => {
    if (!form.boardId || !groupsToFetch.length || !levelIdsKey) {
      setFormEligibleSubjects([]);
      setSubjectsLoading(false);
      setSubjectsError(null);
      return;
    }
    let active = true;
    setSubjectsLoading(true);
    setSubjectsError(null);

    const currentReqKey = `${form.boardId}_${groupsToFetchKey}_${levelIdsKey}`;
    subjectRequestSeqRef.current = currentReqKey;

    const fetchSubjects = async () => {
      try {
        const promises = [];
        groupsToFetch.forEach((gid) => {
          (form.levelIds || []).forEach((lid) => {
            promises.push(
              apiClient
                .get("/api/v1/subjects/context", {
                  params: {
                    boardId: form.boardId,
                    groupId: gid,
                    academicLevelId: lid,
                  },
                })
                .then((res) => ({ res, gid, lid }))
                .catch(() =>
                  apiClient
                    .get("/api/v1/subjects", {
                      params: {
                        boardId: form.boardId,
                        groupId: gid,
                        academicLevelId: lid,
                      },
                    })
                    .then((res) => ({ res, gid, lid }))
                )
            );
          });
        });

        const results = await Promise.all(promises);
        if (!active || subjectRequestSeqRef.current !== currentReqKey) return;

        const subjectsById = new Map();

        results.forEach(({ res, gid, lid }) => {
          const rawSubjects = unwrap(res);
          rawSubjects.forEach((s) => {
            const sid = normalizeId(s.subjectId ?? s.id);
            if (!sid) return;

            const sLevelIds = ensureArray(s.academicLevelIds || (s.academicLevelId ? [s.academicLevelId] : [lid])).map(normalizeId);
            const sGroupIds = ensureArray(s.groupIds || (s.groupId ? [s.groupId] : (s.group ? [s.group.groupId || s.group.id] : [gid]))).map(normalizeId);

            if (subjectsById.has(sid)) {
              const existing = subjectsById.get(sid);
              existing.academicLevelIds = Array.from(new Set([...existing.academicLevelIds, ...sLevelIds, lid].filter(Boolean)));
              existing.groupIds = Array.from(new Set([...existing.groupIds, ...sGroupIds, gid].filter(Boolean)));
              existing.programIds = Array.from(new Set([...existing.programIds, ...(s.programIds || (s.programId ? [s.programId] : [])).map(normalizeId)].filter(Boolean)));
              existing.facultyIds = Array.from(new Set([...existing.facultyIds, ...(s.facultyIds || (s.facultyId ? [s.facultyId] : [])).map(normalizeId)].filter(Boolean)));
            } else {
              subjectsById.set(sid, {
                ...s,
                id: sid,
                name: s.subjectName ?? s.name,
                code: s.subjectCode ?? s.code ?? "",
                academicLevelIds: sLevelIds.includes(lid) ? sLevelIds : [...sLevelIds, lid],
                groupIds: sGroupIds.includes(gid) ? sGroupIds : [...sGroupIds, gid],
                programIds: (s.programIds || (s.programId ? [s.programId] : [])).map(normalizeId),
                facultyIds: (s.facultyIds || (s.facultyId ? [s.facultyId] : [])).map(normalizeId),
                isActive: s.isActive !== false,
              });
            }
          });
        });

        const allMapped = Array.from(subjectsById.values());
        setFormEligibleSubjects(allMapped);
        setSubjectsLoading(false);
        setForm((prev) => {
          if (!prev.selectedSubjectIds || prev.selectedSubjectIds.length === 0) {
            const eligible = getEligibleSubjects(prev, allMapped);
            return {
              ...prev,
              selectedSubjectIds: eligible.map((s) => normalizeId(s.id)),
            };
          }
          return prev;
        });
      } catch (err) {
        if (active && subjectRequestSeqRef.current === currentReqKey) {
          setSubjectsError(getApiErrorMessage(err) || "Failed to load subjects.");
          setSubjectsLoading(false);
          showToast?.(getApiErrorMessage(err) || "Failed to load subjects.", "error");
        }
      }
    };
    fetchSubjects();
    return () => { active = false; };
  }, [form.boardId, form.levelIds, groupsToFetch, groupsToFetchKey, levelIdsKey, showToast]);

  // Effective exam representation for subject eligibility:
  // If user selected programs, use those groups; otherwise include active group tab so subjects for the active group tab are shown immediately.
  const effectiveExamForEligible = useMemo(() => {
    const activeProgramGids = Object.keys(form.groupProgramSelections || {}).filter(
      (gid) => (form.groupProgramSelections[gid] || []).length > 0
    );
    const formGids = ensureArray(form.groupIds).map(normalizeId).filter(Boolean);
    const currentTabGid = activeGroupTab ? normalizeId(activeGroupTab) : "";

    const selectedGids = activeProgramGids.length > 0
      ? activeProgramGids
      : (formGids.length > 0 ? formGids : (currentTabGid ? [currentTabGid] : []));

    return {
      ...form,
      groupIds: selectedGids,
      programIds: [],
    };
  }, [form, activeGroupTab]);

  const eligibleSubjects = useMemo(
    () => getEligibleSubjects(effectiveExamForEligible, formEligibleSubjects),
    [effectiveExamForEligible, formEligibleSubjects],
  );

  // Group subjects by Academic Level & Group for Tabbed Subject View
  const subjectTabGroups = useMemo(() => {
    if (!eligibleSubjects.length) return [];
    const map = new Map();
    const effectiveGroupIds = (effectiveExamForEligible.groupIds && effectiveExamForEligible.groupIds.length > 0)
      ? effectiveExamForEligible.groupIds.map(normalizeId)
      : (activeGroupTab ? [normalizeId(activeGroupTab)] : availableGroups.map((g) => normalizeId(g.id)));
    const effectiveLevelIds = (form.levelIds && form.levelIds.length > 0)
      ? form.levelIds.map(normalizeId)
      : (formLevels[0]?.id ? [normalizeId(formLevels[0].id)] : []);

    eligibleSubjects.forEach((sub) => {
      const subLevelIds = (sub.academicLevelIds || []).map(normalizeId);
      const subGroupIds = (sub.groupIds || []).map(normalizeId);

      const targetLevels = subLevelIds.length > 0
        ? subLevelIds.filter((lid) => effectiveLevelIds.includes(lid))
        : effectiveLevelIds;
      const targetGroups = subGroupIds.length > 0
        ? subGroupIds.filter((gid) => effectiveGroupIds.includes(gid))
        : effectiveGroupIds;

      targetLevels.forEach((lid) => {
        targetGroups.forEach((gid) => {
          const key = `${lid}_${gid}`;
          if (!map.has(key)) {
            const levelName = nameOf(formLevels, lid).replace(/Intermediate\s*/i, "");
            const groupCode = codeOf(formGroups, gid) || nameOf(formGroups, gid);
            map.set(key, {
              key,
              label: `${levelName || "Year"} - ${groupCode || "Group"}`,
              subjects: [],
            });
          }
          if (!map.get(key).subjects.some((s) => String(s.id) === String(sub.id))) {
            map.get(key).subjects.push(sub);
          }
        });
      });
    });

    if (map.size === 0 && eligibleSubjects.length > 0) {
      return [
        {
          key: "all_eligible",
          label: "Eligible Subjects",
          subjects: eligibleSubjects,
        },
      ];
    }
    return Array.from(map.values());
  }, [eligibleSubjects, effectiveExamForEligible.groupIds, form.levelIds, formLevels, formGroups, activeGroupTab, availableGroups]);

  const [activeSubjectTabKey, setActiveSubjectTabKey] = useState("");

  useEffect(() => {
    if (activeGroupTab && subjectTabGroups.length > 0) {
      const match = subjectTabGroups.find((g) => g.key.endsWith(`_${normalizeId(activeGroupTab)}`));
      if (match) {
        setActiveSubjectTabKey(match.key);
        return;
      }
    }
    if (subjectTabGroups.length > 0) {
      if (!activeSubjectTabKey || !subjectTabGroups.some((g) => g.key === activeSubjectTabKey)) {
        setActiveSubjectTabKey(subjectTabGroups[0].key);
      }
    } else {
      setActiveSubjectTabKey("");
    }
  }, [subjectTabGroups, activeSubjectTabKey, activeGroupTab]);

  const currentSubjectTabGroup = subjectTabGroups.find((g) => g.key === activeSubjectTabKey) || subjectTabGroups[0];

  const combinedExamTypeOptions = useMemo(() => {
    const names = new Set();
    const list = [];
    (examTypes || []).forEach((et) => {
      const name = typeof et === "string" ? et : et?.name || et?.examTypeName || et?.type || "";
      if (name && !names.has(name.toLowerCase())) {
        names.add(name.toLowerCase());
        list.push({ id: name, name });
      }
    });
    list.push({ id: "Others", name: "Others" });
    return list;
  }, [examTypes]);

  const [selectedExamTypeOption, setSelectedExamTypeOption] = useState(() => {
    if (!form.examType) return "";
    const isStandard = combinedExamTypeOptions.some(
      (o) => o.id !== "Others" && o.name.toLowerCase() === form.examType.toLowerCase(),
    );
    return isStandard ? form.examType : "Others";
  });
  const [customExamType, setCustomExamType] = useState(() => {
    if (!form.examType) return "";
    const isStandard = combinedExamTypeOptions.some(
      (o) => o.id !== "Others" && o.name.toLowerCase() === form.examType.toLowerCase(),
    );
    return isStandard ? "" : form.examType;
  });

  const [startDateText, setStartDateText] = useState(() => isoToDdmmyyyy(form.startDate));
  const [endDateText, setEndDateText] = useState(() => isoToDdmmyyyy(form.endDate));
  const startDatePickerRef = useRef(null);
  const endDatePickerRef = useRef(null);

  const openNativeDatePicker = (ref) => {
    const el = ref?.current;
    if (!el) return;
    if (typeof el.showPicker === "function") {
      try {
        el.showPicker();
        return;
      } catch {
        // fallback below
      }
    }
    el.focus();
    el.click();
  };

  useEffect(() => {
    setStartDateText((prev) => {
      const next = isoToDdmmyyyy(form.startDate);
      return next && next !== prev ? next : !form.startDate && ddmmyyyyToIso(prev) ? "" : prev;
    });
  }, [form.startDate]);

  useEffect(() => {
    setEndDateText((prev) => {
      const next = isoToDdmmyyyy(form.endDate);
      return next && next !== prev ? next : !form.endDate && ddmmyyyyToIso(prev) ? "" : prev;
    });
  }, [form.endDate]);

  const handleDateTextInput = (field, raw) => {
    const digits = String(raw || "").replace(/\D/g, "").slice(0, 8);
    let formatted = digits;
    if (digits.length > 4) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    } else if (digits.length > 2) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }
    if (field === "startDate") setStartDateText(formatted);
    else setEndDateText(formatted);

    if (!formatted) {
      change(field, "");
      return;
    }
    if (formatted.length === 10) {
      const iso = ddmmyyyyToIso(formatted);
      if (iso) {
        change(field, iso);
      } else {
        change(field, "");
        setErrors((prev) => ({ ...prev, [field]: "Enter a valid date in dd/mm/yyyy format." }));
      }
    } else {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const availablePatternOptions = useMemo(() => resolveGroupPatterns(activeGroupObj, form.examCategory, masterPatterns), [activeGroupObj, form.examCategory, masterPatterns]);

  const change = (n, v) => {
    if (n === "boardId" || n === "yearId") {
      if (existing) return;
    }
    setForm((x) => {
      if (n === "boardId" && normalizeId(x.boardId) === normalizeId(v)) return x;
      if (n === "yearId" && normalizeId(x.yearId) === normalizeId(v)) return x;
      const next = {
        ...x,
        [n]: v,
        ...(n === "boardId" && normalizeId(x.boardId) !== normalizeId(v)
          ? { yearId: "", levelIds: [], groupIds: [], programIds: [], selectedSubjectIds: [], selectedGroupPatterns: {} }
          : {}),
        ...(n === "groupIds"
          ? {
            programIds: x.programIds.filter((id) =>
              getProgramsForGroups(formPrograms, v, availableGroups).some((p) => normalizeId(p.id) === normalizeId(id)),
            ),
          }
          : {}),
      };

      if (n === "examCategory") {
        if (v === "Objective") {
          next.scheduleMode = "PATTERN_WISE";
        } else if (v === "Regular") {
          next.scheduleMode = "SUBJECT_WISE";
        }
      }

      // Combined examinations (non-Regular) are conducted combinely on a single date, so startDate === endDate
      if (isCombinedExamination(next)) {
        if (n === "startDate") {
          next.endDate = v;
        } else if (n === "endDate") {
          next.endDate = next.startDate || v;
        } else if (n === "examCategory" || n === "customCategoryName") {
          next.endDate = next.startDate;
          // Filter out language subjects from form.selectedSubjectIds when switching to Objective/Combined
          if (Array.isArray(x.selectedSubjectIds) && x.selectedSubjectIds.length > 0) {
            next.selectedSubjectIds = x.selectedSubjectIds.filter((id) => {
              const sub = formEligibleSubjects.find((s) => normalizeId(s.id) === normalizeId(id));
              return !isLanguageSubject(sub);
            });
          }
        }
      }

      if (n === "examCategory" && v !== "Others") {
        next.customCategoryName = "";
      }

      return next;
    });

    setErrors((x) => ({ ...x, [n]: undefined }));
  };

  // Point 6: Single Pattern Selection Rule per Group (single-select behavior while preserving array shape)
  const toggleGroupPattern = (groupId, patternName) => {
    setForm((prev) => {
      const gid = normalizeId(groupId);
      const currentPatterns = prev.selectedGroupPatterns?.[gid] || [];
      const updated = currentPatterns.length === 1 && currentPatterns[0] === patternName ? [] : [patternName];
      const nextGroupPatterns = { ...prev.selectedGroupPatterns, [gid]: updated };

      const firstPattern = Object.values(nextGroupPatterns).flat().filter(Boolean)[0] || prev.examPattern;
      return {
        ...prev,
        selectedGroupPatterns: nextGroupPatterns,
        examPattern: firstPattern,
      };
    });
    setErrors((x) => ({ ...x, examPattern: undefined }));
  };

  const toggleSubjectSelect = (subjectId) => {
    const targetId = normalizeId(subjectId);
    setForm((prev) => {
      const current = ensureArray(prev.selectedSubjectIds).map(normalizeId);
      const exists = current.includes(targetId);
      const updated = exists ? current.filter((id) => id !== targetId) : [...current, targetId];
      return { ...prev, selectedSubjectIds: updated };
    });
    setErrors((x) => ({ ...x, selectedSubjectIds: undefined }));
  };

  const currentTabSubjects = useMemo(() => {
    if (subjectTabGroups.length > 0 && activeSubjectTabKey) {
      const activeGroup = subjectTabGroups.find((g) => g.key === activeSubjectTabKey);
      if (activeGroup?.subjects?.length > 0) return activeGroup.subjects;
    }
    return eligibleSubjects;
  }, [subjectTabGroups, activeSubjectTabKey, eligibleSubjects]);

  const selectAllSubjects = () => {
    const idsToAdd = currentTabSubjects.map((s) => normalizeId(s.id));
    setForm((prev) => {
      const current = ensureArray(prev.selectedSubjectIds).map(normalizeId);
      const merged = Array.from(new Set([...current, ...idsToAdd]));
      return { ...prev, selectedSubjectIds: merged };
    });
    setErrors((x) => ({ ...x, selectedSubjectIds: undefined }));
  };

  const deselectAllSubjects = () => {
    const idsToRemove = new Set(currentTabSubjects.map((s) => normalizeId(s.id)));
    setForm((prev) => ({
      ...prev,
      selectedSubjectIds: ensureArray(prev.selectedSubjectIds).map(normalizeId).filter((id) => !idsToRemove.has(id)),
    }));
  };

  const save = async (e, proceedToSchedule = false) => {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    if (isSubmittingRef.current || saving) return;
    isSubmittingRef.current = true;
    if (subjectsLoading) {
      showToast?.("Please wait while eligible subjects are loading.", "warning");
      isSubmittingRef.current = false;
      return;
    }
    if (subjectsError) {
      showToast?.("Cannot save examination while subject loading has failed.", "error");
      isSubmittingRef.current = false;
      return;
    }

    const x = {};
    const activeContextBoardId = normalizeId(selectedBoardId ?? (selectedBoard?.boardId ?? selectedBoard?.id));
    const activeContextYearId = normalizeId(selectedAcademicYearId ?? (selectedAcademicYear?.academicYearId ?? selectedAcademicYear?.id));

    if (!form.name.trim()) {
      x.name = "Exam Name is required.";
    } else if (!isValidExamName(form.name)) {
      x.name = "Exam Name must use Capital Case or CamelCase (e.g. Mid Term Exam 2026).";
    }
    if (!existing) {
      if (!activeContextBoardId || (boards.length > 0 && !boards.some((b) => normalizeId(b.id) === activeContextBoardId))) {
        x.boardId = "Select a valid active Board in the navbar.";
      }
      if (!activeContextYearId) {
        x.yearId = "Select a valid active Academic Year in the navbar.";
      }
    } else {
      if (!form.boardId) x.boardId = "Board is required.";
      if (!form.yearId) x.yearId = "Academic Year is required.";
    }
    if (!["Regular", "Objective", "Others"].includes(form.examCategory)) {
      x.examCategory = "Select Regular, Objective, or Others.";
    }
    if (form.examCategory === "Others" && !form.customCategoryName?.trim()) {
      x.customCategoryName = "Please specify the custom category name.";
    }

    if (!form.levelIds || !form.levelIds.length) x.levelIds = "Select at least one Academic Level.";

    const isRegular = isRegularExamination(form);
    const effectiveGroupSelections = { ...(form.groupProgramSelections || {}) };
    let activeGroupIds = Object.keys(effectiveGroupSelections).filter(
      (gid) => (effectiveGroupSelections[gid] || []).length > 0,
    );

    if (isRegular) {
      const selectedGids = ensureArray(
        form.groupIds && form.groupIds.length > 0 ? form.groupIds : []
      ).map(normalizeId);

      if (selectedGids.length > 0) {
        activeGroupIds = selectedGids;
        selectedGids.forEach((gid) => {
          if (!effectiveGroupSelections[gid] || effectiveGroupSelections[gid].length === 0) {
            const gObj = availableGroups.find((g) => normalizeId(g.id) === gid) || { id: gid };
            const progs = getProgramsForGroup(gObj);
            if (progs.length > 0) {
              effectiveGroupSelections[gid] = progs.map((p) => normalizeId(p.id));
            }
          }
        });
      }
    }

    if (!activeGroupIds || activeGroupIds.length === 0) {
      x.groupIds = isRegular
        ? "Select at least one Group to conduct the examination."
        : "Select at least one Program in at least one Group to conduct the examination.";
    }

    let allGroupPatterns = [];
    if (!isRegular) {
      let missingPattern = false;
      activeGroupIds.forEach((gid) => {
        const grpPattern = form.selectedGroupPatterns?.[normalizeId(gid)]?.[0]?.trim();
        if (!grpPattern) {
          x[`pattern_${normalizeId(gid)}`] = "Exam Pattern is required for this group.";
          missingPattern = true;
        }
      });
      allGroupPatterns = Object.values(form.selectedGroupPatterns || {})
        .flat()
        .map((p) => String(p).trim())
        .filter(Boolean);
      if (missingPattern || (!allGroupPatterns.length && !(form.examPattern || "").trim())) {
        x.examPattern = "Exam Pattern is required for each selected group.";
      }
    }
    const resolvedPattern = allGroupPatterns.join(", ") || (form.examPattern || "").trim();

    const resolvedType = (selectedExamTypeOption === "Others" ? customExamType : form.examType).trim();
    if (!resolvedType) {
      x.examType = "Exam Type is required.";
    } else if (selectedExamTypeOption === "Others") {
      const isDup = combinedExamTypeOptions.some(
        (o) => o.id !== "Others" && o.name.toLowerCase() === resolvedType.toLowerCase(),
      );
      if (isDup) {
        x.examType = "Custom exam type matches an existing standard type. Please select it from the dropdown.";
      }
    }

    for (const gid of activeGroupIds) {
      if (!getSelectedSubjectsForExam(form, gid, eligibleSubjects).length) x.selectedSubjectIds = "Select eligible subjects for every configured group. Objective examinations exclude languages.";
    }
    if (!form.selectedSubjectIds || form.selectedSubjectIds.length === 0) {
      x.selectedSubjectIds = "Select at least one subject for the examination.";
    }

    const resolvedCategory =
      form.examCategory === "Others" ? form.customCategoryName.trim() : form.examCategory.trim();

    const isCombined = isCombinedExamination({ examCategory: resolvedCategory });

    const resolvedStartIso = startDateText ? ddmmyyyyToIso(startDateText) : form.startDate;
    const resolvedEndIso = endDateText ? ddmmyyyyToIso(endDateText) : form.endDate;

    if (!startDateText && !form.startDate) {
      x.startDate = "Start Date is required.";
    } else if (startDateText && !resolvedStartIso) {
      x.startDate = "Enter a valid Start Date in dd/mm/yyyy format.";
    }

    if (isCombined) {
      // Combined examinations derive the end date from the start date.
    } else {
      if (!endDateText && !form.endDate) {
        x.endDate = "End Date is required.";
      } else if (endDateText && !resolvedEndIso) {
        x.endDate = "Enter a valid End Date in dd/mm/yyyy format.";
      }
      if (resolvedStartIso && resolvedEndIso && resolvedStartIso > resolvedEndIso) {
        x.endDate = "End date must be on or after start date.";
      }
    }

    if (resolvedStartIso && resolvedStartIso < todayStr && !existing) {
      x.startDate = "Start Date cannot be in the past.";
    }

    if (Object.keys(x).length) {
      isSubmittingRef.current = false;
      return setErrors(x);
    }

    const groupProgArray = activeGroupIds.map((groupId) => ({
      groupId,
      programIds: (effectiveGroupSelections[groupId] || []).map(normalizeId),
    }));

    const flatProgramIds = [...new Set(groupProgArray.flatMap((g) => g.programIds))];

    // Determine if all programs in active groups are selected
    const allAvailablePrograms = activeGroupIds.flatMap((gid) => {
      const g = (availableGroups || []).find((grp) => normalizeId(grp.id) === normalizeId(gid));
      return (g?.programs || []).map((p) => normalizeId(p.id));
    });
    const uniqueAvailableProgramIds = [...new Set(allAvailablePrograms)];

    const isAllProgramsSelected =
      uniqueAvailableProgramIds.length > 0 &&
      uniqueAvailableProgramIds.every((pid) => flatProgramIds.includes(pid));

    // When all programs are selected, or multiple programs are selected, or no programs are specified,
    // programId must be null ("All Programs") so that all students in the group are included.
    // Only when a single specific program is chosen should programId be that single program.
    const resolvedProgramId =
      !isAllProgramsSelected && flatProgramIds.length === 1
        ? flatProgramIds[0]
        : null;

    try {
      setSaving(true);

      let finalExamCode = existing
        ? (form.code || existing?.examCode || existing?.code || "")
        : "";

      if (!existing) {
        try {
          const parsedCampus = Number(campusId);
          const targetCampus = Number.isInteger(parsedCampus) && parsedCampus > 0 ? parsedCampus : undefined;
          const bName = nameOf(boards, form.boardId, "");
          const ayName = nameOf(academicYears, form.yearId, "");
          const seriesData = await getExamCodeSeries(
            targetCampus,
            bName !== "—" ? bName : "",
            ayName !== "—" ? ayName : "",
          );
          const preview = getExamCodePreview(seriesData);
          if (preview && preview !== "0000") {
            setExamCodePreview(String(preview));
            setForm((prev) => ({ ...prev, code: String(preview) }));
          }
        } catch {
          // Preview fetch is informational; backend allocates the atomic code on save.
        }
        finalExamCode = "";
      }

      const payload = {
        ...form,
        id: existing?.id,
        examCode: finalExamCode,
        code: finalExamCode,
        endDate: isCombined ? form.startDate : form.endDate,
        levelId: form.levelIds[0] || "",
        groupId: activeGroupIds[0] || "",
        programId: resolvedProgramId,
        name: form.name.trim(),
        examCategory: resolvedCategory,
        rawCategory: form.examCategory,
        customCategoryName: form.examCategory === "Others" ? resolvedCategory : "",
        examPattern: resolvedPattern || (isRegular ? "Regular" : "Standard Pattern"),
        examType: resolvedType || "Regular Exam",
        levelIds: [...new Set(form.levelIds.map(normalizeId))],
        groupIds: [...new Set(activeGroupIds.map(normalizeId))],
        programIds: resolvedProgramId ? [resolvedProgramId] : [],
        selectedSubjectIds: [...new Set(eligibleSubjects.filter((subject) => form.selectedSubjectIds.map(normalizeId).includes(normalizeId(subject.id))).map((subject) => normalizeId(subject.id)))],
        groupSubjectSelections: Object.fromEntries(activeGroupIds.map((gid) => [gid, getSelectedSubjectsForExam(form, gid, eligibleSubjects).map((subject) => normalizeId(subject.id))])),
        selectedSubjectDetails: eligibleSubjects.filter((subject) => form.selectedSubjectIds.map(normalizeId).includes(normalizeId(subject.id))).map((subject) => ({ id: subject.id, name: subject.name, code: subject.code, groupIds: subject.groupIds, academicLevelIds: subject.academicLevelIds, language: subject.language, subjectType: subject.subjectType })),
        selectedGroupPatterns: Object.fromEntries(activeGroupIds.map((gid) => {
          const configured = ensureArray(form.selectedGroupPatterns?.[gid]).filter(Boolean);
          const pattern = configured[0] && configured[0] !== "Others" ? configured[0] : resolvedPattern;
          return [gid, pattern ? [pattern] : []];
        })),
        groupProgramSelections: groupProgArray,
        scheduleMode: isCombined ? "PATTERN_WISE" : "SUBJECT_WISE",
        _original: originalBackendRecordRef.current || existing,
      };

      await onSave(payload, proceedToSchedule);
    } finally {
      setSaving(false);
      isSubmittingRef.current = false;
    }
  };

  return (
    <DashboardLayout title={existing ? "Edit Examination Scope" : "Create Examination"} breadcrumb={["Examinations"]}>
      <button type="button" className="exam-back-text-link" onClick={onCancel}>
        <ArrowLeft size={15} /> Back to Examinations
      </button>

      <form className="cms-form-page examination-form-page" onSubmit={(e) => save(e, !existing)}>
        <div className="cms-card">
          <div className="cms-card-body">
            <section className="cms-form-section">
              <div className="cms-form-section-heading">
                <div>
                  <h2>Academic Scope & Category Configuration</h2>
                </div>
              </div>

              <div className="cms-form-grid cols-3" style={{ marginBottom: "20px" }}>
                <div>
                  <SearchableSingleSelect
                    label="Board *"
                    value={form.boardId}
                    disabled={true}
                    onChange={(v) => change("boardId", v)}
                    options={boards}
                    error={errors.boardId}
                    placeholder="Select Board"
                    showSearch={false}
                  />
                  {/* <small style={{ color: "var(--cms-muted, #64748b)", fontSize: "11px", display: "block", marginTop: "4px" }}>
                    Locked to Navbar selection (read-only)
                  </small> */}
                </div>

                <div>
                  <SearchableSingleSelect
                    label="Academic Year *"
                    value={form.yearId}
                    disabled={true}
                    onChange={(v) => change("yearId", v)}
                    options={formYears}
                    error={errors.yearId}
                    placeholder="Select Academic Year"
                    showSearch={false}
                  />
                  {/* <small style={{ color: "var(--cms-muted, #64748b)", fontSize: "11px", display: "block", marginTop: "4px" }}>
                    Locked to Navbar selection (read-only)
                  </small> */}
                </div>

                <div>
                  <SearchableSingleSelect
                    label="Exam Category *"
                    value={form.examCategory}
                    onChange={(v) => change("examCategory", v)}
                    options={[
                      { id: "Regular", name: "Regular" },
                      { id: "Objective", name: "Objective" },
                      { id: "Others", name: "Others" },
                    ]}
                    error={errors.examCategory}
                    placeholder="Select Category (Regular, Objective, Others)"
                  />
                  {form.examCategory === "Others" && (
                    <div className="exam-custom-input-wrap" style={{ marginTop: "8px" }}>
                      <Field
                        label="Custom Category Name *"
                        placeholder="e.g. Weekly Test, Unit Test, Slip Test..."
                        value={form.customCategoryName}
                        onChange={(v) => change("customCategoryName", v)}
                        error={errors.customCategoryName}
                      />
                    </div>
                  )}
                </div>
              </div>

              {form.boardId ? (
                <>
                  <div className="exam-scope-block" style={{ marginBottom: "20px" }}>
                    <label className="exam-scope-label">Academic Level(s) *</label>
                    <div className="exam-pills-row">
                      {formLevels.length === 0 ? (
                        <div style={{ color: "var(--cms-muted, #64748b)", fontSize: "13px", padding: "6px 0" }}>
                          {hierarchyLoading ? "Loading academic levels for selected Board..." : "No academic levels configured for this Board."}
                        </div>
                      ) : (
                        formLevels.map((level) => {
                          const strId = normalizeId(level.id);
                          const currentLevels = ensureArray(form.levelIds).map(normalizeId);
                          const selected = currentLevels.includes(strId);
                          return (
                            <button
                              key={level.id}
                              type="button"
                              className={`exam-pill-btn ${selected ? "active" : ""}`}
                              onClick={() => {
                                const nextLevels = selected
                                  ? currentLevels.filter((id) => id !== strId)
                                  : [...currentLevels, strId];
                                setForm((prev) => ({
                                  ...prev,
                                  levelIds: nextLevels,
                                  levelId: nextLevels[0] || "",
                                }));
                                setErrors((prev) => ({ ...prev, levelIds: undefined }));
                              }}
                            >
                              {selected ? <CheckSquare size={15} /> : <Square size={15} />}
                              <span>{level.name}</span>
                            </button>
                          );
                        })
                      )}
                    </div>
                    {errors.levelIds && <span className="cms-error">{errors.levelIds}</span>}
                  </div>

                  {/* Group Tabs & Program Selection */}
                  <div className="exam-scope-block" style={{ marginBottom: "20px" }}>
                    <div className="exam-scope-header">
                      <label className="exam-scope-label">Groups & Conducted Programs *</label>
                      {/* <span className="exam-scope-hint">
                        Select a Group tab (filtered by {codeOf(boards, form.boardId)}) to configure programs and pattern.
                      </span> */}
                    </div>

                                        <div className="exam-group-tabs-bar">
                      {availableGroups.length > 0 ? (
                        availableGroups.map((group) => {
                          const selectedCount = getGroupProgramCount(group.id);
                          const isActiveTab = normalizeId(group.id) === normalizeId(activeGroupTab);
                          const isGroupActive = selectedCount > 0 || (form.groupIds || []).map(normalizeId).includes(normalizeId(group.id));

                          return (
                            <button
                              key={group.id}
                              type="button"
                              className={`exam-group-tab-btn ${isActiveTab ? "current" : ""} ${isGroupActive ? "has-selections" : ""}`}
                              onClick={() => handleGroupTabClick(group.id)}
                            >
                              <span className="exam-group-code">{group.code || group.groupCode || ""}</span>
                              <span className="exam-group-name">{(group.name || group.groupName || "").split(" ")[0]}</span>
                              {selectedCount > 0 && <span className="exam-group-badge">{selectedCount}</span>}
                            </button>
                          );
                        })
                      ) : (
                        <div style={{ padding: "8px 12px", color: "var(--cms-muted)", fontSize: "13px" }}>
                          {formGroupsLoading ? "Loading groups..." : "No groups configured for the selected Board."}
                        </div>
                      )}
                    </div>

                    {activeGroupObj && (
                      <div className="exam-group-panel">
                        <div className="exam-group-panel-header">
                          <div>
                            <strong>
                              {activeGroupObj.name || activeGroupObj.groupName} ({activeGroupObj.code || activeGroupObj.groupCode}) Program Selection
                            </strong>
                            <p>Select the program track to conduct this examination for.</p>
                          </div>
                          <div className="exam-group-panel-actions">
                            <button
                              type="button"
                              className="cms-btn cms-btn-ghost exam-mini-btn"
                              onClick={() => selectAllProgramsForGroup(activeGroupObj.id)}
                            >
                              {getProgramsForGroup(activeGroupObj).length > 0 &&
                                getProgramsForGroup(activeGroupObj).every((p) =>
                                  isProgramSelectedInGroup(activeGroupObj.id, p.id),
                                )
                                ? `Deselect All ${activeGroupObj.code || activeGroupObj.groupCode}`
                                : `Select All ${activeGroupObj.code || activeGroupObj.groupCode}`}
                            </button>
                          </div>
                        </div>

                        <div className="exam-program-pills-grid">
                          {getProgramsForGroup(activeGroupObj).map((program) => {
                            const isSelected = isProgramSelectedInGroup(activeGroupObj.id, program.id);
                            return (
                              <button
                                key={program.id}
                                type="button"
                                className={`exam-program-pill ${isSelected ? "selected" : ""}`}
                                onClick={() => toggleProgramInGroup(activeGroupObj.id, program.id)}
                              >
                                <div className="exam-program-pill-check">
                                  {isSelected ? <Check size={14} /> : <div className="exam-program-pill-empty" />}
                                </div>
                                <div className="exam-program-pill-info">
                                  <strong>{program.name || program.programName}</strong>
                                  <small>Code: {program.code || program.programCode}</small>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {/* Exam Pattern and Exam Type Selects */}
                        <div
                          className="cms-form-grid cols-2"
                          style={{ marginTop: "16px", paddingTop: "16px", borderTop: "1px dashed var(--cms-border)" }}
                        >
                          <div>
                            {form.examCategory === "Objective" ? (
                              <div>
                                <Field
                                  label={`Exam Pattern for ${activeGroupObj.code || activeGroupObj.name} *`}
                                  placeholder={`Enter pattern for ${activeGroupObj.code || activeGroupObj.name} (e.g. JEE Main, NEET, EAMCET)`}
                                  value={
                                    form.selectedGroupPatterns?.[normalizeId(activeGroupObj.id)]?.[0] ||
                                    form.selectedGroupPatterns?.[activeGroupObj.id]?.[0] ||
                                    form.examPattern ||
                                    ""
                                  }
                                  onChange={(val) => {
                                    const gid = normalizeId(activeGroupObj.id);
                                    setForm((prev) => {
                                      const nextGroupPatterns = {
                                        ...(prev.selectedGroupPatterns || {}),
                                        [gid]: val ? [val] : [],
                                      };
                                      const allPatterns = Object.values(nextGroupPatterns)
                                        .flat()
                                        .map((p) => String(p).trim())
                                        .filter(Boolean);
                                      return {
                                        ...prev,
                                        selectedGroupPatterns: nextGroupPatterns,
                                        examPattern: allPatterns.join(", ") || val,
                                      };
                                    });
                                    setErrors((prev) => ({
                                      ...prev,
                                      [`pattern_${gid}`]: undefined,
                                      examPattern: undefined,
                                    }));
                                  }}
                                  error={errors[`pattern_${normalizeId(activeGroupObj.id)}`] || errors.examPattern}
                                />
                                <small style={{ color: "var(--cms-muted, #64748b)", fontSize: "11px", display: "block", marginTop: "4px" }}>
                                  Enter manual competitive pattern for {activeGroupObj.name}
                                </small>
                              </div>
                            ) : (
                              <div>
                                <Field
                                  label={`Exam Pattern for ${activeGroupObj.code || activeGroupObj.name}`}
                                  value="Regular Academic Pattern"
                                  readOnly
                                  disabled
                                />
                                <small style={{ color: "var(--cms-muted, #64748b)", fontSize: "11px", display: "block", marginTop: "4px" }}>
                                  Regular examinations are conducted subject-wise
                                </small>
                              </div>
                            )}
                          </div>

                          <div>
                            <SearchableSingleSelect
                              label="Exam Type *"
                              value={selectedExamTypeOption}
                              onChange={(val) => {
                                setSelectedExamTypeOption(val);
                                if (val === "Others") {
                                  change("examType", customExamType || "");
                                } else {
                                  change("examType", val);
                                }
                              }}
                              options={combinedExamTypeOptions}
                              error={errors.examType}
                              placeholder="Select Exam Type"
                              showSearch={true}
                            />
                            {selectedExamTypeOption === "Others" && (
                              <div className="exam-custom-input-wrap">
                                <Field
                                  label="Custom Exam Type Name *"
                                  placeholder="Enter custom exam type..."
                                  value={customExamType}
                                  onChange={(val) => {
                                    setCustomExamType(val);
                                    change("examType", val);
                                  }}
                                  error={errors.examType}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                    {(errors.groupIds || formGroupsError) && <span className="cms-error" role="alert">{errors.groupIds || formGroupsError}</span>}
                    {formGroupsLoading && <span>Loading groups...</span>}
                    {errors.programIds && <span className="cms-error">{errors.programIds}</span>}
                  </div>
                </>
              ) : (
                <div
                  className="cms-empty"
                  style={{ padding: "20px", borderRadius: "10px", border: "1px dashed var(--cms-border)", marginBottom: "20px" }}
                >
                  Select Board and Academic Year above to load Academic Levels, Groups, Programs, and Subjects.
                </div>
              )}

              <div className="exam-scope-block" style={{ marginBottom: "20px" }}>
                <div
                  className="exam-scope-header"
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <div>
                    <label className="exam-scope-label">
                      <BookOpen
                        size={16}
                        style={{ verticalAlign: "middle", marginRight: "6px", color: "var(--cms-primary)" }}
                      />
                      Eligible Subjects ({(form.selectedSubjectIds || []).length} of {eligibleSubjects.length} Selected) *
                    </label>
                    {/* <span className="exam-scope-hint">
                      {form.examCategory === "Others"
                        ? "All subjects are displayed. Select manually which exams you want to conduct."
                        : String(form.examCategory || "").toLowerCase().includes("practical")
                          ? "Filtered subjects with practical laboratory facilities."
                          : String(form.examCategory || "").toLowerCase().includes("objective")
                            ? "Filtered core subjects (MPC, BiPC, MEC, CEC core) without languages."
                            : "Toggle subjects to conduct for this specific examination."}
                    </span> */}
                  </div>
                  {eligibleSubjects.length > 0 && (
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button type="button" className="cms-btn cms-btn-ghost exam-mini-btn" onClick={selectAllSubjects}>
                        Select All Subjects
                      </button>
                      <button
                        type="button"
                        className="cms-btn cms-btn-ghost exam-mini-btn"
                        onClick={deselectAllSubjects}
                      >
                        Deselect All
                      </button>
                    </div>
                  )}
                </div>

                {subjectTabGroups.length > 0 ? (
                  <div className="exam-subject-tabs-container">
                    <div className="exam-subject-tabs-header">
                      {subjectTabGroups.map((group) => (
                        <button
                          key={group.key}
                          type="button"
                          className={`exam-subject-tab-btn ${activeSubjectTabKey === group.key ? "active" : ""}`}
                          onClick={() => setActiveSubjectTabKey(group.key)}
                        >
                          <span>{group.label}</span>
                          <span className="exam-subject-tab-count">
                            {
                              group.subjects.filter((s) =>
                                (form.selectedSubjectIds || []).map(normalizeId).includes(normalizeId(s.id)),
                              ).length
                            }
                            /{group.subjects.length}
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="exam-subject-tab-body">
                      {currentSubjectTabGroup?.subjects.map((subject, sIdx) => {
                        const isSubjectSelected = (form.selectedSubjectIds || []).map(normalizeId).includes(normalizeId(subject.id));
                        return (
                          <div
                            key={subject.id}
                            className={`exam-subject-chip ${isSubjectSelected ? "selected" : "deselected"}`}
                            onClick={() => toggleSubjectSelect(subject.id)}
                            style={{ cursor: "pointer" }}
                          >
                            <div className="exam-subject-chip-header">
                              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                <input
                                  type="checkbox"
                                  checked={isSubjectSelected}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    toggleSubjectSelect(subject.id);
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                  style={{
                                    cursor: "pointer",
                                    width: "16px",
                                    height: "16px",
                                    accentColor: "var(--cms-primary)",
                                  }}
                                />
                                <strong>{subject.name}</strong>
                              </div>
                              <span className="exam-subject-chip-code">{subject.code}</span>
                            </div>
                            <div className="exam-subject-chip-details">
                              <small className="exam-muted">
                                Faculty:{" "}
                                {(subject.facultyIds || []).map((fid) => nameOf(faculty, fid)).join(", ") || "Unassigned"}
                              </small>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div
                    className="cms-empty"
                    style={{ padding: "16px", borderRadius: "10px", border: "1px dashed var(--cms-border)" }}
                  >
                    Select Academic Levels, Groups, and Programs above to preview eligible subjects.
                  </div>
                )}
                {errors.selectedSubjectIds && <span className="cms-error">{errors.selectedSubjectIds}</span>}
              </div>
            </section>

            <section className="cms-form-section">
              <div className="cms-form-section-heading">
                <div>
                  <h2>Examination Schedule Period & Details</h2>
                  <p>Specify the examination name and schedule period.</p>
                </div>
              </div>

              <div className="cms-form-grid cols-3">
                <Field
                  label="Examination Code"
                  value={existing ? (form.code || existing?.examCode || "") : (form.code && form.code !== "0000" ? form.code : (examCodePreview && examCodePreview !== "0000" ? examCodePreview : ""))}
                  placeholder={!existing ? (examCodePreview || "Generating code...") : ""}
                  readOnly={true}
                />
                <div className={`cms-field ${errors.name ? "has-error" : ""}`}>
                  <label>Exam Name *</label>
                  <input
                    type="text"
                    placeholder="e.g. Mid Term Examinations 2026"
                    value={form.name}
                    onChange={(e) => change("name", e.target.value)}
                    onBlur={(e) => {
                      const trimmed = e.target.value.trim();
                      if (trimmed !== form.name) change("name", trimmed);
                      if (trimmed && !isValidExamName(trimmed)) {
                        setErrors((prev) => ({
                          ...prev,
                          name: "Exam Name must use Capital Case or CamelCase (e.g. Mid Term Exam 2026).",
                        }));
                      }
                    }}
                  />
                  {errors.name && <span className="cms-error">{errors.name}</span>}
                </div>
                <div className={`cms-field ${errors.startDate ? "has-error" : ""}`}>
                  <label>Start Date *</label>
                  <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="dd/mm/yyyy"
                      value={startDateText}
                      onChange={(e) => handleDateTextInput("startDate", e.target.value)}
                      style={{ paddingRight: 38 }}
                    />
                    <button
                      type="button"
                      onClick={() => openNativeDatePicker(startDatePickerRef)}
                      aria-label="Pick start date"
                      title="Pick start date"
                      style={{
                        position: "absolute",
                        right: 8,
                        top: "50%",
                        transform: "translateY(-50%)",
                        border: 0,
                        background: "transparent",
                        color: "var(--cms-muted)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 4,
                        borderRadius: 6,
                        cursor: "pointer",
                      }}
                    >
                      <CalendarDays size={16} />
                    </button>
                    <input
                      ref={startDatePickerRef}
                      type="date"
                      tabIndex={-1}
                      aria-hidden="true"
                      min={todayStr}
                      value={form.startDate || ""}
                      onChange={(e) => change("startDate", e.target.value)}
                      style={{
                        position: "absolute",
                        right: 8,
                        bottom: 0,
                        width: 1,
                        height: 1,
                        opacity: 0,
                        pointerEvents: "none",
                        border: 0,
                        padding: 0,
                      }}
                    />
                  </div>
                  {errors.startDate && <span className="cms-error">{errors.startDate}</span>}
                </div>
                {isCombinedExamination({ examCategory: form.examCategory, customCategoryName: form.customCategoryName }) ? (
                  <div className={`cms-field ${errors.endDate ? "has-error" : ""}`}>
                    <label>End Date *</label>
                    <input
                      type="text"
                      placeholder="dd/mm/yyyy"
                      value={isoToDdmmyyyy(form.startDate) || ""}
                      readOnly
                      style={{ background: "var(--cms-subtle)", cursor: "not-allowed", opacity: 0.85 }}
                      title="Combined examinations are conducted on a single combined examination date."
                    />
                    <span style={{ fontSize: "11px", color: "var(--cms-muted)", marginTop: "4px", display: "block" }}>
                      Combined exam is conducted on a single date (matches start date)
                    </span>
                    {errors.endDate && <span className="cms-error">{errors.endDate}</span>}
                  </div>
                ) : (
                  <div className={`cms-field ${errors.endDate ? "has-error" : ""}`}>
                    <label>End Date *</label>
                    <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="dd/mm/yyyy"
                        value={endDateText}
                        onChange={(e) => handleDateTextInput("endDate", e.target.value)}
                        style={{ paddingRight: 38 }}
                      />
                      <button
                        type="button"
                        onClick={() => openNativeDatePicker(endDatePickerRef)}
                        aria-label="Pick end date"
                        title="Pick end date"
                        style={{
                          position: "absolute",
                          right: 8,
                          top: "50%",
                          transform: "translateY(-50%)",
                          border: 0,
                          background: "transparent",
                          color: "var(--cms-muted)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          padding: 4,
                          borderRadius: 6,
                          cursor: "pointer",
                        }}
                      >
                        <CalendarDays size={16} />
                      </button>
                      <input
                        ref={endDatePickerRef}
                        type="date"
                        tabIndex={-1}
                        aria-hidden="true"
                        min={form.startDate || todayStr}
                        value={form.endDate || ""}
                        onChange={(e) => change("endDate", e.target.value)}
                        style={{
                          position: "absolute",
                          right: 8,
                          bottom: 0,
                          width: 1,
                          height: 1,
                          opacity: 0,
                          pointerEvents: "none",
                          border: 0,
                          padding: 0,
                        }}
                      />
                    </div>
                    {errors.endDate && <span className="cms-error">{errors.endDate}</span>}
                  </div>
                )}
                <Field
                  label="Description"
                  type="textarea"
                  placeholder="Optional exam notes or student instructions..."
                  value={form.description}
                  onChange={(v) => change("description", v)}
                />
              </div>
            </section>

            <div className="cms-form-actions">
              <button type="button" className="cms-btn cms-btn-ghost" onClick={onCancel}>
                Cancel
              </button>
              {!existing ? (
                <>
                  <button
                    type="button"
                    className="cms-btn cms-btn-ghost"
                    style={{ fontWeight: 600 }}
                    disabled={saving}
                    onClick={(e) => save(e, false)}
                  >
                    Save as Draft & View List
                  </button>
                  <button
                    type="submit"
                    className="cms-btn cms-btn-primary"
                    disabled={saving}
                  >
                    {saving ? "Creating..." : "Create Examination & Proceed to Schedule"}
                  </button>
                </>
              ) : (
                <button
                  type="submit"
                  className="cms-btn cms-btn-primary"
                  disabled={saving || loadingInitialData}
                >
                  {saving ? "Updating..." : "Update Examination"}
                </button>
              )}
            </div>
          </div>
        </div>
      </form>
    </DashboardLayout>
  );
}

// ---------- SCHEDULE SECTION COMPONENT ----------
function ScheduleSection({
  exam,
  exams,
  schedules,
  setSchedules,
  examId,
  setExamId,
  sch,
  setSch,
  errors,
  setErrors,
  editing,
  setEditing,
  onEdit,
  onCancelEdit,
  onSave,
  onReloadSchedules = null,
  onRemove,
  finalize,
  onUpdateSchedule,
  onEditPeriod,
  boards = [],
  academicYears = [],
  academicLevels = [],
  groups = [],
  programs = [],
  students = [],
  rooms = [],
  faculty = [],
  eligibleSubjects = [],
  masterPatterns = [],
  showToast,
  onRefreshStudents = null,
  onRefreshRooms = null,
  campusId = "",
}) {
  const [scheduleRoute, setScheduleRoute] = useSearchParams();
  const campusCtx = useCampusContext?.();
  const effectiveCampusId = normalizeId(campusId || exam?.campusId || campusCtx?.currentCampusId || campusCtx?.selectedCampusId || "1");

  const entries = useMemo(() => {
    if (!exam) return [];
    return schedules.filter((s) => normalizeId(s.examId) === normalizeId(exam.id));
  }, [exam, schedules]);
  const isCombined = isCombinedExamination(exam);
  const isRegular = isRegularExamination(exam);
  const isObjective = String(getResolvedExamCategory(exam)).toLowerCase() === "objective";

  const [processing, setProcessing] = useState(false);
  const [readinessErrors, setReadinessErrors] = useState([]);
  const [editingHallsSchedule, setEditingHallsSchedule] = useState(null);

  // Scheduled and draft examinations only in schedule dropdown (removing completed, cancelled)
  const schedulableExams = useMemo(
    () => exams.filter((ex) => ["DRAFT", "SCHEDULED"].includes(normalizeStatus(ex.status))),
    [exams],
  );

  useEffect(() => {
    if (examId && (!exam || !["DRAFT", "SCHEDULED"].includes(normalizeStatus(exam.status)))) {
      const stillValid = schedulableExams.some((e) => normalizeId(e.id) === normalizeId(examId));
      if (!stillValid) setExamId("");
    }
  }, [examId, exam, schedulableExams, setExamId]);

  // Exam Group Scope Tabs in Schedule View
  const examGroupIds = useMemo(() => {
    const raw = (exam?.groupIds && exam.groupIds.length > 0) ? exam.groupIds : (exam?.groupId ? [exam.groupId] : []);
    return ensureArray(raw).filter(Boolean).map(normalizeId);
  }, [exam]);
  const examGroups = useMemo(
    () => {
      const matched = groups.filter((g) => examGroupIds.includes(normalizeId(g.id || g.groupId)));
      if (matched.length > 0) return matched;
      const fallbackIds = (exam?.groupIds && exam?.groupIds.length > 0) ? exam.groupIds : (exam?.groupId ? [exam.groupId] : []);
      if (fallbackIds.length > 0) {
        return fallbackIds.filter(Boolean).map((gid) => {
          const isExamGid = normalizeId(gid) === normalizeId(exam?.groupId);
          const gName = (isExamGid && exam?.groupName) ? exam.groupName : (nameOf(groups, gid, "") || `Group ${gid}`);
          return {
            id: normalizeId(gid),
            groupId: normalizeId(gid),
            name: gName,
            groupName: gName,
            code: (isExamGid && exam?.groupName) ? exam.groupName : (codeOf(groups, gid, "") || `GRP-${gid}`),
            programs: [],
            isActive: true,
          };
        });
      }
      return [];
    },
    [groups, examGroupIds, exam],
  );

  const [selectedGroupId, setSelectedGroupId] = useState(() => (typeof scheduleRoute !== "undefined" && scheduleRoute.get("scheduleGroupId")) || examGroups[0]?.id || exam?.groupId || "");
  useEffect(() => {
    if (typeof scheduleRoute !== "undefined" && scheduleRoute.get) {
      const id = scheduleRoute.get("scheduleGroupId");
      if (id && examGroups.some((group) => normalizeId(group.id) === normalizeId(id))) {
        setSelectedGroupId(id);
      } else if (!selectedGroupId && examGroups.length > 0) {
        setSelectedGroupId(examGroups[0].id);
      }
    }
  }, [scheduleRoute, examGroups, selectedGroupId]);

  useEffect(() => {
    if (examGroups.length > 0) {
      if (!examGroups.some((g) => normalizeId(g.id) === normalizeId(selectedGroupId))) {
        setSelectedGroupId(examGroups[0].id);
      }
    } else if (exam?.groupId && !selectedGroupId) {
      setSelectedGroupId(exam.groupId);
    }
  }, [examGroups, selectedGroupId, exam]);

  useEffect(() => {
    if (editing && sch.groupId && normalizeId(sch.groupId) !== normalizeId(selectedGroupId)) {
      setSelectedGroupId(sch.groupId);
    } else if (!editing && selectedGroupId && normalizeId(sch.groupId) !== normalizeId(selectedGroupId)) {
      setSch((prev) => ({
        ...prev,
        groupId: selectedGroupId,
        subjectId: "",
        patternName: "",
        hallAssignments: [],
        ...(isCombined ? {
          mode: "Objective",
          examMode: "Objective",
          totalMarks: sch.totalMarks !== undefined && sch.totalMarks !== "" ? sch.totalMarks : (exam?.totalMarks ? String(exam.totalMarks) : "300"),
          passPercentage: sch.passPercentage !== undefined && sch.passPercentage !== "" ? sch.passPercentage : "40",
          date: exam?.startDate || prev.date,
        } : {
          mode: prev.mode || "Written",
          totalMarks: prev.totalMarks || (exam?.totalMarks ? String(exam.totalMarks) : "100"),
            passingMarks: prev.passingMarks || (exam?.passingMarks ? String(exam.passingMarks) : "28"),
            passPercentage: prev.passPercentage || (exam?.passPercentage ? String(exam.passPercentage) : "28"),
        }),
      }));
    }
  }, [selectedGroupId, sch.groupId, editing, isCombined, exam?.startDate, exam?.totalMarks, setSch, sch.totalMarks, sch.passPercentage, exam?.passingMarks, exam?.passPercentage]);

  // Auto-fetch active classrooms and examination halls if not yet loaded
  useEffect(() => {
    if (rooms.length === 0 && onRefreshRooms) {
      onRefreshRooms();
    }
  }, [rooms.length, onRefreshRooms]);

  // Dynamically load eligible subjects for the current scheduling context
  const [sectionSubjects, setSectionSubjects] = useState([]);

  useEffect(() => {
    setSectionSubjects([]);
    if (!exam?.boardId || !selectedGroupId || !exam?.levelIds?.length) return;
    let active = true;
    const fetchSectionSubjects = async () => {
      try {
        const promises = exam.levelIds.map((lid) =>
          apiClient
            .get("/api/v1/subjects/context", {
              params: {
                boardId: exam.boardId,
                groupId: selectedGroupId,
                academicLevelId: lid,
              },
            })
            .catch(() =>
              apiClient.get("/api/v1/subjects", {
                params: {
                  boardId: exam.boardId,
                  groupId: selectedGroupId,
                  academicLevelId: lid,
                },
              })
            )
        );
        const results = await Promise.all(promises);
        const raw = results.flatMap((r) => unwrap(r));
        if (active) {
          setSectionSubjects(
            raw.map((s) => ({
              ...s,
              id: normalizeId(s.subjectId ?? s.id),
              name: s.subjectName ?? s.name,
              code: s.subjectCode ?? s.code ?? "",
              academicLevelIds: (s.academicLevelIds || (s.academicLevelId ? [s.academicLevelId] : [])).map(normalizeId),
              groupIds: (ensureArray(s.groupIds).length
                ? ensureArray(s.groupIds)
                : s.groupId ? [s.groupId] : [selectedGroupId]).map(normalizeId),
              programIds: (s.programIds || (s.programId ? [s.programId] : [])).map(normalizeId),
              facultyIds: (s.facultyIds || (s.facultyId ? [s.facultyId] : [])).map(normalizeId),
              isActive: s.isActive !== false,
            })),
          );
        }
      } catch (err) {
        if (active) showToast?.(getApiErrorMessage(err) || "Failed to load scheduling subjects.", "error");
      }
    };
    fetchSectionSubjects();
    return () => { active = false; };
  }, [exam?.boardId, selectedGroupId, exam?.levelIds, showToast]);

  // Available patterns for the active group tab in Objective Mode
  const activeGroupPatterns = useMemo(() => {
    if (!exam) return [];
    const gid = normalizeId(selectedGroupId);
    const grpPattern =
      exam.selectedGroupPatterns &&
      (exam.selectedGroupPatterns[gid] || exam.selectedGroupPatterns[selectedGroupId]);
    if (grpPattern && ensureArray(grpPattern).filter(Boolean).length > 0) {
      return ensureArray(grpPattern).map((p) => String(p).trim()).filter(Boolean);
    }
    const fallbackPattern = exam.examPattern || exam.pattern || Object.values(exam.selectedGroupPatterns || {}).flat().filter(Boolean)[0] || "";
    if (fallbackPattern && fallbackPattern !== "Regular" && fallbackPattern !== "Regular Academic Pattern") {
      return [String(fallbackPattern).trim()];
    }
    return [];
  }, [exam, selectedGroupId]);

  // Auto-select pattern for this group if pattern is not yet selected
  useEffect(() => {
    if (isCombined && activeGroupPatterns.length > 0 && !activeGroupPatterns.includes(sch.patternName) && !editing) {
      setSch((prev) => ({ ...prev, patternName: activeGroupPatterns[0] }));
    }
  }, [isCombined, activeGroupPatterns, sch.patternName, editing, setSch]);

  const effectiveSectionSubjects = useMemo(
    () => (sectionSubjects && sectionSubjects.length > 0 ? sectionSubjects : []),
    [sectionSubjects],
  );

  // Active Group Subjects for Regular examinations
  const activeGroupSubjects = useMemo(
    () => (exam ? getSelectedSubjectsForExam(exam, selectedGroupId, effectiveSectionSubjects) : []),
    [exam, selectedGroupId, effectiveSectionSubjects],
  );

  const effectiveGroupSubjects = useMemo(
    () => (sectionSubjects && sectionSubjects.length > 0 ? sectionSubjects : []),
    [sectionSubjects],
  );

  // Filter entries strictly for the active individual group tab!
  const groupEntries = useMemo(
    () => {
      const effGid = selectedGroupId || exam?.groupId || examGroups[0]?.id;
      return entries.filter((s) => {
        if (effGid && (normalizeId(s.groupId) === normalizeId(effGid) || matchesScheduleGroup(s, effGid, exam, effectiveGroupSubjects))) {
          return true;
        }
        if (!effGid || examGroups.length <= 1) {
          return true;
        }
        return false;
      });
    },
    [entries, selectedGroupId, exam, effectiveGroupSubjects, examGroups],
  );

  const availableSubjectsToSchedule = useMemo(() => {
    return activeGroupSubjects.filter(
      (sub) => !groupEntries.some((s) => normalizeId(s.subjectId) === normalizeId(sub.id) && String(s.id) !== String(editing)),
    );
  }, [activeGroupSubjects, groupEntries, editing]);

  const anyCombinedSessionForExam = useMemo(() => {
    if (!exam || !isCombined) return null;
    return schedules.find(
      (s) =>
        normalizeId(s.examId) === normalizeId(exam.id) &&
        (s.scheduleMode === "PATTERN_WISE" || Boolean(s.patternName)) &&
        s.startTime && s.endTime,
    );
  }, [exam, isCombined, schedules]);

  const defaultSessionStartTime = anyCombinedSessionForExam ? anyCombinedSessionForExam.startTime : "09:00";
  const defaultSessionEndTime = anyCombinedSessionForExam ? anyCombinedSessionForExam.endTime : "12:00";

  // When scheduling a combined exam, ensure date defaults to exam.startDate, timings to session timings, and includedSubjectIds to activeGroupSubjects
  useEffect(() => {
    if (isCombined && exam?.startDate && !editing) {
      const subjectIds = activeGroupSubjects.map((s) => normalizeId(s.id));
      setSch((prev) => ({
        ...prev,
        date: exam.startDate,
        startTime: anyCombinedSessionForExam ? anyCombinedSessionForExam.startTime : (prev.startTime || defaultSessionStartTime),
        endTime: anyCombinedSessionForExam ? anyCombinedSessionForExam.endTime : (prev.endTime || defaultSessionEndTime),
        includedSubjectIds: subjectIds.length > 0 ? subjectIds : (prev.includedSubjectIds || []),
        mode: "Objective",
        totalMarks: prev.totalMarks !== undefined && prev.totalMarks !== "" ? prev.totalMarks : (exam?.totalMarks ? String(exam.totalMarks) : "100"),
          passingMarks: prev.passingMarks !== undefined && prev.passingMarks !== "" ? prev.passingMarks : (exam?.passingMarks ? String(exam.passingMarks) : "28"),
          passPercentage: prev.passPercentage !== undefined && prev.passPercentage !== "" ? prev.passPercentage : (exam?.passPercentage ? String(exam.passPercentage) : "28"),
      }));
    }
  }, [isCombined, exam?.startDate, exam?.totalMarks, anyCombinedSessionForExam, defaultSessionStartTime, defaultSessionEndTime, editing, activeGroupSubjects, setSch, exam?.passingMarks, exam?.passPercentage]);

  useEffect(() => {
    if (isCombined && activeGroupSubjects.length > 0) {
      const subjectIds = activeGroupSubjects.map((s) => normalizeId(s.id));
      setSch((prev) => {
        const prevIncluded = ensureArray(prev.includedSubjectIds).map(normalizeId);
        const isSame = prevIncluded.length === subjectIds.length && prevIncluded.every((id) => subjectIds.includes(id));
        if (isSame) return prev;
        return { ...prev, includedSubjectIds: subjectIds };
      });
    }
  }, [isCombined, activeGroupSubjects, setSch]);

  const [backendAvailableHallsForSlot, setBackendAvailableHallsForSlot] = useState(null);
  const lastFetchedSlotKeyRef = useRef("");

  useEffect(() => {
    let active = true;
    const slotKey = `${sch.date}_${sch.startTime}_${sch.endTime}_${exam?.id}_${effectiveCampusId}`;
    if (sch.date && sch.startTime && sch.endTime && exam?.id) {
      if (lastFetchedSlotKeyRef.current === slotKey) return;
      lastFetchedSlotKeyRef.current = slotKey;
      fetchBackendAvailableHalls(sch.date, sch.startTime, sch.endTime, exam.id, effectiveCampusId, editing)
        .then((set) => {
          if (active) setBackendAvailableHallsForSlot(set);
        })
        .catch(() => {
          if (active) setBackendAvailableHallsForSlot(null);
        });
    } else {
      lastFetchedSlotKeyRef.current = "";
      setBackendAvailableHallsForSlot(null);
    }
    return () => {
      active = false;
    };
  }, [sch.date, sch.startTime, sch.endTime, exam?.id, effectiveCampusId, editing]);

  const eligibleInvigilators = getEligibleInvigilators(schedules, sch, editing, faculty, sectionSubjects, exam);
  const eligibleRooms = useMemo(() => {
    const list = keepAssignedRooms(getEligibleRooms(schedules, sch, editing, exam, rooms), rooms, sch.hallAssignments);
    if (backendAvailableHallsForSlot && backendAvailableHallsForSlot.size > 0) {
      const verified = list.filter((r) => {
        const id = normalizeId(r.id);
        const rid = normalizeId(r.roomId);
        const num = String(r.roomNumber ?? "").trim().toLowerCase();
        const name = String(r.name ?? r.roomName ?? "").trim().toLowerCase();
        const code = String(r.code ?? r.roomCode ?? "").trim().toLowerCase();
        return (
          backendAvailableHallsForSlot.has(id) ||
          (rid && backendAvailableHallsForSlot.has(rid)) ||
          (num && backendAvailableHallsForSlot.has(num)) ||
          (name && backendAvailableHallsForSlot.has(name)) ||
          (code && backendAvailableHallsForSlot.has(code))
        );
      });
      if (verified.length > 0) return keepAssignedRooms(verified, rooms, sch.hallAssignments);
    }
    return list;
  }, [schedules, sch, editing, exam, rooms, backendAvailableHallsForSlot]);

  // Auto-allocate halls and invigilators in top form when date and times are set
  const autoAssignedSlotRef = useRef("");
  useEffect(() => {
    const slotKey = `${selectedGroupId}_${sch.subjectId || sch.patternName}_${sch.date}_${sch.startTime}_${sch.endTime}`;
    if (
      exam &&
      selectedGroupId &&
      (isCombined ? sch.patternName : sch.subjectId) &&
      sch.date &&
      sch.startTime &&
      sch.endTime &&
      !editing &&
      (!sch.hallAssignments || sch.hallAssignments.length === 0) &&
      autoAssignedSlotRef.current !== slotKey
    ) {
      autoAssignedSlotRef.current = slotKey;
      const autoAssigned = autoAssignHallsAndInvigilators(
        exam,
        selectedGroupId,
        sch.date,
        sch.startTime,
        sch.endTime,
        schedules,
        null,
        rooms,
        faculty,
        programs,
        {
          subjectId: sch.subjectId,
          includedSubjectIds: isCombined ? activeGroupSubjects.map((s) => s.id) : (sch.includedSubjectIds || []),
          subjectsList: sectionSubjects,
        },
        students,
        backendAvailableHallsForSlot,
      );
      if (autoAssigned && autoAssigned.length > 0) {
        setSch((prev) => ({ ...prev, hallAssignments: autoAssigned }));
      }
    }
  }, [exam, selectedGroupId, sch.date, sch.startTime, sch.endTime, sch.subjectId, isCombined, activeGroupSubjects, sectionSubjects, editing, rooms, faculty, programs, students, sch.hallAssignments, sch.includedSubjectIds, schedules, setSch, backendAvailableHallsForSlot, sch.patternName]);

  const handleManualAutoAssignTopForm = async () => {
    if (!exam) return;
    const targetDate = sch.date || exam.startDate;
    const targetStart = formatTimeOnly(sch.startTime || defaultSessionStartTime || "09:00");
    const targetEnd = formatTimeOnly(sch.endTime || defaultSessionEndTime || "12:00", targetStart);

    if (!targetDate) {
      showToast?.("Please specify an examination date before auto-assigning halls.", "warning");
      return;
    }

    let backendHalls = backendAvailableHallsForSlot;
    if (!backendHalls) {
      try {
        backendHalls = await fetchBackendAvailableHalls(targetDate, targetStart, targetEnd, exam.id, effectiveCampusId);
      } catch {
        // fallback
      }
    }

    const autoAssigned = autoAssignHallsAndInvigilators(
      exam,
      selectedGroupId,
      targetDate,
      targetStart,
      targetEnd,
      schedules,
      editing,
      rooms,
      faculty,
      programs,
      {
        subjectId: sch.subjectId,
        includedSubjectIds: isCombined ? activeGroupSubjects.map((s) => s.id) : (sch.includedSubjectIds || []),
        subjectsList: sectionSubjects,
      },
      students,
      backendHalls,
    );
    if (!autoAssigned || autoAssigned.length === 0) {
      showToast?.("Cannot auto-allocate: insufficient hall capacity or available invigilators without conflicts.", "warning");
      return;
    }
    setSch((prev) => ({
      ...prev,
      date: targetDate,
      startTime: targetStart.slice(0, 5),
      endTime: targetEnd.slice(0, 5),
      hallAssignments: autoAssigned,
    }));
    const totalCount = autoAssigned.reduce((sum, a) => sum + (Number(a.candidateCount) || 0), 0);
    showToast?.(`Auto-assigned ${autoAssigned.length} hall(s) for ${totalCount} candidates with invigilators.`, "success");
  };

  // Auto-Generate Schedule Functionality (Group & Pattern-Wise)
  const autoGenerateSchedule = async () => {
    if (!exam || processing) return;
    if (entries.some((entry) => normalizeId(entry.groupId) === normalizeId(selectedGroupId) || matchesScheduleGroup(entry, selectedGroupId, exam, effectiveGroupSubjects))) {
      showToast?.("This Group already has saved schedules. Edit or remove those entries before automatic scheduling.", "error");
      return;
    }
    const activeEligibleRooms = ensureArray(rooms).filter((r) => isExamEligibleRoom(r));
    if (activeEligibleRooms.length === 0) {
      showToast?.("No active exam-eligible rooms available for this campus.", "error");
      return;
    }
    const eligibleRoomIds = activeEligibleRooms
      .map((r) => Number(r.id ?? r.roomId) || (r.id ?? r.roomId))
      .filter(Boolean);

    const currentGroupCode = codeOf(examGroups.length ? examGroups : groups, selectedGroupId, "GROUP");
    const selectedProgramIds = getSelectedProgramsForGroup(exam, selectedGroupId);
    setProcessing(true);
    try {
      // Prioritize custom user-entered start and end timings from the form
      const userStart = formatTimeOnly(sch?.startTime || defaultSessionStartTime || "09:00");
      const userEnd = formatTimeOnly(sch?.endTime || defaultSessionEndTime || "12:00", userStart);

      const response = await apiClient.post(`/api/v1/examinations/${exam.id}/auto-schedule`, {
        groupId: Number(selectedGroupId),
        academicLevelId: Number(exam.academicLevelId || exam.academicLevelIds?.[0] || 0),
        academicLevelIds: ensureArray(exam.academicLevelIds || (exam.academicLevelId ? [exam.academicLevelId] : []))
          .map((id) => Number(id) || id),
        programId: selectedProgramIds.length === 1 ? (Number(selectedProgramIds[0]) || selectedProgramIds[0]) : undefined,
        programIds: selectedProgramIds.map((id) => Number(id) || id),
        totalMarks: Number(exam.totalMarks || sch.totalMarks || 100),
        passingMarks: Number(exam.passingMarks || sch.passingMarks || 35),
        scheduleMode: isCombined ? "PATTERN_WISE" : "SUBJECT_WISE",
        defaultStartTime: userStart,
        defaultEndTime: userEnd,
        skipSundays: true,
        campusId: Number(effectiveCampusId),
        replaceExisting: false,
        availableRoomIds: eligibleRoomIds,
        eligibleHallIds: eligibleRoomIds,
      });

      const generated = response.data?.data ?? response.data ?? [];
      const generatedList = ensureArray(generated);

      // Verify generated schedules only use active exam-eligible rooms; reassign any inactive/ineligible rooms
      const schedResCheck = await apiClient
        .get(`/api/v1/examinations/${exam.id}/schedules`, {
          params: { campusId: effectiveCampusId, _t: Date.now() },
        })
        .catch(() => null);
      const latestRecords = schedResCheck ? unwrap(schedResCheck) : generatedList;
      if (Array.isArray(latestRecords) && latestRecords.length > 0) {
        const normalizedLatest = latestRecords.map((raw) =>
          normalizeScheduleRecord(raw, exam, rooms, faculty, programs, students)
        );
        const targetEntries = normalizedLatest.filter(
          (s) =>
            normalizeId(s.examId) === normalizeId(exam.id) &&
            (normalizeId(s.groupId) === normalizeId(selectedGroupId) ||
              matchesScheduleGroup(s, selectedGroupId, exam, effectiveGroupSubjects))
        );
        for (const entry of targetEntries) {
          const entryAssignments = ensureArray(entry.hallAssignments);
          const hasInvalidRoom =
            entryAssignments.length === 0 ||
            entryAssignments.some((a) => {
              const matched = findRoomMatch(rooms, a);
              return !matched || !isExamEligibleRoom(matched);
            });
          if (hasInvalidRoom && entry.id) {
            const reassigned = autoAssignHallsAndInvigilators(
              exam,
              entry.groupId || selectedGroupId,
              entry.date || exam.startDate,
              formatTimeOnly(entry.startTime || userStart),
              formatTimeOnly(entry.endTime || userEnd, entry.startTime || userStart),
              normalizedLatest,
              entry.id,
              activeEligibleRooms,
              faculty,
              programs,
              {
                subjectId: entry.subjectId,
                includedSubjectIds: entry.includedSubjectIds || [],
                subjectsList: sectionSubjects,
              },
              students,
              null
            );
            if (reassigned && reassigned.length > 0) {
              const updatedEntry = {
                ...entry,
                hallAssignments: reassigned,
                hallId: reassigned[0].hallId,
                roomId: reassigned[0].hallId,
              };
              const rawDto = formatScheduleDto(
                updatedEntry,
                exam.id,
                faculty,
                activeEligibleRooms,
                effectiveCampusId,
                exam,
                masterPatterns
              );
              const sanitizedDto = sanitizeCreateScheduleDto(rawDto);
              await apiClient
                .put(`/api/v1/examinations/${exam.id}/schedules/${entry.id}`, sanitizedDto)
                .catch(() => null);
            }
          }
        }
      }

      if (onReloadSchedules) {
        await onReloadSchedules(exam.id, generated, generated);
      } else {
        const schedRes = await apiClient.get(`/api/v1/examinations/${exam.id}/schedules`, {
          params: { campusId: effectiveCampusId, _t: Date.now() },
        });
        const freshRecords = unwrap(schedRes);
        if (Array.isArray(freshRecords)) {
          setSchedules((prev) => {
            const others = prev.filter((s) => normalizeId(s.examId) !== normalizeId(exam.id));
            return [...freshRecords, ...others];
          });
        }
      }

      if (typeof setEditing === "function") setEditing(null);
      else if (typeof onCancelEdit === "function") onCancelEdit();
      setSch?.((prev) => ({
        ...prev,
        subjectId: "",
        patternName: "",
        date: "",
        startTime: userStart.slice(0, 5),
        endTime: userEnd.slice(0, 5),
        hallAssignments: [],
      }));
      setErrors?.({});
      clearAvailableHallsCache?.();
      showToast?.(`Auto-scheduled ${generated.length} examination session(s) successfully for Group ${currentGroupCode}!`, "success");
    } catch (saveErr) {
      console.error("Auto-Schedule API Error", saveErr.response?.data || saveErr);
      const errorMsg =
        saveErr.response?.data?.message ||
        saveErr.response?.data?.details ||
        getApiErrorMessage(saveErr) ||
        "Failed to auto-schedule examination.";
      showToast?.(errorMsg, "error");
    } finally {
      setProcessing(false);
    }
  };


  const saveSchedule = async (e) => {
    e.preventDefault();
    if (processing || !exam) return;
    setProcessing(true);
    try {
      const includedSubjectIds = isCombined
        ? (activeGroupSubjects.length > 0 ? activeGroupSubjects.map((s) => s.id) : (sch.includedSubjectIds || []))
        : (sch.subjectId ? [sch.subjectId] : (sch.includedSubjectIds || []));

      const x = {};
      if (isCombined) {
        if (!sch.patternName) x.patternName = "Select Examination Pattern.";
        if (!activeGroupSubjects.length) x.patternName = "No saved selected subjects found for this group to schedule in this pattern session.";
        if (!editing && exam?.startDate && canonicalDate(sch.date) !== canonicalDate(exam.startDate)) {
          x.date = `Objective examinations must be scheduled on the examination start date (${canonicalDate(exam.startDate)}).`;
        }
        if (!editing && anyCombinedSessionForExam) {
          if (formatTimeOnly(sch.startTime) !== formatTimeOnly(anyCombinedSessionForExam.startTime)) {
            x.startTime = `Start time must match existing objective session timing (${formatTimeOnly(anyCombinedSessionForExam.startTime)}).`;
          }
          if (formatTimeOnly(sch.endTime) !== formatTimeOnly(anyCombinedSessionForExam.endTime)) {
            x.endTime = `End time must match existing objective session timing (${formatTimeOnly(anyCombinedSessionForExam.endTime)}).`;
          }
        }
      }
      if (!isCombined) {
        if (!sch.subjectId) {
          x.subjectId = "Required";
        } else {
          const isSubjectInSavedSet = activeGroupSubjects.some(
            (s) => normalizeId(s.id) === normalizeId(sch.subjectId),
          );
          if (!isSubjectInSavedSet) {
            x.subjectId = "Subject is not part of the saved selected subjects for this examination.";
          }
        }
      }
      if (!sch.date) x.date = "Required";
      if (!sch.startTime) x.startTime = "Required";
      if (!sch.endTime) x.endTime = "Required";

      let finalAssignments = sch.hallAssignments || [];
      if (!finalAssignments.length && sch.date && sch.startTime && sch.endTime) {
        let backendHalls = backendAvailableHallsForSlot;
        if (!backendHalls) {
          try {
            backendHalls = await fetchBackendAvailableHalls(
              sch.date,
              sch.startTime,
              sch.endTime,
              exam.id,
              effectiveCampusId,
              editing,
            );
          } catch {
            // fallback
          }
        }
        finalAssignments = autoAssignHallsAndInvigilators(
          exam,
          selectedGroupId,
          sch.date,
          sch.startTime,
          sch.endTime,
          schedules,
          editing,
          rooms,
          faculty,
          programs,
          {
            subjectId: sch.subjectId,
            includedSubjectIds,
            subjectsList: sectionSubjects,
          },
          students,
          backendHalls,
        ) || [];
      }

      const groupReqStrength = getScopedCandidateStrength(exam, selectedGroupId, programs, students);
      const groupEnrolled = getScopedGroupStudents(exam, selectedGroupId, programs, students).length;
      const fallbackStrength = groupEnrolled > 0 ? groupEnrolled : (groupReqStrength > 0 ? groupReqStrength : 0);

      if (finalAssignments.length > 0) {
        let remaining = fallbackStrength;
        finalAssignments = finalAssignments.map((a) => {
          let count = Number(a.candidateCount) || 0;
          const rId = a.hallId || a.roomId;
          const roomObj = rooms.find((r) => normalizeId(r.id) === normalizeId(rId) || normalizeId(r.roomId) === normalizeId(rId));
          const roomCap = Number(roomObj?.capacity) || 0;
          if (count <= 0 || (fallbackStrength > 0 && count > fallbackStrength)) {
            if (finalAssignments.length === 1) {
              count = fallbackStrength > 0 ? fallbackStrength : (roomCap > 0 ? roomCap : 40);
            } else {
              count = roomCap > 0 ? Math.min(remaining, roomCap) : Math.min(remaining, Math.ceil(fallbackStrength / finalAssignments.length) || 40);
              remaining = Math.max(0, remaining - count);
            }
          }
          if (roomCap > 0 && count > roomCap) {
            count = Math.min(count, roomCap);
          }
          return {
            ...a,
            candidateCount: count,
          };
        });

        const totalAllocated = finalAssignments.reduce((sum, a) => sum + (Number(a.candidateCount) || 0), 0);
        if (fallbackStrength > 0 && totalAllocated !== fallbackStrength) {
          x.form = `Candidate count (${totalAllocated}) must match with the student count (${fallbackStrength}) according to their group and program selected.`;
          setProcessing(false);
          return setErrors(x);
        }
      }

      const currentGroupCode = codeOf(examGroups.length ? examGroups : groups, selectedGroupId, "GROUP");
      const resolvedStartStr = formatTimeOnly(
        isCombined && anyCombinedSessionForExam && !editing ? (anyCombinedSessionForExam.startTime || sch.startTime) : sch.startTime
      );
      const resolvedEndStr = formatTimeOnly(
        isCombined && anyCombinedSessionForExam && !editing ? (anyCombinedSessionForExam.endTime || sch.endTime) : sch.endTime,
        resolvedStartStr
      );

      const entry = {
        ...sch,
        date: isCombined && !editing ? (canonicalDate(exam.startDate) || sch.date) : sch.date,
        startTime: resolvedStartStr.slice(0, 5),
        endTime: resolvedEndStr.slice(0, 5),
        hallAssignments: finalAssignments,
        groupId: selectedGroupId,
        includedSubjectIds,
        scheduleMode: isCombined ? "PATTERN_WISE" : "SUBJECT_WISE",
      };

      const validationMessages = validateScheduleEntry(
        exam,
        entry,
        schedules,
        editing,
        rooms,
        faculty,
        false,
        sectionSubjects,
        groups,
      );
      if (validationMessages.length) x.form = validationMessages.join(" ");

      if (Object.keys(x).length) {
        setProcessing(false);
        return setErrors(x);
      }

      const enrichedAssignments = finalAssignments.map((a) => {
        const rId = a.hallId || a.roomId;
        const rObj = rooms.find((r) => normalizeId(r.id) === normalizeId(rId) || normalizeId(r.roomId) === normalizeId(rId));
        const rName = rObj?.roomNumber || rObj?.roomName || rObj?.name || a.hallName || (rId ? nameOf(rooms, rId, "") : "");

        const invIds = ensureArray(a.invigilatorIds || a.facultyIds).map(normalizeId).filter(Boolean);
        const invNames = invIds
          .map((fid) => {
            const fObj = faculty.find((f) => normalizeId(f.id) === fid);
            return fObj?.name || nameOf(faculty, fid, "");
          })
          .filter(Boolean)
          .join(", ");

        return {
          ...a,
          hallId: rId,
          roomId: rId,
          hallName: rName,
          roomName: rName,
          roomNumber: rName,
          invigilatorIds: invIds,
          facultyIds: invIds,
          invigilatorName: invNames,
          invigilator: invNames,
        };
      });

      const firstAss = enrichedAssignments[0];
      const firstRoomId = firstAss?.hallId || firstAss?.roomId;
      const numFirstRoom = Number(firstRoomId);
      const validFirstRoom = !isNaN(numFirstRoom) && numFirstRoom > 0 ? numFirstRoom : null;
      const firstRoomName = firstAss?.hallName || firstAss?.roomNumber || (validFirstRoom ? nameOf(rooms, validFirstRoom, "") : "");

      const firstInvId = firstAss?.invigilatorIds?.[0];
      const numFirstInv = Number(firstInvId);
      const validFirstInv = !isNaN(numFirstInv) && numFirstInv > 0 ? numFirstInv : null;
      const firstInvName = validFirstInv ? (faculty.find((f) => normalizeId(f.id) === normalizeId(validFirstInv))?.name || nameOf(faculty, validFirstInv, "")) : "";

      const numGroupId = Number(selectedGroupId);
      const validGroupId = !isNaN(numGroupId) && numGroupId > 0 ? numGroupId : null;

      const numSubId = Number(sch.subjectId);
      const validSubId = !isNaN(numSubId) && numSubId > 0 ? numSubId : null;

      const hallNames = enrichedAssignments.map((a) => a.hallName).filter(Boolean).join(", ") || firstRoomName || "Unassigned Hall";
      const invigilatorNames =
        enrichedAssignments
          .map((a) => `${a.hallName || "Hall"}: ${a.invigilatorName || "Unassigned"}`)
          .filter(Boolean)
          .join(" | ") || firstInvName || "Unassigned Faculty";

      if (isCombined) {
        const levelDisplay = getLevelNames(exam, academicLevels);
        const subjectDisplay = activeGroupSubjects.map((s) => s.name).join(" + ") || "Combined Core Subjects";
        const combinedSessionName = levelDisplay && levelDisplay !== "—"
          ? `${levelDisplay} · ${currentGroupCode} · ${sch.patternName} — ${subjectDisplay}`
          : `${currentGroupCode} · ${sch.patternName} — ${subjectDisplay}`;

        const combinedSchedules = [
          {
            id: editing || "draft-entry",
            examId: exam.id,
            groupId: validGroupId,
            patternName: sch.patternName,
            includedSubjectIds,
            subjectName: combinedSessionName,
            subjectCode: `${isObjective ? "OBJ" : "COMB"}_${currentGroupCode}_${normalizeCodePart(sch.patternName)}`,
            date: entry.date,
            startTime: entry.startTime,
            endTime: entry.endTime,
            totalMarks: sch.totalMarks !== undefined && sch.totalMarks !== "" ? String(sch.totalMarks) : (exam.totalMarks ? String(exam.totalMarks) : "100"),
            passingMarks: sch.passingMarks !== undefined && sch.passingMarks !== "" ? String(sch.passingMarks) : (sch.passPercentage || "35"),
            passPercentage: sch.passPercentage !== undefined && sch.passPercentage !== "" ? String(sch.passPercentage) : (sch.passingMarks || "35"),
            candidateCount: enrichedAssignments.reduce((sum, a) => sum + (Number(a.candidateCount) || 0), 0),
            hallAssignments: enrichedAssignments,
            roomId: validFirstRoom,
            hallId: validFirstRoom,
            roomNumber: firstRoomName || hallNames,
            hall: firstRoomName || hallNames,
            venue: firstRoomName || hallNames,
            roomName: hallNames,
            invigilatorId: validFirstInv,
            invigilator: firstInvName || invigilatorNames,
            invigilatorName: invigilatorNames,
            mode: "Objective",
            examMode: "Objective",
            scheduleMode: "PATTERN_WISE",
            sessionId: sch.sessionId || (sch.patternName ? `SESSION-${sch.patternName}-${selectedGroupId}` : undefined),
            subjectId: sch.subjectId ? Number(sch.subjectId) : validSubId,
            allScheduleIds: sch.allScheduleIds || (editing ? [editing] : []),
            allSubjectIds: sch.allSubjectIds || (sch.subjectId ? [sch.subjectId] : (includedSubjectIds || [])),
          },
        ];
        await onSave(combinedSchedules, editing, false);
      } else {
        const selectedSubject = sectionSubjects.find((s) => String(s.id) === String(sch.subjectId));
        const singleSchedule = [
          {
            id: editing || "draft-entry",
            examId: exam.id,
            groupId: validGroupId,
            subjectId: validSubId,
            subjectName: `[${currentGroupCode}] ${selectedSubject?.name || "Subject"}`,
            subjectCode: selectedSubject?.code || "SUB",
            date: entry.date,
            startTime: entry.startTime,
            endTime: entry.endTime,
            totalMarks: sch.totalMarks !== undefined && sch.totalMarks !== "" ? String(sch.totalMarks) : "100",
            passingMarks: sch.passingMarks !== undefined && sch.passingMarks !== "" ? String(sch.passingMarks) : "28",
            passPercentage: sch.passPercentage !== undefined && sch.passPercentage !== "" ? String(sch.passPercentage) : "28",
            candidateCount: enrichedAssignments.reduce((sum, a) => sum + (Number(a.candidateCount) || 0), 0),
            hallAssignments: enrichedAssignments,
            roomId: validFirstRoom,
            hallId: validFirstRoom,
            roomNumber: firstRoomName || hallNames,
            hall: firstRoomName || hallNames,
            venue: firstRoomName || hallNames,
            roomName: hallNames,
            invigilatorId: validFirstInv,
            invigilator: firstInvName || invigilatorNames,
            invigilatorName: invigilatorNames,
            mode: sch.mode && sch.mode !== "Objective" ? sch.mode : "Written",
            examMode: sch.mode && sch.mode !== "Objective" ? sch.mode : "Written",
            patternName: null,
            includedSubjectIds: validSubId ? [validSubId] : [],
            scheduleMode: "SUBJECT_WISE",
            allScheduleIds: sch.allScheduleIds || (editing ? [editing] : []),
          },
        ];
        await onSave(singleSchedule, editing, false);
      }
    } catch (saveErr) {
      console.error("Save schedule error", saveErr);
      const msg = saveErr.response?.data?.message || saveErr.response?.data?.details || saveErr.message || "Failed to save schedule.";
      showToast?.(msg, "error");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <>
      <div className="exam-toolbar">
        <div>
          <h2>Exam Schedule & Postponement Editor</h2>
          <p>Configure or reschedule subject dates, timings, halls, and invigilator faculty group-wise.</p>
        </div>
        {exam && entries.length > 0 && (
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              onClick={() => {
                const ok = directExportScheduleExcel([exam], schedules, groups, `${exam.name}_Schedule`, programs);
                if (ok) {
                  showToast?.("Schedule exported to Excel successfully.", "success");
                } else {
                  showToast?.("No schedules available to export.", "warning");
                }
              }}
              style={{ display: "flex", alignItems: "center", gap: "6px" }}
            >
              <Award size={15} /> Export Excel (.xlsx)
            </button>
            {/* <button
              type="button"
              className="cms-btn cms-btn-ghost"
              onClick={() => window.print()}
              style={{ display: "flex", alignItems: "center", gap: "6px" }}
            >
              <Printer size={15} /> Print Schedule
            </button> */}
          </div>
        )}
      </div>

      <div className="cms-card exam-schedule-card">
        <div className="cms-card-body">
          <SearchableSingleSelect
            label="Examination *"
            value={examId}
            onChange={setExamId}
            options={schedulableExams.map((ex) => ({
              ...ex,
              name: `${formatDisplayLabel(ex.name)} (${ex.code}) [${ex.status}]`,
            }))}
            placeholder={
              schedulableExams.length
                ? "Select an examination to schedule / reschedule"
                : "No examinations available to schedule"
            }
          />

          {exam ? (
            <>
              <div
                className="exam-context"
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", color: "var(--cms-text, #1e293b)", fontSize: "13px" }}>
                    <strong style={{ fontWeight: "700", color: "var(--cms-text, #0f172a)" }}>
                      {formatDisplayLabel(exam.name)} ({exam.code})
                    </strong>
                    <span style={{ color: "#94a3b8" }}>·</span>
                    <span>{nameOf(boards, exam.boardId)}</span>
                    <span style={{ color: "#94a3b8" }}>·</span>
                    <span>
                      Category: <strong style={{ fontWeight: "700" }}>{exam.examCategory}</strong>
                    </span>
                    <span style={{ color: "#94a3b8" }}>·</span>
                    <span>
                      Levels: {getLevelNames(exam, academicLevels)}
                    </span>
                    <span style={{ color: "#94a3b8" }}>·</span>
                    <span>
                      Groups: <strong style={{ fontWeight: "700" }}>{getGroupNames(exam, groups)}</strong>
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", color: "var(--cms-text, #1e293b)", fontSize: "13px" }}>
                    <span>
                      Pattern: <strong style={{ fontWeight: "700" }}>{formatDisplayLabel(exam.examPattern)}</strong>
                      <span style={{ margin: "0 8px", color: "#94a3b8" }}>·</span>
                      Period: <strong style={{ fontWeight: "700" }}>{d(exam.startDate)} – {d(exam.endDate)}</strong>
                    </span>
                    {onEditPeriod && (
                      <button
                        type="button"
                        className="cms-btn cms-btn-primary exam-edit-period-btn"
                        onClick={() => onEditPeriod(exam)}
                        title="Change examination time period dates"
                      >
                        <Pencil size={11} style={{ marginRight: "2px" }} /> Edit Period
                      </button>
                    )}
                  </div>
                </div>
                <span className={`cms-badge exam-status-badge exam-status-${normalizeStatus(exam.status).toLowerCase()}`}>
                  {normalizeStatus(exam.status) || "DRAFT"}
                </span>
              </div>

              {/* Group Selector Bar */}
              <div className="exam-scope-block" style={{ marginBottom: "20px" }}>
                <div className="exam-scope-header">
                  <label className="exam-scope-label">Target Group Scheduling Tab *</label>
                  <span className="exam-scope-hint">
                    Select a group tab to configure session dates, times, halls, and faculty.
                  </span>
                </div>

                <div className="exam-group-tabs-bar">
                  {examGroups.map((group) => {
                    const isCurrentGroup = String(group.id) === String(selectedGroupId);
                    const groupSubs = getSelectedSubjectsForExam(exam, group.id, sectionSubjects);
                    const groupPatterns =
                      (exam.selectedGroupPatterns && exam.selectedGroupPatterns[group.id]) || [exam.examPattern];
                    const scheduledGroupCount = isCombined
                      ? groupPatterns.filter((pat) =>
                        entries.some(
                          (s) =>
                            (normalizeId(s.groupId) === normalizeId(group.id) || matchesScheduleGroup(s, group.id, exam, effectiveGroupSubjects)) &&
                            (!pat || !s.patternName || String(s.patternName).trim().toLowerCase() === String(pat).trim().toLowerCase()),
                        ),
                      ).length
                      : groupSubs.filter((sub) =>
                        entries.some(
                          (s) =>
                            (normalizeId(s.groupId) === normalizeId(group.id) || matchesScheduleGroup(s, group.id, exam, effectiveGroupSubjects)) &&
                            normalizeId(s.subjectId) === normalizeId(sub.id),
                        ),
                      ).length;
                    const totalGroupCount = isCombined ? groupPatterns.length : groupSubs.length;
                    // Point 16: Group readiness must validate all criteria (rows, dates, halls, capacity, invigilators), not just count
                    const isGroupReady = isGroupScheduleReady(
                      exam,
                      group.id,
                      schedules,
                      effectiveGroupSubjects,
                      rooms,
                      faculty,
                      programs,
                      groups,
                      students,
                    );

                    return (
                      <button
                        key={group.id}
                        type="button"
                        className={`exam-group-tab-btn ${isCurrentGroup ? "current" : ""} ${isGroupReady ? "has-selections" : ""}`}
                        onClick={() => {
                          setSelectedGroupId(group.id);
                          const next = new URLSearchParams(scheduleRoute); next.set("scheduleGroupId", String(group.id)); setScheduleRoute(next);
                          setSch((prev) => ({
                            ...prev,
                            groupId: group.id,
                            subjectId: "",
                            patternName: "",
                            hallAssignments: [],
                          }));
                          if (editing) onCancelEdit();
                          setErrors({});
                        }}
                      >
                        {isGroupReady && <Check size={12} style={{ color: "var(--cms-green)" }} />}
                        {getLevelNames(exam, academicLevels) !== "—" && (
                          <span className="exam-scope-level-tag">{getLevelNames(exam, academicLevels)}</span>
                        )}
                        <span className="exam-group-code">{group.code}</span>
                        <span className="exam-group-name">{group.name.split(" ")[0]}</span>
                        <span
                          className={`exam-group-badge exam-group-readiness-badge ${isGroupReady ? "ready" : "pending"}`}
                          style={{
                            background: isGroupReady ? "var(--cms-green)" : "var(--cms-primary)",
                          }}
                        >
                          {scheduledGroupCount}/{totalGroupCount} {isGroupReady ? "Ready" : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Schedule Entry Form */}
              <form onSubmit={saveSchedule}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "14px",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <h3 style={{ margin: 0, fontSize: "14px", color: "var(--cms-text)" }}>
                    {editing ? "Edit / Postpone Schedule Entry for " : "Schedule Entry for "}
                    <strong>
                      {nameOf(examGroups.length ? examGroups : groups, selectedGroupId)} ({codeOf(examGroups.length ? examGroups : groups, selectedGroupId)})
                    </strong>
                  </h3>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    {["DRAFT", "SCHEDULED"].includes(exam.status) &&
                      entries.filter((s) => normalizeId(s.groupId) === normalizeId(selectedGroupId) || matchesScheduleGroup(s, selectedGroupId, exam, effectiveGroupSubjects)).length === 0 && (
                        <button
                          type="button"
                          className="cms-btn cms-btn-primary"
                          disabled={processing}
                          onClick={autoGenerateSchedule}
                          style={{ whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: "6px" }}
                        >
                          <Wand2 size={14} /> {processing ? "Auto-Scheduling..." : `Auto-Schedule ${codeOf(examGroups.length ? examGroups : groups, selectedGroupId)}`}
                        </button>
                      )}
                  </div>
                </div>

                <div className="cms-form-grid cols-3">
                  {isCombined ? (
                    <SearchableSingleSelect
                      label="Pattern Session *"
                      value={sch.patternName}
                      onChange={(v) => {
                        const currentIncluded = (activeGroupSubjects.length > 0
                          ? activeGroupSubjects
                          : ensureArray(effectiveSectionSubjects).filter((s) => s.isActive !== false && !isLanguageSubject(s))
                        ).map((s) => normalizeId(s.id));
                        setSch((x) => ({
                          ...x,
                          patternName: v,
                          subjectId: "",
                          hallAssignments: [],
                          includedSubjectIds: currentIncluded,
                        }));
                        setErrors((x) => ({ ...x, patternName: undefined }));
                      }}
                      options={activeGroupPatterns.map((pName) => ({ id: pName, name: activeGroupSubjects.length ? `${pName}: ${activeGroupSubjects.map((subject) => subject.name).join(" + ")}` : pName }))}
                      error={errors.patternName}
                      placeholder={`Select Pattern for ${codeOf(groups, selectedGroupId)}`}
                    />
                  ) : (
                    <SearchableSingleSelect
                      label="Subject *"
                      value={sch.subjectId}
                      onChange={(v) => {
                        const sameSubOtherGroup = !editing && schedules.find(
                          (s) =>
                            normalizeId(s.examId) === normalizeId(exam?.id) &&
                            normalizeId(s.subjectId) === normalizeId(v) &&
                            normalizeId(s.groupId) !== normalizeId(selectedGroupId) &&
                            s.date && s.startTime && s.endTime,
                        );
                        setSch((x) => ({
                          ...x,
                          subjectId: v,
                          hallAssignments: editing ? x.hallAssignments : [],
                          ...(sameSubOtherGroup
                            ? {
                              date: sameSubOtherGroup.date,
                              startTime: sameSubOtherGroup.startTime,
                              endTime: sameSubOtherGroup.endTime,
                            }
                            : {}),
                        }));
                        setErrors((x) => ({
                          ...x,
                          subjectId: undefined,
                          ...(sameSubOtherGroup ? { date: undefined, startTime: undefined, endTime: undefined } : {}),
                        }));
                      }}
                      options={editing ? activeGroupSubjects : availableSubjectsToSchedule}
                      error={errors.subjectId}
                      placeholder={`Select ${codeOf(groups, selectedGroupId)} Subject`}
                    />
                  )}

                  <div className="cms-field">
                    <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <label style={{ margin: 0 }}>Exam Date *</label>
                      {!isCombined && exam && activeGroupSubjects.length > 0 && (
                        <button
                          type="button"
                          className="cms-btn cms-btn-ghost"
                          style={{
                            position: "absolute",
                            right: 0,
                            top: "50%",
                            transform: "translateY(-50%)",
                            padding: "2px 8px",
                            fontSize: "11px",
                            height: "auto",
                            minHeight: "22px",
                          }}
                          onClick={() => {
                            const existingDates = groupEntries
                              .filter((s) => String(s.id) !== String(editing))
                              .map((s) => s.date);
                            let nextDate = exam.startDate;
                            if (existingDates.length > 0) {
                              const maxDate = new Date(
                                Math.max(...existingDates.map((dt) => new Date(dt + "T00:00:00").getTime())),
                              );
                              maxDate.setDate(maxDate.getDate() + 1);
                              while (maxDate.getDay() === 0) maxDate.setDate(maxDate.getDate() + 1);
                              const yyyy = maxDate.getFullYear();
                              const mm = String(maxDate.getMonth() + 1).padStart(2, "0");
                              const dd = String(maxDate.getDate()).padStart(2, "0");
                              nextDate = `${yyyy}-${mm}-${dd}`;
                            }
                            if (nextDate <= exam.endDate) {
                              setSch((x) => ({ ...x, date: nextDate }));
                              setErrors((x) => ({ ...x, date: undefined }));
                            }
                          }}
                        >
                          <Sparkles size={12} /> Auto Next Date
                        </button>
                      )}
                    </div>
                    <input
                      type="date"
                      min={exam.startDate}
                      max={exam.endDate}
                      value={isCombined && !editing ? (exam.startDate || sch.date) : sch.date}
                      readOnly={isCombined && !editing}
                      style={isCombined && !editing ? { background: "var(--cms-subtle)", opacity: 0.85 } : {}}
                      title={isCombined ? "Combined examinations are conducted on the common exam date." : ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        setSch((x) => ({ ...x, date: v }));
                        setErrors((x) => ({ ...x, date: undefined }));
                      }}
                    />
                    {isCombined && (
                      <span style={{ fontSize: "11px", color: "var(--cms-muted)", marginTop: "4px", display: "block" }}>
                        Common exam date ({d(exam.startDate)})
                      </span>
                    )}
                    {errors.date && <span className="cms-error">{errors.date}</span>}
                  </div>

                  <Field
                    label="Start Time *"
                    type="time"
                    value={isCombined && !editing && anyCombinedSessionForExam ? anyCombinedSessionForExam.startTime : sch.startTime}
                    readOnly={isCombined && Boolean(anyCombinedSessionForExam) && !editing}
                    onChange={(v) => {
                      setSch((x) => ({ ...x, startTime: v }));
                      setErrors((x) => ({ ...x, startTime: undefined }));
                    }}
                    error={errors.startTime}
                  />

                  <Field
                    label="End Time *"
                    type="time"
                    value={isCombined && !editing && anyCombinedSessionForExam ? anyCombinedSessionForExam.endTime : sch.endTime}
                    readOnly={isCombined && Boolean(anyCombinedSessionForExam) && !editing}
                    onChange={(v) => {
                      setSch((x) => ({ ...x, endTime: v }));
                      setErrors((x) => ({ ...x, endTime: undefined }));
                    }}
                    error={errors.endTime}
                  />

                  <Field
                    label="Total Marks *"
                    type="number"
                    placeholder="e.g. 100"
                    value={sch.totalMarks !== undefined && sch.totalMarks !== null ? sch.totalMarks : "100"}
                    onChange={(v) => {
                      setSch((x) => ({ ...x, totalMarks: v }));
                      setErrors((x) => ({ ...x, totalMarks: undefined }));
                    }}
                    error={errors.totalMarks}
                  />

                  <Field
                    label="Passing Marks *"
                    type="number"
                    placeholder="e.g. 35"
                    min={isCombined ? 35 : Math.ceil((Number(sch.totalMarks) || 100) * 0.35)}
                    max={isCombined ? 100 : (Number(sch.totalMarks) || 100)}
                    value={
                      isCombined
                        ? (sch.passPercentage !== undefined && sch.passPercentage !== null ? sch.passPercentage : (sch.passingMarks !== undefined && sch.passingMarks !== null ? sch.passingMarks : "35"))
                        : (sch.passingMarks !== undefined && sch.passingMarks !== null ? sch.passingMarks : (sch.passPercentage !== undefined && sch.passPercentage !== null ? sch.passPercentage : "35"))
                    }
                    onChange={(v) => {
                      setSch((x) => ({
                        ...x,
                        passingMarks: v,
                        passPercentage: v,
                      }));
                      setErrors((x) => ({
                        ...x,
                        passingMarks: undefined,
                        passPercentage: undefined,
                      }));
                    }}
                    error={errors[isCombined ? "passPercentage" : "passingMarks"]}
                  />

                  {isCombined ? (
                    <Field label="Exam Mode" value={isCombined || isObjective ? "Objective" : (sch.mode || exam?.examCategory || "Combined")} readOnly />

                  ) : (
                    <SearchableSingleSelect
                      label="Exam Mode"
                      value={sch.mode}
                      onChange={(v) => setSch((x) => ({ ...x, mode: v }))}
                      options={["Written"].map((name) => ({ id: name, name }))}
                    />
                  )}
                </div>

                <HallAssignmentEditor
                  assignments={sch.hallAssignments}
                  rooms={eligibleRooms}
                  faculty={eligibleInvigilators}
                  required={getScopedCandidateStrength(exam, selectedGroupId, programs, students)}
                  enrolledStudentCount={getScopedGroupStudents(exam, selectedGroupId, programs, students).length}
                  onRefreshStudents={onRefreshStudents}
                  onRefreshRooms={onRefreshRooms}
                  onChange={(hallAssignments) => setSch((x) => ({ ...x, hallAssignments }))}
                  onAutoAssign={handleManualAutoAssignTopForm}
                />
                {errors.form && <div className="cms-error exam-form-error">{errors.form}</div>}

                <div className="cms-form-actions" style={{ marginTop: "16px" }}>
                  <button
                    type="button"
                    className="cms-btn cms-btn-ghost"
                    onClick={() => {
                      setSch((current) => ({
                        groupId: selectedGroupId,
                        subjectId: "",
                        patternName: "",
                        date: "",
                        startTime: editing ? current.startTime : "09:00",
                        endTime: editing ? current.endTime : "12:00",
                        totalMarks: exam?.totalMarks ? String(exam.totalMarks) : "100",
                          passingMarks: exam?.passingMarks ? String(exam.passingMarks) : "28",
                          passPercentage: exam?.passPercentage ? String(exam.passPercentage) : "28",
                        hallAssignments: [],
                        mode: "Written",
                      }));
                      if (typeof setEditing === "function") setEditing(null);
                      if (typeof onCancelEdit === "function") onCancelEdit();
                      setErrors({});
                    }}
                  >
                    {editing ? "Cancel Edit" : "Clear"}
                  </button>
                  <button className="cms-btn cms-btn-primary" disabled={processing}>
                    {processing
                      ? editing
                        ? "Updating..."
                        : "Saving..."
                      : editing
                        ? "Update / Postpone Entry"
                        : "Save Schedule Entry"}
                  </button>
                </div>
              </form>

              <ScheduleTable
                entries={groupEntries}
                groups={groups}
                canEdit={["DRAFT", "SCHEDULED"].includes(normalizeStatus(exam?.status)) || !exam?.status || exam?.status === "Draft"}
                edit={onEdit}
                remove={onRemove}
                onEditHalls={(s) => setEditingHallsSchedule(s)}
                exam={exam}
                schedules={schedules}
                rooms={rooms}
                onRefreshRooms={onRefreshRooms}
                faculty={faculty}
                programs={programs}
                subjects={sectionSubjects}
                students={students}
                onUpdateSchedule={onUpdateSchedule}
                showToast={showToast}
              />

              {/* Print Area: Clean Printable Timetable Layout */}
              <div className="exam-print-area" aria-hidden="true">
                <div style={{ textAlign: "center", marginBottom: "16px" }}>
                  <h1 style={{ fontSize: "18px", margin: "0 0 4px", fontWeight: "bold" }}>
                    COLLEGE EXAMINATION TIMETABLE / SCHEDULE
                  </h1>
                  <h2 style={{ fontSize: "14px", margin: "0 0 6px" }}>
                    {formatDisplayLabel(exam.name)} ({exam.code}) — {nameOf(boards, exam.boardId)}
                  </h2>
                  <p style={{ fontSize: "12px", margin: 0, color: "#444" }}>
                    Category: <strong>{formatDisplayLabel(exam.examCategory)}</strong> | Pattern: <strong>{formatDisplayLabel(exam.examPattern)}</strong> | Type: <strong>{formatDisplayLabel(exam.examType || "Regular")}</strong> | Period: <strong>{d(exam.startDate)}</strong> to <strong>{d(exam.endDate)}</strong>
                  </p>
                  <p style={{ fontSize: "11px", margin: "4px 0 0", color: "#666" }}>
                    Academic Levels: {getLevelNames(exam, academicLevels)} | Groups: {getGroupNames(exam, groups)}
                  </p>
                </div>

                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Group</th>
                      <th>Subject / Session</th>
                      <th>Subject Code</th>
                      <th>Exam Date</th>
                      <th>Timing</th>
                      <th>Exam Mode</th>
                      <th>Total Marks</th>
                      <th>Passing Marks</th>
                      <th>Room / Hall(s)</th>
                      <th>Invigilator Faculty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((item, idx) => (
                      <tr key={item.id || idx}>
                        <td>{idx + 1}</td>
                        <td><strong>{codeOf(groups, item.groupId)}</strong></td>
                        <td>{item.subjectName || item.patternName || "Session"}</td>
                        <td>{item.subjectCode || "—"}</td>
                        <td>{d(item.date)}</td>
                        <td>{item.startTime} – {item.endTime}</td>
                        <td>{item.mode || "Written"}</td>
                        <td>{item.totalMarks}</td>
                        <td>{item.passingMarks ?? item.passPercentage ?? "—"}</td>
                        <td>
                          {item.roomName && item.roomName !== "—"
                            ? item.roomName
                            : (item.hallAssignments || [])
                              .map((a) => a.hallName || a.roomNumber || a.hallId)
                              .filter(Boolean)
                              .join(", ") || "—"}
                        </td>
                        <td>
                          {item.invigilatorName && item.invigilatorName !== "—"
                            ? item.invigilatorName
                            : (item.hallAssignments || [])
                              .flatMap((a) => a.invigilatorNames || a.invigilatorIds || [])
                              .filter(Boolean)
                              .join(", ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ marginTop: "20px", display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
                  <span>Printed on: {new Date().toLocaleString()}</span>
                  <span>Verified & Approved by Examination Cell</span>
                </div>
              </div>

              <div
                className="exam-finalize"
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
              >
                <span>
                  {entries.length} subject/session schedule(s) configured across {examGroups.length} group(s)
                </span>
                {normalizeStatus(exam.status) === "DRAFT" || exam.status === "Draft" ? (
                  <button
                    type="button"
                    className="cms-btn cms-btn-primary"
                    disabled={processing}
                    style={{ marginLeft: "auto" }}
                    onClick={async () => {
                      const readinessSubs = (sectionSubjects && sectionSubjects.length > 0) ? sectionSubjects : eligibleSubjects;
                      const missing = validateScheduleReadiness(
                        exam,
                        schedules,
                        groups,
                        readinessSubs,
                        rooms,
                        faculty,
                        programs,
                        students,
                      );
                      setReadinessErrors(missing);
                      if (missing.length) return;
                      setProcessing(true);
                      try {
                        await finalize(exam);
                      } finally {
                        setProcessing(false);
                      }
                    }}
                  >
                    <Check size={15} style={{ marginRight: "4px" }} />
                    {processing ? "Finalizing Schedule..." : "Finalize Schedule"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="cms-btn cms-btn-primary"
                    style={{ marginLeft: "auto" }}
                    disabled={true}
                    onClick={() => finalize(exam)}
                  >
                    <Check size={15} style={{ marginRight: "4px" }} />
                    Schedule Finalized
                  </button>
                )}
              </div>
              {readinessErrors.length > 0 && (
                <div className="exam-readiness-errors">
                  {readinessErrors.map((message) => (
                    <div key={message}>{message}</div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="cms-empty" style={{ margin: "24px 0" }}>
              Select an examination to manage schedules or postpone subject dates.
            </div>
          )}
        </div>
      </div>

      {editingHallsSchedule && (
        <EditHallsModal
          schedule={editingHallsSchedule}
          exam={exam}
          schedules={schedules}
          rooms={rooms}
          onRefreshRooms={onRefreshRooms}
          faculty={faculty}
          programs={programs}
          subjects={sectionSubjects}
          students={students}
          onClose={() => setEditingHallsSchedule(null)}
          onSave={async (updatedSchedule) => {
            const saved = await onUpdateSchedule?.(updatedSchedule);
            if (saved) setEditingHallsSchedule(null);
            return saved;
          }}
        />
      )}
    </>
  );
}

// ---------- HALL ASSIGNMENT EDITOR ----------
function HallAssignmentEditor({
  assignments,
  rooms = [],
  faculty = [],
  required,
  enrolledStudentCount = null,
  onRefreshStudents = null,
  onRefreshRooms = null,
  onChange,
  onAutoAssign,
}) {
  const allocated = assignments.reduce((sum, item) => sum + (Number(item.candidateCount) || 0), 0);
  const update = (index, patch) =>
    onChange(assignments.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const selectedHallIds = assignments.map((item) => normalizeId(item.hallId));

  return (
    <section className="exam-hall-section">
      <div className="exam-allocation-summary">
        <span>
          Group Candidate Capacity: <strong>{required} Candidates</strong>
          {enrolledStudentCount !== null && (
            <span
              style={{
                marginLeft: "8px",
                padding: "2px 8px",
                background: "rgba(99, 102, 241, 0.1)",
                borderRadius: "4px",
                fontSize: "12px",
                fontWeight: "500",
                color: "var(--cms-primary, #6366f1)",
              }}
            >
              {enrolledStudentCount} Enrolled Students
            </span>
          )}
        </span>
        <span>
          Allocated across halls: <strong>{allocated}</strong>
        </span>
        <span>
          Remaining: <strong>{Math.max(0, required - allocated)}</strong>
        </span>
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          {onRefreshStudents && (
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              style={{ fontSize: "12px", padding: "4px 8px" }}
              onClick={onRefreshStudents}
              title="Refresh student records from Admissions & Student Management"
            >
              <RefreshCw size={13} style={{ marginRight: "4px" }} /> Sync Students
            </button>
          )}
          {onRefreshRooms && (
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              style={{ fontSize: "12px", padding: "4px 8px" }}
              onClick={onRefreshRooms}
              title="Refresh active classrooms and examination halls from system"
            >
              <RefreshCw size={13} style={{ marginRight: "4px" }} /> Sync Halls
            </button>
          )}
          {onAutoAssign && (
            <button type="button" className="cms-btn cms-btn-ghost" onClick={onAutoAssign}>
              <Wand2 size={14} /> Auto-Assign Halls
            </button>
          )}
          <button
            type="button"
            className="cms-btn cms-btn-ghost"
            onClick={() => {
              if (rooms.length === 0 && onRefreshRooms) {
                onRefreshRooms();
              }
              onChange([...assignments, { hallId: "", candidateCount: "", invigilatorIds: [] }]);
            }}
          >
            <Plus size={14} /> Add Room / Hall
          </button>
        </div>
      </div>

      {assignments.map((assignment, index) => (
        <div className="exam-hall-row" key={`${index}-${assignment.hallId}`}>
          <SearchableSingleSelect
            label="Room / Hall *"
            value={assignment.hallId}
            onChange={(hallId) => {
              const room = rooms.find((r) => normalizeId(r.id) === normalizeId(hallId) || normalizeId(r.roomId) === normalizeId(hallId) || String(r.roomNumber ?? "").trim().toLowerCase() === String(hallId).trim().toLowerCase());
              const rName = room?.roomNumber || room?.roomName || room?.name || "";
              const effectiveId = room ? normalizeId(room.id ?? room.roomId) : hallId;
              const roomCap = Number(room?.capacity) || 0;
              let candidateCount = assignment.candidateCount;
              const alreadyAllocated = assignments.reduce(
                (sum, item, i) => (i === index ? sum : sum + (Number(item.candidateCount) || 0)),
                0
              );
              const remainingNeeded = Math.max(0, required - alreadyAllocated);
              if (!candidateCount || Number(candidateCount) === 0 || assignments.length === 1 || (roomCap > 0 && Number(candidateCount) > roomCap)) {
                if (assignments.length === 1) {
                  candidateCount = required > 0 ? (roomCap > 0 ? Math.min(required, roomCap) : required) : (roomCap || 1);
                } else {
                  candidateCount = remainingNeeded > 0 ? (roomCap > 0 ? Math.min(remainingNeeded, roomCap) : remainingNeeded) : (roomCap > 0 ? Math.min(Number(candidateCount) || roomCap, roomCap) : 0);
                }
              }
              if (roomCap > 0 && Number(candidateCount) > roomCap) {
                candidateCount = roomCap;
              }
              update(index, {
                hallId: effectiveId,
                roomId: effectiveId,
                hallName: rName,
                roomName: rName,
                roomNumber: rName,
                candidateCount,
              });
            }}
            options={rooms
              .filter((room) => {
                const rId = normalizeId(room.id ?? room.roomId);
                const rNum = String(room.roomNumber ?? room.roomName ?? room.name ?? "").trim().toLowerCase();
                const targetId = normalizeId(assignment.hallId ?? assignment.roomId);
                const targetName = String(assignment.hallName || assignment.roomNumber || assignment.roomName || "").trim().toLowerCase();
                return (
                  (targetId && (rId === targetId || rNum === targetId.toLowerCase())) ||
                  (targetName && (rNum === targetName || rId === targetName)) ||
                  !selectedHallIds.includes(rId)
                );
              })
              .map((room) => {
                const effectiveId = normalizeId(room.id ?? room.roomId);
                const roomTypeLabel = room.roomType || room.type || "Classroom";
                const blockInfo = room.blockName ? ` · ${room.blockName}` : "";
                const roomNum = room.roomNumber && !room.name?.includes(room.roomNumber) ? ` (${room.roomNumber})` : "";
                return {
                  ...room,
                  id: effectiveId,
                  roomId: effectiveId,
                  originalName: room.name,
                  roomNumber: room.roomNumber || room.name,
                  name: `${room.name || room.roomNumber || "Room"}${roomNum} · ${roomTypeLabel} · Capacity ${room.capacity}${blockInfo}`,
                };
              })}
            placeholder="Select Exam Hall or Classroom"
            emptyText="No active classrooms or examination halls found"
            onRefresh={onRefreshRooms}
          />

          <Field
            label="Candidate Count *"
            type="number"
            min="1"
            value={assignment.candidateCount}
            onChange={(candidateCount) => update(index, { candidateCount })}
          />

          <SearchableMultiSelect
            label="Invigilator Faculty *"
            selectedIds={assignment.invigilatorIds}
            onChange={(invigilatorIds) => {
              const facultyNames = ensureArray(invigilatorIds)
                .map((id) => {
                  const f = faculty.find((fac) => normalizeId(fac.id) === normalizeId(id));
                  return f?.name || nameOf(faculty, id, "");
                })
                .filter(Boolean)
                .join(", ");
              update(index, {
                invigilatorIds,
                facultyIds: invigilatorIds,
                invigilatorName: facultyNames,
                invigilator: facultyNames,
              });
            }}
            options={faculty.filter(
              (person) =>
                !assignments.some(
                  (item, i) =>
                    i !== index && item.invigilatorIds.map(normalizeId).includes(normalizeId(person.id)),
                ),
            )}
            placeholder="Select Invigilator(s)"
          />

          <button
            type="button"
            className="cms-action-btn danger exam-remove-hall"
            title="Remove room"
            onClick={() => onChange(assignments.filter((_, i) => i !== index))}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
    </section>
  );
}

// ---------- SCHEDULE TABLE (PAGINATED 6 PER PAGE) ----------
// ---------- SCHEDULE TABLE (PAGINATED 6 PER PAGE WITH INLINE TABLE EDITING) ----------
function ScheduleTable({
  entries,
  groups = [],
  canEdit = true,
  edit,
  remove,
  onEditHalls,
  exam = null,
  schedules = [],
  rooms = [],
  onRefreshRooms = null,
  faculty = [],
  programs = [],
  subjects = [],
  students = [],
  onUpdateSchedule = null,
  showToast = null,
}) {
  const [inlineRoute, setInlineRoute] = useSearchParams();
  const inlineRestore = useRef("");
  const inlineLoader = useRef(null);
  const displayEntries = useMemo(() => {
    if (!entries || !entries.length) return [];
    const patternSessionMap = new Map();
    const subjectWiseMap = new Map();
    const result = [];

    entries.forEach((item) => {
      const isItemRegular = isRegularExamination(exam) || String(exam?.examCategory || "").toLowerCase() === "regular" || String(item?.examCategory || "").toLowerCase() === "regular";
      const isPatternWise = !isItemRegular && (
        item.scheduleMode === "PATTERN_WISE" ||
        Boolean(item.patternName && !["regular", "regular pattern", "none"].includes(String(item.patternName).trim().toLowerCase())) ||
        (Array.isArray(item.includedSubjectIds) && item.includedSubjectIds.length > 1)
      );

      const slotDate = canonicalDate(item.date || item.examDate);
      const slotStart = formatTimeOnly(item.startTime);
      const slotEnd = formatTimeOnly(item.endTime);

      const itemAssignments = (item.hallAssignments && item.hallAssignments.length > 0)
        ? item.hallAssignments
        : (item.roomId || item.hallId || item.roomNumber || item.roomName || item.hall || item.venue)
          ? [{
            hallId: item.hallId || item.roomId || item.roomNumber || item.roomName || item.hall || item.venue,
            roomId: item.roomId || item.hallId || item.roomNumber || item.roomName || item.hall || item.venue,
            hallName: item.roomNumber || item.roomName || item.hall || item.venue || "",
            roomName: item.roomNumber || item.roomName || item.hall || item.venue || "",
            roomNumber: item.roomNumber || item.roomName || item.hall || item.venue || "",
            candidateCount: item.candidateCount || item.allocatedCount || item.candidatesCount,
            invigilatorIds: item.invigilatorIds || (item.invigilatorId ? [item.invigilatorId] : []),
            invigilatorName: item.invigilatorName || item.invigilator || "",
          }]
          : [];

      if (!isPatternWise) {
        const subKey = `${normalizeId(item.examId)}_${normalizeId(item.groupId)}_${normalizeId(item.subjectId || item.subjectCode || slotDate)}`;
        if (!subjectWiseMap.has(subKey)) {
          const itemCopy = {
            ...item,
            date: slotDate || item.date,
            startTime: slotStart || item.startTime,
            endTime: slotEnd || item.endTime,
            allScheduleIds: item.id ? [item.id] : [],
            hallAssignments: [...itemAssignments],
            allHallAssignments: [...itemAssignments],
          };
          subjectWiseMap.set(subKey, itemCopy);
          result.push(itemCopy);
        } else {
          // Merge duplicate schedule rows for same subject into one consolidated row
          const existing = subjectWiseMap.get(subKey);
          if (item.id && !existing.allScheduleIds.includes(item.id)) {
            existing.allScheduleIds.push(item.id);
          }
          itemAssignments.forEach((ass) => {
            const assHallId = normalizeId(ass.hallId || ass.roomId);
            const existingAss = existing.hallAssignments?.find(
              (e) => normalizeId(e.hallId || e.roomId) === assHallId
            );
            if (existingAss) {
              existingAss.candidateCount = Math.max(Number(existingAss.candidateCount) || 0, Number(ass.candidateCount) || 0);
              const mergedInv = ensureArray(existingAss.invigilatorIds || existingAss.facultyIds);
              ensureArray(ass.invigilatorIds || ass.facultyIds).forEach((fid) => {
                if (!mergedInv.includes(fid)) mergedInv.push(fid);
              });
              existingAss.invigilatorIds = mergedInv;
            } else if (existing.hallAssignments) {
              existing.hallAssignments.push({ ...ass });
            }
          });
          existing.allHallAssignments = existing.hallAssignments;
          if (existing.hallAssignments?.length > 1) {
            existing.roomName = existing.hallAssignments.map((a) => a.hallName || a.roomNumber).filter(Boolean).join(", ");
            existing.hall = existing.roomName;
            existing.roomNumber = existing.roomName;
          }
        }
        return;
      }

      const slotKey = `${normalizeId(item.examId)}_${normalizeId(item.groupId)}_${slotDate}_${slotStart}_${slotEnd}_${item.patternName || ""}`;

      if (!patternSessionMap.has(slotKey)) {
        const sessionCopy = {
          ...item,
          date: slotDate || item.date,
          startTime: slotStart || item.startTime,
          endTime: slotEnd || item.endTime,
          allScheduleIds: item.id ? [item.id] : [],
          allSubjectIds: item.subjectId ? [item.subjectId] : (item.includedSubjectIds || []),
          allSubjectCodes: item.subjectCode ? [item.subjectCode] : [],
          allSubjectNames: item.subjectName ? [item.subjectName] : [],
          allHallAssignments: [...itemAssignments],
        };
        patternSessionMap.set(slotKey, sessionCopy);
        result.push(sessionCopy);
      } else {
        const existing = patternSessionMap.get(slotKey);
        if (item.id && !existing.allScheduleIds.includes(item.id)) {
          existing.allScheduleIds.push(item.id);
        }
        if (item.subjectId && !existing.allSubjectIds.includes(item.subjectId)) {
          existing.allSubjectIds.push(item.subjectId);
        }
        (item.includedSubjectIds || []).forEach((sId) => {
          if (!existing.allSubjectIds.includes(sId)) {
            existing.allSubjectIds.push(sId);
          }
        });
        if (item.subjectCode && !existing.allSubjectCodes.includes(item.subjectCode)) {
          existing.allSubjectCodes.push(item.subjectCode);
        }
        if (item.subjectName && !existing.allSubjectNames.includes(item.subjectName)) {
          existing.allSubjectNames.push(item.subjectName);
        }
        itemAssignments.forEach((ass) => {
          const assHallId = normalizeId(ass.hallId || ass.roomId);
          const existingAss = existing.allHallAssignments.find(
            (e) => normalizeId(e.hallId || e.roomId) === assHallId
          );
          if (existingAss) {
            existingAss.candidateCount = Math.max(Number(existingAss.candidateCount) || 0, Number(ass.candidateCount) || 0);
            const mergedInv = ensureArray(existingAss.invigilatorIds || existingAss.facultyIds);
            ensureArray(ass.invigilatorIds || ass.facultyIds).forEach((fid) => {
              if (!mergedInv.includes(fid)) mergedInv.push(fid);
            });
            existingAss.invigilatorIds = mergedInv;
          } else {
            existing.allHallAssignments.push({ ...ass });
          }
        });
      }
    });

    return result.map((item) => {
      const isItemPattern = !isRegularExamination(exam) && (
        item.scheduleMode === "PATTERN_WISE" ||
        Boolean(item.patternName && !["regular", "regular pattern", "none"].includes(String(item.patternName).trim().toLowerCase())) ||
        (Array.isArray(item.includedSubjectIds) && item.includedSubjectIds.length > 1)
      );
      const mergedAssignments = (item.allHallAssignments && item.allHallAssignments.length > 0)
        ? item.allHallAssignments
        : (item.hallAssignments && item.hallAssignments.length > 0 ? item.hallAssignments : []);

      const hallDisplay = mergedAssignments.length > 0
        ? mergedAssignments
          .map((a) => a.hallName || a.roomName || a.roomNumber || (a.hallId ? nameOf(rooms, a.hallId, "") : ""))
          .filter(Boolean)
          .join(", ")
        : item.roomName;

      const invDisplay = mergedAssignments.length > 0
        ? mergedAssignments
          .map((a) => {
            const hName = a.hallName || a.roomName || a.roomNumber || "";
            const invIds = ensureArray(a.invigilatorIds || a.facultyIds);
            const isRoomNameOrId = (val) => {
              if (!val || val === "—") return false;
              const tr = String(val).trim();
              if (hName && tr.toLowerCase() === hName.toLowerCase()) return true;
              return (rooms || []).some(
                (r) =>
                  String(r.id) === tr ||
                  String(r.roomId) === tr ||
                  String(r.roomNumber || "").trim().toLowerCase() === tr.toLowerCase() ||
                  String(r.roomName || "").trim().toLowerCase() === tr.toLowerCase()
              );
            };

            const rawInvName = !isRoomNameOrId(a.invigilatorName) && !isRoomNameOrId(a.invigilator)
              ? (a.invigilatorName || a.invigilator || "")
              : "";

            const invNameStr =
              rawInvName ||
              invIds.map((fid) => nameOf(faculty, fid, "")).filter(Boolean).join(", ") ||
              (!isRoomNameOrId(item.invigilatorName) ? item.invigilatorName : "") ||
              (!isRoomNameOrId(item.invigilator) ? item.invigilator : "");
            if (mergedAssignments.length > 1 && hName && invNameStr) {
              return `${hName}: ${invNameStr}`;
            }
            return invNameStr || "—";
          })
          .filter(Boolean)
          .join(" | ")
        : (item.invigilatorName || item.invigilator || "—");

      const combinedCodes = (item.allSubjectCodes && item.allSubjectCodes.length > 0)
        ? item.allSubjectCodes.filter(Boolean).join(" + ")
        : item.subjectCode;
      const combinedNames = (item.allSubjectNames && item.allSubjectNames.length > 0)
        ? item.allSubjectNames.filter(Boolean).join(" + ")
        : item.combinedSubjectsDisplay;

      return {
        ...item,
        subjectCode: isItemPattern && combinedCodes ? combinedCodes : item.subjectCode,
        subjectName: isItemPattern
          ? (item.patternName || item.subjectName)
          : (item.subjectName && item.subjectName !== "Regular" ? item.subjectName : (item.subjectName || item.patternName)),
        combinedSubjectsDisplay: isItemPattern && combinedNames ? combinedNames : (isItemPattern ? item.combinedSubjectsDisplay : ""),
        hallAssignments: mergedAssignments.length > 0 ? mergedAssignments : item.hallAssignments,
        roomName: hallDisplay || item.roomName,
        invigilatorName: invDisplay || item.invigilatorName,
      };
    });
  }, [entries, rooms, faculty, exam]);

  const [page, setPage] = useState(1);
  const pageSize = 6;
  const pages = Math.max(1, Math.ceil(displayEntries.length / pageSize));
  const pagedEntries = displayEntries.slice((page - 1) * pageSize, page * pageSize);
  const rangeStart = displayEntries.length ? (page - 1) * pageSize + 1 : 0;
  const rangeEnd = Math.min(page * pageSize, displayEntries.length);

  const [inlineEditId, setInlineEditIdState] = useState(null);
  const setInlineEditId = (id) => {
    setInlineEditIdState(id);
    if (!id && inlineRoute.get("action") === "inline-halls") {
      const next = new URLSearchParams(inlineRoute); next.delete("action"); next.delete("scheduleId"); setInlineRoute(next);
    }
  };
  const [inlineAssignments, setInlineAssignments] = useState([]);
  const [inlineError, setInlineError] = useState("");
  const [inlineSaving, setInlineSaving] = useState(false);

  useEffect(() => setPage(1), [displayEntries.length]);

  const isExamScheduled = exam && normalizeStatus(exam.status) === "SCHEDULED";
  const canEditAny = Boolean(canEdit && (isExamScheduled || edit || remove));

  const handleToggleInlineEdit = (s, restoring = false) => {
    if (!restoring && inlineEditId !== s.id) { const next = new URLSearchParams(inlineRoute); next.set("action", "inline-halls"); next.set("scheduleId", String(s.id)); next.set("examId", String(s.examId || exam?.id)); setInlineRoute(next); return; }
    if (inlineEditId === s.id) {
      setInlineEditId(null);
      setInlineAssignments([]);
      setInlineError("");
      return;
    }
    const reqStrength = getScopedCandidateStrength(exam, s.groupId, programs, students);
    const raw = (s.hallAssignments || []).map((a) => ({ ...a }));
    let initial = [];
    if (raw.length) {
      let needed = reqStrength;
      initial = raw.map((item) => {
        const room = rooms.find((r) => normalizeId(r.id) === normalizeId(item.hallId ?? item.roomId));
        const roomCap = Number(room?.capacity) || 0;
        let existingCount = Number(item.candidateCount) || 0;
        if (reqStrength > 0 && existingCount > reqStrength) {
          existingCount = reqStrength;
        }
        if (roomCap > 0 && existingCount > roomCap) {
          existingCount = roomCap;
        }
        if (existingCount > 0) {
          needed = Math.max(0, needed - existingCount);
          return {
            ...item,
            hallId: normalizeId(item.hallId ?? item.roomId),
            candidateCount: existingCount,
            invigilatorIds: ensureArray(item.invigilatorIds || item.facultyIds).map(normalizeId).filter((id) => id && id !== "0"),
          };
        }
        const count = roomCap > 0 ? Math.min(needed > 0 ? needed : roomCap, roomCap) : needed;
        needed = Math.max(0, needed - count);
        return {
          ...item,
          hallId: normalizeId(item.hallId ?? item.roomId),
          candidateCount: count,
          invigilatorIds: ensureArray(item.invigilatorIds || item.facultyIds).map(normalizeId).filter((id) => id && id !== "0"),
        };
      });
    } else if (s.hallId || s.roomId) {
      const hid = normalizeId(s.hallId || s.roomId);
      const room = rooms.find((r) => normalizeId(r.id) === hid);
      const roomCap = Number(room?.capacity) || 0;
      let initCount = Number(s.candidateCount) || reqStrength || 0;
      if (reqStrength > 0 && initCount > reqStrength) initCount = reqStrength;
      if (roomCap > 0 && initCount > roomCap) initCount = roomCap;
      initial = [{
        hallId: hid,
        candidateCount: initCount,
        invigilatorIds: ensureArray(s.invigilatorIds || s.facultyIds || (s.invigilatorId ? [s.invigilatorId] : [])).map(normalizeId).filter((id) => id && id !== "0"),
      }];
    } else {
      initial = [{ hallId: "", candidateCount: "", invigilatorIds: [] }];
    }

    setInlineEditId(s.id);
    setInlineAssignments(initial);
    setInlineError("");
  };

  inlineLoader.current = handleToggleInlineEdit;
  useEffect(() => {
    const id = inlineRoute.get("action") === "inline-halls" ? inlineRoute.get("scheduleId") || "" : "";
    if (!id) { inlineRestore.current = ""; setInlineEditIdState(null); return; }
    if (inlineRestore.current === id) return;
    const schedule = displayEntries.find((entry) => String(entry.id) === id);
    if (schedule) { inlineRestore.current = id; inlineLoader.current(schedule, true); }
  }, [inlineRoute, displayEntries]);

  const handleInlineAutoAssign = (s) => {
    const autoAssigned = autoAssignHallsAndInvigilators(
      exam,
      s.groupId,
      s.date,
      s.startTime,
      s.endTime,
      schedules,
      s.id,
      rooms,
      faculty,
      programs,
      {
        subjectId: s.subjectId,
        includedSubjectIds: s.includedSubjectIds,
        subjectsList: subjects,
      },
      students,
    );
    if (!autoAssigned || !autoAssigned.length) {
      setInlineError("Cannot auto-allocate: insufficient hall capacity or available invigilators without conflicts.");
      return;
    }
    setInlineAssignments(autoAssigned);
    setInlineError("");
  };

  const handleInlineSave = async (s) => {
    if (inlineSaving) return;
    const reqStrength = getScopedCandidateStrength(exam, s.groupId, programs, students);
    const valErrors = validateHallAssignments(
      inlineAssignments,
      exam,
      schedules,
      s,
      s.id,
      s.groupId,
      false,
      rooms,
      faculty,
      subjects,
    );
    const allocated = inlineAssignments.reduce((total, a) => total + Number(a.candidateCount || 0), 0);
    if (reqStrength > 0 && allocated !== reqStrength) {
      valErrors.push(`Candidate count (${allocated}) must match with the student count (${reqStrength}) according to their group and program selected.`);
    }
    for (const a of inlineAssignments) {
      const needed = requiredInvigilatorCount(a.candidateCount);
      const validInvCount = ensureArray(a.invigilatorIds).filter(
        (id) => id && normalizeId(id) !== "0" && normalizeId(id) !== "undefined" && normalizeId(id) !== "null",
      ).length;
      if (validInvCount < needed) {
        valErrors.push(
          `${nameOf(rooms, a.hallId, "Hall")} has ${a.candidateCount} candidates and requires at least ${needed} invigilator${needed > 1 ? "s" : ""}.`,
        );
      }
    }

    const eligibleFacultyIds = getEligibleInvigilators(schedules, s, s.id, faculty, subjects, exam).map((f) => normalizeId(f.id));
    for (const a of inlineAssignments) {
      for (const id of a.invigilatorIds || []) {
        const nid = normalizeId(id);
        const fMember = faculty.find((f) => normalizeId(f.id) === nid);
        if (fMember && !eligibleFacultyIds.includes(nid)) {
          const isAssignedSameDay = schedules.some(
            (other) =>
              !isSameSessionOrSelf(other, s, s.id, exam) &&
              canonicalDate(other.scheduleDate || other.date || other.examDate) === canonicalDate(s.scheduleDate || s.date || s.examDate) &&
              hasTimeOverlap(s.startTime, s.endTime, other.startTime, other.endTime) &&
              getScheduleInvigilatorIds(other).includes(nid),
          );
          if (isAssignedSameDay) {
            valErrors.push(`${fMember.name} is already assigned to invigilate another hall during an overlapping time slot.`);
          } else {
            const entrySubjectIds = [s?.subjectId, ...(s?.includedSubjectIds || [])].map(normalizeId).filter(Boolean);
            const teachesSubject = entrySubjectIds.length > 0 && Array.isArray(fMember.subjectsTaught) && entrySubjectIds.some((sId) => fMember.subjectsTaught.map(normalizeId).includes(sId));
            if (teachesSubject) {
              valErrors.push(`${fMember.name} teaches ${s.subjectName || "this subject"} and cannot invigilate their own subject examination.`);
            } else {
              valErrors.push(`${fMember.name} is not an available invigilator.`);
            }
          }
        }
      }
    }

    if (valErrors.length) {
      setInlineError(valErrors.join(" "));
      return;
    }

    const enrichedAssignments = inlineAssignments.map((a) => {
      const rId = a.hallId || a.roomId;
      const rObj = rooms.find((r) => normalizeId(r.id) === normalizeId(rId) || normalizeId(r.roomId) === normalizeId(rId));
      const rName = rObj?.roomNumber || rObj?.roomName || rObj?.name || a.hallName || (rId ? nameOf(rooms, rId, "") : "");

      const invIds = ensureArray(a.invigilatorIds || a.facultyIds).map(normalizeId).filter(Boolean);
      const invNames = invIds
        .map((fid) => {
          const fObj = faculty.find((f) => normalizeId(f.id) === fid);
          return fObj?.name || nameOf(faculty, fid, "");
        })
        .filter(Boolean)
        .join(", ");

      return {
        ...a,
        hallId: rId,
        roomId: rId,
        hallName: rName,
        roomName: rName,
        roomNumber: rName,
        invigilatorIds: invIds,
        facultyIds: invIds,
        invigilatorName: invNames,
        invigilator: invNames,
      };
    });

    const firstAss = enrichedAssignments[0];
    const firstRoomId = firstAss?.hallId || firstAss?.roomId;
    const numFirstRoom = Number(firstRoomId);
    const validFirstRoom = !isNaN(numFirstRoom) && numFirstRoom > 0 ? numFirstRoom : null;
    const firstRoomName = firstAss?.hallName || firstAss?.roomNumber || (validFirstRoom ? nameOf(rooms, validFirstRoom, "") : "");

    const firstInvId = firstAss?.invigilatorIds?.[0];
    const numFirstInv = Number(firstInvId);
    const validFirstInv = !isNaN(numFirstInv) && numFirstInv > 0 ? numFirstInv : null;
    const firstInvName = validFirstInv ? (faculty.find((f) => normalizeId(f.id) === normalizeId(validFirstInv))?.name || nameOf(faculty, validFirstInv, "")) : "";

    const hallNames = enrichedAssignments.map((a) => a.hallName).filter(Boolean).join(", ") || firstRoomName || "Unassigned Hall";
    const invigilatorNames =
      enrichedAssignments
        .map((a) => `${a.hallName || "Hall"}: ${a.invigilatorName || "Unassigned"}`)
        .filter(Boolean)
        .join(" | ") || firstInvName || "Unassigned Faculty";

    const updatedSchedule = {
      ...s,
      hallAssignments: enrichedAssignments,
      roomId: validFirstRoom,
      hallId: validFirstRoom,
      roomNumber: firstRoomName || hallNames,
      hall: firstRoomName || hallNames,
      venue: firstRoomName || hallNames,
      roomName: hallNames,
      invigilatorId: validFirstInv,
      invigilator: firstInvName || invigilatorNames,
      invigilatorName: invigilatorNames,
      candidateCount: allocated,
    };

    setInlineSaving(true);
    try {
      const success = await onUpdateSchedule?.(updatedSchedule);
      if (success !== false) {
        setInlineEditId(null);
        setInlineAssignments([]);
        setInlineError("");
        showToast?.("Halls and invigilators updated successfully inside the table.", "success");
      }
    } catch (err) {
      console.error("Schedule API Error", err.response?.data);
      const apiMsg = err.response?.data?.message || err.response?.data?.details || getApiErrorMessage(err);
      setInlineError(apiMsg || "Failed to update hall assignments.");
    } finally {
      setInlineSaving(false);
    }
  };

  return (
    <div style={{ marginTop: "16px" }}>
      <div className="cms-table-wrap">
        <table className="cms-table exam-schedule-inner-table">
          <thead>
            <tr>
              <th>Subject / Pattern Session</th>
              <th>Group</th>
              <th>Exam Date</th>
              <th>Timing</th>
              <th>Total Marks</th>
              <th>Passing Marks</th>
              <th>Room / Hall(s)</th>
              <th>Invigilator(s)</th>
              <th>Exam Mode</th>
              {canEditAny && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {pagedEntries.length ? (
              pagedEntries.map((s) => (
                <React.Fragment key={s.id}>
                  <tr className={inlineEditId === s.id ? "exam-row-editing" : ""}>
                    <td>
                      <span
                        className="exam-cell-two-lines"
                        title={s.combinedSubjectsDisplay ? `${s.subjectName}: ${s.combinedSubjectsDisplay}` : s.subjectName}
                      >
                        {s.subjectName}
                      </span>
                      <small
                        className="exam-muted"
                        style={{ display: "block", fontSize: "11px", color: "var(--cms-muted)" }}
                        title={s.combinedSubjectsDisplay || s.subjectCode}
                      >
                        {s.subjectCode}
                      </small>
                    </td>
                    <td>
                      <span className="exam-cell-two-lines" title={resolveGroupText(s, exam, groups)}>
                        {resolveGroupText(s, exam, groups)}
                      </span>
                      {(() => {
                        const pName = resolveProgramText(s, exam, programs);
                        if (!pName || pName === "—") return null;
                        return (
                          <small
                            className="exam-muted"
                            style={{ display: "block", fontSize: "11px", color: "var(--cms-muted)" }}
                            title={pName}
                          >
                            {pName}
                          </small>
                        );
                      })()}
                    </td>
                    <td>
                      <div>{d(s.date)}</div>
                    </td>
                    <td>
                      {s.startTime} - {s.endTime}
                    </td>
                    <td>{s.totalMarks || "100"}</td>
                    <td>{s.passingMarks ?? s.passPercentage ?? "—"}</td>
                    <td>
                      <span className="exam-cell-two-lines" title={s.roomName}>
                        {s.roomName}
                      </span>
                    </td>
                    <td>
                      <span className="exam-cell-two-lines" title={s.invigilatorName || "—"}>
                        {s.invigilatorName || "—"}
                      </span>
                    </td>
                    <td>{s.mode || (s.scheduleMode === "PATTERN_WISE" ? "Combined" : "Written")}</td>
                    {canEditAny && (
                      <td>
                        <div className="cms-actions">
                          {canEdit && (
                            <>
                              <button
                                className="cms-action-btn edit"
                                title="Edit / Postpone Date"
                                onClick={() => edit(s)}
                              >
                                <Pencil size={15} />
                              </button>
                              <button className="cms-action-btn danger" title="Remove" onClick={() => remove(s)}>
                                <Trash2 size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>

                  {inlineEditId === s.id && (
                    <tr className="exam-inline-editor-row" key={`inline-edit-${s.id}`}>
                      <td colSpan={canEditAny ? 10 : 9}>
                        <div className="exam-inline-table-editor">
                          <div className="exam-inline-editor-header">
                            <div className="exam-inline-session-info">
                              <span>Session: <strong>{s.subjectName || s.patternName}</strong></span>
                              <span>Exam Date: <strong>{d(s.date)}</strong></span>
                              <span>Timing: <strong>{s.startTime} - {s.endTime}</strong></span>
                              <span>Required: <strong>{getScopedCandidateStrength(exam, s.groupId, programs, students)} Candidates</strong></span>
                            </div>
                            <div className="exam-inline-header-actions">
                              <button
                                type="button"
                                className="cms-btn cms-btn-ghost"
                                style={{ fontSize: "12px", padding: "4px 10px" }}
                                onClick={() => handleInlineAutoAssign(s)}
                              >
                                <Wand2 size={13} style={{ marginRight: "4px" }} /> Auto-Assign Halls
                              </button>
                              <button
                                type="button"
                                className="cms-btn cms-btn-ghost"
                                style={{ fontSize: "12px", padding: "4px 10px" }}
                                onClick={() => setInlineAssignments((prev) => [...prev, { hallId: "", candidateCount: "", invigilatorIds: [] }])}
                              >
                                <Plus size={13} style={{ marginRight: "4px" }} /> Add Room
                              </button>
                            </div>
                          </div>

                          <div className="exam-inline-assignments-list">
                            <HallAssignmentEditor
                              assignments={inlineAssignments}
                              rooms={keepAssignedRooms(getEligibleRooms(schedules, s, s.id, exam, rooms), rooms, inlineAssignments)}
                              faculty={getEligibleInvigilators(schedules, s, s.id, faculty, subjects, exam)}
                              required={getScopedCandidateStrength(exam, s.groupId, programs, students)}
                              enrolledStudentCount={getScopedGroupStudents(exam, s.groupId, programs, students).length}
                              onRefreshRooms={onRefreshRooms}
                              onChange={(newAssignments) => {
                                setInlineAssignments(newAssignments);
                                setInlineError("");
                              }}
                            />
                          </div>

                          {inlineError && (
                            <div className="cms-error" style={{ margin: "10px 0" }}>
                              {inlineError}
                            </div>
                          )}

                          <div className="exam-inline-editor-actions">
                            <button
                              type="button"
                              className="cms-btn cms-btn-ghost"
                              onClick={() => {
                                setInlineEditId(null);
                                setInlineAssignments([]);
                                setInlineError("");
                              }}
                              disabled={inlineSaving}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="cms-btn cms-btn-primary"
                              onClick={() => handleInlineSave(s)}
                              disabled={inlineSaving}
                            >
                              {inlineSaving ? "Saving..." : "Save Assignments"}
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))
            ) : (
              <tr>
                <td colSpan={canEditAny ? 10 : 9}>
                  <div className="cms-empty">No subjects or sessions scheduled yet.</div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {displayEntries.length > pageSize && (
        <div
          className="exam-list-pagination"
          style={{ border: "1px solid var(--cms-border)", borderRadius: "0 0 12px 12px" }}
        >
          <span className="exam-record-summary">
            Showing {rangeStart}–{rangeEnd} of {displayEntries.length} records (6 per page)
          </span>
          <button
            type="button"
            className="cms-btn cms-btn-ghost"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span>
            {page} / {pages}
          </span>
          <button
            type="button"
            className="cms-btn cms-btn-ghost"
            disabled={page === pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

// ---------- EDIT HALLS & INVIGILATORS MODAL ----------
function EditHallsModal({ schedule, exam, schedules, rooms = [], onRefreshRooms = null, faculty = [], programs = [], subjects = [], students = [], onClose, onSave }) {
  const eligibleRooms = keepAssignedRooms(getEligibleRooms(schedules, schedule, schedule.id, exam, rooms), rooms, schedule.hallAssignments);
  const eligibleFaculty = getEligibleInvigilators(schedules, schedule, schedule.id, faculty, subjects, exam);
  const requiredStrength = getScopedCandidateStrength(exam, schedule.groupId, programs, students);
  const refreshRequestedRef = useRef(false);

  useEffect(() => {
    if (!rooms.length && onRefreshRooms && !refreshRequestedRef.current) {
      refreshRequestedRef.current = true;
      onRefreshRooms();
    }
  }, [rooms.length, onRefreshRooms]);

  const [assignments, setAssignments] = useState(() => {
    let raw = (schedule.hallAssignments || []).map((a) => ({ ...a }));
    if (!raw.length && (schedule.roomId || schedule.hallId)) {
      const room = rooms.find((r) => normalizeId(r.id) === normalizeId(schedule.roomId || schedule.hallId));
      const roomCap = Number(room?.capacity) || 0;
      let initCount = Number(schedule.candidateCount) || requiredStrength || 0;
      if (requiredStrength > 0 && initCount > requiredStrength) initCount = requiredStrength;
      if (roomCap > 0 && initCount > roomCap) initCount = roomCap;
      raw = [
        {
          hallId: normalizeId(schedule.roomId || schedule.hallId),
          candidateCount: initCount,
          invigilatorIds: schedule.invigilatorId ? [normalizeId(schedule.invigilatorId)] : [],
        },
      ];
    }
    if (!raw.length) return [];
    let needed = requiredStrength;
    return raw.map((item) => {
      const room = rooms.find((r) => normalizeId(r.id) === normalizeId(item.hallId));
      const roomCap = Number(room?.capacity) || 0;
      let existingCount = Number(item.candidateCount) || 0;
      if (requiredStrength > 0 && existingCount > requiredStrength) {
        existingCount = requiredStrength;
      }
      if (roomCap > 0 && existingCount > roomCap) {
        existingCount = roomCap;
      }
      if (existingCount > 0) {
        needed = Math.max(0, needed - existingCount);
        return { ...item, candidateCount: existingCount };
      }
      const count = roomCap > 0 ? Math.min(needed > 0 ? needed : roomCap, roomCap) : needed;
      needed = Math.max(0, needed - count);
      return { ...item, candidateCount: count };
    });
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const handleAutoAssign = () => {
    const autoAssigned = autoAssignHallsAndInvigilators(
      exam,
      schedule.groupId,
      schedule.date,
      schedule.startTime,
      schedule.endTime,
      schedules,
      schedule.id,
      rooms,
      faculty,
      programs,
      {
        subjectId: schedule.subjectId,
        includedSubjectIds: schedule.includedSubjectIds,
        subjectsList: subjects,
      },
      students,
    );
    if (!autoAssigned) {
      setError("Cannot auto-allocate: insufficient hall capacity or available invigilators without conflicts.");
      return;
    }
    setAssignments(autoAssigned);
    setError("");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (savingRef.current || saving) return;
    const valErrors = validateHallAssignments(
      assignments,
      exam,
      schedules,
      schedule,
      schedule.id,
      schedule.groupId,
      false,
      rooms,
      faculty,
      subjects,
    );
    const allocated = assignments.reduce((total, a) => total + Number(a.candidateCount || 0), 0);
    if (requiredStrength > 0 && allocated < requiredStrength) valErrors.push("Hall allocation must cover the confirmed candidate strength.");
    for (const a of assignments) {
      const needed = requiredInvigilatorCount(a.candidateCount);
      const validInvCount = ensureArray(a.invigilatorIds).filter(
        (id) => id && normalizeId(id) !== "0" && normalizeId(id) !== "undefined" && normalizeId(id) !== "null",
      ).length;
      if (validInvCount < needed) {
        valErrors.push(
          `${nameOf(rooms, a.hallId, "Hall")} has ${a.candidateCount} candidates and requires at least ${needed} invigilator${needed > 1 ? "s" : ""}.`,
        );
      }
    }
    if (valErrors.length) {
      setError(valErrors.join(" "));
      return;
    }

    // Points 7, 8, 9: Validate assigned faculty for availability, simultaneous overlap & own-subject exclusion
    const eligibleFacultyIds = getEligibleInvigilators(schedules, schedule, schedule.id, faculty, subjects, exam).map((f) => normalizeId(f.id));
    for (const a of assignments) {
      for (const id of a.invigilatorIds || []) {
        const nid = normalizeId(id);
        const fMember = faculty.find((f) => normalizeId(f.id) === nid);
        if (fMember && !eligibleFacultyIds.includes(nid)) {
          const isOverlapping = schedules.some(
            (s) =>
              !isSameSessionOrSelf(s, schedule, schedule.id, exam) &&
              canonicalDate(s.scheduleDate || s.date || s.examDate) === canonicalDate(schedule.scheduleDate || schedule.date || schedule.examDate) &&
              hasTimeOverlap(schedule.startTime, schedule.endTime, s.startTime, s.endTime) &&
              getScheduleInvigilatorIds(s).includes(nid),
          );
          if (isOverlapping) {
            setError(`${fMember.name} is already invigilating another exam hall in an overlapping time slot.`);
          } else {
            const entrySubjectIds = [schedule?.subjectId, ...(schedule?.includedSubjectIds || [])].map(normalizeId).filter(Boolean);
            const teachesSubject = entrySubjectIds.length > 0 && Array.isArray(fMember.subjectsTaught) && entrySubjectIds.some((sId) => fMember.subjectsTaught.map(normalizeId).includes(sId));
            if (teachesSubject) {
              setError(`${fMember.name} teaches ${schedule.subjectName || "this subject"} and cannot invigilate their own subject examination.`);
            } else {
              setError(`${fMember.name} is not an active, available invigilator.`);
            }
          }
          return;
        }
      }
    }

    const enrichedAssignments = assignments.map((a) => {
      const rId = a.hallId || a.roomId;
      const rObj = rooms.find((r) => normalizeId(r.id) === normalizeId(rId) || normalizeId(r.roomId) === normalizeId(rId));
      const rName = rObj?.roomNumber || rObj?.roomName || rObj?.name || a.hallName || (rId ? nameOf(rooms, rId, "") : "");

      const invIds = ensureArray(a.invigilatorIds || a.facultyIds).map(normalizeId).filter(Boolean);
      const invNames = invIds
        .map((fid) => {
          const fObj = faculty.find((f) => normalizeId(f.id) === fid);
          return fObj?.name || nameOf(faculty, fid, "");
        })
        .filter(Boolean)
        .join(", ");

      return {
        ...a,
        hallId: rId,
        roomId: rId,
        hallName: rName,
        roomName: rName,
        roomNumber: rName,
        invigilatorIds: invIds,
        facultyIds: invIds,
        invigilatorName: invNames,
        invigilator: invNames,
      };
    });

    const firstAss = enrichedAssignments[0];
    const firstRoomId = firstAss?.hallId || firstAss?.roomId;
    const numFirstRoom = Number(firstRoomId);
    const validFirstRoom = !isNaN(numFirstRoom) && numFirstRoom > 0 ? numFirstRoom : null;
    const firstRoomName = firstAss?.hallName || firstAss?.roomNumber || (validFirstRoom ? nameOf(rooms, validFirstRoom, "") : "");

    const firstInvId = firstAss?.invigilatorIds?.[0];
    const numFirstInv = Number(firstInvId);
    const validFirstInv = !isNaN(numFirstInv) && numFirstInv > 0 ? numFirstInv : null;
    const firstInvName = validFirstInv ? (faculty.find((f) => normalizeId(f.id) === normalizeId(validFirstInv))?.name || nameOf(faculty, validFirstInv, "")) : "";

    const hallNames = enrichedAssignments.map((a) => a.hallName).filter(Boolean).join(", ") || firstRoomName || "Unassigned Hall";
    const invigilatorNames =
      enrichedAssignments
        .map((a) => `${a.hallName || "Hall"}: ${a.invigilatorName || "Unassigned"}`)
        .filter(Boolean)
        .join(" | ") || firstInvName || "Unassigned Faculty";

    const updated = {
      ...schedule,
      hallAssignments: enrichedAssignments,
      roomId: validFirstRoom,
      hallId: validFirstRoom,
      roomNumber: firstRoomName || hallNames,
      hall: firstRoomName || hallNames,
      venue: firstRoomName || hallNames,
      roomName: hallNames,
      invigilatorId: validFirstInv,
      invigilator: firstInvName || invigilatorNames,
      invigilatorName: invigilatorNames,
      candidateCount: allocated,
    };
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave(updated);
    } catch (err) {
      console.error("Schedule API Error", err.response?.data);
      throw err;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal title={`Edit Halls & Invigilators: ${schedule.subjectName}`} onClose={onClose} className="exam-modal">
      <form onSubmit={handleSave}>
        <div
          style={{
            marginBottom: "14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div style={{ fontSize: "13px", color: "var(--cms-muted)" }}>
            Exam Date: <strong>{d(schedule.date)}</strong> · Period:{" "}
            <strong>
              {schedule.startTime} - {schedule.endTime}
            </strong>
          </div>
          <button
            type="button"
            className="cms-btn cms-btn-ghost"
            onClick={handleAutoAssign}
            style={{ fontSize: "12px", padding: "4px 10px" }}
          >
            <Wand2 size={13} style={{ marginRight: "4px" }} /> Auto-Assign Halls & Invigilators
          </button>
        </div>

        <HallAssignmentEditor
          assignments={assignments}
          rooms={eligibleRooms}
          faculty={eligibleFaculty}
          required={requiredStrength}
          enrolledStudentCount={getScopedGroupStudents(exam, schedule.groupId, programs, students).length}
          onRefreshRooms={onRefreshRooms}
          onChange={(newAssignments) => {
            setAssignments(newAssignments);
            setError("");
          }}
        />

        {error && (
          <div className="cms-error" style={{ marginTop: "12px" }}>
            {error}
          </div>
        )}

        <div className="cms-form-actions" style={{ marginTop: "18px" }}>
          <button type="button" className="cms-btn cms-btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="cms-btn cms-btn-primary" disabled={saving}>
            {saving ? "Saving Examinations..." : "Save Hall & Invigilator Assignments"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- GLOBAL SCHEDULE PREVIEW MODAL ----------
function GlobalSchedulePreviewModal({
  targetExams = [],
  schedules = [],
  loading = false,
  groups = [],
  programs = [],
  academicYears = [],
  onClose,
  onExport,
  onExportExcel,
  onExportPdf,
}) {
  const todayFormatted = useMemo(() => formatDDMMYYYY(new Date()), []);
  const THEMES = ["ref-theme-blue", "ref-theme-green", "ref-theme-orange", "ref-theme-purple"];

  return (
    <Modal
      title={
        targetExams.length === 1
          ? `${targetExams[0]?.name || targetExams[0]?.code || "Examination"} Schedule Preview`
          : "Examination Schedules Preview"
      }
      onClose={onClose}
      className="exam-modal exam-preview-modal"
    >
      <div className="exam-preview-container">
        {/* Top Action & Summary Bar */}
        <div className="exam-preview-action-bar">
          <div className="exam-preview-meta-info">
            {targetExams.length === 1 ? (
              <>
                <span className="exam-preview-meta-text">
                  Examination: <strong>{targetExams[0]?.name || targetExams[0]?.code}</strong>
                </span>
                <span className="exam-preview-meta-sep">•</span>
                <span className="exam-preview-meta-text">
                  Status: <strong>{normalizeStatus(targetExams[0]?.status) || "SCHEDULED"}</strong>
                </span>
                <span className="exam-preview-meta-sep">•</span>
                <span className="exam-preview-meta-text">
                  Total Sessions: <strong>{schedules.length}</strong>
                </span>
              </>
            ) : (
              <>
                <span className="exam-preview-meta-text">
                  Scheduled Examinations: <strong>{targetExams.length}</strong>
                </span>
                <span className="exam-preview-meta-sep">•</span>
                <span className="exam-preview-meta-text">
                  Total Sessions: <strong>{schedules.length}</strong>
                </span>
              </>
            )}
          </div>
          <div className="exam-preview-action-buttons">
            <button
              type="button"
              className="cms-btn cms-btn-primary exam-preview-excel-btn"
              onClick={() => (onExportExcel ? onExportExcel(schedules) : onExport?.(schedules))}
              disabled={loading || targetExams.length === 0}
              title="Download Excel spreadsheet matching this layout"
            >
              <FileSpreadsheet size={16} /> Download Excel
            </button>
            <button
              type="button"
              className="cms-btn cms-btn-primary exam-preview-pdf-btn"
              onClick={() => onExportPdf && onExportPdf(schedules)}
              disabled={loading || targetExams.length === 0}
              title="Download PDF document matching this layout"
            >
              <Printer size={16} /> Download PDF
            </button>
            <button
              type="button"
              className="cms-btn cms-btn-ghost exam-preview-close-btn"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>

        {/* Loading State */}
        {loading ? (
          <SkeletonTable columns={6} rows={5} />
        ) : targetExams.length === 0 ? (
          <div className="exam-preview-empty-box">
            <p>No scheduled examinations found.</p>
          </div>
        ) : (
          /* Document Sheet View matching Screenshot 2 reference */
          <div className="ref-doc-wrapper">
            {/* 1. Main Blue Title Banner */}
            <div className="ref-main-title-banner">
              {targetExams.length === 1
                ? `${targetExams[0]?.name || targetExams[0]?.code || "Examination"} Schedule`
                : "Examination Schedules"}
            </div>

            {/* 2. Subheader Row: Generated On */}
            <div className="ref-gen-row">
              <div className="ref-gen-label">Generated On</div>
              <div className="ref-gen-value">{todayFormatted}</div>
              <div className="ref-gen-spacer" />
            </div>

            {/* 3. Examination Blocks */}
            <div className="ref-exams-container">
              {targetExams.map((exam, idx) => {
                const themeClass = THEMES[idx % THEMES.length];
                let examSchedules = schedules.filter((s) => {
                  const sExamId = normalizeId(s.examId ?? s.examinationId);
                  const eExamId = normalizeId(exam.id ?? exam.examinationId);
                  return sExamId && eExamId ? sExamId === eExamId : true;
                });
                if (examSchedules.length === 0 && targetExams.length === 1) {
                  examSchedules = schedules;
                }

                const examTitle = exam.name || exam.examName || "Examination";
                const yearName = nameOf(academicYears, exam.yearId || exam.academicYearId) !== "—"
                  ? nameOf(academicYears, exam.yearId || exam.academicYearId)
                  : (exam.academicYearName || exam.yearName || "");

                const examBanner = yearName && !examTitle.includes(yearName)
                  ? `${examTitle} (${yearName})`
                  : examTitle;

                return (
                  <div key={exam.id || idx} className={`ref-exam-card ${themeClass}`}>
                    {/* Section Header */}
                    <div className="ref-exam-card-header">
                      {examBanner}
                    </div>

                    {/* Schedule Table */}
                    <table className="ref-exam-table">
                      <thead>
                        <tr>
                          <th style={{ width: "24%" }}>Subject</th>
                          <th style={{ width: "16%" }}>Exam Date</th>
                          <th style={{ width: "24%" }}>Invigilator</th>
                          <th style={{ width: "22%" }}>Exam Hall / Room</th>
                          <th style={{ width: "14%" }}>Exam Mode</th>
                        </tr>
                      </thead>
                      <tbody>
                        {examSchedules.length > 0 ? (
                          examSchedules.map((s, sIdx) => {
                            const subjectText = resolveSubjectDisplay(s);
                            const dateText = resolveExamDateDisplay(s, exam);
                            const invigilatorText = resolveInvigilatorDisplay(s);
                            const roomText = resolveRoomDisplay(s);
                            const modeText = resolveModeDisplay(s);

                            return (
                              <tr key={s.id || sIdx}>
                                <td>{subjectText}</td>
                                <td>{dateText}</td>
                                <td>{invigilatorText}</td>
                                <td>{roomText}</td>
                                <td>{modeText}</td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={5} className="ref-empty-schedule-cell">
                              No sessions scheduled for this examination
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------- EXAM DETAILS MODAL ----------
function ExamDetails({ exam, schedules, boards = [], academicYears = [], academicLevels = [], groups = [], programs = [], close }) {
  return (
    <Modal title="Examination Details" onClose={close} className="exam-modal exam-details-modal">
      <section className="exam-view-summary">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <strong>
              {formatDisplayLabel(exam.name)} ({exam.code})
            </strong>
            <p>
              Category: {exam.examCategory} · {nameOf(boards, exam.boardId)} · {nameOf(academicYears, exam.yearId)}
            </p>
            <p>
              Pattern: {formatDisplayLabel(exam.examPattern)} {exam.examType ? `· Type: ${formatDisplayLabel(exam.examType)}` : ""} · Levels: {getLevelNames(exam, academicLevels)} · Programs: {getProgramNames(exam, programs)} · Groups:{" "}
              {getGroupNames(exam, groups)}
            </p>
            <p>
              Period: {d(exam.startDate)} – {d(exam.endDate)}
            </p>
          </div>
          {schedules.length > 0 && (
            <button
              type="button"
              className="cms-btn cms-btn-ghost"
              style={{ fontSize: "12px", padding: "6px 12px", display: "flex", alignItems: "center", gap: "6px" }}
              onClick={() => directExportScheduleExcel([exam], schedules, groups, `${exam.name}_Schedule`, programs)}
            >
              <Award size={14} /> Export Excel (.xlsx)
            </button>
          )}
        </div>
      </section>
      <ScheduleTable entries={schedules} groups={groups} exam={exam} programs={programs} canEdit={false} />
    </Modal>
  );
}

// ---------- EDIT EXAM PERIOD MODAL ----------
function EditExamModal({ exam, schedules, onClose, onSave }) {
  const isCombined = isCombinedExamination(exam);
  const [form, setForm] = useState({
    startDate: exam.startDate,
    endDate: isCombined ? exam.startDate : exam.endDate,
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    if (saving) return;
    const next = {};
    if (!form.startDate) next.startDate = "Required";
    if (isCombined) {
      // Combined examinations derive the end date from the start date.
    } else {
      if (!form.endDate) next.endDate = "Required";
      if (form.startDate && form.endDate && form.endDate < form.startDate) {
        next.endDate = "End date must be on or after start date.";
      }
    }
    if (Object.keys(next).length) return setErrors(next);
    setSaving(true);
    try {
      await onSave({ ...form, endDate: isCombined ? form.startDate : form.endDate });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Edit Examination Period" onClose={onClose} className="exam-modal">
      <form onSubmit={save}>
        <div className="cms-form-grid">
          <Field
            label="Start Date *"
            type="date"
            value={form.startDate}
            onChange={(v) =>
              setForm((x) => ({
                ...x,
                startDate: v,
                ...(isCombined ? { endDate: v } : {}),
              }))
            }
            error={errors.startDate}
          />
          {isCombined ? (
            <div className="cms-field">
              <label>End Date *</label>
              <input
                type="date"
                value={form.startDate || ""}
                readOnly
                style={{ background: "var(--cms-subtle)", cursor: "not-allowed", opacity: 0.85 }}
                title="Combined examinations are conducted on a single combined examination date."
              />
              <span style={{ fontSize: "11px", color: "var(--cms-muted)", marginTop: "4px", display: "block" }}>
                Matches Start Date for combined single-day examination
              </span>
            </div>
          ) : (
            <Field
              label="End Date *"
              type="date"
              min={form.startDate}
              value={form.endDate}
              onChange={(v) => setForm((x) => ({ ...x, endDate: v }))}
              error={errors.endDate}
            />
          )}
        </div>
        <div className="cms-form-actions">
          <button type="button" className="cms-btn cms-btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="cms-btn cms-btn-primary" disabled={saving}>
            {saving ? "Saving Changes..." : "Save Changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- BASE FIELD COMPONENT ----------
function Field({ label, value, onChange, type = "text", error, readOnly, placeholder, min, max }) {
  return (
    <div className={`cms-field ${error ? "has-error" : ""}`}>
      {label && <label>{label}</label>}
      {type === "textarea" ? (
        <textarea
          value={value !== undefined && value !== null ? value : ""}
          readOnly={readOnly}
          placeholder={placeholder}
          onChange={(e) => onChange?.(e.target.value)}
        />
      ) : (
        <input
          type={type}
          value={value !== undefined && value !== null ? value : ""}
          readOnly={readOnly}
          placeholder={placeholder}
          min={min}
          max={max}
          onChange={(e) => onChange?.(e.target.value)}
        />
      )}
      {error && <span className="cms-error">{error}</span>}
    </div>
  );
}
