import apiClient, { getApiErrorMessage } from "../../../../api/axios";
import { apiEndpoints } from "../../../../api/apiEndpoints";

export const ALLOWED_PAPER_EXTENSIONS = [".pdf"];
export const ALLOWED_PAPER_MIME_TYPES = new Set(["application/pdf"]);
export const MAX_PAPER_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB per file

const REAL_BACKEND_OPT = { requireRealBackend: true };
const MUTATION_OPT = {
  requireRealBackend: true,
  skipNetworkRetry: true,
  transformRequest: [
    (body, headers) => {
      if (headers) {
        delete headers["Content-Type"];
        delete headers["content-type"];
      }
      return body;
    },
  ],
};

const unwrapPayload = (response) => {
  const body = response?.data;
  if (body && typeof body === "object" && body.success === false) {
    const err = new Error(body.message || "Request failed.");
    err.response = response;
    throw err;
  }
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
  Array.from(String(value).trim(), (ch) => (ch.charCodeAt(0) < 0x20 ? "_" : ch))
    .join("")
    .replace(/[<>:"/\\|?*]+/g, "_")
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

export function normalizePaperFile(file) {
  if (!file) return null;
  const id = String(file.id ?? file.fileId ?? "");
  return {
    ...file,
    id,
    fileId: String(file.fileId ?? id),
    paperRecordId: file.paperRecordId != null ? String(file.paperRecordId) : "",
    fileName: file.fileName || "paper.pdf",
    originalName: file.originalName || file.fileName || "paper.pdf",
    mimeType: file.mimeType || "application/pdf",
    fileSize: Number(file.fileSize ?? file.fileSizeBytes ?? 0) || 0,
    fileUrl:
      file.fileUrl ||
      (id ? apiEndpoints.examinations.previousYearPaperFile(id) : ""),
    downloadUrl:
      file.downloadUrl ||
      (id ? apiEndpoints.examinations.downloadPreviousYearPaper(id) : ""),
    uploadedAt: file.uploadedAt || null,
  };
}

export function normalizePaperRecord(raw) {
  if (!raw) return null;
  const id = String(raw.id ?? raw.paperRecordId ?? "");
  const programIds = Array.isArray(raw.programIds) ? raw.programIds.map(String) : [];
  const programNames = Array.isArray(raw.programNames) ? raw.programNames.filter(Boolean) : [];
  const academicLevelIds = Array.isArray(raw.academicLevelIds)
    ? raw.academicLevelIds.map(String)
    : [];
  const academicLevelNames = Array.isArray(raw.academicLevelNames)
    ? raw.academicLevelNames.filter(Boolean)
    : [];
  const files = Array.isArray(raw.files)
    ? raw.files.map(normalizePaperFile).filter(Boolean)
    : [];

  return {
    id,
    paperRecordId: id,
    baseFileName: raw.baseFileName || "",
    campusId: raw.campusId != null ? String(raw.campusId) : "",
    boardId: raw.boardId != null ? String(raw.boardId) : "",
    academicYearId: raw.academicYearId != null ? String(raw.academicYearId) : "",
    academicYearName: raw.academicYearName || "—",
    examCategory: raw.examCategory || "—",
    examCategoryType: raw.examCategoryType || raw.examCategory || "",
    examinationYear:
      raw.examinationYear != null && raw.examinationYear !== ""
        ? String(raw.examinationYear)
        : "—",
    examinationName: raw.examinationName || "—",
    examinationCode: raw.examinationCode || "",
    groupId: raw.groupId != null ? String(raw.groupId) : "",
    groupName: raw.groupName || "",
    programIds,
    programNames,
    programName: raw.programName || programNames.join(", "),
    academicLevelIds,
    academicLevelNames,
    academicLevelName: raw.academicLevelName || academicLevelNames.join(", ") || "—",
    subjectId: raw.subjectId != null ? String(raw.subjectId) : "",
    subjectName: raw.subjectName || "—",
    subjectCode: raw.subjectCode || "",
    files,
    uploadStatus: raw.uploadStatus || (files.length > 0 ? "Uploaded" : "Not Uploaded"),
    lastUploadedAt: raw.lastUploadedAt || null,
  };
}

export async function getPreviousYearPapers(filters = {}, signal) {
  const params = {};
  if (filters.campusId && Number(filters.campusId) > 0) params.campusId = filters.campusId;
  if (filters.boardId && Number(filters.boardId) > 0) params.boardId = filters.boardId;
  if (filters.academicYearId && Number(filters.academicYearId) > 0) {
    params.academicYearId = filters.academicYearId;
  }
  if (filters.examinationYear && Number(filters.examinationYear) > 0) {
    params.examinationYear = filters.examinationYear;
  }
  if (filters.groupId && Number(filters.groupId) > 0) params.groupId = filters.groupId;
  if (filters.programId && Number(filters.programId) > 0) params.programId = filters.programId;
  if (filters.academicLevelId && Number(filters.academicLevelId) > 0) {
    params.academicLevelId = filters.academicLevelId;
  }
  if (filters.examCategory) params.examCategory = filters.examCategory;
  if (filters.status) params.status = filters.status;
  if (filters.search) params.search = filters.search;

  const response = await apiClient.get(apiEndpoints.examinations.previousYearPapers, {
    ...REAL_BACKEND_OPT,
    params,
    signal,
  });
  const payload = unwrapPayload(response);
  const rows = Array.isArray(payload) ? payload : extractArrayFromResponse(response);
  return rows.map(normalizePaperRecord).filter(Boolean);
}

export async function uploadExamPapers({
  metadata = {},
  files = [],
  retainedFileIds = null,
  onUploadProgress,
} = {}) {
  const formData = new FormData();

  const appendIfPresent = (key, value) => {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      formData.append(key, String(value).trim());
    }
  };

  appendIfPresent("campusId", metadata.campusId);
  appendIfPresent("boardId", metadata.boardId);
  appendIfPresent("academicYearId", metadata.academicYearId);
  appendIfPresent("academicYearName", metadata.academicYearName);
  appendIfPresent("examCategory", metadata.examCategory);
  appendIfPresent("examCategoryType", metadata.examCategoryType || metadata.examCategory);
  appendIfPresent("examinationYear", metadata.examinationYear);
  appendIfPresent("examinationName", metadata.examinationName);
  appendIfPresent("examinationCode", metadata.examinationCode);
  appendIfPresent("groupId", metadata.groupId);
  appendIfPresent("groupName", metadata.groupName);
  appendIfPresent("subjectId", metadata.subjectId);
  appendIfPresent("subjectName", metadata.subjectName);
  appendIfPresent("subjectCode", metadata.subjectCode);
  appendIfPresent("fileName", metadata.fileName);

  const programIds = Array.isArray(metadata.programIds) ? metadata.programIds : [];
  const programNames = Array.isArray(metadata.programNames) ? metadata.programNames : [];
  programIds.forEach((id) => {
    if (id !== undefined && id !== null && String(id).trim() !== "") {
      formData.append("programIds", String(id).trim());
    }
  });
  programNames.forEach((name) => {
    formData.append("programNames", String(name ?? "").trim());
  });

  const levelIds = Array.isArray(metadata.academicLevelIds) ? metadata.academicLevelIds : [];
  const levelNames = Array.isArray(metadata.academicLevelNames) ? metadata.academicLevelNames : [];
  levelIds.forEach((id) => {
    if (id !== undefined && id !== null && String(id).trim() !== "") {
      formData.append("academicLevelIds", String(id).trim());
    }
  });
  levelNames.forEach((name) => {
    formData.append("academicLevelNames", String(name ?? "").trim());
  });

  if (Array.isArray(retainedFileIds)) {
    formData.append("hasRetainedFileIds", "true");
    retainedFileIds.forEach((fid) => {
      if (fid !== undefined && fid !== null && String(fid).trim() !== "") {
        formData.append("retainedFileIds", String(fid).trim());
      }
    });
  }

  (Array.isArray(files) ? files : []).forEach((file) => {
    if (file instanceof Blob) {
      formData.append("files", file, file.name || "paper.pdf");
    }
  });

  const requestConfig = {
    ...MUTATION_OPT,
    onUploadProgress: (progressEvent) => {
      if (typeof onUploadProgress === "function") {
        const total = progressEvent.total || 0;
        const pct = total > 0 ? Math.min(100, Math.round((progressEvent.loaded * 100) / total)) : 100;
        onUploadProgress(pct);
      }
    },
  };

  const isEdit = Boolean(metadata.existingId && /^\d+$/.test(String(metadata.existingId)));
  const response = isEdit
    ? await apiClient.put(
        apiEndpoints.examinations.updatePreviousYearPaper(metadata.existingId),
        formData,
        requestConfig
      )
    : await apiClient.post(
        apiEndpoints.examinations.uploadPreviousYearPapers,
        formData,
        requestConfig
      );

  const payload = unwrapPayload(response);
  const rawRecord = payload?.record ?? payload;
  const record = normalizePaperRecord(rawRecord);
  const uploadedFiles = Array.isArray(payload?.uploadedFiles)
    ? payload.uploadedFiles.map(normalizePaperFile).filter(Boolean)
    : record?.files || [];

  return {
    record,
    uploadedFiles,
    failedFiles: payload?.failedFiles || [],
    message:
      response?.data?.message ||
      payload?.message ||
      `Uploaded ${uploadedFiles.length} question paper(s) successfully.`,
  };
}

export async function replaceExamPaperFile(fileId, newFile) {
  if (!fileId) throw new Error("Missing file ID.");
  if (!(newFile instanceof Blob)) throw new Error("Select a valid PDF file.");

  const formData = new FormData();
  formData.append("file", newFile, newFile.name || "paper.pdf");

  const response = await apiClient.put(
    apiEndpoints.examinations.replacePreviousYearPaperFile(fileId),
    formData,
    MUTATION_OPT
  );
  const payload = unwrapPayload(response);
  return normalizePaperFile(payload);
}

export async function deleteExamPaperFile(fileId) {
  if (!fileId) throw new Error("Missing file ID.");
  const response = await apiClient.delete(
    apiEndpoints.examinations.deletePreviousYearPaperFile(fileId),
    { requireRealBackend: true, skipNetworkRetry: true }
  );
  return unwrapPayload(response);
}

export async function fetchExamPaperBlob(file, { download = false } = {}) {
  if (file?.rawFile instanceof Blob) {
    return file.rawFile;
  }
  if (file?.fileUrl && file.fileUrl.startsWith("blob:")) {
    const res = await fetch(file.fileUrl);
    return res.blob();
  }

  const fileId = file?.fileId || file?.id;
  const endpoint = download
    ? file?.downloadUrl || apiEndpoints.examinations.downloadPreviousYearPaper(fileId)
    : file?.fileUrl || apiEndpoints.examinations.previousYearPaperFile(fileId);

  if (!endpoint) {
    throw new Error("Question paper file is unavailable for preview.");
  }

  try {
    const response = await apiClient.get(endpoint, {
      ...REAL_BACKEND_OPT,
      responseType: "blob",
      headers: { Accept: "application/pdf" },
    });
    if (!(response.data instanceof Blob) || response.data.size === 0) {
      throw new Error("Question paper file returned empty content.");
    }
    return response.data;
  } catch (error) {
    if (error?.response?.data instanceof Blob) {
      try {
        const text = await error.response.data.text();
        error.response.data = JSON.parse(text);
      } catch {
        // preserve original error
      }
    }
    throw error;
  }
}

export async function downloadExamPaper(file, examinationName = "", index = 0) {
  const blob = await fetchExamPaperBlob(file, { download: true });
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
