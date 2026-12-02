import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { initialDemoData, mockAssignedFaculty } from "./syllabusMockData.js";

const source = (await readFile(new URL("./SyllabusManagementPage.jsx", import.meta.url), "utf8")).replace(/\r\n/g, "\n");
const start = source.indexOf("const summary =");
const end = source.indexOf("\nconst today =", start);
const summary = vm.runInNewContext(`${source.slice(start, end)}; summary`);

test("syllabus totals reflect all chapters and topics, including removed rows", () => {
  const rows = [{ periods: "5", topics: [{}, {}] }, { periods: "3", topics: [{}] }];
  const totals = summary(rows);
  assert.equal(totals.chapters, 2);
  assert.equal(totals.topics, 3);
  assert.equal(totals.periods, 8);
  assert.equal(summary(rows.slice(1)).topics, 1);
  assert.equal(summary([]).chapters, 0);
});

test("demo plans refer to published syllabi and independent section assignments", () => {
  const data = initialDemoData();
  assert.ok(data.syllabi.length >= 12);
  for (const plan of data.plans) {
    const syllabus = data.syllabi.find((row) => row.id === plan.syllabusId);
    const chapter = syllabus.chapters.find((row) => row.id === plan.chapterId);
    assert.equal(syllabus.status, "Published");
    assert.ok(chapter);
    assert.ok(mockAssignedFaculty(syllabus.subject, plan.section, syllabus.group, syllabus.program).includes(plan.faculty));
    assert.ok(plan.completedTopicIds.every((id) => chapter.topics.some((t) => t.id === id)));
  }
  const pair = data.plans.filter((p) => p.syllabusId === "demo-syllabus-2" && p.chapterId === "chapter-2-0");
  assert.equal(pair.length, 2);
  assert.notEqual(pair[0].section, pair[1].section);
  assert.notDeepEqual(pair[0].completedTopicIds, pair[1].completedTopicIds);
});

test("completion calculates topic percentages and handles topic-free chapters", () => {
  const start = source.indexOf("const progress =");
  const end = source.indexOf("\nconst daysLate =", start);
  const functions = vm.runInNewContext(`${source.slice(start, end)}; ({ progress, progressStatus })`);
  const row = { topics: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }] };
  assert.equal(functions.progress({ completedTopicIds: ["a", "b", "c"] }, row), 75);
  assert.equal(functions.progress({ completedTopicIds: [], chapterCompleted: true }, { topics: [] }), 100);
  assert.equal(functions.progressStatus(0), "Not Started");
  assert.equal(functions.progressStatus(75), "In Progress");
  assert.equal(functions.progressStatus(100), "Completed");
});

test("demo storage is context-specific and restores saved changes", () => {
  const start = source.indexOf("const storageKey =");
  const end = source.indexOf("\nconst change =", start);
  const storage = new Map();
  const context = vm.createContext({ initialDemoData, localStorage: { getItem: (key) => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) } });
  vm.runInContext(`${source.slice(start, end)}; globalThis.keyFor=storageKey; globalThis.loadData=load;`, context);
  const first = context.keyFor("campus-a");
  const second = context.keyFor("campus-b");
  const data = context.loadData(first);
  data.syllabi[0].title = "Changed locally";
  context.localStorage.setItem(first, JSON.stringify(data));
  assert.equal(context.loadData(first).syllabi[0].title, "Changed locally");
  assert.notEqual(context.loadData(second).syllabi[0].title, "Changed locally");
  context.localStorage.setItem(first, "invalid-json");
  assert.ok(context.loadData(first).syllabi.length >= 12);
});
