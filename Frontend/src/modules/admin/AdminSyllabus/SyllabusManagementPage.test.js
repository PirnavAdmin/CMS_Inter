import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithOxc } from "vite";

const source = await readFile(new URL("./SyllabusManagementPage.jsx", import.meta.url), "utf8");
const styles = await readFile(new URL("./SyllabusManagementPage.css", import.meta.url), "utf8");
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
  assert.match(source, /const addFormChapter = \(\) => \{ const index = form\.chapters\.length; setForm\(\(old\) => \(\{ \.\.\.old, chapters: \[\.\.\.old\.chapters, newChapter\(\)\] \}\)\); setExpandedChapter\(index\)/);
  assert.match(source, /topics: \[\.\.\.chapter\.topics, \{ topicId: null, topicName: "", description: "" \}\]/);
});
test("PDF selection validates type and the documented 10 MB limit", async () => {
  const snippet = source.slice(source.indexOf("export const SYLLABUS_PDF_MAX_BYTES"), source.indexOf("function Workspace")).replace(/^export /gm, "");
  const output = await transformWithOxc(snippet, "pdf-workflow.js");
  const context = {};
  vm.runInNewContext(output.code + "; globalThis.helpers = { SYLLABUS_PDF_MAX_BYTES, validateSyllabusPdf, formatSyllabusFileSize, withSelectedSyllabusPdf, withoutSelectedSyllabusPdf };", context);
  const { SYLLABUS_PDF_MAX_BYTES, validateSyllabusPdf, formatSyllabusFileSize, withSelectedSyllabusPdf, withoutSelectedSyllabusPdf } = context.helpers;
  const firstFile = { name: "course.pdf", type: "application/pdf", size: 100 };
  const replacement = { name: "replacement.pdf", type: "application/pdf", size: 200 };
  assert.equal(validateSyllabusPdf(firstFile), "");
  assert.match(validateSyllabusPdf({ name: "course.txt", type: "text/plain", size: 100 }), /Unsupported file/);
  assert.match(validateSyllabusPdf({ name: "large.pdf", type: "application/pdf", size: SYLLABUS_PDF_MAX_BYTES + 1 }), /10 MB/);
  assert.equal(formatSyllabusFileSize(2 * 1024 * 1024), "2.00 MB");
  assert.equal(formatSyllabusFileSize(0), "0 B");
  const selected = withSelectedSyllabusPdf({ hasPdf: true, pdf: firstFile, removePdf: true }, replacement);
  assert.equal(selected.pdf.name, "replacement.pdf");
  assert.equal(selected.removePdf, false);
  assert.equal(withoutSelectedSyllabusPdf(selected).hasPdf, true);
  assert.equal(withoutSelectedSyllabusPdf({ hasPdf: true, pdf: null }).removePdf, true);
  assert.equal(withoutSelectedSyllabusPdf({ hasPdf: false, pdf: firstFile }).removePdf, false);
  const singlePdfForm = withSelectedSyllabusPdf({ pdf: null }, firstFile);
  assert.equal(singlePdfForm.pdf, firstFile);
  assert.equal(source.includes("Extract Chapters & Topics"), true);
  assert.equal(source.includes("Retry extraction"), true);
  assert.equal(source.includes("Any selected PDF is attached when you save the syllabus."), true);
  assert.equal(source.includes("enter chapters and topics manually"), true);
  assert.equal(source.includes("/syllabus-format-sample.pdf"), true);
  assert.equal(source.includes("View Sample PDF"), true);
  assert.doesNotMatch(source, /Syllabus PDF \(Optional\)/);
  assert.match(source, /className="cms-btn cms-btn-outline" disabled=\{!form\.pdf/);
  assert.match(source, /className="cms-syllabus-dropzone" onClick=\{\(event\) => \{ if \(event\.target\.closest\("a, button"\)\) return;/);
  assert.match(source, /ref=\{pdfInputRef\} className="cms-syllabus-file-input" type="file"/);
  const syllabusEditorStart = source.indexOf("if (editorMode) return");
  const syllabusEditorEnd = source.indexOf("return <>", syllabusEditorStart);
  assert.doesNotMatch(source.slice(syllabusEditorStart, syllabusEditorEnd), /<h1>/);
  assert.doesNotMatch(source, /extractionPdf|selectOfficialPdf|Official Syllabus PDF/);
  assert.equal((source.match(/type="file"/g) || []).length, 1);
  assert.equal(source.includes("Confirm &amp; Use Extracted Content"), true);
  assert.match(source, /syllabusApi\.extractFromPdf\(file\)/);
});
test("syllabus PDF actions have persistent outlines and aligned section heading", () => {
  assert.match(source, /className="cms-btn cms-btn-outline" disabled=\{!form\.pdf/);
  assert.match(source, /className="cms-btn cms-btn-outline cms-syllabus-sample-link"/);
  assert.match(styles, /\.cms-syllabus-import-section \.cms-btn-outline\s*\{[^}]*border-color:\s*var\(--cms-primary-border, var\(--cms-border\)\)/);
  assert.match(styles, /\.cms-syllabus-section-title\s*\{[^}]*align-items:\s*center/);
  assert.match(styles, /\.cms-syllabus-section-title > svg\s*\{\s*flex:\s*0 0 21px; width:\s*21px; height:\s*21px/);
});
test("Add and Edit use the dedicated full-page route and chapter-first editor", () => {
  assert.match(source, /next\.set\("syllabusMode", "add"\)/);
  assert.match(source, /next\.set\("syllabusMode", "edit"\)/);
  assert.match(source, /syllabusApi\.details\(editorId, controller\.signal\)/);
  assert.match(source, /className="cms-syllabus-editor"/);
  assert.match(source, /const \[expandedChapter, setExpandedChapter\] = useState\(null\)/);
  assert.match(source, /aria-expanded=\{expanded\}/);
  assert.match(source, /if \(editorMode\) return/);
  assert.doesNotMatch(source, /\{form && <Modal title=/);
  assert.match(source, /setExpandedChapter\(index\); setTimeout\(\(\) => document\.getElementById\(`syllabus-chapter-name-/);
  assert.match(source, /document\.getElementById\(`syllabus-topic-name-/);
  assert.match(source, /Replace Existing Chapters/);
  assert.match(source, /Append Extracted Chapters/);
  assert.match(source, /form\.pdf/);
  assert.match(source, /selectPdf/);
  assert.match(source, /description: c\.description \|\| ""/);
  assert.match(source, /description: t\.description \|\| ""/);
});
test("Teaching Plan create and edit use a full-page form instead of a modal", () => {
  assert.match(source, /if \(planForm\) return <div className="cms-syllabus-editor cms-syllabus-plan-editor">/);
  assert.match(source, /Add Teaching Plan/);
  assert.match(source, /Edit Teaching Plan/);
  assert.match(source, /Create a teaching plan for all \{selectedSyllabus\.chapters\.length\} chapters/);
  assert.match(source, /className="cms-syllabus-save-bar"[\s\S]*Save Plan/);
  assert.doesNotMatch(source, /<Modal title="Teaching Plan"/);
});
test("extraction review supports title edits, add/delete, ordering, and existing chapter-topic mapping", async () => {
  const snippet = source.slice(source.indexOf("export const SYLLABUS_PDF_MAX_BYTES"), source.indexOf("function Workspace")).replace(/^export /gm, "");
  const output = await transformWithOxc(snippet, "pdf-review.js");
  const context = {};
  vm.runInNewContext(output.code + "; globalThis.helpers = { normalizeExtractedSyllabus, isValidExtractedTopicName, updateSyllabusReviewChapter, updateSyllabusReviewTopic, addSyllabusReviewChapter, addSyllabusReviewTopic, removeSyllabusReviewChapter, removeSyllabusReviewTopic, moveSyllabusItem, applySyllabusReview, appendExtractedSyllabus, hasSyllabusDraftContent, extractionModeLabel };", context);
  const h = context.helpers;
  let chapters = h.normalizeExtractedSyllabus({ chapters: [{ chapterName: "Unit A", description: "Unit detail", estimatedPeriods: 6, sequenceNo: 3, topics: [{ topicName: "Topic A", description: "Topic detail", sequenceNo: 2 }, { topicName: "Topic B" }] }] }).chapters;
  chapters = h.updateSyllabusReviewChapter(chapters, 0, (chapter) => ({ ...chapter, chapterName: "Renamed Unit" }));
  chapters = h.updateSyllabusReviewTopic(chapters, 0, 0, (topic) => ({ ...topic, topicName: "Renamed Topic" }));
  chapters = h.addSyllabusReviewTopic(chapters, 0);
  chapters = h.updateSyllabusReviewTopic(chapters, 0, 2, (topic) => ({ ...topic, topicName: "Added Topic" }));
  chapters = h.moveSyllabusItem(chapters[0].topics, 2, 0).map((topic) => topic);
  assert.deepEqual(Array.from(chapters, (topic) => topic.topicName), ["Added Topic", "Renamed Topic", "Topic B"]);
  let reviewed = h.normalizeExtractedSyllabus({ chapters: [{ chapterName: "Unit A", estimatedPeriods: 4, description: "Keep me", sequenceNo: 1, topics: [{ topicName: "One", description: "Topic detail", sequenceNo: 1 }] }, { chapterName: "Unit B", topics: [] }] }).chapters;
  const mappedExtraction = h.applySyllabusReview(reviewed);
  assert.equal(mappedExtraction[0].estimatedPeriods, 4);
  assert.equal(mappedExtraction[0].description, "Keep me");
  assert.equal(mappedExtraction[0].topics[0].description, "Topic detail");
  reviewed = h.addSyllabusReviewChapter(reviewed);
  reviewed = h.updateSyllabusReviewChapter(reviewed, 2, (chapter) => ({ ...chapter, chapterName: "Unit C" }));
  reviewed = h.removeSyllabusReviewTopic(reviewed, 0, 0);
  reviewed = h.removeSyllabusReviewChapter(reviewed, 1);
  reviewed = h.moveSyllabusItem(reviewed, 1, 0);
  const formChapters = h.applySyllabusReview(reviewed);
  assert.deepEqual(Array.from(formChapters, (chapter) => chapter.chapterName), ["Unit C", "Unit A"]);
  assert.equal(formChapters[1].topics.length, 0);
  assert.equal(formChapters[1].chapterId, null);
  assert.equal(formChapters[1].estimatedPeriods, 4);
  assert.equal(formChapters[1].description, "Keep me");
  assert.equal(formChapters[1].sequenceNo, 1);
  assert.throws(() => h.normalizeExtractedSyllabus({ chapters: [{ chapterName: "Unit", topics: "invalid" }] }), /invalid chapter or topic structure/);
  assert.throws(() => h.normalizeExtractedSyllabus({ chapters: [] }), /no chapters/);
  const appended = h.appendExtractedSyllabus([{ chapterName: "Current", sequenceNo: 4, topics: [] }], reviewed);
  assert.deepEqual(Array.from(appended, (chapter) => chapter.sequenceNo), [4, 5, 6]);
  assert.equal(h.hasSyllabusDraftContent([{ chapterName: "", topics: [] }]), false);
  assert.equal(h.hasSyllabusDraftContent([{ chapterName: "Current", topics: [] }]), true);
  assert.equal(h.extractionModeLabel("Ocr"), "Extracted via OCR");
});
test("normalization filters PDF metadata and table noise while retaining valid final and numbered topics", async () => {
  const snippet = source.slice(source.indexOf("export const SYLLABUS_PDF_MAX_BYTES"), source.indexOf("function Workspace")).replace(/^export /gm, "");
  const output = await transformWithOxc(snippet, "pdf-topic-validation.js");
  const context = {};
  vm.runInNewContext(output.code + "; globalThis.normalize = normalizeExtractedSyllabus;", context);
  const extracted = context.normalize({ chapters: [{
    chapterName: "Units and Measurements", estimatedPeriods: 6, sequenceNo: 1,
    topics: [
      { topicName: "Estimated periods: 6" }, { topicName: "Topic No." }, { topicName: "Topic Title" },
      { topicName: "1" }, { topicName: "2." }, { topicName: "Page 1 of 2" }, { topicName: "continued on next page" },
      { topicName: "1 Physical quantities and units", sequenceNo: 4 }, { topicName: "2 SI system of units" },
      { topicName: "Accuracy and precision" }, { topicName: "Significant figures" },
      { topicName: "Dimensional analysis", sequenceNo: 9 }, { topicName: "Topic 2: Applications of Functions" },
      { topicName: "2D transformations" }, { topicName: "All rights reserved" }, { topicName: " Topic Title " },
    ],
  }] });
  assert.equal(extracted.chapters[0].estimatedPeriods, 6);
  assert.deepEqual(Array.from(extracted.chapters[0].topics, (topic) => topic.topicName), [
    "Physical quantities and units", "SI system of units", "Accuracy and precision", "Significant figures",
    "Dimensional analysis", "Topic 2: Applications of Functions", "2D transformations",
  ]);
  assert.equal(extracted.chapters[0].topics[4].sequenceNo, 9);
});
test("extracted chapter periods are preserved and bulk plan payloads carry each chapter's own periods", async () => {
  const snippet = source.slice(source.indexOf("export function buildTeachingPlanPayloads"), source.indexOf("export function isValidExtractedTopicName")).replace(/^export /gm, "");
  const output = await transformWithOxc(snippet, "bulk-plan-payloads.js");
  const context = { id: (value) => Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null };
  vm.runInNewContext(output.code + "; globalThis.build = buildTeachingPlanPayloads;", context);
  const payloads = context.build({ allChapters: true, syllabusId: "7", sectionId: "8", facultyStaffId: "9", plannedStartDate: "2026-12-01", plannedCompletionDate: "2027-01-01", chapterPeriods: { 11: "6" } }, [
    { chapterId: 11, estimatedPeriods: 5 }, { chapterId: 12, EstimatedPeriods: 8 },
  ]);
  assert.deepEqual(Array.from(payloads, (payload) => payload.estimatedPeriods), [6, 8]);
  assert.deepEqual(Array.from(payloads, (payload) => payload.chapterId), [11, 12]);
  assert.equal(payloads[0].sectionId, 8);
  assert.equal(source.includes("Create a teaching plan for all"), true);
});
test("extraction state shows loading, success, error and retry transitions with mocked services", async () => {
  const snippet = source.slice(source.indexOf("export const SYLLABUS_PDF_MAX_BYTES"), source.indexOf("function Workspace")).replace(/^export /gm, "");
  const output = await transformWithOxc(snippet, "pdf-state.js");
  const context = { message: (error) => error?.message || "Something went wrong" };
  vm.runInNewContext(output.code + "; globalThis.run = runSyllabusExtraction;", context);
  const states = [];
  const setState = (state) => states.push(state);
  const file = { name: "unit.pdf" };
  let result = await context.run(file, async (received) => {
    assert.equal(received, file);
    return { extractionMode: "Text", chapters: [{ chapterName: "Unit A", topics: [{ topicName: "Topic A" }] }] };
  }, setState);
  assert.deepEqual(states.map((state) => state.status), ["loading", "success"]);
  assert.equal(result.chapters[0].topics[0].topicName, "Topic A");
  assert.equal(states.at(-1).extractionMode, "Text");
  states.length = 0;
  result = await context.run(file, async () => { throw new Error("Extraction unavailable"); }, setState);
  assert.equal(result, null);
  assert.deepEqual(states.map((state) => state.status), ["loading", "error"]);
  assert.match(states.at(-1).error, /Extraction unavailable/);
  states.length = 0;
  await context.run(file, async () => ({ extractionMode: "Ocr", pageCount: 3, warnings: ["Verify OCR"], chapters: [{ chapterName: "Retry result", topics: [{ topicName: "Recognized topic" }] }] }), setState);
  assert.equal(states.at(-1).chapters[0].chapterName, "Retry result");
  assert.equal(states.at(-1).pageCount, 3);
  assert.equal(states.at(-1).warnings[0], "Verify OCR");
  const existingDraft = [{ chapterName: "Do not overwrite", topics: [{ topicName: "Keep" }] }];
  states.length = 0;
  await context.run(file, async () => { const err = new Error("Encrypted PDF"); err.response = { status: 400, data: { message: "Encrypted PDF cannot be read." } }; throw err; }, setState);
  assert.equal(states.at(-1).error, "Encrypted PDF cannot be read.");
  assert.equal(existingDraft[0].chapterName, "Do not overwrite");
});
test("confirmed extraction API sends PDF FormData with timeout and write retries disabled", async () => {
  const text = (await readFile(new URL("../../../api/syllabusApi.js", import.meta.url), "utf8")).replace(/^import .*;\r?\n/gm, "").replace("export const syllabusApi", "const syllabusApi");
  const calls = [];
  const client = { post: async (...args) => {
    calls.push(args);
    return { data: { success: true, data: { extractionMode: "Text", chapters: [{ chapterName: "Unit", topics: [] }] } } };
  } };
  const api = vm.runInNewContext(text + "; syllabusApi", { apiClient: client, apiEndpoints: { syllabus: { extractFromPdf: "/api/v1/syllabus/extract-from-pdf" } }, FormData, Blob });
  const file = new Blob(["pdf"], { type: "application/pdf" });
  Object.defineProperty(file, "name", { value: "unit.pdf" });
  const response = await api.extractFromPdf(file);
  assert.equal(calls[0][0], "/api/v1/syllabus/extract-from-pdf");
  assert.equal(calls[0][1].get("file").name, "unit.pdf");
  assert.equal(calls[0][2].timeout, 60000);
  assert.equal(calls[0][2].skipNetworkRetry, true);
  assert.equal(calls[0][2].headers, undefined);
  assert.equal(response.extractionMode, "Text");
  assert.ok((await readFile(new URL("../../../api/apiEndpoints.js", import.meta.url), "utf8")).includes('extractFromPdf: "/api/v1/syllabus/extract-from-pdf"'));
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
  const requestParamsIndex = source.indexOf("const requestParams = JSON.parse(requestQuery)");
  const start = source.lastIndexOf("useEffect(() => {", requestParamsIndex);
  const end = source.indexOf("\n  const run =", start);
  assert.ok(start >= 0 && end > start);
  const effect = source.slice(start, end);
  assert.doesNotMatch(effect, /\[scope,/);
  const pending = [];
  const state = { loaded: null, error: "", loading: false, cleanup: null };
  const context = {
    AbortController, tab: "setup", editorMode: false, revision: 0, request: { current: 0 },
    requestQuery: JSON.stringify({ campusId: 1, boardId: 1, academicYearId: 23, pageNumber: 1, pageSize: 5 }),
    scopeKey: JSON.stringify({ campusId: 1, boardId: 1, academicYearId: 23 }),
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
  for (const value of ["First Year", "CEC", "CA Foundation"]) assert.ok(markup.includes(value), value);
  for (const value of ["Economics", "Section A", "Teacher"]) assert.equal(markup.includes(value), false, value);
  for (const value of ['value="1"', 'value="37"', 'value="2"']) assert.ok(markup.includes(value), value);
  for (const value of ['value="11"', 'value="30"', 'value="7"']) assert.equal(markup.includes(value), false, value);
  const modalMarkup = renderToStaticMarkup(React.createElement(Filters, { values: blank(), setValues() {}, lookup: lookup.data, plan: true, filter: false }));
  for (const value of ["Economics", "Section A", "Teacher"]) assert.ok(modalMarkup.includes(value), value);

  let values = { ...blank(), academicLevelId: "1", groupId: "37", programId: "2", subjectId: "11", sectionId: "30", facultyStaffId: "7", syllabusId: "9", chapterId: "4" };
  const tree = Filters({ values, setValues: (updater) => { values = updater(values); }, lookup: lookup.data, plan: true, filter: true });
  const selects = tree.props.children[0];
  selects[1].props.onChange("38");
  assert.equal(values.academicLevelId, "1");
  assert.equal(values.groupId, "38");
  assert.equal(values.programId, "", "changing the group clears its dependent program immediately");

  const invalid = validateLookups({ groups: [{ id: 37, name: "CEC" }, { id: 37, name: "Duplicate" }, { id: 38 }, { name: "Missing ID" }] });
  assert.equal(invalid.data.groups.length, 1);
  assert.match(invalid.error, /groups has duplicate id 37/);
  assert.match(invalid.error, /missing or invalid id or name/);
});

test("lookup requests keep board-level names while cancelling stale dependent requests", async () => {
  const snippet = source.slice(source.indexOf("const fields ="), source.indexOf("const planColumns ="));
  const output = await transformWithOxc(snippet, "lookups.jsx", { jsx: { runtime: "classic" } });
  const pending = [];
  const states = []; const effects = []; let stateIndex = 0; let effectIndex = 0;
  const context = {
    React, AbortController,
    useState: (initial) => { const index = stateIndex++; if (!(index in states)) states[index] = initial; return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }]; },
    useEffect: (fn, deps) => { const index = effectIndex++; const previous = effects[index]; if (!previous || deps.some((value, i) => value !== previous.deps[i])) { previous?.cleanup?.(); effects[index] = { deps, cleanup: fn() }; } },
    syllabusApi: {
      academicBase: async () => ({ academicLevels: [{ id: 3, name: "First Year" }, { id: 4, name: "Second Year" }], groups: [{ id: 37, name: "Group" }] }),
      academicMappings: async () => ({ programs: [], subjects: [] }),
      lookups: (params, signal) => new Promise((resolve) => pending.push({ params, signal, resolve })),
    },
  };
  vm.runInNewContext(output.code + "; globalThis.lookupHook = useLookups;", context);
  const scope = { campusId: 1, boardId: 2, academicYearId: 23 };
  const render = (values) => { stateIndex = 0; effectIndex = 0; return context.lookupHook(scope, values, 0); };
  const first = { academicLevelId: "3" };
  render(first);
  pending[0].resolve({});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(render(first).data.academicLevels[1].name, "Second Year");
  const second = { academicLevelId: "4" };
  assert.equal(render(second).data.academicLevels[1].name, "Second Year");
  assert.equal(pending[1].params.academicLevelId, 4);
  render({ academicLevelId: "3" });
  assert.equal(pending[1].signal.aborted, true);
  pending[1].resolve({ groups: [{ id: 99, name: "Stale" }] });
  pending[2].resolve({});
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(render(first).data.groups[0].name, "Group");
});
test("academic mappings use board, level, group and subject context endpoints", async () => {
  const text = (await readFile(new URL("../../../api/syllabusApi.js", import.meta.url), "utf8")).replace(/^import .*;\r?\n/gm, "").replace("export const syllabusApi", "const syllabusApi");
  const master = await readFile(new URL("../../../data/subjectMasterData.js", import.meta.url), "utf8");
  const helpersSource = master.slice(master.indexOf("const readField ="), master.indexOf("export const normalizeGroupName")) + master.slice(master.indexOf("export const normalizeGroupOptions"));
  const helpers = vm.runInNewContext(helpersSource.replaceAll("export const", "const") + "; ({ normalizeGroupOptions, matchesSubjectContext })");
  const calls = [];
  const client = { get: async (url, config) => {
    calls.push({ url, params: config.params });
    const records = {
      "/levels": [{ academicLevelId: 4, levelName: "Year one" }],
      "/groups": [{ groupId: 37, groupName: "CEC", boardId: 2, academicLevelId: 4 }],
      "/groups/37/programs": [{ programId: 8, programName: "Program" }],
      "/subjects/context": [{ subjectId: 11, subjectName: "Subject", boardId: 2, groupId: 37, academicLevelId: 4 }],
    };
    return { data: records[url] };
  } };
  const endpoints = { boards: { academicLevels: "/levels" }, masterGroups: { list: "/groups" }, programs: { byGroup: (id) => "/groups/" + id + "/programs" }, subjects: { context: "/subjects/context" } };
  const api = vm.runInNewContext(text + "; syllabusApi", { apiClient: client, apiEndpoints: endpoints, normalizeGroupOptions: helpers.normalizeGroupOptions, matchesSubjectContext: helpers.matchesSubjectContext });
  const base = await api.academicBase({ boardId: 2, academicYearId: 23 });
  const result = await api.academicMappings({ boardId: 2, academicYearId: 23, academicLevelId: 4, groupId: 37 });
  assert.equal(base.academicLevels[0].id, 4);
  assert.equal(base.groups[0].id, "37");
  assert.equal(result.programs[0].id, 8);
  assert.equal(result.subjects[0].id, 11);
  assert.equal(calls.find((entry) => entry.url === "/levels").params.boardId, 2);
  assert.equal(calls.find((entry) => entry.url === "/groups").params.boardId, 2);
  assert.equal(calls.find((entry) => entry.url === "/subjects/context").params.groupId, 37);
});

test("lookup results are restricted to authoritative mappings and matching published syllabi", async () => {
  const snippet = source.slice(source.indexOf("const fields ="), source.indexOf("const planColumns ="));
  const output = await transformWithOxc(snippet, "lookups.jsx", { jsx: { runtime: "classic" } });
  const context = { React };
  vm.runInNewContext(output.code + "; globalThis.apply = applyAcademicMappings;", context);
  const params = { academicLevelId: 4, groupId: 37, programId: 8, subjectId: 11, sectionId: 30 };
  const result = context.apply({
    academicLevels: [{ id: 4 }, { id: 5 }], groups: [{ id: 37 }, { id: 38 }], programs: [{ id: 8 }, { id: 9 }], subjects: [{ id: 11 }, { id: 12 }], sections: [{ id: 30 }], faculty: [{ staffId: 2 }],
    publishedSyllabi: [{ syllabusId: 1, ...params }, { syllabusId: 2, ...params, groupId: 38 }],
  }, { academicLevels: [{ id: 4 }], groups: [{ id: 37 }], programs: [{ id: 8 }], subjects: [{ id: 11 }] }, params);
  assert.equal(result.academicLevels.length, 1);
  assert.equal(result.groups.length, 1);
  assert.equal(result.programs.length, 1);
  assert.equal(result.subjects.length, 1);
  assert.equal(result.publishedSyllabi.length, 1);
  assert.equal(result.publishedSyllabi[0].syllabusId, 1);
});

test("both levels use configured groups and subjects without requiring syllabus records", async () => {
  const snippet = source.slice(source.indexOf("const fields ="), source.indexOf("const planColumns ="));
  const output = await transformWithOxc(snippet, "lookups.jsx", { jsx: { runtime: "classic" } });
  const context = { React, useEffect: (fn) => fn() };
  vm.runInNewContext(output.code + "; globalThis.helpers = { applyAcademicMappings, useReconcileSelections };", context);
  const groups = [{ id: 37, name: "Group A" }, { id: 38, name: "Group B" }];
  const mappings = { academicLevels: [{ id: 1, name: "First Year" }, { id: 2, name: "Second Year" }], groups, programs: [{ id: 8, name: "Program" }], subjects: [{ id: 11, name: "Subject" }] };
  for (const level of [1, 2]) {
    const result = context.helpers.applyAcademicMappings({ groups: [], subjects: [], publishedSyllabi: [] }, mappings, { academicLevelId: level, groupId: 37, programId: 8 });
    assert.equal(result.groups.length, 2);
    assert.equal(result.subjects[0].id, 11);
    let values = { academicLevelId: String(level), groupId: "37", programId: "8", subjectId: "11" };
    context.helpers.useReconcileSelections(values, (fn) => { values = fn(values); }, { ready: true, error: "", data: result }, false, true);
    assert.equal(values.groupId, "37");
    assert.equal(values.programId, "8");
    assert.equal(values.subjectId, "11");
    values = { ...values, programId: "99" };
    context.helpers.useReconcileSelections(values, (fn) => { values = fn(values); }, { ready: true, error: "", data: result }, false, true);
    assert.equal(values.programId, "");
    assert.equal(values.subjectId, "");
  }
});

test("switching groups uses only the latest mapped programs without synthetic options", async () => {
  const snippet = source.slice(source.indexOf("const fields ="), source.indexOf("const planColumns ="));
  const output = await transformWithOxc(snippet, "lookups.jsx", { jsx: { runtime: "classic" } });
  const states = []; const effects = []; const requests = []; const lookups = []; let stateIndex = 0; let effectIndex = 0;
  const context = {
    React, AbortController,
    useState: (initial) => { const index = stateIndex++; if (!(index in states)) states[index] = initial; return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }]; },
    useEffect: (fn, deps) => { const index = effectIndex++; const old = effects[index]; if (!old || deps.some((value, i) => value !== old.deps[i])) { old?.cleanup?.(); effects[index] = { deps, cleanup: fn() }; } },
    syllabusApi: {
      academicBase: async () => ({ academicLevels: [{ id: 3, name: "Year" }], groups: [{ id: 37, name: "A" }, { id: 38, name: "B" }] }),
      academicMappings: (params, signal) => new Promise((resolve) => requests.push({ params, signal, resolve })),
      lookups: async (params) => { lookups.push(params); return {}; },
    },
  };
  vm.runInNewContext(output.code + "; globalThis.helpers = { useLookups, Filters };", context);
  const scope = { campusId: 1, boardId: 2, academicYearId: 23 };
  const values = { academicLevelId: "3", groupId: "37", programId: "1", subjectId: "9", status: "" };
  const render = () => { stateIndex = 0; effectIndex = 0; return context.helpers.useLookups(scope, values, 0); };
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  render();
  requests[0].resolve({ programs: [{ id: 1, name: "Program A" }], subjects: [{ id: 9, name: "Subject A" }] });
  await flush();
  let lookup = render(); await flush(); lookup = render();
  let html = renderToStaticMarkup(React.createElement(context.helpers.Filters, { values, setValues() {}, lookup: lookup.data }));
  assert.match(html, /Program A/); assert.doesNotMatch(html, /Current Program/);
  values.groupId = "38";
  lookup = render();
  html = renderToStaticMarkup(React.createElement(context.helpers.Filters, { values, setValues() {}, lookup: lookup.data }));
  assert.doesNotMatch(html, /Current Program|Current Subject|Program A/);
  assert.equal(lookups.at(-1).groupId, 38); assert.equal(lookups.at(-1).programId, undefined);
  values.groupId = "37"; render();
  assert.equal(requests[1].signal.aborted, true);
  values.groupId = "38"; render();
  assert.equal(requests[2].signal.aborted, true);
  requests[3].resolve({ programs: [{ id: 2, name: "Program B" }], subjects: [] });
  await flush(); lookup = render(); await flush(); lookup = render();
  requests[1].resolve({ programs: [{ id: 1, name: "Stale" }], subjects: [] });
  await flush(); lookup = render();
  html = renderToStaticMarkup(React.createElement(context.helpers.Filters, { values, setValues() {}, lookup: lookup.data }));
  assert.match(html, /Program B/); assert.doesNotMatch(html, /Current Program|Current Subject|Program A|Stale/);
});

test("missing program name reports the group mapping endpoint", async () => {
  const text = (await readFile(new URL("../../../api/syllabusApi.js", import.meta.url), "utf8")).replace(/^import .*;\r?\n/gm, "").replace("export const syllabusApi", "const syllabusApi");
  const client = { get: async (url) => ({ data: url.includes("/programs") ? [{ programId: 1 }] : [] }) };
  const endpoints = { programs: { byGroup: (id) => "/api/v1/groups/" + id + "/programs" }, subjects: { context: "/subjects/context" } };
  const api = vm.runInNewContext(text + "; syllabusApi", { apiClient: client, apiEndpoints: endpoints, matchesSubjectContext: () => true });
  await assert.rejects(api.academicMappings({ boardId: 2, academicLevelId: 3, groupId: 37 }), /\/api\/v1\/groups\/37\/programs: programId or programName/);
});
