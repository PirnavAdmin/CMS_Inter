import apiClient, { getApiErrorMessage } from "../../../../api/axios";
import { apiEndpoints } from "../../../../api/apiEndpoints";

export const ALLOWED_PAPER_EXTENSIONS = [".pdf"];
export const ALLOWED_PAPER_MIME_TYPES = new Set(["application/pdf"]);
export const MAX_PAPER_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB per file

const unwrapPayload = (response) => {
  const body = response?.data;
  if (body && typeof body === "object" && "data" in body) {
    return body.data;
  }
  return body;
};

const toTimestamp = (value) => {
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

const sanitizeFilenamePart = (value = "") =>
  String(value)
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, "_")
    .replace(/\s+/g, " ")
    .trim();

const stripPdfExtension = (name = "") => name.replace(/\.pdf$/i, "");

export function buildSequentialPaperFilename(
  baseName = "",
  index = 0,
  totalCount = 1,
  fallbackName = ""
) {
  const cleanBase = stripPdfExtension(sanitizeFilenamePart(baseName));
  if (!cleanBase) {
    const cleanFallback =
      stripPdfExtension(sanitizeFilenamePart(fallbackName)) || `paper_${index + 1}`;
    return `${cleanFallback}.pdf`;
  }
  if (totalCount > 1) {
    return `${cleanBase}_${index + 1}.pdf`;
  }
  return `${cleanBase}.pdf`;
}

export function buildPaperDownloadFilename(file, examinationName = "", index = 0) {
  const rawName = sanitizeFilenamePart(file?.fileName || file?.name || "");
  const cleanExam = sanitizeFilenamePart(examinationName);
  const ensurePdfExt = (name) => (/\.pdf$/i.test(name) ? name : `${name}.pdf`);

  if (rawName) {
    return ensurePdfExt(rawName);
  }
  if (cleanExam && cleanExam !== "—") {
    return ensurePdfExt(`${cleanExam}_paper_${index + 1}`);
  }
  return ensurePdfExt(`paper_${index + 1}`);
}

export const sortPapersByRecentUpload = (records = []) =>
  [...records].sort((a, b) => toTimestamp(b.lastUploadedAt) - toTimestamp(a.lastUploadedAt));

/**
 * In-memory upload handler for frontend testing while backend endpoints are pending.
 * Returns a normalized record containing the selected File objects and sequential names.
 */
export async function uploadExamPapers({ metadata = {}, files = [], onUploadProgress } = {}) {
  if (typeof onUploadProgress === "function") {
    onUploadProgress(100);
  }

  const now = new Date().toISOString();
  const baseFileName = metadata?.fileName ? String(metadata.fileName).trim() : "";

  const normalizedFiles = files.map((file, index) => {
    const resolvedName = buildSequentialPaperFilename(
      baseFileName,
      index,
      files.length,
      file.name
    );
    return {
      id: `local-file-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      fileName: resolvedName,
      originalName: file.name,
      mimeType: file.type || "application/pdf",
      fileSize: Number(file.size) || 0,
      rawFile: file,
      uploadedAt: now,
    };
  });

  const programIds = Array.isArray(metadata.programIds)
    ? metadata.programIds.map(String)
    : metadata.programId
    ? [String(metadata.programId)]
    : [];
  const programNames = Array.isArray(metadata.programNames)
    ? metadata.programNames.filter(Boolean)
    : metadata.programName
    ? [metadata.programName]
    : [];
  const academicLevelIds = Array.isArray(metadata.academicLevelIds)
    ? metadata.academicLevelIds.map(String)
    : metadata.academicLevelId
    ? [String(metadata.academicLevelId)]
    : [];
  const academicLevelNames = Array.isArray(metadata.academicLevelNames)
    ? metadata.academicLevelNames.filter(Boolean)
    : metadata.academicLevelName
    ? [metadata.academicLevelName]
    : [];

  const record = {
    id: metadata.existingId || `local-paper-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    baseFileName,
    campusId: metadata.campusId || "",
    boardId: metadata.boardId || "",
    academicYearId: metadata.academicYearId || "",
    academicYearName: metadata.academicYearName || "—",
    examCategory: metadata.examCategory || "—",
    examCategoryType: metadata.examCategoryType || metadata.examCategory || "",
    examinationYear: metadata.examinationYear || "—",
    examinationName: metadata.examinationName || "—",
    examinationCode: "",
    groupId: metadata.groupId || "",
    groupName: metadata.groupName || "",
    programIds,
    programNames,
    programName: programNames.join(", "),
    academicLevelIds,
    academicLevelNames,
    academicLevelName: academicLevelNames.join(", ") || "—",
    subjectId: metadata.subjectId || "",
    subjectName: metadata.subjectName || "—",
    subjectCode: metadata.subjectCode || "",
    files: normalizedFiles,
    uploadStatus: normalizedFiles.length > 0 ? "Uploaded" : "Not Uploaded",
    lastUploadedAt: now,
  };

  return {
    record,
    uploadedFiles: normalizedFiles,
    failedFiles: [],
    message: `Uploaded ${normalizedFiles.length} question paper(s) successfully.`,
  };
}

export async function fetchExamPaperBlob(file) {
  if (file?.rawFile instanceof Blob) {
    return file.rawFile;
  }
  if (file?.fileUrl && file.fileUrl.startsWith("blob:")) {
    const res = await fetch(file.fileUrl);
    return res.blob();
  }
  throw new Error("Question paper file is unavailable for preview.");
}

export async function downloadExamPaper(file, examinationName = "", index = 0) {
  const blob = await fetchExamPaperBlob(file);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = buildPaperDownloadFilename(file, examinationName, index);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

const extractArrayFromResponse = (response) => {
  const body = response?.data;
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const nested = body.data;
    if (Array.isArray(nested)) return nested;
    if (nested && typeof nested === "object") {
      if (Array.isArray(nested.items)) return nested.items;
      if (Array.isArray(nested.records)) return nested.records;
      if (Array.isArray(nested.academicLevels)) return nested.academicLevels;
      if (Array.isArray(nested.levels)) return nested.levels;
      if (Array.isArray(nested.result)) return nested.result;
    }
    if (Array.isArray(body.items)) return body.items;
    if (Array.isArray(body.records)) return body.records;
    if (Array.isArray(body.academicLevels)) return body.academicLevels;
    if (Array.isArray(body.levels)) return body.levels;
    if (Array.isArray(body.result)) return body.result;
  }
  return [];
};

const mapAndFilterLevelsForBoard = (rows = [], boardId = "") =>
  rows
    .filter((l) => {
      if (!l || l.isActive === false) return false;
      const itemBoardId = l.boardId ?? l.board?.id ?? "";
      return !boardId || !itemBoardId || String(itemBoardId) === String(boardId);
    })
    .map((l) => ({
      id: String(l.academicLevelId ?? l.id ?? ""),
      name: l.academicLevelName ?? l.levelName ?? l.name ?? "",
      code: l.levelCode ?? l.code ?? "",
      boardId: l.boardId ? String(l.boardId) : String(boardId || ""),
    }))
    .filter((l) => l.id && l.name);

export async function getAcademicLevelsForBoard({ campusId = "", boardId = "" } = {}) {
  const endpoint = apiEndpoints.academicLevels?.list || "/api/v1/academic-levels";
  const attempts = [
    {
      ...(boardId ? { boardId, BoardId: boardId } : {}),
      ...(campusId ? { campusId, CampusId: campusId } : {}),
    },
    ...(campusId && boardId ? [{ boardId, BoardId: boardId }] : []),
    ...(boardId ? [{}] : []),
  ];

  for (const params of attempts) {
    try {
      const response = await apiClient.get(endpoint, { params });
      const rows = extractArrayFromResponse(response);
      const mapped = mapAndFilterLevelsForBoard(rows, boardId);
      if (mapped.length > 0) {
        return mapped;
      }
    } catch {
      // try next fallback attempt
    }
  }
  return [];
}

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** idx;
  return `${value >= 10 || idx === 0 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

export function isPreviewablePdf(mimeType = "", fileName = "") {
  return (
    mimeType.toLowerCase().includes("pdf") ||
    fileName.toLowerCase().endsWith(".pdf")
  );
}

export function isPreviewableImage(mimeType = "", fileName = "") {
  const lowerMime = mimeType.toLowerCase();
  const lowerName = fileName.toLowerCase();
  return (
    lowerMime.startsWith("image/") ||
    /\.(png|jpe?g|gif|webp)$/i.test(lowerName)
  );
}

export { getApiErrorMessage };
