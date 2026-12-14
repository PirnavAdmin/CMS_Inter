import apiClient from "./apiClient.js";
import { apiEndpoints } from "./apiEndpoints.js";

/**
 * 1. GET /api/v1/settings/number-series (or /api/v1/number-series)
 * Returns list of configurations for all supported number series.
 */
export async function getNumberSeriesList(campusId, boardId, academicYearId, includeSubCounters = false) {
  const headers = campusId !== undefined && campusId !== null && campusId !== ""
    ? { "X-Campus-Id": String(campusId) }
    : {};
  const params = {};
  if (boardId !== undefined && boardId !== null && boardId !== "") params.board = String(boardId);
  if (academicYearId !== undefined && academicYearId !== null && academicYearId !== "") {
    params.academicYear = String(academicYearId);
  }
  if (includeSubCounters) {
    params.includeSubCounters = true;
  }
  const requestConfig = { headers, params };

  const response = await apiClient.get(apiEndpoints.numberSeries.getAll, requestConfig);
  return response.data;
}

/**
 * 2. GET /api/v1/settings/number-series/{seriesCode}
 * Returns configuration object + dynamically parsed livePreview string for a specific series.
 * Supports code (e.g., EMPLOYEE_ID) or slug (e.g., employee-id, admission-no, certificate-number, receipt-no).
 */
export async function getNumberSeriesByCode(seriesCode, campusId = null) {
  if (!seriesCode) throw new Error("seriesCode is required");
  const headers = campusId !== undefined && campusId !== null && campusId !== "" ? { "X-Campus-Id": String(campusId) } : {};
  const response = await apiClient.get(apiEndpoints.numberSeries.getByCode(seriesCode), { headers });
  return response.data;
}

/**
 * 3. PUT /api/v1/settings/number-series/{seriesCode}
 * Updates configuration: prefix, formatPattern, numberLength, startNumber, description.
 */
export async function updateNumberSeries(seriesCode, configData, campusId) {
  if (!seriesCode) throw new Error("seriesCode is required");
  const headers = campusId !== undefined && campusId !== null && campusId !== ""
    ? { "X-Campus-Id": String(campusId) }
    : {};
  const payload = {
    prefix: configData.prefix ?? "",
    formatPattern: configData.formatPattern ?? configData.format ?? "",
    numberLength: Number(configData.numberLength ?? 4),
    startNumber: Number(configData.startNumber ?? 1),
    currentSequence: configData.currentSequence !== undefined ? Number(configData.currentSequence) : undefined,
    description: configData.description ?? "",
    isActive: configData.isActive !== undefined ? configData.isActive : true,
    seriesName: configData.seriesName || configData.name || "",
  };

  const response = await apiClient.put(apiEndpoints.numberSeries.update(seriesCode), payload, { headers });
  return response.data;
}

/**
 * 4. POST /api/v1/settings/number-series/{seriesCode}/generate-next
 * Executes thread-safe atomic sequence increment and returns the newly generated sequence ID.
 */
export async function generateNextNumber(seriesCode, context = {}, campusId, campusCode = null) {
  if (!seriesCode) throw new Error("seriesCode is required");
  const resolvedCampusId = context.campusId ?? campusId;
  const resolvedCampusCode = context.campusCode ?? campusCode;
  const scopeKeys = ["campusId", "boardId", "academicYearId", "groupId", "programId"];
  if (context.strictScope && seriesCode === "ROLL_NO" && scopeKeys.some((key) => !Number.isInteger(Number(key === "campusId" ? resolvedCampusId : context[key])) || Number(key === "campusId" ? resolvedCampusId : context[key]) <= 0)) {
    throw new Error("Campus, Board, Academic Year, Group and Program are required for Roll Number generation.");
  }
  const payload = {
    ...Object.fromEntries(scopeKeys.filter((key) => (key === "campusId" ? resolvedCampusId : context[key]) != null).map((key) => [key, Number(key === "campusId" ? resolvedCampusId : context[key])])),
    ...(resolvedCampusCode ? { campusCode: resolvedCampusCode } : {}),
    ...(context.program != null ? { program: context.program } : {}),
    board: context.board ?? "",
    dept: context.dept ?? "",
    type: context.type ?? "",
    staff: context.staff ?? "",
    desig: context.desig ?? "",
    cert: context.cert ?? "",
    academicYear: context.academicYear ?? "",
    group: context.group ?? "",
    groupCode: context.groupCode ?? "",
    campusGroupPrefix: context.campusGroupPrefix ?? "",
    section: context.section ?? "",
    level: context.level ?? "",
    exam: context.exam ?? "",
  };

  const params = {};
  if (resolvedCampusId !== undefined && resolvedCampusId !== null && resolvedCampusId !== "") params.campusId = resolvedCampusId;
  if (resolvedCampusCode !== undefined && resolvedCampusCode !== null && resolvedCampusCode !== "") params.campusCode = resolvedCampusCode;
  const requestConfig = { params };

  const response = await apiClient.post(apiEndpoints.numberSeries.generateNext(seriesCode), payload, requestConfig);
  return response.data;
}

/**
 * 5. GET /api/v1/settings/number-series/{seriesCode}/preview
 * Dynamic on-the-fly preview calculation for UI typing without persisting changes.
 */
export async function previewNumberSeries(seriesCode, options = {}) {
  const { pattern, numberLength, prefix, startNumber, currentSequence, campusId, campusCode, ...rest } = options || {};
  if (!seriesCode) throw new Error("seriesCode is required");
  const params = { ...rest };
  if (pattern !== undefined) params.pattern = pattern;
  if (numberLength !== undefined) params.numberLength = Number(numberLength);
  if (prefix !== undefined) params.prefix = prefix;
  if (startNumber !== undefined && startNumber !== "") params.startNumber = Number(startNumber);
  if (currentSequence !== undefined && currentSequence !== "") params.currentSequence = Number(currentSequence);
  if (campusId !== undefined) params.campusId = campusId;
  if (campusCode !== undefined && campusCode !== null && campusCode !== "") params.campusCode = campusCode;

  const response = await apiClient.get(apiEndpoints.numberSeries.preview(seriesCode), { params });
  return response.data;
}

export async function deleteNumberSeries(seriesCode, campusId) {
  if (!seriesCode) throw new Error("seriesCode is required");
  const headers = campusId !== undefined && campusId !== null && campusId !== ""
    ? { "X-Campus-Id": String(campusId) }
    : {};
  const params = {};
  if (campusId !== undefined && campusId !== null && campusId !== "") params.campusId = campusId;

  try {
    const response = await apiClient.delete(apiEndpoints.numberSeries.delete(seriesCode), { headers, params });
    return response.data;
  } catch (err) {
    try {
      const fallbackRes = await apiClient.delete(`/api/v1/settings/number-series/${encodeURIComponent(seriesCode)}`, { headers, params });
      return fallbackRes.data;
    } catch {
      throw err;
    }
  }
}

export default {
  getNumberSeriesList,
  getNumberSeriesByCode,
  updateNumberSeries,
  generateNextNumber,
  previewNumberSeries,
  deleteNumberSeries,
};

