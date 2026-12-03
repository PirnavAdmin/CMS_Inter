import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithOxc } from "vite";

const source = await readFile(new URL("./SyllabusManagementPage.jsx", import.meta.url), "utf8");
const helpers = source.slice(source.indexOf("function Bar"), source.indexOf("function useLookups"));
const compiled = await transformWithOxc(helpers, "helpers.jsx", { jsx: { runtime: "classic" } });
const fakeIcon = () => null;
const sandbox = { React, BookOpen: fakeIcon, Layers: fakeIcon, CheckCircle: fakeIcon, Clock: fakeIcon, ListChecks: fakeIcon, AlertTriangle: fakeIcon };
vm.runInNewContext(compiled.code + "; globalThis.components = { Table, Cards, Bar };", sandbox);
const { Table, Cards, Bar } = sandbox.components;
test("table renders backend page without slicing it again", () => {
  const markup = renderToStaticMarkup(React.createElement(Table, { columns: [{ label: "Subject", key: "subjectName" }], result: { pageNumber: 2, totalPages: 3, items: [{ syllabusId: 9, subjectName: "Physics" }] }, page: 2, setPage() {} }));
  assert.match(markup, /Physics/);
  assert.match(markup, /Page 2 of 3/);
});
test("cards and progress bars render backend values", () => {
  const cards = renderToStaticMarkup(React.createElement(Cards, { items: [["Total Subjects", 18], ["Completed", 7]] }));
  const bar = renderToStaticMarkup(React.createElement(Bar, { value: 75 }));
  assert.match(cards, /18/); assert.match(cards, /7/); assert.match(bar, /75%/);
});
test("screen has scoped service calls and no browser demo persistence", () => {
  assert.doesNotMatch(source, /syllabusMockData|localStorage|Demo Mode|Reset Demo Data/);
  for (const name of ["lookups", "overview", "list", "plans", "progress", "details", "plan", "create", "update", "publish", "changeStatus", "duplicate", "delete", "uploadPdf", "downloadPdf", "removePdf", "createPlan", "updatePlan", "deletePlan", "updateProgress"]) assert.match(source, new RegExp("syllabusApi\\." + name + "\\b"));
  assert.match(source, /data\.plans/); assert.match(source, /result=\{data\.items\}/);
  assert.match(source, /sectionPageSize: 5/); assert.match(source, /delayedPageSize: 5/);
  assert.match(source, /facultyStaffId/); assert.match(source, /idKey="staffId"/);
});
test("API service sends scope, disables write retries, and preserves progress fields", async () => {
  const text = (await readFile(new URL("../../../api/syllabusApi.js", import.meta.url), "utf8")).replace(/^import .*;\r?\n/gm, "").replace("export const syllabusApi", "const syllabusApi");
  const calls = [];
  const client = Object.fromEntries(["get", "post", "put", "patch", "delete"].map((method) => [method, async (...args) => { calls.push({ method, args }); return { data: { success: true, data: { ok: true } } }; }]));
  const endpoints = { syllabus: { list: "/api/v1/syllabus", lookups: "/api/v1/syllabus/lookups", progressByPlan: (id) => "/api/v1/syllabus/progress/" + id } };
  const api = vm.runInNewContext(text + "; syllabusApi", { apiClient: client, apiEndpoints: endpoints });
  const scope = { campusId: 11, boardId: 21, academicYearId: 31 };
  await api.lookups(scope); await api.create(scope);
  const payload = { completedTopicIds: [101], chapterCompleted: false, actualPeriods: null, actualCompletionDate: null, teachingRemarks: "" };
  await api.updateProgress(71, payload);
  assert.equal(calls[0].args[1].params, scope); assert.equal(calls[0].args[1].requireRealBackend, true);
  assert.equal(calls[1].args[2].skipNetworkRetry, true);
  assert.equal(calls[2].args[0], "/api/v1/syllabus/progress/71"); assert.equal(calls[2].args[1], payload);
});
test("API failures preserve the backend error message", async () => {
  const text = (await readFile(new URL("../../../api/syllabusApi.js", import.meta.url), "utf8")).replace(/^import .*;\r?\n/gm, "").replace("export const syllabusApi", "const syllabusApi");
  const client = { get: async () => ({ data: { success: false, message: "Access denied" } }) };
  const api = vm.runInNewContext(text + "; syllabusApi", { apiClient: client, apiEndpoints: { syllabus: { overview: "/overview" } } });
  await assert.rejects(api.overview({ campusId: 1 }), /Access denied/);
});

test("list effect ignores cancelled and superseded responses and keeps successful data on refresh", async () => {
  const start = source.indexOf("  useEffect(() => {\n    const controller = new AbortController(); const sequence");
  const end = source.indexOf("\n  const run =", start);
  assert.ok(start >= 0 && end > start);
  const effect = source.slice(start, end);
  assert.doesNotMatch(effect, /\[scope,/);
  const pending = [];
  const state = { loaded: null, error: "", loading: false, cleanup: null };
  const context = {
    AbortController, tab: "setup", revision: 0, request: { current: 0 },
    requestQuery: JSON.stringify({ campusId: 1, boardId: 1, academicYearId: 23, pageNumber: 1, pageSize: 5 }),
    setPage() {}, message: (error) => error.message,
    setLoading: (value) => { state.loading = value; },
    setLoadError: (value) => { state.error = value; },
    setLoaded: (value) => { state.loaded = value; },
    useEffect: (callback) => { state.cleanup = callback(); },
    syllabusApi: { list: (params, signal) => new Promise((resolve, reject) => pending.push({ params, signal, resolve, reject })) },
  };
  context.dataKey = "setup:" + context.requestQuery;
  const startEffect = () => vm.runInNewContext(effect, context);
  const flush = () => new Promise((resolve) => setImmediate(resolve));

  startEffect();
  state.cleanup();
  assert.equal(pending[0].signal.aborted, true);
  startEffect();
  pending[1].resolve({ items: [{ syllabusId: 8, title: "Current" }], totalPages: 1 });
  await flush();
  assert.equal(state.loaded.value.items[0].title, "Current");
  pending[0].resolve({ items: [{ syllabusId: 9, title: "Stale" }], totalPages: 1 });
  await flush();
  assert.equal(state.loaded.value.items[0].title, "Current");

  state.cleanup();
  startEffect();
  assert.equal(state.loaded.value.items[0].title, "Current");
  pending[2].reject({ code: "ERR_CANCELED", message: "canceled" });
  await flush();
  assert.equal(state.error, "");
  assert.equal(state.loaded.value.items[0].title, "Current");

  state.cleanup();
  startEffect();
  pending[3].reject(new Error("Proxy unavailable"));
  await flush();
  assert.equal(state.error, "Proxy unavailable");
  assert.equal(state.loaded.value.items[0].title, "Current");
  assert.equal(JSON.stringify(pending[3].params), context.requestQuery);
});

test("list service unwraps the success envelope once and preserves the paginated response", async () => {
  const text = (await readFile(new URL("../../../api/syllabusApi.js", import.meta.url), "utf8")).replace(/^import .*;\r?\n/gm, "").replace("export const syllabusApi", "const syllabusApi");
  const result = { items: [{ syllabusId: 12, subjectName: "Physics" }], totalPages: 2, pageNumber: 1, pageSize: 5 };
  const client = { get: async () => ({ data: { success: true, data: result } }) };
  const api = vm.runInNewContext(text + "; syllabusApi", { apiClient: client, apiEndpoints: { syllabus: { list: "/api/v1/syllabus" } } });
  assert.equal(await api.list({ campusId: 1 }), result);
});

test("academic and faculty lookup options show contract names and IDs", async () => {
  const snippet = source.slice(source.indexOf("const fields ="), source.indexOf("const planColumns ="));
  const output = await transformWithOxc(snippet, "lookups.jsx", { jsx: { runtime: "classic" } });
  const context = { React, BookOpen: fakeIcon, Layers: fakeIcon, CheckCircle: fakeIcon, Clock: fakeIcon, ListChecks: fakeIcon, AlertTriangle: fakeIcon };
  vm.runInNewContext(output.code + "; globalThis.helpers = { Filters, validateLookups, blank };", context);
  const { Filters, validateLookups, blank } = context.helpers;
  const response = { academicLevels: [{ id: 1, name: "First Year" }], groups: [{ id: 37, name: "CEC" }], programs: [{ id: 2, name: "CA Foundation" }], subjects: [{ id: 11, name: "Economics" }], sections: [{ id: 30, name: "Section A" }], faculty: [{ staffId: 7, fullName: "Teacher", isAllocatedToSubject: true }], publishedSyllabi: [{ syllabusId: 9, title: "Syllabus", chapters: [{ chapterId: 4, chapterName: "Unit 1" }] }] };
  const lookup = validateLookups(response);
  assert.equal(lookup.error, "");
  const markup = renderToStaticMarkup(React.createElement(Filters, { values: blank(), setValues() {}, lookup: lookup.data, plan: true, filter: true }));
  for (const value of ["First Year", "CEC", "CA Foundation", "Economics", "Section A", "Teacher"]) assert.ok(markup.includes(value), value);
  for (const value of ['value="1"', 'value="37"', 'value="2"', 'value="11"', 'value="30"', 'value="7"']) assert.ok(markup.includes(value), value);

  let values = { ...blank(), academicLevelId: "1", groupId: "37", programId: "2", subjectId: "11", sectionId: "30", facultyStaffId: "7", syllabusId: "9", chapterId: "4" };
  const tree = Filters({ values, setValues: (updater) => { values = updater(values); }, lookup: lookup.data, plan: true, filter: true });
  const selects = tree.props.children[0];
  selects[1].props.onChange("38");
  assert.equal(values.academicLevelId, "1");
  assert.equal(values.groupId, "38");
  for (const key of ["programId", "subjectId", "sectionId", "facultyStaffId", "syllabusId", "chapterId"]) assert.equal(values[key], "", key);

  const invalid = validateLookups({ groups: [{ id: 37, name: "CEC" }, { id: 37, name: "Duplicate" }, { id: 38 }, { name: "Missing ID" }] });
  assert.equal(invalid.data.groups.length, 1);
  assert.match(invalid.error, /groups has duplicate id 37/);
  assert.match(invalid.error, /missing or invalid id or name/);
});

test("lookup requests use cascading IDs and ignore stale or cancelled responses", async () => {
  const snippet = source.slice(source.indexOf("const fields ="), source.indexOf("const planColumns ="));
  const output = await transformWithOxc(snippet, "lookups.jsx", { jsx: { runtime: "classic" } });
  const pending = [];
  let stored;
  let cleanup;
  const context = {
    React, AbortController,
    useState: (initial) => [stored ?? initial, (update) => { stored = typeof update === "function" ? update(stored) : update; }],
    useEffect: (fn) => { cleanup = fn(); },
    syllabusApi: { lookups: (params, signal) => new Promise((resolve, reject) => pending.push({ params, signal, resolve, reject })) },
  };
  vm.runInNewContext(output.code + "; globalThis.lookupHook = useLookups;", context);
  const scope = { campusId: 1, boardId: 2, academicYearId: 23 };
  context.lookupHook(scope, { academicLevelId: "3", groupId: "37", programId: "", subjectId: "invalid" }, 0);
  assert.equal(JSON.stringify(pending[0].params), JSON.stringify({ ...scope, academicLevelId: 3, groupId: 37 }));
  cleanup();
  assert.equal(pending[0].signal.aborted, true);
  context.lookupHook(scope, { academicLevelId: "3", groupId: "38" }, 0);
  pending[1].resolve({ groups: [{ id: 38, name: "Current" }] });
  await new Promise((resolve) => setImmediate(resolve));
  pending[0].resolve({ groups: [{ id: 37, name: "Stale" }] });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(stored.data.groups[0].name, "Current");
  cleanup();
  context.lookupHook(scope, { academicLevelId: "3", groupId: "38" }, 1);
  pending[2].reject({ code: "ERR_CANCELED", message: "canceled" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(stored.data.groups[0].name, "Current");
  assert.equal(stored.error, "");
});
