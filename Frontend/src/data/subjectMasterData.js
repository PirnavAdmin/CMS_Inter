export const subjectMaster = [
  { id: "ENG1", name: "English", code: "ENG1", type: ["Language"], marks: { theory: 100, practical: 0, internal: 0, total: 100, passing: 35 } },
  { id: "SL1", name: "Second Language", code: "SL1", type: ["Language"], marks: { theory: 100, practical: 0, internal: 0, total: 100, passing: 35 } },
  { id: "MATH1A", name: "Mathematics IA", code: "MATH1A", type: ["Theory"], marks: { theory: 75, practical: 0, internal: 0, total: 75, passing: 27 } },
  { id: "MATH1B", name: "Mathematics IB", code: "MATH1B", type: ["Theory"], marks: { theory: 75, practical: 0, internal: 0, total: 75, passing: 27 } },
  { id: "MATH2A", name: "Mathematics IIA", code: "MATH2A", type: ["Theory"], marks: { theory: 75, practical: 0, internal: 0, total: 75, passing: 27 } },
  { id: "MATH2B", name: "Mathematics IIB", code: "MATH2B", type: ["Theory"], marks: { theory: 75, practical: 0, internal: 0, total: 75, passing: 27 } },
  { id: "PHY1", name: "Physics", code: "PHY1", type: ["Theory", "Practical"], marks: { theory: 60, practical: 30, internal: 10, total: 100, passing: 35 } },
  { id: "CHE1", name: "Chemistry", code: "CHE1", type: ["Theory", "Practical"], marks: { theory: 60, practical: 30, internal: 10, total: 100, passing: 35 } },
  { id: "BOT1", name: "Botany", code: "BOT1", type: ["Theory", "Practical"], marks: { theory: 60, practical: 30, internal: 10, total: 100, passing: 35 } },
  { id: "ZOO1", name: "Zoology", code: "ZOO1", type: ["Theory", "Practical"], marks: { theory: 60, practical: 30, internal: 10, total: 100, passing: 35 } },
  { id: "ECO1", name: "Economics", code: "ECO1", type: ["Theory"], marks: { theory: 100, practical: 0, internal: 0, total: 100, passing: 35 } },
  { id: "COM1", name: "Commerce", code: "COM1", type: ["Theory"], marks: { theory: 100, practical: 0, internal: 0, total: 100, passing: 35 } },
  { id: "CIV1", name: "Civics", code: "CIV1", type: ["Theory"], marks: { theory: 100, practical: 0, internal: 0, total: 100, passing: 35 } },
  { id: "HIS1", name: "History", code: "HIS1", type: ["Theory"], marks: { theory: 100, practical: 0, internal: 0, total: 100, passing: 35 } },
  { id: "CS1", name: "Computer Science", code: "CS1", type: ["Theory", "Practical"], marks: { theory: 70, practical: 30, internal: 0, total: 100, passing: 35 } },
  { id: "EVS1", name: "Environmental Education", code: "EVS1", type: ["Theory"], marks: { theory: 50, practical: 0, internal: 0, total: 50, passing: 18 } },
];

export const commonSubjectIds = ["ENG1", "SL1"];

// Second Language is one shared common-subject slot. These are selectable
// language choices for that slot, not separate common subjects or group maps.
export const secondLanguageOptions = [
  { name: "Telugu", code: "TEL1" },
  { name: "Hindi", code: "HIN1" },
  { name: "Sanskrit", code: "SAN1" },
  { name: "Urdu", code: "URD1" },
  { name: "Arabic", code: "ARA1" },
];

// Subject Management is currently frontend/mock driven. Keep the language
// options for the SL1 common-subject slot in this same data module so they
// survive a page refresh without creating another state architecture.
import { getTenantKey } from "@/modules/auth/authStorage.js";

const SECOND_LANGUAGE_STORAGE_KEY = "cms_subject_management_second_languages";

const getScopedSecondLanguageKey = () => getTenantKey(SECOND_LANGUAGE_STORAGE_KEY);

export const loadSecondLanguages = () => {
  try {
    const stored = JSON.parse(localStorage.getItem(getScopedSecondLanguageKey()) || "[]");
    return Array.isArray(stored)
      ? stored.filter((language) => language?.name && language?.code)
      : [];
  } catch {
    return [];
  }
};

export const saveSecondLanguages = (languages) => {
  try {
    localStorage.setItem(getScopedSecondLanguageKey(), JSON.stringify(languages));
  } catch {
    // Storage may be unavailable; retain the current in-memory selection.
  }
};

// Candidate curriculum subjects are selected by the human-readable academic
// level and normalized group name. Physics and Chemistry deliberately reuse one definition:
// the selected academic level is what distinguishes their first- and
// second-year allocations.
export const academicLevelGroupSubjectMap = {
  firstYear: {
    MPC: ["MATH1A", "MATH1B", "PHY1", "CHE1"],
    BIPC: ["BOT1", "ZOO1", "PHY1", "CHE1"],
    MBIPC: ["MATH1A", "MATH1B", "BOT1", "ZOO1", "PHY1", "CHE1"],
    MEC: ["MATH1A", "MATH1B", "ECO1", "COM1"],
    CEC: ["CIV1", "ECO1", "COM1"],
    HEC: ["HIS1", "ECO1", "CIV1"],
  },
  secondYear: {
    MPC: ["MATH2A", "MATH2B", "PHY1", "CHE1"],
    BIPC: ["BOT1", "ZOO1", "PHY1", "CHE1"],
    MBIPC: ["MATH2A", "MATH2B", "BOT1", "ZOO1", "PHY1", "CHE1"],
    MEC: ["MATH2A", "MATH2B", "ECO1", "COM1"],
    CEC: ["CIV1", "ECO1", "COM1"],
    HEC: ["HIS1", "ECO1", "CIV1"],
  },
};

const readField = (item, ...keys) => keys
  .map((key) => item?.[key])
  .find((value) => value !== undefined && value !== null);

export const groupNameOf = (group) => String(
  readField(group, "groupName", "GroupName", "name", "Name") ?? "",
).trim();

export const normalizeGroupName = (value = "") => String(value ?? "")
  .trim()
  .replace(/[^a-zA-Z0-9]+/g, "")
  .toUpperCase();

export const academicLevelYear = (level) => {
  const code = String(
    readField(level?.raw ?? level, "academicLevelCode", "AcademicLevelCode", "levelCode", "LevelCode", "code", "Code") ?? "",
  );
  const label = String(
    level?.label ?? readField(level, "levelName", "LevelName", "academicLevelName", "AcademicLevelName", "name", "Name") ?? "",
  );
  const classify = (value) => {
    const normalized = String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!normalized) return "";
    if (/^(?:2|ii)$/.test(normalized)) return "secondYear";
    if (/^(?:1|i)$/.test(normalized)) return "firstYear";
    if (/(\bsecond\b|\b2nd\b|\bclass\s*(?:12|xii)\b|\byear\s*2\b|\binter(?:mediate)?\s*(?:2|ii)\b)/.test(normalized)) return "secondYear";
    if (/(\bfirst\b|\b1st\b|\bclass\s*(?:11|xi)\b|\byear\s*1\b|\binter(?:mediate)?\s*(?:1|i)\b)/.test(normalized)) return "firstYear";
    return "";
  };
  return classify(code) || classify(label);
};

export const getCurriculumSubjectCodes = (levelYear, groupName, curriculumMap = academicLevelGroupSubjectMap) => {
  const effectiveYear = levelYear && curriculumMap?.[levelYear] ? levelYear : "firstYear";
  const levelMap = curriculumMap?.[effectiveYear];
  const normalizedTarget = normalizeGroupName(groupName);
  if (!levelMap || typeof levelMap !== "object" || !normalizedTarget) return [];
  const matchedEntry = Object.entries(levelMap).find(
    ([curriculumKey]) => normalizeGroupName(curriculumKey) === normalizedTarget,
  );
  return Array.isArray(matchedEntry?.[1]) ? matchedEntry[1] : [];
};

export const getCurriculumSubjects = (
  levelYear,
  groupName,
  catalog = subjectMaster,
  curriculumMap = academicLevelGroupSubjectMap,
) => {
  const codes = getCurriculumSubjectCodes(levelYear, groupName, curriculumMap);
  if (!codes.length || !Array.isArray(catalog)) return [];
  return codes
    .map((code) => catalog.find(
      (subject) => String(subject.code ?? subject.subjectCode ?? subject.id).trim().toUpperCase()
        === String(code).trim().toUpperCase(),
    ))
    .filter(Boolean);
};

export const normalizeGroupOptions = (rows, boardId, academicLevelId = "") => {
  if (!Array.isArray(rows)) return [];
  const entries = rows
    .filter((item) => {
      if (!item || typeof item !== "object") return false;
      const itemBoardId = readField(item, "boardId", "BoardId");
      if (boardId && itemBoardId != null && String(itemBoardId) !== String(boardId)) return false;

      const activeFlag = readField(item, "isActive", "IsActive");
      const statusText = String(readField(item, "status", "Status") ?? "").trim().toLowerCase();
      if (activeFlag === false || activeFlag === 0 || statusText === "inactive") return false;

      const itemLevelId = readField(item, "academicLevelId", "AcademicLevelId");
      if (academicLevelId && itemLevelId != null && Number(itemLevelId) > 0 && String(itemLevelId) !== String(academicLevelId)) {
        return false;
      }
      return true;
    })
    .map((item) => {
      const value = String(
        readField(item, "groupId", "GroupId", "masterGroupId", "MasterGroupId", "id", "Id") ?? "",
      ).trim();
      const label = groupNameOf(item);
      return { value, label, raw: item };
    })
    .filter((item) => item.value && item.label);

  return [...new Map(entries.map((item) => [item.value, item])).values()];
};

export const matchesSubjectContext = (item, { boardId, groupId, academicLevelId }) => {
  if (!item || typeof item !== "object") return false;
  const activeFlag = readField(item, "isActive", "IsActive");
  const statusText = String(readField(item, "status", "Status") ?? "").trim().toLowerCase();
  if (activeFlag === false || activeFlag === 0 || statusText === "inactive") return false;

  const itemBoardId = readField(item, "boardId", "BoardId");
  const itemGroupId = readField(item, "groupId", "GroupId");
  const itemLevelId = readField(item, "academicLevelId", "AcademicLevelId");

  if (String(itemGroupId ?? "") !== String(groupId ?? "")) return false;
  if (String(itemLevelId ?? "") !== String(academicLevelId ?? "")) return false;
  if (boardId && itemBoardId != null && Number(itemBoardId) > 0 && String(itemBoardId) !== String(boardId)) {
    return false;
  }
  return true;
};
