import apiClient from "./apiClient.js";
import { apiEndpoints } from "./apiEndpoints.js";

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

export const syllabusApi = {
  lookups: (params, signal) => get(apiEndpoints.syllabus.lookups, params, signal),
  overview: (params, signal) => get(apiEndpoints.syllabus.overview, params, signal),
  list: (params, signal) => get(apiEndpoints.syllabus.list, params, signal),
  details: (id, signal) => get(apiEndpoints.syllabus.byId(id), undefined, signal),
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
