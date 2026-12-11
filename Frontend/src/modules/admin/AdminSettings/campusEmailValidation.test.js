import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  normalizeEmailInput,
  normalizeEmailAddress,
  isValidEmailAddress,
  isValidSuperAdminEmail,
} from "../../super-admin/superAdminValidation.js";

test("CI-049: rejects invalid campus email formats including missing TLD domains", () => {
  const invalidEmails = [
    "",
    "   ",
    "test123",
    "test@",
    "test@gmail",
    "test@.com",
    ".test@gmail.com",
    "test.@gmail.com",
    "test@gmail..com",
    "test@gmail.c",
    "user name@gmail.com",
    "test@-domain.com",
    "test@domain-.com",
  ];

  for (const email of invalidEmails) {
    assert.equal(isValidEmailAddress(email), false, `Expected '${email}' to be rejected`);
    assert.equal(isValidSuperAdminEmail(email), false, `Expected '${email}' to be rejected`);
  }
});

test("CI-049 & CI-052: accepts valid emails and normalizes uppercase to lowercase", () => {
  assert.equal(normalizeEmailInput("TestUser@Gmail.com"), "testuser@gmail.com");
  assert.equal(normalizeEmailAddress("  Pirnav@CMS.com  "), "pirnav@cms.com");
  assert.equal(normalizeEmailAddress("reddySSiva07@gmail.com"), "reddyssiva07@gmail.com");

  const validEmails = [
    "TestUser@Gmail.com",
    "Pirnav@CMS.com",
    "maincampus@p.com",
    "south@pirnav.edu",
    "admin.branch+01@college.edu.in",
  ];

  for (const email of validEmails) {
    assert.equal(isValidEmailAddress(email), true, `Expected '${email}' to be valid`);
  }
});

test("CI-049 & CI-052: CampusConfigurationPage enforces inline validation, noValidate, and lowercase conversion", async () => {
  const jsx = await readFile(new URL("./CampusConfigurationPage.jsx", import.meta.url), "utf8");
  assert.match(jsx, /<form\s+onSubmit=\{handleFormSubmit\}\s+noValidate\b/);
  assert.match(jsx, /normalizeEmailInput\(e\.target\.value\)/);
  assert.match(jsx, /normalizeEmailAddress\(formData\.email\)/);
  assert.match(jsx, /id="campus-email-error"/);
  assert.match(jsx, /Please enter a valid email address\./);
});
