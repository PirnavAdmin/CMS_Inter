export const MIN_ACADEMIC_YEAR_DAYS = 270;
export const MAX_ACADEMIC_YEAR_DAYS = 400;

const YEAR_RANGE_REGEX = /^(\d{4})\s*[-–—]\s*(\d{4})$/;

function parseIsoDateUtc(value) {
  if (!value || typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, ms };
}

export function validateAcademicYearName(rawName) {
  const trimmed = String(rawName || "").trim();
  if (!trimmed) {
    return { valid: false, error: "Academic Year Name is required." };
  }

  const match = YEAR_RANGE_REGEX.exec(trimmed);
  if (!match) {
    return {
      valid: false,
      error: "Academic Year Name must be in YYYY-YYYY format (e.g., 2026-2027).",
    };
  }

  const startYear = Number(match[1]);
  const endYear = Number(match[2]);

  if (startYear < 2000 || endYear > 2100) {
    return {
      valid: false,
      error: "Academic Year Name years must be between 2000 and 2100.",
    };
  }

  if (endYear <= startYear) {
    return {
      valid: false,
      error:
        "Academic Year Name end year must be greater than start year (e.g., 2026-2027). Identical or reversed years are not allowed.",
    };
  }

  if (endYear !== startYear + 1) {
    return {
      valid: false,
      error:
        "Academic Year Name must span one consecutive academic year (e.g., 2026-2027).",
    };
  }

  return {
    valid: true,
    startYear,
    endYear,
    canonicalName: `${startYear}-${endYear}`,
  };
}

export function validateAcademicYearForm(draft, { requireBoard = true } = {}) {
  const errors = {};

  if (requireBoard && !draft?.boardId) {
    errors.boardId = "Board Name is required.";
  }

  const yearCheck = validateAcademicYearName(draft?.year);
  if (!yearCheck.valid) {
    errors.year = yearCheck.error;
  }

  const startParsed = parseIsoDateUtc(draft?.start);
  const endParsed = parseIsoDateUtc(draft?.end);

  if (!draft?.start) {
    errors.start = "Start Date is required.";
  } else if (!startParsed) {
    errors.start = "Enter a valid Start Date.";
  }

  if (!draft?.end) {
    errors.end = "End Date is required.";
  } else if (!endParsed) {
    errors.end = "Enter a valid End Date.";
  }

  if (startParsed && endParsed) {
    if (startParsed.ms >= endParsed.ms) {
      errors.end = "End Date must be after Start Date.";
    } else {
      const durationDays = Math.round((endParsed.ms - startParsed.ms) / 86400000);
      if (durationDays < MIN_ACADEMIC_YEAR_DAYS) {
        errors.end = `Academic Year duration must be at least ${MIN_ACADEMIC_YEAR_DAYS} days (9–12 months). Short durations like ${durationDays} day(s) are not allowed.`;
      } else if (durationDays > MAX_ACADEMIC_YEAR_DAYS) {
        errors.end = `Academic Year duration cannot exceed ${MAX_ACADEMIC_YEAR_DAYS} days.`;
      } else if (yearCheck.valid) {
        if (startParsed.year !== yearCheck.startYear) {
          errors.start = `Start Date year (${startParsed.year}) must match ${yearCheck.startYear} in ${yearCheck.canonicalName}.`;
        }
        if (endParsed.year !== yearCheck.endYear) {
          errors.end = `End Date year (${endParsed.year}) must match ${yearCheck.endYear} in ${yearCheck.canonicalName}.`;
        }
      }
    }
  }

  const hasAdmStart = Boolean(draft?.admissionStart);
  const hasAdmEnd = Boolean(draft?.admissionEnd);
  if (hasAdmStart && !hasAdmEnd) {
    errors.admissionEnd = "Admission End Date is required when Admission Start Date is set.";
  } else if (!hasAdmStart && hasAdmEnd) {
    errors.admissionStart = "Admission Start Date is required when Admission End Date is set.";
  } else if (hasAdmStart && hasAdmEnd) {
    const admStartParsed = parseIsoDateUtc(draft.admissionStart);
    const admEndParsed = parseIsoDateUtc(draft.admissionEnd);
    if (!admStartParsed) {
      errors.admissionStart = "Enter a valid Admission Start Date.";
    }
    if (!admEndParsed) {
      errors.admissionEnd = "Enter a valid Admission End Date.";
    }
    if (admStartParsed && admEndParsed) {
      if (admStartParsed.ms >= admEndParsed.ms) {
        errors.admissionEnd = "Admission End Date must be after Admission Start Date.";
      } else if (endParsed && admEndParsed.ms > endParsed.ms) {
        errors.admissionEnd = "Admission End Date cannot be after Academic Year End Date.";
      }
    }
  }

  if (!draft?.status) {
    errors.status = "Status is required.";
  }

  const orderedKeys = [
    "boardId",
    "year",
    "start",
    "end",
    "admissionStart",
    "admissionEnd",
    "status",
  ];
  const firstInvalidKey = orderedKeys.find((k) => Boolean(errors[k])) || null;

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    firstInvalidKey,
    firstErrorMessage: firstInvalidKey ? errors[firstInvalidKey] : "",
    canonicalName: yearCheck.valid ? yearCheck.canonicalName : String(draft?.year || "").trim(),
  };
}
