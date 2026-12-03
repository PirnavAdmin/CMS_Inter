import { useLiveModuleSync } from "@/hooks/useLiveModuleSync.js";
import { Skeleton } from "@/shared/components/Skeleton.jsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, ChevronDown, Copy, Download, Eye, FileSpreadsheet, FileText, MoreVertical, Pencil, Power, Search, Trash2, UserPlus, UsersRound } from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { SkeletonPage, SkeletonTable, SkeletonText, Toast } from "@/shared/components/Ui.jsx";
import apiClient, { getApiErrorMessage } from "@/api/apiClient.js";
import { apiEndpoints, uniqueAcademicYearsByName } from "@/api/apiEndpoints.js";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import "./TimetablePage.css";

const EMPTY = {
  campusId: "",
  boardId: "",
  academicYearId: "",
  academicLevelId: "",
  groupId: "",
  programId: "",
  sectionId: "",
};
const timetableContextUrl = (path, context, search = "") => {
  const params = new URLSearchParams(search);
  ["modal", "structureId", "slotId", "slotDay", "slotPeriodId"].forEach((key) => params.delete(key));
  Object.keys(EMPTY).forEach((key) => { if (context?.[key]) params.set(key, String(context[key])); else params.delete(key); });
  if (Array.isArray(context?.sectionIds)) {
    const sectionIds = [...new Set(context.sectionIds.map(String).filter(Boolean))];
    if (sectionIds.length) params.set("sectionIds", sectionIds.join(","));
    else params.delete("sectionIds");
  }
  if (context?.isPublished !== undefined) params.set("isPublished", String(Boolean(context.isPublished)));
  if (context?.workingDays?.length) params.set("workingDays", context.workingDays.join(","));
  return params.size ? `${path}?${params}` : path;
};
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5, 6];
const WORKING_DAY_OPTIONS = [0, ...DEFAULT_WORKING_DAYS].map((value) => ({
  value,
  shortLabel: DAYS[value].slice(0, 3),
}));
const list = (x) => {
  let value = x;
  // APIs in this module return both { data: [] } and { data: { data: [] } }.
  // Unwrap response envelopes until the collection is reached.
  for (let depth = 0; depth < 4 && value && !Array.isArray(value); depth += 1) {
    if (Array.isArray(value?.$values)) return value.$values;
    const next = value?.data ?? value?.Data ?? value?.items ?? value?.Items ?? value?.result ?? value?.results
      ?? value?.timetableSlots ?? value?.slots ?? value?.generatedSlots
      ?? value?.programs ?? value?.sections;
    if (next === undefined || next === value) break;
    value = next;
  }
  return Array.isArray(value) ? value : (Array.isArray(value?.$values) ? value.$values : []);
};
const pick = (x, ...keys) =>
  keys
    .map((key) => x?.[key])
    .find((value) => value !== undefined && value !== null && value !== "");
const TIMETABLE_CONTEXT_FIELDS = {
  boardId: "Board",
  academicLevelId: "Academic Level",
  academicYearId: "Academic Year",
  groupId: "Group",
  programId: "Program",
  sectionId: "Section",
  campusId: "Campus",
};
const positiveSlotId = (value, label) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new Error(`Select a valid ${label} before saving.`);
  return id;
};
const getTimetableSlotType = (slot) =>
  String(slot?.slotType ?? slot?.SlotType ?? "").trim().toLowerCase() === "leisure" ? "Leisure" : "Teaching";
const getTimetableSlotDay = (slot) => {
  const day = slot?.dayOfWeek ?? slot?.DayOfWeek ?? slot?.dayNumber ?? slot?.DayNumber;
  if (day == null || String(day).trim() === "") return "";
  return Number(day) === 7 ? "0" : String(day).trim();
};
const buildTimetableSlotPayload = (context, form, slotType, slot) => {
  const normalizedType = String(slotType ?? "").trim().toLowerCase();
  if (normalizedType !== "teaching" && normalizedType !== "leisure") {
    throw new Error("Select Teaching or Leisure as the slot type.");
  }
  const payload = Object.fromEntries(
    Object.entries(TIMETABLE_CONTEXT_FIELDS).map(([key, label]) => [key, positiveSlotId(context?.[key], label)]),
  );
  const rawDay = form?.dayOfWeek;
  const dayOfWeek = Number(rawDay);
  if (rawDay == null || String(rawDay).trim() === "" || !Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
    throw new Error("Select a valid day before saving.");
  }
  const leisure = normalizedType === "leisure";
  const staffId = leisure ? 0 : positiveSlotId(form?.facultyId, "Staff");
  return {
    ...payload,
    slotType: leisure ? "Leisure" : "Teaching",
    // The editor uses JavaScript's Sunday=0 convention; the API uses Sunday=7.
    dayOfWeek: dayOfWeek === 0 ? 7 : dayOfWeek,
    periodId: positiveSlotId(form?.periodId, "Period"),
    subjectId: leisure ? 0 : positiveSlotId(form?.subjectId, "Subject"),
    staffId,
    facultyId: staffId,
    roomId: leisure ? 0 : positiveSlotId(form?.roomId, "Room"),
    isPublished: Boolean(slot?.isPublished ?? slot?.IsPublished ?? false),
    remarks: String(form?.remarks ?? ""),
  };
};
const isActiveRecord = (record) => {
  const status = pick(record, "isActive", "IsActive", "active", "Active", "status", "Status");
  if (typeof status === "string") return status.toLowerCase() === "active" || status.toLowerCase() === "true";
  return status !== false && status !== 0;
};
const timetableWorkflowStatus = (source) => {
  const entries = Array.isArray(source) ? source : [source];
  const statuses = entries.map((entry) => String(pick(entry, "status", "Status", "timetableStatus", "TimetableStatus") ?? "").toLowerCase());
  if (entries.some((entry) => pick(entry, "isPublished", "IsPublished") === true) || statuses.some((status) => status === "published")) return "published";
  if (entries.some((entry) => pick(entry, "isApproved", "IsApproved") === true) || statuses.some((status) => status === "approved")) return "approved";
  if (entries.some((entry) => pick(entry, "isValidated", "IsValidated") === true) || statuses.some((status) => status === "validated")) return "validated";
  return "draft";
};
const filePart = (value, fallback) => String(value || fallback).trim().replace(/[^a-z0-9_-]+/gi, "_").replace(/^_+|_+$/g, "") || fallback;
const periodTimeRange = (period) => {
  const source = period?.raw ?? period;
  const start = pick(source, "startTime", "StartTime", "periodStartTime", "PeriodStartTime", "fromTime", "FromTime");
  const end = pick(source, "endTime", "EndTime", "periodEndTime", "PeriodEndTime", "toTime", "ToTime");
  return start && end ? `${String(start).slice(0, 5)} - ${String(end).slice(0, 5)}` : "";
};
const responseFilename = (response, fallback) => {
  const disposition = String(response?.headers?.["content-disposition"] || "");
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = disposition.match(/filename\s*=\s*"?([^";]+)"?/i)?.[1];
  try { return decodeURIComponent(encoded || plain || "").trim() || fallback; }
  catch { return (encoded || plain || "").trim() || fallback; }
};
const downloadResponseFile = (response, fallback) => {
  const blob = response.data instanceof Blob ? response.data : new Blob([response.data]);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = responseFilename(response, fallback);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};
const exportErrorMessage = async (error) => {
  if (error?.response?.data instanceof Blob) {
    try {
      const text = await error.response.data.text();
      const parsed = JSON.parse(text);
      return parsed?.message || parsed?.detail || parsed?.title || text;
    } catch { /* Fall through to the shared formatter. */ }
  }
  return getApiErrorMessage(error);
};
const optionize = (x, ids, labels) =>
  list(x)
    .map((raw) => ({
      id: String(pick(raw, ...ids) ?? ""),
      name: String(pick(raw, ...labels) ?? ""),
      raw,
    }))
    .filter((item) => item.id && item.name);
// Catalog identities and contextual GroupIds are different. Only expose
// contextual records linked to an eligible, active master group.
const validTimetableGroups = (masters, contexts, context) => {
  const idOf = (row, key) => String(pick(row, key, key[0].toUpperCase() + key.slice(1)) ?? "");
  const usable = (row) => isActiveRecord(row)
    && ![true, 1, "true", "1"].includes(pick(row, "isDeleted", "IsDeleted"));
  const byMaster = new Map();
  masters.forEach((master) => {
    const levels = master.eligibleAcademicLevels ?? master.EligibleAcademicLevels ?? master.eligibleLevels ?? master.EligibleLevels;
    if (!usable(master) || idOf(master, "boardId") !== String(context.boardId)
      || !Array.isArray(levels) || !levels.some((level) => usable(level) && idOf(level, "academicLevelId") === String(context.academicLevelId))) return;
    const masterId = idOf(master, "masterGroupId");
    if (!(Number(masterId) > 0)) return;
    const matches = contexts.filter((group) => usable(group)
      && idOf(group, "masterGroupId") === masterId
      && ["boardId", "academicYearId"].every((key) => idOf(group, key) === String(context[key]))
      && (!idOf(group, "campusId") || idOf(group, "campusId") === String(context.campusId))
      && Number.isInteger(Number(idOf(group, "groupId"))) && Number(idOf(group, "groupId")) > 0);
    // Prefer an existing matching-level context, but do not hide the shared
    // group's real ID merely because only its first-year context exists.
    const levelMatches = matches.filter((group) => idOf(group, "academicLevelId") === String(context.academicLevelId));
    const selected = levelMatches.find((group) => idOf(group, "groupId") === String(context.groupId)) ?? levelMatches[0]
      ?? matches.find((group) => idOf(group, "groupId") === String(context.groupId)) ?? matches[0];
    if (selected) byMaster.set(masterId, { id: idOf(selected, "groupId"), name: String(pick(master, "groupName", "GroupName") ?? ""), raw: selected });
  });
  return [...new Map([...byMaster.values()].filter((group) => group.name).map((group) => [group.id, group])).values()];
};
const facultyOptionLabel = (entry) => {
  const source = entry?.raw ?? entry;
  const identifier = pick(
    source,
    "staffCode", "StaffCode", "facultyCode", "FacultyCode", "employeeId", "EmployeeId",
    "staffId", "StaffId", "facultyId", "FacultyId", "id", "Id",
  ) ?? entry?.id;
  return identifier ? `${identifier} - ${entry?.name ?? ""}` : (entry?.name ?? "");
};
const studentOptionLabel = (entry) => {
  const admissionNumber = pick(
    entry?.raw ?? entry,
    "admissionNumber", "AdmissionNumber", "admissionNo", "AdmissionNo",
    "admissionId", "AdmissionId",
  );
  return admissionNumber ? `${admissionNumber} - ${entry?.name ?? ""}` : (entry?.name ?? "");
};
const allocateWeeklyPeriods = (subjects, periodsPerDay) => {
  const initialPeriods = Math.max(0, Math.floor(Number(periodsPerDay) || 0));
  return Object.fromEntries(subjects.map((subject) => [subject.id, initialPeriods]));
};
const sectionsForProgramme = (payload, program, groupId, academicLevelId) => {
  if (!program) return [];
  const programId = String(pick(program.raw, "programId", "ProgramId", "id", "Id") ?? "");
  const groupProgramId = String(pick(program.raw, "groupProgramId", "GroupProgramId") ?? "");
  const allItems = list(payload);
  const matched = allItems.filter((section) => {
    const sectionGroupId = pick(section, "groupId", "GroupId");
    const sectionAcademicLevelId = pick(
      section,
      "academicLevelId", "AcademicLevelId",
      "levelId", "LevelId",
      "yearOfStudyId", "YearOfStudyId",
    );
    const sectionProgramId = String(pick(section, "programId", "ProgramId") ?? "");
    const sectionGroupProgramId = String(pick(section, "groupProgramId", "GroupProgramId") ?? "");
    const groupMatches = sectionGroupId == null || String(sectionGroupId) === String(groupId);
    const academicLevelMatches = sectionAcademicLevelId == null
      || String(sectionAcademicLevelId) === String(academicLevelId);
    const hasProgramMapping = Boolean(sectionProgramId || sectionGroupProgramId);
    const programMatches = !hasProgramMapping
      || (programId && sectionProgramId === programId)
      || (groupProgramId && sectionGroupProgramId === groupProgramId);
    return academicLevelMatches && groupMatches && programMatches;
  });
  if (matched.length > 0) return matched;
  // Robust fallback: if no program-exclusive section exists, expose sections of matching group & level
  return allItems.filter((section) => {
    const sectionGroupId = pick(section, "groupId", "GroupId");
    const sectionAcademicLevelId = pick(
      section,
      "academicLevelId", "AcademicLevelId",
      "levelId", "LevelId",
      "yearOfStudyId", "YearOfStudyId",
    );
    const groupMatches = sectionGroupId == null || String(sectionGroupId) === String(groupId);
    const academicLevelMatches = sectionAcademicLevelId == null || String(sectionAcademicLevelId) === String(academicLevelId);
    return academicLevelMatches && groupMatches;
  });
};
const activeYearId = (payload) => {
  const entries = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.items)
        ? payload.items
        : payload
          ? [payload]
          : [];
  const active = entries.find((entry) => {
    const status = pick(entry, "isActive", "IsActive", "active", "Active", "status", "Status");
    return typeof status === "string" ? status.toLowerCase() === "active" : status !== false;
  });
  return pick(active ?? entries[0], "academicYearId", "yearId", "id", "Id");
};
const valuesOf = (value) =>
  Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
const boardMappedOptions = (options, boards, boardId, idKeys, nameKeys) => {
  if (!boardId) return [];
  const direct = options.filter((option) => String(pick(option.raw, "boardId", "BoardId") ?? "") === String(boardId));
  if (direct.length) return direct;
  const board = boards.find((option) => String(option.id) === String(boardId))?.raw;
  if (!board) return [];
  const ids = idKeys.flatMap((key) => valuesOf(board[key])).map(String).filter(Boolean);
  const names = nameKeys.flatMap((key) => valuesOf(board[key])).map(String).filter(Boolean);
  if (ids.length) {
    const optionsById = new Map(options.map((option) => [String(option.id), option]));
    return ids.map((id, index) => optionsById.get(id) ?? {
      id,
      name: names[index] ?? "",
      raw: board,
    }).filter((option) => option.name);
  }
  const normalizedNames = new Set(names.map((name) => name.toLowerCase()));
  return normalizedNames.size ? options.filter((option) => normalizedNames.has(option.name.toLowerCase())) : [];
};
const structureId = (x) => pick(x, "id", "Id", "periodStructureId");
const timetableId = (x) => pick(x, "id", "Id", "timetableId");
const latestTimetableForContext = async (context) => {
  const response = await apiClient.get(apiEndpoints.timetable.getAll, {
    params: {
      CampusId: Number(context.campusId),
      BoardId: Number(context.boardId),
      AcademicYearId: Number(context.academicYearId),
      AcademicLevelId: Number(context.academicLevelId),
      GroupId: Number(context.groupId),
      ProgramId: Number(context.programId),
      SectionId: Number(context.sectionId),
      PageNumber: 1,
      PageSize: 100,
    },
  });
  if (response.data?.success === false || response.data?.isSuccess === false) {
    throw new Error(response.data?.message || "Unable to check timetable availability.");
  }
  const matches = list(response.data).filter((entry) =>
    (pick(entry, "campusId", "CampusId") == null || String(pick(entry, "campusId", "CampusId")) === String(context.campusId))
    && String(pick(entry, "boardId", "BoardId")) === String(context.boardId)
    && String(pick(entry, "academicYearId", "AcademicYearId")) === String(context.academicYearId)
    && String(pick(entry, "academicLevelId", "AcademicLevelId")) === String(context.academicLevelId)
    && String(pick(entry, "groupId", "GroupId")) === String(context.groupId)
    && String(pick(entry, "programId", "ProgramId", "programmeId", "ProgrammeId")) === String(context.programId)
    && String(pick(entry, "sectionId", "SectionId")) === String(context.sectionId),
  );
  return [...matches].sort((left, right) => {
    const date = (entry) => Date.parse(pick(entry, "generatedAt", "GeneratedAt", "createdAt", "CreatedAt", "updatedAt", "UpdatedAt", "date", "Date") ?? "") || 0;
    return date(right) - date(left) || Number(timetableId(right) ?? 0) - Number(timetableId(left) ?? 0);
  })[0] ?? null;
};
const slotSubjectName = (slot, subjects) =>
  getTimetableSlotType(slot) === "Leisure" ? "Leisure" : pick(slot, "subjectName", "SubjectName")
  ?? pick(slot?.subject, "subjectName", "SubjectName", "name", "Name")
  ?? subjects.find((subject) => String(subject.id) === String(pick(slot, "subjectId", "SubjectId")))?.name
  ?? "Untitled subject";
const slotFacultyName = (slot) => pick(slot, "facultyName", "FacultyName", "staffName", "StaffName") ?? pick(slot?.faculty, "facultyName", "FacultyName", "staffName", "StaffName", "fullName", "FullName", "name", "Name") ?? "Unassigned";
const slotRoomName = (slot) => pick(slot, "roomName", "RoomName", "roomCode", "RoomCode") ?? pick(slot?.room, "roomName", "RoomName", "roomCode", "RoomCode", "name", "Name") ?? "—";
const slotSectionId = (slot) => pick(slot, "sectionId", "SectionId") ?? pick(slot?.section ?? slot?.Section, "sectionId", "SectionId", "id", "Id");
const slotCampusId = (slot) => pick(slot, "campusId", "CampusId") ?? pick(slot?.campus ?? slot?.Campus, "campusId", "CampusId", "id", "Id");
const campusMatches = (record, campusId) => slotCampusId(record) == null || String(slotCampusId(record)) === String(campusId);
const staffIdOf = (record) => String(pick(record, "staffId", "StaffId", "facultyId", "FacultyId", "id", "Id") ?? "");
const campusTeachingStaff = async (campusId) => {
  if (!Number(campusId)) throw new Error("Select a campus first.");
  const records = [];
  for (let page = 1; ; page += 1) {
    const response = await apiClient.get(apiEndpoints.faculty.getAll, {
      params: { CampusId: Number(campusId), StaffType: "Teaching", Status: "Active", PageNumber: page, PageSize: 100 },
    });
    const rows = list(response.data);
    records.push(...rows);
    const total = Number(response.data?.totalCount ?? response.data?.data?.totalCount ?? response.headers?.["x-total-count"]);
    if (!rows.length || (Number.isFinite(total) ? records.length >= total : rows.length < 100)) break;
    if (page >= 100) throw new Error("Unable to verify the complete campus staff list.");
  }
  return records.filter((record) => slotCampusId(record) != null
    && campusMatches(record, campusId) && isActiveRecord(record));
};
const periodNumber = (period) => pick(period?.raw ?? period, "periodNumber", "PeriodNumber", "number", "Number");
const isBreakPeriod = (period) => {
  const raw = period?.raw ?? period;
  const isBreak = pick(raw, "isBreak", "IsBreak", "isBreakPeriod", "IsBreakPeriod");
  const type = String(pick(raw, "periodType", "PeriodType", "type", "Type", "slotType", "SlotType") ?? "").toLowerCase();
  const name = String(pick(raw, "periodName", "name", "Name") ?? period?.name ?? "").toLowerCase();
  return isBreak === true || isBreak === "true" || type.includes("break") || /(break|lunch|interval)/.test(name);
};
const newestSection = (sections) =>
  [...sections].sort((left, right) => {
    const createdKeys = ["createdAt", "CreatedAt", "createdOn", "CreatedOn", "createdDate", "CreatedDate"];
    const rightCreated = Date.parse(pick(right.raw, ...createdKeys) ?? "") || 0;
    const leftCreated = Date.parse(pick(left.raw, ...createdKeys) ?? "") || 0;
    if (rightCreated !== leftCreated) return rightCreated - leftCreated;
    return Number(right.id) - Number(left.id);
  })[0];
const toBreakDefinitions = (items) => {
  let precedingPeriod = 0;
  return list(items)
    .sort((left, right) => Number(pick(left, "sequenceOrder", "SequenceOrder") ?? 0) - Number(pick(right, "sequenceOrder", "SequenceOrder") ?? 0))
    .flatMap((entry) => {
      const breakTypeId = pick(entry, "breakTypeId", "BreakTypeId");
      const periodNumber = Number(pick(entry, "periodNumber", "PeriodNumber") ?? 0);
      if (!breakTypeId && periodNumber > 0) precedingPeriod = periodNumber;
      if (breakTypeId === undefined || breakTypeId === null) return [];
      const afterPeriod = Number(pick(entry, "afterPeriod", "AfterPeriod") ?? precedingPeriod);
      const durationMinutes = Number(pick(entry, "durationMinutes", "DurationMinutes"));
      if (!afterPeriod || !durationMinutes) return [];
      return [{
        breakTypeId: Number(breakTypeId),
        afterPeriod,
        durationMinutes,
        customName: pick(entry, "customName", "CustomName", "name", "Name", "breakTypeName", "BreakTypeName") ?? null,
      }];
    });
};
const periodStructureItems = (payload) => {
  let source = payload;
  for (let depth = 0; depth < 4 && source && !Array.isArray(source); depth += 1) {
    const items = source.items ?? source.Items ?? source.periodStructureItems ?? source.PeriodStructureItems
      ?? source.timeline ?? source.Timeline;
    if (Array.isArray(items)) return items;
    const next = source.data ?? source.Data ?? source.result ?? source.Result;
    if (!next || next === source) break;
    source = next;
  }
  return Array.isArray(source) ? source : [];
};
const assignedPeriodStructureId = (payload) => {
  const queue = [payload];
  const visited = new Set();
  while (queue.length) {
    const source = queue.shift();
    if (!source || typeof source !== "object" || visited.has(source)) continue;
    visited.add(source);
    const directId = pick(source, "periodStructureId", "PeriodStructureId");
    if (directId !== undefined && directId !== null) return directId;
    const nestedStructure = source.periodStructure ?? source.PeriodStructure;
    const nestedId = structureId(nestedStructure);
    if (nestedId !== undefined && nestedId !== null) return nestedId;
    if (Array.isArray(source)) queue.push(...source);
    else {
      ["data", "Data", "result", "Result", "assignment", "Assignment", "items", "Items"].forEach((key) => {
        if (source[key]) queue.push(source[key]);
      });
    }
  }
  return undefined;
};
const periodsWithConfiguredBreaks = (periods, structurePayload) => {
  if (!periods.length || periods.some(isBreakPeriod)) return periods;
  const items = periodStructureItems(structurePayload);
  const definitions = toBreakDefinitions(items);
  if (!definitions.length) return periods;
  const breakSources = items.filter((item) => {
    const breakTypeId = pick(item, "breakTypeId", "BreakTypeId");
    return breakTypeId !== undefined && breakTypeId !== null;
  });
  const breaksByPosition = new Map();
  definitions.forEach((definition, index) => {
    const source = breakSources[index] ?? {};
    const entry = {
      id: `break-${definition.afterPeriod}-${definition.breakTypeId}-${index}`,
      name: String(definition.customName || pick(source, "breakTypeName", "BreakTypeName") || "Break"),
      raw: {
        ...source,
        isBreak: true,
        durationMinutes: definition.durationMinutes,
      },
    };
    const positioned = breaksByPosition.get(definition.afterPeriod) ?? [];
    positioned.push(entry);
    breaksByPosition.set(definition.afterPeriod, positioned);
  });
  return periods.flatMap((period, index) => [period, ...(breaksByPosition.get(index + 1) ?? [])]);
};
function Page({ title, subtitle, action, pageClassName = "", children }) {
  return (
    <DashboardLayout
      title={title}
      subtitle={subtitle}
      breadcrumb={["Operations", "TimeTable"]}
      actions={action}
    >
      <main className={`ttm-page${pageClassName ? ` ${pageClassName}` : ""}`}>
        {children}
      </main>
    </DashboardLayout>
  );
}
function Btn({ children, className = "cms-btn cms-btn-primary", ...props }) {
  return (
    <button type="button" className={className} {...props}>
      {children}
    </button>
  );
}
function Field({ label, children }) {
  return (
    <label className="ttm-field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Modal({ title, onClose, children, className = "" }) {
  const isPeriodStructureModal = className.split(" ").includes("ttm-period-structure-modal");
  const isAssignStructureModal = className.split(" ").includes("ttm-assign-structure-modal");
  const modal = (
    <div className={isPeriodStructureModal ? "timetable-module timetable-period-modal-overlay" : isAssignStructureModal ? "timetable-module timetable-assign-modal-overlay" : "ttm-overlay"}>
      <section className={`ttm-modal ${className}${isPeriodStructureModal ? " timetable-period-modal" : ""}`.trim()}>
        <header className={isPeriodStructureModal ? "timetable-period-modal-header" : undefined}>
          <h2>{title}</h2>
          <button type="button" onClick={onClose}>
            ×
          </button>
        </header>
        {children}
      </section>
    </div>
  );
  return isPeriodStructureModal || isAssignStructureModal ? createPortal(modal, document.body) : modal;
}
function ConfirmDelete({ name, busy, error, onCancel, onConfirm }) {
  return (
    <Modal title="Delete Period Structure?" onClose={busy ? () => {} : onCancel}>
      <div className="ttm-modal-body">
        <p>
          Are you sure you want to delete {name ? `“${name}”` : "this period structure"}? This
          action cannot be undone.
        </p>
        {error && <p className="ttm-validation-error">{error}</p>}
        <footer>
          <Btn className="cms-btn cms-btn-ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Btn>
          <Btn disabled={busy} onClick={onConfirm}>
            {busy ? "Deleting…" : "Delete"}
          </Btn>
        </footer>
      </div>
    </Modal>
  );
}

function useLookups(initial = {}) {
  const { selectedCampusId } = useCampusContext();
  const { selectedBoardId, selectedAcademicYearId } = useAcademicContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const baseContext = { ...EMPTY, ...initial, campusId: initial?.campusId || selectedCampusId || "", boardId: initial?.boardId || selectedBoardId || "", academicYearId: initial?.academicYearId || selectedAcademicYearId || "" };
  const value = { ...baseContext, ...Object.fromEntries(Object.keys(EMPTY).filter((key) => searchParams.has(key)).map((key) => [key, searchParams.get(key)])), campusId: selectedCampusId || searchParams.get("campusId") || baseContext.campusId, boardId: selectedBoardId || searchParams.get("boardId") || baseContext.boardId, academicYearId: selectedAcademicYearId || searchParams.get("academicYearId") || baseContext.academicYearId };
  const lookupNavigation = useRef(null);
  lookupNavigation.current = { value, searchParams, setSearchParams };
  const setValue = useCallback((update) => {
    const current = lookupNavigation.current;
    const next = typeof update === "function" ? update(current.value) : update;
    if (next === current.value) return;
    const params = new URLSearchParams(current.searchParams);
    Object.keys(EMPTY).forEach((key) => params.set(key, String(next[key] ?? "")));
    if (params.toString() !== current.searchParams.toString()) {
      lookupNavigation.current = { ...current, value: next, searchParams: params };
      current.setSearchParams(params, { replace: true });
    }
  }, []);
  const [sectionsReloadKey, setSectionsReloadKey] = useState(0);
  const [data, setData] = useState({
    boards: [],
    years: [],
    allYears: [],
    levels: [],
    allLevels: [],
    groups: [],
    groupsLoading: false,
    groupsError: "",
    programs: [],
    programsLoading: false,
    sections: [],
    sectionsLoading: false,
    sectionsError: false,
    subjects: [],
    periods: [],
    rooms: [],
  });
  const prevCampusRef = useRef(selectedCampusId);
  const prevBoardRef = useRef(selectedBoardId);
  const prevYearRef = useRef(selectedAcademicYearId);

  useEffect(() => {
    const campusId = String(selectedCampusId ?? initial?.campusId ?? "");
    const boardId = String(selectedBoardId ?? initial?.boardId ?? "");
    const academicYearId = String(selectedAcademicYearId ?? initial?.academicYearId ?? "");

    const campusChanged = prevCampusRef.current !== undefined && prevCampusRef.current !== selectedCampusId;
    const boardChanged = prevBoardRef.current !== undefined && prevBoardRef.current !== selectedBoardId;
    const yearChanged = prevYearRef.current !== undefined && prevYearRef.current !== selectedAcademicYearId;

    prevCampusRef.current = selectedCampusId;
    prevBoardRef.current = selectedBoardId;
    prevYearRef.current = selectedAcademicYearId;

    setValue((current) => {
      if (campusChanged || boardChanged || yearChanged) {
        return { ...current, campusId, boardId, academicYearId };
      }

      const nextCampus = current.campusId || campusId;
      const nextBoard = current.boardId || boardId;
      const nextYear = current.academicYearId || academicYearId;

      if (current.campusId === nextCampus && current.boardId === nextBoard && current.academicYearId === nextYear) {
        return current;
      }

      return {
        ...current,
        campusId: nextCampus,
        boardId: nextBoard,
        academicYearId: nextYear,
      };
    });
  }, [initial?.academicYearId, initial?.boardId, initial?.campusId, selectedAcademicYearId, selectedBoardId, selectedCampusId, setValue]);
  useEffect(() => {
    Promise.allSettled([
      apiClient.get(apiEndpoints.boards.getAll, { params: { Status: true } }),
      apiClient.get(apiEndpoints.academicYears.getAll, { params: { CampusId: selectedCampusId, Status: true, PageNumber: 1, PageSize: 100 } }),
      apiClient.get(apiEndpoints.boards.academicLevels),
    ]).then((r) =>
      setData((current) => ({
        ...current,
        boards:
          r[0].status === "fulfilled"
            ? optionize(r[0].value.data, ["boardId", "id", "Id"], ["boardName", "name", "Name"]).filter((board) => isActiveRecord(board.raw))
            : [],
        years:
          r[1].status === "fulfilled"
            ? optionize(
                r[1].value.data,
                ["academicYearId", "id", "Id"],
                ["academicYearName", "yearName", "name", "Name"],
              ).filter((year) => isActiveRecord(year.raw))
            : [],
        allYears:
          r[1].status === "fulfilled"
            ? optionize(
                r[1].value.data,
                ["academicYearId", "id", "Id"],
                ["academicYearName", "yearName", "name", "Name"],
              ).filter((year) => isActiveRecord(year.raw))
            : [],
        allLevels:
          r[2].status === "fulfilled"
            ? optionize(
                r[2].value.data,
                ["academicLevelId", "levelId", "id", "Id"],
                ["academicLevelName", "levelName", "name", "Name"],
              )
            : [],
      })),
    );
  }, [selectedCampusId]);
  useEffect(() => {
    if (!value.campusId) {
      setData((current) => ({ ...current, rooms: [] }));
      return undefined;
    }
    let cancelled = false;
    apiClient.get(apiEndpoints.rooms.getAll, {
      params: { CampusId: Number(value.campusId), IsActive: true, PageSize: 100 },
    }).then((response) => {
      if (cancelled) return;
      setData((current) => ({
        ...current,
        rooms: optionize(response.data, ["roomId", "id", "Id"], ["roomName", "name", "Name", "roomCode"])
          .filter((room) => isActiveRecord(room.raw)),
      }));
    }).catch(() => {
      if (!cancelled) setData((current) => ({ ...current, rooms: [] }));
    });
    return () => { cancelled = true; };
  }, [value.campusId]);
  useEffect(() => {
    if (!value.boardId) return undefined;
    let cancelled = false;
    apiClient
      .get(apiEndpoints.academicYears.active, { params: { boardId: value.boardId } })
      .then((response) => {
        const yearId = activeYearId(response.data);
        if (!cancelled) {
          const mappedYears = uniqueAcademicYearsByName(boardMappedOptions(
            data.allYears,
            data.boards,
            value.boardId,
            ["academicYearIds", "AcademicYearIds", "yearIds", "YearIds"],
            ["academicYearNames", "AcademicYearNames", "yearNames", "YearNames"],
          ), (item) => item.name);
          const selectedYear = yearId ? String(yearId) : mappedYears[0]?.id;
          setValue((current) =>
            // A generated draft is opened with its full context. Do not
            // replace that context while the lookup data is refreshing,
            // otherwise the Draft screen is left with only the board value
            // and appears to return to the setup screen.
            current.boardId === value.boardId && !current.academicYearId && selectedYear
              ? { ...current, academicYearId: selectedYear, academicLevelId: "", groupId: "", programId: "", sectionId: "" }
              : current,
          );
        }
      })
      .catch(() => {
        const mappedYears = uniqueAcademicYearsByName(boardMappedOptions(
          data.allYears,
          data.boards,
          value.boardId,
          ["academicYearIds", "AcademicYearIds", "yearIds", "YearIds"],
          ["academicYearNames", "AcademicYearNames", "yearNames", "YearNames"],
        ), (item) => item.name);
        if (!cancelled && mappedYears[0]?.id) {
          setValue((current) =>
            current.boardId === value.boardId && !current.academicYearId
              ? { ...current, academicYearId: mappedYears[0].id, academicLevelId: "", groupId: "", programId: "", sectionId: "" }
              : current,
          );
        }
      });
    return () => { cancelled = true; };
  }, [value.boardId, data.allYears, data.boards, setValue]);
  useEffect(() => {
    if (!value.boardId) return undefined;
    let cancelled = false;
    Promise.allSettled([
      apiClient.get(apiEndpoints.boards.academicLevels, { params: { boardId: value.boardId } }),
    ])
      .then(([levelsResult]) => {
        if (cancelled) return;
        if (levelsResult.status === "fulfilled") {
          const levels = optionize(levelsResult.value.data, ["academicLevelId", "levelId", "id", "Id"], ["academicLevelName", "levelName", "name", "Name"]);
          setValue((current) => current.boardId === value.boardId && current.academicLevelId && !levels.some((level) => level.id === String(current.academicLevelId))
            ? { ...current, academicLevelId: "", groupId: "", programId: "", sectionId: "" } : current);
        }
        setData((current) => ({
          ...current,
          years: uniqueAcademicYearsByName(boardMappedOptions(
            current.allYears,
            current.boards,
            value.boardId,
            ["academicYearIds", "AcademicYearIds", "yearIds", "YearIds"],
            ["academicYearNames", "AcademicYearNames", "yearNames", "YearNames"],
          ), (item) => item.name),
          levels:
            levelsResult.status === "fulfilled"
              ? optionize(
                  levelsResult.value.data,
                  ["academicLevelId", "levelId", "id", "Id"],
                  ["academicLevelName", "levelName", "name", "Name"],
                )
              : boardMappedOptions(
                  current.allLevels,
                  current.boards,
                  value.boardId,
                  ["academicLevelIds", "AcademicLevelIds", "levelIds", "LevelIds"],
                  ["academicLevelNames", "AcademicLevelNames", "levelNames", "LevelNames"],
                ),
        }));
      })
      .catch(() => { if (!cancelled) setData((current) => ({ ...current, levels: [] })); });
    return () => { cancelled = true; };
  }, [
    value.boardId,
    data.allYears,
    data.allLevels,
    data.boards,
    setValue,
  ]);
  const selectedGroupRef = useRef(value.groupId);
  useEffect(() => { selectedGroupRef.current = value.groupId; }, [value.groupId]);
  useEffect(() => {
    let cancelled = false;
    const context = { campusId: value.campusId, boardId: value.boardId, academicYearId: value.academicYearId, academicLevelId: value.academicLevelId };
    setData((current) => ({ ...current, groups: [], groupsLoading: Boolean(context.boardId && context.academicYearId && context.academicLevelId), groupsError: "" }));
    if (!context.boardId || !context.academicYearId || !context.academicLevelId) return undefined;
    const load = async () => {
      try {
        const groupRes = await apiClient.get(apiEndpoints.groups.dropdown, {
          params: { boardId: Number(context.boardId), academicYearId: Number(context.academicYearId), academicLevelId: Number(context.academicLevelId) },
        });
        if (groupRes.data?.success === false) throw new Error(groupRes.data.message || "Unable to load groups.");
        if (cancelled) return;
        const groupsRaw = list(groupRes.data);
        const groups = groupsRaw.map((item) => ({
          id: String(item.groupId ?? item.id),
          groupId: String(item.groupId ?? item.id),
          name: item.groupName || item.name || "-",
          code: item.groupCode || item.code || "-",
          ...item,
        }));
        setData((current) => ({ ...current, groups, groupsLoading: false }));
        setValue((current) => Object.keys(context).every((key) => String(current[key]) === String(context[key]))
          && current.groupId && !groups.some((group) => group.id === String(current.groupId))
          ? { ...current, groupId: "", programId: "", sectionId: "" } : current);
      } catch (error) {
        if (!cancelled) setData((current) => ({ ...current, groups: [], groupsLoading: false, groupsError: getApiErrorMessage(error) || "Unable to load groups." }));
      }
    };
    load();
    return () => { cancelled = true; };
  }, [value.campusId, value.boardId, value.academicYearId, value.academicLevelId, setValue]);
  useEffect(() => {
    if (!value.groupId) {
      setData((current) => ({ ...current, programs: [], programsLoading: false }));
      return undefined;
    }
    let cancelled = false;
    setData((current) => ({ ...current, programs: [], programsLoading: true }));
    apiClient
      .get(apiEndpoints.groups.programs(value.groupId))
      .then((response) => {
        if (cancelled) return;
        if (response.data?.success === false) throw new Error(response.data.message || "Unable to load programs.");
        const programs = optionize(response.data,
          ["programId", "ProgramId", "id", "Id", "groupProgramId", "GroupProgramId"],
          ["programName", "programme", "program", "name", "Name"],
        ).filter((program) => isActiveRecord(program.raw));
        setValue((current) => current.groupId === value.groupId && current.programId && !programs.some((program) => program.id === String(current.programId))
          ? { ...current, programId: "", sectionId: "" } : current);
        setData((current) => ({
          ...current,
          programs,
          programsLoading: false,
        }));
      })
      .catch(() => {
        if (!cancelled) setData((current) => ({ ...current, programs: [], programsLoading: false }));
      });
    return () => { cancelled = true; };
  }, [value.groupId, setValue]);
  useEffect(() => {
    if (!value.groupId) return;
    let cancelled = false;
    const selectedProgram = data.programs.find((program) => String(program.id) === String(value.programId));
    setData((current) => ({
      ...current,
      sections: value.programId ? current.sections : [],
      sectionsLoading: Boolean(value.programId),
      sectionsError: false,
    }));
    const sectionFetchPromise = (async () => {
      if (!value.programId || !selectedProgram) return { data: [] };
      const programIdVal = pick(selectedProgram?.raw, "programId", "ProgramId", "id", "Id");
      try {
        const res = await apiClient.get(apiEndpoints.sections.search, {
          params: {
            AcademicLevelId: Number(value.academicLevelId),
            GroupId: Number(value.groupId),
            ProgramId: programIdVal,
            CampusId: Number(value.campusId),
            IsActive: true,
          },
        });
        const items = list(res.data);
        if (items.length > 0) return res;
        // Fallback: If no sections found for this specific program ID, search all active sections for this group & level
        const fallbackRes = await apiClient.get(apiEndpoints.sections.search, {
          params: {
            AcademicLevelId: Number(value.academicLevelId),
            GroupId: Number(value.groupId),
            CampusId: Number(value.campusId),
            IsActive: true,
          },
        });
        return fallbackRes;
      } catch {
        return { data: [] };
      }
    })();

    Promise.allSettled([
      sectionFetchPromise,
      apiClient.get(apiEndpoints.subjects.context, {
        params: {
          boardId: value.boardId || selectedBoardId || 0,
          groupId: value.groupId,
          academicLevelId: value.academicLevelId,
        },
      }),
      apiClient.get(apiEndpoints.periods.getAll, {
        params: {
          campusId: value.campusId,
          boardId: value.boardId,
          academicYearId: value.academicYearId,
          academicLevelId: value.academicLevelId,
          groupId: value.groupId,
        },
      }),
      apiClient.get(apiEndpoints.periodStructures.context, {
        params: {
          campusId: value.campusId,
          boardId: value.boardId,
          academicYearId: value.academicYearId,
          academicLevelId: value.academicLevelId,
          groupId: value.groupId,
        },
      }).then(async (response) => {
        if (periodStructureItems(response.data).length) return response;
        const assignedId = assignedPeriodStructureId(response.data);
        if (!assignedId) return response;
        return apiClient.get(apiEndpoints.periodStructures.getById(assignedId));
      }),
    ]).then((r) => {
      if (cancelled) return;
      if (r[0].status === "fulfilled" && r[0].value.data?.success !== false && value.programId && selectedProgram) {
        const sections = sectionsForProgramme(r[0].value.data, selectedProgram, value.groupId, value.academicLevelId);
        setValue((current) => current.sectionId && !sections.some((section) => String(pick(section, "sectionId", "id", "Id")) === String(current.sectionId))
          ? { ...current, sectionId: "" } : current);
      }
      setData((current) => ({
        ...current,
        sections:
          r[0].status === "fulfilled"
            ? optionize(sectionsForProgramme(r[0].value.data, selectedProgram, value.groupId, value.academicLevelId), ["sectionId", "id", "Id"], ["sectionName", "name", "Name"])
            : [],
        sectionsLoading: false,
        sectionsError: Boolean(value.programId) && r[0].status === "rejected",
        subjects:
          r[1].status === "fulfilled"
            ? optionize(
                r[1].value.data,
                ["subjectId", "SubjectId", "subjectID", "SubjectID", "subjectDefinitionId", "SubjectDefinitionId", "id", "Id"],
                ["subjectName", "SubjectName", "name", "Name"],
              ).filter((year) => isActiveRecord(year.raw))
            : [],
        periods:
          r[2].status === "fulfilled"
            ? periodsWithConfiguredBreaks(
                optionize(r[2].value.data, ["periodId", "id", "Id"], ["periodName", "name", "Name"]),
                r[3].status === "fulfilled" ? r[3].value.data : null,
              )
            : [],
      }));
    });
    return () => { cancelled = true; };
  }, [value.campusId, value.boardId, value.academicYearId, value.academicLevelId, value.groupId, value.programId, data.programs, sectionsReloadKey, selectedBoardId, setValue]);
  const change = (key) => (event) =>
    setValue((current) => {
      const next = event.target.value;
      if (key === "boardId") {
        setData((currentData) => ({
          ...currentData,
          years: [],
          levels: [],
          groups: [],
          sections: [],
          subjects: [],
          periods: [],
          sectionsLoading: false,
          sectionsError: false,
        }));
        return { ...current, boardId: next, ...(!next ? { academicLevelId: "", groupId: "", programId: "", sectionId: "" } : {}) };
      }
      if (key === "academicYearId")
        {
          setData((currentData) => ({ ...currentData, sections: [], subjects: [], periods: [], sectionsLoading: false, sectionsError: false }));
          return {
          ...current,
          academicYearId: next,
          };
        }
      if (key === "academicLevelId") {
        setData((currentData) => ({ ...currentData, sections: [], subjects: [], periods: [], sectionsLoading: false, sectionsError: false }));
        return { ...current, academicLevelId: next, ...(!next ? { groupId: "", programId: "", sectionId: "" } : {}) };
      }
      if (key === "groupId") {
        setData((currentData) => ({ ...currentData, programs: [], sections: [], sectionsLoading: false, sectionsError: false }));
        return { ...current, groupId: next, ...(!next ? { programId: "", sectionId: "" } : {}) };
      }
      if (key === "programId") {
        setData((data) => ({ ...data, sections: [], sectionsLoading: Boolean(next), sectionsError: false }));
        return { ...current, programId: next, ...(!next ? { sectionId: "" } : {}) };
      }
      return { ...current, [key]: next };
    });
  const reloadSections = () => {
    if (value.programId) setSectionsReloadKey((key) => key + 1);
  };
  return { value, data, change, setValue, reloadSections };
}
function Context({ state, section = true, compact = false, hideGlobalContext = false, disabled = false }) {
  const { value, data, change } = state;
  const select = (label, key, values, isDisabled = false, emptyLabel = `Select ${label}`) => (
    <Field label={label}>
      <select className={value[key] ? "" : "ttm-placeholder"} value={value[key]} onChange={change(key)} disabled={disabled || isDisabled}>
        <option value="">{emptyLabel}</option>
        {values.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.name}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <div className={`ttm-context${compact ? " ttm-draft-context" : ""}${hideGlobalContext ? " ttm-global-context" : ""}`}>
      {!hideGlobalContext && select("Board", "boardId", data.boards)}
      {!hideGlobalContext && select("Academic Year", "academicYearId", data.years, !value.boardId)}
      {select("Academic Level", "academicLevelId", data.levels, !value.academicYearId)}
      {select("Group", "groupId", data.groups, !value.academicLevelId || data.groupsLoading, data.groupsLoading ? "Loading groups..." : data.groupsError ? "Unable to load groups" : undefined)}
      {data.groupsError && <p className="ttm-validation-error" role="alert">{data.groupsError}</p>}
      {select(
        "Program",
        "programId",
        data.programs,
        !value.groupId || data.programsLoading,
        data.programsLoading ? "Loading programs..." : value.groupId && !data.programs.length ? "No programs available for this group" : undefined,
      )}
      {section && select(
        "Section",
        "sectionId",
        data.sections,
        !value.programId || data.sectionsLoading,
        data.sectionsLoading
          ? "Loading sections..."
          : value.programId && !data.sections.length
            ? "No sections available for this programme"
            : "Select Section"
      )}
    </div>
  );
}
function ProgrammeSections({ data, onRetry }) {
  return (
    <section className="ttm-programme-sections" aria-live="polite">
      <header>
        <b>Sections for this Academic Level</b>
        <span>Sections are automatically loaded for the selected group and program.</span>
      </header>
      {data.sectionsLoading ? <SkeletonText lines={2} widths={["42%", "68%"]} /> : null}
      {data.sectionsError ? (
        <div className="ttm-sections-error">
          <p className="ttm-validation-error">Unable to load sections. Please try again.</p>
          <Btn className="cms-btn cms-btn-ghost" onClick={onRetry}>Retry sections</Btn>
        </div>
      ) : null}
      {!data.sectionsLoading && !data.sectionsError && !data.sections.length ? <p>No sections found for the selected group and program.</p> : null}
      {!data.sectionsLoading && data.sections.length ? (
        <div className="ttm-section-chips">
          {data.sections.map((section) => <span key={section.id}>{section.name}</span>)}
        </div>
      ) : null}
    </section>
  );
}

function StructureForm({ item, close, saved }) {
  const [form, setForm] = useState({
    name: pick(item, "name") ?? "",
    dayStartTime: pick(item, "dayStartTime") ?? "",
    periodDurationMinutes: pick(item, "periodDurationMinutes") ?? "",
    totalTeachingPeriods: pick(item, "totalTeachingPeriods") ?? "",
    isActive: pick(item, "isActive") ?? true,
    breaks: [],
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [breakTypes, setBreakTypes] = useState([]);
  const [previewRequested, setPreviewRequested] = useState(Boolean(structureId(item)));
  useEffect(() => {
    apiClient
      .get(apiEndpoints.breakTypes.list)
      .then((response) => {
        const types = optionize(response.data, ["id", "breakTypeId", "Id"], ["name", "breakTypeName", "Name"])
          .filter((type) => String(type.name).trim().toLowerCase() !== "zero period")
          .map((type) => String(type.name).trim().toLowerCase() === "tea break"
            ? { ...type, name: "Short Break" }
            : type);
        setBreakTypes(types);
      })
      .catch((requestError) => setError(getApiErrorMessage(requestError)));
    if (!structureId(item)) return;
    apiClient
      .get(apiEndpoints.periodStructures.getById(structureId(item)))
      .then((response) => {
        const detail = response.data;
        const breaks = toBreakDefinitions(detail?.items).map((entry) => ({
          ...entry,
          breakTypeId: String(entry.breakTypeId),
          afterPeriod: String(entry.afterPeriod),
          durationMinutes: String(entry.durationMinutes),
        }));
        setForm((current) => ({ ...current, breaks }));
      })
      .catch((requestError) => setError(getApiErrorMessage(requestError)));
  }, [item]);
  const validationMessage = useCallback(() => {
    if (!form.name.trim()) return "Structure Name is required.";
    if (!/^\d{2}:\d{2}/.test(form.dayStartTime)) return "Day Start Time is required.";
    const periods = Number(form.totalTeachingPeriods), duration = Number(form.periodDurationMinutes);
    if (!Number.isInteger(periods) || periods < 1 || periods > 15) return "Teaching Periods must be between 1 and 15.";
    if (!Number.isFinite(duration) || duration < 20 || duration > 120) return "Period Duration must be between 20 and 120 minutes.";
    const positions = new Set();
    for (const entry of form.breaks) {
      if (!entry.breakTypeId || !entry.afterPeriod || !entry.durationMinutes) return "Complete every break configuration row.";
      const after = Number(entry.afterPeriod), breakDuration = Number(entry.durationMinutes);
      if (!Number.isInteger(after) || after < 1 || after >= periods) return "A break must be after a valid teaching period, before the final period.";
      if (!Number.isFinite(breakDuration) || breakDuration <= 0) return "Break duration must be greater than zero.";
      if (positions.has(after)) return "Only one break can be configured after each period.";
      positions.add(after);
    }
    return "";
  }, [form]);
  const preview = useMemo(() => {
    if (validationMessage()) return [];
    const [hour, minute] = form.dayStartTime.slice(0, 5).split(":").map(Number);
    let cursor = hour * 60 + minute;
    const format = (total) => {
      const normalized = ((total % 1440) + 1440) % 1440, h = Math.floor(normalized / 60), m = normalized % 60;
      const suffix = h >= 12 ? "PM" : "AM", displayHour = h % 12 || 12;
      return `${String(displayHour).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
    };
    const breaksByPeriod = new Map(form.breaks.map((entry) => [Number(entry.afterPeriod), entry]));
    return Array.from({ length: Number(form.totalTeachingPeriods) }, (_, index) => {
      const period = index + 1, start = cursor; cursor += Number(form.periodDurationMinutes);
      const rows = [{ kind: "period", label: `P${period}`, start: format(start), end: format(cursor) }];
      const breakItem = breaksByPeriod.get(period);
      if (breakItem) { const breakStart = cursor; cursor += Number(breakItem.durationMinutes); rows.push({ kind: "break", label: breakTypes.find((type) => String(type.id) === String(breakItem.breakTypeId))?.name || "Break", start: format(breakStart), end: format(cursor) }); }
      return rows;
    }).flat();
  }, [form, breakTypes, validationMessage]);
  const save = async () => {
    if (saving) return;
    const message = validationMessage();
    if (message) { setError(message); return; }
    setSaving(true);
    setError("");
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        dayStartTime: /^\d{2}:\d{2}$/.test(form.dayStartTime)
          ? `${form.dayStartTime}:00`
          : form.dayStartTime,
        periodDurationMinutes: Number(form.periodDurationMinutes),
        totalTeachingPeriods: Number(form.totalTeachingPeriods),
        breaks: form.breaks.map((breakItem) => ({
          breakTypeId: Number(breakItem.breakTypeId),
          afterPeriod: Number(breakItem.afterPeriod),
          durationMinutes: Number(breakItem.durationMinutes),
          customName: breakItem.customName || null,
        })),
      };
      const response = structureId(item)
        ? await apiClient.put(apiEndpoints.periodStructures.update(structureId(item)), payload)
        : await apiClient.post(apiEndpoints.periodStructures.create, payload);
      saved(response.data?.data ?? response.data ?? item);
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  const set = (key) => (e) => { setPreviewRequested(false); setForm((x) => ({ ...x, [key]: e.target.value })); };
  const updateBreak = (index, key, next) => { setPreviewRequested(false); setForm((current) => ({ ...current, breaks: current.breaks.map((entry, entryIndex) => entryIndex === index ? { ...entry, [key]: next } : entry) })); };
  return (
    <Modal
      title={structureId(item) ? "Edit Period Structure" : "Create Period Structure"}
      onClose={close}
      className="ttm-period-structure-modal"
    >
      <div className="ttm-modal-body timetable-period-modal-body">
        <div className="ttm-period-structure-main-fields">
          <Field label={<>Structure Name <b className="ttm-required-mark">*</b></>}>
            <input value={form.name} onChange={set("name")} />
          </Field>
          <Field label={<>Day Start Time <b className="ttm-required-mark">*</b></>}>
            <input type="time" value={form.dayStartTime} onChange={set("dayStartTime")} />
          </Field>
          <Field label={<>Teaching Periods <b className="ttm-required-mark">*</b></>}>
            <input
              type="number"
              min="1"
              max="15"
              value={form.totalTeachingPeriods}
              onChange={set("totalTeachingPeriods")}
            />
          </Field>
          <Field label={<>Period Duration (minutes) <b className="ttm-required-mark">*</b></>}>
            <input
              type="number"
              min="20"
              max="120"
              value={form.periodDurationMinutes}
              onChange={set("periodDurationMinutes")}
            />
          </Field>
        </div>
        <div className="ttm-break-section">
        <div className="ttm-break-head">
          <b>Break Configuration</b>
          <Btn
            className="cms-btn cms-btn-ghost"
            disabled={!breakTypes.length}
            onClick={() =>
              setForm((current) => ({
                ...current,
                breaks: [
                  ...current.breaks,
                  { breakTypeId: String(breakTypes[0]?.id ?? ""), afterPeriod: "", durationMinutes: "", customName: "" },
                ],
              }))
            }
          >
            + Add Break
          </Btn>
        </div>
        {form.breaks.map((breakItem, index) => (
          <div className="ttm-break-row" key={`${breakItem.breakTypeId}-${index}`}>
            <select
              value={breakItem.breakTypeId}
              onChange={(event) => updateBreak(index, "breakTypeId", event.target.value)}
            >
              <option value="">Select break type</option>
              {breakTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
            </select>
            <select
              value={breakItem.afterPeriod}
              onChange={(event) => updateBreak(index, "afterPeriod", event.target.value)}
            >
              <option value="">After period</option>
              {Array.from({ length: Math.max((Number(form.totalTeachingPeriods) || 0) - 1, 0) }, (_, number) => (
                <option key={number + 1} value={number + 1}>After P{number + 1}</option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              aria-label="Break duration in minutes"
              placeholder="Minutes"
              value={breakItem.durationMinutes}
              onChange={(event) => updateBreak(index, "durationMinutes", event.target.value)}
            />
            <button
              type="button"
              className="ttm-break-delete"
              aria-label="Delete break"
              title="Delete break"
              onClick={() =>
                setForm((current) => ({ ...current, breaks: current.breaks.filter((_, entryIndex) => entryIndex !== index) }))
              }
            >
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </div>
        ))}
        </div>
        {previewRequested && preview.length ? <section className="ttm-structure-preview"><h3>Generated Period Structure</h3>{preview.map((entry, index) => <div key={`${entry.label}-${index}`} className={entry.kind === "break" ? "break" : ""}><b>{entry.label}</b><span>{entry.start} - {entry.end}</span></div>)}</section> : null}
        {error && <p className="ttm-validation-error">{error}</p>}
      </div>
      <footer className="ttm-modal-footer timetable-period-modal-footer">
        <Btn className="cms-btn cms-btn-ghost" disabled={saving} onClick={close}>Cancel</Btn>
        <Btn className="cms-btn cms-btn-ghost" onClick={() => { const message = validationMessage(); setError(message); setPreviewRequested(!message); }}>Generate Preview</Btn>
        <Btn
          disabled={saving || !form.name || !form.dayStartTime || !form.periodDurationMinutes || !form.totalTeachingPeriods}
          onClick={save}
        >
          {saving ? "Saving…" : "Save Structure"}
        </Btn>
      </footer>
    </Modal>
  );
}

function StructurePreview({ item, close, notify }) {
  const [preview, setPreview] = useState(null);
  const [structureDetail, setStructureDetail] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const loadPreview = async () => {
      try {
        const detail = await apiClient.get(apiEndpoints.periodStructures.getById(structureId(item)));
        const detailRecord = detail.data?.data ?? detail.data;
        const breaks = toBreakDefinitions(detailRecord?.items);
        setStructureDetail({ record: detailRecord, breaks });
        const response = await apiClient.post(apiEndpoints.periodStructures.preview, {
          dayStartTime: pick(item, "dayStartTime"),
          periodDurationMinutes: Number(pick(item, "periodDurationMinutes")),
          totalTeachingPeriods: Number(pick(item, "totalTeachingPeriods")),
          breaks,
        });
        setPreview(response.data);
      } catch (requestError) {
        const message = getApiErrorMessage(requestError);
        setError(message);
        notify(message);
      }
    };
    loadPreview();
  }, [item, notify]);
  const record = structureDetail?.record ?? item;
  return (
    <Modal title="View Period Structure" className="ttm-period-structure-modal ttm-period-structure-view-modal" onClose={close}>
      <div className="ttm-modal-body timetable-period-modal-body">
        {error ? <p className="ttm-validation-error">{error}</p> : null}
        {!preview && !error ? <SkeletonPage variant="form" rows={4} /> : null}
        {structureDetail ? (
          <>
            <div className="ttm-structure-read-grid">
              <div><span>Structure Name</span><strong>{pick(record, "name") || "—"}</strong></div>
              <div><span>Day Start Time</span><strong>{String(pick(record, "dayStartTime") || "—").slice(0, 5)}</strong></div>
              <div><span>Teaching Periods</span><strong>{pick(record, "totalTeachingPeriods") ?? "—"}</strong></div>
              <div><span>Period Duration</span><strong>{pick(record, "periodDurationMinutes") != null ? `${pick(record, "periodDurationMinutes")} minutes` : "—"}</strong></div>
            </div>
            <section className="ttm-view-breaks">
              <h3>Break Configuration</h3>
              {structureDetail.breaks.length ? (
                <div className="ttm-view-break-table">
                  <div className="ttm-view-break-table-head"><span>Break Type</span><span>After Period</span><span>Duration</span></div>
                  {structureDetail.breaks.map((breakItem, index) => <div className="ttm-view-break-table-row" key={`${breakItem.breakTypeId}-${breakItem.afterPeriod}-${index}`}><strong>{breakItem.customName || "Break"}</strong><span>After P{breakItem.afterPeriod}</span><span>{breakItem.durationMinutes} min</span></div>)}
                </div>
              ) : <p className="ttm-empty-inline">No breaks configured.</p>}
            </section>
          </>
        ) : null}
        {preview?.timeline?.length ? (
          <section className="ttm-view-preview"><h3>Generated Period Structure</h3><div className="ttm-period-list">
            {preview.timeline.map((slot) => (
              <div className={slot.isBreak ? "break" : ""} key={slot.sequenceOrder}>
                <b>{slot.slotName ?? `Period ${slot.periodNumber}`}</b>
                <span>{slot.startTime} – {slot.endTime}</span>
              </div>
            ))}
          </div></section>
        ) : null}
      </div>
      <footer className="ttm-modal-footer timetable-period-modal-footer"><Btn className="cms-btn cms-btn-ghost" onClick={close}>Close</Btn></footer>
    </Modal>
  );
}

function AssignStructureForm({ item, close, assigned, notify, initial }) {
  const state = useLookups(initial);
  const { value, data, change } = state;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const ready = value.campusId && value.boardId && value.academicYearId && value.academicLevelId && value.groupId;
  const assign = async () => {
    if (!ready || saving) return;
    setSaving(true);
    setError("");
    try {
      await apiClient.post(apiEndpoints.periodStructures.assign(structureId(item)), {
        periodStructureId: Number(structureId(item)),
        campusId: Number(value.campusId),
        boardId: Number(value.boardId),
        academicYearId: Number(value.academicYearId),
        academicLevelId: Number(value.academicLevelId),
        groupId: Number(value.groupId),
        isActive: true,
      });
      assigned(value);
    } catch (requestError) {
      const message = getApiErrorMessage(requestError);
      setError(message);
      notify(message);
    } finally {
      setSaving(false);
    }
  };
  const select = (label, key, values, disabled) => (
    <Field label={label}>
      <select value={value[key]} onChange={change(key)} disabled={disabled}>
        <option value="">Select {label}</option>
        {values.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </select>
    </Field>
  );
  return (
    <Modal title="Assign Structure to Group" className="ttm-assign-structure-modal" onClose={saving ? () => {} : close}>
      <div className="ttm-modal-body">
        <div className="ttm-form-grid">
          {select("Academic Level", "academicLevelId", data.levels, !value.academicYearId)}
          {select("Group", "groupId", data.groups, !value.academicLevelId || data.groupsLoading)}
          {data.groupsError && <p className="ttm-validation-error" role="alert">{data.groupsError}</p>}
        </div>
        <Field label="Period Structure">
          <input value={pick(item, "name") ?? ""} readOnly />
        </Field>
        {error ? <p className="ttm-validation-error">{error}</p> : null}
      </div>
      <footer className="ttm-assign-modal-footer">
        <Btn className="cms-btn cms-btn-ghost" disabled={saving} onClick={close}>Cancel</Btn>
        <Btn disabled={!ready || saving} onClick={assign}>
          {saving ? "Assigning…" : "Assign & Continue"}
        </Btn>
      </footer>
    </Modal>
  );
}
function Structures({ notify, initial }) {
  const [items, setItems] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const modal = ["form", "preview", "assign", "delete"].includes(searchParams.get("modal")) ? searchParams.get("modal") : null;
  const selectedStructureId = searchParams.get("structureId");
  const pendingItem = useRef(null);
  const item = items.find((row) => String(structureId(row)) === selectedStructureId)
    || (String(structureId(pendingItem.current)) === selectedStructureId ? pendingItem.current : null);
  const setItem = (row) => { pendingItem.current = row; };
  const setModal = (mode) => setSearchParams((previous) => {
    const params = new URLSearchParams(previous);
    if (mode) params.set("modal", mode); else params.delete("modal");
    const id = pendingItem.current === null ? null : structureId(pendingItem.current) || selectedStructureId;
    if (mode && id) params.set("structureId", String(id)); else params.delete("structureId");
    return params;
  });
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deleteError, setDeleteError] = useState("");
  const [moreMenu, setMoreMenu] = useState(null);
  const moreMenuRef = useRef(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (!moreMenu) return undefined;
    const closeMenu = (event) => {
      if (moreMenuRef.current?.contains(event.target) || event.target.closest?.(".ttm-action-more")) return;
      setMoreMenu(null);
    };
    document.addEventListener("pointerdown", closeMenu);
    return () => document.removeEventListener("pointerdown", closeMenu);
  }, [moreMenu]);
  const load = useCallback(
    () =>
      apiClient
        .get(apiEndpoints.periodStructures.list)
        .then((r) => setItems(list(r.data)))
        .catch((e) => notify(getApiErrorMessage(e))),
    [notify],
  );
  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);
  const remove = async () => {
    if (deleting || !item) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await apiClient.delete(apiEndpoints.periodStructures.delete(structureId(item)));
      setModal(null);
      notify("Period structure deleted.");
      load();
    } catch (e) {
      setDeleteError(getApiErrorMessage(e));
    } finally {
      setDeleting(false);
    }
  };
  const toggleActive = async (row) => {
    try {
      const detail = await apiClient.get(apiEndpoints.periodStructures.getById(structureId(row)));
      const breaks = toBreakDefinitions(detail.data?.items);
      await apiClient.put(apiEndpoints.periodStructures.update(structureId(row)), {
        name: pick(row, "name"),
        dayStartTime: pick(row, "dayStartTime"),
        periodDurationMinutes: Number(pick(row, "periodDurationMinutes")),
        totalTeachingPeriods: Number(pick(row, "totalTeachingPeriods")),
        breaks,
        isActive: !pick(row, "isActive"),
      });
      notify(`Period structure ${pick(row, "isActive") ? "deactivated" : "activated"}.`);
      load();
    } catch (requestError) {
      notify(getApiErrorMessage(requestError));
    }
  };
  return (
    <Page
  title="Period Structures"
  context={initial}
  subtitle="Manage reusable schedules for groups."
>
  <div className="ttm-period-structure-toolbar">
    <Link
      className="ttm-back-link"
      to={timetableContextUrl("/admin-dashboard/timetable", initial, searchParams)}
      state={{ timetableContext: initial }}
    >
      <ArrowLeft size={15} />
      Back to Timetable
    </Link>

    <Btn onClick={() => { setItem(null); setModal("form"); }}>
      + Create Structure
    </Btn>
  </div>

  <section className="ttm-card">
        {loading ? (
          <SkeletonTable columns={5} rows={5} />
        ) : !items.length ? (
          <p className="ttm-empty">No period structures are available.</p>
        ) : (
          <table className="ttm-period-structures-table" aria-label="Period Structures">
            <colgroup>
              <col className="ttm-structure-name-column" />
              <col className="ttm-periods-column" />
              <col className="ttm-duration-column" />
              <col className="ttm-status-column" />
              <col className="ttm-actions-column" />
            </colgroup>
            <thead><tr>
              <th>Structure Name</th><th>Periods</th><th>Duration</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>{items.map((row) => (
              <tr key={structureId(row)}>
                <td><b>{pick(row, "name")}</b></td>
                <td>{pick(row, "totalTeachingPeriods")}</td>
                <td>{pick(row, "periodDurationMinutes")} min</td>
                <td className="ttm-status-cell">
                  <span className="ttm-badge">{pick(row, "isActive") ? "Active" : "Inactive"}</span>
                </td>
                <td className="ttm-actions-cell">
                  <div className="ttm-actions">
                    <button className="ttm-action-preview" aria-label="View" title="View" onClick={() => { setItem(row); setModal("preview"); }}><Eye size={16} aria-hidden="true" /></button>
                    <button
                      className="ttm-action-edit"
                      aria-label="Edit"
                      title="Edit"
                      onClick={() => {
                        setItem(row);
                        setModal("form");
                      }}
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                    <button
                      className="ttm-action-more"
                      aria-label="More actions"
                      title="More actions"
                      aria-haspopup="menu"
                      aria-expanded={moreMenu?.id === String(structureId(row))}
                      onClick={(event) => {
                        const id = String(structureId(row));
                        if (moreMenu?.id === id) {
                          setMoreMenu(null);
                          return;
                        }
                        const rect = event.currentTarget.getBoundingClientRect();
                        const openAbove = rect.bottom + 170 > window.innerHeight;
                        setMoreMenu({
                          id,
                          row,
                          style: openAbove
                            ? { bottom: window.innerHeight - rect.top + 6, right: window.innerWidth - rect.right }
                            : { top: rect.bottom + 6, right: window.innerWidth - rect.right },
                        });
                      }}
                    >
                      <MoreVertical size={16} aria-hidden="true" />
                    </button>
                    </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>
      {moreMenu ? createPortal(
        <div ref={moreMenuRef} className="ttm-structure-more-menu" style={moreMenu.style} role="menu">
          <button type="button" role="menuitem" onClick={() => { setMoreMenu(null); setItem(moreMenu.row); setModal("assign"); }}><UserPlus size={16} aria-hidden="true" /> Assign</button>
          <button type="button" role="menuitem" onClick={() => { const row = moreMenu.row; setMoreMenu(null); toggleActive(row); }}><Power size={16} aria-hidden="true" /> {pick(moreMenu.row, "isActive") ? "Deactivate" : "Activate"}</button>
          <div className="ttm-structure-more-divider" />
          <button type="button" role="menuitem" className="is-danger" onClick={() => { setMoreMenu(null); setItem(moreMenu.row); setDeleteError(""); setModal("delete"); }}><Trash2 size={16} aria-hidden="true" /> Delete</button>
        </div>,
        document.body,
      ) : null}
      {modal && !item && (modal !== "form" || selectedStructureId) && <Modal title={modal === "form" ? "Edit Period Structure" : modal === "preview" ? "Period Structure Preview" : modal === "assign" ? "Assign Period Structure" : "Delete Period Structure"} onClose={() => setModal(null)}><div className="ttm-modal-body"><p role={loading ? "status" : "alert"}>{loading ? <Skeleton style={{ width: "100%", maxWidth: 180, height: 16 }} /> : "This period structure is unavailable."}</p></div></Modal>}
      {modal === "form" && (!selectedStructureId || item) && (
        <StructureForm
          item={item}
          close={() => setModal(null)}
          saved={(savedStructure) => {
            const isNewStructure = !structureId(item);
            load();
            if (isNewStructure && structureId(savedStructure)) {
              setItem(savedStructure);
              setModal("assign");
              notify("Period structure saved. Assign it to continue.");
              return;
            }
            setModal(null);
            notify("Period structure saved.");
          }}
        />
      )}
      {modal === "preview" && item && <StructurePreview item={item} close={() => setModal(null)} notify={notify} />}
      {modal === "assign" && item && (
        <AssignStructureForm
          item={item}
          close={() => setModal(null)}
          notify={notify}
          initial={initial}
          assigned={(context) => {
            notify("Period structure assigned.");
            navigate(timetableContextUrl("/admin-dashboard/timetable/generate", context, searchParams), {
              state: { timetableContext: { ...context, periodStructureId: structureId(item) } },
            });
          }}
        />
      )}
      {modal === "delete" && item && (
        <ConfirmDelete
          name={pick(item, "name")}
          busy={deleting}
          error={deleteError}
          onCancel={() => setModal(null)}
          onConfirm={remove}
        />
      )}
    </Page>
  );
}

function Generate({ notify, initial }) {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { selectedBoardId, selectedAcademicYearId } = useAcademicContext();
  const { selectedCampusId } = useCampusContext();
  const state = useLookups({
    ...initial,
    campusId: selectedCampusId || initial?.campusId || "",
    boardId: selectedBoardId || initial?.boardId || "",
    academicYearId: selectedAcademicYearId || initial?.academicYearId || "",
  });
  const { value, data } = state;
  const [requirements, setRequirements] = useState({});
  const [workingDays, setWorkingDays] = useState(() =>
    (initial?.workingDays?.length ? initial.workingDays : DEFAULT_WORKING_DAYS).map((day) => Number(day) === 7 ? 0 : Number(day)),
  );
  const [capacityError, setCapacityError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedSectionIds, setSelectedSectionIds] = useState(() => {
    const ids = initial?.sectionIds ?? searchParams.get("sectionIds")?.split(",") ?? [];
    const requestedIds = (Array.isArray(ids) ? ids : [ids]).map(String).filter(Boolean);
    return requestedIds.length ? requestedIds : (initial?.sectionId || value.sectionId ? [String(initial?.sectionId || value.sectionId)] : []);
  });
  const [generationResults, setGenerationResults] = useState([]);
  const [inputErrors, setInputErrors] = useState({});
  const allocationContextRef = useRef("");
  const sectionSelectionContextRef = useRef(null);
  const pendingSectionAutoSelectRef = useRef(!(initial?.sectionIds?.length || searchParams.get("sectionIds")));
  const waitingForSectionLookupRef = useRef(false);
  const allocationStateRef = useRef("");
  const manuallyEditedRef = useRef(false);
  // The periods endpoint can include break slots. Capacity is based on actual
  // teaching periods, not every timeline entry returned by the API.
  const periodsPerDay = data.periods.filter((period) => !isBreakPeriod(period)).length;
  const weeklyCapacity = periodsPerDay * workingDays.length;
  const totalRequiredPeriods = Object.values(requirements).reduce(
    (total, weeklyPeriods) => total + (Number(weeklyPeriods) || 0),
    0,
  );
  const remainingCapacity = weeklyCapacity - totalRequiredPeriods;
  const allocationContext = [value.campusId, value.boardId, value.academicYearId, value.academicLevelId, value.groupId, value.programId].join(":");
  const allocationState = `${allocationContext}:${periodsPerDay}:${data.subjects.map((subject) => subject.id).join(",")}`;
  const selectedSections = data.sections.filter((section) => selectedSectionIds.includes(String(section.id)));
  const ready =
    value.campusId &&
    value.boardId &&
    value.academicYearId &&
    value.academicLevelId &&
    value.groupId &&
    value.programId &&
    selectedSections.length &&
    !data.sectionsLoading &&
    workingDays.length;
  const toggleWorkingDay = (day) => {
    setWorkingDays((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort((a, b) => a - b),
    );
    setCapacityError("");
  };
  useEffect(() => {
    if (sectionSelectionContextRef.current === null) {
      sectionSelectionContextRef.current = allocationContext;
      return;
    }
    if (sectionSelectionContextRef.current !== allocationContext) {
      sectionSelectionContextRef.current = allocationContext;
      waitingForSectionLookupRef.current = true;
      pendingSectionAutoSelectRef.current = true;
      setSelectedSectionIds([]);
      setGenerationResults([]);
      const params = new URLSearchParams(location.search);
      if (params.has("sectionIds")) {
        params.delete("sectionIds");
        setSearchParams(params, { replace: true });
      }
    }
  }, [allocationContext, location.search, setSearchParams]);
  useEffect(() => {
    if (!value.programId || data.sectionsError) return;
    if (data.sectionsLoading) {
      waitingForSectionLookupRef.current = false;
      return;
    }
    if (waitingForSectionLookupRef.current || !data.sections.length) return;
    const availableIds = new Set(data.sections.map((section) => String(section.id)));
    const next = pendingSectionAutoSelectRef.current
      ? data.sections.map((section) => String(section.id))
      : selectedSectionIds.filter((sectionId) => availableIds.has(String(sectionId)));
    if (!next.length) next.push(...data.sections.map((section) => String(section.id)));
    pendingSectionAutoSelectRef.current = false;
    if (next.length !== selectedSectionIds.length || next.some((sectionId, index) => sectionId !== selectedSectionIds[index])) {
      setSelectedSectionIds(next);
    }
    const params = new URLSearchParams(location.search);
    const currentIds = params.get("sectionIds")?.split(",").filter(Boolean) ?? [];
    if (currentIds.length !== next.length || currentIds.some((sectionId, index) => sectionId !== next[index])) {
      params.set("sectionIds", next.join(","));
      setSearchParams(params, { replace: true });
    }
  }, [data.sections, data.sectionsError, data.sectionsLoading, location.search, selectedSectionIds, setSearchParams, value.programId, value.sectionId]);
  const toggleSection = (sectionId) => {
    const id = String(sectionId);
    if (selectedSectionIds.includes(id) && selectedSectionIds.length === 1) return;
    const next = selectedSectionIds.includes(id)
      ? selectedSectionIds.filter((selectedId) => selectedId !== id)
      : [...selectedSectionIds, id];
    setSelectedSectionIds(next);
    setGenerationResults([]);
    const params = new URLSearchParams(searchParams);
    if (next.length) params.set("sectionIds", next.join(","));
    else params.delete("sectionIds");
    setSearchParams(params, { replace: true });
  };
  useEffect(() => {
    const contextChanged = allocationContextRef.current !== allocationContext;
    if (contextChanged) {
      allocationContextRef.current = allocationContext;
      manuallyEditedRef.current = false;
      setInputErrors({});
    }
    if (!data.subjects.length || (!contextChanged && (manuallyEditedRef.current || allocationStateRef.current === allocationState))) return;
    setRequirements(allocateWeeklyPeriods(data.subjects, periodsPerDay));
    allocationStateRef.current = allocationState;
    setCapacityError("");
  }, [allocationContext, allocationState, data.subjects, periodsPerDay]);
  const updateRequirement = (subjectId, rawValue) => {
    const text = String(rawValue ?? "");
    if (!/^\d*$/.test(text)) return;
    manuallyEditedRef.current = true;
    setInputErrors((current) => {
      const { [subjectId]: _error, ...rest } = current;
      return rest;
    });
    setRequirements((current) => ({ ...current, [subjectId]: text }));
    setCapacityError("");
  };
  const commitRequirement = (subjectId) => {
    const text = String(requirements[subjectId] ?? "").trim();
    const value = text === "" ? 0 : Number(text);
    if (!Number.isInteger(value) || value < 0 || value > weeklyCapacity) {
      setInputErrors((current) => ({ ...current, [subjectId]: `Enter a whole number from 0 to ${weeklyCapacity}.` }));
      return;
    }
    setInputErrors((current) => {
      const { [subjectId]: _error, ...rest } = current;
      return rest;
    });
    setRequirements((current) => ({ ...current, [subjectId]: value }));
  };
  const resetRequirements = () => {
    manuallyEditedRef.current = false;
    setRequirements(allocateWeeklyPeriods(data.subjects, periodsPerDay));
    allocationStateRef.current = allocationState;
    setWorkingDays(DEFAULT_WORKING_DAYS.map(Number));
    setCapacityError("");
    setInputErrors({});
  };
  const generate = async () => {
    if (busy) return;
    if (!ready) return notify("Select a complete campus and academic context first.", "warning");
    const selectedProgram = data.programs.find((program) => String(program.id) === String(value.programId));
    const programId = Number(pick(selectedProgram?.raw, "programId", "ProgramId", "id", "Id"));
    const sectionsToGenerate = selectedSections
      .map((section) => ({
        ...section,
        sectionId: Number(pick(section.raw, "sectionId", "SectionId", "id", "Id", section.id)),
      }))
      .filter((section) => Number.isInteger(section.sectionId) && section.sectionId > 0);
    if (!Number.isInteger(programId) || programId <= 0) {
      notify("Please select a valid program.", "warning");
      return;
    }
    if (!sectionsToGenerate.length) {
      notify("No sections found for the selected group and program. Create sections in Section Management first.", "warning");
      return;
    }
    if (totalRequiredPeriods > weeklyCapacity) {
      setCapacityError(`Allocated subject periods exceed weekly capacity by ${totalRequiredPeriods - weeklyCapacity} periods.`);
      return;
    }
    const invalidSubject = data.subjects.find((subject) => {
      const value = Number(requirements[subject.id]);
      return !Number.isInteger(value) || value < 0 || value > weeklyCapacity;
    });
    if (invalidSubject) {
      setCapacityError("Weekly Periods must be whole numbers from 0 to the weekly capacity.");
      return;
    }
    const subjectRequirements = data.subjects
      .map((subject) => ({
        subjectId: Number(subject.id),
        weeklyPeriods: Number(requirements[subject.id] || 0),
      }))
      .filter((entry) => entry.weeklyPeriods > 0);
    if (!subjectRequirements.length) {
      notify("Enter at least one subject weekly-period requirement before generating the timetable.", "warning");
      return;
    }
    let outcomes = sectionsToGenerate.map((section) => ({
      sectionId: String(section.id),
      name: section.name,
      status: "pending",
      message: "Waiting to generate.",
    }));
    setGenerationResults(outcomes);
    const updateSectionResult = (sectionId, update) => {
      outcomes = outcomes.map((entry) =>
        entry.sectionId === String(sectionId) ? { ...entry, ...update } : entry,
      );
      setGenerationResults(outcomes);
    };
    try {
      setBusy(true);
      const staff = await campusTeachingStaff(value.campusId);
      if (!staff.length) {
        const message = "No active teaching staff are available in the selected campus. Add staff and allocate subjects before generating a timetable.";
        outcomes = outcomes.map((entry) => ({ ...entry, status: "failed", message }));
        setGenerationResults(outcomes);
        notify(message, "error");
        return;
      }
      const campusStaffIds = new Set(staff.map(staffIdOf));
      for (const [sectionIndex, section] of sectionsToGenerate.entries()) {
        updateSectionResult(section.id, { status: "generating", message: "Checking allocations and generating timetable." });
        try {
          const allocations = await Promise.all(subjectRequirements.map(async ({ subjectId }) => {
            const response = await apiClient.get(apiEndpoints.timetable.getAllocatedFaculties, {
              params: { ...value, campusId: Number(value.campusId), programId, sectionId: section.sectionId, subjectId },
            });
            return { subjectId, eligible: list(response.data).some((record) =>
              campusMatches(record, value.campusId) && isActiveRecord(record) && campusStaffIds.has(staffIdOf(record))) };
          }));
          const missing = allocations.find((allocation) => !allocation.eligible);
          if (missing) {
            const subject = data.subjects.find((entry) => Number(entry.id) === missing.subjectId)?.name ?? missing.subjectId;
            throw new Error(`Allocate an active teacher from the selected campus to ${subject} in ${section.name} before generating the timetable.`);
          }
          const rotation = subjectRequirements.length > 1 ? sectionIndex % subjectRequirements.length : 0;
          const sectionRequirements = [
            ...subjectRequirements.slice(rotation),
            ...subjectRequirements.slice(0, rotation),
          ];
          const response = await apiClient.post(
            apiEndpoints.timetable.generate,
            {
              boardId: Number(value.boardId || selectedBoardId),
              campusId: Number(value.campusId || selectedCampusId),
              academicYearId: Number(value.academicYearId || selectedAcademicYearId),
              academicLevelId: Number(value.academicLevelId),
              groupId: Number(value.groupId),
              programId,
              p_ProgramId: programId,
              sectionIds: [section.sectionId],
              workingDays: workingDays.map((day) => day === 0 ? 7 : day),
              subjectRequirements: sectionRequirements,
            },
            { params: { CampusId: Number(value.campusId), p_ProgramId: programId } },
          );
          const result = response.data?.data ?? response.data ?? {};
          const slots = list(pick(result, "generatedSlots", "GeneratedSlots"));
          const slotCount = Number(pick(result, "totalSlotsGenerated", "TotalSlotsGenerated") ?? slots.length);
          if (pick(result, "isSuccess", "IsSuccess") === false || slotCount <= 0 || !slots.length) {
            throw new Error(pick(result, "message", "Message") || "The timetable generator did not create any slots for this section.");
          }
          if (slots.some((slot) => String(slotSectionId(slot)) !== String(section.sectionId))) {
            throw new Error(`The timetable API returned slots for an unexpected section while generating ${section.name}.`);
          }
          const warnings = list(pick(result, "warnings", "Warnings")).filter((warning) =>
            String(pick(warning, "sectionId", "SectionId")) === String(section.sectionId),
          );
          const warningMessage = warnings.map((warning) =>
            pick(warning, "reason", "Reason") || `${pick(warning, "unassignedPeriodsCount", "UnassignedPeriodsCount") || 0} period(s) could not be assigned.`,
          ).join(" ");
          updateSectionResult(section.id, {
            status: warnings.length ? "warning" : "success",
            message: warnings.length
              ? `Generated ${slotCount} slot(s) with scheduling warnings: ${warningMessage}`
              : `Generated ${slotCount} slots successfully.`,
          });
        } catch (error) {
          const details = error?.response?.data?.details;
          const message = `${getApiErrorMessage(error)}${details ? ` ${details}` : ""}`;
          updateSectionResult(section.id, { status: "failed", message });
        }
      }
      const failures = outcomes.filter((entry) => entry.status === "failed").length;
      const warnings = outcomes.filter((entry) => entry.status === "warning").length;
      if (!failures && !warnings) {
        notify(`Timetables generated successfully for ${outcomes.length} section(s).`);
      } else {
        notify(
          `Generated ${outcomes.length - failures} of ${outcomes.length} section timetable(s); ${failures} failed and ${warnings} have scheduling warnings. Review each section below.`,
          "warning",
        );
      }
    } catch (e) {
      const message = getApiErrorMessage(e);
      outcomes = outcomes.map((entry) => ({ ...entry, status: "failed", message }));
      setGenerationResults(outcomes);
      notify(message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page
      title="Generate Timetable"
      subtitle="Generate a conflict-free theory timetable in DRAFT state."
      action={<div className="ttm-page-actions"><Link className="cms-btn cms-btn-ghost" to={timetableContextUrl("/admin-dashboard/timetable/setup", value, location.search)} state={{ timetableContext: value }}>Create Period Structure</Link></div>}
    >
      <section className="ttm-card ttm-generate-card">
        <Context state={state} section={false} hideGlobalContext disabled={busy} />
        {value.programId ? (
          <div className="ttm-generation-content">
            <section className="ttm-generate-overview">
              <div className="ttm-generate-working-days" aria-labelledby="working-days-label">
                <b id="working-days-label">Working Days</b>
                <div className="ttm-day-toggles">
                  {WORKING_DAY_OPTIONS.map((day) => (
                    <button type="button" key={day.value} className={workingDays.includes(day.value) ? "active" : ""} aria-pressed={workingDays.includes(day.value)} disabled={busy} onClick={() => toggleWorkingDay(day.value)}>
                      {day.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ttm-generate-sections">
                <b>Sections ({selectedSectionIds.length} selected of {data.sections.length})</b>
                {data.sectionsLoading ? <div className="ttm-generate-state"><SkeletonText lines={2} widths={["38%", "62%"]} /></div> : data.sectionsError ? <button type="button" className="cms-btn cms-btn-ghost" onClick={state.reloadSections}>Retry sections</button> : <div className="ttm-generate-section-chips">
                  {data.sections.map((section) => {
                    const selected = selectedSectionIds.includes(String(section.id));
                    return <button type="button" key={section.id} className={selected ? "active" : ""} aria-pressed={selected} disabled={busy} onClick={() => toggleSection(section.id)}>{section.name}</button>;
                  })}
                </div>}
                {!data.sections.length && !data.sectionsLoading && !data.sectionsError ? <span className="ttm-generate-state">No sections are available for the selected group and program.</span> : null}
                {data.sections.length > 0 && !selectedSectionIds.length && !data.sectionsLoading && !data.sectionsError ? <span className="ttm-generate-state">Select one or more sections to generate.</span> : null}
              </div>
              <aside className={`ttm-generate-capacity${remainingCapacity < 0 ? " is-exceeded" : ""}`} aria-label="Weekly period capacity">
                <b>Weekly Period Capacity</b>
                <span>Allocated Periods <strong>{totalRequiredPeriods} / {weeklyCapacity}</strong></span>
                <span>{remainingCapacity < 0 ? "Exceeded By" : "Periods Remaining"} <strong>{Math.abs(remainingCapacity)}</strong></span>
                <small>{periodsPerDay} teaching periods × {workingDays.length} working days</small>
              </aside>
            </section>
            <section className="ttm-generate-subjects">
              <header>
                <h3>Subjects ({data.subjects.length})</h3>
              </header>
              <div className="ttm-generate-subject-table-wrap">
                <table className="ttm-generate-subject-table">
                  <thead><tr><th>#</th><th>Subject Code</th><th>Subject Name</th><th>Type</th><th>Weekly Periods</th></tr></thead>
                  <tbody>{data.subjects.length ? data.subjects.map((subject, index) => {
                    const type = pick(subject.raw, "subjectType", "SubjectType", "type", "Type") ?? "Subject";
                    const code = pick(subject.raw, "subjectCode", "SubjectCode", "code", "Code") ?? "—";
                    return <tr key={subject.id}><td>{index + 1}</td><td>{code}</td><td>{subject.name}</td><td><span className={`ttm-subject-type ${String(type).toLowerCase().replace(/[^a-z]+/g, "-")}`}>{type}</span></td><td><input type="number" min="0" max={weeklyCapacity} step="1" value={requirements[subject.id] ?? 0} onChange={(event) => updateRequirement(subject.id, event.target.value)} onBlur={() => commitRequirement(subject.id)} aria-invalid={Boolean(inputErrors[subject.id])} aria-label={`${subject.name} weekly periods`} disabled={busy} />{inputErrors[subject.id] ? <small className="ttm-weekly-period-error">{inputErrors[subject.id]}</small> : null}</td></tr>;
                  }) : <tr><td colSpan="5" className="ttm-generate-no-subjects"><strong>No subjects available</strong><span>No subjects are available for this timetable context.</span></td></tr>}</tbody>
                </table>
              </div>
              {capacityError ? <p className="ttm-validation-error ttm-capacity-error">{capacityError}</p> : null}
              <footer className="ttm-screen-actions ttm-generation-footer">
                <button type="button" className="cms-btn cms-btn-ghost" disabled={busy} onClick={resetRequirements}>Reset</button>
                <Btn disabled={!ready || busy} onClick={generate}>
                  {busy ? "Generating…" : "Generate Timetable"}
                </Btn>
              </footer>
            </section>
            {generationResults.length ? (
              <section className="ttm-generation-results" aria-live="polite">
                <h3>Generation results</h3>
                <ul>
                  {generationResults.map((result) => {
                    const context = {
                      ...value,
                      sectionId: result.sectionId,
                      sectionIds: selectedSectionIds,
                      workingDays,
                    };
                    const canView = result.status === "success" || result.status === "warning";
                    return (
                      <li key={result.sectionId} className={`is-${result.status}`}>
                        <div>
                          <strong>{result.name} — {result.status === "generating" ? "Generating" : result.status === "pending" ? "Waiting" : result.status === "success" ? "Generated successfully" : result.status === "warning" ? "Generated with warnings" : "Failed"}</strong>
                          <p>{result.message}</p>
                        </div>
                        {canView ? (
                          <Link
                            to={timetableContextUrl("/admin-dashboard/timetable/draft", context, location.search)}
                            state={{ timetableContext: context }}
                          >
                            View timetable
                          </Link>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </div>
        ) : null}
        {!value.programId ? <footer className="ttm-screen-actions">
          <Btn disabled={!ready || busy} onClick={generate}>
            {busy ? "Generating…" : "Generate Timetable"}
          </Btn>
        </footer> : null}
      </section>
    </Page>
  );
}

function SlotEditor({ context, data, slot, workingDays, close, saved, notify, lab = false }) {
  const [slotType, setSlotType] = useState(() => getTimetableSlotType(slot));
  const leisure = slotType === "Leisure";
  const [form, setForm] = useState({
    dayOfWeek: getTimetableSlotDay(slot),
    periodId: String(pick(slot, "periodId", "PeriodId") ?? ""),
    subjectId: String(pick(slot, "subjectId", "SubjectId") ?? ""),
    facultyId: String(pick(slot, "staffId", "StaffId", "facultyId", "FacultyId") ?? ""),
    roomId: String(pick(slot, "roomId", "RoomId") ?? ""),
    remarks: pick(slot, "remarks", "Remarks") ?? "",
  });
  const [faculty, setFaculty] = useState([]);
  const [roomAssignment, setRoomAssignment] = useState({ loading: true, roomId: "", name: "", error: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savingRef = useRef(false);
  const roomTouchedRef = useRef(Boolean(pick(slot, "roomId", "RoomId")));
  useEffect(() => {
    let cancelled = false;
    setRoomAssignment({ loading: true, roomId: "", name: "", error: "" });
    const sectionId = Number(context.sectionId);
    if (!Number.isInteger(sectionId) || sectionId <= 0) {
      setRoomAssignment({ loading: false, roomId: "", name: "", error: "Select a valid section to load its assigned room." });
      return undefined;
    }
    apiClient.get(apiEndpoints.sections.getById(sectionId))
      .then((response) => {
        if (cancelled) return;
        const section = response.data?.data ?? response.data;
        if (section?.success === false || section?.isSuccess === false) {
          throw new Error(section.message || "Unable to load the selected section.");
        }
        const rawRoomId = Number(pick(section, "roomId", "RoomId"));
        const roomId = Number.isInteger(rawRoomId) && rawRoomId > 0 ? String(rawRoomId) : "";
        const name = String(pick(section, "roomNumber", "RoomNumber", "roomName", "RoomName", "room", "Room") ?? "");
        setRoomAssignment({ loading: false, roomId, name, error: "" });
        if (roomId && !roomTouchedRef.current) {
          setForm((current) => current.roomId ? current : { ...current, roomId });
        }
      })
      .catch((requestError) => {
        if (!cancelled) {
          setRoomAssignment({ loading: false, roomId: "", name: "", error: getApiErrorMessage(requestError) });
        }
      });
    return () => { cancelled = true; };
  }, [context.sectionId]);
  const matchingAssignedRoom = data.rooms.find((room) =>
    (roomAssignment.roomId && String(room.id) === roomAssignment.roomId)
    || (roomAssignment.name && [room.name, pick(room.raw, "roomNumber", "RoomNumber", "roomCode", "RoomCode")]
      .some((name) => String(name ?? "").toLowerCase() === roomAssignment.name.toLowerCase())),
  );
  const assignedRoomId = roomAssignment.roomId || matchingAssignedRoom?.id || "";
  const assignedRoomName = roomAssignment.name || matchingAssignedRoom?.name || String(assignedRoomId);
  const roomOptions = useMemo(() => {
    if (!assignedRoomId) return data.rooms;
    const assigned = { id: String(assignedRoomId), name: assignedRoomName };
    const exists = data.rooms.some((room) => String(room.id) === String(assignedRoomId));
    return exists
      ? data.rooms.map((room) => String(room.id) === String(assignedRoomId) ? { ...room, name: assignedRoomName } : room)
      : [...data.rooms, assigned];
  }, [assignedRoomId, assignedRoomName, data.rooms]);
  useEffect(() => {
    if (!assignedRoomId || roomTouchedRef.current) return;
    setForm((current) => current.roomId ? current : { ...current, roomId: String(assignedRoomId) });
  }, [assignedRoomId]);
  useEffect(() => {
    let cancelled = false;
    setFaculty([]);
    if (!form.subjectId || !context.campusId) return;
    Promise.all([
      campusTeachingStaff(context.campusId),
      apiClient.get(apiEndpoints.timetable.getAllocatedFaculties, {
        params: { ...context, subjectId: form.subjectId },
      }),
    ])
      .then(([staff, r]) => {
        if (cancelled) return;
        const staffIds = new Set(staff.map(staffIdOf));
        setFaculty(
          optionize(r.data, ["facultyId", "FacultyId", "staffId", "StaffId", "id", "Id"], ["facultyName", "FacultyName", "staffName", "StaffName", "name", "Name"])
            .filter((entry) => campusMatches(entry.raw, context.campusId) && isActiveRecord(entry.raw) && staffIds.has(staffIdOf(entry.raw))),
        );
      })
      .catch((e) => { if (!cancelled) notify(getApiErrorMessage(e)); });
    return () => { cancelled = true; };
  }, [context, form.subjectId, leisure, notify]);
  const set = (key) => (e) => {
    setError("");
    if (key === "roomId") roomTouchedRef.current = true;
    setForm((current) => ({ ...current, [key]: e.target.value, ...(key === "subjectId" ? { facultyId: "" } : {}) }));
  };
  const save = async () => {
    if (saving || savingRef.current) return;
    setError("");
    try {
      const payload = buildTimetableSlotPayload(context, form, slotType, slot);
      if (!workingDays.map(Number).includes(Number(form.dayOfWeek))) throw new Error("Select a working day before saving.");
      if (!data.periods.some((period) => String(period.id) === String(form.periodId) && !isBreakPeriod(period))) {
        throw new Error("Select a teaching period before saving.");
      }
      if (!leisure && !faculty.some((entry) => String(entry.id) === String(form.facultyId))) {
        throw new Error("Select an allocated teacher from the selected campus before saving.");
      }
      savingRef.current = true;
      setSaving(true);
      const response = timetableId(slot)
        ? await apiClient.put(apiEndpoints.timetable.update(timetableId(slot)), payload)
        : await apiClient.post(apiEndpoints.timetable.create, payload);
      const result = response.data?.data ?? response.data;
      if (response.data?.success === false || response.data?.isSuccess === false || result?.success === false || result?.isSuccess === false) {
        throw new Error(response.data?.message || result?.message || "The timetable slot could not be saved.");
      }
      saved(leisure ? "Leisure slot saved." : "Timetable slot saved.");
    } catch (e) {
      const message = getApiErrorMessage(e);
      setError(message);
      notify(message, "error");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const deleteSlot = async () => {
    const id = timetableId(slot);
    if (!id || saving || !window.confirm("Delete this timetable slot?")) return;
    setSaving(true);
    try {
      await apiClient.delete(apiEndpoints.timetable.delete(id));
      saved("Timetable slot deleted.");
    } catch (e) {
      notify(getApiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  const toggleSlotPublish = async () => {
    const id = timetableId(slot);
    if (!id || saving) return;
    const nextPublished = !pick(slot, "isPublished", "IsPublished");
    setSaving(true);
    try {
      await apiClient.patch(apiEndpoints.timetable.publish(id), { isPublished: nextPublished });
      saved(`Timetable slot ${nextPublished ? "published" : "unpublished"}.`);
    } catch (e) {
      notify(getApiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };
  const select = (label, key, values, optionLabel = (entry) => entry.name ?? entry.label) => (
    <Field label={label}>
      <select className={form[key] ? "" : "ttm-placeholder"} value={form[key]} onChange={set(key)} disabled={saving}>
        <option value="">Select {label}</option>
        {values.map((entry) => (
          <option key={entry.id ?? entry.value} value={entry.id ?? entry.value}>
            {optionLabel(entry)}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <Modal title={lab ? "Add Lab / Practical" : timetableId(slot) ? "Edit Timetable Slot" : "Add Timetable Slot"} className="ttm-slot-editor-modal" onClose={saving ? () => {} : close}>
      <div className="ttm-modal-body">
        <div className="ttm-form-grid">
          <Field label="Slot Type">
            <select value={slotType} onChange={(event) => { setSlotType(event.target.value); setError(""); }} disabled={saving}>
              <option value="Teaching">Teaching</option>
              <option value="Leisure">Leisure</option>
            </select>
          </Field>
          {select(
            "Day",
            "dayOfWeek",
            workingDays.map((day) => ({ id: day, name: DAYS[day] })),
          )}
          {select("Period", "periodId", data.periods.filter((period) => !isBreakPeriod(period)))}
          {!leisure ? select("Subject", "subjectId", data.subjects) : null}
          {!leisure ? select("Staff", "facultyId", faculty, facultyOptionLabel) : null}
          {select("Room", "roomId", roomOptions)}
          <Field label="Remarks">
            <input value={form.remarks} onChange={set("remarks")} disabled={saving} />
          </Field>
        </div>
        {!roomAssignment.loading && roomAssignment.error ? <p className="ttm-room-assignment-note" role="alert">Could not load the section's assigned room: {roomAssignment.error} Select a room manually.</p> : null}
        {!roomAssignment.loading && !roomAssignment.error && !assignedRoomId ? (
          <p className="ttm-room-assignment-note" role="status">
            {roomAssignment.name
              ? `Assigned room ${roomAssignment.name} could not be matched to an available room. Select an appropriate room.`
              : "No room is assigned to this section. Select an appropriate room."}
          </p>
        ) : null}
        {error ? <p className="ttm-validation-error" role="alert">{error}</p> : null}
        <footer>
          {timetableId(slot) ? <Btn className="cms-btn cms-btn-ghost" disabled={saving} onClick={deleteSlot}>Delete</Btn> : null}
          {timetableId(slot) && getTimetableSlotType(slot) === slotType ? (
            <Btn className="cms-btn cms-btn-ghost" disabled={saving} onClick={toggleSlotPublish}>
              {pick(slot, "isPublished", "IsPublished") ? "Unpublish Slot" : "Publish Slot"}
            </Btn>
          ) : null}
          <Btn className="cms-btn cms-btn-ghost" disabled={saving} onClick={close}>
            Cancel
          </Btn>
          <Btn disabled={saving} onClick={save}>{saving ? "Saving…" : leisure ? "Save Leisure" : lab ? "Add Lab" : "Save Slot"}</Btn>
        </footer>
      </div>
    </Modal>
  );
}
function SubstitutionPreview({ context, close, notify }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get("substitutionDate") || "") ? searchParams.get("substitutionDate") : new Date().toISOString().slice(0, 10);
  const setDate = (value) => setSearchParams((previous) => { const params = new URLSearchParams(previous); if (value) params.set("substitutionDate", value); else params.delete("substitutionDate"); return params; });
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const sectionId = Number(context.sectionId);
  const academicYearId = Number(context.academicYearId);

  useEffect(() => {
    if (!sectionId || !academicYearId) {
      setRows([]);
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setRows([]);
    setLoading(true);
    setError("");
    const params = { date, sectionId, academicYearId };
    Promise.all([
      apiClient.get(apiEndpoints.timetable.substitutions, { params }),
      apiClient.get(apiEndpoints.timetable.effective, { params }),
    ]).then(([substitutionsResponse, effectiveResponse]) => {
      if (cancelled) return;
      const effectiveByTimetableId = new Map(
        list(effectiveResponse.data).map((slot) => [String(pick(slot, "timetableId", "TimetableId")), slot]),
      );
      setRows(list(substitutionsResponse.data).map((substitution) => {
        const effective = effectiveByTimetableId.get(String(pick(substitution, "timetableId", "TimetableId")));
        const substituteName = effective && pick(effective, "isSubstituted", "IsSubstituted")
          ? pick(effective, "effectiveStaffName", "EffectiveStaffName")
          : pick(substitution, "substituteStaffName", "SubstituteStaffName");
        return {
          id: pick(substitution, "substitutionId", "SubstitutionId", "id", "Id"),
          period: pick(substitution, "periodName", "PeriodName") || `Period ${pick(substitution, "periodNumber", "PeriodNumber") || ""}`,
          time: [pick(substitution, "startTime", "StartTime"), pick(substitution, "endTime", "EndTime")]
            .filter(Boolean)
            .map((time) => String(time).slice(0, 5))
            .join(" - "),
          subject: pick(substitution, "subjectName", "SubjectName"),
          className: pick(substitution, "programName", "ProgramName", "groupName", "GroupName") || "—",
          section: pick(substitution, "sectionName", "SectionName") || "—",
          originalFaculty: pick(effective, "originalStaffName", "OriginalStaffName")
            || pick(substitution, "originalStaffName", "OriginalStaffName"),
          substituteFaculty: substituteName || "Not Assigned",
          assigned: Boolean(substituteName),
        };
      }));
    }).catch((requestError) => {
      if (cancelled) return;
      const message = getApiErrorMessage(requestError);
      setRows([]);
      setError(message);
      notify(message);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [academicYearId, date, notify, sectionId]);

  return (
    <Modal title="Faculty Leave / Substitution Preview" className="ttm-substitution-modal" onClose={close}>
      <div className="ttm-modal-body">
        <div className="ttm-substitution-toolbar">
          <Field label="Date">
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
        </div>
        {loading ? <SkeletonTable columns={7} rows={5} /> : null}
        {!loading && error ? <p className="ttm-validation-error">{error}</p> : null}
        {!loading && !error && !rows.length ? <p className="ttm-empty">No faculty substitutions for this date.</p> : null}
        {!loading && !error && rows.length ? (
          <div className="ttm-substitution-table-wrap">
            <table className="ttm-substitution-table">
              <thead><tr><th>Period</th><th>Time</th><th>Subject</th><th>Class / Section</th><th>Original Faculty</th><th>Substitute Faculty</th><th>Status</th></tr></thead>
              <tbody>{rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.period}</td><td>{row.time || "—"}</td><td>{row.subject || "—"}</td>
                  <td>{row.className} - {row.section}</td><td>{row.originalFaculty || "—"}</td>
                  <td>{row.substituteFaculty}</td>
                  <td><span className={`ttm-substitution-status${row.assigned ? " assigned" : ""}`}>{row.assigned ? "Substitute Assigned" : "Pending Substitute"}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : null}
        <footer><Btn className="cms-btn cms-btn-ghost" onClick={close}>Close</Btn></footer>
      </div>
    </Modal>
  );
}
function Draft({ initial, notify }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const draftDialog = searchParams.get("modal");
  const slotId = searchParams.get("slotId") || "";
  const slotDay = searchParams.get("slotDay");
  const slotPeriodId = searchParams.get("slotPeriodId");
  const navigateDraftDialog = (modal, slot) => setSearchParams((previous) => {
    const params = new URLSearchParams(previous);
    ["modal", "slotId", "slotDay", "slotPeriodId", "substitutionDate"].forEach((key) => params.delete(key));
    if (modal) params.set("modal", modal);
    if (slot) {
      const id = timetableId(slot);
      if (id) params.set("slotId", String(id));
      else { params.set("slotDay", String(slot.dayOfWeek)); params.set("slotPeriodId", String(slot.periodId)); }
    }
    return params;
  });
  const { selectedBoardId, selectedAcademicYearId } = useAcademicContext();
  const { selectedCampusId } = useCampusContext();
  const state = useLookups({
    ...initial,
    campusId: selectedCampusId || initial?.campusId || "",
    boardId: selectedBoardId || initial?.boardId || "",
    academicYearId: selectedAcademicYearId || initial?.academicYearId || "",
  });
  const { value, data, setValue } = state;
  const navigate = useNavigate();
  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [restoredSlot, setRestoredSlot] = useState(null);
  const [slotLoadError, setSlotLoadError] = useState("");
  const slotNavigationKey = JSON.stringify([slotId, slotDay, slotPeriodId, value.campusId, value.sectionId]);
  const editing = draftDialog === "slot" && restoredSlot?.key === slotNavigationKey ? restoredSlot.slot : null;
  const setEditing = (slot) => navigateDraftDialog(slot ? "slot" : null, slot);
  const [slotPopover, setSlotPopover] = useState(null);
  const pinnedSlot = draftDialog === "slot-details" && restoredSlot?.key === slotNavigationKey ? restoredSlot.slot : null;
  const publishedSlotDetails = useMemo(() => draftDialog === "slot-details" ? pinnedSlot ? { id: `${slotId}:${pick(pinnedSlot, "dayOfWeek", "DayOfWeek")}:${pick(pinnedSlot, "periodId", "PeriodId")}`, slot: pinnedSlot, style: slotPopover?.style || { left: 16, top: 120 }, pinned: true } : null : slotPopover, [draftDialog, pinnedSlot, slotId, slotPopover]);
  const popoverNavigation = useRef(null);
  popoverNavigation.current = { publishedSlotDetails, draftDialog, navigateDraftDialog };
  const setPublishedSlotDetails = useCallback((update) => {
    const current = popoverNavigation.current;
    const next = typeof update === "function" ? update(current.publishedSlotDetails) : update;
    if (next === current.publishedSlotDetails) return;
    setSlotPopover(next);
    if (next?.pinned) current.navigateDraftDialog("slot-details", next.slot);
    else if (current.draftDialog === "slot-details") current.navigateDraftDialog(null);
  }, []);
  const substitutionPreviewOpen = draftDialog === "substitutions";
  const setSubstitutionPreviewOpen = (open) => navigateDraftDialog(open ? "substitutions" : null);
  const copying = draftDialog === "copy";
  const setCopying = (open) => navigateDraftDialog(open ? "copy" : null);
  const [copyTarget, setCopyTarget] = useState({ academicYearId: "", sectionId: "" });
  const [actionBusy, setActionBusy] = useState(false);
  const [activeAction, setActiveAction] = useState("");
  const [exportBusy, setExportBusy] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef(null);
  const [workflowStatus, setWorkflowStatus] = useState(() => timetableWorkflowStatus(initial));
  const firstSection = useRef(true);
  const [validation, setValidation] = useState(null);
  const [publishPromptOpen, setPublishPromptOpen] = useState(false);
  const validationOpen = draftDialog === "validation";
  const setValidationOpen = (open) => navigateDraftDialog(open ? "validation" : null);
  const [studentChoices, setStudentChoices] = useState([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [staffChoices, setStaffChoices] = useState([]);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [staffSearch, setStaffSearch] = useState("");
  const publishedFilter = searchParams.has("published") ? ["true", "false"].includes(searchParams.get("published")) ? searchParams.get("published") : "" : initial?.isPublished === undefined ? "" : String(Boolean(initial.isPublished));
  const setPublishedFilter = (filter) => setSearchParams((previous) => { const params = new URLSearchParams(previous); params.set("published", filter); return params; });
  const workingDays = (initial?.workingDays?.length ? initial.workingDays : DEFAULT_WORKING_DAYS)
    .map((day) => Number(day) === 7 ? 0 : Number(day))
    .filter((day) => WORKING_DAY_OPTIONS.some((option) => option.value === day));
  const generatedSlots = useMemo(() => list(initial?.generatedSlots), [initial?.generatedSlots]);
  useEffect(() => {
    if (!["slot", "slot-details"].includes(draftDialog)) return;
    let active = true;
    setSlotLoadError("");
    const restore = async () => {
      try {
        let slot;
        if (slotId) {
          const response = await apiClient.get(apiEndpoints.timetable.getById(slotId));
          slot = response.data?.data ?? response.data;
          if (!timetableId(slot) || (slotSectionId(slot) && String(slotSectionId(slot)) !== String(value.sectionId)) || (slotCampusId(slot) && String(slotCampusId(slot)) !== String(value.campusId))) throw new Error("Timetable slot is unavailable for this section.");
        } else {
          if (draftDialog === "slot-details") throw new Error("Timetable slot is unavailable.");
          if (!slotPeriodId || !/^[0-6]$/.test(slotDay || "")) throw new Error("Timetable slot is unavailable.");
          slot = { dayOfWeek: Number(slotDay), periodId: slotPeriodId };
        }
        if (active) setRestoredSlot({ key: slotNavigationKey, slot });
      } catch (error) { if (active) setSlotLoadError(getApiErrorMessage(error)); }
    };
    restore();
    return () => { active = false; };
  }, [draftDialog, slotId, slotDay, slotPeriodId, slotNavigationKey, value.sectionId, value.campusId]);
  useEffect(() => {
    const closeWhenOutside = (event) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target)) setExportOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setExportOpen(false);
    };
    document.addEventListener("mousedown", closeWhenOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeWhenOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);
  useEffect(() => {
    if (!value.programId || !data.sections.length) return;
    if (value.sectionId) return;
    const generatedSectionIds = new Set(generatedSlots.map(slotSectionId).filter((id) => id !== undefined && id !== null).map(String));
    const defaultSection = data.sections.find((section) => generatedSectionIds.has(String(section.id))) ?? newestSection(data.sections);
    if (!defaultSection) return;
    setValue((current) =>
      current.programId === value.programId
        ? { ...current, sectionId: defaultSection.id }
        : current,
    );
  }, [data.sections, generatedSlots, setValue, value.programId, value.sectionId]);
  const load = useCallback(async () => {
    if (!value.sectionId) {
      setSlots([]);
      return;
    }
    setSlotsLoading(true);
    try {
      const r = await apiClient.get(apiEndpoints.timetable.getBySection(value.sectionId), {
        params: {
          CampusId: Number(value.campusId),
          BoardId: Number(value.boardId),
          AcademicYearId: Number(value.academicYearId),
          AcademicLevelId: Number(value.academicLevelId),
          GroupId: Number(value.groupId),
          ProgramId: Number(value.programId),
          SectionId: Number(value.sectionId),
          ...(publishedFilter === "true" || publishedFilter === "false" ? { IsPublished: publishedFilter } : {}),
        },
      });
      let fetchedSlots = list(r.data);
      if (!fetchedSlots.length) {
        const fallback = await apiClient.get(apiEndpoints.timetable.getAll, {
          params: {
            CampusId: Number(value.campusId),
            BoardId: Number(value.boardId),
            AcademicYearId: Number(value.academicYearId),
            AcademicLevelId: Number(value.academicLevelId),
            GroupId: Number(value.groupId),
            ProgramId: Number(value.programId),
            SectionId: Number(value.sectionId),
            ...(publishedFilter === "true" || publishedFilter === "false" ? { IsPublished: publishedFilter } : {}),
            PageNumber: 1,
            PageSize: 200,
          },
        });
        fetchedSlots = list(fallback.data);
      }
      fetchedSlots = fetchedSlots.filter((slot) => {
        const campusId = slotCampusId(slot);
        return campusId == null || String(campusId) === String(value.campusId);
      });
      const generatedSlotsHaveSections = generatedSlots.some((slot) => slotSectionId(slot) != null);
      const responseSlots = generatedSlots.filter(
        (slot) => (slotCampusId(slot) == null || String(slotCampusId(slot)) === String(value.campusId))
          && (!generatedSlotsHaveSections || String(slotSectionId(slot)) === String(value.sectionId)),
      );
      const currentSlots = fetchedSlots.length ? fetchedSlots : responseSlots;
      setSlots(currentSlots);
      setWorkflowStatus(timetableWorkflowStatus(currentSlots.length ? currentSlots : initial));
    } catch (e) {
      setSlots([]);
      notify(getApiErrorMessage(e));
    } finally {
      setSlotsLoading(false);
    }
  }, [generatedSlots, initial, notify, publishedFilter, value.academicLevelId, value.academicYearId, value.boardId, value.campusId, value.groupId, value.programId, value.sectionId]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (firstSection.current) {
      firstSection.current = false;
      return;
    }
    setValidation(null);
  }, [value.sectionId]);
  const published = workflowStatus === "published";
  const approved = workflowStatus === "approved";
  useEffect(() => {
    if (!publishedSlotDetails) return undefined;
    const closeOnOutsideClick = (event) => {
      if (event.target.closest(".ttm-published-slot-details, .ttm-published-slot")) return;
      setPublishedSlotDetails(null);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setPublishedSlotDetails(null);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [publishedSlotDetails, setPublishedSlotDetails]);
  useEffect(() => {
    setSlotPopover(null);
  }, [published, publishedFilter, value.sectionId]);
  useEffect(() => {
    if (!published || !value.sectionId) {
      setStudentChoices([]);
      setStaffChoices([]);
      setSelectedStudentId("");
      setStudentSearch("");
      setSelectedStaffId("");
      setStaffSearch("");
      return undefined;
    }
    let cancelled = false;
    Promise.allSettled([
      campusTeachingStaff(value.campusId).then((staff) => ({ data: staff })),
      apiClient.get(apiEndpoints.students.getBySection(value.sectionId)),
    ]).then(([staffResult, studentsResult]) => {
      if (cancelled) return;
      setStaffChoices(staffResult.status === "fulfilled"
        ? optionize(
            staffResult.value.data,
            ["facultyId", "FacultyId", "staffId", "StaffId", "id", "Id"],
            ["facultyName", "FacultyName", "staffName", "StaffName", "fullName", "FullName", "name", "Name"],
          ).filter((entry) => isActiveRecord(entry.raw))
        : []);
      setStudentChoices(studentsResult.status === "fulfilled"
        ? optionize(
            studentsResult.value.data,
            ["studentId", "StudentId", "id", "Id"],
            ["studentName", "StudentName", "fullName", "FullName", "name", "Name"],
          )
        : []);
      setSelectedStudentId("");
      setStudentSearch("");
      setSelectedStaffId("");
      setStaffSearch("");
    });
    return () => { cancelled = true; };
  }, [published, value.sectionId, value.campusId]);
  const find = (day, periodId) =>
    slots.find(
      (slot) => {
        const slotPeriodId = pick(slot, "periodId", "PeriodId");
        const slotPeriodNumber = pick(slot, "periodNumber", "PeriodNumber");
        const gridPeriod = data.periods.find((period) => String(period.id) === String(periodId));
        return (
        (getTimetableSlotDay(slot) === String(day)
          || String(pick(slot, "day", "Day", "dayName", "DayName")).toLowerCase() === String(DAYS[day]).toLowerCase()) &&
        ((slotPeriodId != null && String(slotPeriodId) === String(periodId))
          || (slotPeriodNumber != null && String(slotPeriodNumber) === String(periodNumber(gridPeriod))))
        );
      },
    );
  const openPublishedSlotDetails = (event, slot, period, dayOfWeek, interaction = "click") => {
    const currentId = `${timetableId(slot) ?? "slot"}:${dayOfWeek}:${period.id}`;
    if (interaction === "click" && publishedSlotDetails?.id === currentId && publishedSlotDetails.pinned) {
      setPublishedSlotDetails(null);
      return;
    }
    if (interaction === "hover" && publishedSlotDetails?.id === currentId && publishedSlotDetails.pinned) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const width = 190;
    const height = 88;
    const left = bounds.right + width + 8 <= window.innerWidth
      ? bounds.right + 8
      : Math.max(8, bounds.left - width - 8);
    const top = Math.max(8, Math.min(bounds.top, window.innerHeight - height - 8));
    setPublishedSlotDetails({ id: currentId, slot, style: { left, top }, pinned: interaction === "click" });
  };
  const openSlotEditor = (slot, pendingSlot) => {
    if (!slot) {
      if (!pendingSlot || actionBusy) return;
      // Reuse the existing SlotEditor in create mode, prefilled with the
      // empty grid cell's day and teaching period.
      setEditing(pendingSlot);
      return;
    }
    const id = timetableId(slot);
    if (!id || actionBusy) return;
    setEditing(slot);
  };
  const action = async (path, method = "post", body) => {
    if (actionBusy) return;
    const actionName = path.includes("validate") ? "validate" : path.includes("approve") ? "approve" : path.includes("publish") ? "publish" : "action";
    setActiveAction(actionName);
    setActionBusy(true);
    try {
      const requestConfig = {
        url: path,
        method,
        params: { academicYearId: Number(value.academicYearId) },
      };
      if (body !== undefined) requestConfig.data = body;
      else requestConfig.headers = { "Content-Type": undefined };
      const r = await apiClient.request(requestConfig);
      if (method === "post" && path.includes("validate")) {
        setValidation(r.data);
        setValidationOpen(true);
      }
      else notify(r.data?.message ?? "Timetable updated.");
      // Publishing changes which server-side status collection owns the
      // slots. The successful publish handler switches the status filter,
      // and that filter change performs the correctly scoped reload.
      // Approval is confirmed locally before the section endpoint has
      // necessarily reflected its new status. Avoid replacing that confirmed
      // state with a stale draft response, which would disable Publish again.
      if (actionName !== "publish" && actionName !== "approve") load();
      return true;
    } catch (e) {
      notify(getApiErrorMessage(e));
      return false;
    } finally {
      setActionBusy(false);
      setActiveAction("");
    }
  };
  const copyTimetable = async () => {
    if (actionBusy) return;
    if (!copyTarget.academicYearId || !copyTarget.sectionId) {
      notify("Select a target academic year and section.");
      return;
    }
    if (String(copyTarget.academicYearId) === String(value.academicYearId) && String(copyTarget.sectionId) === String(value.sectionId)) {
      const sectionName = data.sections.find((section) => String(section.id) === String(value.sectionId))?.name || "this section";
      notify(`This timetable has already been copied for ${sectionName}. Select a different target section or academic year.`);
      return;
    }
    setActionBusy(true);
    setActiveAction("copy");
    try {
      await apiClient.post(apiEndpoints.timetable.copy, {
        sourceAcademicYearId: Number(value.academicYearId),
        sourceSectionId: Number(value.sectionId),
        targetAcademicYearId: Number(copyTarget.academicYearId),
        targetSectionId: Number(copyTarget.sectionId),
      });
      setCopying(false);
      notify("Timetable copied successfully.");
      load();
    } catch (e) {
      notify(getApiErrorMessage(e));
    } finally {
      setActionBusy(false);
      setActiveAction("");
    }
  };
  const publishCurrentSection = async () => {
    const ok = await action(apiEndpoints.timetable.publishSection(value.sectionId), "patch", { isPublished: true });
    if (ok) {
      setPublishPromptOpen(false);
      setWorkflowStatus("published");
      setPublishedFilter("true");
      navigate("/admin-dashboard/timetable", {
        replace: true,
        state: { timetableContext: { ...value, isPublished: true } },
      });
    }
  };
  const viewPublished = async (kind, selectedId = "") => {
    if (actionBusy || !selectedId) return;
    setActionBusy(true);
    setActiveAction(kind);
    try {
      const endpoint = kind === "student"
        ? apiEndpoints.timetable.getByStudent(selectedId)
        : apiEndpoints.timetable.getByFaculty(selectedId);
      const params = kind === "student"
        ? { academicYearId: value.academicYearId }
        : { academicYearId: value.academicYearId, campusId: value.campusId };
      const response = await apiClient.get(endpoint, { params });
      const viewed = list(response.data);
      if (viewed.length) {
        setSlots(viewed);
        notify(`${kind === "student" ? "Student" : "Faculty"} timetable loaded.`);
      } else {
        setSlots([]);
        notify("No timetable periods found.");
      }
    } catch (e) {
      notify(getApiErrorMessage(e));
    } finally {
      setActionBusy(false);
    }
  };
  const contextName = (items, id, fallback) => items.find((item) => String(item.id) === String(id))?.name || fallback;
  const validId = (id) => Number.isInteger(Number(id)) && Number(id) > 0;
  const exportSectionPdf = async () => {
    if (exportBusy) return;
    if (![value.boardId, value.academicYearId, value.academicLevelId, value.groupId, value.programId, value.sectionId].every(validId)) {
      notify("Please select Board, Academic Year, Academic Level, Group, Program and Section before exporting.");
      return;
    }
    setExportBusy("section");
    try {
      const response = await apiClient.get(apiEndpoints.timetable.exportSectionPdf, {
        params: {
          boardId: Number(value.boardId),
          academicLevelId: Number(value.academicLevelId),
          academicYearId: Number(value.academicYearId),
          groupId: Number(value.groupId),
          programId: Number(value.programId),
          sectionId: Number(value.sectionId),
          "api-version": 1,
        },
        responseType: "blob",
      });
      const sectionName = contextName(data.sections, value.sectionId, "Section");
      const academicYear = contextName(data.years, value.academicYearId, "Academic_Year");
      downloadResponseFile(response, `Section_Timetable_${filePart(sectionName, "Section")}_${filePart(academicYear, "Academic_Year")}.pdf`);
      notify("Section timetable PDF downloaded.");
    } catch (error) { notify(await exportErrorMessage(error)); }
    finally { setExportBusy(""); }
  };
  const exportGroupExcel = async () => {
    if (exportBusy) return;
    if (![value.boardId, value.academicLevelId, value.academicYearId, value.groupId].every(validId)) {
      notify("Please select Board, Academic Level, Academic Year and Group before exporting.");
      return;
    }
    setExportBusy("group");
    try {
      const response = await apiClient.get(apiEndpoints.timetable.exportGroupExcel, {
        params: {
          boardId: Number(value.boardId),
          academicLevelId: Number(value.academicLevelId),
          academicYearId: Number(value.academicYearId),
          groupId: Number(value.groupId),
          "api-version": "1.0",
        },
        responseType: "blob",
      });
      const groupName = contextName(data.groups, value.groupId, "Group");
      const academicYear = contextName(data.years, value.academicYearId, "Academic_Year");
      downloadResponseFile(response, `Timetable_${filePart(groupName, "Group")}_${filePart(academicYear, "Academic_Year")}.xlsx`);
      notify("Group timetable exported successfully.");
    } catch (error) {
      notify(error?.response?.status === 404
        ? "No timetable found for the selected group."
        : await exportErrorMessage(error));
    } finally {
      setExportBusy("");
    }
  };
  return (
    <Page
      title="Generated Draft Grid"
      subtitle="Review, validate, approve and publish the section timetable."
      pageClassName="ttm-draft-page"
    >
        <Link className="cms-back-link" to={timetableContextUrl("/admin-dashboard/timetable", value, searchParams)} state={{ timetableContext: value }}>
        <ArrowLeft size={15} /> Back to Timetable
      </Link>
      <section className="ttm-card">
        <Context state={state} compact hideGlobalContext />
        {value.sectionId && (
          <>
            <div className="ttm-grid-head">
              <div className="ttm-grid-title">
                <div className="ttm-toolbar-heading">
                  <i><CalendarDays size={20} aria-hidden="true" /></i>
                  <div>
                    <b>Section timetable</b>
                    <span>View the published timetable for the selected section.</span>
                  </div>
                </div>
                <Btn className="cms-btn cms-btn-ghost ttm-substitution-trigger" onClick={() => setSubstitutionPreviewOpen(true)}>
                  <UsersRound size={17} aria-hidden="true" /> Faculty Leave / Substitutions
                </Btn>
              </div>
              <div className="ttm-grid-workflow">
                <div className="ttm-toolbar-workflow-actions">
                  <label className="ttm-inline-filter">
                    <span>Status</span>
                    <select value={publishedFilter} onChange={(e) => setPublishedFilter(e.target.value)} disabled={actionBusy}>
                      <option value="">All</option>
                      <option value="false">Draft</option>
                      <option value="true">Published</option>
                    </select>
                  </label>
                <div ref={exportMenuRef} className={`ttm-export-menu${exportBusy ? " is-busy" : ""}`}>
                  <button type="button" className="cms-btn cms-btn-ghost" aria-haspopup="menu" aria-expanded={exportOpen} disabled={Boolean(exportBusy)} onClick={() => setExportOpen((open) => !open)}>
                    <Download size={15} aria-hidden="true" /> {exportBusy ? "Exporting…" : "Export"} <ChevronDown size={14} aria-hidden="true" />
                  </button>
                  {exportOpen ? <div className="ttm-export-options" role="menu">
                    <button type="button" disabled={Boolean(exportBusy)} onClick={() => {
                      setExportOpen(false);
                      exportSectionPdf();
                    }}>
                      <FileText size={16} aria-hidden="true" /> Export PDF
                    </button>
                    <button type="button" disabled={Boolean(exportBusy)} onClick={() => {
                      setExportOpen(false);
                      exportGroupExcel();
                    }}>
                      <FileSpreadsheet size={16} aria-hidden="true" /> Export Excel
                    </button>
                  </div> : null}
                </div>
                {!published && <Btn className="cms-btn cms-btn-ghost ttm-icon-action" disabled={activeAction === "copy"} onClick={() => setCopying(true)} title="Copy Timetable" aria-label="Copy Timetable">
                  <Copy size={16} aria-hidden="true" />
                </Btn>}
                {!published && <Btn
                  className="cms-btn cms-btn-ghost"
                  disabled={workflowStatus !== "draft" || activeAction === "validate"}
                  onClick={() => action(apiEndpoints.timetable.validateSection(value.sectionId))}
                >
                  {activeAction === "validate" ? "Validating…" : "Validate"}
                </Btn>}
                {!published && <Btn disabled={(workflowStatus !== "validated" && !validation?.isValid) || activeAction === "approve" || approved} onClick={async () => {
                  const ok = await action(apiEndpoints.timetable.approveSection(value.sectionId));
                  if (ok) {
                    setWorkflowStatus("approved");
                    setPublishPromptOpen(true);
                  }
                }}>
                  {activeAction === "approve" ? "Approving…" : "Approve"}
                </Btn>}
                {!published && <Btn disabled={activeAction === "publish" || !approved} onClick={publishCurrentSection}>
                  {activeAction === "publish" ? "Publishing…" : "Publish"}
                </Btn>}
                </div>
                {published && (
                  <div className="ttm-toolbar-searches">
                    <label className="ttm-inline-filter ttm-staff-select">
                      <Search size={18} aria-hidden="true" />
                      <input
                        type="search"
                        list="ttm-staff-options"
                        aria-label="Select staff"
                        placeholder="Search staff"
                        value={staffSearch}
                        disabled={actionBusy || !staffChoices.length}
                        onChange={(event) => {
                          const search = event.target.value;
                          setStaffSearch(search);
                          const staff = staffChoices.find(
                            (entry) => facultyOptionLabel(entry).toLowerCase() === search.trim().toLowerCase(),
                          );
                          if (staff) {
                            setSelectedStaffId(staff.id);
                            setSelectedStudentId("");
                            viewPublished("faculty", staff.id);
                          } else if (!search) {
                            setSelectedStaffId("");
                            load();
                          }
                        }}
                      />
                      <datalist id="ttm-staff-options">
                        {staffChoices.map((staff) => <option key={staff.id} value={facultyOptionLabel(staff)} />)}
                      </datalist>
                    </label>
                    <label className="ttm-inline-filter ttm-person-select">
                      <Search size={18} aria-hidden="true" />
                      <input
                        type="search"
                        list="ttm-student-options"
                        aria-label="Select student"
                        placeholder="Search student"
                        autoComplete="off"
                        value={studentSearch}
                        disabled={actionBusy || !studentChoices.length}
                        onChange={(event) => {
                          const search = event.target.value;
                          setStudentSearch(search);
                          const student = studentChoices.find(
                            (entry) => studentOptionLabel(entry).toLowerCase() === search.trim().toLowerCase(),
                          );
                          if (student) {
                            setSelectedStudentId(student.id);
                            setSelectedStaffId("");
                            viewPublished("student", student.id);
                          } else if (!search) {
                            setSelectedStudentId("");
                            load();
                          }
                        }}
                      />
                      <datalist id="ttm-student-options">
                        {studentChoices.map((student) => <option key={student.id} value={studentOptionLabel(student)} />)}
                      </datalist>
                    </label>
                  </div>
                )}
              </div>
            </div>
            <div className="ttm-grid-wrap">
              <table className="ttm-grid">
                <thead>
                  <tr>
                    <th>Day</th>
                    {data.periods.map((period) => {
                      const timeRange = periodTimeRange(period);
                      return <th key={period.id}>{period.name}{timeRange ? <small>{timeRange}</small> : null}</th>;
                    })}
                  </tr>
                </thead>
                <tbody>
                  {workingDays.map((dayOfWeek) => (
                    (() => {
                      const dayName = DAYS[dayOfWeek];
                      return (
                    <tr key={dayName}>
                      <th>{dayName}</th>
                      {data.periods.map((period) => {
                        if (isBreakPeriod(period)) {
                          return (
                            <td className="break" key={period.id}>
                              {period.name}
                            </td>
                          );
                        }
                        const slot = find(dayOfWeek, period.id);
                        const leisureSlot = getTimetableSlotType(slot) === "Leisure";
                        return (
                          <td className="slot" key={period.id}>
                            <button
                              className={[published && slot ? "ttm-published-slot" : "", leisureSlot ? "ttm-leisure-slot" : ""].filter(Boolean).join(" ")}
                              onMouseEnter={(event) => {
                                if (published && slot) openPublishedSlotDetails(event, slot, period, dayOfWeek, "hover");
                              }}
                              onMouseLeave={() => {
                                setPublishedSlotDetails((current) => current && !current.pinned ? null : current);
                              }}
                              onClick={(event) => {
                                if (published) {
                                  if (slot) openPublishedSlotDetails(event, slot, period, dayOfWeek);
                                  return;
                                }
                                openSlotEditor(slot, { dayOfWeek, periodId: period.id });
                              }}
                              disabled={published ? !slot : Boolean(selectedStaffId) || (actionBusy && activeAction === "slot")}
                            >
                              {slot ? (
                                leisureSlot ? (
                                  <>
                                    <b>Leisure</b>
                                    {!published && pick(slot, "remarks", "Remarks") ? <span>{pick(slot, "remarks", "Remarks")}</span> : null}
                                    {!published ? <i className="ttm-slot-edit">Edit</i> : null}
                                  </>
                                ) : published ? <b>{slotSubjectName(slot, data.subjects)}</b> : (
                                  <>
                                    <b>{slotSubjectName(slot, data.subjects)}</b>
                                    <span>{slotFacultyName(slot)}</span>
                                    <small>{slotRoomName(slot)}</small>
                                    <i className="ttm-slot-edit">Edit</i>
                                  </>
                                )
                              ) : (
                                slotsLoading
                                  ? "Loading…"
                                  : selectedStaffId
                                    ? <span className="ttm-empty-slot" aria-label="No class assigned">—</span>
                                    : <span className="ttm-slot-add">+ Add Slot</span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                      );
                    })()
                  ))}
                </tbody>
              </table>
            </div>
            {publishedSlotDetails && createPortal((() => {
              const { slot, style } = publishedSlotDetails;
              return (
                <aside className="ttm-published-slot-details" style={style} aria-label="Published timetable slot details">
                  <button type="button" className="ttm-published-slot-close" aria-label="Close slot details" onClick={() => setPublishedSlotDetails(null)}>×</button>
                  <h3>{slotSubjectName(slot, data.subjects)}</h3>
                  {getTimetableSlotType(slot) === "Leisure" ? (
                    pick(slot, "remarks", "Remarks") ? <p>{pick(slot, "remarks", "Remarks")}</p> : null
                  ) : (
                    <><p>{slotFacultyName(slot)}</p><p>{slotRoomName(slot)}</p></>
                  )}
                </aside>
              );
            })(), document.body)}
          </>
        )}
      </section>
      {validationOpen && !validation && <Modal title="Validate Timetable" onClose={() => setValidationOpen(false)}><div className="ttm-modal-body"><p role="status">Validation results are unavailable after refresh. Close this dialog and validate the timetable again.</p></div></Modal>}
      {validationOpen && validation && (
        <Modal title="Validate Timetable" onClose={() => setValidationOpen(false)}>
          <div className="ttm-modal-body">
            <div className={`ttm-validation-result${validation.isValid ? "" : " has-errors"}`}>
              <b>{validation.isValid ? "Timetable is valid" : "Validation failed"}</b>
              <span>{(validation.errors ?? []).length} Errors · {(validation.warnings ?? []).length} Warnings</span>
              {[...(validation.errors ?? []), ...(validation.warnings ?? [])].map((entry, index) => <p key={index}>{entry.message ?? entry}</p>)}
            </div>
            <footer><Btn className="cms-btn cms-btn-ghost" onClick={() => setValidationOpen(false)}>Close</Btn></footer>
          </div>
        </Modal>
      )}
      {draftDialog === "slot" && !editing && <Modal title="Timetable Slot" onClose={() => setEditing(null)}><div className="ttm-modal-body">{slotLoadError ? <p role={slotLoadError ? "alert" : "status"}>{slotLoadError || "Loading timetable slot..."}</p> : <SkeletonPage variant="form" rows={4} />}</div></Modal>}
      {draftDialog === "slot-details" && !pinnedSlot && <Modal title="Timetable Slot Details" onClose={() => navigateDraftDialog(null)}><div className="ttm-modal-body">{slotLoadError ? <p role={slotLoadError ? "alert" : "status"}>{slotLoadError || "Loading timetable slot details..."}</p> : <SkeletonPage variant="form" rows={4} />}</div></Modal>}
      {editing && (
        <SlotEditor
          context={value}
          data={data}
          slot={editing}
          lab={Boolean(editing.__lab)}
          workingDays={workingDays}
          close={() => setEditing(null)}
          notify={notify}
          saved={(message) => {
            setEditing(null);
            // Any change to a published slot creates a new draft revision.
            // Require validation and approval before it can be published again.
            setValidation(null);
            notify(message || "Timetable slot updated.");
            load();
          }}
        />
      )}
      {publishPromptOpen && !published && (
        <Modal title="Publish Timetable" onClose={() => !actionBusy && setPublishPromptOpen(false)}>
          <div className="ttm-modal-body">
            <p>This section timetable has been approved. Would you like to publish it now so it moves to the Published Timetable?</p>
            <footer>
              <Btn className="cms-btn cms-btn-ghost" disabled={actionBusy} onClick={() => setPublishPromptOpen(false)}>Keep in Draft</Btn>
              <Btn disabled={actionBusy || activeAction === "publish"} onClick={publishCurrentSection}>
                {activeAction === "publish" ? "Publishing…" : "Publish Timetable"}
              </Btn>
            </footer>
          </div>
        </Modal>
      )}
      {substitutionPreviewOpen && (
        <SubstitutionPreview context={value} close={() => setSubstitutionPreviewOpen(false)} notify={notify} />
      )}
      {copying && (
        <Modal title="Copy Timetable" onClose={() => setCopying(false)}>
          <div className="ttm-modal-body">
            <p>Copy the currently selected timetable to another academic year and section.</p>
            <div className="ttm-form-grid">
              <Field label="Target Academic Year">
                <select value={copyTarget.academicYearId} onChange={(e) => setCopyTarget((x) => ({ ...x, academicYearId: e.target.value }))}>
                  <option value="">Select Academic Year</option>
                  {data.years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}
                </select>
              </Field>
              <Field label="Target Section">
                <select value={copyTarget.sectionId} onChange={(e) => setCopyTarget((x) => ({ ...x, sectionId: e.target.value }))}>
                  <option value="">Select Section</option>
                  {data.sections.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
                </select>
              </Field>
            </div>
            <footer>
              <Btn className="cms-btn cms-btn-ghost" onClick={() => setCopying(false)}>Cancel</Btn>
              <Btn disabled={activeAction === "copy"} onClick={copyTimetable}>
                {activeAction === "copy" ? "Copying…" : "Copy Timetable"}
              </Btn>
            </footer>
          </div>
        </Modal>
      )}
    </Page>
  );
}
function MainTimetable({ notify }) {
  const location = useLocation();
  const { selectedBoardId, selectedAcademicYearId } = useAcademicContext();
  const { selectedCampusId } = useCampusContext();
  const state = useLookups({
    ...location.state?.timetableContext,
    campusId: selectedCampusId || location.state?.timetableContext?.campusId || "",
    boardId: selectedBoardId || location.state?.timetableContext?.boardId || "",
    academicYearId: selectedAcademicYearId || location.state?.timetableContext?.academicYearId || "",
  });
  const { value } = state;
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  const completeContext = [value.campusId, value.boardId, value.academicYearId, value.academicLevelId, value.groupId, value.programId, value.sectionId].every(Boolean);
  const contextKey = [value.campusId, value.boardId, value.academicYearId, value.academicLevelId, value.groupId, value.programId, value.sectionId].join(":");
  const availabilityContext = useMemo(() => ({
    campusId: value.campusId,
    boardId: value.boardId,
    academicYearId: value.academicYearId,
    academicLevelId: value.academicLevelId,
    groupId: value.groupId,
    programId: value.programId,
    sectionId: value.sectionId,
  }), [value.academicLevelId, value.academicYearId, value.boardId, value.campusId, value.groupId, value.programId, value.sectionId]);
  const [availability, setAvailability] = useState({ contextKey: "", status: "idle", timetable: null, error: "" });
  const currentAvailability = availability.contextKey === contextKey
    ? availability
    : { contextKey, status: completeContext ? "loading" : "idle", timetable: null, error: "" };
  useEffect(() => {
    if (!completeContext) {
      setAvailability({ contextKey, status: "idle", timetable: null, error: "" });
      return undefined;
    }
    let active = true;
    setAvailability({ contextKey, status: "loading", timetable: null, error: "" });
    latestTimetableForContext(availabilityContext)
      .then((timetable) => {
        if (active) setAvailability({ contextKey, status: timetable ? "available" : "unavailable", timetable, error: "" });
      })
      .catch((error) => {
        if (active) setAvailability({ contextKey, status: "error", timetable: null, error: getApiErrorMessage(error) });
      });
    return () => { active = false; };
  }, [availabilityContext, completeContext, contextKey]);
  const openGenerated = async () => {
    if (!completeContext || opening) {
      notify("Select Board, Academic Year, Academic Level, Group, Program and Section first.");
      return;
    }
    setOpening(true);
    try {
      const latest = currentAvailability.status === "available"
        ? currentAvailability.timetable
        : currentAvailability.status === "unavailable"
          ? null
          : await latestTimetableForContext(availabilityContext);
      if (!latest) {
        notify("No generated timetable was found for the selected context.");
        return;
      }
      navigate(timetableContextUrl("/admin-dashboard/timetable/draft", value, location.search), { state: { timetableContext: { ...value, isPublished: pick(latest, "isPublished", "IsPublished"), workingDays: latest.workingDays ?? latest.WorkingDays } } });
    } catch (error) {
      notify(getApiErrorMessage(error));
    } finally {
      setOpening(false);
    }
  };
  const setupDisabled = ![value.academicLevelId, value.groupId, value.programId].every(Boolean);
  const generatedDisabled = !completeContext || currentAvailability.status === "unavailable";
  return (
    <Page title="Timetable Management" subtitle="Create, organize, and manage academic schedules.">
      <section className="ttm-card">
        <div className="ttm-main-row">
          <Context state={state} hideGlobalContext />
        </div>
      </section>
      <div className="ttm-overview-cards">
        <article className="ttm-overview-card ttm-overview-card-setup">
          <UsersRound size={24} aria-hidden="true" />
          <h2>Timetable Setup</h2>
          <dl>{[["Academic level", "academicLevelId", state.data.levels], ["Group", "groupId", state.data.groups], ["Programme", "programId", state.data.programs], ["Section", "sectionId", state.data.sections]].map(([label, key, rows]) => <div key={key}><dt>{label}</dt><dd>{rows.find((row) => String(row.id) === String(value[key]))?.name || "Not selected"}</dd></div>)}</dl>
          {setupDisabled
            ? <button type="button" disabled>Configure timetable →</button>
            : <Link to={timetableContextUrl("/admin-dashboard/timetable/setup", value, location.search)} state={{ timetableContext: value }}>Configure timetable →</Link>}
          {currentAvailability.status === "error" ? <small className="ttm-card-availability-error" role="alert">Availability check failed: {currentAvailability.error}</small> : null}
          {currentAvailability.status === "unavailable" ? <small className="ttm-card-availability" role="status">No timetable exists for this context.</small> : null}
        </article>
        <article className="ttm-overview-card ttm-overview-card-generated">
          <Eye size={24} aria-hidden="true" />
          <h2>Generated Timetable</h2>
          <p>Open the latest saved timetable for your selected academic context.</p>
          <button type="button" disabled={generatedDisabled || opening} onClick={openGenerated}>
            {opening ? "Opening…" : currentAvailability.status === "loading" ? "Checking availability…" : "View timetable →"}
          </button>
          {currentAvailability.status === "error" ? <small className="ttm-card-availability-error" role="alert">Availability check failed: {currentAvailability.error}</small> : null}
          {currentAvailability.status === "unavailable" ? <small className="ttm-card-availability" role="status">No timetable exists for this context.</small> : null}
        </article>
      </div>
      <section className="ttm-workflow-guide" aria-label="Timetable workflow guide">
        <header><h2>Your scheduling workflow</h2><p>From daily structure to a published academic schedule.</p></header>
        <ol>{["Period Structure", "Generate Timetable", "Validate", "Approve", "Publish"].map((step, index) => <li key={step}><span>{index + 1}</span>{step}</li>)}</ol>
      </section>
    </Page>
  );
}

function LatestDraft({ notify }) {
  const { selectedCampusId } = useCampusContext();
  const [state, setState] = useState({ loading: true, context: null });
  useEffect(() => {
    let active = true;
    const timeout = new Promise((_, reject) => {
      window.setTimeout(() => reject(new Error("Timetable request timed out.")), 15000);
    });
    Promise.race([
      apiClient.get(apiEndpoints.timetable.getAll, { params: { CampusId: Number(selectedCampusId), PageNumber: 1, PageSize: 20 } }),
      timeout,
    ])
      .then((response) => {
        if (!active) return;
        const rows = list(response.data).filter((record) => campusMatches(record, selectedCampusId));
        const latest = [...rows].sort((a, b) => {
          const date = (entry) => Date.parse(pick(entry, "generatedAt", "GeneratedAt", "createdAt", "CreatedAt", "updatedAt", "UpdatedAt", "date", "Date") ?? "") || 0;
          return date(b) - date(a) || Number(pick(b, "id", "Id", "timetableId", "TimetableId") ?? 0) - Number(pick(a, "id", "Id", "timetableId", "TimetableId") ?? 0);
        })[0];
        if (!latest) return setState({ loading: false, context: null });
        const section = latest.section ?? latest.Section ?? {};
        const program = latest.program ?? latest.Program ?? latest.programme ?? latest.Programme ?? {};
        const year = latest.academicYear ?? latest.AcademicYear ?? {};
        const board = latest.board ?? latest.Board ?? {};
        const level = latest.academicLevel ?? latest.AcademicLevel ?? {};
        const group = latest.group ?? latest.Group ?? {};
        setState({
          loading: false,
          context: {
            campusId: pick(latest, "campusId", "CampusId") ?? selectedCampusId ?? "",
            boardId: pick(latest, "boardId", "BoardId") ?? pick(board, "boardId", "BoardId", "id", "Id") ?? "",
            academicYearId: pick(latest, "academicYearId", "AcademicYearId") ?? pick(year, "academicYearId", "AcademicYearId", "id", "Id") ?? "",
            academicLevelId: pick(latest, "academicLevelId", "AcademicLevelId") ?? pick(level, "academicLevelId", "AcademicLevelId", "id", "Id") ?? "",
            groupId: pick(latest, "groupId", "GroupId") ?? pick(group, "groupId", "GroupId", "id", "Id") ?? "",
            programId: pick(latest, "programId", "ProgramId", "programmeId", "ProgrammeId") ?? pick(program, "programId", "ProgramId", "programmeId", "ProgrammeId", "id", "Id") ?? "",
            sectionId: pick(latest, "sectionId", "SectionId") ?? pick(section, "sectionId", "SectionId", "id", "Id") ?? "",
            isPublished: pick(latest, "isPublished", "IsPublished"),
            workingDays: latest.workingDays ?? latest.WorkingDays,
          },
        });
      })
      .catch((error) => {
        if (active) {
          notify(getApiErrorMessage(error));
          setState({ loading: false, context: null });
        }
      });
    return () => { active = false; };
  }, [notify, selectedCampusId]);
  if (state.loading) return <Page title="Generated Timetable" subtitle="Review generated timetables."><section className="ttm-card"><SkeletonTable columns={9} rows={6} /></section></Page>;
  if (!state.context?.sectionId) return <Page title="Generated Timetable" subtitle="Review generated timetables."><section className="ttm-card"><p className="ttm-empty">No generated timetable available.</p><div className="ttm-screen-actions"><Link className="cms-btn cms-btn-primary" to="/admin-dashboard/timetable/generate">Generate Timetable</Link></div></section></Page>;
  return <Draft initial={state.context} notify={notify} />;
}
export default function TimetablePage({ screen = "latest" }) {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const initialContext = useMemo(() => {
    const context = { ...location.state?.timetableContext };
    Object.keys(EMPTY).forEach((key) => { if (searchParams.has(key)) context[key] = searchParams.get(key); });
    if (/^\d+(,\d+)*$/.test(searchParams.get("sectionIds") || "")) {
      context.sectionIds = [...new Set(searchParams.get("sectionIds").split(","))];
    }
    if (["true", "false"].includes(searchParams.get("isPublished"))) context.isPublished = searchParams.get("isPublished") === "true";
    if (/^[0-7](,[0-7])*$/.test(searchParams.get("workingDays") || "")) context.workingDays = [...new Set(searchParams.get("workingDays").split(",").map(Number))];
    return context;
  }, [location.state, searchParams]);
  const { selectedCampusId } = useCampusContext();
  const [syncKey, setSyncKey] = useState(0);

  useLiveModuleSync({
    moduleName: "Timetable",
    campusId: selectedCampusId,
    onRefresh: () => setSyncKey((k) => k + 1),
  });

  const [toast, setToast] = useState({ message: "", type: "success" });
  const notify = useCallback((message, type = "success") => setToast({ message, type }), []);
  // A timetable view keeps several dependent lookups (rooms, periods,
  // sections and subjects). Remount it when the global campus changes so no
  // lookup or generated timetable state is retained from the previous campus.
  const campusViewKey = `campus-${selectedCampusId || "none"}-sync-${syncKey}`;
  const view =
    screen === "latest" ? (
      <MainTimetable key={campusViewKey} notify={notify} />
    ) : screen === "draft" ? (
      <Draft key={`campus-${selectedCampusId || "none"}`} initial={initialContext} notify={notify} />
    ) : screen === "generate" ? (
      <Generate
        key={`campus-${selectedCampusId || "none"}`}
        notify={notify}
        initial={initialContext}
      />
    ) : (
      <Structures key={campusViewKey} notify={notify} initial={initialContext} />
    );
  return (
    <div className="timetable-module">
      {view}
      <Toast message={toast.message} type={toast.type} onClose={() => setToast((current) => ({ ...current, message: "" }))} />
    </div>
  );
}
