const STATUS_FIELDS = ["isActive", "IsActive", "active", "Active", "status", "Status"];

const parseStatus = (value) => {
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "active"].includes(normalized)) return true;
    if (["false", "0", "inactive"].includes(normalized)) return false;
  }

  return null;
};

export function normalizeAcademicRecordStatus(record) {
  const values = STATUS_FIELDS
    .filter((field) => record?.[field] !== undefined && record?.[field] !== null)
    .map((field) => parseStatus(record[field]));

  if (!values.length || values.some((value) => value === null)) return "unknown";
  if (values.some((value) => value !== values[0])) return "conflict";
  return values[0] ? "active" : "inactive";
}

export function isExplicitlyActiveAcademicRecord(record) {
  return normalizeAcademicRecordStatus(record) === "active";
}
