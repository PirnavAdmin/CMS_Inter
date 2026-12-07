import assert from "node:assert/strict";
import test from "node:test";
import {
  isExplicitlyActiveAcademicRecord,
  normalizeAcademicRecordStatus,
} from "./academicRecordStatus.js";

test("normalizes active values returned as booleans, numbers, and strings", () => {
  for (const value of [true, 1, "1", "true", " active "]) {
    assert.equal(normalizeAcademicRecordStatus({ isActive: value }), "active");
    assert.equal(isExplicitlyActiveAcademicRecord({ Status: value }), true);
  }
});

test("normalizes inactive values returned as booleans, numbers, and strings", () => {
  for (const value of [false, 0, "0", "false", " INACTIVE "]) {
    assert.equal(normalizeAcademicRecordStatus({ isActive: value }), "inactive");
    assert.equal(isExplicitlyActiveAcademicRecord({ Status: value }), false);
  }
});

test("fails closed when status is missing, unknown, or conflicting", () => {
  for (const record of [{}, { status: "pending" }, { isActive: true, Status: false }]) {
    assert.notEqual(normalizeAcademicRecordStatus(record), "active");
    assert.equal(isExplicitlyActiveAcademicRecord(record), false);
  }
  assert.equal(normalizeAcademicRecordStatus({ isActive: true, Status: false }), "conflict");
  assert.equal(normalizeAcademicRecordStatus({}), "unknown");
});
