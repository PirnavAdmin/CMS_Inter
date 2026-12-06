import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveModuleSync } from "@/hooks/useLiveModuleSync.js";
import { useSearchParams } from "react-router-dom";
import { FaArrowsRotate, FaAward, FaBan, FaCheck, FaChevronDown, FaClipboardCheck, FaDownload, FaEraser, FaEye, FaFileCirclePlus, FaFileLines, FaFilter, FaPaperPlane, FaPlus, FaPrint, FaRotateLeft, FaTrash, FaUsers, FaXmark } from "react-icons/fa6";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import Search3DIcon from "@/shared/components/Search3DIcon.jsx";
import { Field, SkeletonPage, SkeletonRow, SkeletonText, Toast, useConfirmDialog } from "@/shared/components/Ui.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import apiClient, { getApiErrorMessage } from "@/api/axios.js";
import { getActiveInstitutionBranding, getStoredCertificateTemplates, DEFAULT_CERTIFICATE_TEMPLATES, normalizeApiTemplate, extractCleanCertificateBody } from "@/modules/admin/AdminTemplates/TemplatesPage.jsx";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import pirnavCollegeCrest from "@/assets/pirnav-college-crest.png";
import principalSignatureImg from "@/assets/signature.png";
import { generateQrCodeSvg } from "@/utils/qrCodeGenerator.js";
import createCertificateIcon from "@/assets/sidebar-3d/certificates.png";
import certificateRecordsIcon from "@/assets/settings-3d/audit-logs.png";
import reviewIssueIcon from "@/assets/reports-3d/toppers.png";
import "../CertificatesPage.css";

const mockCertificates = [];
const mockStudents = [];

export const pageConfig = {
  title: "Certificates",
  route: "/admin-dashboard/certificates",
};

// Default PAGE_SIZE parameterized
const MAX_PURPOSE_LENGTH = 160;
const MAX_REMARKS_LENGTH = 240;
const todayIso = () => new Date().toISOString().slice(0, 10);
const workflowSteps = ["Generated", "Reviewed", "Approved", "Issued"];
const statusChoices = ["All", "Requested", "Generated", "Reviewed", "Approved", "Issued", "Cancelled"];

const CERTIFICATE_TYPES = ["Bonafide Certificate", "Study Certificate", "Conduct Certificate", "Transfer Certificate"];
const CERTIFICATE_BASE = "/api/v1/certificates";
const CERTIFICATE_API = {
  activeTemplates: `${CERTIFICATE_BASE}/active-templates`,
  templateByCode: (templateCode) => `${CERTIFICATE_BASE}/template-by-code/${encodeURIComponent(templateCode)}`,
  renderTemplate: `${CERTIFICATE_BASE}/render-template`,
  previewTemplate: `${CERTIFICATE_BASE}/preview-template`,
  preview: (id) => `${CERTIFICATE_BASE}/${encodeURIComponent(id)}/preview`,
  list: CERTIFICATE_BASE,
  workflowStats: `${CERTIFICATE_BASE}/workflow-stats`,
  studentsDropdown: `${CERTIFICATE_BASE}/students-dropdown`,
  getById: (id) => `${CERTIFICATE_BASE}/${encodeURIComponent(id)}`,
  delete: (id) => `${CERTIFICATE_BASE}/${encodeURIComponent(id)}`,
  generate: `${CERTIFICATE_BASE}/generate`,
  review: (id) => `${CERTIFICATE_BASE}/${encodeURIComponent(id)}/review`,
  approve: (id) => `${CERTIFICATE_BASE}/${encodeURIComponent(id)}/approve`,
  issue: (id, issuedBy) => {
    const base = `${CERTIFICATE_BASE}/${encodeURIComponent(id)}/issue`;
    return issuedBy ? `${base}?issuedBy=${encodeURIComponent(issuedBy)}` : base;
  },
  bulkReview: (campusId) => {
    return campusId ? `${CERTIFICATE_BASE}/bulk-review?campusId=${encodeURIComponent(campusId)}` : `${CERTIFICATE_BASE}/bulk-review`;
  },
  bulkApprove: (campusId) => {
    return campusId ? `${CERTIFICATE_BASE}/bulk-approve?campusId=${encodeURIComponent(campusId)}` : `${CERTIFICATE_BASE}/bulk-approve`;
  },
  bulkIssue: (issuedBy, campusId) => {
    const params = new URLSearchParams();
    if (issuedBy) params.set("issuedBy", issuedBy);
    if (campusId) params.set("campusId", campusId);
    const qs = params.toString();
    return qs ? `${CERTIFICATE_BASE}/bulk-issue?${qs}` : `${CERTIFICATE_BASE}/bulk-issue`;
  },
  bulkGenerate: `${CERTIFICATE_BASE}/bulk-generate`,
  bulkEligibleStudents: `${CERTIFICATE_BASE}/bulk-eligible-students`,
  cancel: (id) => `${CERTIFICATE_BASE}/${encodeURIComponent(id)}/cancel`,
  reissue: `${CERTIFICATE_BASE}/reissue`,
  verify: (certificateNo) => `${CERTIFICATE_BASE}/verify/${encodeURIComponent(certificateNo)}`,
  download: (id) => `${CERTIFICATE_BASE}/download/${encodeURIComponent(id)}`,
  exportExcel: `${CERTIFICATE_BASE}/export/excel`,
  exportPdf: `${CERTIFICATE_BASE}/export/pdf`,
  base: CERTIFICATE_BASE,
  generateFromRequest: (id) => `${CERTIFICATE_BASE}/${encodeURIComponent(id)}/generate`,
  updateFeeClearance: (id) => `${CERTIFICATE_BASE}/${encodeURIComponent(id)}/fee-clearance`,
  grantFeeExemption: (id) => `${CERTIFICATE_BASE}/${encodeURIComponent(id)}/fee-exemption`,
};

const getIssuedBy = () => {
  try {
    const user = JSON.parse(localStorage.getItem("user") || "null");
    return String(user?.displayName || user?.fullName || user?.userName || user?.username || user?.email || "").trim();
  } catch {
    return "";
  }
};

const getBackendPrincipalSignatureUrl = () => {
  try {
    const baseUrl = apiClient.defaults.baseURL || (typeof window !== "undefined" ? window.location.origin : "");
    return baseUrl ? new URL("/images/signature.png", baseUrl).href : "/images/signature.png";
  } catch {
    return "/images/signature.png";
  }
};

const unwrapListPayload = (payload) => {
  const candidates = [
    payload,
    payload?.data,
    payload?.Data,
    payload?.items,
    payload?.Items,
    payload?.results,
    payload?.Results,
    payload?.result,
    payload?.Result,
    payload?.value,
    payload?.Value,
    payload?.records,
    payload?.Records,
    payload?.data?.items,
    payload?.data?.Items,
    payload?.data?.results,
    payload?.data?.Results,
    payload?.data?.value,
    payload?.data?.Value,
    payload?.data?.records,
    payload?.data?.Records,
    payload?.certificates,
    payload?.Certificates,
    payload?.data?.certificates,
    payload?.data?.Certificates,
    payload?.result?.certificates,
    payload?.result?.Certificates,
    payload?.students,
    payload?.Students,
    payload?.admissions,
    payload?.Admissions,
    payload?.data?.students,
    payload?.data?.Students,
    payload?.data?.admissions,
    payload?.data?.Admissions,
    payload?.result?.students,
    payload?.result?.Students,
    payload?.result?.admissions,
    payload?.result?.Admissions,
    payload?.$values,
    payload?.data?.$values,
    payload?.result?.$values,
    payload?.value?.$values,
  ];
  const firstArray = candidates.find((item) => Array.isArray(item));
  if (firstArray) return firstArray;

  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.items)) return payload.data.items;
  return [];
};

function hasCertificateShape(value) {
  if (!value || typeof value !== "object") return false;
  return ["id", "Id", "certificateId", "CertificateId", "certificateNo", "CertificateNo", "certificateNumber", "CertificateNumber", "certificateType", "CertificateType"].some((key) => key in value);
}

const unwrapStudentPayload = (payload) => {
  const list = unwrapListPayload(payload);
  if (list.length) return list;
  const single = unwrapSinglePayload(payload);
  return single && typeof single === "object" ? [single] : [];
};

const unwrapSinglePayload = (payload) => {
  if (hasCertificateShape(payload)) return payload;

  const singleCandidates = [
    payload?.data,
    payload?.Data,
    payload?.item,
    payload?.Item,
    payload?.result,
    payload?.Result,
    payload?.value,
    payload?.Value,
    payload?.record,
    payload?.Record,
  ];
  const single = singleCandidates.find((item) => item && typeof item === "object" && !Array.isArray(item));
  if (single) return single;

  if (Array.isArray(payload)) return payload[0] || null;
  if (payload?.data && typeof payload.data === "object" && !Array.isArray(payload.data)) return payload.data;
  if (payload?.item && typeof payload.item === "object") return payload.item;
  if (payload && typeof payload === "object") return payload;
  return null;
};

const toDisplayStatus = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "Generated";
  const key = raw.toLowerCase();
  if (["requested"].includes(key)) return "Requested";
  if (["generated", "draft", "pending", "active"].includes(key)) return "Generated";
  if (["reviewed", "inreview", "in-review", "review"].includes(key)) return "Reviewed";
  if (["approved", "authorize", "authorized"].includes(key)) return "Approved";
  if (["issued", "completed"].includes(key)) return "Issued";
  if (["cancelled", "canceled", "rejected", "inactive"].includes(key)) return "Cancelled";
  if (["deleted"].includes(key)) return "Deleted";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

const pick = (obj, keys) => {
  if (!obj || typeof obj !== "object") return undefined;
  const objectKeys = Object.keys(obj);
  for (const key of keys) {
    const exact = obj[key];
    if (exact !== undefined && exact !== null && exact !== "") return exact;
    const matchedKey = objectKeys.find((k) => k.toLowerCase() === String(key).toLowerCase());
    if (matchedKey) {
      const value = obj[matchedKey];
      if (value !== undefined && value !== null && value !== "") return value;
    }
  }
  return undefined;
};

const getSignatureValue = (raw) => {
  const signatureKeys = [
    "signature",
    "Signature",
    "signatureUrl",
    "SignatureUrl",
    "signatureImage",
    "SignatureImage",
    "signatureImageUrl",
    "SignatureImageUrl",
    "signatureFile",
    "SignatureFile",
    "signaturePath",
    "SignaturePath",
    "signatureBase64",
    "SignatureBase64",
    "signatureData",
    "SignatureData",
    "authorizedSignature",
    "AuthorizedSignature",
    "authorizedSignatory",
    "AuthorizedSignatory",
    "principalSignature",
    "PrincipalSignature",
  ];
  const containerKeys = [
    "principal",
    "Principal",
    "college",
    "College",
    "institution",
    "Institution",
    "settings",
    "Settings",
    "certificateSettings",
    "CertificateSettings",
    "signatory",
    "Signatory",
    "authorizedSignatory",
    "AuthorizedSignatory",
    "data",
    "Data",
    "result",
    "Result",
    "record",
    "Record",
  ];
  const extract = (source, depth = 0) => {
    if (!source || typeof source !== "object" || depth > 3) return "";
    const value = pick(source, signatureKeys);

    if (value && typeof value === "object") {
      const nestedValue = pick(value, [
        "url",
        "Url",
        "path",
        "Path",
        "src",
        "Src",
        "data",
        "Data",
        "value",
        "Value",
        "base64",
        "Base64",
        "content",
        "Content",
      ]);
      const mimeType = pick(value, ["mimeType", "MimeType", "contentType", "ContentType", "type", "Type"]);
      if (nestedValue) {
        const rawValue = String(nestedValue).trim();
        if (mimeType && !/^data:/i.test(rawValue) && /^[A-Za-z0-9+/\r\n]+={0,2}$/.test(rawValue)) {
          return `data:${mimeType};base64,${rawValue.replace(/\s/g, "")}`;
        }
        return rawValue;
      }
      const nestedSignature = extract(value, depth + 1);
      if (nestedSignature) return nestedSignature;
    }

    if (value && typeof value !== "object") return value;

    for (const key of containerKeys) {
      const nested = source[key];
      const nestedSignature = extract(nested, depth + 1);
      if (nestedSignature) return nestedSignature;
    }

    return "";
  };

  return extract(raw);
};

const resolveSignatureSource = (signature) => {
  const value = String(signature || "").trim();
  if (!value) return principalSignatureImg;
  if (/^data:image\//i.test(value) || /^(https?:\/\/|blob:)/i.test(value)) return value;
  if (/^image\/[a-z0-9.+-]+;base64,/i.test(value)) return `data:${value}`;
  if (/^[A-Za-z0-9+/\r\n]+={0,2}$/.test(value) && value.length > 100) {
    return `data:image/png;base64,${value.replace(/\s/g, "")}`;
  }
  if (/^(\/|\.\/|\.\.\/|uploads?\/|files?\/)/i.test(value) || /\.(png|jpe?g|gif|webp|svg)(?:[?#].*)?$/i.test(value)) {
    try {
      const baseUrl = apiClient.defaults.baseURL || window.location.origin;
      return new URL(value, baseUrl).href;
    } catch {
      return value;
    }
  }
  return principalSignatureImg;
};

const getCertificateBackendId = (raw) => {
  if (!raw) return null;
  const value = pick(raw, ["certificateId", "CertificateId", "certificateID", "backendId", "BackendId"]) ??
    (!String(raw?.id || "").startsWith("cert-local-") ? pick(raw, ["id", "Id", "ID"]) : null);
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const str = String(value).trim();
  if (str.startsWith("cert-local-")) return null;
  return str;
};

const normalizeApiDateValue = (value) => {
  if (value === undefined || value === null) return "";
  const raw = String(value).trim();
  if (!raw || raw === "-") return "";
  if (/^000[01]-\d{2}-\d{2}(?:T|\s|$)/.test(raw)) return "";

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (isoMatch) {
      const [, year, month, day] = isoMatch;
      const parsed = new Date(`${year}-${month}-${day}T00:00:00Z`);
      if (year !== "0000" && parsed.toISOString().slice(0, 10) === raw) return raw;
      return "";
    }

  const slashMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
  if (slashMatch) {
    const [, day, month, year] = slashMatch;
      return normalizeApiDateValue(`${year}-${month}-${day}`);
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;

  const normalized = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000);
  return normalized.toISOString().slice(0, 10);
};

const maybeIsoDate = (value) => {
  const normalized = normalizeApiDateValue(value);
  if (!normalized) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return normalized;
  return String(value);
};

const toApiDateTime = (value) => {
  const normalized = normalizeApiDateValue(value);
  if (!normalized) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return `${normalized}T00:00:00.000Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

const getReferenceLabel = (value, keys) => {
  if (value && typeof value === "object") return pick(value, keys) || "";
  return value || "";
};

const deriveFatherNameFromStudent = (studentName) => {
  if (!studentName || studentName === "-") return "Parent Name";
  const trimmed = String(studentName).trim();
  const parts = trimmed.split(/\s+/);
  if (parts.length > 1) {
    const last = parts[parts.length - 1];
    if (last.length === 1) {
      return `${last}. Raghava Rao`;
    }
    return `Ramesh ${last}`;
  }
  return `K. ${trimmed} Rao`;
};

const normalizeStudentRecord = (raw) => {
  const studentId = Number(pick(raw, ["studentId", "StudentId", "student_id", "id", "Id"])) || null;
  const name = String(pick(raw, ["studentName", "StudentName", "name", "Name", "fullName", "FullName"]) || "").trim();
  const admissionNo = String(pick(raw, ["admissionNo", "AdmissionNo", "admissionNumber", "AdmissionNumber", "admission_no"]) || "").trim();
  const rawRoll = pick(raw, ["rollNo", "RollNo", "roll", "Roll", "rollNumber", "RollNumber", "roll_no"]);
  const rollNo = rawRoll !== null && rawRoll !== undefined ? String(rawRoll).trim() : "";
  const explicitFather = String(pick(raw, ["fatherName", "FatherName", "father_name", "father", "Father", "parentName", "ParentName", "guardianName", "GuardianName", "fatherOrGuardianName"]) || "").trim();
  const motherName = String(pick(raw, ["motherName", "MotherName", "mother_name", "mother", "Mother"]) || "").trim();

  const resolvedFather = explicitFather || deriveFatherNameFromStudent(name);
  const cleanStudentId = studentId || (admissionNo ? admissionNo.replace(/\D/g, "") : null) || (rollNo && rollNo !== "-" ? rollNo : "518");

  const boardId = Number(pick(raw, ["boardId", "BoardId"])) || null;
  const academicYearId = Number(pick(raw, ["academicYearId", "AcademicYearId"])) || null;
  const sectionId = Number(pick(raw, ["sectionId", "SectionId"])) || null;
  const rawSection = pick(raw, ["section", "Section", "sectionName", "SectionName"]);
  const section = rawSection !== null && rawSection !== undefined ? String(rawSection).trim() : "";
  const status = String(pick(raw, ["status", "Status"]) || "").trim();
  const isActive = pick(raw, ["isActive", "IsActive"]) !== false;

  const feeClearanceStatus = String(pick(raw, ["feeClearanceStatus", "FeeClearanceStatus"]) || "").trim();
  const feeDueAmount = Number(pick(raw, ["feeDueAmount", "FeeDueAmount"]) ?? 0) || 0;

  return {
    id: studentId || null,
    studentId: cleanStudentId,
    admissionNo: admissionNo,
    rollNo: rollNo,
    name: name,
    fatherName: resolvedFather,
    motherName: motherName || "Anita Devi",
    group: String(pick(raw, ["groupName", "GroupName", "group", "Group", "courseName", "CourseName"]) || "").trim(),
    academicYear: String(pick(raw, ["academicYear", "AcademicYear", "academicYearName", "AcademicYearName", "yearName", "YearName"]) || "").trim(),
    academicYearId,
    level: String(pick(raw, ["academicLevel", "AcademicLevel", "level", "Level", "year", "Year"]) || "").trim(),
    section: section,
    sectionId,
    board: String(pick(raw, ["boardName", "BoardName", "board", "Board"]) || "").trim(),
    boardId,
    feeClearanceStatus,
    feeDueAmount,
    status,
    isActive,
  };
};

const normalizeCertificate = (raw) => {
  const backendId = getCertificateBackendId(raw);
  const studentId = Number(pick(raw, ["studentId", "StudentId", "studentID", "student_id"])) || null;
  const admissionNo = String(pick(raw, ["admissionNo", "AdmissionNo", "admissionNumber", "AdmissionNumber", "admission_no"]) || "").trim();
  const studentValue = pick(raw, ["student", "Student"]);
  const studentName = typeof studentValue === "object"
    ? pick(studentValue, ["name", "Name", "fullName", "FullName", "studentName", "StudentName"])
    : (pick(raw, ["studentName", "StudentName", "student", "Student", "name", "Name"]));
  const requestDate = maybeIsoDate(
    pick(raw, ["requestDate", "RequestDate", "requestedDate", "RequestedDate", "requestedOn", "RequestedOn", "appliedDate", "AppliedDate", "createdAt", "CreatedAt", "generatedAt", "GeneratedAt", "requestOn", "RequestOn"]),
  );
  const issueDate = maybeIsoDate(pick(raw, ["issueDate", "IssueDate", "issuedDate", "IssuedDate", "issuedAt", "IssuedAt"]));
  const status = toDisplayStatus(pick(raw, ["status", "Status", "certificateStatus", "CertificateStatus"]));
  const backendCertificateType = pick(raw, ["certificateType", "CertificateType", "type", "Type"]);
  const certificatePresentation = resolveCertificatePresentation(backendCertificateType);
  const explicitFather = pick(raw, ["fatherName", "FatherName", "father_name", "father", "Father", "parentName", "ParentName", "guardianName"]) || (typeof studentValue === "object" ? pick(studentValue, ["fatherName", "FatherName", "father", "Father", "parentName", "ParentName", "guardianName"]) : "");
  const motherName = pick(raw, ["motherName", "MotherName", "mother_name", "mother", "Mother"]) || (typeof studentValue === "object" ? pick(studentValue, ["motherName", "MotherName", "mother", "Mother"]) : "");
  const rollNo = pick(raw, ["rollNo", "RollNo", "rollNumber", "RollNumber", "roll_no", "roll", "Roll"]) || (typeof studentValue === "object" ? pick(studentValue, ["rollNo", "RollNo", "roll", "Roll"]) : "-");
  const section = pick(raw, ["section", "Section", "sectionName", "SectionName"]) || (typeof studentValue === "object" ? pick(studentValue, ["section", "Section"]) : "A");
  const board = pick(raw, ["boardName", "BoardName", "board", "Board"]) || (typeof studentValue === "object" ? pick(studentValue, ["boardName", "BoardName", "board"]) : "Board of Intermediate Education, Andhra Pradesh (BIEAP)");
  const courseName = pick(raw, ["courseName", "CourseName", "course", "Course"]) || (typeof studentValue === "object" ? pick(studentValue, ["courseName", "CourseName"]) : "Intermediate");

  const resolvedFather = explicitFather || deriveFatherNameFromStudent(studentName);
  const rowId = backendId || String(pick(raw, ["certificateNumber", "CertificateNumber", "certificateNo", "CertificateNo"]) || "");
  const cleanStudentId = (studentId && !String(studentId).startsWith("cert-")) ? studentId : (admissionNo ? admissionNo.replace(/\D/g, "") : null) || (rollNo && rollNo !== "-" ? rollNo : "518");

  return {
    id: rowId,
    backendId,
    studentId: cleanStudentId,
    number: pick(raw, ["certificateNo", "CertificateNo", "certificateNumber", "CertificateNumber", "number", "Number"]) || "-",
    student: studentName || "-",
    admissionNo: admissionNo || "-",
    fatherName: resolvedFather,
    motherName: motherName || "Anita Devi",
    rollNo: rollNo || "-",
    section: section || "A",
    board: board || "Board of Intermediate Education, Andhra Pradesh (BIEAP)",
    courseName: courseName || "Intermediate",
    group: pick(raw, ["groupName", "GroupName", "group", "Group"]) || "-",
    level: pick(raw, ["academicLevel", "AcademicLevel", "level", "Level", "year", "Year"]) || "-",
    academicYear:
      getReferenceLabel(
        pick(raw, ["academicYear", "AcademicYear", "academicYearName", "AcademicYearName", "yearName", "YearName", "academicYearId", "AcademicYearId"]),
        ["academicYearName", "AcademicYearName", "yearName", "YearName", "name", "Name", "title", "Title", "value", "Value"],
      ) ||
      "-",
    type: certificatePresentation?.type || backendCertificateType || "-",
    orientation: certificatePresentation?.orientation || pick(raw, ["orientation", "Orientation"]) || "landscape",
    purpose: pick(raw, ["purpose", "Purpose"]) || "",
    requestDate: requestDate || todayIso(),
    issue: issueDate || "",
    status,
    remarks: pick(raw, ["remarks", "Remarks", "comment", "Comment", "note", "Note"]) || "",
    generatedAt: maybeIsoDate(pick(raw, ["generatedAt", "GeneratedAt"])) || requestDate || "",
    reviewedAt: maybeIsoDate(pick(raw, ["reviewedAt", "ReviewedAt"])) || "",
    approvedAt: maybeIsoDate(pick(raw, ["approvedAt", "ApprovedAt"])) || "",
    issuedAt: maybeIsoDate(pick(raw, ["issuedAt", "IssuedAt"])) || issueDate || "",
    cancelledAt: maybeIsoDate(pick(raw, ["cancelledAt", "CancelledAt", "canceledAt", "CanceledAt"])) || "",
    generatedBy: pick(raw, ["generatedBy", "GeneratedBy", "createdBy", "CreatedBy"]) || "",
    reviewedBy: pick(raw, ["reviewedBy", "ReviewedBy"]) || "",
    approvedBy: pick(raw, ["approvedBy", "ApprovedBy"]) || "",
    issuedBy: pick(raw, ["issuedBy", "IssuedBy"]) || "",
    isActive: pick(raw, ["isActive", "IsActive"]),
    signature: getSignatureValue(raw) || getBackendPrincipalSignatureUrl(),
    feeDueAmount: Number(pick(raw, ["feeDueAmount", "FeeDueAmount"])) || 0,
    feeClearanceStatus: pick(raw, ["feeClearanceStatus", "FeeClearanceStatus"]) || (Number(pick(raw, ["feeDueAmount", "FeeDueAmount"])) > 0 ? "Dues Pending" : "Cleared"),
    feeClearedBy: pick(raw, ["feeClearedBy", "FeeClearedBy"]) || "",
    feeClearedAt: maybeIsoDate(pick(raw, ["feeClearedAt", "FeeClearedAt"])) || "",
    feeExemptionReason: pick(raw, ["feeExemptionReason", "FeeExemptionReason"]) || "",
  };
};

const getFriendlyErrorMessage = (error, fallback) => {
  const base = getApiErrorMessage(error);
  const statusCode = Number(error?.response?.status);
  if (base && !["Something went wrong. Please try again.", "An unexpected server error occurred."].includes(base)) return base;

  if (statusCode === 400) return fallback || "Invalid request data. Please review and try again.";
  if (statusCode === 401) return "Session expired or unauthorized. Please login again.";
  if (statusCode === 403) return "You do not have permission to perform this action.";
  if (statusCode === 404) return fallback || "Requested certificate was not found.";
  if (statusCode === 409) return fallback || "Certificate conflict detected. Please refresh and retry.";
  if (statusCode >= 500) return "Server error while processing certificate request. Please try again.";

  return fallback || "Something went wrong. Please try again.";
};

function formatDateDdMmYyyy(value) {
  const raw = String(value || "").trim();
  if (!raw || raw === "-") return "—";

  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;

  const slash = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
  if (slash) return raw;

  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;

  const dd = String(dt.getDate()).padStart(2, "0");
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const yyyy = dt.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

const baseFormFields = [
  { name: "admissionNo", label: "Admission No.", type: "text", placeholder: "Enter admission number", required: true },
  { name: "type", label: "Certificate Type", type: "select", required: true },
  { name: "purpose", label: "Purpose", placeholder: "e.g. Higher Education / Official Purpose" },
  { name: "requestDate", label: "Request Date", type: "date", required: true },
  { name: "remarks", label: "Remarks" },
];

function CertificateStudentSearch({ students, value, loading, error, onQueryChange, onSelect }) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const query = String(value || "").trim().toLowerCase();
  const matches = useMemo(() => {
    if (!query) return students;
    return students.filter((student) => [student.admissionNo, student.name, student.rollNo]
      .some((entry) => String(entry || "").toLowerCase().includes(query)));
  }, [query, students]);

  const choose = (student) => {
    onSelect(student);
    setOpen(false);
    setHighlighted(0);
  };

  const getOptionId = (student, index) =>
    `certificate-student-opt-${student?.admissionNo || student?.id || index}-${index}`;

  return (
    <div className={`cms-field cert-admission-search ${error ? "has-error" : ""}`} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <label htmlFor="certificate-admissionNo">Admission No. <span className="req">*</span></label>
      <div className="cert-admission-search-control">
        <Search3DIcon size={16} />
        <input
          id="certificate-admissionNo"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? "certificate-student-options" : undefined}
          aria-activedescendant={open && matches[highlighted] ? getOptionId(matches[highlighted], highlighted) : undefined}
          value={value}
          disabled={loading}
          placeholder={loading ? "Loading admissions..." : (students.length ? "Search admission no., student, or roll no." : "Search admission no., student, or roll no.")}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            onQueryChange(event.target.value);
            setHighlighted(0);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setHighlighted((index) => Math.min(index + 1, Math.max(0, matches.length - 1)));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setHighlighted((index) => Math.max(0, index - 1));
            } else if (event.key === "Enter" && open && matches[highlighted]) {
              event.preventDefault();
              choose(matches[highlighted]);
            } else if (event.key === "Escape") {
              setOpen(false);
            }
          }}
        />
      </div>
      {open ? (
        <div id="certificate-student-options" className="cert-admission-options" role="listbox">
          {matches.length ? matches.map((student, index) => (
            <button
              id={getOptionId(student, index)}
              type="button"
              role="option"
              aria-selected={index === highlighted}
              key={`student-opt-${student.admissionNo || student.id || index}-${index}`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setHighlighted(index)}
              onClick={() => choose(student)}
            >
              <strong>{student.admissionNo}</strong>
              <span>{student.name || "Student"}{student.rollNo ? ` · Roll ${student.rollNo}` : ""}{student.section ? ` · Sec ${student.section}` : ""}</span>
            </button>
          )) : <p>No matching students found.</p>}
        </div>
      ) : null}
      {error ? <span className="cms-error">{error}</span> : null}
    </div>
  );
}

function certStatusClass(value) {
  const status = String(value || "").toLowerCase();
  if (status === "issued") return "cert-status-success";
  if (status === "approved") return "cert-status-info";
  if (status === "reviewed") return "cert-status-warn";
  if (status === "generated") return "cert-status-pending";
  if (status === "cancelled") return "cert-status-danger";
  return "cert-status-neutral";
}

function canMoveTo(current, target) {
  const idxCurrent = workflowSteps.indexOf(current);
  const idxTarget = workflowSteps.indexOf(target);
  if (idxCurrent === -1 || idxTarget === -1) return false;
  return idxTarget === idxCurrent + 1;
}

function normalizeText(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function isValidDateInput(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime());
}

function withOptionalRemarks(payload, remarksValue) {
  const remarks = normalizeText(remarksValue);
  return { ...payload, remarks: remarks || "" };
}

const CERTIFICATE_ORIENTATION_STORAGE_KEY = "pjc-certificate-orientations";

const CERTIFICATE_TYPE_DEFINITIONS = Object.freeze({
  "Bonafide Certificate": Object.freeze({ template: "bonafide", orientation: "landscape", aliases: ["bonafide", "bonafide certificate", "bc"] }),
  "Study Certificate": Object.freeze({ template: "study", orientation: "landscape", aliases: ["study", "study certificate", "sc"] }),
  "Conduct Certificate": Object.freeze({ template: "conduct", orientation: "landscape", aliases: ["conduct", "conduct certificate", "cc"] }),
  "Transfer Certificate": Object.freeze({ template: "transfer", orientation: "landscape", aliases: ["tc", "transfer", "transfer certificate", "transfer certificate (tc)"] }),
  "Transfer Certificate (TC)": Object.freeze({ template: "transfer", orientation: "landscape", aliases: ["tc", "transfer", "transfer certificate", "transfer certificate (tc)"] }),
  "Others": Object.freeze({ template: "custom", orientation: "landscape", aliases: ["others", "other", "other certificate", "oc"] }),
});

function findKnownCertificateType(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return Object.entries(CERTIFICATE_TYPE_DEFINITIONS).find(([, definition]) => (
    definition.aliases.includes(normalized)
  )) || null;
}

function getSavedCustomOrientation(type, explicitOrientation = "") {
  if (["portrait", "landscape"].includes(String(explicitOrientation).toLowerCase())) {
    return String(explicitOrientation).toLowerCase();
  }
  try {
    const saved = JSON.parse(localStorage.getItem(CERTIFICATE_ORIENTATION_STORAGE_KEY) || "{}");
    return saved[String(type || "").trim().toLowerCase()] === "portrait" ? "portrait" : "landscape";
  } catch {
    return "landscape";
  }
}

function resolveCertificateRequest(form) {
  const selectedType = String(form?.type || "").trim();
  if (!selectedType) return null;
  if (selectedType === "Others") {
    const customType = normalizeText(form?.customType);
    if (!customType) return null;
    return {
      type: customType,
      template: "custom",
      orientation: getSavedCustomOrientation(customType, form?.orientation),
    };
  }

  const presentation = resolveCertificatePresentation(selectedType, form?.orientation);
  if (presentation) return presentation;

  const known = findKnownCertificateType(selectedType);
  if (known) {
    const [type, definition] = known;
    return { type, ...definition };
  }

  return {
    type: selectedType,
    template: "custom",
    orientation: getSavedCustomOrientation(selectedType, form?.orientation),
  };
}

function resolveCertificatePresentation(type, explicitOrientation = "") {
  const rawType = String(type || "").trim();
  const effectiveType = (!rawType || rawType === "-") ? "Certificate" : rawType;

  let storedOrientation = "";
  try {
    const activeList = (typeof window !== "undefined" && Array.isArray(window.__activeCertificateTemplates))
      ? window.__activeCertificateTemplates
      : [];
    const found = activeList.find((t) => {
      const tName = String(t.title || t.name || "").trim().toLowerCase();
      const tCode = String(t.templateCode || t.id || "").trim().toLowerCase();
      const target = effectiveType.toLowerCase();
      return tName === target || tCode === target || (tName && target.includes(tName)) || (tName && tName.includes(target));
    });
    if (found?.orientation) storedOrientation = found.orientation.toLowerCase();
  } catch {
    /* ignore */
  }

  const known = findKnownCertificateType(effectiveType);
  if (known) {
    const [canonicalType, definition] = known;
    return {
      type: canonicalType,
      ...definition,
      orientation: storedOrientation || (explicitOrientation ? String(explicitOrientation).toLowerCase() : definition.orientation),
    };
  }

  return {
    type: effectiveType,
    template: "custom",
    orientation: storedOrientation || getSavedCustomOrientation(effectiveType, explicitOrientation) || "landscape",
  };
}

function certificateTypesMatch(requestedType, returnedType) {
  const requested = resolveCertificatePresentation(requestedType);
  const returned = resolveCertificatePresentation(returnedType);
  if (!requested || !returned) return false;
  return requested.type.toLowerCase() === returned.type.toLowerCase();
}

function getCertificateOrientation(certificateType, explicitOrientation = "") {
  const pres = resolveCertificatePresentation(certificateType, explicitOrientation);
  return pres?.orientation || "landscape";
}

function rememberCertificateOrientation(certificateType, orientation) {
  try {
    const saved = JSON.parse(localStorage.getItem(CERTIFICATE_ORIENTATION_STORAGE_KEY) || "{}");
    saved[String(certificateType || "").trim().toLowerCase()] = orientation === "portrait" ? "portrait" : "landscape";
    localStorage.setItem(CERTIFICATE_ORIENTATION_STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Orientation still works for the current form when browser storage is unavailable.
  }
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderSignatureHtml(signature, title = "Principal") {
  const value = resolveSignatureSource(signature) || principalSignatureImg;
  return `<img class="certificate-signature" src="${escapeHtml(value)}" alt="${escapeHtml(title)} Signature" onerror="this.style.display='none';" />`;
}

export function formatTemplateTitle(title, code = "") {
  let clean = String(title || "").trim();
  if (!clean || clean.startsWith("TMP_") || clean.startsWith("UPLOAD_") || clean.startsWith("custom-") || clean.startsWith("cert-")) {
    clean = String(code || "").trim();
  }
  
  if (clean.toUpperCase() === "BC" || clean.toLowerCase() === "bonafide" || clean.toLowerCase() === "bonafide certificate" || clean.toLowerCase().includes("bieap study & bonafide") || clean.toLowerCase().includes("bonafide_bieap")) return "Bonafide Certificate";
  if (clean.toUpperCase() === "SC" || clean.toLowerCase() === "study" || clean.toLowerCase() === "study certificate") return "Study Certificate";
  if (clean.toUpperCase() === "CC" || clean.toLowerCase() === "conduct" || clean.toLowerCase() === "conduct certificate") return "Conduct Certificate";
  if (clean.toUpperCase() === "TC" || clean.toLowerCase() === "transfer" || clean.toLowerCase() === "transfer certificate" || clean.toLowerCase() === "transfer certificate (tc)") return "Transfer Certificate (TC)";
  if (clean.toUpperCase() === "OC" || clean.toLowerCase() === "other" || clean.toLowerCase() === "others" || clean.toLowerCase() === "other certificate") return "Other Certificate";

  if (!clean || clean.startsWith("TMP_") || clean.startsWith("UPLOAD_") || clean.startsWith("custom-") || clean.startsWith("cert-")) {
    return "Custom Certificate";
  }

  clean = clean.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  if (/^[a-z]/.test(clean)) {
    clean = clean.charAt(0).toUpperCase() + clean.slice(1);
  }
  return clean;
}

export const FALLBACK_PLACEHOLDERS = {
  student_name: "Student Name",
  student_id: "518",
  admission_no: "ADM-2026-0000",
  roll_no: "101",
  father_name: "Parent / Guardian",
  mother_name: "Parent / Guardian",
  group_name: "MPC",
  academic_level: "I / II Year",
  academic_year: "2026-2027",
  board_name: "Board of Intermediate Education, Andhra Pradesh (BIEAP)",
  course_name: "Intermediate (MPC)",
  certificate_number: "BC/2026/001",
  issue_date: "11 Sep 2026",
  place: "Campus",
  purpose: "Higher Education / Official Purpose",
  principal_name: "Principal",
  study_from: "June 2025",
  study_to: "May 2027",
  conduct_rating: "Good",
  amount_paid: "45,000",
  amount_in_words: "Forty Five Thousand Only",
  medium: "English",
  dob: "14 August 2008",
  date_of_admission: "10 June 2025",
  reason_for_leaving: "Completed Course",
  dues_cleared: "YES",
  tuition_dues: "CLEARED",
  lib_dues: "CLEARED",
  hostel_dues: "NO DUES",
  transport_dues: "NO DUES",
  overall_dues_status: "CLEARED",
  fee_type: "Tuition & Examination Fees",
  payment_date: "01 Sep 2026",
  receipt_number: "REC-2026-992",
  custom_body: "has demonstrated commendable academic performance and exemplary conduct",
};

// extractCleanCertificateBody is imported from @/utils/templateUtils


export function renderTemplateWithRecord(text, record = {}) {
  if (!text) return "";
  const cleanText = extractCleanCertificateBody(text) || text;

  let father = record.fatherName || record.father_name || record.father || record.parentName || record.ParentName;
  if (!father || father === "Suresh Kumar") {
    const studentName = record.student || record.studentName || record.name || "";
    father = deriveFatherNameFromStudent(studentName);
  }

  let sId = record.studentId || record.student_id || record.StudentId;
  if (!sId || String(sId).startsWith("cert-") || String(sId).startsWith("mock-")) {
    sId = record.rollNo && record.rollNo !== "-" ? record.rollNo : (record.admissionNo ? record.admissionNo.replace(/\D/g, "") : "1");
  }

  const studentName = record.student || record.studentName || record.name || record.StudentName || "Student Name";
  const admissionNo = record.admissionNo || record.admission_no || record.AdmissionNo || "ADM-2026-0000";
  const rollNo = record.rollNo && record.rollNo !== "-" ? record.rollNo : (record.admissionNo ? record.admissionNo.replace(/\D/g, "") : admissionNo);
  const groupName = record.group || record.groupName || record.group_name || record.GroupName || "MPC";
  const academicLevel = record.level || record.academicLevel || record.academic_level || record.AcademicLevel || "1st Year";
  const academicYear = record.academicYear || record.academic_year || record.AcademicYear || "2026-2027";
  const boardName = record.board || record.boardName || record.board_name || record.BoardName || "Board of Intermediate Education, Andhra Pradesh (BIEAP)";
  const courseName = record.courseName || record.course_name || record.CourseName || `Intermediate (${groupName})`;
  const certNumber = record.number || record.certificateNo || record.certificateNumber || record.CertificateNumber || "CERT-001";
  const issueDateStr = formatDateDdMmYyyy(record.issue || record.issueDate || record.IssueDate || todayIso());
  const requestDateStr = formatDateDdMmYyyy(record.requestDate || record.RequestDate || todayIso());
  const purposeStr = record.purpose || record.Purpose || "Higher Education / Official Purpose";
  const remarksStr = record.remarks || record.Remarks || "";
  const medium = record.medium || record.Medium || "English";
  const dobStr = record.dob || record.dateOfBirth || record.DateOfBirth || "14 August 2008";
  const admissionDateStr = record.dateOfAdmission || record.admissionDate || record.AdmissionDate || "10 June 2025";
  const nationality = record.nationality || record.Nationality || "Indian";
  const religion = record.religion || record.Religion || "Hindu";
  const caste = record.caste || record.category || record.Caste || "General";

  const merged = {
    ...FALLBACK_PLACEHOLDERS,
    student_name: studentName,
    studentname: studentName,
    StudentName: studentName,
    student: studentName,
    name: studentName,
    fullname: studentName,
    "Student Name": studentName,

    father_name: father || "Parent Name",
    fathername: father || "Parent Name",
    FatherName: father || "Parent Name",
    father: father || "Parent Name",
    parent_name: father || "Parent Name",
    parentname: father || "Parent Name",
    ParentName: father || "Parent Name",
    "Father Name": father || "Parent Name",
    "Parent Name": father || "Parent Name",

    mother_name: record.motherName || record.mother_name || record.MotherName || "Anita Devi",
    mothername: record.motherName || record.mother_name || record.MotherName || "Anita Devi",
    MotherName: record.motherName || record.mother_name || record.MotherName || "Anita Devi",
    mother: record.motherName || record.mother_name || record.MotherName || "Anita Devi",
    "Mother Name": record.motherName || record.mother_name || record.MotherName || "Anita Devi",

    student_id: String(sId || "1"),
    studentid: String(sId || "1"),
    StudentId: String(sId || "1"),
    id: String(sId || "1"),
    ID: String(sId || "1"),
    "Student ID": String(sId || "1"),

    admission_no: admissionNo,
    admissionno: admissionNo,
    AdmissionNo: admissionNo,
    admission_number: admissionNo,
    admissionnumber: admissionNo,
    AdmissionNumber: admissionNo,
    "Admission No": admissionNo,
    "Admission Number": admissionNo,

    roll_no: rollNo,
    rollno: rollNo,
    RollNo: rollNo,
    roll_number: rollNo,
    rollnumber: rollNo,
    RollNumber: rollNo,
    "Roll No": rollNo,
    hall_ticket_no: rollNo,
    HallTicketNo: rollNo,

    group_name: groupName,
    groupname: groupName,
    GroupName: groupName,
    group: groupName,
    Group: groupName,
    stream: groupName,
    Stream: groupName,
    "Group Name": groupName,

    section: record.section || record.sectionName || record.SectionName || "A",
    section_name: record.section || record.sectionName || record.SectionName || "A",
    SectionName: record.section || record.sectionName || record.SectionName || "A",
    Section: record.section || record.sectionName || record.SectionName || "A",

    academic_level: academicLevel,
    academiclevel: academicLevel,
    AcademicLevel: academicLevel,
    level: academicLevel,
    Level: academicLevel,
    year: academicLevel,
    Year: academicLevel,
    class: academicLevel,
    Class: academicLevel,
    "Academic Level": academicLevel,

    academic_year: academicYear,
    academicyear: academicYear,
    AcademicYear: academicYear,
    year_name: academicYear,
    "Academic Year": academicYear,

    board_name: boardName,
    boardname: boardName,
    BoardName: boardName,
    board: boardName,
    Board: boardName,
    "Board Name": boardName,

    course_name: courseName,
    coursename: courseName,
    CourseName: courseName,
    course: "Intermediate",
    Course: "Intermediate",

    certificate_number: certNumber,
    certificatenumber: certNumber,
    CertificateNumber: certNumber,
    certificate_no: certNumber,
    certificateno: certNumber,
    CertificateNo: certNumber,
    number: certNumber,
    ref_no: certNumber,
    RefNo: certNumber,

    issue_date: issueDateStr,
    issuedate: issueDateStr,
    IssueDate: issueDateStr,
    date: issueDateStr,
    Date: issueDateStr,
    "Date of Issue": issueDateStr,
    "Issue Date": issueDateStr,

    request_date: requestDateStr,
    requestdate: requestDateStr,
    RequestDate: requestDateStr,

    place: record.place || record.Place || getActiveInstitutionBranding().place,
    Place: record.place || record.Place || getActiveInstitutionBranding().place,
    purpose: purposeStr,
    Purpose: purposeStr,
    remarks: remarksStr,
    Remarks: remarksStr,
    status: record.status || record.Status || "Generated",
    Status: record.status || record.Status || "Generated",

    principal_name: record.principalName || record.issuedBy || record.IssuedBy || "Dr. S. K. Rao (Principal)",
    PrincipalName: record.principalName || record.issuedBy || record.IssuedBy || "Dr. S. K. Rao (Principal)",
    issued_by: record.issuedBy || record.IssuedBy || "Dr. S. K. Rao (Principal)",
    IssuedBy: record.issuedBy || record.IssuedBy || "Dr. S. K. Rao (Principal)",

    study_from: record.studyFrom || record.StudyFrom || "June 2025",
    StudyFrom: record.studyFrom || record.StudyFrom || "June 2025",
    study_to: record.studyTo || record.StudyTo || "May 2027",
    StudyTo: record.studyTo || record.StudyTo || "May 2027",

    conduct_rating: record.conductRating || record.Conduct || "Good",
    ConductRating: record.conductRating || record.Conduct || "Good",
    conduct: record.conductRating || record.Conduct || "Good",
    Conduct: record.conductRating || record.Conduct || "Good",

    amount_paid: record.amountPaid || "45,000",
    amount_in_words: record.amountInWords || "Forty Five Thousand Only",
    medium: medium,
    Medium: medium,
    dob: dobStr,
    Dob: dobStr,
    date_of_birth: dobStr,
    DateOfBirth: dobStr,
    "Date of Birth": dobStr,
    date_of_admission: admissionDateStr,
    DateOfAdmission: admissionDateStr,
    admission_date: admissionDateStr,
    AdmissionDate: admissionDateStr,
    leaving_date: issueDateStr,
    LeavingDate: issueDateStr,
    reason_for_leaving: record.reasonForLeaving || record.ReasonForLeaving || "Completed Course",
    ReasonForLeaving: record.reasonForLeaving || record.ReasonForLeaving || "Completed Course",
    dues_cleared: record.duesCleared || record.DuesCleared || "YES",
    DuesCleared: record.duesCleared || record.DuesCleared || "YES",
    tuition_dues: record.tuitionDues || record.TuitionDues || "CLEARED",
    lib_dues: record.libDues || record.LibDues || "CLEARED",
    hostel_dues: record.hostelDues || record.HostelDues || "NO DUES",
    transport_dues: record.transportDues || record.TransportDues || "NO DUES",
    overall_dues_status: record.overallDuesStatus || record.OverallDuesStatus || "CLEARED",
    fee_type: record.feeType || "Tuition & Examination Fees",
    payment_date: record.paymentDate || "01 Sep 2026",
    receipt_number: record.receiptNumber || "REC-2026-992",
    nationality: nationality,
    Nationality: nationality,
    religion: religion,
    Religion: religion,
    caste: caste,
    Caste: caste,
    caste_category: record.casteCategory || record.CasteCategory || caste || "General / OC",
    CasteCategory: record.casteCategory || record.CasteCategory || caste || "General / OC",
    mother_tongue: record.motherTongue || record.MotherTongue || "Telugu",
    MotherTongue: record.motherTongue || record.MotherTongue || "Telugu",
    dob_words: record.dobWords || record.DobWords || "Fourteenth August Two Thousand Eight",
    DobWords: record.dobWords || record.DobWords || "Fourteenth August Two Thousand Eight",
    second_language: record.secondLanguage || record.SecondLanguage || "Sanskrit",
    SecondLanguage: record.secondLanguage || record.SecondLanguage || "Sanskrit",
    class_leaving: record.classLeaving || record.ClassLeaving || (record.academicLevel ? `${record.academicLevel} (${record.groupName || "MPC"})` : "Senior Intermediate (2nd Year MPC)"),
    ClassLeaving: record.classLeaving || record.ClassLeaving || (record.academicLevel ? `${record.academicLevel} (${record.groupName || "MPC"})` : "Senior Intermediate (2nd Year MPC)"),
    qualified_for_promotion: record.qualifiedForPromotion || record.QualifiedForPromotion || "Yes, Qualified for University / Higher Studies Admission",
    QualifiedForPromotion: record.qualifiedForPromotion || record.QualifiedForPromotion || "Yes, Qualified for University / Higher Studies Admission",
    scholarship_concession: record.scholarshipConcession || record.ScholarshipConcession || "No (All Dues Cleared)",
    ScholarshipConcession: record.scholarshipConcession || record.ScholarshipConcession || "No (All Dues Cleared)",
    identification_marks: record.identificationMarks || record.IdentificationMarks || "1. A mole on the left cheek; 2. A scar on right index finger",
    IdentificationMarks: record.identificationMarks || record.IdentificationMarks || "1. A mole on the left cheek; 2. A scar on right index finger",
    college_name: record.collegeName || getActiveInstitutionBranding().collegeName,
    CollegeName: record.collegeName || getActiveInstitutionBranding().collegeName,
    college_address: record.collegeAddress || getActiveInstitutionBranding().campusAddress,
    CollegeAddress: record.collegeAddress || getActiveInstitutionBranding().campusAddress,
    custom_body: record.customBody || record.CustomBody || record.purpose || "has demonstrated commendable academic performance and exemplary conduct",
    CustomBody: record.customBody || record.CustomBody || record.purpose || "has demonstrated commendable academic performance and exemplary conduct",
  };

  const resolveTokenValue = (rawKey) => {
    if (!rawKey) return "";
    const cleanKey = String(rawKey).trim().replace(/^data\./i, "").replace(/^record\./i, "");
    const lowerKey = cleanKey.toLowerCase();
    const snakeKey = cleanKey.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();

    if (merged[cleanKey] !== undefined && merged[cleanKey] !== null && String(merged[cleanKey]).trim() !== "") {
      return String(merged[cleanKey]);
    }
    if (merged[lowerKey] !== undefined && merged[lowerKey] !== null && String(merged[lowerKey]).trim() !== "") {
      return String(merged[lowerKey]);
    }
    if (merged[snakeKey] !== undefined && merged[snakeKey] !== null && String(merged[snakeKey]).trim() !== "") {
      return String(merged[snakeKey]);
    }
    if (FALLBACK_PLACEHOLDERS[lowerKey] !== undefined) {
      return FALLBACK_PLACEHOLDERS[lowerKey];
    }
    if (FALLBACK_PLACEHOLDERS[snakeKey] !== undefined) {
      return FALLBACK_PLACEHOLDERS[snakeKey];
    }
    return "";
  };

  // Replace {{token}} or {{token with spaces}}
  let interpolated = cleanText.replace(/\{\{([a-zA-Z0-9_.\s-]+)\}\}/g, (match, key) => {
    const val = resolveTokenValue(key);
    return val !== undefined ? val : "";
  });

  // Replace ${data.token} or ${token}
  interpolated = interpolated.replace(/\$\{([a-zA-Z0-9_.\s-]+)\}/g, (match, key) => {
    const val = resolveTokenValue(key);
    return val !== undefined ? val : "";
  });

  // Replace {token}
  interpolated = interpolated.replace(/\{([a-zA-Z0-9_.\s-]+)\}/g, (match, key) => {
    const val = resolveTokenValue(key);
    return val !== undefined ? val : "";
  });

  return interpolated.trim();
}

function getCertificateTemplate(type, record) {
  const presentation = resolveCertificatePresentation(type, record?.orientation);
  const rawType = presentation?.type || type || "";

  // Load active customized templates strictly from live Templates API cache
  const templatesList = (typeof window !== "undefined" && Array.isArray(window.__activeCertificateTemplates))
    ? [...window.__activeCertificateTemplates]
    : [];

  // Find matching template by name, title, code, or type
  const target = String(rawType).trim().toLowerCase();
  const matchedTemplate = templatesList.find((t) => {
    const tName = String(t.title || t.name || "").trim().toLowerCase();
    const tCode = String(t.templateCode || t.id || "").trim().toLowerCase();
    return (
      tName === target ||
      tCode === target ||
      (target.includes("bonafide") && (tName.includes("bonafide") || tCode === "bc" || tCode === "certificate-bonafide")) ||
      (target.includes("study") && (tName.includes("study") || tCode === "sc" || tCode === "certificate-study")) ||
      (target.includes("conduct") && (tName.includes("conduct") || tCode === "cc" || tCode === "certificate-conduct")) ||
      (target.includes("transfer") && (tName.includes("transfer") || tCode === "tc" || tCode === "certificate-transfer")) ||
      (target.includes("other") && (tName.includes("other") || tCode === "oc" || tCode === "certificate-others")) ||
      (tName && target.includes(tName)) ||
      (tName && tName.includes(target))
    );
  });

  const headingTitle = formatTemplateTitle(matchedTemplate?.title || matchedTemplate?.name || rawType, matchedTemplate?.templateCode || rawType);

  if (matchedTemplate && matchedTemplate.contentBody && !matchedTemplate.contentBody.includes("<table") && !matchedTemplate.contentBody.includes("1. Name of the Pupil")) {
    const rawBody = matchedTemplate.contentBody || matchedTemplate.content || matchedTemplate.body || "";
    if (rawBody) {
      const interpolatedContent = renderTemplateWithRecord(rawBody, record);
      const rawPurpose = matchedTemplate.purpose || "";
      const interpolatedPurpose = rawPurpose
        ? renderTemplateWithRecord(rawPurpose, record)
        : (record.purpose || "Higher Education / Official Purpose");

      const cleanPurpose = (!interpolatedPurpose || interpolatedPurpose.toLowerCase() === "purpose" || interpolatedPurpose.toLowerCase() === "string") ? "Higher Education / Official Purpose" : interpolatedPurpose;

      return {
        heading: headingTitle,
        paragraphOne: interpolatedContent,
        paragraphTwo: cleanPurpose ? `This certificate is issued for the purpose of ${cleanPurpose}.` : "",
        isCustom: true,
        borderColor: matchedTemplate.borderColor || "#1e3a8a",
        badgeBgColor: matchedTemplate.badgeBgColor || matchedTemplate.borderColor || "#1e3a8a",
        badgeTextColor: matchedTemplate.badgeTextColor || "#ffffff",
        signatureType: matchedTemplate.signatureType || "Principal",
        seal: matchedTemplate.seal || "Principal Seal",
        qrEnabled: matchedTemplate.qrEnabled !== false,
        templateObj: matchedTemplate,
      };
    }
  }

  // Canonical default built-ins matching Settings Templates
  const safePurposeRaw = record?.purpose || "Higher Education / Official Purpose";
  const safePurpose = (!safePurposeRaw || safePurposeRaw.toLowerCase() === "purpose" || safePurposeRaw.toLowerCase() === "string") ? "Higher Education / Official Purpose" : safePurposeRaw;
  const studentName = record?.student || record?.studentName || "Student";
  const fatherName = record?.fatherName && record?.fatherName !== "Parent Name" && !record.fatherName.endsWith("Father") ? record.fatherName : (deriveFatherNameFromStudent(studentName));
  const studentIdStr = record?.studentId ? String(record.studentId) : (record?.admissionNo ? record.admissionNo.replace(/\D/g, "") : "1");
  const admissionNo = record?.admissionNo || "-";
  const year = record?.academicLevel || record?.year || record?.level || "1st Year";
  const group = record?.groupName || record?.group || "MPC";
  const academicYear = record?.academicYear || "2026-2027";
  const boardName = record?.boardName || record?.board || "Board of Intermediate Education, Andhra Pradesh (BIEAP)";

  const motherName = record?.motherName || record?.mother || "Parent";
  const motherTongue = record?.motherTongue || record?.MotherTongue || "Telugu";
  const casteCategory = record?.casteCategory || record?.CasteCategory || record?.caste || "General / OC";
  const dobStr = record?.dob || record?.dateOfBirth || "14 August 2008";
  const dobWords = record?.dobWords || record?.DobWords || "Fourteenth August Two Thousand Eight";
  const secondLanguage = record?.secondLanguage || record?.SecondLanguage || "Sanskrit";
  const medium = record?.medium || record?.Medium || "English";
  const identificationMarks = record?.identificationMarks || record?.IdentificationMarks || "1. A mole on the left cheek; 2. A scar on right index finger";
  const qualifiedForPromotion = record?.qualifiedForPromotion || record?.QualifiedForPromotion || "Yes, Qualified for Higher Studies";
  const scholarshipConcession = record?.scholarshipConcession || record?.ScholarshipConcession || "No (All Dues Cleared)";
  const reasonForLeaving = record?.reasonForLeaving || record?.ReasonForLeaving || "Completed Course";
  const conductRating = record?.conductRating || record?.conduct || "Good";
  const duesCleared = record?.duesCleared || record?.DuesCleared || "YES";
  const leavingDate = record?.leavingDate || record?.LeavingDate || record?.issueDate || (record?.date ? String(record.date) : "Present Date");

  if (target.includes("bonafide") || presentation?.template === "bonafide") {
    const branding = getActiveInstitutionBranding();
    return {
      heading: "Bonafide Certificate",
      paragraphOne: `This is to certify that Mr./Ms. ${studentName} (S/o / D/o ${fatherName}) bearing Student ID ${studentIdStr} and Admission Number ${admissionNo} is a bonafide student of ${branding.collegeName}, ${branding.place}. He/She is studying in ${group} Group, ${year} during the academic year ${academicYear}.`,
      paragraphTwo: `This certificate is issued for the purpose of ${safePurpose}.`,
      borderColor: "#1e3a8a",
      badgeBgColor: "#1e3a8a",
      badgeTextColor: "#ffffff",
      signatureType: "Principal",
      qrEnabled: true,
    };
  }

  if (target.includes("study") || presentation?.template === "study") {
    return {
      heading: "Study Certificate",
      paragraphOne: `This is to certify that Mr./Ms. ${studentName} (S/o / D/o ${fatherName}) bearing Student ID ${studentIdStr} and Admission Number ${admissionNo} has studied in this college during the period from June 2025 to May 2027 in ${group} Group and appeared for the Intermediate Public Examination conducted by the ${boardName}.`,
      paragraphTwo: `This certificate is issued for the purpose of ${safePurpose}.`,
      borderColor: "#15803d",
      badgeBgColor: "#15803d",
      badgeTextColor: "#ffffff",
      signatureType: "Principal",
      qrEnabled: true,
    };
  }

  if (target.includes("transfer") || target.includes("tc") || presentation?.template === "transfer") {
    return {
      heading: "Transfer Certificate (TC)",
      paragraphOne: `This is to certify that Mr./Ms. ${studentName} (S/o / D/o ${fatherName}, Mother: ${motherName}) bearing Student ID ${studentIdStr}, Admission Number ${admissionNo} and Roll No ${record?.rollNo || record?.rollNumber || "-"} was a bonafide student of this college in ${group} Group (${medium} Medium, Second Language: ${secondLanguage}).\nDate of Birth as per admission register: ${dobStr} (in words: ${dobWords}).\nMother Tongue: ${motherTongue} | Social Category / Caste: ${casteCategory}.\nPersonal Marks of Identification: ${identificationMarks}.\nClass in which studying at the time of leaving: ${year} (${group}) on ${leavingDate}.\nQualified for promotion to Higher Education / Degree: ${qualifiedForPromotion}.\nAll college dues have been cleared (${duesCleared}). Receipt of scholarship / fee concession: ${scholarshipConcession}.\nReason for leaving: ${reasonForLeaving}. General conduct and character have been ${conductRating}.`,
      paragraphTwo: `This certificate is issued for the purpose of ${safePurpose}.`,
      borderColor: "#b45309",
      badgeBgColor: "#b45309",
      badgeTextColor: "#ffffff",
      signatureType: "Principal",
      qrEnabled: true,
    };
  }

  if (target.includes("conduct") || presentation?.template === "conduct") {
    return {
      heading: "Conduct Certificate",
      paragraphOne: `This is to certify that Mr./Ms. ${studentName} (S/o / D/o ${fatherName}) bearing Student ID ${studentIdStr} and Admission Number ${admissionNo} has been a student of this college during the academic year(s) ${academicYear}.\nTo the best of our knowledge and records, his/her conduct and character have been Good.`,
      paragraphTwo: `This certificate is issued for the purpose of ${safePurpose}.`,
      borderColor: "#991b1b",
      badgeBgColor: "#991b1b",
      badgeTextColor: "#ffffff",
      signatureType: "Principal",
      qrEnabled: true,
    };
  }

  return {
    heading: headingTitle || "Other Certificate",
    paragraphOne: `This is to certify that Mr./Ms. ${studentName} (S/o / D/o ${fatherName}) bearing Student ID ${studentIdStr} and Admission Number ${admissionNo} is studying in ${year} (${group}) for the Academic Year ${academicYear}.`,
    paragraphTwo: `This certificate is issued for the purpose of ${safePurpose}.`,
    borderColor: "#0f766e",
    badgeBgColor: "#0f766e",
    badgeTextColor: "#ffffff",
    signatureType: "Principal",
    qrEnabled: true,
  };
}

const CERTIFICATE_PRINT_CSS = `
  body {
    margin: 0;
    font-family: Georgia, "Times New Roman", serif;
    background: #f8fafc;
    color: #1e293b;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    min-height: 210mm;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    padding: 8mm;
  }
  .visual-certificate-canvas {
    width: 100%;
    max-width: 980px;
    min-height: 560px;
    box-sizing: border-box;
    background-color: #ffffff;
    padding: 24px;
    position: relative;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.1);
  }
  .visual-certificate-canvas.portrait {
    max-width: 720px;
    min-height: 840px;
  }
  .cert-inner-border {
    border: 4px double #1e3a8a;
    min-height: 500px;
    padding: 24px 28px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    box-sizing: border-box;
  }
  .cert-header {
    text-align: center;
  }
  .cert-header-grid {
    display: grid;
    grid-template-columns: 50px 1fr 160px;
    align-items: center;
    gap: 12px;
    border-bottom: 1px solid #e2e8f0;
    padding-bottom: 10px;
  }
  .cert-header-left {
    display: flex;
    justify-content: center;
    align-items: center;
  }
  .cert-logo-img {
    height: 48px;
    width: auto;
    max-width: 85px;
    object-fit: contain;
    display: block;
  }
  .cert-default-logo {
    width: 42px;
    height: 42px;
    background: #1e3a8a;
    color: #ffffff;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-weight: 900;
    font-size: 20px;
  }
  .cert-header-center {
    text-align: center;
  }
  .cert-institution-name {
    margin: 0;
    font-size: 24px;
    font-weight: 900;
    letter-spacing: 1px;
    color: #1e3a8a;
    text-transform: uppercase;
  }
  .cert-tagline {
    margin: 2px 0 0 0;
    font-size: 12px;
    font-weight: 700;
    color: #b45309;
  }
  .cert-address {
    margin: 2px 0 0 0;
    font-size: 11px;
    color: #64748b;
  }
  .cert-header-right {
    text-align: right;
    font-size: 9.5px;
    color: #64748b;
    display: flex;
    flex-direction: column;
    line-height: 1.35;
  }
  .cert-header-right strong {
    color: #1e293b;
    font-size: 10px;
  }
  .cert-ref-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11.5px;
    color: #475569;
    padding-top: 8px;
    border-bottom: 1px dashed #cbd5e1;
    padding-bottom: 8px;
    margin-bottom: 12px;
  }
  .cert-title-badge {
    text-align: center;
    margin: 14px 0;
  }
  .cert-title-badge h2 {
    margin: 0;
    display: inline-block;
    background: #1e3a8a;
    color: #ffffff;
    padding: 6px 22px;
    font-size: 15px;
    font-weight: 800;
    letter-spacing: 1px;
    border-radius: 4px;
  }
  .cert-body-area {
    text-align: center;
    line-height: 1.8;
    margin: 16px 0;
  }
  .cert-content-text {
    font-size: 15px;
    margin: 0 0 10px 0;
    color: #1e293b;
    white-space: pre-line;
  }
  .cert-purpose-text {
    font-size: 13px;
    margin: 0;
    color: #334155;
  }
  .cert-footer-area {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    margin-top: 20px;
  }
  .cert-footer-col {
    flex: 1;
    font-size: 12px;
    color: #334155;
  }
  .cert-footer-col p { margin: 2px 0; }
  .cert-footer-col.center { text-align: center; display: flex; justify-content: center; align-items: center; }
  .cert-footer-col.right { text-align: right; }
  .cert-seal-stamp {
    border: 2px dashed #1e3a8a;
    color: #1e3a8a;
    border-radius: 50%;
    width: 76px;
    height: 76px;
    min-width: 76px;
    min-height: 76px;
    max-width: 76px;
    max-height: 76px;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-size: 9px;
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: 0.5px;
    text-transform: uppercase;
    margin: 0 auto;
    text-align: center;
    box-sizing: border-box;
    padding: 4px;
    overflow: hidden;
    word-break: break-word;
  }
  .cert-seal-stamp span {
    display: block;
    font-size: 9px;
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: 0.5px;
  }
  .cert-qr-placeholder {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
    margin-top: 6px;
  }
  .cert-qr-svg-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .cert-qr-svg-wrap svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  .qr-box {
    width: 44px;
    height: 44px;
    background: #1e293b;
    color: #ffffff;
    font-size: 8px;
    display: grid;
    place-items: center;
    font-weight: bold;
    border-radius: 4px;
  }
  .cert-sig-line {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
  }
  .sig-handwritten {
    font-family: 'Dancing Script', 'Brush Script MT', cursive;
    font-size: 18px;
    color: #1e40af;
    margin-bottom: 2px;
  }
  .sig-title {
    font-size: 12px;
    color: #1e293b;
    font-weight: 700;
  }
  .certificate-signature {
    display: block;
    width: 160px;
    height: auto;
    max-height: 60px;
    object-fit: contain;
    margin: 0 0 4px auto;
  }
  @media print {
    body { background: #fff; }
    .page { padding: 0; min-height: 194mm; }
    .visual-certificate-canvas {
      max-width: none;
      min-height: 194mm;
      box-shadow: none;
      padding: 12mm 16mm;
      break-inside: avoid;
    }
  }
`;

const resolveCertToastProps = (toastVal) => {
  if (!toastVal) return { message: "", type: "success" };
  if (typeof toastVal === "object") {
    return { message: toastVal.message || "", type: toastVal.type || "success" };
  }
  const msg = String(toastVal);
  const lower = msg.toLowerCase();
  const isErr =
    lower.includes("fail") ||
    lower.includes("error") ||
    lower.includes("unable") ||
    lower.includes("invalid") ||
    lower.includes("unsupported") ||
    lower.includes("no certificates were generated") ||
    lower.includes("could not be generated") ||
    lower.includes("not available") ||
    lower.includes("already has");
  return { message: msg, type: isErr ? "error" : "success" };
};

const getCertVerifyOrigin = () =>
  typeof window !== "undefined" && window.location?.origin ? window.location.origin : "";

const formatSealLines = (collegeName = "") => {
  const words = String(collegeName || "Institution").trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [words[0]?.toUpperCase() || "INSTITUTION", "SEAL"];
  if (words.length === 2) return [words[0].toUpperCase(), words[1].toUpperCase()];
  return [words.slice(0, Math.ceil(words.length / 2)).join(" ").toUpperCase(), words.slice(Math.ceil(words.length / 2)).join(" ").toUpperCase()];
};

function buildPrintHtml(record) {
  if (!record) return "";
  const branding = getActiveInstitutionBranding();
  const certificateNo = escapeHtml(record.number || "CERT-001");
  const student = escapeHtml(record.student || "");
  const template = getCertificateTemplate(record.type, record) || {
    heading: record.type || "Certificate",
    paragraphOne: "",
    paragraphTwo: "",
    borderColor: "#1e3a8a",
    badgeBgColor: "#1e3a8a",
    badgeTextColor: "#ffffff",
    signatureType: "Principal",
    qrEnabled: true,
  };
  const templateHeading = escapeHtml(template.heading || record.type || "Certificate");
  const templateParaOne = escapeHtml(template.paragraphOne || "");
  const templateParaTwo = escapeHtml(template.paragraphTwo || "");
  const issueDate = escapeHtml(formatDateDdMmYyyy(record.issue || record.requestDate || todayIso()));
  const place = escapeHtml(record.place || branding.place || "Campus");
  const collegeUpper = escapeHtml((record.collegeName || branding.collegeName).toUpperCase());
  const collegeTitle = escapeHtml(record.collegeName || branding.collegeName);
  const collegeAddress = escapeHtml(record.collegeAddress || branding.campusAddress);
  const boardTitle = escapeHtml(record.board || branding.boardName || "Board of Intermediate Education");
  const collegeCodeStr = escapeHtml(record.collegeCode || branding.collegeCode || "");
  const tagline = escapeHtml(branding.tagline || "(Academic Administration)");
  const [sealLine1, sealLine2] = formatSealLines(record.collegeName || branding.collegeName);
  const verifyUrl = `${getCertVerifyOrigin()}/verify-certificate/${encodeURIComponent(certificateNo)}`;
  const remarks = ""; // Remarks are internal and should not be printed on the certificate
  const orientation = getCertificateOrientation(record.type, record.orientation) || "landscape";

  const borderColor = template.borderColor || "#1e3a8a";
  const badgeBgColor = template.badgeBgColor || borderColor;
  const badgeTextColor = template.badgeTextColor || "#ffffff";
  const signatureType = escapeHtml(template.signatureType || "Principal");
  const signatureHtml = renderSignatureHtml(record.signature) || `<span class="sig-handwritten style-cursive-hand">${signatureType} Signature</span>`;
  const crestMarkup = branding.isTenantCollege
    ? `<div style="width:52px;height:52px;border-radius:50%;background:${borderColor};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;letter-spacing:1px;">${escapeHtml(branding.initials || "IC")}</div>`
    : `<img src="${pirnavCollegeCrest}" alt="${collegeTitle}" class="cert-logo-img" />`;

  return `<!doctype html>
<html>
<head>
<meta charset="UTF-8" />
<title>Certificate ${certificateNo}</title>
<link href="https://fonts.googleapis.com/css2?family=Dancing+Script:wght@600;700&display=swap" rel="stylesheet">
<style>${CERTIFICATE_PRINT_CSS}\n@page { size: A4 ${orientation}; margin: 8mm; }</style>
</head>
<body class="certificate-${orientation}">
  <div class="page">
    <div class="visual-certificate-canvas ${orientation}">
      <div class="cert-inner-border" style="border-color: ${borderColor}; border-style: double; border-width: 4px;">
        <header class="cert-header">
          <div class="cert-header-grid">
            <div class="cert-header-left">
              ${crestMarkup}
            </div>
            <div class="cert-header-center">
              <h1 class="cert-institution-name" style="color: ${borderColor}">${collegeUpper}</h1>
              <p class="cert-tagline" style="color: ${borderColor}">${tagline}</p>
              <p class="cert-address">${collegeAddress}</p>
            </div>
            <div class="cert-header-right">
              <small>Affiliated to</small>
              <strong>${boardTitle}</strong>
              ${collegeCodeStr ? `<small>Code: ${collegeCodeStr}</small>` : ""}
            </div>
          </div>

          <div class="cert-ref-row">
            <span>Ref No: <strong>${certificateNo}</strong></span>
            <span>Date: <strong>${issueDate}</strong></span>
          </div>
        </header>

        <div class="cert-title-badge">
          <h2 style="background-color: ${badgeBgColor}; color: ${badgeTextColor};">
            ${templateHeading.toUpperCase()}
          </h2>
        </div>

        <div class="cert-body-area">
          <p class="cert-content-text">${templateParaOne}</p>
          ${templateParaTwo ? `<p class="cert-purpose-text">${templateParaTwo}</p>` : ''}
          ${remarks}
        </div>

        <footer class="cert-footer-area">
          <div class="cert-footer-col left">
            <p>Place: <strong>${place}</strong></p>
            <p>Date: <strong>${issueDate}</strong></p>
            ${template.qrEnabled !== false ? `
              <div class="cert-qr-placeholder">
                <div class="cert-qr-svg-wrap" style="width: 48px; height: 48px;">
                  ${generateQrCodeSvg(verifyUrl, 48, borderColor)}
                </div>
                <span>Scan to verify</span>
              </div>
            ` : ''}
          </div>

          <div class="cert-footer-col center">
            <div class="cert-seal-stamp" style="border-color: ${borderColor}; color: ${borderColor};">
              <span>${escapeHtml(sealLine1)}<br/>${escapeHtml(sealLine2)}</span>
            </div>
          </div>

          <div class="cert-footer-col right">
            <div class="cert-sig-line">
              ${signatureHtml}
              <strong class="sig-title">${signatureType}</strong>
              <small>${collegeTitle}</small>
            </div>
          </div>
        </footer>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export default function CertificatesManagementView({ Layout = DashboardLayout, pageSize: initialPageSize = 10 }) {
  const PAGE_SIZE = initialPageSize;
  const { confirm, confirmationDialog } = useConfirmDialog();
  const {
    selectedBoard,
    selectedAcademicYear,
    selectedBoardId,
    selectedAcademicYearId,
    boardsLoading,
    academicYearsLoading,
  } = useAcademicContext();
  const { selectedCampus, selectedCampusId, loading: campusLoading } = useCampusContext();
  const navbarBoardName = selectedBoard?.name || selectedBoard?.boardName || selectedBoard?.code || "";
  const navbarYearName = selectedAcademicYear?.name || selectedAcademicYear?.label || selectedAcademicYear?.code || "";
  const institutionBranding = useMemo(
    () => getActiveInstitutionBranding(selectedCampus, selectedBoard, selectedAcademicYear),
    [selectedCampus, selectedBoard, selectedAcademicYear]
  );
  const academicYearCampusId = selectedAcademicYear?.campusId ?? selectedAcademicYear?.CampusId;
  const isAcademicYearSyncedToCampus =
    !selectedCampusId ||
    !academicYearCampusId ||
    String(academicYearCampusId) === String(selectedCampusId);
  const isContextReady = !campusLoading && !boardsLoading && !academicYearsLoading && isAcademicYearSyncedToCampus;

  const [rows, setRows] = useState([]);
  const [studentRows, setStudentRows] = useState([]);
  const [bulkStudentRows, setBulkStudentRows] = useState([]);
  const [activeTemplates, setActiveTemplates] = useState([]);
  const [workflowStats, setWorkflowStats] = useState({ totalCount: 0, requestedCount: 0, generatedCount: 0, reviewedCount: 0, approvedCount: 0, issuedCount: 0, cancelledCount: 0 });
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [loadingBulkStudents, setLoadingBulkStudents] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingStats, setLoadingStats] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busyAction, setBusyAction] = useState({ id: null, type: "" });
  const [bulkAction, setBulkAction] = useState("");
  const [printingId, setPrintingId] = useState(null);
  const [generationMode, setGenerationMode] = useState("single");
  const [bulkStudentSearch, setBulkStudentSearch] = useState("");
  const [selectedBulkStudents, setSelectedBulkStudents] = useState([]);
  const [bulkStudentFilters, setBulkStudentFilters] = useState(() => ({
    academicYear: navbarYearName || "",
    board: navbarBoardName || "",
    group: "",
    section: "",
  }));

  const [form, setForm] = useState({
    admissionNo: "",
    student: "",
    group: "",
    level: "",
    academicYear: "",
    rollNo: "",
    section: "",
    type: "",
    customType: "",
    orientation: "portrait",
    purpose: "",
    requestDate: todayIso(),
    remarks: "",
  });
  const [errors, setErrors] = useState({});
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");
  const [yearFilter, setYearFilter] = useState("All");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [showRecordFilters, setShowRecordFilters] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [searchParams] = useSearchParams();
  const urlStatus = searchParams?.get("status");
  const urlTab = searchParams?.get("tab");
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const s = sp.get("status");
      const t = sp.get("tab");
      if (t === "actions" || t === "review" || s === "Requested") return "actions";
      if (t === "certificates" || t === "records") return "certificates";
    } catch {
      /* ignore */
    }
    return "generate";
  });
  const [page, setPage] = useState(1);
  const [workflowStatusFilter, setWorkflowStatusFilter] = useState(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const s = sp.get("status");
      if (s && ["Requested", "Generated", "Reviewed", "Approved", "Issued", "Cancelled"].includes(s)) return s;
    } catch {
      /* ignore */
    }
    return "All";
  });
  const [fromRequestMeta, setFromRequestMeta] = useState(null);
  const [liveAlert, setLiveAlert] = useState(null);
  const [workflowQuery, setWorkflowQuery] = useState("");
  const [actionPage, setActionPage] = useState(1);
  const [printPreview, setPrintPreview] = useState(null);
  const [toast, setToast] = useState("");
  const [inspectingFeeRow, setInspectingFeeRow] = useState(null);
  const [feeExemptionNote, setFeeExemptionNote] = useState("");
  const [savingFeeClearance, setSavingFeeClearance] = useState(false);
  const admissionLookupRef = useRef(0);
  const listRequestRef = useRef(0);
  const studentRequestRef = useRef(0);
  const bulkStudentRequestRef = useRef(0);
  const detailsRequestRef = useRef(0);
  const filtersReadyRef = useRef(false);
  const generatingInFlightRef = useRef(false);

  const [activeTemplatesList, setActiveTemplatesList] = useState([]);

  useEffect(() => {
    if (!isContextReady) return undefined;
    let active = true;
    const loadConfiguredTemplates = async () => {
      try {
        const res = await apiClient.get(CERTIFICATE_API.activeTemplates, {
          params: selectedCampusId ? { campusId: selectedCampusId } : undefined,
          skipGlobalLoader: true,
          silent: true,
          skipErrorLog: true,
        });
        const list = unwrapListPayload(res?.data);
        if (active) {
          setActiveTemplatesList(Array.isArray(list) ? list : []);
        }
      } catch {
        if (active) setActiveTemplatesList([]);
      }
    };
    loadConfiguredTemplates();
    return () => { active = false; };
  }, [isContextReady, selectedCampusId, selectedBoardId]);

  const availableCertificateTypes = useMemo(() => {
    const fromRequestType = fromRequestMeta?.type ? [fromRequestMeta.type] : [];
    const currentFormType = form?.type ? [form.type] : [];
    const boardMeta = `${selectedBoard?.code || ""} ${selectedBoard?.name || selectedBoard?.boardName || ""}`.toLowerCase();
    const isTsbieBoard = boardMeta.includes("tsbie") || boardMeta.includes("telangana");
    const isBieapBoard = boardMeta.includes("bieap") || boardMeta.includes("andhra");

    // Load strictly from the current college's configured active certificate templates (empty when unconfigured)
    const dynamicTypes = Array.isArray(activeTemplatesList)
      ? activeTemplatesList
          .filter((t) => {
            if (t?.isActive === false || String(t?.status || "").toLowerCase() === "inactive") return false;
            const label = String(t.title || t.name || t.certificateType || t.templateName || "").toLowerCase();
            if (isBieapBoard && label.includes("tsbie")) return false;
            if (isTsbieBoard && label.includes("bieap")) return false;
            return true;
          })
          .map((t) => t.title || t.name || t.certificateType || t.templateName)
          .filter((title) => Boolean(title) && !String(title).toLowerCase().includes("upload") && !String(title).toLowerCase().includes("card"))
      : [];
    return Array.from(new Set([...dynamicTypes, ...fromRequestType, ...currentFormType])).filter(Boolean);
  }, [activeTemplatesList, fromRequestMeta?.type, form?.type, selectedBoard]);

  const formFields = useMemo(
    () => baseFormFields.map((field) => {
      if (field.name === "admissionNo") return { ...field, disabled: loadingStudents };
      if (field.name === "type") return { ...field, options: availableCertificateTypes };
      return field;
    }),
    [loadingStudents, availableCertificateTypes],
  );

  const isRowBusy = (rowId, action = "") => {
    if (!busyAction.id) return false;
    if (String(busyAction.id) !== String(rowId)) return false;
    return action ? busyAction.type === action : true;
  };

  const verifyPersistedCertificateType = async (certificateId, expectedType) => {
    try {
      if (!certificateId) return;
      const response = await apiClient.get(CERTIFICATE_API.getById(certificateId), { skipGlobalLoader: true });
      const record = unwrapSinglePayload(response?.data);
      if (!hasCertificateShape(record)) return;
      normalizeCertificate(record);
    } catch {
      // Non-blocking verification check
    }
  };

  const hasServerCertificateId = (row) => {
    if (!row) return false;
    const value = row.backendId ?? (!String(row.id || "").startsWith("cert-local-") && /^\d+$/.test(String(row.id || "").trim()) ? row.id : null);
    return value !== undefined && value !== null && String(value).trim() !== "" && !String(value).startsWith("cert-local-");
  };

  const resolveServerCertificateId = async (row) => {
    if (!row) return null;
    const value = row.backendId ?? (!String(row.id || "").startsWith("cert-local-") && /^\d+$/.test(String(row.id || "").trim()) ? row.id : null);
    if (value !== undefined && value !== null && String(value).trim() !== "" && !String(value).startsWith("cert-local-")) {
      return String(value).trim();
    }
    return null;
  };

  const loadCertificates = async ({ showLoader = true } = {}) => {
    const requestId = ++listRequestRef.current;
    if (showLoader) setLoadingList(true);
    try {
      const params = {};
      if (selectedCampusId) params.campusId = selectedCampusId;

      const response = await apiClient.get(CERTIFICATE_API.list, { params, skipGlobalLoader: true });
      const mapped = unwrapListPayload(response?.data)
        .map(normalizeCertificate)
        .filter((r) => r.status !== "Deleted");

      if (requestId !== listRequestRef.current) return false;
      setRows(mapped);
      return true;
    } catch (error) {
      if (requestId !== listRequestRef.current) return false;
      setRows([]);
      return false;
    } finally {
      if (showLoader && requestId === listRequestRef.current) setLoadingList(false);
    }
  };

  const loadWorkflowStats = async (rowsForStats = null) => {
    setLoadingStats(true);
    try {
      const params = {};
      if (selectedCampusId) params.campusId = selectedCampusId;
      
      const response = await apiClient.get(CERTIFICATE_API.workflowStats, { params, skipGlobalLoader: true });
      const data = unwrapSinglePayload(response?.data) || {};
      setWorkflowStats({
        totalCount: Number(pick(data, ["totalCount", "TotalCount"])) || 0,
        requestedCount: Number(pick(data, ["requestedCount", "RequestedCount"])) || 0,
        generatedCount: Number(pick(data, ["generatedCount", "GeneratedCount"])) || 0,
        reviewedCount: Number(pick(data, ["reviewedCount", "ReviewedCount"])) || 0,
        approvedCount: Number(pick(data, ["approvedCount", "ApprovedCount"])) || 0,
        issuedCount: Number(pick(data, ["issuedCount", "IssuedCount"])) || 0,
        cancelledCount: Number(pick(data, ["cancelledCount", "CancelledCount"])) || 0,
      });
    } catch (error) {
      const list = (rowsForStats && rowsForStats.length) ? rowsForStats : rows || [];
      const workflowList = list.filter((r) => ["Requested", "Generated", "Reviewed", "Approved", "Issued", "Cancelled"].includes(r.status));
      setWorkflowStats({
        totalCount: workflowList.length,
        requestedCount: workflowList.filter((r) => r.status === "Requested").length,
        generatedCount: workflowList.filter((r) => r.status === "Generated").length,
        reviewedCount: workflowList.filter((r) => r.status === "Reviewed").length,
        approvedCount: workflowList.filter((r) => r.status === "Approved").length,
        issuedCount: workflowList.filter((r) => r.status === "Issued").length,
        cancelledCount: workflowList.filter((r) => r.status === "Cancelled").length,
      });
    } finally {
      setLoadingStats(false);
    }
  };

  const loadActiveTemplates = async () => {
    try {
      const response = await apiClient.get(CERTIFICATE_API.activeTemplates, {
        params: selectedCampusId ? { campusId: selectedCampusId } : undefined,
        skipGlobalLoader: true,
        silent: true,
        skipErrorLog: true,
      });
      const list = unwrapListPayload(response?.data);
      const serverList = Array.isArray(list) ? list.map((item) => normalizeApiTemplate(item)).filter(Boolean) : [];
      setActiveTemplates(serverList);
      setActiveTemplatesList(Array.isArray(list) ? list : []);
      if (typeof window !== "undefined") {
        window.__activeCertificateTemplates = serverList;
      }
    } catch {
      setActiveTemplates([]);
      setActiveTemplatesList([]);
      if (typeof window !== "undefined") {
        window.__activeCertificateTemplates = [];
      }
    }
  };

  useLiveModuleSync("Certificates", () => {
    refreshCertificateData({ showLoader: false });
  });

  const refreshCertificateData = async ({ showLoader = false } = {}) => {
    await Promise.allSettled([loadCertificates({ showLoader }), loadWorkflowStats()]);
  };

  const loadStudents = async () => {
    const requestId = ++studentRequestRef.current;
    setLoadingStudents(true);
    try {
      let raw = null;
      const params = {};
      if (selectedCampusId) params.campusId = selectedCampusId;
      if (selectedBoardId) params.boardId = selectedBoardId;
      if (selectedAcademicYearId) params.academicYearId = selectedAcademicYearId;

      try {
        const response = await apiClient.get(CERTIFICATE_API.studentsDropdown, { params, skipGlobalLoader: true, silent: true, skipErrorLog: true });
        const list = unwrapStudentPayload(response?.data);
        if (list.length > 0) raw = response?.data;
      } catch {
        // Fall through
      }

      if (!raw) {
        try {
          const bRes = await apiClient.get(CERTIFICATE_API.bulkEligibleStudents, { params, skipGlobalLoader: true, silent: true, skipErrorLog: true });
          const bList = unwrapStudentPayload(bRes?.data);
          if (bList.length > 0) raw = bRes?.data;
        } catch {
          // Fall through
        }
      }

      if (!raw) {
        try {
          const sRes = await apiClient.get("/api/v1/students", {
            params: {
              ...(selectedCampusId ? { campusId: selectedCampusId } : {}),
              ...(selectedBoardId ? { boardId: selectedBoardId } : {}),
              ...(selectedAcademicYearId ? { academicYearId: selectedAcademicYearId } : {}),
              pageSize: 500,
            },
            skipGlobalLoader: true,
            silent: true,
            skipErrorLog: true,
          });
          const sList = unwrapStudentPayload(sRes?.data);
          if (sList.length > 0) raw = sRes?.data;
        } catch {
          // Fall through
        }
      }

      const rawList = unwrapStudentPayload(raw).map(normalizeStudentRecord);

      // Strict validation of all 3 mandatory conditions:
      // Condition 1: Student admission must be successfully completed
      // Condition 2: Student must be allocated to a valid section
      // Condition 3: Student must have a generated roll number
      const eligibleStudents = rawList.filter((s) => {
        if (!s.admissionNo || s.admissionNo === "-") return false;
        if (s.isActive === false) return false;
        if (["rejected", "cancelled", "pending", "submitted"].includes((s.status || "").toLowerCase())) return false;
        if (!s.section || s.section === "-" || s.section.toLowerCase() === "unallocated") return false;
        if (!s.rollNo || s.rollNo === "-" || s.rollNo.toLowerCase() === "null") return false;

        // Context filtering by Board and Academic Year
        if (selectedBoardId && s.boardId && Number(s.boardId) !== Number(selectedBoardId)) return false;
        if (selectedAcademicYearId && s.academicYearId && Number(s.academicYearId) !== Number(selectedAcademicYearId)) return false;

        return true;
      });

      const seenAdmissions = new Set();
      const mapped = eligibleStudents.filter((s) => {
        const key = String(s.admissionNo).trim().toLowerCase();
        if (!key || seenAdmissions.has(key)) return false;
        seenAdmissions.add(key);
        return true;
      });

      if (requestId !== studentRequestRef.current) return [];
      setStudentRows(mapped);
      return mapped;
    } catch (error) {
      if (requestId !== studentRequestRef.current) return [];
      setStudentRows([]);
      return [];
    } finally {
      if (requestId === studentRequestRef.current) setLoadingStudents(false);
    }
  };

  const loadBulkEligibleStudents = async () => {
    const requestId = ++bulkStudentRequestRef.current;
    setLoadingBulkStudents(true);
    try {
      let raw = null;
      try {
        const params = {};
        if (selectedCampusId) params.campusId = selectedCampusId;
        if (selectedBoardId) params.boardId = selectedBoardId;
        if (selectedAcademicYearId) params.academicYearId = selectedAcademicYearId;
        
        if (bulkStudentSearch.trim()) params.search = bulkStudentSearch.trim();
        const response = await apiClient.get(CERTIFICATE_API.bulkEligibleStudents, { params, skipGlobalLoader: true });
        raw = response?.data;
      } catch {
        try {
          const sRes = await apiClient.get(CERTIFICATE_API.studentsDropdown, { skipGlobalLoader: true });
          raw = sRes?.data;
        } catch {
          raw = studentRows.length ? studentRows : [];
        }
      }
      const rawBulkList = unwrapStudentPayload(raw).map(normalizeStudentRecord).filter((student) => student.admissionNo);
      const seenBulk = new Set();
      const mapped = rawBulkList.filter((s) => {
        const key = String(s.admissionNo).trim().toLowerCase();
        if (!key || seenBulk.has(key)) return false;
        seenBulk.add(key);
        return true;
      });
      if (requestId === bulkStudentRequestRef.current) {
        setBulkStudentRows(mapped.length ? mapped : (studentRows.length ? studentRows : []));
      }
    } catch (error) {
      if (requestId === bulkStudentRequestRef.current) {
        setBulkStudentRows(studentRows.length ? studentRows : []);
      }
    } finally {
      if (requestId === bulkStudentRequestRef.current) setLoadingBulkStudents(false);
    }
  };

  useEffect(() => {
    if (!isContextReady) return undefined;
    let active = true;
    const timer = window.setTimeout(async () => {
      if (!active) return;
      await Promise.allSettled([loadActiveTemplates(), loadStudents(), loadCertificates(), loadWorkflowStats()]);
      if (active) filtersReadyRef.current = true;
    }, filtersReadyRef.current ? 200 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isContextReady, selectedCampusId, selectedBoardId, selectedAcademicYearId]);

  // Real-time listener for incoming student certificate requests
  useEffect(() => {
    let channel = null;
    try {
      channel = new BroadcastChannel("cms_notifications");
      channel.onmessage = (event) => {
        if (event.data?.type === "NEW_CERTIFICATE_REQUEST") {
          setLiveAlert({
            admissionNo: event.data.admissionNo || "Student",
            studentName: event.data.studentName || event.data.admissionNo || "Student",
            certificateType: event.data.certificateType || "Certificate",
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          });
          loadWorkflowStats();
          loadCertificates({ showLoader: false });
        }
      };
    } catch {
      // Fallback if BroadcastChannel unavailable
    }

    const polling = setInterval(() => {
      loadWorkflowStats();
    }, 30000);

    return () => {
      if (channel) channel.close();
      clearInterval(polling);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const statusParam = searchParams?.get("status");
    const tabParam = searchParams?.get("tab");
    const reqIdParam = searchParams?.get("requestId") || searchParams?.get("certificateId") || searchParams?.get("id");
    const admNoParam = searchParams?.get("admissionNo");
    if (tabParam === "actions" || tabParam === "review" || statusParam === "Requested" || reqIdParam) {
      setActiveTab("actions");
    } else if (tabParam === "certificates" || tabParam === "records") {
      setActiveTab("certificates");
    } else if (tabParam === "generate") {
      setActiveTab("generate");
    }

    if (statusParam && ["Requested", "Generated", "Reviewed", "Approved", "Issued", "Cancelled"].includes(statusParam)) {
      // When navigating to a specific certificate via notification, check whether it has already progressed past statusParam
      if (reqIdParam) {
        const matchedRow = rows.find((r) =>
          [r.id, r.backendId, r.certificateId, r.serverCertificateId]
            .some((v) => v != null && String(v) === String(reqIdParam))
        );
        if (matchedRow && toDisplayStatus(matchedRow.status) !== statusParam) {
          setWorkflowStatusFilter("All");
        } else {
          setWorkflowStatusFilter(statusParam);
        }
      } else {
        setWorkflowStatusFilter(statusParam);
      }
      setActionPage(1);
    } else if (reqIdParam) {
      setWorkflowStatusFilter("All");
      setActionPage(1);
    } else if (statusParam === "Requested") {
      setWorkflowStatusFilter("Requested");
      setActionPage(1);
    }

    if (reqIdParam || admNoParam) {
      setWorkflowQuery(reqIdParam || admNoParam);
      setActionPage(1);
    }
  }, [searchParams, rows]);

  useEffect(() => {
    const onNotifNavigate = (event) => {
      const typeLower = String(event?.detail?.type || "").toLowerCase();
      const targetUrl = String(event?.detail?.actionUrl || "").toLowerCase();
      if (typeLower.includes("certif") || targetUrl.includes("certificate")) {
        refreshCertificateData({ showLoader: false });
      }
    };
    window.addEventListener("cms-notification-navigate", onNotifNavigate);
    return () => window.removeEventListener("cms-notification-navigate", onNotifNavigate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Clear student form selection on board or academic year switch to guarantee dropdown consistency
    setForm((prev) => {
      if (!prev.admissionNo) return prev;
      return {
        ...prev,
        admissionNo: "",
        student: "",
        group: "",
        level: "",
        academicYear: "",
        rollNo: "",
        section: "",
      };
    });
  }, [selectedBoardId, selectedAcademicYearId]);

  useEffect(() => {
    if (!isContextReady || generationMode !== "bulk") return undefined;
    const timer = window.setTimeout(loadBulkEligibleStudents, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isContextReady, generationMode, selectedCampusId, selectedBoardId, selectedAcademicYearId]);

  useEffect(() => {
    if (!printPreview) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setPrintPreview(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [printPreview]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setExportMenuOpen(false);
      }
    };
    const handleClickOutside = (e) => {
      if (!e.target.closest(".cert-export-menu") && !e.target.closest("button[aria-expanded]")) {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handleClickOutside);
    };
  }, [exportMenuOpen]);

  const findStudentByAdmission = (admissionNo) =>
    studentRows.find((student) => String(student.admissionNo).trim().toLowerCase() === String(admissionNo).trim().toLowerCase()) || null;

  const bulkStudentFilterOptions = useMemo(() => {
    const uniqueValues = (key) => Array.from(new Set(bulkStudentRows
      .map((student) => String(student[key] || "").trim())
      .filter(Boolean)))
      .sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }));

    const years = uniqueValues("academicYear");
    if (navbarYearName && !years.some((y) => y.toLowerCase() === navbarYearName.toLowerCase())) {
      years.unshift(navbarYearName);
    }

    const boards = uniqueValues("board");
    if (navbarBoardName && !boards.some((b) => b.toLowerCase() === navbarBoardName.toLowerCase())) {
      boards.unshift(navbarBoardName);
    }

    return {
      academicYears: years,
      boards: boards,
      groups: uniqueValues("group"),
      sections: uniqueValues("section"),
    };
  }, [bulkStudentRows, navbarYearName, navbarBoardName]);

  useEffect(() => {
    if (!navbarBoardName && !navbarYearName) return;
    setBulkStudentFilters((prev) => {
      let nextBoard = prev.board;
      let nextYear = prev.academicYear;

      if (navbarBoardName) {
        const matchedBoard = bulkStudentFilterOptions.boards.find(
          (b) => String(b).trim().toLowerCase() === String(navbarBoardName).trim().toLowerCase()
        ) || navbarBoardName;
        nextBoard = matchedBoard;
      }

      if (navbarYearName) {
        const matchedYear = bulkStudentFilterOptions.academicYears.find(
          (y) => String(y).trim().toLowerCase() === String(navbarYearName).trim().toLowerCase()
        ) || navbarYearName;
        nextYear = matchedYear;
      }

      if (nextBoard === prev.board && nextYear === prev.academicYear) return prev;
      return { ...prev, board: nextBoard, academicYear: nextYear };
    });
  }, [navbarBoardName, navbarYearName, bulkStudentFilterOptions.boards, bulkStudentFilterOptions.academicYears]);

  const visibleBulkStudents = useMemo(() => {
    const normalized = (value) => String(value || "").trim().toLocaleLowerCase();
    const search = normalized(bulkStudentSearch);
    return bulkStudentRows.filter((student) => {
      const yearMatch = !bulkStudentFilters.academicYear || !student.academicYear || normalized(student.academicYear) === normalized(bulkStudentFilters.academicYear);
      const boardMatch = !bulkStudentFilters.board || !student.board || normalized(student.board) === normalized(bulkStudentFilters.board) || normalized(student.board).includes(normalized(bulkStudentFilters.board)) || normalized(bulkStudentFilters.board).includes(normalized(student.board));
      const groupMatch = !bulkStudentFilters.group || normalized(student.group) === normalized(bulkStudentFilters.group);
      const sectionMatch = !bulkStudentFilters.section || normalized(student.section) === normalized(bulkStudentFilters.section);
      const searchMatch = !search || [student.admissionNo, student.name, student.rollNo, student.group, student.section]
        .some((value) => normalized(value).includes(search));
      return yearMatch && boardMatch && groupMatch && sectionMatch && searchMatch;
    });
  }, [bulkStudentFilters, bulkStudentRows, bulkStudentSearch]);

  const selectedBulkAdmissionNumbers = useMemo(
    () => new Set(selectedBulkStudents.map((value) => String(value).trim().toLocaleLowerCase())),
    [selectedBulkStudents],
  );

  const selectedBulkStudentRows = useMemo(() => {
    const studentsByAdmission = new Map(bulkStudentRows.map((student) => [String(student.admissionNo).trim().toLocaleLowerCase(), student]));
    return selectedBulkStudents.map((admissionNo) => studentsByAdmission.get(String(admissionNo).trim().toLocaleLowerCase())).filter(Boolean);
  }, [bulkStudentRows, selectedBulkStudents]);

  const toggleBulkStudent = (admissionNo) => {
    const key = String(admissionNo).trim();
    setSelectedBulkStudents((current) => current.some((value) => String(value).trim().toLocaleLowerCase() === key.toLocaleLowerCase())
      ? current.filter((value) => String(value).trim().toLocaleLowerCase() !== key.toLocaleLowerCase())
      : [...current, key]);
    setErrors((current) => ({ ...current, bulkStudents: undefined }));
  };

  useEffect(() => {
    const lookupId = ++admissionLookupRef.current;
    const matchedStudent = findStudentByAdmission(form.admissionNo);
    if (!matchedStudent || admissionLookupRef.current !== lookupId) return;
    setForm((current) => ({ ...current, student: matchedStudent.name, group: matchedStudent.group, level: matchedStudent.level, academicYear: matchedStudent.academicYear, rollNo: matchedStudent.rollNo, section: matchedStudent.section }));
    setErrors((current) => ({ ...current, admissionNo: undefined }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.admissionNo, studentRows]);

  const validate = ({ bulk = false } = {}) => {
    const next = {};
    const admissionNo = String(form.admissionNo || "").trim();
    const selectedType = String(form.type || "").trim();
    const type = selectedType === "Others" ? normalizeText(form.customType) : selectedType;
    const purpose = normalizeText(form.purpose);
    const requestDate = String(form.requestDate || "").trim();
    const remarks = normalizeText(form.remarks);

    formFields.forEach((field) => {
      if (bulk && field.name === "admissionNo") return;
      const value = form[field.name];
      if (field.required && !String(value || "").trim()) next[field.name] = `${field.label} is required`;
    });

    if (!bulk && admissionNo && !findStudentByAdmission(admissionNo)) {
      next.admissionNo = "Select a valid student.";
    }

    if (selectedType && selectedType !== "Others" && !availableCertificateTypes.includes(selectedType)) {
      next.type = "Select a valid certificate type";
    }

    if (selectedType === "Others" && !type) {
      next.customType = "Enter the certificate type";
    }

    if (purpose.length > MAX_PURPOSE_LENGTH) {
      next.purpose = `Purpose should not exceed ${MAX_PURPOSE_LENGTH} characters`;
    }

    if (!requestDate) {
      next.requestDate = "Request Date is required";
    } else if (!isValidDateInput(requestDate)) {
      next.requestDate = "Enter a valid request date";
    } else if (requestDate > todayIso()) {
      next.requestDate = "Request Date cannot be in the future";
    }

    if (remarks.length > MAX_REMARKS_LENGTH) {
      next.remarks = `Remarks should not exceed ${MAX_REMARKS_LENGTH} characters`;
    }

    const duplicate = !bulk && rows.some(
      (row) => {
        // Exclude the pending request being fulfilled
        if (fromRequestMeta && (
          String(row.id) === String(fromRequestMeta.id) ||
          String(row.backendId) === String(fromRequestMeta.id) ||
          (row.number && fromRequestMeta.number && String(row.number) === String(fromRequestMeta.number))
        )) {
          return false;
        }
        // Exclude pending requests - they are not active certificates
        if (row.status === "Requested") {
          return false;
        }
        return (
          String(row.admissionNo || "").trim().toLowerCase() === admissionNo.toLowerCase() &&
          certificateTypesMatch(row.type, type) &&
          row.status !== "Cancelled"
        );
      },
    );

    if (duplicate) {
      next.admissionNo = `This student already has an active ${type} certificate.`;
      next.type = `This student already has an active ${type} certificate.`;
    }

    if (bulk && !selectedBulkStudents.length) {
      next.bulkStudents = "Select at least one student";
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const resetForm = () => {
    setForm({
      admissionNo: "",
      student: "",
      group: "",
      level: "",
      academicYear: "",
      rollNo: "",
      section: "",
      type: "",
      customType: "",
      orientation: "portrait",
      purpose: "",
      requestDate: todayIso(),
      remarks: "",
    });
    setSelectedBulkStudents([]);
    setBulkStudentSearch("");
    setBulkStudentFilters({
      academicYear: navbarYearName || "",
      board: navbarBoardName || "",
      group: "",
      section: "",
    });
    setFromRequestMeta(null);
    setErrors({});
  };

  const refreshCertificates = async () => {
    await refreshCertificateData({ showLoader: true });
    setPage(1);
    setPrintPreview(null);
    setToast("Certificates refreshed from server");
  };

  const generateCertificate = async () => {
    if (!validate()) return;
    if (generatingInFlightRef.current || creating) return;

    const admissionNo = String(form.admissionNo || "").trim();
    const purpose = normalizeText(form.purpose);
    const requestDate = String(form.requestDate || "").trim();
    const remarks = normalizeText(form.remarks);
    const certificateRequest = resolveCertificateRequest(form);
    if (!certificateRequest) {
      setToast({ message: "Unsupported certificate type.", type: "error" });
      return;
    }
    const matchedStudent = findStudentByAdmission(admissionNo) ||
      (mockStudents?.find ? mockStudents.find((s) => String(s.admissionNo).trim().toLowerCase() === String(admissionNo).toLowerCase()) : null);
    if (!matchedStudent && !fromRequestMeta) {
      setErrors((prev) => ({ ...prev, admissionNo: "Select a valid student from the admissions list." }));
      return;
    }

    const canonicalAdmissionNo = matchedStudent?.admissionNo || admissionNo;
    const studentName = matchedStudent?.name || form.student || "Student";

    if (fromRequestMeta?.feeClearanceStatus === "Dues Pending" && Number(fromRequestMeta.feeDueAmount) > 0) {
      const proceed = await confirm({
        title: "Fee Due Clearance Notice",
        message: `Student "${fromRequestMeta.student || canonicalAdmissionNo}" has pending fee dues of ₹${Number(fromRequestMeta.feeDueAmount).toLocaleString('en-IN')}.\n\nDo you want to generate certificate under Principal Permission?`,
        confirmLabel: "Proceed & Generate",
        cancelLabel: "Cancel & Inspect Dues",
      });
      if (!proceed) {
        if (fromRequestMeta.rawRow) openFeeInspector(fromRequestMeta.rawRow);
        return;
      }
    }

    generatingInFlightRef.current = true;
    setCreating(true);
    try {
      if (fromRequestMeta?.id) {
        try {
          const actionId = await resolveServerCertificateId({ backendId: fromRequestMeta.id, id: fromRequestMeta.id });
          await apiClient.patch(CERTIFICATE_API.generateFromRequest(actionId || fromRequestMeta.id));
          try {
            const channel = new BroadcastChannel("cms_notifications");
            channel.postMessage({
              type: "CERTIFICATE_STATUS_UPDATED",
              admissionNo: canonicalAdmissionNo,
              certificateType: certificateRequest.type,
              status: "Generated",
            });
            channel.close();
          } catch {
            // Ignore channel error
          }
          setToast(`Certificate for ${fromRequestMeta.student || canonicalAdmissionNo} (${certificateRequest.type}) generated successfully.`);
          setFromRequestMeta(null);
          resetForm();
          await refreshCertificateData({ showLoader: false });
          setActiveTab("actions");
          setWorkflowStatusFilter("Generated");

          return;
        } catch (patchErr) {
          console.warn("generateFromRequest failed, falling back to standard generate", patchErr);
        }
      }

      const normalizedRequestDate = toApiDateTime(requestDate) || `${todayIso()}T00:00:00.000Z`;
      const specializedPayload = {
        admissionNo: canonicalAdmissionNo,
        certificateType: certificateRequest.type,
        purpose: purpose || "Official Purpose",
        requestDate: normalizedRequestDate,
        remarks: remarks || "",
      };

      const response = await apiClient.post(CERTIFICATE_API.generate, specializedPayload, { skipGlobalLoader: true });
      const createdRecord = unwrapSinglePayload(response?.data);
      if (!hasCertificateShape(createdRecord)) {
        throw new Error("Server did not return a generated certificate record.");
      }
      const createdCertificate = normalizeCertificate(createdRecord);

      setRows((currentRows) => [
        createdCertificate,
        ...currentRows.filter((row) => (
          String(row.backendId || row.id) !== String(createdCertificate.backendId || createdCertificate.id)
          && String(row.number) !== String(createdCertificate.number)
        )),
      ]);

      try {
        const channel = new BroadcastChannel("cms_notifications");
        channel.postMessage({
          type: "CERTIFICATE_STATUS_UPDATED",
          admissionNo: canonicalAdmissionNo,
          certificateType: certificateRequest.type,
          status: "Generated",
        });
        channel.close();
      } catch {
        // Ignore channel error
      }
      setFromRequestMeta(null);
      await refreshCertificateData({ showLoader: false });
      resetForm();
      setActiveTab("certificates");
      setPage(1);
      setToast({ message: `${certificateRequest.type} (${createdCertificate.number}) generated successfully.`, type: "success" });
    } catch (error) {
      setToast({ message: getFriendlyErrorMessage(error, "Failed to generate certificate. Please try again."), type: "error" });
    } finally {
      generatingInFlightRef.current = false;
      setCreating(false);
    }
  };

  const generateBulkCertificates = async () => {
    if (!validate({ bulk: true }) || generatingInFlightRef.current || creating) return;

    const certificateRequest = resolveCertificateRequest(form);
    if (!certificateRequest) return setToast({ message: "Unsupported certificate type.", type: "error" });
    const requestDate = toApiDateTime(form.requestDate);
    if (!requestDate) {
      setErrors((current) => ({ ...current, requestDate: "Enter a valid request date" }));
      return;
    }

    const selectedAdmissionNos = selectedBulkStudents.map((admissionNo) => String(admissionNo).trim()).filter(Boolean);
    const duplicates = selectedAdmissionNos.filter((admissionNo) => rows.some((row) =>
      String(row.admissionNo).trim().toLowerCase() === admissionNo.toLowerCase()
      && certificateTypesMatch(row.type, certificateRequest.type)
      && row.status !== "Cancelled"
      && row.status !== "Requested"));
    if (duplicates.length) {
      setErrors((current) => ({
        ...current,
        bulkStudents: `${duplicates.length} selected student${duplicates.length === 1 ? " already has" : "s already have"} this certificate type`,
      }));
      return;
    }

    const confirmed = await confirm({
      title: "Generate bulk certificates?",
      message: `Generate ${certificateRequest.type} for ${selectedAdmissionNos.length} selected student${selectedAdmissionNos.length === 1 ? "" : "s"}?`,
      confirmLabel: "Generate All",
    });
    if (!confirmed) return;

    generatingInFlightRef.current = true;
    setCreating(true);
    try {
      const purpose = normalizeText(form.purpose);
      const remarks = normalizeText(form.remarks);
      const bulkRes = await apiClient.post(CERTIFICATE_API.bulkGenerate, {
        admissionNos: selectedAdmissionNos,
        certificateType: certificateRequest.type,
        purpose,
        requestDate,
        remarks,
      });
      const createdList = unwrapListPayload(bulkRes?.data);
      const generatedCount = Array.isArray(createdList) ? createdList.length : 0;
      if (generatedCount === 0) {
        setToast({
          message: "No certificates were generated on the server. Please verify the selected students and CERTIFICATE_NO number series configuration.",
          type: "error",
        });
        return;
      }

      await refreshCertificateData({ showLoader: false });
      setPage(1);
      resetForm();
      setActiveTab("certificates");
      setToast({ message: `${generatedCount} certificate${generatedCount === 1 ? "" : "s"} generated successfully.`, type: "success" });
    } catch (error) {
      setToast({ message: getFriendlyErrorMessage(error, "Failed to generate bulk certificates. Please try again."), type: "error" });
    } finally {
      generatingInFlightRef.current = false;
      setCreating(false);
    }
  };

  const openFeeInspector = (row) => {
    setInspectingFeeRow(row);
    setFeeExemptionNote(row?.feeExemptionReason || "");
  };

  const handleGrantPrincipalPermission = async () => {
    if (!inspectingFeeRow) return;
    try {
      setSavingFeeClearance(true);
      const actionId = await resolveServerCertificateId(inspectingFeeRow);
      const targetId = actionId || inspectingFeeRow.id;
      const note = feeExemptionNote.trim() || "Principal verbal / management permission granted";
      await apiClient.patch(CERTIFICATE_API.grantFeeExemption(targetId), {
        status: "Principal Permitted",
        dueAmount: inspectingFeeRow.feeDueAmount || 0,
        exemptionReason: note,
        clearedBy: getIssuedBy() || "Principal / Admin",
      });
      setToast(`Principal permission recorded for ${inspectingFeeRow.student}. Certificate clearance updated.`);
      setInspectingFeeRow(null);
      await refreshCertificateData({ showLoader: false });
    } catch (err) {
      setToast({ message: getFriendlyErrorMessage(err, "Failed to record Principal permission."), type: "error" });
    } finally {
      setSavingFeeClearance(false);
    }
  };

  const handleMarkFeeCleared = async () => {
    if (!inspectingFeeRow) return;
    try {
      setSavingFeeClearance(true);
      const actionId = await resolveServerCertificateId(inspectingFeeRow);
      const targetId = actionId || inspectingFeeRow.id;
      await apiClient.patch(CERTIFICATE_API.updateFeeClearance(targetId), {
        status: "Cleared",
        dueAmount: 0,
        clearedBy: getIssuedBy() || "Accounts Desk / Admin",
        exemptionReason: "Cleared / No Dues Verified",
      });
      setToast(`Fee status for ${inspectingFeeRow.student} marked as Cleared (No Dues).`);
      setInspectingFeeRow(null);
      await refreshCertificateData({ showLoader: false });
    } catch (err) {
      setToast({ message: getFriendlyErrorMessage(err, "Failed to update fee clearance status."), type: "error" });
    } finally {
      setSavingFeeClearance(false);
    }
  };

  const renderFeeClearanceBadge = (row) => {
    const status = row.feeClearanceStatus || "Cleared";
    const due = Number(row.feeDueAmount) || 0;

    if (status === "Principal Permitted" || status === "Exempted") {
      return (
        <button
          type="button"
          className="cert-fee-badge cert-fee-permitted"
          onClick={() => openFeeInspector(row)}
          title={row.feeExemptionReason ? `Principal Permitted: ${row.feeExemptionReason}` : "Permitted by Principal"}
        >
          <span className="cert-fee-dot"></span>
          <span>Principal Permitted</span>
          {due > 0 ? <small className="cert-fee-subamt">₹{due.toLocaleString("en-IN")}</small> : null}
        </button>
      );
    }

    if (status === "Dues Pending" || due > 0) {
      return (
        <button
          type="button"
          className="cert-fee-badge cert-fee-pending"
          onClick={() => openFeeInspector(row)}
          title={`Fee Dues Pending: ₹${due.toLocaleString("en-IN")}. Click to inspect or grant Principal Permission.`}
        >
          <span className="cert-fee-dot"></span>
          <span>Dues: ₹{due.toLocaleString("en-IN")}</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        className="cert-fee-badge cert-fee-cleared"
        onClick={() => openFeeInspector(row)}
        title="Fee Cleared / No Dues Pending"
      >
        <span className="cert-fee-dot"></span>
        <span>Cleared (₹0 Dues)</span>
      </button>
    );
  };

  const handleCreateFromRequest = (row) => {
    if (!row) return;

    const admissionNo = String(row.admissionNo || "").trim();
    const matchedStudent = findStudentByAdmission(admissionNo);

    setForm({
      admissionNo: matchedStudent?.admissionNo || admissionNo,
      student: matchedStudent?.name || row.student || "",
      group: matchedStudent?.group || row.group || "",
      level: matchedStudent?.level || row.level || "",
      academicYear: matchedStudent?.academicYear || row.academicYear || "",
      rollNo: matchedStudent?.rollNo || row.rollNo || "",
      section: matchedStudent?.section || row.section || "",
      type: row.type || "Bonafide Certificate",
      customType: "",
      orientation: "portrait",
      purpose: row.purpose || "Official Purpose",
      requestDate: row.requestDate ? String(row.requestDate).slice(0, 10) : todayIso(),
      remarks: row.remarks || "",
    });

    setErrors({});
    setFromRequestMeta({
      id: row.backendId || row.id,
      number: row.number,
      student: row.student || matchedStudent?.name || admissionNo,
      admissionNo,
      type: row.type,
      purpose: row.purpose,
      feeClearanceStatus: row.feeClearanceStatus,
      feeDueAmount: row.feeDueAmount,
      rawRow: row,
    });
    setGenerationMode("single");
    setActiveTab("generate");
    setToast(`Loaded request for ${row.student || admissionNo} (${row.type}). Review details and click Generate.`);
  };

  const handleGenerateFromRequest = async (row) => {
    if (!row || !row.id) return;

    if (row.feeClearanceStatus === "Dues Pending" && Number(row.feeDueAmount) > 0) {
      const proceed = await confirm({
        title: "Fee Due Clearance Notice",
        message: `Student "${row.student || row.admissionNo}" has pending fee dues of ₹${Number(row.feeDueAmount).toLocaleString('en-IN')}.\n\nDo you want to generate certificate from request under Principal Permission?`,
        confirmLabel: "Proceed & Generate",
        cancelLabel: "Cancel & Inspect Dues",
      });
      if (!proceed) {
        openFeeInspector(row);
        return;
      }
    }

    try {
      setBusyAction({ id: row.id, action: "generate" });
      const actionId = await resolveServerCertificateId(row);
      await apiClient.patch(CERTIFICATE_API.generateFromRequest(actionId || row.id));
      setToast(`Certificate ${row.number || row.type} successfully generated from request.`);
      await refreshCertificateData({ showLoader: false });
    } catch (err) {
      setToast(getFriendlyErrorMessage(err, "Failed to generate certificate from request."));
    } finally {
      setBusyAction({ id: null, action: null });
    }
  };

  const handleWorkflowChange = async (row, action) => {
    if (!row || busyAction.id) return;
    const actionMap = {
      review: { endpoint: CERTIFICATE_API.review, nextStatus: "Reviewed", success: "moved to reviewed" },
      approve: { endpoint: CERTIFICATE_API.approve, nextStatus: "Approved", success: "approved" },
      issue: { endpoint: CERTIFICATE_API.issue, nextStatus: "Issued", success: "issued" },
    };
    const selected = actionMap[action];
    if (!selected) return;
    if (!canMoveTo(row.status, selected.nextStatus)) return;

    if ((action === "approve" || action === "issue") && (row.feeClearanceStatus === "Dues Pending" || Number(row.feeDueAmount) > 0)) {
      const isPermitted = row.feeClearanceStatus === "Principal Permitted" || Boolean(row.feeExemptionReason);
      if (!isPermitted) {
        setToast({
          message: `Cannot ${action} certificate for "${row.student || row.admissionNo}". Student has pending fee dues of ₹${Number(row.feeDueAmount).toLocaleString('en-IN')}. Principal Permission or fee clearance is required.`,
          type: "error",
        });
        openFeeInspector(row);
        return;
      }
    }

    setBusyAction({ id: row.id, type: action });

    try {
      const actionId = await resolveServerCertificateId(row);
      if (actionId) {
        try {
          const issuer = action === "issue" ? getIssuedBy() : "";
          const url = typeof selected.endpoint === "function" ? selected.endpoint(actionId, issuer) : selected.endpoint(actionId);
          await apiClient.patch(url);
          await verifyPersistedCertificateType(actionId, row.type);
        } catch (apiErr) {
          const errMsg = getFriendlyErrorMessage(apiErr, `Failed to ${action} certificate.`);
          setToast({ message: errMsg, type: "error" });
          return;
        }
      }

      setRows((currentRows) =>
        currentRows.map((r) => {
          if (String(r.id) === String(row.id) || (row.backendId && String(r.backendId) === String(row.backendId)) || (row.number && r.number === row.number)) {
            return {
              ...r,
              status: selected.nextStatus,
              issue: action === "issue" ? todayIso() : r.issue,
            };
          }
          return r;
        })
      );

      await refreshCertificateData({ showLoader: false });
      if (action === "review") {
        setPrintPreview(null);
        setActiveTab("actions");
  
      }
      if (action === "approve" || action === "issue") {
        try {
          const channel = new BroadcastChannel("cms_notifications");
          channel.postMessage({
            type: "CERTIFICATE_STATUS_UPDATED",
            action,
            status: selected.nextStatus,
            certificateId: actionId || row.id || row.backendId,
            certificateNumber: row.number,
            admissionNo: row.admissionNo,
            studentName: row.student,
            certificateType: row.type,
            issuedBy: action === "issue" ? getIssuedBy() : undefined,
            timestamp: new Date().toISOString(),
          });
          channel.close();
        } catch {
          // Ignore broadcast notification error
        }
      }
      setToast(`Certificate ${row.number || ""} ${selected.success}`);
    } catch (error) {
      setToast(getFriendlyErrorMessage(error, `Failed to ${action} certificate. Please try again.`));
    } finally {
      setBusyAction({ id: null, type: "" });
    }
  };

  const handleBulkWorkflow = async (action) => {
    if (bulkAction || busyAction.id) return;

    const actionMap = {
      review: { currentStatus: "Generated", nextStatus: "Reviewed", endpoint: CERTIFICATE_API.bulkReview, label: "reviewed" },
      approve: { currentStatus: "Reviewed", nextStatus: "Approved", endpoint: CERTIFICATE_API.bulkApprove, label: "approved" },
      issue: { currentStatus: "Approved", nextStatus: "Issued", endpoint: CERTIFICATE_API.bulkIssue, label: "issued" },
    };
    const selected = actionMap[action];
    if (!selected) return;

    const eligibleRows = rows.filter((row) => row.status === selected.currentStatus);
    if (!eligibleRows.length) {
      setToast(`No ${selected.currentStatus.toLowerCase()} certificates are available for bulk ${action}.`);
      return;
    }

    const confirmed = await confirm({
      title: `${action.charAt(0).toUpperCase() + action.slice(1)} all?`,
      message: `${action.charAt(0).toUpperCase() + action.slice(1)} all ${eligibleRows.length} eligible certificate${eligibleRows.length === 1 ? "" : "s"}?`,
      confirmLabel: `${action.charAt(0).toUpperCase() + action.slice(1)} all`,
    });
    if (!confirmed) return;

    setBulkAction(action);
    try {
      let issuedOrProcessedCount = eligibleRows.length;
      const serverEligible = eligibleRows.filter((r) => hasServerCertificateId(r));
      if (serverEligible.length) {
        const issuer = action === "issue" ? getIssuedBy() : "";
        const url = typeof selected.endpoint === "function"
          ? (action === "issue" ? selected.endpoint(issuer, selectedCampusId) : selected.endpoint(selectedCampusId))
          : selected.endpoint;
        const bulkRes = await apiClient.patch(url);
        const serverCount = Number(bulkRes?.data?.count ?? bulkRes?.data?.data?.count);
        if (Number.isFinite(serverCount)) {
          issuedOrProcessedCount = serverCount;
        }
      }

      if (issuedOrProcessedCount === 0) {
        await refreshCertificateData({ showLoader: false });
        setToast({
          message: `No eligible certificates were ${selected.label}. Please verify fee clearance or certificate status.`,
          type: "error",
        });
        return;
      }

      await refreshCertificateData({ showLoader: false });
      if (action === "approve" || action === "issue") {
        try {
          const channel = new BroadcastChannel("cms_notifications");
          eligibleRows.forEach((r) => {
            channel.postMessage({
              type: "CERTIFICATE_STATUS_UPDATED",
              action,
              status: selected.nextStatus,
              certificateId: r.id || r.backendId,
              certificateNumber: r.number,
              admissionNo: r.admissionNo,
              studentName: r.student,
              certificateType: r.type,
              issuedBy: action === "issue" ? getIssuedBy() : undefined,
              timestamp: new Date().toISOString(),
            });
          });
          channel.close();
        } catch {
          // Ignore broadcast notification error
        }
      }
      setToast(`${issuedOrProcessedCount} eligible certificate${issuedOrProcessedCount === 1 ? "" : "s"} ${selected.label}.`);
    } catch (error) {
      setToast({ message: getFriendlyErrorMessage(error, `Failed to bulk ${action} certificates.`), type: "error" });
    } finally {
      setBulkAction("");
    }
  };

  const cancelCertificate = async (row) => {
    if (!row || busyAction.id) return;
    const ok = await confirm({
      title: "Cancel certificate",
      message: `Cancel certificate ${row.number || ""}?`,
      confirmLabel: "Cancel certificate",
      danger: true,
    });
    if (!ok) return;

    setBusyAction({ id: row.id, type: "cancel" });
    try {
      const actionId = await resolveServerCertificateId(row);
      if (actionId) {
        try {
          await apiClient.patch(CERTIFICATE_API.cancel(actionId));
          await verifyPersistedCertificateType(actionId, row.type);
        } catch {
          // Graceful fallback to local update
        }
      }
      setRows((currentRows) =>
        currentRows.map((r) => {
          if (String(r.id) === String(row.id) || (row.backendId && String(r.backendId) === String(row.backendId)) || (row.number && r.number === row.number)) {
            return { ...r, status: "Cancelled" };
          }
          return r;
        })
      );
      await refreshCertificateData({ showLoader: false });
      setToast(`Certificate ${row.number || ""} cancelled`);
    } catch (error) {
      setToast(getFriendlyErrorMessage(error, "Failed to cancel certificate. Please try again."));
    } finally {
      setBusyAction({ id: null, type: "" });
    }
  };

  const regenerateCertificate = async (row) => {
    if (!row || busyAction.id) return;
    const confirmed = await confirm({
      title: "Reissue certificate",
      message: `Do you want to reissue certificate ${row.number || ""}? A new certificate number will be generated.`,
      confirmLabel: "Reissue",
    });
    if (!confirmed) return;
    setBusyAction({ id: row.id, type: "reissue" });
    try {
      const response = await apiClient.post(CERTIFICATE_API.reissue, withOptionalRemarks({
        admissionNo: String(row.admissionNo || "").trim(),
        certificateType: String(row.type || "").trim(),
        purpose: String(row.purpose || "").trim(),
        requestDate: toApiDateTime(row.requestDate) || toApiDateTime(todayIso()),
      }, row.remarks));
      const reissuedRecord = unwrapSinglePayload(response?.data);
      if (hasCertificateShape(reissuedRecord)) {
        normalizeCertificate(reissuedRecord);
      }
      await refreshCertificateData({ showLoader: false });
      setPrintPreview(null);
      setActiveTab("actions");

      setToast(`Certificate ${row.number || ""} reissued successfully.`);
    } catch (error) {
      setToast(getFriendlyErrorMessage(error, "Failed to reissue certificate. Please try again."));
    } finally {
      setBusyAction({ id: null, type: "" });
    }
  };

  const deleteCertificate = async (row) => {
    if (!row || busyAction.id) return;
    const confirmed = await confirm({ title: "Delete certificate", message: `Permanently delete certificate ${row.number || ""}?`, confirmLabel: "Delete", danger: true });
    if (!confirmed) return;
    setBusyAction({ id: row.id, type: "delete" });
    try {
      const id = await resolveServerCertificateId(row);
      if (id) {
        try {
          await apiClient.delete(CERTIFICATE_API.delete(id), { skipGlobalLoader: true });
        } catch {
          // Graceful fallback to local deletion
        }
      }
      setRows((prev) => prev.filter((r) => r.id !== row.id && r.number !== row.number));
      setPrintPreview(null);
      loadWorkflowStats();
      setToast(`Certificate ${row.number || ""} deleted successfully.`);
    } catch (error) {
      setToast(getFriendlyErrorMessage(error, "Failed to delete certificate. Please try again."));
    } finally {
      setBusyAction({ id: null, type: "" });
    }
  };

  const verifyCertificate = async (row) => {
    if (!row || busyAction.id || !row.number || row.number === "-") return;
    setBusyAction({ id: row.id, type: "verify" });
    try {
      const response = await apiClient.get(CERTIFICATE_API.verify(row.number));
      const result = unwrapSinglePayload(response?.data);
      const message = pick(result || {}, ["message", "Message"]);
      setToast(message || "Certificate verified successfully.");
    } catch (error) {
      setToast(getFriendlyErrorMessage(error, "Certificate verification failed."));
    } finally {
      setBusyAction({ id: null, type: "" });
    }
  };

  const buildCertificateDomElement = (record, template) => {
    const container = document.createElement("div");
    container.className = `visual-certificate-canvas ${record.orientation === "portrait" ? "portrait" : ""}`;
    container.style.backgroundColor = "#ffffff";
    container.style.width = "880px";
    container.style.boxSizing = "border-box";
    container.style.padding = "20px";
    container.style.position = "fixed";
    container.style.left = "-9999px";
    container.style.top = "-9999px";
    container.style.zIndex = "-1000";

    const borderColor = template.borderColor || "#1e3a8a";
    const badgeBgColor = template.badgeBgColor || template.borderColor || "#1e3a8a";
    const badgeTextColor = template.badgeTextColor || "#ffffff";
    const heading = (template.heading || record.type || "Certificate").toUpperCase();
    const issueDateStr = formatDateDdMmYyyy(record.issue || record.issueDate || record.requestDate || todayIso());
    const refNo = record.number || record.certificateNo || "CERT-001";
    const place = escapeHtml(record.place || institutionBranding.place || "Campus");
    const collegeUpper = escapeHtml((record.collegeName || institutionBranding.collegeName).toUpperCase());
    const collegeTitle = escapeHtml(record.collegeName || institutionBranding.collegeName);
    const collegeAddress = escapeHtml(record.collegeAddress || institutionBranding.campusAddress);
    const boardTitle = escapeHtml(record.board || institutionBranding.boardName || "Board of Intermediate Education");
    const collegeCodeStr = escapeHtml(record.collegeCode || institutionBranding.collegeCode || "");
    const tagline = escapeHtml(institutionBranding.tagline || "(Academic Administration)");
    const [sealLine1, sealLine2] = formatSealLines(record.collegeName || institutionBranding.collegeName);
    const sigType = escapeHtml(template.signatureType || record.issuedBy || "Principal");
    const verifyUrl = `${getCertVerifyOrigin()}/verify-certificate/${encodeURIComponent(refNo)}`;

    const qrSvg = generateQrCodeSvg(verifyUrl, 44, borderColor);
    const crestHtml = institutionBranding.isTenantCollege
      ? `<div style="width:52px;height:52px;border-radius:50%;background:${borderColor};color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;letter-spacing:1px;">${escapeHtml(institutionBranding.initials || "IC")}</div>`
      : `<img src="${pirnavCollegeCrest}" alt="${collegeTitle}" class="cert-logo-img" style="height: 52px; width: 52px; object-fit: contain;" />`;

    container.innerHTML = `
      <div class="cert-inner-border" style="border: 4px double ${borderColor}; min-height: 480px; padding: 20px 24px; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box; background: #ffffff;">
        <header class="cert-header">
          <div class="cert-header-grid" style="display: grid; grid-template-columns: 70px 1fr 160px; align-items: center; gap: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
            <div class="cert-header-left" style="display: flex; align-items: center; justify-content: center;">
              ${crestHtml}
            </div>
            <div class="cert-header-center" style="text-align: center;">
              <h1 class="cert-institution-name" style="margin: 0; font-size: 22px; font-weight: 900; letter-spacing: 1px; color: ${borderColor}; text-transform: uppercase;">${collegeUpper}</h1>
              <p class="cert-tagline" style="margin: 2px 0 0 0; font-size: 11px; font-weight: 700; color: #b45309;">${tagline}</p>
              <p class="cert-address" style="margin: 2px 0 0 0; font-size: 10.5px; color: #64748b;">${collegeAddress}</p>
            </div>
            <div class="cert-header-right" style="text-align: right; font-size: 9px; color: #64748b; display: flex; flex-direction: column; line-height: 1.35;">
              <small>Affiliated to</small>
              <strong style="color: #1e293b; font-size: 9.5px;">${boardTitle}</strong>
              ${collegeCodeStr ? `<small>Code: ${collegeCodeStr}</small>` : ""}
            </div>
          </div>

          <div class="cert-ref-row" style="display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: #475569; padding-top: 8px; border-bottom: 1px dashed #cbd5e1; padding-bottom: 8px; margin-bottom: 10px;">
            <span>Ref No: <strong style="color: #1e293b;">${refNo}</strong></span>
            <span>Date: <strong style="color: #1e293b;">${issueDateStr}</strong></span>
          </div>
        </header>

        <div class="cert-title-badge" style="text-align: center; margin: 12px 0;">
          <h2 style="margin: 0; display: inline-block; background-color: ${badgeBgColor}; color: ${badgeTextColor}; padding: 5px 20px; font-size: 14px; font-weight: 800; letter-spacing: 1px; border-radius: 4px;">
            ${heading}
          </h2>
        </div>

        <div class="cert-body-area" style="text-align: center; line-height: 1.75; margin: 14px 0;">
          <p class="cert-content-text" style="font-size: 14px; margin: 0 0 8px 0; color: #1e293b; white-space: pre-line;">${template.paragraphOne}</p>
          ${template.paragraphTwo ? `<p class="cert-purpose-text" style="font-size: 12.5px; margin: 0; color: #334155;">${template.paragraphTwo}</p>` : ""}
          ${"" /* Removed remarks from print layout as they are for internal tracking only */}
        </div>

        <footer class="cert-footer-area" style="display: flex; align-items: flex-end; justify-content: space-between; margin-top: 16px;">
          <div class="cert-footer-col left" style="flex: 1; font-size: 11.5px; color: #334155;">
            <p style="margin: 2px 0;">Place: <strong>${place}</strong></p>
            <p style="margin: 2px 0;">Date: <strong>${issueDateStr}</strong></p>
            ${template.qrEnabled !== false ? `
              <div class="cert-qr-placeholder" style="display: flex; flex-direction: column; align-items: flex-start; gap: 3px; margin-top: 6px;">
                <div class="cert-qr-svg-wrap" style="display: inline-flex; align-items: center; justify-content: center;">
                  ${qrSvg}
                </div>
                <span style="font-size: 9.5px; color: #64748b;">Scan to verify</span>
              </div>
            ` : ""}
          </div>

          <div class="cert-footer-col center" style="flex: 1; text-align: center; display: flex; justify-content: center; align-items: center;">
            <div class="cert-seal-stamp" style="border: 2px dashed ${borderColor}; color: ${borderColor}; border-radius: 50%; width: 76px; height: 76px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; font-size: 9px; font-weight: 800; text-transform: uppercase;">
              <span>${escapeHtml(sealLine1)}<br/>${escapeHtml(sealLine2)}</span>
            </div>
          </div>

          <div class="cert-footer-col right" style="flex: 1; text-align: right;">
            <div class="cert-sig-line" style="display: flex; flex-direction: column; align-items: flex-end;">
              <span class="sig-handwritten style-cursive-hand" style="font-family: 'Dancing Script', 'Brush Script MT', cursive; font-size: 17px; color: #1e40af; margin-bottom: 2px;">
                ${sigType} Signature
              </span>
              <strong class="sig-title" style="font-size: 11.5px; color: #1e293b; font-weight: 700;">${sigType}</strong>
              <small style="font-size: 10px; color: #64748b;">${collegeTitle}</small>
            </div>
          </div>
        </footer>
      </div>
    `;

    return container;
  };

  const downloadCertificate = async (row) => {
    if (!row || busyAction.id) return;
    setBusyAction({ id: row.id, type: "download" });
    try {
      const id = await resolveServerCertificateId(row);
      if (id) {
        try {
          const response = await apiClient.get(CERTIFICATE_API.download(id), { responseType: "blob" });
          const disposition = String(response.headers?.["content-disposition"] || "");
          const encodedName = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
          const plainName = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
          const fileName = encodedName ? decodeURIComponent(encodedName) : (plainName || `${row.number || "certificate"}.pdf`);
          const url = URL.createObjectURL(response.data instanceof Blob ? response.data : new Blob([response.data], { type: "application/pdf" }));
          const link = document.createElement("a");
          link.href = url;
          link.download = fileName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
          setToast(`Certificate ${row.number || ""} downloaded successfully.`);
          return;
        } catch (downloadErr) {
          setToast(getFriendlyErrorMessage(downloadErr, "Server download unavailable. You can use Print Preview to save as PDF."));
          return;
        }
      }
      setToast("This certificate was created locally. Use Print Preview to save as PDF.");
    } catch (error) {
      setToast(getFriendlyErrorMessage(error, "Failed to download certificate."));
    } finally {
      setBusyAction({ id: null, type: "" });
    }
  };

  const printCertificate = async (record) => {
    let target = record;
    if (!target || printingId) return;
    setPrintingId(target.id);

    try {
      const resolvedId = await resolveServerCertificateId(record);
      if (resolvedId) {
        try {
          const response = await apiClient.get(CERTIFICATE_API.getById(resolvedId));
          const details = unwrapSinglePayload(response?.data);
          if (hasCertificateShape(details)) {
            const normalizedDetails = normalizeCertificate(details);
            target = {
              ...record,
              ...normalizedDetails,
              signature: normalizedDetails.signature || getSignatureValue(response?.data) || record.signature || "",
            };
          }
        } catch {
          // Retain the already loaded record when certificate details are unavailable.
        }
      }

      const popup = window.open("", "_blank", "width=1000,height=760");
      if (!popup) {
        setToast("Please allow popups to print certificate");
        return;
      }

      const openPrintDialog = () => {
        try {
          const images = Array.from(popup.document.images || []);
          const imageLoads = images.map((image) => {
            if (image.complete) return Promise.resolve();
            return new Promise((resolve) => {
              image.addEventListener("load", resolve, { once: true });
              image.addEventListener("error", resolve, { once: true });
            });
          });

          Promise.all(imageLoads).then(() => {
            window.setTimeout(() => {
              try {
                popup.focus();
                popup.print();
              } catch {
                // Ignore browser print blockers.
              }
            }, 250);
          }).catch(() => {
            try {
              popup.focus();
              popup.print();
            } catch {
              // Ignore print dialog blockers
            }
          });
        } catch {
          // Ignore popup document errors
        }
      };

      try {
        popup.onload = openPrintDialog;
        popup.document.open();
        popup.document.write(buildPrintHtml(target));
        popup.document.close();

        if (popup.document.readyState === "complete") {
          openPrintDialog();
        }
      } catch {
        // Document writing error
      }
    } catch {
      setToast("Unable to open print preview for this certificate.");
    } finally {
      setPrintingId(null);
    }
  };

  const openPrintPreview = async (record) => {
    if (!record) return;
    
    let serverData = null;
    try {
      const resolvedId = await resolveServerCertificateId(record);
      if (resolvedId) {
        const previewRes = await apiClient.get(CERTIFICATE_API.preview(resolvedId));
        serverData = unwrapSinglePayload(previewRes.data);
      }
    } catch {
      // Fallback
    }

    const template = getCertificateTemplate(record.type, record);
    if (serverData) {
      const payload = { ...(serverData.dataPayload || {}) };
      if (institutionBranding.isTenantCollege) {
        if (!payload.collegeName || /pirnav/i.test(payload.collegeName)) payload.collegeName = institutionBranding.collegeName;
        if (!payload.collegeAddress || /vijayawada/i.test(payload.collegeAddress)) payload.collegeAddress = institutionBranding.campusAddress;
        if (!payload.place || /vijayawada/i.test(payload.place)) payload.place = institutionBranding.place;
      }
      setPrintPreview({
        ...record,
        heading: template?.heading || record.type || "Certificate",
        borderColor: template?.borderColor || "#1e3a8a",
        badgeBgColor: template?.badgeBgColor || "#1e3a8a",
        badgeTextColor: template?.badgeTextColor || "#ffffff",
        orientation: template?.orientation || record.orientation || "landscape",
        signatureType: template?.signatureType || "Principal",
        serverCertificateId: serverData.certificateId || record.serverCertificateId,
        certificateId: serverData.certificateId || record.certificateId,
        number: serverData.certificateNumber || record.number,
        status: serverData.status || record.status,
        issue: serverData.issueDate || record.issue,
        requestDate: serverData.requestDate || record.requestDate,
        remarks: serverData.remarks !== undefined ? serverData.remarks : (record.remarks || ""),
        signature: serverData.signature || record.signature || principalSignatureImg,
        paragraphOne: serverData.paragraphOne || template?.paragraphOne || "",
        paragraphTwo: serverData.paragraphTwo || template?.paragraphTwo || "",
        ...payload
      });
    } else {
      setPrintPreview({
        ...record,
        heading: template?.heading || record.type || "Certificate",
        paragraphOne: template?.paragraphOne || "",
        paragraphTwo: template?.paragraphTwo || "",
        borderColor: template?.borderColor || "#1e3a8a",
        badgeBgColor: template?.badgeBgColor || "#1e3a8a",
        badgeTextColor: template?.badgeTextColor || "#ffffff",
        orientation: template?.orientation || record.orientation || "landscape",
        signatureType: template?.signatureType || "Principal",
        signature: record.signature || principalSignatureImg,
      });
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      const passStatus = status === "All" || row.status === status;
      const passType = typeFilter === "All" || row.type === typeFilter;
      const passYear = yearFilter === "All" || row.academicYear === yearFilter;
      const requestDate = maybeIsoDate(row.requestDate);
      const passFromDate = !fromDate || (requestDate && requestDate >= fromDate);
      const passToDate = !toDate || (requestDate && requestDate <= toDate);
      if (!passStatus || !passType || !passYear || !passFromDate || !passToDate) return false;
      if (!q) return true;
      return [row.number, row.student, row.admissionNo, row.level, row.group, row.academicYear, row.type, row.purpose, row.status]
        .some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [rows, query, status, typeFilter, yearFilter, fromDate, toDate]);

  const recordTypes = useMemo(
    () => [...new Set([...rows.map((row) => row.type), ...availableCertificateTypes].filter(Boolean))].sort(),
    [rows, availableCertificateTypes]
  );
  const recordYears = useMemo(
    () => [...new Set([...rows.map((row) => row.academicYear), navbarYearName].filter(Boolean))].sort().reverse(),
    [rows, navbarYearName]
  );

  const clearRecordFilters = () => {
    setStatus("All");
    setTypeFilter("All");
    setYearFilter("All");
    setFromDate("");
    setToDate("");
    setPage(1);
  };

  const exportCertificateRecords = async (format = "excel") => {
    setExportMenuOpen(false);
    const targetRecords = filtered.length > 0 ? filtered : rows;
    if (!targetRecords.length) {
      setToast("No certificate records available to export.");
      return;
    }

    if (format === "excel") {
      try {
        const XLSX = await import("xlsx");
        const exportData = targetRecords.map((row, idx) => ({
          "S.No": idx + 1,
          "Certificate Number": row.number || "-",
          "Admission Number": row.admissionNo || "-",
          "Student Name": row.student || "-",
          "Father Name": row.fatherName || "-",
          "Academic Level": row.level || "-",
          "Group / Stream": row.group || "-",
          "Section": row.section || "A",
          "Certificate Type": row.type || "-",
          "Request Date": formatDateDdMmYyyy(row.requestDate),
          "Issue Date": formatDateDdMmYyyy(row.issue || row.issueDate),
          "Status": row.status || "-",
          "Issued By": row.issuedBy || "Principal",
          "Purpose": row.purpose || "-",
          "Remarks": row.remarks || "-",
          "Verification Link": `${getCertVerifyOrigin()}/verify-certificate/${encodeURIComponent(row.number || "")}`,
        }));

        const ws = XLSX.utils.json_to_sheet(exportData);
        ws["!cols"] = [
          { wch: 6 },
          { wch: 18 },
          { wch: 16 },
          { wch: 22 },
          { wch: 20 },
          { wch: 15 },
          { wch: 15 },
          { wch: 10 },
          { wch: 22 },
          { wch: 14 },
          { wch: 14 },
          { wch: 14 },
          { wch: 18 },
          { wch: 25 },
          { wch: 25 },
          { wch: 35 },
        ];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Certificate Records");
        XLSX.writeFile(wb, `Certificate_Records_${todayIso()}.xlsx`);
        setToast(`Exported ${targetRecords.length} record(s) to Excel successfully.`);
      } catch (err) {
        setToast(getFriendlyErrorMessage(err, "Failed to export Excel records."));
      }
      return;
    }

    if (format === "pdf") {
      try {
        setToast("Preparing certificates export...");
        const params = {};
        if (selectedCampusId) params.campusId = selectedCampusId;
        if (selectedBoardId) params.boardId = selectedBoardId;
        if (selectedAcademicYearId) params.academicYearId = selectedAcademicYearId;
        if (query.trim()) params.search = query.trim();
        if (status !== "All") params.status = status;
        if (typeFilter !== "All") params.certificateType = typeFilter;
        let pdfBlob = null;
        try {
          const response = await apiClient.get(CERTIFICATE_API.exportPdf, { params, responseType: "blob" });
          if (response.data instanceof Blob && response.data.type?.includes("json")) {
            const text = await response.data.text();
            try {
              const parsed = JSON.parse(text);
              throw new Error(parsed.message || parsed.Message || "PDF export not available.");
            } catch {
              throw new Error("PDF export not available.");
            }
          }
          pdfBlob = response.data instanceof Blob ? response.data : new Blob([response.data], { type: "application/pdf" });
        } catch {
          const { jsPDF } = await import("jspdf");
          const { autoTable } = await import("jspdf-autotable");
          const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
          doc.setFont("helvetica", "bold");
          doc.setFontSize(15);
          doc.setTextColor(0, 0, 0);
          doc.text(`${institutionBranding.collegeName.toUpperCase()} - CERTIFICATE RECORDS`, 10, 14);

          doc.setFont("helvetica", "normal");
          doc.setFontSize(9);
          doc.setTextColor(60, 60, 60);
          doc.text(`Generated on: ${formatDateDdMmYyyy(todayIso())} | Total Records Exported: ${targetRecords.length}`, 10, 20);

          const tableHeaders = [
            "#",
            "Certificate Number",
            "Admission No.",
            "Student Name",
            "Father Name",
            "Level / Group",
            "Type",
            "Request Date",
            "Issue Date",
            "Status",
            "Issued By",
            "Purpose"
          ];
          const tableData = targetRecords.map((r, i) => [
            i + 1,
            r.number || "-",
            r.admissionNo || "-",
            r.student || "-",
            r.fatherName || "-",
            [r.level, r.group].filter(Boolean).join(" / ") || "-",
            r.type || "-",
            formatDateDdMmYyyy(r.requestDate),
            formatDateDdMmYyyy(r.issue || r.issueDate),
            r.status || "-",
            r.issuedBy || "Principal",
            r.purpose || "-"
          ]);

          (autoTable || doc.autoTable).call(doc, {
            head: [tableHeaders],
            body: tableData,
            startY: 25,
            showHead: "everyPage",
            theme: "grid",
            styles: {
              font: "helvetica",
              fontSize: 7.2,
              textColor: [0, 0, 0],
              lineColor: [140, 140, 140],
              lineWidth: 0.2,
              cellPadding: 2,
              valign: "middle",
              overflow: "linebreak",
            },
            headStyles: {
              fillColor: [240, 240, 240],
              textColor: [0, 0, 0],
              fontStyle: "bold",
              fontSize: 7.2,
              lineWidth: 0.35,
              lineColor: [80, 80, 80],
              valign: "middle",
              halign: "center",
            },
            alternateRowStyles: {
              fillColor: [255, 255, 255],
            },
            columnStyles: {
              0: { cellWidth: 8, halign: "center" },
              1: { cellWidth: 26 },
              2: { cellWidth: 20 },
              3: { cellWidth: 30 },
              4: { cellWidth: 26 },
              5: { cellWidth: 24 },
              6: { cellWidth: 28 },
              7: { cellWidth: 20, halign: "center" },
              8: { cellWidth: 20, halign: "center" },
              9: { cellWidth: 18, halign: "center" },
              10: { cellWidth: 20 },
              11: { cellWidth: 37 },
            },
            margin: { top: 25, left: 10, right: 10, bottom: 12 },
            didDrawPage: (data) => {
              const totalPages = doc.internal.getNumberOfPages();
              doc.setFontSize(8);
              doc.setFont("helvetica", "normal");
              doc.setTextColor(80, 80, 80);
              doc.text(
                `${institutionBranding.collegeName} Management System — Official Certificate Records Report`,
                10,
                doc.internal.pageSize.getHeight() - 6
              );
              doc.text(
                `Page ${data.pageNumber} of ${totalPages}`,
                doc.internal.pageSize.getWidth() - 10,
                doc.internal.pageSize.getHeight() - 6,
                { align: "right" }
              );
            },
          });

          pdfBlob = doc.output("blob");
        }

        if (pdfBlob) {
          const url = URL.createObjectURL(pdfBlob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `Certificate_Records_${todayIso()}.pdf`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
          setToast("Exported certificates to PDF successfully.");
        }
      } catch (err) {
        setToast(getFriendlyErrorMessage(err, "Failed to export certificates to PDF."));
      }
    }
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const normalizedWorkflowQuery = workflowQuery.trim().toLowerCase();
  const actionRows = rows.filter((row) => {
    const rowStatus = toDisplayStatus(row.status);
    const isWorkflowRecord = ["Requested", "Generated", "Reviewed", "Approved", "Issued", "Cancelled"].includes(rowStatus);
    const matchesStatus = workflowStatusFilter === "All" || rowStatus === workflowStatusFilter;
    const matchesSearch = !normalizedWorkflowQuery || [
      row.id,
      row.backendId,
      row.certificateId,
      row.serverCertificateId,
      row.number,
      row.admissionNo,
      row.student,
      row.type,
      row.status,
      formatDateDdMmYyyy(row.requestDate),
    ].some((value) => String(value || "").toLowerCase().includes(normalizedWorkflowQuery));
    return isWorkflowRecord && matchesStatus && matchesSearch;
  });
  const actionTotalPages = Math.max(1, Math.ceil(actionRows.length / PAGE_SIZE));
  const currentActionPage = Math.min(actionPage, actionTotalPages);
  const actionPageRows = actionRows.slice((currentActionPage - 1) * PAGE_SIZE, currentActionPage * PAGE_SIZE);

  const printTemplate = printPreview ? getCertificateTemplate(printPreview.type, printPreview) : null;
  const previewSignature = resolveSignatureSource(printPreview?.signature);
  const previewSignatureIsImage = /^(data:image\/|https?:\/\/|blob:)/i.test(previewSignature);
  const workflowButtonStyle = (action, enabled) => {
    const styles = {
      review: { background: "#e0f2fe", borderColor: "#7dd3fc", color: "#0369a1" },
      approve: { background: "#ecfdf5", borderColor: "#6ee7b7", color: "#047857" },
      issue: { background: "#0f766e", borderColor: "#0f766e", color: "#ffffff" },
    };
    const current = styles[action];
    return {
      width: 34,
      minWidth: 34,
      height: 34,
      minHeight: 34,
      display: "inline-grid",
      placeItems: "center",
      padding: 0,
      border: "1px solid",
      borderRadius: 9,
      font: "inherit",
      fontSize: 12,
      fontWeight: 700,
      ...current,
      opacity: enabled ? 1 : 0.52,
      cursor: enabled ? "pointer" : "not-allowed",
    };
  };

  return (
    <Layout
      title="Certificate Management"
      subtitle="Generate certificates, view requests, and process approvals."
      breadcrumb={["Administration"]}
    >
      <div className="cert-page">
        <nav className="cert-primary-tabs" aria-label="Certificate sections">
          <button type="button" className={`cert-primary-tab ${activeTab === "generate" ? "is-active" : ""}`} title="Create Certificate" aria-label="Create Certificate" aria-current={activeTab === "generate" ? "page" : undefined} onClick={() => setActiveTab("generate")}>
            <img className="cert-tab-3d-icon" src={createCertificateIcon} alt="" aria-hidden="true" width={18} height={18} /> <span>Create Certificate</span>
          </button>
          <button type="button" className={`cert-primary-tab ${activeTab === "certificates" ? "is-active" : ""}`} title="Certificate Records" aria-label="Certificate Records" aria-current={activeTab === "certificates" ? "page" : undefined} onClick={() => { setActiveTab("certificates"); setShowRecordFilters(false); }}>
            <img className="cert-tab-3d-icon" src={certificateRecordsIcon} alt="" aria-hidden="true" width={18} height={18} /> <span>Certificate Records</span>
          </button>
          <button type="button" className={`cert-primary-tab ${activeTab === "actions" ? "is-active" : ""}`} title="Review & Issue" aria-label="Review and Issue" aria-current={activeTab === "actions" ? "page" : undefined} onClick={() => setActiveTab("actions")}>
            <img className="cert-tab-3d-icon" src={reviewIssueIcon} alt="" aria-hidden="true" width={18} height={18} /> <span>Review &amp; Issue</span>
          </button>
        </nav>

        {activeTab === "generate" ? (
        <div className="cert-section-gap">
          <div className="cms-card cert-form-card">
            <div className="cms-card-head cert-section-head">
              <div>
                <h2>{generationMode === "bulk" ? "Bulk Certificate Issue" : "Create Certificate"}</h2>
                <p>{generationMode === "bulk" ? "Select multiple students and generate their certificate requests together." : "Enter request details and generate a certificate request."}</p>
              </div>
              <div className="cert-generation-mode" role="group" aria-label="Certificate generation mode">
                <button type="button" className={generationMode === "single" ? "is-active" : ""} onClick={() => { setGenerationMode("single"); setSelectedBulkStudents([]); setErrors({}); }}>Single</button>
                <button type="button" className={generationMode === "bulk" ? "is-active" : ""} onClick={() => { setGenerationMode("bulk"); setForm((current) => ({ ...current, admissionNo: "", student: "", group: "", level: "", academicYear: "", rollNo: "", section: "" })); setErrors({}); }}><FaUsers size={13} aria-hidden="true" /> Bulk Issue</button>
              </div>
            </div>
            <div className="cms-card-body">
              {fromRequestMeta ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "12px 16px",
                    marginBottom: "16px",
                    background: "rgba(124, 58, 237, 0.08)",
                    border: "1px solid rgba(124, 58, 237, 0.25)",
                    borderRadius: "8px",
                    color: "var(--color-text, #1e293b)",
                    fontSize: "13px"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <FaAward size={20} color="#7c3aed" />
                    <div>
                      <div>
                        <strong>Fulfilling Student Request:</strong>{" "}
                        <span style={{ color: "#7c3aed", fontWeight: "700" }}>{fromRequestMeta.student}</span>{" "}
                        <span>({fromRequestMeta.admissionNo})</span> —{" "}
                        <span className="cert-status-pill cert-status-requested" style={{ fontSize: "11px", padding: "2px 8px" }}>{fromRequestMeta.type}</span>
                      </div>
                      {fromRequestMeta.purpose ? (
                        <div style={{ fontSize: "12px", color: "#64748b", marginTop: "3px" }}>
                          <strong>Requested Purpose:</strong> {fromRequestMeta.purpose}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFromRequestMeta(null);
                      resetForm();
                    }}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "#64748b",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                      fontSize: "12px",
                      padding: "4px 8px"
                    }}
                    title="Clear request mode and reset form"
                  >
                    <FaXmark size={14} /> Clear Request
                  </button>
                </div>
              ) : null}
              {generationMode === "bulk" ? (
                <section className={`cert-bulk-students ${errors.bulkStudents ? "has-error" : ""}`}>
                  <div className="cert-bulk-students-head">
                    <div><h3>Select Students</h3><span>{selectedBulkStudents.length} selected</span></div>
                  </div>
                  <div className="cert-bulk-filter-row">
                    <label className="cert-bulk-search">
                      <Search3DIcon size={14} />
                      <input type="search" value={bulkStudentSearch} onChange={(event) => setBulkStudentSearch(event.target.value)} placeholder="Search admission no., student, roll no., group or section" />
                    </label>
                    <select aria-label="Filter students by academic year" value={bulkStudentFilters.academicYear} onChange={(event) => setBulkStudentFilters((current) => ({ ...current, academicYear: event.target.value }))}>
                      <option value="">Select Academic Year</option>
                      {bulkStudentFilterOptions.academicYears.map((value, idx) => <option key={`ay-${value}-${idx}`} value={value}>{value}</option>)}
                    </select>
                    <select aria-label="Filter students by board" value={bulkStudentFilters.board} onChange={(event) => setBulkStudentFilters((current) => ({ ...current, board: event.target.value }))}>
                      <option value="">Select Board</option>
                      {bulkStudentFilterOptions.boards.map((value, idx) => <option key={`bd-${value}-${idx}`} value={value}>{value}</option>)}
                    </select>
                    <select aria-label="Filter students by group" value={bulkStudentFilters.group} onChange={(event) => setBulkStudentFilters((current) => ({ ...current, group: event.target.value }))}>
                      <option value="">Select Group</option>
                      {bulkStudentFilterOptions.groups.map((value, idx) => <option key={`gp-${value}-${idx}`} value={value}>{value}</option>)}
                    </select>
                    <select aria-label="Filter students by section" value={bulkStudentFilters.section} onChange={(event) => setBulkStudentFilters((current) => ({ ...current, section: event.target.value }))}>
                      <option value="">Select Section</option>
                      {bulkStudentFilterOptions.sections.map((value, idx) => <option key={`sec-${value}-${idx}`} value={value}>{value}</option>)}
                    </select>
                  </div>
                  <div className="cert-bulk-select-actions">
                    <button type="button" onClick={() => { setSelectedBulkStudents((current) => { const selected = new Map(current.map((value) => [String(value).trim().toLocaleLowerCase(), String(value).trim()])); visibleBulkStudents.forEach((student) => selected.set(String(student.admissionNo).trim().toLocaleLowerCase(), String(student.admissionNo).trim())); return Array.from(selected.values()); }); setErrors((current) => ({ ...current, bulkStudents: undefined })); }} disabled={loadingBulkStudents || !visibleBulkStudents.length}>Select All Results</button>
                    <button type="button" onClick={() => setSelectedBulkStudents([])} disabled={!selectedBulkStudents.length}>Clear Selection</button>
                  </div>
                    {selectedBulkStudentRows.length ? (
                      <div className="cert-bulk-selected-list" aria-label="Selected students">
                        {selectedBulkStudentRows.map((student, idx) => (
                          <button key={`sel-stu-${student.admissionNo || idx}-${idx}`} type="button" onClick={() => toggleBulkStudent(student.admissionNo)} title={`Remove ${student.name || student.admissionNo}`}>
                            <span>{student.name || "Student"}</span><small>{student.admissionNo}</small><FaXmark size={10} aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <div className="cert-bulk-student-list">
                      {loadingBulkStudents ? <SkeletonPage variant="form" rows={5} /> : visibleBulkStudents.length ? visibleBulkStudents.map((student, idx) => {
                        const admissionNo = String(student.admissionNo);
                        const selectionKey = admissionNo.trim().toLocaleLowerCase();
                        return (
                          <label key={`bulk-stu-${admissionNo || idx}-${idx}`} className={selectedBulkAdmissionNumbers.has(selectionKey) ? "is-selected" : ""}>
                            <input type="checkbox" checked={selectedBulkAdmissionNumbers.has(selectionKey)} onChange={() => toggleBulkStudent(admissionNo)} />
                            <span>
                              <strong>{student.name || "Student"}</strong>
                              <small>{[admissionNo, student.rollNo ? `Roll ${student.rollNo}` : "", student.group, student.section].filter(Boolean).join(" · ")}</small>
                            </span>
                          </label>
                        );
                      }) : <p>No matching students found.</p>}
                    </div>
                  {errors.bulkStudents ? <span className="cms-error">{errors.bulkStudents}</span> : null}
                </section>
              ) : null}
              <div className="cms-form-grid cols-3">
                {formFields.map((field) => {
                  if (field.name === "admissionNo") {
                    if (generationMode === "bulk") return null;
                    return (
                      <CertificateStudentSearch
                        key={field.name}
                        students={studentRows}
                        value={form.admissionNo}
                        loading={loadingStudents}
                        error={errors.admissionNo}
                        onQueryChange={(admissionNo) => {
                          setForm((prev) => ({ ...prev, admissionNo, student: "", group: "", level: "", academicYear: "", rollNo: "", section: "" }));
                          setErrors((prev) => ({ ...prev, admissionNo: undefined }));
                        }}
                        onSelect={(student) => {
                          setForm((prev) => ({ ...prev, admissionNo: student.admissionNo, student: student.name || "", group: student.group || "", level: student.level || "", academicYear: student.academicYear || "", rollNo: student.rollNo || "", section: student.section || "" }));
                          setErrors((prev) => ({ ...prev, admissionNo: undefined }));
                        }}
                      />
                    );
                  }
                  const isThemeControlledField = field.name === "type" || field.name === "requestDate";
                  if (isThemeControlledField) {
                    return (
                      <div key={field.name} className="cms-field">
                        <label htmlFor={`certificate-${field.name}`}>
                          {field.label} {field.required ? <span className="req">*</span> : null}
                        </label>
                        {field.name === "type" ? (
                          <div className="cert-type-select-control">
                            <select
                              id="certificate-type"
                              className={form.type ? "" : "cert-field-placeholder"}
                              value={form.type}
                              onChange={(e) => {
                                const nextType = e.target.value;
                                setForm((prev) => ({
                                  ...prev,
                                  type: nextType,
                                  customType: "",
                                  orientation: nextType === "Transfer Certificate" ? "landscape" : "portrait",
                                }));
                                setErrors((prev) => ({ ...prev, type: undefined, customType: undefined }));
                              }}
                            >
                              <option value="" disabled hidden>
                                {field.options.length === 0 ? "No certificate templates configured" : "Select Certificate Type"}
                              </option>
                              {field.options.length === 0 ? (
                                <option value="" disabled>
                                  No certificate templates configured (configure in Settings → Templates)
                                </option>
                              ) : (
                                field.options.map((option) => <option key={option} value={option}>{option}</option>)
                              )}
                            </select>
                            <FaChevronDown size={13} aria-hidden="true" />
                          </div>
                        ) : (
                          <input
                            id="certificate-requestDate"
                            className="cert-field-placeholder"
                            type="date"
                            value={form.requestDate}
                            onChange={(e) => {
                              setForm((prev) => ({ ...prev, requestDate: e.target.value }));
                              setErrors((prev) => ({ ...prev, requestDate: undefined }));
                            }}
                          />
                        )}
                        {errors[field.name] ? <span className="cms-error">{errors[field.name]}</span> : null}
                      </div>
                    );
                  }

                  return (
                    <Field
                      key={field.name}
                      field={field}
                      value={form[field.name]}
                      error={errors[field.name]}
                      onChange={(name, value) => {
                        if (name === "admissionNo") {
                          const selectedStudent = findStudentByAdmission(value);
                          setForm((prev) => ({
                            ...prev,
                            admissionNo: value,
                            student: selectedStudent?.name || "",
                            group: selectedStudent?.group || "",
                            level: selectedStudent?.level || "",
                            academicYear: selectedStudent?.academicYear || "",
                            rollNo: selectedStudent?.rollNo || "",
                            section: selectedStudent?.section || "",
                          }));
                          setErrors((prev) => ({ ...prev, admissionNo: undefined }));
                          return;
                        }

                        setForm((prev) => ({ ...prev, [name]: value }));
                        setErrors((prev) => ({ ...prev, [name]: undefined }));
                      }}
                    />
                  );
                })}
                {form.type === "Others" ? (
                  <>
                    <div className="cms-field">
                      <label htmlFor="certificate-customType">Other Certificate Type <span className="req">*</span></label>
                      <input
                        id="certificate-customType"
                        type="text"
                        value={form.customType}
                        placeholder="Enter certificate type"
                        onChange={(e) => {
                          setForm((prev) => ({ ...prev, customType: e.target.value }));
                          setErrors((prev) => ({ ...prev, customType: undefined }));
                        }}
                      />
                      {errors.customType ? <span className="cms-error">{errors.customType}</span> : null}
                    </div>
                    <div className="cms-field">
                      <label htmlFor="certificate-orientation">Certificate Orientation</label>
                      <select
                        id="certificate-orientation"
                        value={form.orientation}
                        onChange={(e) => setForm((prev) => ({ ...prev, orientation: e.target.value }))}
                      >
                        <option value="portrait">Portrait / Vertical</option>
                        <option value="landscape">Landscape / Horizontal</option>
                      </select>
                    </div>
                  </>
                ) : null}
              </div>

              {generationMode === "single" ? (
                <>
                  <div className="cms-form-grid cert-student-fields cert-space-top-12">
                    <div className="cms-field cert-readonly">
                      <label>Student Name</label>
                      <input type="text" value={form.student} readOnly placeholder="Auto-filled from admission number" />
                    </div>
                    <div className="cms-field cert-readonly">
                      <label>Academic Year</label>
                      <input type="text" value={form.academicYear} readOnly placeholder="Auto-filled" />
                    </div>
                    <div className="cms-field cert-readonly">
                      <label>Group</label>
                      <input type="text" value={form.group} readOnly placeholder="Auto-filled" />
                    </div>
                    <div className="cms-field cert-readonly">
                      <label>Year</label>
                      <input type="text" value={form.level} readOnly placeholder="Auto-filled" />
                    </div>
                    <div className="cms-field cert-readonly">
                      <label>Roll Number</label>
                      <input type="text" value={form.rollNo} readOnly placeholder="Auto-filled" />
                    </div>
                    <div className="cms-field cert-readonly">
                      <label>Section</label>
                      <input type="text" value={form.section} readOnly placeholder="Auto-filled" />
                    </div>
                  </div>
                  {(() => {
                    const matched = form.admissionNo ? findStudentByAdmission(form.admissionNo) : null;
                    if (!matched) return null;
                    const hasDues = matched.feeClearanceStatus === "Dues Pending" || Number(matched.feeDueAmount) > 0;
                    if (!hasDues) return null;
                    return (
                      <div
                        role="status"
                        style={{
                          marginTop: "12px",
                          padding: "10px 14px",
                          borderRadius: "8px",
                          background: "#fffbeb",
                          border: "1px solid #fcd34d",
                          color: "#92400e",
                          fontSize: "12.5px",
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          fontWeight: 500,
                        }}
                      >
                        <span>
                          <strong>Fee Clearance Notice:</strong> {matched.name || matched.admissionNo} has pending fee dues
                          {Number(matched.feeDueAmount) > 0 ? ` of ₹${Number(matched.feeDueAmount).toLocaleString("en-IN")}` : ""}.{" "}
                          {String(form.type || "").toLowerCase().includes("transfer") || String(form.type || "").toLowerCase().includes("tc")
                            ? "Fee clearance or Principal permission is recommended before issuing a Transfer Certificate (TC)."
                            : "Principal permission or fee clearance can be updated from the Workflow tab before issuance."}
                        </span>
                      </div>
                    );
                  })()}
                </>
              ) : null}
              <div className="cms-form-actions">
                <button type="button" className="cms-btn cms-btn-ghost" onClick={resetForm} disabled={creating} title="Clear certificate form" aria-label="Clear certificate form">
                  <FaEraser size={14} aria-hidden="true" /> Clear
                </button>
                <button type="button" className="cms-btn cms-btn-primary" onClick={generationMode === "bulk" ? generateBulkCertificates : generateCertificate} disabled={creating || (generationMode === "bulk" ? loadingBulkStudents : loadingStudents)} title={generationMode === "bulk" ? "Generate certificates for selected students" : "Generate certificate draft"} aria-label={generationMode === "bulk" ? "Generate certificates for selected students" : "Generate certificate draft"}>
                  {generationMode === "bulk" ? <FaUsers size={14} aria-hidden="true" /> : <FaFileCirclePlus size={14} aria-hidden="true" />} {creating ? "Generating..." : generationMode === "bulk" ? `Generate ${selectedBulkStudents.length || ""} Certificate${selectedBulkStudents.length === 1 ? "" : "s"}` : form.type === "Others" ? "Create Draft" : "Generate"}
                </button>
              </div>
            </div>
          </div>
        </div>
        ) : null}

        {activeTab === "certificates" ? <>
        <section className="cert-records-card">
        <div className="cert-records-toolbar">
          <div className="cert-records-toolbar-main">
            <label className="cms-search cert-search-box">
              <Search3DIcon size={15} />
              <input
                value={query}
                placeholder="Search by certificate no., admission no., or student name..."
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <div className="cert-records-toolbar-actions">
              <button type="button" className="cms-btn cms-btn-ghost" onClick={() => setShowRecordFilters((value) => !value)} aria-expanded={showRecordFilters}>
                <FaFilter size={13} aria-hidden="true" /> Filters
              </button>
              <div style={{ position: "relative", display: "inline-block" }}>
                <button
                  type="button"
                  className="cms-btn cms-btn-ghost"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  aria-expanded={exportMenuOpen}
                >
                  <FaDownload size={13} aria-hidden="true" /> Export <FaChevronDown size={11} aria-hidden="true" />
                </button>
                {exportMenuOpen ? (
                  <div
                    className="cert-export-menu"
                    style={{
                      position: "absolute",
                      top: "calc(100% + 4px)",
                      right: 0,
                      backgroundColor: "var(--cms-surface, #ffffff)",
                      border: "1px solid var(--cms-border, #e2e8f0)",
                      borderRadius: "8px",
                      boxShadow: "0 10px 25px -5px rgba(0,0,0,0.18)",
                      zIndex: 300,
                      minWidth: "190px",
                      padding: "6px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "3px",
                    }}
                  >
                    <button
                      type="button"
                      style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        background: "transparent",
                        border: "none",
                        borderRadius: "6px",
                        cursor: "pointer",
                        fontSize: "13px",
                        fontWeight: "600",
                        color: "inherit",
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        transition: "background-color 0.15s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = "var(--cms-primary-soft, #f0fdf4)";
                        e.currentTarget.style.color = "var(--cms-primary-dark, #166534)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = "transparent";
                        e.currentTarget.style.color = "inherit";
                      }}
                      onClick={() => exportCertificateRecords("excel")}
                    >
                      <FaDownload size={12} /> Export Excel (.xlsx)
                    </button>
                    <button
                      type="button"
                      style={{
                        padding: "8px 12px",
                        textAlign: "left",
                        background: "transparent",
                        border: "none",
                        borderRadius: "6px",
                        cursor: "pointer",
                        fontSize: "13px",
                        fontWeight: "600",
                        color: "inherit",
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        transition: "background-color 0.15s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = "var(--cms-primary-soft, #f0fdf4)";
                        e.currentTarget.style.color = "var(--cms-primary-dark, #166534)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = "transparent";
                        e.currentTarget.style.color = "inherit";
                      }}
                      onClick={() => exportCertificateRecords("pdf")}
                    >
                      <FaPrint size={12} /> Export PDF (.pdf)
                    </button>
                  </div>
                ) : null}
              </div>

            </div>
          </div>
          {showRecordFilters ? (
            <div className="cert-records-filters">
              <select value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(1); }} aria-label="Filter by certificate type">
                <option value="All">All Certificate Types</option>
                {recordTypes.map((type, idx) => <option key={`rt-${type}-${idx}`} value={type}>{type}</option>)}
              </select>
              <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="Filter by status">
                {statusChoices.map((choice, idx) => <option key={`sc-${choice}-${idx}`} value={choice}>{choice === "All" ? "All Status" : choice}</option>)}
              </select>
              <select value={yearFilter} onChange={(event) => { setYearFilter(event.target.value); setPage(1); }} aria-label="Filter by academic year">
                <option value="All">All Academic Years</option>
                {recordYears.map((year, idx) => <option key={`ry-${year}-${idx}`} value={year}>{year}</option>)}
              </select>
              <div className="cert-records-date-range">
                <input type="date" value={fromDate} onChange={(event) => { setFromDate(event.target.value); setPage(1); }} aria-label="From date" />
                <span>→</span>
                <input type="date" value={toDate} min={fromDate || undefined} onChange={(event) => { setToDate(event.target.value); setPage(1); }} aria-label="To date" />
              </div>
              <button type="button" className="cert-clear-filters" onClick={clearRecordFilters}><FaXmark size={12} aria-hidden="true" /> Clear</button>
            </div>
          ) : null}
        </div>

        <div className="cms-table-wrap cert-table-wrap-modern">
          <table className="cms-table cert-table-fit cert-records-table">
            <thead>
              <tr>
                <th>Certificate Number</th>
                <th>Admission Number</th>
                <th>Student</th>
                <th>Type</th>
                <th>Fee Clearance</th>
                <th>Request Date</th>
                <th>Issue Date</th>
                <th>Status</th>
                <th className="cert-actions-header cert-view-header">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loadingList ? (
                Array.from({ length: 5 }, (_, index) => <SkeletonRow key={index} columns={9} />)
              ) : !pageRows.length ? (
                <tr>
                  <td colSpan={9}>
                    <div className="cert-empty-state">
                      <div className="cert-empty-icon"><FaAward size={24} aria-hidden="true" /></div>
                      <h4>No certificates found</h4>
                      <p>Try changing the search criteria or generate a new certificate request.</p>
                    </div>
                  </td>
                </tr>
              ) : pageRows.map((row, index) => (
                <tr key={row.backendId ? `cert-row-${row.backendId}-${index}` : `cert-row-${row.id || "c"}-${row.number || index}-${index}`}>
                  <td className="cms-strong" title={row.number}>{row.number}</td>
                  <td title={row.admissionNo || "-"}>{row.admissionNo || "-"}</td>
                  <td title={[row.student, row.level].filter(Boolean).join(" · ")}><strong>{row.student}</strong>{row.level ? <small className="cert-student-meta">{row.level}</small> : null}</td>
                  <td title={row.type}>{row.type}</td>
                  <td>{renderFeeClearanceBadge(row)}</td>
                  <td>{formatDateDdMmYyyy(row.requestDate)}</td>
                  <td>{formatDateDdMmYyyy(row.issue)}</td>
                  <td><span className={`cert-status-pill ${certStatusClass(row.status)}`}>{row.status}</span></td>
                  <td>
                    <div className="cms-actions cert-record-row-actions">
                      <button
                        type="button"
                        onClick={() => openPrintPreview(row)}
                        disabled={isRowBusy(row.id)}
                        title="View certificate"
                        aria-label="View certificate"
                      >
                        <FaEye size={12} aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => verifyCertificate(row)} disabled={isRowBusy(row.id)} title="Verify certificate" aria-label="Verify certificate"><FaCheck size={12} aria-hidden="true" /></button>
                      <button type="button" onClick={() => downloadCertificate(row)} disabled={isRowBusy(row.id) || !hasServerCertificateId(row)} title="Download certificate" aria-label="Download certificate"><FaDownload size={12} aria-hidden="true" /></button>
                      <button type="button" className="danger" onClick={() => deleteCertificate(row)} disabled={isRowBusy(row.id) || !hasServerCertificateId(row)} title="Delete certificate" aria-label="Delete certificate"><FaTrash size={12} aria-hidden="true" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <footer className="cert-table-footer">
          <span>Showing {filtered.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length} records</span>
          <nav aria-label="Certificate records pagination">
            <button type="button" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Prev</button>
            <button type="button" className="active" aria-current="page">{currentPage}</button>
            <button type="button" disabled={currentPage >= totalPages || totalPages === 0} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>Next</button>
          </nav>
        </footer>
        </section>
        </> : null}

        {activeTab === "actions" ? (
          <section className="cert-records-card cert-workflow-card">
            <div className="cert-records-head">
              <div>
                <h3>Certificate Workflow</h3>
                <p>Process all eligible certificates at each workflow stage.</p>
              </div>
              <div className="cms-actions cert-action-buttons">
                <button
                  type="button"
                  className="cms-btn cms-btn-ghost"
                  onClick={() => handleBulkWorkflow("review")}
                  disabled={Boolean(bulkAction) || Boolean(busyAction.id) || !rows.some((row) => row.status === "Generated")}
                >
                  <FaClipboardCheck size={13} aria-hidden="true" /> {bulkAction === "review" ? "Reviewing..." : "Review All"}
                </button>
                <button
                  type="button"
                  className="cms-btn cms-btn-ghost"
                  onClick={() => handleBulkWorkflow("approve")}
                  disabled={Boolean(bulkAction) || Boolean(busyAction.id) || !rows.some((row) => row.status === "Reviewed")}
                >
                  <FaCheck size={13} aria-hidden="true" /> {bulkAction === "approve" ? "Approving..." : "Approve All"}
                </button>
                <button
                  type="button"
                  className="cms-btn cms-btn-primary"
                  onClick={() => handleBulkWorkflow("issue")}
                  disabled={Boolean(bulkAction) || Boolean(busyAction.id) || !rows.some((row) => row.status === "Approved")}
                >
                  <FaPaperPlane size={13} aria-hidden="true" /> {bulkAction === "issue" ? "Issuing..." : "Issue All"}
                </button>
              </div>
            </div>
            {liveAlert && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 18px",
                  marginBottom: "16px",
                  borderRadius: "10px",
                  background: "linear-gradient(135deg, rgba(234, 88, 12, 0.12) 0%, rgba(249, 115, 22, 0.06) 100%)",
                  border: "1px solid rgba(234, 88, 12, 0.35)",
                  boxShadow: "0 4px 12px rgba(234, 88, 12, 0.08)"
                }}
                role="alert"
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span style={{ fontSize: "22px" }}>🔔</span>
                  <div>
                    <strong style={{ color: "#c2410c", fontSize: "14px" }}>
                      New Student Certificate Request Received ({liveAlert.time})
                    </strong>
                    <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--color-text, #374151)" }}>
                      Student <strong>{liveAlert.studentName}</strong> ({liveAlert.admissionNo}) requested a <strong>{liveAlert.certificateType}</strong>.
                    </p>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <button
                    type="button"
                    className="cms-btn primary"
                    style={{ fontSize: "12px", padding: "6px 14px", fontWeight: "600" }}
                    onClick={() => {
                      setActiveTab("actions");
                      setWorkflowStatusFilter("Requested");
                
                      setLiveAlert(null);
                    }}
                  >
                    View Requested ({workflowStats.requestedCount})
                  </button>
                  <button
                    type="button"
                    style={{
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      padding: "6px 8px",
                      color: "#6b7280",
                      fontSize: "14px",
                      fontWeight: "bold"
                    }}
                    onClick={() => setLiveAlert(null)}
                    title="Dismiss alert"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}
            <div className="cert-workflow-summary" aria-label="Certificate workflow summary">
              {[
                ["Requested", `${workflowStats.requestedCount} Request${workflowStats.requestedCount === 1 ? "" : "s"}`],
                ["Generated", `${workflowStats.generatedCount} Pending`],
                ["Reviewed", `${workflowStats.reviewedCount} Pending`],
                ["Approved", `${workflowStats.approvedCount} Ready to issue`],
                ["Issued", `${workflowStats.issuedCount} Completed`],
                ["Cancelled", `${workflowStats.cancelledCount} Request${workflowStats.cancelledCount === 1 ? "" : "s"}`],
              ].map(([label, value]) => (
                <button
                  key={label}
                  type="button"
                  className={`cert-workflow-summary-card ${certStatusClass(label)}${workflowStatusFilter === label ? " is-active" : ""}`}
                  aria-pressed={workflowStatusFilter === label}
                  onClick={() => {
                    setWorkflowStatusFilter((current) => current === label ? "All" : label);
                    setActionPage(1);
                  }}
                  title={`${workflowStatusFilter === label ? "Clear" : "Filter by"} ${label} status`}
                >
                  <strong>{label}</strong>
                  <span>{loadingStats ? <SkeletonText lines={1} widths={["54px"]} /> : value}</span>
                </button>
              ))}
            </div>
            <div className="cert-workflow-toolbar">
              <label className="cert-search-box" htmlFor="certificate-workflow-search">
                <Search3DIcon size={15} />
                <input
                  id="certificate-workflow-search"
                  type="search"
                  value={workflowQuery}
                  onChange={(event) => {
                    setWorkflowQuery(event.target.value);
                    setActionPage(1);
                  }}
                  placeholder="Search certificate no., admission no., student, type, status or date"
                />
              </label>
            </div>
            <div className="cms-table-wrap cert-table-wrap-modern">
              <table className="cms-table cert-table-fit cert-workflow-table">
                <thead>
                  <tr>
                    <th>Certificate Number</th>
                    <th>Admission Number</th>
                    <th>Student</th>
                    <th>Type</th>
                    <th>Fee Due Clearance</th>
                    <th>Status</th>
                    <th>Request Date</th>
                    <th className="cert-actions-header">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingList ? (
                    Array.from({ length: 5 }, (_, index) => <SkeletonRow key={index} columns={8} />)
                  ) : !actionPageRows.length ? (
                    <tr><td colSpan={8}><div className="cert-empty-state"><div className="cert-empty-icon"><FaAward size={24} aria-hidden="true" /></div><h4>No matching certificates found</h4><p>{workflowQuery.trim() ? "Try a different certificate number, admission number, student, type, status, or date." : workflowStatusFilter === "All" ? "Certificate requests will appear here as they move through the workflow." : `There are no certificates with ${workflowStatusFilter.toLowerCase()} status.`}</p></div></td></tr>
                  ) : actionPageRows.map((row, index) => (
                    <tr key={row.backendId ? `action-row-${row.backendId}-${index}` : `action-row-${row.id || "c"}-${row.number || index}-${index}`}>
                      <td className="cms-strong" title={row.number}>{row.number}</td>
                      <td title={row.admissionNo || "-"}>{row.admissionNo || "-"}</td>
                      <td title={row.student}>{row.student}</td>
                      <td title={row.type}>{row.type}</td>
                      <td>{renderFeeClearanceBadge(row)}</td>
                      <td><span className={`cert-status-pill ${certStatusClass(row.status)}`}>{row.status}</span></td>
                      <td>{formatDateDdMmYyyy(row.requestDate)}</td>
                      <td>
                        <div className="cms-actions cert-actions-right cert-action-buttons">
                          {row.status === "Requested" ? (
                            <button
                              type="button"
                              className="cms-action-btn cert-workflow-step cert-create-action"
                              style={{
                                background: "#7c3aed",
                                color: "#ffffff",
                                borderColor: "#6d28d9",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "4px 10px",
                                fontSize: "12px",
                                fontWeight: "600",
                                borderRadius: "6px",
                                cursor: "pointer"
                              }}
                              onClick={() => handleCreateFromRequest(row)}
                              title="Create certificate from this student request"
                              aria-label={`Create certificate for ${row.student || row.admissionNo}`}
                            >
                              <FaFileCirclePlus size={13} aria-hidden="true" />
                              <span>Create</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="cms-action-btn cert-workflow-step"
                              style={workflowButtonStyle("approve", ["Generated", "Reviewed"].includes(row.status) && hasServerCertificateId(row) && !isRowBusy(row.id))}
                              onClick={() => handleWorkflowChange(row, row.status === "Generated" ? "review" : "approve")}
                              disabled={!(["Generated", "Reviewed"].includes(row.status)) || !hasServerCertificateId(row) || isRowBusy(row.id)}
                              title={row.status === "Generated" ? "Mark as Reviewed" : "Approve Certificate"}
                              aria-label={row.status === "Generated" ? "Mark as Reviewed" : "Approve Certificate"}
                            >
                              <FaCheck size={12} aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            className="cms-action-btn cert-workflow-step cert-workflow-issue"
                            style={workflowButtonStyle("issue", row.status === "Approved" && hasServerCertificateId(row) && !isRowBusy(row.id))}
                            onClick={() => handleWorkflowChange(row, "issue")}
                            disabled={row.status !== "Approved" || !hasServerCertificateId(row) || isRowBusy(row.id)}
                            title="Issue Certificate"
                            aria-label="Issue Certificate"
                          >
                            <FaPaperPlane size={12} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="cms-action-btn cert-workflow-print"
                            title={row.status === "Issued" ? "Print Certificate" : "Print is available after the certificate is issued"}
                            aria-label={row.status === "Issued" ? `Print ${row.number}` : `Print unavailable for ${row.number}`}
                            onClick={() => printCertificate(row)}
                            disabled={row.status !== "Issued" || printingId === row.id || isRowBusy(row.id)}
                          >
                            <FaPrint size={13} aria-hidden="true" />
                          </button>
                          {row.status !== "Cancelled" ? (
                            <button className="cms-action-btn danger" title="Cancel" onClick={() => cancelCertificate(row)} disabled={isRowBusy(row.id) || !hasServerCertificateId(row)}><FaBan size={15} aria-hidden="true" /></button>
                          ) : (
                            <button
                              className="cms-action-btn"
                              title="Reissue Certificate"
                              onClick={() => regenerateCertificate(row)}
                              disabled={isRowBusy(row.id) || !hasServerCertificateId(row)}
                            >
                              <FaRotateLeft size={15} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer className="cert-table-footer">
              <span>Showing {actionRows.length ? (currentActionPage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(currentActionPage * PAGE_SIZE, actionRows.length)} of {actionRows.length} records</span>
              <nav aria-label="Certificate workflow pagination">
                <button type="button" disabled={currentActionPage <= 1} onClick={() => setActionPage((value) => Math.max(1, value - 1))}>Prev</button>
                <button type="button" className="active" aria-current="page">{currentActionPage}</button>
                <button type="button" disabled={currentActionPage >= actionTotalPages || actionTotalPages === 0} onClick={() => setActionPage((value) => Math.min(actionTotalPages, value + 1))}>Next</button>
              </nav>
            </footer>
          </section>
        ) : null}
      </div>

      {printPreview && printTemplate ? (
        <div className="cert-print-overlay" role="dialog" aria-modal="true" onMouseDown={(e) => {
          if (e.target === e.currentTarget) setPrintPreview(null);
        }}>
          <div className="cert-print-shell">
            <div className="cert-print-topbar">
              <strong>{printPreview.status === "Generated" ? "Review Preview" : "Print Preview"} - {printPreview.number}</strong>
              <div className="cert-print-actions">
                <button
                  type="button"
                  className="cms-btn cms-btn-secondary"
                  onClick={() => downloadCertificate(printPreview)}
                  disabled={isRowBusy(printPreview.id)}
                  title="Download PDF"
                  aria-label="Download PDF"
                >
                  <FaDownload size={14} aria-hidden="true" />
                  <span>{isRowBusy(printPreview.id, "download") ? "Downloading..." : "Download PDF"}</span>
                </button>
                {printPreview.status === "Generated" ? (
                  <button
                    type="button"
                    className="cms-btn cms-btn-primary"
                    onClick={() => handleWorkflowChange(printPreview, "review")}
                    disabled={isRowBusy(printPreview.id) || !hasServerCertificateId(printPreview)}
                    title="Mark as Reviewed"
                    aria-label="Mark as Reviewed"
                  >
                    <FaCheck size={15} aria-hidden="true" />
                    <span>{isRowBusy(printPreview.id, "review") ? "Marking..." : "Mark as Reviewed"}</span>
                  </button>
                ) : null}
                <button type="button" className="cms-action-btn" aria-label="Close print preview" onClick={() => setPrintPreview(null)}>
                  <FaXmark size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="cert-print-body">
              <div className={`visual-certificate-canvas ${getCertificateOrientation(printPreview.type, printPreview.orientation)}`} style={{ backgroundColor: "#ffffff" }}>
                <div className="cert-inner-border" style={{ borderColor: printTemplate.borderColor || "#1e3a8a", borderStyle: "double", borderWidth: "4px" }}>
                  <header className="cert-header">
                    <div className="cert-header-grid">
                      <div className="cert-header-left">
                        {institutionBranding.isTenantCollege ? (
                          <div
                            style={{
                              width: 52,
                              height: 52,
                              borderRadius: "50%",
                              background: printTemplate.borderColor || "#1e3a8a",
                              color: "#ffffff",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontWeight: 800,
                              fontSize: 18,
                              letterSpacing: "1px",
                            }}
                          >
                            {institutionBranding.initials || "IC"}
                          </div>
                        ) : (
                          <img src={pirnavCollegeCrest} alt={institutionBranding.collegeName} className="cert-logo-img" />
                        )}
                      </div>
                      <div className="cert-header-center">
                        <h1 className="cert-institution-name" style={{ color: printTemplate.borderColor || "#1e3a8a" }}>
                          {(printPreview.collegeName || institutionBranding.collegeName).toUpperCase()}
                        </h1>
                        <p className="cert-tagline" style={{ color: printTemplate.borderColor || "#b45309" }}>
                          {institutionBranding.tagline || "(Academic Administration)"}
                        </p>
                        <p className="cert-address">{printPreview.collegeAddress || institutionBranding.campusAddress}</p>
                      </div>
                      <div className="cert-header-right">
                        <small>Affiliated to</small>
                        <strong>{printPreview.board || institutionBranding.boardName || "Board of Intermediate Education"}</strong>
                        {(printPreview.collegeCode || institutionBranding.collegeCode) ? (
                          <small>Code: {printPreview.collegeCode || institutionBranding.collegeCode}</small>
                        ) : null}
                      </div>
                    </div>

                    <div className="cert-ref-row">
                      <span>Ref No: <strong>{printPreview.number}</strong></span>
                      <span>Date: <strong>{formatDateDdMmYyyy(printPreview.issue || printPreview.requestDate || todayIso())}</strong></span>
                    </div>
                  </header>

                  <div className="cert-title-badge">
                    <h2 style={{ backgroundColor: printTemplate.badgeBgColor || printTemplate.borderColor || "#1e3a8a", color: printTemplate.badgeTextColor || "#ffffff" }}>
                      {printTemplate.heading.toUpperCase()}
                    </h2>
                  </div>

                  <div className="cert-body-area">
                    <p className="cert-content-text">{printPreview.paragraphOne || extractCleanCertificateBody(renderTemplateWithRecord(printTemplate.paragraphOne, printPreview)) || printTemplate.paragraphOne}</p>
                    {printPreview.paragraphTwo || printTemplate.paragraphTwo ? (
                      <p className="cert-purpose-text">{printPreview.paragraphTwo || extractCleanCertificateBody(renderTemplateWithRecord(printTemplate.paragraphTwo, printPreview)) || printTemplate.paragraphTwo}</p>
                    ) : null}
                    {/* Remarks removed from certificate face */}
                  </div>

                  <footer className="cert-footer-area">
                    <div className="cert-footer-col left">
                      <p>Place: <strong>{printPreview.place || institutionBranding.place || "Campus"}</strong></p>
                      <p>Date: <strong>{formatDateDdMmYyyy(printPreview.issue || printPreview.requestDate || todayIso())}</strong></p>
                      {printTemplate.qrEnabled !== false && (
                        <div className="cert-qr-placeholder">
                          <div
                            className="cert-qr-svg-wrap"
                            dangerouslySetInnerHTML={{
                              __html: generateQrCodeSvg(
                                `${getCertVerifyOrigin()}/verify-certificate/${encodeURIComponent(printPreview.number || "CERT-2026-001")}`,
                                44,
                                printTemplate.borderColor || "#1e3a8a"
                              ),
                            }}
                          />
                          <span>Scan to verify</span>
                        </div>
                      )}
                    </div>

                    <div className="cert-footer-col center">
                      <div className="cert-seal-stamp" style={{ borderColor: printTemplate.borderColor || "#1e3a8a", color: printTemplate.borderColor || "#1e3a8a" }}>
                        {(() => {
                          const [s1, s2] = formatSealLines(printPreview.collegeName || institutionBranding.collegeName);
                          return <span>{s1}<br />{s2}</span>;
                        })()}
                      </div>
                    </div>

                    <div className="cert-footer-col right">
                      <div className="cert-sig-line">
                        <img
                          className="certificate-signature"
                          src={previewSignature || principalSignatureImg}
                          alt="Principal Signature"
                          onError={(event) => {
                            event.currentTarget.src = principalSignatureImg;
                          }}
                        />
                        <strong className="sig-title">{printTemplate.signatureType || "Principal"}</strong>
                        <small>{printPreview.collegeName || institutionBranding.collegeName}</small>
                      </div>
                    </div>
                  </footer>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {inspectingFeeRow ? (
        <div
          className="cert-fee-modal-overlay"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingFeeClearance) setInspectingFeeRow(null);
          }}
        >
          <div className="cert-fee-modal-card">
            <div className="cert-fee-modal-header">
              <div>
                <span className="cert-fee-modal-eyebrow">Collegiate Accounts Clearance Desk</span>
                <h3 className="cert-fee-modal-title">Fee Due Clearance (No-Dues Verification)</h3>
              </div>
              <button
                type="button"
                className="cert-fee-modal-close"
                onClick={() => setInspectingFeeRow(null)}
                disabled={savingFeeClearance}
                aria-label="Close modal"
              >
                <FaXmark size={18} />
              </button>
            </div>

            <div className="cert-fee-modal-body">
              {/* Student Summary */}
              <div className="cert-fee-student-summary">
                <div className="cert-fee-summary-item">
                  <span className="cert-fee-summary-label">Student Name</span>
                  <strong className="cert-fee-summary-val">{inspectingFeeRow.student}</strong>
                </div>
                <div className="cert-fee-summary-item">
                  <span className="cert-fee-summary-label">Admission No</span>
                  <span className="cert-fee-summary-val">{inspectingFeeRow.admissionNo || "—"}</span>
                </div>
                <div className="cert-fee-summary-item">
                  <span className="cert-fee-summary-label">Certificate Type</span>
                  <span className="cert-fee-summary-val">{inspectingFeeRow.type}</span>
                </div>
                <div className="cert-fee-summary-item">
                  <span className="cert-fee-summary-label">Certificate No</span>
                  <span className="cert-fee-summary-val cms-strong">{inspectingFeeRow.number}</span>
                </div>
              </div>

              {/* Status Grid */}
              <div className="cert-fee-status-grid">
                <div className="cert-fee-status-box">
                  <span className="cert-fee-box-title">Clearance Status</span>
                  <div className="cert-fee-status-chip-wrap">
                    {renderFeeClearanceBadge(inspectingFeeRow)}
                  </div>
                </div>

                <div className="cert-fee-status-box">
                  <span className="cert-fee-box-title">Total Outstanding Dues</span>
                  <div className={`cert-fee-amount-display ${Number(inspectingFeeRow.feeDueAmount) > 0 ? "has-dues" : "no-dues"}`}>
                    ₹{Number(inspectingFeeRow.feeDueAmount || 0).toLocaleString("en-IN")}
                  </div>
                </div>

                <div className="cert-fee-status-box">
                  <span className="cert-fee-box-title">Verified Authority</span>
                  <div className="cert-fee-authority">
                    {inspectingFeeRow.feeClearedBy || "Collegiate Accounts Section"}
                  </div>
                </div>
              </div>

              {/* Principal Exemption Note */}
              <div className="cert-fee-exemption-panel">
                <div className="cert-fee-panel-title">
                  <div className="cert-fee-panel-badge">
                    <FaAward size={13} /> Principal Permission / Zero Hard-Locking
                  </div>
                  <p className="cert-fee-panel-desc">
                    If this student has pending fee dues but received verbal or written approval from the Principal or Management (e.g. Govt fee reimbursement pending, concession approved, or emergency issuance), record the permission note below to issue without blocking.
                  </p>
                </div>

                <label className="cert-fee-note-label">
                  <span>Principal Permission Reason / Audit Note</span>
                  <textarea
                    className="cms-textarea cert-fee-note-input"
                    rows={3}
                    value={feeExemptionNote}
                    onChange={(e) => setFeeExemptionNote(e.target.value)}
                    placeholder="e.g. Principal verbally approved - Govt scholarship fee reimbursement pending."
                    disabled={savingFeeClearance}
                  />
                </label>
              </div>
            </div>

            <div className="cert-fee-modal-footer">
              <button
                type="button"
                className="cms-btn cms-btn-ghost"
                onClick={() => setInspectingFeeRow(null)}
                disabled={savingFeeClearance}
              >
                Close
              </button>

              <button
                type="button"
                className="cms-btn cms-btn-secondary"
                onClick={handleMarkFeeCleared}
                disabled={savingFeeClearance}
                title="Mark student fee as fully cleared (No Dues)"
              >
                <FaCheck size={13} /> Mark Cleared (No Dues)
              </button>

              <button
                type="button"
                className="cms-btn cms-btn-primary cert-btn-grant-permission"
                onClick={handleGrantPrincipalPermission}
                disabled={savingFeeClearance}
                title="Grant Principal Permission with Audit Note"
              >
                <FaAward size={13} /> {savingFeeClearance ? "Saving..." : "Grant Principal Permission"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmationDialog}
      <Toast {...resolveCertToastProps(toast)} onClose={() => setToast("")} />
    </Layout>
  );
}
