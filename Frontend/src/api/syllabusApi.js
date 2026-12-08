import apiClient from "./apiClient.js";
import { apiEndpoints } from "./apiEndpoints.js";
import { normalizeGroupOptions, matchesSubjectContext } from "@/data/subjectMasterData.js";

const options = { requireRealBackend: true };
const mutation = { ...options, skipNetworkRetry: true };
const readResponse = (response) => {
  const body = response?.data;
  if (!body || typeof body !== "object" || typeof body.success !== "boolean") throw new Error("The syllabus API returned an invalid response.");
  if (!body.success) {
    const error = new Error(body.message || "Something went wrong");
    error.response = { ...response, data: body };
    throw error;
  }
  return body.data;
};
const get = async (url, params, signal) => readResponse(await apiClient.get(url, { ...options, params, signal }));
const post = async (url, payload) => readResponse(await apiClient.post(url, payload, mutation));
const put = async (url, payload) => readResponse(await apiClient.put(url, payload, mutation));
const patch = async (url, payload) => readResponse(await apiClient.patch(url, payload, mutation));
const remove = async (url) => readResponse(await apiClient.delete(url, mutation));
const referenceRows = (response) => {
  const body = response?.data;
  if (body?.success === false) throw new Error(body.message || "Could not load academic mappings.");
  const data = body?.data ?? body?.Data ?? body?.result ?? body?.Result ?? body;
  if (Array.isArray(data)) return data;
  for (const key of ["items", "Items", "groups", "Groups", "subjects", "Subjects", "records", "results", "$values"]) if (Array.isArray(data?.[key])) return data[key];
  throw new Error("The academic mapping API returned an invalid list.");
};
const referenceGet = async (url, params, signal) => referenceRows(await apiClient.get(url, { ...options, params, signal }));
const valueOf = (item, keys) => keys.map((key) => item?.[key]).find((value) => value != null);
const optionRows = (rows, idKeys, nameKeys) => rows.map((item) => ({ id: valueOf(item, idKeys), name: valueOf(item, nameKeys) })).filter((item) => item.id != null && item.name);
const programOptions = (rows, groupId) => {
  const seen = new Set();
  return rows.map((item) => {
    const programId = valueOf(item, ["programId", "ProgramId", "id", "Id"]);
    const name = valueOf(item, ["programName", "ProgramName", "name", "Name"]);
    if (!Number.isInteger(Number(programId)) || Number(programId) <= 0 || typeof name !== "string" || !name.trim()) throw new Error("Invalid response from /api/v1/groups/" + groupId + "/programs: programId or programName is missing or invalid.");
    if (seen.has(String(Number(programId)))) throw new Error("Invalid response from /api/v1/groups/" + groupId + "/programs: duplicate programId " + programId + ".");
    seen.add(String(Number(programId)));
    return { id: programId, name };
  });
};

export const syllabusApi = {
  lookups: (params, signal) => get(apiEndpoints.syllabus.lookups, params, signal),
  academicBase: async (params, signal) => {
    const { boardId, academicYearId } = params;
    const [levels, groups] = await Promise.all([
      referenceGet(apiEndpoints.boards.academicLevels, { boardId }, signal),
      referenceGet(apiEndpoints.masterGroups.list, { boardId, academicYearId }, signal),
    ]);
    return {
      academicLevels: optionRows(levels, ["academicLevelId", "AcademicLevelId", "id", "Id"], ["levelName", "LevelName", "academicLevelName", "AcademicLevelName", "name", "Name"]),
      groups: normalizeGroupOptions(groups.flatMap((row) => row?.groups ?? row?.Groups ?? row?.groupList ?? [row]), boardId).map((row) => ({ id: row.value, name: row.label })),
    };
  },
  academicMappings: async (params, signal) => {
    const { boardId, academicLevelId, groupId } = params;
    const [programs, subjects] = await Promise.all([
      groupId ? referenceGet(apiEndpoints.programs.byGroup(groupId), undefined, signal) : [],
      academicLevelId && groupId ? referenceGet(apiEndpoints.subjects.context, { boardId, academicLevelId, groupId }, signal) : [],
    ]);
    return {
      programs: programOptions(programs, groupId),
      subjects: optionRows(subjects.filter((row) => matchesSubjectContext(row, { boardId, academicLevelId, groupId })), ["subjectId", "SubjectId", "id", "Id"], ["subjectName", "SubjectName", "name", "Name"]),
    };
  },
  overview: (params, signal) => get(apiEndpoints.syllabus.overview, params, signal),
  list: (params, signal) => get(apiEndpoints.syllabus.list, params, signal),
  details: (id, signal) => get(apiEndpoints.syllabus.byId(id), undefined, signal),
  extractFromPdf: async (file) => {
    if (!file || !/\.pdf$/i.test(file.name || "") || file.type !== "application/pdf" || file.size > 10 * 1024 * 1024) throw new Error("Select a PDF file no larger than 10 MB.");
    const data = new FormData();
    data.append("file", file, file.name);
    return readResponse(await apiClient.post(apiEndpoints.syllabus.extractFromPdf, data, {
      ...mutation,
      timeout: 60000,
    }));
  },
  create: (payload) => post(apiEndpoints.syllabus.list, payload),
  update: (id, payload) => put(apiEndpoints.syllabus.byId(id), payload),
  publish: (id) => post(apiEndpoints.syllabus.publish(id), {}),
  changeStatus: (id, status) => patch(apiEndpoints.syllabus.status(id), { status }),
  duplicate: (id, payload = {}) => post(apiEndpoints.syllabus.duplicate(id), payload),
  delete: (id) => remove(apiEndpoints.syllabus.byId(id)),
  uploadPdf: async (id, file) => {
    if (!file || !/\.pdf$/i.test(file.name) || file.type !== "application/pdf" || file.size > 10 * 1024 * 1024) throw new Error("Select a PDF file no larger than 10 MB.");
    const data = new FormData();
    data.append("file", file);
    return readResponse(await apiClient.post(apiEndpoints.syllabus.pdf(id), data, {
      ...mutation,
      transformRequest: [(body, headers) => { delete headers["Content-Type"]; delete headers["content-type"]; return body; }],
    }));
  },
  downloadPdf: async (id, signal) => {
    try {
      const response = await apiClient.get(apiEndpoints.syllabus.pdf(id), { ...options, signal, responseType: "blob", headers: { Accept: "application/pdf" } });
      if (!(response.data instanceof Blob) || !response.data.size || !/^application\/pdf(?:\s*;|$)/i.test(response.headers?.["content-type"] || response.data.type)) throw new Error("The syllabus API did not return a PDF file.");
      return response.data;
    } catch (error) {
      if (error.response?.data instanceof Blob) {
        try { error.response.data = JSON.parse(await error.response.data.text()); } catch { /* Preserve the HTTP error. */ }
      }
      throw error;
    }
  },
  removePdf: (id) => remove(apiEndpoints.syllabus.pdf(id)),
  plans: (params, signal) => get(apiEndpoints.syllabus.plans, params, signal),
  plan: (id, signal) => get(apiEndpoints.syllabus.plan(id), undefined, signal),
  createPlan: (payload) => post(apiEndpoints.syllabus.plans, payload),
  updatePlan: (id, payload) => put(apiEndpoints.syllabus.plan(id), payload),
  deletePlan: (id) => remove(apiEndpoints.syllabus.plan(id)),
  progress: (params, signal) => get(apiEndpoints.syllabus.progress, params, signal),
  updateProgress: (id, payload) => put(apiEndpoints.syllabus.progressByPlan(id), payload),
};
