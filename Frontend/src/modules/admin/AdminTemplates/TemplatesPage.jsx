import apiClient from "@/api/axios.js";
import templateApi from "@/api/templateApi.js";
import { useState, useMemo, useCallback, useEffect } from "react";
import { useLiveModuleSync } from "@/hooks/useLiveModuleSync.js";
import { Link, useNavigate, useParams, useLocation } from "react-router-dom";
import {
  FileText,
  Search,
  Filter,
  Plus,
  Edit,
  Eye,
  Download,
  Copy,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Layers,
  Layout,
  SlidersHorizontal,
  Image as ImageIcon,
  QrCode as QrCodeIcon,
  PenTool,
  Square,
  Palette,
  Settings2,
  Type,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  UploadCloud,
  FileSpreadsheet,
  FileCode,
  Check,
  X,
  HelpCircle,
  Clock,
  Printer,
  ShieldCheck,
  RefreshCw,
  FolderKanban,
  Award,
  Lock,
} from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import Search3DIcon from "@/shared/components/Search3DIcon.jsx";
import { Toast } from "@/shared/components/Ui.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { getAuthUser } from "@/modules/auth/authStorage.js";
import { generateQrCodeSvg } from "@/utils/qrCodeGenerator.js";
import pirnavCollegeCrest from "@/assets/pirnav-college-crest.png";
import "./TemplatesPage.css";

export function getActiveInstitutionBranding(selectedCampus = null, selectedBoard = null, selectedAcademicYear = null) {
  const u = getAuthUser();
  const isTenantCollege = Boolean(u?.collegeId && Number(u.collegeId) > 1);
  const collegeName = (u?.collegeName || selectedCampus?.collegeName || (isTenantCollege ? "Institution" : "Pirnav College")).trim();
  const collegeCode = (u?.collegeCode || selectedCampus?.code || selectedCampus?.campusCode || (isTenantCollege ? "" : "12345")).trim();
  const campusName = (selectedCampus?.name || selectedCampus?.campusName || "").trim();
  const campusAddress = (selectedCampus?.address || (isTenantCollege ? (campusName ? `${campusName} Campus` : collegeName) : "D.No. 12-3-45, College Road, Vijayawada - 520 001, Andhra Pradesh")).trim();
  const boardName = (selectedBoard?.boardName || selectedBoard?.name || "Board of Intermediate Education, Andhra Pradesh (BIEAP)").trim();
  const academicYear = (selectedAcademicYear?.name || selectedAcademicYear?.label || selectedAcademicYear?.code || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`).trim();
  const place = (selectedCampus?.city || campusName || (isTenantCollege ? collegeName : "Vijayawada")).trim();
  const formattedCampusLabel = campusName
    ? (/campus$/i.test(campusName) ? campusName : `${campusName} Campus`)
    : "(Intermediate / Junior College)";
  const initials = collegeName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || "CMS";

  return {
    isTenantCollege,
    collegeName,
    collegeCode,
    campusName,
    campusAddress,
    boardName,
    academicYear,
    place,
    initials,
    tagline: formattedCampusLabel,
  };
}

export function getPresentDateFormatted() {
  return new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

// Dynamic demo student details used for live real-time preview rendering
export const DEMO_STUDENT = {
  student_name: "Rahul Kumar",
  admission_no: "ADM-2026-0017",
  roll_no: "2601518",
  father_name: "Suresh Kumar",
  mother_name: "Anita Devi",
  academic_year: "2026-2027",
  academic_level: "I / II Year",
  group_name: "MPC",
  section: "A",
  board_name: "Board of Intermediate Education, Andhra Pradesh (BIEAP)",
  course_name: "Intermediate (MPC)",
  certificate_number: "BC/2026/001",
  issue_date: getPresentDateFormatted(),
  place: "Vijayawada",
  purpose: "Higher Education",
  principal_name: "Dr. S. K. Rao",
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
  payment_date: getPresentDateFormatted(),
  receipt_number: "REC-2026-992",
  mother_tongue: "Telugu",
  caste_category: "General / OC",
  dob_words: "Fourteenth August Two Thousand Eight",
  second_language: "Sanskrit",
  class_leaving: "Senior Intermediate (2nd Year MPC)",
  qualified_for_promotion: "Yes, Qualified for University / Higher Studies Admission",
  scholarship_concession: "No (All Dues Cleared)",
  identification_marks: "1. A mole on the left cheek; 2. A scar on right index finger",
  leaving_date: getPresentDateFormatted(),
  custom_body: "has actively participated in the College Annual Sports Meet 2026 and won First Place in the 100m Athletic Sprint",
};

// Helper: Interpolate dynamic token placeholders with demo student values
export function renderWithDemoData(text, template = {}, overrideDemo = {}) {
  if (!text) return "";
  const branding = getActiveInstitutionBranding();
  const refNo = `${template.refPrefix || "CERT"}/2026/001`;
  const merged = {
    ...DEMO_STUDENT,
    college_name: template.collegeName || branding.collegeName,
    college_address: template.collegeAddress || branding.campusAddress,
    college_code: template.collegeCode || branding.collegeCode,
    campus_name: template.campusName || branding.campusName || branding.place,
    campus_code: template.collegeCode || branding.collegeCode,
    board_name: template.boardName || branding.boardName || DEMO_STUDENT.board_name,
    academic_year: template.academicYear || branding.academicYear || DEMO_STUDENT.academic_year,
    issue_date: template.issueDate || getPresentDateFormatted(),
    place: template.place || branding.place,
    certificate_number: refNo,
    certificate_no: refNo,
    ...overrideDemo,
  };
  return text.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key) => {
    return merged[key] !== undefined ? merged[key] : `[${key}]`;
  });
}

// 5 DEFAULT BUILT-IN CERTIFICATE TEMPLATES (Matching Certificate Types)
export const DEFAULT_CERTIFICATE_TEMPLATES = [
  {
    id: "certificate-bonafide",
    name: "Bonafide Certificate",
    type: "Certificate",
    category: "Student Certificate",
    status: "Active",
    format: "PDF",
    version: "1.0",
    lastModified: getPresentDateFormatted(),
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
    description: "Official certificate confirming student enrollment and bonafide status.",
    orientation: "Landscape",
    pageSize: "A4",
    borderStyle: "Navy Ornate",
    borderColor: "#1e3a8a",
    badgeBgColor: "#1e3a8a",
    badgeTextColor: "#ffffff",
    seal: "Principal Seal",
    sealColor: "#1e3a8a",
    qrEnabled: true,
    signatureType: "Principal",
    builtIn: true,
    accent: "navy",
    refPrefix: "BC",
    content: "This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}) bearing Admission Number {{admission_no}} is a bonafide student of {{college_name}} ({{campus_name}}). He/She is studying in {{group_name}} Group, {{academic_level}} during the academic year {{academic_year}}.",
    purpose: "Higher Studies / Passport / Bank Loan",
    dynamicFields: [
      "{{student_name}}", "{{admission_no}}", "{{father_name}}",
      "{{group_name}}", "{{academic_level}}", "{{academic_year}}", "{{purpose}}",
      "{{certificate_number}}", "{{issue_date}}", "{{place}}"
    ],
  },
  {
    id: "certificate-study",
    name: "Study Certificate",
    type: "Certificate",
    category: "Student Certificate",
    status: "Active",
    format: "PDF",
    version: "1.0",
    lastModified: getPresentDateFormatted(),
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
    description: "Proof of study duration and academic level completion.",
    orientation: "Landscape",
    pageSize: "A4",
    borderStyle: "Emerald Ornate",
    borderColor: "#15803d",
    badgeBgColor: "#15803d",
    badgeTextColor: "#ffffff",
    seal: "Principal Seal",
    sealColor: "#15803d",
    qrEnabled: true,
    signatureType: "Principal",
    builtIn: true,
    accent: "green",
    refPrefix: "SC",
    content: "This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}) bearing Admission Number {{admission_no}} has studied in this college during the period from {{study_from}} to {{study_to}} in {{group_name}} Group and appeared for the Intermediate Public Examination conducted by the {{board_name}}.",
    purpose: "General Verification",
    dynamicFields: [
      "{{student_name}}", "{{admission_no}}", "{{father_name}}",
      "{{study_from}}", "{{study_to}}", "{{group_name}}", "{{board_name}}",
      "{{certificate_number}}", "{{issue_date}}", "{{place}}"
    ],
  },
  {
    id: "certificate-conduct",
    name: "Conduct Certificate",
    type: "Certificate",
    category: "Student Certificate",
    status: "Active",
    format: "PDF",
    version: "1.0",
    lastModified: getPresentDateFormatted(),
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
    description: "Certificate attesting to student character and conduct during study.",
    orientation: "Landscape",
    pageSize: "A4",
    borderStyle: "Maroon Ornate",
    borderColor: "#991b1b",
    badgeBgColor: "#991b1b",
    badgeTextColor: "#ffffff",
    seal: "Principal Seal",
    sealColor: "#991b1b",
    qrEnabled: true,
    signatureType: "Principal",
    builtIn: true,
    accent: "maroon",
    refPrefix: "CC",
    content: "This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}) bearing Admission Number {{admission_no}} has been a student of this college during the academic year(s) {{academic_year}}.\nTo the best of our knowledge and records, his/her conduct and character have been {{conduct_rating}}.",
    purpose: "Employment / Higher Education",
    dynamicFields: [
      "{{student_name}}", "{{admission_no}}", "{{father_name}}",
      "{{academic_year}}", "{{conduct_rating}}", "{{certificate_number}}",
      "{{issue_date}}", "{{place}}"
    ],
  },
  {
    id: "certificate-transfer",
    name: "Transfer Certificate",
    type: "Certificate",
    category: "Student Certificate",
    status: "Active",
    format: "PDF",
    version: "1.0",
    lastModified: getPresentDateFormatted(),
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
    description: "Official Transfer Certificate issued upon relieving or leaving the institution.",
    orientation: "Landscape",
    pageSize: "A4",
    borderStyle: "Gold Ornate",
    borderColor: "#b45309",
    badgeBgColor: "#b45309",
    badgeTextColor: "#ffffff",
    seal: "Principal Seal",
    sealColor: "#b45309",
    qrEnabled: true,
    signatureType: "Principal",
    builtIn: true,
    accent: "gold",
    content: "This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}, Mother: {{mother_name}}), bearing Admission No: {{admission_no}} and Roll No: {{roll_no}}, was a bonafide student of this college in {{group_name}} Group ({{medium}} Medium, Second Language: {{second_language}}).\nDate of Birth as per admission register: {{dob}} (in words: {{dob_words}}).\nMother Tongue: {{mother_tongue}} | Social Category / Caste: {{caste_category}}.\nPersonal Marks of Identification: {{identification_marks}}.\nClass in which studying at the time of leaving: {{class_leaving}} on {{leaving_date}}.\nQualified for promotion to Higher Education / University Admission: {{qualified_for_promotion}}.\nAll college dues have been cleared ({{dues_cleared}}). Fee concession / scholarship receipt: {{scholarship_concession}}.\nReason for leaving: {{reason_for_leaving}}. General conduct and character have been {{conduct_rating}}.",
    purpose: "Higher Education / Institution Transfer",
    dynamicFields: [
      "{{student_name}}", "{{admission_no}}", "{{roll_no}}", "{{father_name}}",
      "{{mother_name}}", "{{dob}}", "{{dob_words}}", "{{mother_tongue}}",
      "{{caste_category}}", "{{second_language}}", "{{medium}}", "{{group_name}}",
      "{{date_of_admission}}", "{{study_from}}", "{{study_to}}", "{{class_leaving}}",
      "{{qualified_for_promotion}}", "{{leaving_date}}", "{{reason_for_leaving}}",
      "{{dues_cleared}}", "{{scholarship_concession}}", "{{identification_marks}}",
      "{{conduct_rating}}", "{{certificate_number}}", "{{issue_date}}", "{{place}}"
    ],
  },
  {
    id: "certificate-custom",
    name: "Others",
    type: "Certificate",
    category: "Student Certificate",
    status: "Active",
    format: "PDF",
    version: "1.0",
    lastModified: getPresentDateFormatted(),
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
    description: "Custom Certificate template for institution verification and requests.",
    orientation: "Landscape",
    pageSize: "A4",
    borderStyle: "Teal Ornate",
    borderColor: "#0f766e",
    badgeBgColor: "#0f766e",
    badgeTextColor: "#ffffff",
    seal: "Principal Seal",
    sealColor: "#0f766e",
    qrEnabled: true,
    signatureType: "Principal",
    builtIn: true,
    accent: "teal",
    refPrefix: "OC",
    content: "This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}) bearing Admission Number {{admission_no}} is studying in {{academic_level}} ({{group_name}}) for the Academic Year {{academic_year}}.\nThis is to certify that {{purpose}}.",
    purpose: "Higher Education / Official Purpose",
    dynamicFields: [
      "{{student_name}}", "{{admission_no}}", "{{father_name}}",
      "{{academic_level}}", "{{group_name}}", "{{academic_year}}", "{{purpose}}",
      "{{certificate_number}}", "{{issue_date}}", "{{place}}"
    ],
  },
];

export const DEFAULT_REPORT_TEMPLATES = [
  {
    id: "report-attendance",
    templateCode: "REP_ATTENDANCE",
    name: "Monthly Student Attendance Summary",
    title: "Monthly Student Attendance Summary",
    category: "Academic",
    type: "Report",
    format: "Excel",
    columns: ["Roll No", "Admission No", "Student Name", "Group", "Section", "Working Days", "Present Days", "Attendance %", "Eligibility"],
    description: "Detailed monthly attendance tracking report across intermediate sections with percentage calculations.",
    status: "Active",
    isActive: true,
    version: "1.0",
    lastModified: getPresentDateFormatted(),
    builtIn: true,
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
  },
  {
    id: "report-marks-register",
    templateCode: "REP_MARKS",
    name: "Consolidated Semester Marks Register",
    title: "Consolidated Semester Marks Register",
    category: "Academic",
    type: "Report",
    format: "PDF",
    columns: ["Hall Ticket No", "Student Name", "Group", "Physics", "Chemistry", "Mathematics", "English", "Sanskrit", "Total Marks", "Grade", "Result"],
    description: "Official semester score sheet formatted for academic verification, grading analysis, and parent notification.",
    status: "Active",
    isActive: true,
    version: "1.0",
    lastModified: getPresentDateFormatted(),
    builtIn: true,
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
  },
  {
    id: "report-fee-collection",
    templateCode: "REP_FEE",
    name: "Fee Collection & Outstanding Register",
    title: "Fee Collection & Outstanding Register",
    category: "Finance",
    type: "Report",
    format: "Excel",
    columns: ["Receipt No", "Admission No", "Student Name", "Group", "Total Fee", "Concession", "Paid Amount", "Outstanding Dues", "Status"],
    description: "Departmental revenue and student fee balance audit statement.",
    status: "Active",
    isActive: true,
    version: "1.0",
    lastModified: getPresentDateFormatted(),
    builtIn: true,
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
  },
  {
    id: "report-faculty-workload",
    templateCode: "REP_FACULTY",
    name: "Faculty Workload Allocation Report",
    title: "Faculty Workload Allocation Report",
    category: "HR",
    type: "Report",
    format: "Excel",
    columns: ["Faculty ID", "Faculty Name", "Department", "Designation", "Assigned Courses", "Lecture Hours", "Practical Hours", "Total Weekly Hours"],
    description: "Teaching lecture hours and laboratory assignment audit report for academic departments.",
    status: "Active",
    isActive: true,
    version: "1.0",
    lastModified: getPresentDateFormatted(),
    builtIn: true,
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
  },
];

export const DEFAULT_LETTER_TEMPLATES = [
  {
    id: "letter-provisional-admission",
    templateCode: "LTR_PROVISIONAL_ADM",
    name: "Provisional Admission Offer Letter",
    title: "Provisional Admission Offer Letter",
    category: "Admission",
    type: "Letter",
    format: "PDF",
    status: "Active",
    isActive: true,
    version: "1.0",
    refPrefix: "ADM",
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
    subject: "Provisional Admission Confirmation for Academic Session {{academic_year}}",
    greeting: "Dear {{student_name}} (Admission No: {{admission_no}}),",
    body: "We are pleased to inform you that you have been provisionally admitted into the {{course_name}} program (Group: {{group_name}}, Section: {{section}}) at {{college_name}} for the academic session {{academic_year}}.\n\nPlease note that this offer is provisional and subject to physical verification of all original certificates, timely payment of prescribed term fees, and submission of the mandatory Transfer and Conduct Certificates by the stipulated date.",
    description: "Official institutional letter issued to candidates accepted for intermediate admissions.",
    builtIn: true,
  },
  {
    id: "letter-fee-due-notice",
    templateCode: "LTR_FEE_NOTICE",
    name: "Term Fee Due Notice Letter",
    title: "Term Fee Due Notice Letter",
    category: "Finance",
    type: "Letter",
    format: "PDF",
    status: "Active",
    isActive: true,
    version: "1.0",
    refPrefix: "FEE",
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
    subject: "Urgent Reminder: Outstanding Term Tuition Fee for {{academic_year}}",
    greeting: "Dear Parent / Guardian of {{student_name}} (Roll No: {{roll_no}}),",
    body: "This is a formal communication from the Accounts & Finance Department of {{college_name}}. Institutional records indicate that an outstanding fee balance of ₹{{amount_paid}} remains pending under your student's account for {{fee_type}} in academic session {{academic_year}}.\n\nKindly arrange to clear the outstanding balance via the college payment portal or at the administrative cashier counter on or before the due date to ensure uninterrupted access to academic resources and examination hall tickets.",
    description: "Formal fee overdue reminder letter with payment instructions.",
    builtIn: true,
  },
  {
    id: "letter-parent-meeting",
    templateCode: "LTR_PTM_INVITE",
    name: "Parent-Teacher Meeting Invitation",
    title: "Parent-Teacher Meeting Invitation",
    category: "Academic",
    type: "Letter",
    format: "PDF",
    status: "Active",
    isActive: true,
    version: "1.0",
    refPrefix: "PTM",
    place: "Vijayawada",
    issueDate: getPresentDateFormatted(),
    subject: "Invitation to Parent-Teacher Academic Review Meeting",
    greeting: "Respected Parents of {{student_name}},",
    body: "{{college_name}} cordially invites you to the Parent-Teacher Academic Performance Review Meeting scheduled for the {{group_name}} batch. This conference provides an invaluable opportunity to review your ward's attendance records, internal assessments, and preparation for board examinations.\n\nYour presence and constructive feedback are highly appreciated as we partner together in ensuring student academic excellence and overall personal development.",
    description: "Formal letter invitation addressed to parents for term parent-teacher conferences.",
    builtIn: true,
  },
];

export const DEFAULT_ALL_TEMPLATES = [
  ...DEFAULT_CERTIFICATE_TEMPLATES,
  ...DEFAULT_REPORT_TEMPLATES,
  ...DEFAULT_LETTER_TEMPLATES,
];

export const TEMPLATES_STORAGE_KEY = "cms_certificate_templates_v6";

export const CANONICAL_TEMPLATES = [
  "certificate-bonafide",
  "certificate-study",
  "certificate-conduct",
  "certificate-transfer",
];

// Helper: Cleans raw HTML markup from backend strings and normalizes token placeholders
export function cleanCertificateContent(content, defaultContent = "") {
  if (!content) return defaultContent;
  const str = String(content).trim();
  if (!str) return defaultContent;

  if (/<[a-z][\s\S]*>/i.test(str)) {
    const cleaned = extractCleanCertificateBody(str)
      .replace(/\[StudentName\]/gi, "{{student_name}}")
      .replace(/\[FatherName\]/gi, "{{father_name}}")
      .replace(/\[MotherName\]/gi, "{{mother_name}}")
      .replace(/\[AdmissionNo\]/gi, "{{admission_no}}")
      .replace(/\[RollNo\]/gi, "{{roll_no}}")
      .replace(/\[Group\]/gi, "{{group_name}}")
      .replace(/\[AcademicYear\]/gi, "{{academic_year}}")
      .replace(/\[DateOfBirth\]/gi, "{{dob}}")
      .replace(/\[Conduct\]/gi, "{{conduct_rating}}")
      .trim();
    return cleaned || defaultContent;
  }
  return str;
}

export function getCanonicalSlot(item) {
  if (!item) return null;
  const code = String(item.templateCode || item.code || item.id || "").toLowerCase().trim().replace(/_/g, "-");

  if (code === "certificate-bonafide" || code === "bc" || code === "bonafide-cert") {
    return "certificate-bonafide";
  }
  if (code === "certificate-study" || code === "sc" || code === "study-cert") {
    return "certificate-study";
  }
  if (code === "certificate-conduct" || code === "cc" || code === "conduct-cert") {
    return "certificate-conduct";
  }
  if (code === "certificate-transfer" || code === "tc" || code === "transfer-cert") {
    return "certificate-transfer";
  }
  if (code === "certificate-custom" || code === "oc" || code === "custom-cert" || code === "other-cert") {
    return "certificate-custom";
  }
  return null;
}

export function isAllowedCertificate(item) {
  return getCanonicalSlot(item) !== null;
}

export function normalizeApiTemplate(apiItem, fallbackPresets = DEFAULT_ALL_TEMPLATES, brandingOverride = null) {
  if (!apiItem) return null;
  const branding = brandingOverride || getActiveInstitutionBranding();
  const slot = getCanonicalSlot(apiItem);
  const rawDbId = apiItem.id;
  const code = apiItem.templateCode || apiItem.code || String(rawDbId || slot || `tmpl_${Date.now()}`);
  const id = rawDbId !== undefined && rawDbId !== null && rawDbId !== "" ? rawDbId : (slot || code);
  const rawTitle = (apiItem.title || apiItem.name || "").trim();
  const category = apiItem.category || "Student Certificate";
  const isActive = apiItem.isActive ?? (apiItem.status === "Active" || apiItem.status === true);
  const contentBody = apiItem.contentBody || apiItem.content || "";
  const placeholders = apiItem.placeholders || apiItem.dynamicFields || [];
  const version = String(apiItem.version ?? "1");
  const updatedIso = apiItem.updatedAt || apiItem.createdAt || null;
  const lastModified = updatedIso
    ? new Date(updatedIso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    : (apiItem.lastModified || getPresentDateFormatted());

  const preset = (Array.isArray(fallbackPresets) ? fallbackPresets : DEFAULT_ALL_TEMPLATES).find(
    (p) => (slot && p.id === slot) || String(p.templateCode || "").toLowerCase() === String(code).toLowerCase()
  ) || {};

  const name = rawTitle || preset.name || code;
  const cleanContent = cleanCertificateContent(contentBody, preset.content || preset.body || "");

  const certTypeLower = String(apiItem.certificateType || "").trim().toLowerCase();
  const catLower = String(category).trim().toLowerCase();
  const nameLower = name.toLowerCase();
  const codeLower = String(code).toLowerCase();

  let type = apiItem.type || preset.type || "Certificate";
  if (!apiItem.type) {
    if (certTypeLower === "report" || catLower === "report" || codeLower.startsWith("rep_") || nameLower.includes("report")) {
      type = "Report";
    } else if (certTypeLower === "letter" || catLower === "letter" || codeLower.startsWith("ltr_") || nameLower.includes("letter")) {
      type = "Letter";
    } else if (certTypeLower === "bulk upload" || catLower === "bulkupload" || codeLower.startsWith("bulk_")) {
      type = "Bulk Upload";
    } else if (catLower === "document") {
      type = "Document";
    } else {
      type = preset.type || "Certificate";
    }
  }

  return {
    ...preset,
    id,
    templateCode: code,
    name,
    title: name,
    category,
    certificateType: apiItem.certificateType || preset.certificateType || null,
    type,
    status: isActive ? "Active" : (apiItem.status === "Draft" ? "Draft" : "Inactive"),
    isActive,
    isDefault: Boolean(apiItem.isDefault),
    version,
    updatedAt: updatedIso,
    lastModified,
    campusId: apiItem.campusId ?? null,
    collegeId: apiItem.collegeId ?? null,
    collegeName: apiItem.collegeName || branding.collegeName,
    collegeAddress: apiItem.collegeAddress || branding.campusAddress,
    collegeCode: apiItem.collegeCode || branding.collegeCode,
    campusName: apiItem.campusName || branding.campusName,
    boardName: apiItem.boardName || branding.boardName,
    academicYear: apiItem.academicYear || branding.academicYear,
    place: apiItem.place || branding.place,
    issueDate: apiItem.issueDate || preset.issueDate || getPresentDateFormatted(),
    content: cleanContent,
    contentBody: cleanContent,
    placeholders: Array.isArray(placeholders) && placeholders.length > 0 ? placeholders : (preset.dynamicFields || preset.placeholders || []),
    dynamicFields: Array.isArray(placeholders) && placeholders.length > 0 ? placeholders : (preset.dynamicFields || preset.placeholders || []),
    purpose: apiItem.purpose || preset.purpose || "",
    description: apiItem.description || preset.description || `${name} template.`,
    builtIn: Boolean(slot),
    format: apiItem.format || preset.format || (type === "Report" || type === "Bulk Upload" ? "Excel" : "PDF"),
    columns: apiItem.columns || preset.columns || [],
    subject: apiItem.subject || preset.subject || "",
    greeting: apiItem.greeting || preset.greeting || "",
    body: apiItem.body || preset.body || cleanContent,
    logoPath: apiItem.logoPath || preset.logoPath || null,
    orientation: apiItem.orientation || preset.orientation || "Landscape",
    pageSize: apiItem.pageSize || preset.pageSize || "A4",
    borderStyle: apiItem.borderStyle || preset.borderStyle || "Navy Ornate",
    borderColor: apiItem.borderColor || preset.borderColor || "#1e3a8a",
    badgeBgColor: apiItem.badgeBgColor || preset.badgeBgColor || "#1e3a8a",
    badgeTextColor: apiItem.badgeTextColor || preset.badgeTextColor || "#ffffff",
    seal: apiItem.seal || preset.seal || "Principal Seal",
    sealColor: apiItem.sealColor || preset.sealColor || "#1e3a8a",
    qrEnabled: apiItem.qrEnabled ?? preset.qrEnabled ?? true,
    signatureType: apiItem.signatureType || preset.signatureType || "Principal",
    refPrefix: apiItem.refPrefix || preset.refPrefix || (type === "Report" ? "REP" : type === "Letter" ? "LTR" : "CERT"),
  };
}

export function getStoredCertificateTemplates() {
  if (typeof window !== "undefined" && Array.isArray(window.__activeCertificateTemplates)) {
    return window.__activeCertificateTemplates.map((t) => ({ ...t }));
  }
  return [];
}

export function saveCertificateTemplates(templatesList) {
  // Pure database mode: Templates persist directly to MySQL via templateApi endpoints
}

export function extractCleanCertificateBody(rawContent) {
  if (!rawContent) return "";
  let str = String(rawContent).trim();

  // If contains HTML markup
  if (/<[a-z][\s\S]*>/i.test(str)) {
    if (typeof window !== "undefined" && typeof DOMParser !== "undefined") {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(str, "text/html");
        
        // Remove style, script, head, headers, footers
        const elementsToRemove = doc.querySelectorAll(
          "h1, h2, h3, h4, h5, h6, header, footer, style, script, head"
        );
        elementsToRemove.forEach((el) => el.remove());

        // Replace br with newline
        doc.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));

        // Replace p, div, tr, li with newlines
        doc.querySelectorAll("p, div, tr, li").forEach((el) => {
          el.prepend(document.createTextNode("\n"));
          el.append(document.createTextNode("\n"));
        });

        str = doc.body.textContent || "";
      } catch {
        // Fallback regex parsing if DOMParser fails
        str = str.replace(/<style[\s\S]*?<\/style>/gi, "");
        str = str.replace(/<script[\s\S]*?<\/script>/gi, "");
        str = str.replace(/<h[1-6][\s\S]*?<\/h[1-6]>/gi, "");
        str = str.replace(/<header[\s\S]*?<\/header>/gi, "");
        str = str.replace(/<footer[\s\S]*?<\/footer>/gi, "");
        str = str.replace(/<br\s*\/?>/gi, "\n");
        str = str.replace(/<\/p>|<\/div>|<\/tr>|<\/li>/gi, "\n");
        str = str.replace(/<[^>]+>/g, " ");
      }
    } else {
      str = str.replace(/<style[\s\S]*?<\/style>/gi, "");
      str = str.replace(/<script[\s\S]*?<\/script>/gi, "");
      str = str.replace(/<h[1-6][\s\S]*?<\/h[1-6]>/gi, "");
      str = str.replace(/<header[\s\S]*?<\/header>/gi, "");
      str = str.replace(/<footer[\s\S]*?<\/footer>/gi, "");
      str = str.replace(/<br\s*\/?>/gi, "\n");
      str = str.replace(/<\/p>|<\/div>|<\/tr>|<\/li>/gi, "\n");
      str = str.replace(/<[^>]+>/g, " ");
    }
  }

  // Remove any remaining tags
  str = str.replace(/<[^>]+>/g, " ");

  // Strip known leaked legacy header phrases
  str = str.replace(/BOARD OF INTERMEDIATE EDUCATION[,\s]+ANDHRA PRADESH\s+(?:STUDY\s*&\s*BONAFIDE|BONAFIDE|STUDY)\s+CERTIFICATE/gi, "");
  str = str.replace(/COLLEGE TRANSFER CERTIFICATE\s*\([^)]*\)/gi, "");
  str = str.replace(/BIEAP STUDY & BONAFIDE CERTIFICATE/gi, "");

  // Strip known leaked legacy footer phrases
  str = str.replace(/Date:\s*\d{2}\/\d{2}\/\d{4}\s*Place:\s*[A-Za-z\s]+PRINCIPAL\s*\([^)]*\)/gi, "");
  str = str.replace(/PRINCIPAL\s*\([^)]*\)/gi, "");
  str = str.replace(/SIGNATURE OF PRINCIPAL/gi, "");
  str = str.replace(/\(College Seal\)/gi, "");

  // Clean lines, eliminate header/footer artifacts
  const cleanLines = str
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => {
      if (!line) return false;
      const lower = line.toLowerCase();
      if (
        lower.startsWith("college name") ||
        lower.startsWith("college address") ||
        lower.includes("recognized by board") ||
        lower.includes("office seal") ||
        lower.includes("college seal") ||
        lower.includes("principal / head") ||
        lower.includes("principal signature") ||
        lower.includes("authorized signature") ||
        lower.includes("scan to verify") ||
        lower.includes("certificate no:") ||
        lower.includes("issued by") ||
        lower.startsWith("signature of principal") ||
        lower.startsWith("principal (college seal)")
      ) {
        return false;
      }
      return true;
    });

  return cleanLines.join("\n\n").trim();
}

const INITIAL_TEMPLATES = [
  ...DEFAULT_ALL_TEMPLATES,
];

const DYNAMIC_FIELD_TOKENS = [
  "{{student_name}}",
  "{{admission_no}}",
  "{{roll_no}}",
  "{{father_name}}",
  "{{mother_name}}",
  "{{academic_year}}",
  "{{academic_level}}",
  "{{group_name}}",
  "{{section}}",
  "{{board_name}}",
  "{{course_name}}",
  "{{certificate_number}}",
  "{{issue_date}}",
  "{{place}}",
  "{{purpose}}",
  "{{principal_name}}",
  "{{study_from}}",
  "{{study_to}}",
  "{{conduct_rating}}",
  "{{medium}}",
  "{{mother_tongue}}",
  "{{caste_category}}",
  "{{dob}}",
  "{{dob_words}}",
  "{{second_language}}",
  "{{class_leaving}}",
  "{{qualified_for_promotion}}",
  "{{leaving_date}}",
  "{{reason_for_leaving}}",
  "{{dues_cleared}}",
  "{{scholarship_concession}}",
  "{{identification_marks}}",
  "{{amount_paid}}",
  "{{amount_in_words}}",
  "{{fee_type}}",
];

export default function TemplatesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();

  const { selectedCampus, selectedCampusId, loading: campusLoading } = useCampusContext();
  const { selectedBoard, selectedAcademicYear } = useAcademicContext();

  const activeCampusId = useMemo(() => {
    const raw = selectedCampusId || selectedCampus?.campusId || selectedCampus?.id;
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : null;
  }, [selectedCampusId, selectedCampus]);

  const institutionBranding = useMemo(
    () => getActiveInstitutionBranding(selectedCampus, selectedBoard, selectedAcademicYear),
    [selectedCampus, selectedBoard, selectedAcademicYear]
  );

  const [templates, setTemplates] = useState([]);
  const [categoriesList, setCategoriesList] = useState([
    "All Categories",
    "Student Certificate",
    "Certificate",
    "BulkUpload",
    "Document",
    "Academic",
    "HR",
    "Finance",
    "Admission",
    "Report",
  ]);
  const [loading, setLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState("");
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);

  // Load templates and categories strictly from live DB API for the current college & campus
  const loadTemplatesFromApi = useCallback(async () => {
    if (campusLoading) return;
    try {
      setLoading(true);
      try {
        const catRes = await templateApi.getTemplateCategories();
        const cats = catRes?.data || (Array.isArray(catRes) ? catRes : []);
        if (Array.isArray(cats) && cats.length > 0) {
          const combinedCats = [
            "All Categories",
            ...new Set([...cats, "Student Certificate", "Certificate", "BulkUpload", "Document", "Academic", "HR", "Finance", "Admission", "Report"]),
          ];
          setCategoriesList(combinedCats);
        }
      } catch (catErr) {
        console.warn("GET /api/v1/settings/templates/categories offline/fallback:", catErr);
      }

      const res = await templateApi.getTemplates({ pageSize: 100, campusId: activeCampusId });
      const items = res?.data?.items || res?.items || res?.data || (Array.isArray(res) ? res : []);
      if (Array.isArray(items) && items.length > 0) {
        const normalizedList = items
          .map((apiItem) => normalizeApiTemplate(apiItem, DEFAULT_ALL_TEMPLATES, institutionBranding))
          .filter(Boolean);
        setTemplates(normalizedList);
        if (typeof window !== "undefined") {
          window.__activeCertificateTemplates = normalizedList.filter((t) => t.isActive);
        }
      } else {
        setTemplates([]);
        if (typeof window !== "undefined") {
          window.__activeCertificateTemplates = [];
        }
      }
    } catch (err) {
      console.warn("GET /api/v1/settings/templates failed:", err);
      setTemplates([]);
    } finally {
      setLoading(false);
    }
  }, [campusLoading, activeCampusId, institutionBranding]);

  useEffect(() => {
    loadTemplatesFromApi();
  }, [loadTemplatesFromApi]);

  useLiveModuleSync("Templates", () => {
    loadTemplatesFromApi();
  });

  // Active Main Tab: "all" | "certificates" | "reports" | "letters" | "upload"
  const [activeTab, setActiveTab] = useState(() => {
    if (location.pathname.includes("/upload")) return "upload";
    return "certificates";
  });

  // Common filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All Categories");
  const [selectedStatus, setSelectedStatus] = useState("All");
  const [selectedCertType, setSelectedCertType] = useState("All Certificate Types");
  const [sortBy, setSortBy] = useState("Default Order");

  // Determine current route screen view mode
  const viewMode = useMemo(() => {
    const path = location.pathname;
    if (path.includes("/certificates/") && path.includes("/edit")) return "edit-certificate";
    if (path.includes("/reports/") && path.includes("/edit")) return "edit-report";
    if (path.includes("/letters/") && path.includes("/edit")) return "edit-letter";
    if (path.includes("/preview")) return "preview";
    if (path.endsWith("/upload")) return "upload-route";
    if (path.endsWith("/add")) return "add-template";
    return "dashboard";
  }, [location.pathname]);

  // Current active template target for editor or preview
  const currentTemplate = useMemo(() => {
    if (!id) return templates[0] || INITIAL_TEMPLATES[0];
    return (
      templates.find((t) => String(t.id) === String(id) || String(t.templateCode) === String(id)) ||
      INITIAL_TEMPLATES[0]
    );
  }, [id, templates]);

  // Helper toast notification
  const notify = useCallback((msg) => {
    setToastMessage(msg);
  }, []);

  // Handler: Demo download template
  const handleDownloadTemplate = useCallback(
    (template) => {
      const target = template || currentTemplate;
      const curDate = target.issueDate || getPresentDateFormatted();
      const curPlace = target.place || institutionBranding.place;
      const renderedBody = renderWithDemoData(target.content || target.body || target.description, target, {
        place: curPlace,
        issue_date: curDate,
        college_name: institutionBranding.collegeName,
      });
      const content = `${institutionBranding.collegeName.toUpperCase()} MANAGEMENT SYSTEM\n=========================================\n${target.name.toUpperCase()}\nRef No: ${target.refPrefix || "CERT"}/2026/001 | Date: ${curDate}\nCategory: ${target.category}\nVersion: ${target.version}\nStatus: ${target.status}\n=========================================\n\n${renderedBody}\n\nPurpose: ${target.purpose || "Official Use"}\nPlace: ${curPlace}\nDate: ${curDate}\nSignature: ${target.signatureType || "Principal"}, ${institutionBranding.collegeName}\n`;
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${target.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_template.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify(`Downloaded demo file for "${target.name}".`);
    },
    [currentTemplate, institutionBranding, notify]
  );

  // Handler: Duplicate template
  const handleDuplicateTemplate = useCallback(
    async (template) => {
      try {
        const numericId = Number(template.id);
        if (Number.isFinite(numericId) && numericId > 0) {
          const duplicated = await templateApi.duplicateTemplate(numericId, activeCampusId);
          if (duplicated?.id) {
            await loadTemplatesFromApi();
            notify(`Duplicated template "${template.name}" successfully.`);
            return;
          }
        }
      } catch (err) {
        const msg = err?.response?.data?.message || err?.message || "Failed to duplicate template.";
        notify(msg);
        return;
      }
      const code = `COPY_${template.templateCode || template.id}_${Date.now()}`;
      try {
        await templateApi.createTemplate(
          {
            templateCode: code,
            title: `Copy of ${template.name}`,
            category: template.category,
            type: template.type,
            contentBody: template.content,
            placeholders: template.dynamicFields || template.placeholders || [],
            isActive: false,
          },
          activeCampusId
        );
        await loadTemplatesFromApi();
        notify(`Duplicated template "${template.name}" as draft.`);
      } catch (err) {
        const msg = err?.response?.data?.message || err?.message || "Failed to duplicate template.";
        notify(msg);
      }
    },
    [activeCampusId, loadTemplatesFromApi, notify]
  );

  // Handler: Reset built-in template to default design
  const handleResetToDefault = useCallback(
    (templateId) => {
      const defaultVersion = DEFAULT_ALL_TEMPLATES.find((t) => t.id === templateId);
      if (!defaultVersion) {
        notify("Only built-in default templates can be reset to default.");
        return;
      }
      if (window.confirm(`Reset "${defaultVersion.name}" to its original built-in design? This will overwrite your custom changes for this template.`)) {
        setTemplates((prev) => prev.map((t) => (t.id === templateId ? { ...defaultVersion } : t)));
        notify(`Reset "${defaultVersion.name}" to original default design.`);
      }
    },
    [notify]
  );

  // Handler: Set template as default for its certificate type / category
  const handleSetDefaultTemplate = useCallback(
    async (templateId) => {
      try {
        const numId = Number(templateId);
        if (Number.isFinite(numId) && numId > 0) {
          await templateApi.setDefaultTemplate(numId, activeCampusId);
          await loadTemplatesFromApi();
          notify("Template marked as default successfully.");
          return;
        }
      } catch (err) {
        const msg = err?.response?.data?.message || err?.message || "Failed to set template as default.";
        notify(msg);
        return;
      }
      setTemplates((prev) =>
        prev.map((t) => (t.id === templateId ? { ...t, isDefault: true } : { ...t, isDefault: false }))
      );
      notify("Template marked as default.");
    },
    [activeCampusId, loadTemplatesFromApi, notify]
  );

  // Handler: Save / Publish template to API
  const handleSaveTemplate = useCallback(
    async (updated) => {
      try {
        const numericId = Number(updated.id);
        const isExistingDbRecord = Number.isFinite(numericId) && numericId > 0;
        if (isExistingDbRecord) {
          await templateApi.updateTemplate(
            numericId,
            {
              title: updated.name,
              category: updated.category,
              type: updated.type,
              certificateType: updated.certificateType || updated.name || updated.category,
              contentBody: updated.content || updated.body || updated.description || updated.name,
              placeholders: updated.dynamicFields || updated.placeholders || [],
              logoPath: updated.logoPath || null,
              isDefault: Boolean(updated.isDefault),
              isActive: updated.status !== "Inactive" && updated.status !== "Draft",
            },
            activeCampusId
          );
        } else {
          const res = await templateApi.createTemplate(
            {
              templateCode:
                updated.templateCode ||
                `${String(updated.name || "TMPL").toUpperCase().replace(/[^A-Z0-9]+/g, "_").slice(0, 30)}_${Date.now()}`,
              title: updated.name,
              category: updated.category,
              type: updated.type,
              certificateType: updated.certificateType || updated.name || updated.category,
              contentBody: updated.content || updated.body || updated.description || updated.name,
              placeholders: updated.dynamicFields || updated.placeholders || [],
              logoPath: updated.logoPath || null,
              isDefault: Boolean(updated.isDefault),
              isActive: updated.status !== "Inactive" && updated.status !== "Draft",
            },
            activeCampusId
          );
          if (res?.id) updated.id = res.id;
        }
        await loadTemplatesFromApi();
        notify(`Template "${updated.name}" saved successfully.`);
      } catch (err) {
        const msg = err?.response?.data?.message || err?.message || "Failed to save template.";
        notify(msg);
        throw err;
      }
    },
    [activeCampusId, loadTemplatesFromApi, notify]
  );

  // Handler: Toggle active status
  const handleToggleActive = useCallback(
    async (templateId) => {
      try {
        const numId = Number(templateId);
        if (Number.isFinite(numId) && numId > 0) {
          await templateApi.toggleTemplateActive(numId, activeCampusId);
          await loadTemplatesFromApi();
          notify("Template active status updated.");
          return;
        }
      } catch (err) {
        const msg = err?.response?.data?.message || err?.message || "Failed to update template status.";
        notify(msg);
        return;
      }
      setTemplates((prev) =>
        prev.map((t) => {
          if (t.id === templateId) {
            const nextStatus = t.status === "Active" ? "Inactive" : "Active";
            return { ...t, status: nextStatus, isActive: nextStatus === "Active" };
          }
          return t;
        })
      );
      notify("Template active status updated.");
    },
    [activeCampusId, loadTemplatesFromApi, notify]
  );

  // Handler: Delete template (Admin-created only)
  const handleDeleteTemplate = useCallback(
    async (templateId) => {
      const target = templates.find((t) => String(t.id) === String(templateId));
      if (target?.builtIn) {
        notify("Default system certificate templates cannot be deleted.");
        setDeleteConfirmId(null);
        return;
      }

      try {
        const numId = Number(templateId);
        if (Number.isFinite(numId) && numId > 0) {
          await templateApi.deleteTemplate(numId, activeCampusId);
        }
        setTemplates((prev) => prev.filter((t) => String(t.id) !== String(templateId)));
        setDeleteConfirmId(null);
        notify("Template deleted successfully.");
      } catch (err) {
        const msg = err?.response?.data?.message || err?.message || "Failed to delete template.";
        notify(msg);
        setDeleteConfirmId(null);
      }
    },
    [activeCampusId, templates, notify]
  );

  // Filtered Templates calculation
  const filteredTemplates = useMemo(() => {
    return templates
      .filter((t) => {
        // Tab filter
        if (activeTab === "certificates" && t.type !== "Certificate" && t.type !== "Document" && t.type !== "Bulk Upload") return false;
        if (activeTab === "reports" && t.type !== "Report") return false;
        if (activeTab === "letters" && t.type !== "Letter") return false;

        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchesName = String(t.name || "").toLowerCase().includes(q);
          const matchesCat = String(t.category || "").toLowerCase().includes(q);
          const matchesType = String(t.type || "").toLowerCase().includes(q);
          if (!matchesName && !matchesCat && !matchesType) return false;
        }

        // Category filter
        if (
          selectedCategory !== "All Categories" &&
          String(t.category || "").trim().toLowerCase() !== String(selectedCategory).trim().toLowerCase()
        ) {
          return false;
        }

        // Status filter
        if (selectedStatus !== "All" && t.status !== selectedStatus) return false;

        // Cert type filter
        if (selectedCertType !== "All Certificate Types" && selectedCertType !== "All Types") {
          if (!String(t.name || "").toLowerCase().includes(selectedCertType.toLowerCase())) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === "Recently Updated") {
          return (new Date(b.updatedAt || 0).getTime() || 0) - (new Date(a.updatedAt || 0).getTime() || 0);
        }
        if (sortBy === "Name A-Z") return String(a.name || "").localeCompare(String(b.name || ""));
        if (sortBy === "Name Z-A") return String(b.name || "").localeCompare(String(a.name || ""));
        if (sortBy === "Category") return String(a.category || "").localeCompare(String(b.category || ""));
        if (sortBy === "Status") return String(a.status || "").localeCompare(String(b.status || ""));
        return 0; // Default Order preserves initial sequence
      });
  }, [templates, activeTab, searchQuery, selectedCategory, selectedStatus, selectedCertType, sortBy]);

  // Render sub-screens depending on viewMode
  if (viewMode === "edit-certificate") {
    return (
      <CertificateEditorScreen
        template={currentTemplate}
        branding={institutionBranding}
        onSave={handleSaveTemplate}
        onResetDefault={() => handleResetToDefault(currentTemplate.id)}
        onDownload={handleDownloadTemplate}
        notify={notify}
      />
    );
  }

  if (viewMode === "edit-report") {
    return (
      <ReportEditorScreen
        template={currentTemplate}
        branding={institutionBranding}
        onSave={handleSaveTemplate}
        notify={notify}
      />
    );
  }

  if (viewMode === "edit-letter") {
    return (
      <LetterEditorScreen
        template={currentTemplate}
        branding={institutionBranding}
        onSave={handleSaveTemplate}
        notify={notify}
      />
    );
  }

  if (viewMode === "preview") {
    return (
      <TemplatePreviewScreen
        template={currentTemplate}
        branding={institutionBranding}
        onDownload={handleDownloadTemplate}
        notify={notify}
      />
    );
  }

  if (viewMode === "add-template") {
    return (
      <AddTemplateWizardScreen
        onAdd={async (newTemp) => {
          await handleSaveTemplate(newTemp);
          if (newTemp.type === "Report") setActiveTab("reports");
          else if (newTemp.type === "Letter") setActiveTab("letters");
          else setActiveTab("certificates");
          navigate("/admin-dashboard/settings/templates");
        }}
      />
    );
  }

  return (
    <DashboardLayout
      title="Document & Certificate Templates"
      subtitle="Download, customize and manage templates for various documents and certificates."
      breadcrumb={["Home", "Settings", "Templates"]}
    >
      <main className="templates-main-container">
        {/* Top Bar: Back Navigation + Segmented Tabs + Primary Action */}
        <div className="templates-top-controls">
          <div className="templates-nav-and-tabs">
            <Link to="/admin-dashboard/settings" className="templates-back-link">
              <ArrowLeft size={15} /> Back to Settings
            </Link>

            <nav className="templates-tabs-bar" aria-label="Template Categories">
              <button
                type="button"
                className={`templates-tab-btn ${activeTab === "all" ? "active" : ""}`}
                onClick={() => setActiveTab("all")}
              >
                <FolderKanban size={14} /> All
              </button>
              <button
                type="button"
                className={`templates-tab-btn ${activeTab === "certificates" ? "active" : ""}`}
                onClick={() => setActiveTab("certificates")}
              >
                <Award size={14} /> Certificates
              </button>
              <button
                type="button"
                className={`templates-tab-btn ${activeTab === "reports" ? "active" : ""}`}
                onClick={() => setActiveTab("reports")}
              >
                <FileSpreadsheet size={14} /> Reports
              </button>
              <button
                type="button"
                className={`templates-tab-btn ${activeTab === "letters" ? "active" : ""}`}
                onClick={() => setActiveTab("letters")}
              >
                <FileText size={14} /> Letters
              </button>
              <button
                type="button"
                className={`templates-tab-btn ${activeTab === "upload" ? "active" : ""}`}
                onClick={() => setActiveTab("upload")}
              >
                <UploadCloud size={14} /> Upload Templates
              </button>
            </nav>
          </div>

          {activeTab !== "upload" && (
            <button
              type="button"
              className="cms-btn cms-btn-primary templates-add-btn"
              onClick={() => navigate("/admin-dashboard/settings/templates/add")}
            >
              <Plus size={15} /> Add New Template
            </button>
          )}
        </div>

        {/* Upload Templates Screen when activeTab is upload */}
        {activeTab === "upload" ? (
          <UploadTemplateTabSection
            onUploaded={async (newTemp) => {
              await handleSaveTemplate(newTemp);
              if (newTemp.type === "Report") setActiveTab("reports");
              else if (newTemp.type === "Letter") setActiveTab("letters");
              else setActiveTab("certificates");
            }}
            notify={notify}
          />
        ) : (
          <section className="templates-surface-card">
            {/* Common Top Toolbar */}
            <div className="templates-toolbar">
              <div className="templates-search-box">
                <Search3DIcon size={15} className="templates-search-icon" />
                <input
                  type="text"
                  placeholder="Search templates..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button type="button" className="templates-clear-search" onClick={() => setSearchQuery("")}>
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="templates-filter-group">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="templates-select-filter"
                >
                  {categoriesList.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>

                {activeTab === "certificates" && (
                  <select
                    value={selectedCertType}
                    onChange={(e) => setSelectedCertType(e.target.value)}
                    className="templates-select-filter"
                  >
                    <option value="All Certificate Types">All Certificate Types</option>
                    <option value="Bonafide">Bonafide</option>
                    <option value="Study">Study</option>
                    <option value="Conduct">Conduct</option>
                    <option value="Transfer">Transfer</option>
                  </select>
                )}

                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  className="templates-select-filter"
                >
                  <option value="All">All Status</option>
                  <option value="Active">Active</option>
                  <option value="Draft">Draft</option>
                  <option value="Inactive">Inactive</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="templates-select-filter"
                >
                  <option value="Default Order">Default Order (1-5)</option>
                  <option value="Recently Updated">Recently Updated</option>
                  <option value="Name A-Z">Name A-Z</option>
                  <option value="Name Z-A">Name Z-A</option>
                  <option value="Category">Category</option>
                  <option value="Status">Status</option>
                </select>
              </div>
            </div>

            {/* TAB 3: REPORTS TABLE VIEW */}
            {activeTab === "reports" ? (
              <ReportsTableView
                templates={filteredTemplates}
                onEdit={(item) => navigate(`/admin-dashboard/settings/templates/reports/${item.id}/edit`)}
                onPreview={(item) => navigate(`/admin-dashboard/settings/templates/${item.id}/preview`)}
                onDownload={handleDownloadTemplate}
                onDuplicate={handleDuplicateTemplate}
                onDelete={(item) => setDeleteConfirmId(item.id)}
              />
            ) : (
              /* CARDS GRID FOR ALL / CERTIFICATES / LETTERS */
              <div className="templates-cards-grid">
                {/* Always include "+ Add New Template" dashed card */}
                <article
                  className="templates-card add-new-dashed-card"
                  onClick={() => navigate("/admin-dashboard/settings/templates/add")}
                >
                  <div className="add-dashed-content">
                    <span className="add-dashed-icon"><Plus size={22} /></span>
                    <h3>Add New Template</h3>
                    <p>Create a custom certificate, report or document template.</p>
                  </div>
                </article>

                {loading ? (
                  <div className="templates-empty-state">
                    <div className="empty-state-icon-wrap">
                      <RefreshCw size={24} className="empty-state-icon is-spinning" />
                    </div>
                    <h4>Loading templates...</h4>
                    <p>Fetching configured templates for your institution.</p>
                  </div>
                ) : filteredTemplates.length === 0 ? (
                  <div className="templates-empty-state">
                    <div className="empty-state-icon-wrap">
                      <FileText size={26} className="empty-state-icon" />
                    </div>
                    <h4>No templates available</h4>
                    <p>No certificate templates have been configured yet. Click "Add New Template" or switch to Upload Templates to create one.</p>
                  </div>
                ) : (
                  filteredTemplates.map((item) => (
                    <TemplateCard
                      key={item.id}
                      template={item}
                      onEdit={() => {
                        if (item.type === "Certificate") navigate(`/admin-dashboard/settings/templates/certificates/${item.id}/edit`);
                        else if (item.type === "Report") navigate(`/admin-dashboard/settings/templates/reports/${item.id}/edit`);
                        else navigate(`/admin-dashboard/settings/templates/letters/${item.id}/edit`);
                      }}
                      onPreview={() => navigate(`/admin-dashboard/settings/templates/${item.id}/preview`)}
                      onDownload={() => handleDownloadTemplate(item)}
                      onDuplicate={() => handleDuplicateTemplate(item)}
                      onResetDefault={() => handleResetToDefault(item.id)}
                      onSetDefault={() => handleSetDefaultTemplate(item.id)}
                      onToggleActive={() => handleToggleActive(item.id)}
                      onDelete={() => setDeleteConfirmId(item.id)}
                    />
                  ))
                )}
              </div>
            )}
          </section>
        )}

        {/* Delete Confirmation Dialog */}
        {deleteConfirmId && (
          <div className="cms-overlay">
            <div className="cms-modal sm">
              <div className="cms-modal-head">
                <h3>Confirm Delete</h3>
              </div>
              <div className="cms-modal-body">
                <p>Are you sure you want to delete this custom template? This action cannot be undone.</p>
              </div>
              <div className="cms-modal-foot">
                <button type="button" className="cms-btn cms-btn-ghost" onClick={() => setDeleteConfirmId(null)}>
                  Cancel
                </button>
                <button type="button" className="cms-btn cms-btn-danger" onClick={() => handleDeleteTemplate(deleteConfirmId)}>
                  Delete Template
                </button>
              </div>
            </div>
          </div>
        )}

        <Toast message={toastMessage} onClose={() => setToastMessage("")} />
      </main>
    </DashboardLayout>
  );
}

// Sub-Component: Individual Template Card
function TemplateCard({ template, onEdit, onPreview, onDownload, onDuplicate, onResetDefault, onSetDefault, onToggleActive, onDelete }) {
  const [showMenu, setShowMenu] = useState(false);
  const safeType = String(template?.type || "Certificate").toLowerCase();
  const safeStatus = String(template?.status || "Active").toLowerCase();
  const safeName = String(template?.name || template?.title || "Untitled Template");

  return (
    <article className={`templates-card accent-${template.accent || 'default'}`}>
      <div className="templates-card-thumb">
        <div
          className={`mock-thumb-bg ${safeType}`}
          style={{
            borderColor: template.borderColor || '#1e3a8a',
            borderStyle: 'double',
            borderWidth: '2px',
          }}
        >
          <div className="thumb-watermark-logo">{template.collegeName || "COLLEGE"}</div>

          {/* Mini College Header */}
          <div className="thumb-header-area">
            <div className="thumb-college-title" style={{ color: template.borderColor || '#1e3a8a' }}>
              {template.collegeName || "COLLEGE NAME"}
            </div>
            <div className="thumb-college-sub">
              {template.campusName
                ? (/campus$/i.test(template.campusName) ? template.campusName : `${template.campusName} Campus`)
                : "(Intermediate / Junior College)"}
            </div>
            <div className="thumb-ref-line">
              <span>Ref: {template.refPrefix || "BC"}/2026/001</span>
              <span>{template.issueDate || getPresentDateFormatted()}</span>
            </div>
          </div>

          {/* Mini Title Badge */}
          <div className="thumb-title-badge-wrap">
            <span
              className="thumb-title-badge"
              style={{
                backgroundColor: template.badgeBgColor || template.borderColor || '#1e3a8a',
                color: template.badgeTextColor || '#ffffff',
              }}
            >
              {safeName.toUpperCase()}
            </span>
          </div>

          {/* Mini Document Content Body */}
          <div className="thumb-mini-body-text">
            This is to certify that <strong>Rahul Kumar</strong> (ADM-2026-0017) is a bonafide student of {template.collegeName || "the College"}.
          </div>

          {/* Mini Footer: Place, QR, Seal, Signature */}
          <div className="thumb-mini-footer">
            <div className="thumb-footer-left">
              <div className="thumb-mini-place">{template.place || template.campusName || "Campus"}</div>
              {template.qrEnabled !== false && <span className="thumb-mini-qr">QR</span>}
            </div>
            <div className="thumb-footer-center">
              <div className="thumb-mini-seal" style={{ borderColor: template.borderColor || '#1e3a8a', color: template.borderColor || '#1e3a8a' }}>
                <span>SEAL</span>
              </div>
            </div>
            <div className="thumb-footer-right">
              <span className="thumb-mini-sig-script">{template.signatureType || "Principal"}</span>
              <span className="thumb-mini-sig-label">{template.collegeName || "College"}</span>
            </div>
          </div>
        </div>

        <div className="thumb-badges-wrap">
          {template.isDefault && <span className="templates-builtin-badge">Default</span>}
          <span className={`templates-status-badge status-${safeStatus}`}>
            {template.status || "Active"}
          </span>
        </div>
      </div>

      <div className="templates-card-body">
        <h3 className="templates-card-title">{safeName}</h3>
        <div className="templates-card-meta">
          <span className="templates-cat-tag">{template.category || "Student Certificate"}</span>
          <span className="templates-date">Updated: {template.lastModified}</span>
        </div>
      </div>

      <div className="templates-card-actions">
        <button type="button" className="cms-btn cms-btn-ghost action-btn" onClick={onEdit} title="Edit Template">
          <Edit size={11.5} /> Edit
        </button>
        <button type="button" className="cms-btn cms-btn-ghost action-btn" onClick={onPreview} title="Preview Template">
          <Eye size={11.5} /> Preview
        </button>
        <button type="button" className="cms-btn cms-btn-primary action-btn" onClick={onDownload} title="Download Template Demo">
          <Download size={11.5} /> Download
        </button>
        <div className="more-menu-wrap">
          <button type="button" className="more-menu-trigger" onClick={() => setShowMenu(!showMenu)} title="More options">
            •••
          </button>
          {showMenu && (
            <div className="more-menu-dropdown" onMouseLeave={() => setShowMenu(false)}>
              <button type="button" onClick={() => { setShowMenu(false); onDuplicate(); }}>
                <Copy size={13} /> Duplicate
              </button>
              <button type="button" onClick={() => { setShowMenu(false); onSetDefault && onSetDefault(); }}>
                <CheckCircle2 size={13} /> Set as Default
              </button>
              <button type="button" onClick={() => { setShowMenu(false); onToggleActive && onToggleActive(); }}>
                <RefreshCw size={13} /> {template.status === "Active" ? "Mark Inactive" : "Mark Active"}
              </button>
              {template.builtIn ? (
                <>
                  <button type="button" onClick={() => { setShowMenu(false); onResetDefault(); }}>
                    <RotateCcw size={13} /> Reset to Default
                  </button>
                  <button
                    type="button"
                    className="disabled-menu-btn"
                    title="Default system certificate templates cannot be deleted."
                    disabled
                  >
                    <Lock size={13} /> Delete (Protected)
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => { setShowMenu(false); onDelete(); }} className="danger-text">
                  <Trash2 size={13} /> Delete
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

// Sub-Component: Reports Table View (Tab 3)
function ReportsTableView({ templates, onEdit, onPreview, onDownload, onDuplicate, onDelete }) {
  return (
    <div className="templates-table-wrapper">
      <table className="templates-table">
        <thead>
          <tr>
            <th>Template Name</th>
            <th>Category</th>
            <th>Format</th>
            <th>Last Modified</th>
            <th>Status</th>
            <th className="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {templates.map((item) => (
            <tr key={item.id}>
              <td className="font-semibold">{item.name}</td>
              <td><span className="templates-cat-tag">{item.category}</span></td>
              <td><span className={`format-badge format-${item.format.toLowerCase()}`}>{item.format}</span></td>
              <td>{item.lastModified}</td>
              <td><span className={`templates-status-badge status-${item.status.toLowerCase()}`}>{item.status}</span></td>
              <td className="text-right">
                <div className="table-actions-row">
                  <button type="button" className="cms-btn cms-btn-ghost sm-btn" onClick={() => onPreview(item)}>
                    <Eye size={13} /> Preview
                  </button>
                  <button type="button" className="cms-btn cms-btn-ghost sm-btn" onClick={() => onEdit(item)}>
                    <Edit size={13} /> Edit
                  </button>
                  <button type="button" className="cms-btn cms-btn-primary sm-btn" onClick={() => onDownload(item)}>
                    <Download size={13} /> Download
                  </button>
                  <button type="button" className="cms-btn cms-btn-ghost sm-icon-btn" onClick={() => onDuplicate(item)} title="Duplicate">
                    <Copy size={13} />
                  </button>
                  {!item.builtIn && (
                    <button type="button" className="cms-btn cms-btn-ghost sm-icon-btn danger-btn" onClick={() => onDelete(item)} title="Delete">
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Sub-Component: Certificate Editor Screen (3-Column Layout with Real-Time Live Preview)
function CertificateEditorScreen({ template, branding, onSave, onResetDefault, onDownload, notify }) {
  const navigate = useNavigate();
  const resolvedBranding = branding || getActiveInstitutionBranding();

  // Active Tool navigation: Fields | Text | Images | QR Code | Signature | Shapes | Background | Settings
  const [activeTool, setActiveTool] = useState("Fields");

  // Metadata & Properties State
  const [templateName, setTemplateName] = useState(template.name || "Bonafide Certificate");
  const [certType, setCertType] = useState(template.category || "Student Certificate");
  const [status, setStatus] = useState(template.status || "Active");
  const [version, setVersion] = useState(template.version || "1");

  // Content Live States
  const [institutionName, setInstitutionName] = useState(resolvedBranding.collegeName.toUpperCase());
  const [tagline, setTagline] = useState(resolvedBranding.tagline);
  const [addressText, setAddressText] = useState(resolvedBranding.campusAddress);
  const [placeText, setPlaceText] = useState(template.place || resolvedBranding.place);
  const [issueDate, setIssueDate] = useState(template.issueDate || getPresentDateFormatted());
  const [bodyText, setBodyText] = useState(
    cleanCertificateContent(
      template.content,
      `This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}) bearing Admission Number {{admission_no}} is a bonafide student of {{college_name}} ({{campus_name}}).`
    )
  );
  const [purposeText, setPurposeText] = useState(template.purpose || "Higher Education");

  // Text Styling Live States
  const [fontFamily, setFontFamily] = useState("Georgia, serif");
  const [fontSize, setFontSize] = useState("14px");
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isUnderline, setIsUnderline] = useState(false);
  const [textAlign, setTextAlign] = useState("center");
  const [textColor, setTextColor] = useState("#1e293b");
  const [badgeBgColor, setBadgeBgColor] = useState(template.badgeBgColor || template.borderColor || "#1e3a8a");
  const [badgeTextColor, setBadgeTextColor] = useState("#ffffff");

  // Background & Border Live States
  const [borderStyle, setBorderStyle] = useState(template.borderStyle || "Navy Ornate");
  const [borderColor, setBorderColor] = useState(template.borderColor || "#1e3a8a");
  const [bgCanvasColor, setBgCanvasColor] = useState("#ffffff");
  const [watermarkText, setWatermarkText] = useState(resolvedBranding.collegeName.toUpperCase());
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.04);

  // Logo & Seal Live States
  const [customLogoUrl, setCustomLogoUrl] = useState(template.logoPath || null);
  const [logoSize, setLogoSize] = useState(42);
  const [seal, setSeal] = useState(template.seal || "Principal Seal");
  const [sealColor, setSealColor] = useState(template.sealColor || template.borderColor || "#1e3a8a");

  // QR Code Live States
  const [qrEnabled, setQrEnabled] = useState(template.qrEnabled ?? true);
  const [qrPosition, setQrPosition] = useState("Bottom Left");
  const [qrSize, setQrSize] = useState(44);
  const [qrLabel, setQrLabel] = useState("Scan to verify");

  // Signature Live States
  const [signatureType, setSignatureType] = useState(template.signatureType || "Principal");
  const [signaturePos, setSignaturePos] = useState("Bottom Right");
  const [signatureStyle, setSignatureStyle] = useState("Cursive Hand");

  // Layout & Visibility Live States
  const [orientation, setOrientation] = useState(template.orientation || "Landscape");
  const [pageSize, setPageSize] = useState(template.pageSize || "A4");
  const [showLogo, setShowLogo] = useState(true);
  const [showSeal, setShowSeal] = useState(true);
  const [showSignature, setShowSignature] = useState(true);
  const [zoomLevel, setZoomLevel] = useState(100);

  // Demo interpolation toggle
  const [useDemoDataInPreview, setUseDemoDataInPreview] = useState(true);

  const [logoPath, setLogoPath] = useState(template.logoPath || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTemplateName(template.name || "Bonafide Certificate");
    setCertType(template.category || "Student Certificate");
    setStatus(template.status || "Active");
    setVersion(template.version || "1");
    if (template.logoPath) {
      setLogoPath(template.logoPath);
      setCustomLogoUrl(template.logoPath);
    }
  }, [template.id, template.name, template.category, template.status, template.version, template.logoPath]);

  // Handle Logo Upload with persistent server storage
  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const uploadRes = await templateApi.uploadTemplateLogo(file);
        if (uploadRes?.logoUrl || uploadRes?.logoPath) {
          const pathOrUrl = uploadRes.logoUrl || uploadRes.logoPath;
          setCustomLogoUrl(pathOrUrl);
          setLogoPath(uploadRes.logoPath || uploadRes.logoUrl);
          notify("Logo uploaded and saved to server storage successfully.");
          return;
        }
      } catch (err) {
        console.warn("Server logo upload fallback:", err);
      }
      if (customLogoUrl && customLogoUrl.startsWith("blob:")) URL.revokeObjectURL(customLogoUrl);
      const url = URL.createObjectURL(file);
      setCustomLogoUrl(url);
      notify("Logo loaded for preview.");
    }
  };

  useEffect(() => {
    return () => {
      if (customLogoUrl) URL.revokeObjectURL(customLogoUrl);
    };
  }, [customLogoUrl]);

  // Insert Dynamic Token into Body
  const handleInsertField = (fieldToken) => {
    setBodyText((prev) => `${prev} ${fieldToken}`);
    notify(`Inserted ${fieldToken}`);
  };

  // Live interpolated body text for preview canvas
  const displayBody = useMemo(() => {
    if (useDemoDataInPreview) {
      return renderWithDemoData(bodyText, template, {
        place: placeText,
        issue_date: issueDate,
        college_name: institutionName,
        college_address: addressText,
      });
    }
    return bodyText;
  }, [bodyText, template, useDemoDataInPreview, placeText, issueDate, institutionName, addressText]);

  const displayPurpose = useMemo(() => {
    if (useDemoDataInPreview) {
      return renderWithDemoData(purposeText, template, {
        place: placeText,
        issue_date: issueDate,
        college_name: institutionName,
        college_address: addressText,
      });
    }
    return purposeText;
  }, [purposeText, template, useDemoDataInPreview, placeText, issueDate, institutionName, addressText]);

  // Actions
  const handleSaveDraft = async () => {
    if (saving) return;
    if (!templateName.trim()) {
      notify("Template name is required.");
      return;
    }
    setSaving(true);
    setStatus("Draft");
    try {
      await onSave({
        ...template,
        name: templateName.trim(),
        category: certType,
        logoPath: logoPath || template.logoPath || null,
        status: "Draft",
        place: placeText,
        issueDate: issueDate,
        orientation,
        pageSize,
        borderStyle,
        borderColor,
        badgeBgColor,
        seal,
        qrEnabled,
        signatureType,
        content: bodyText,
        purpose: purposeText,
        version,
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (saving) return;
    if (!templateName.trim()) {
      notify("Template name is required.");
      return;
    }
    setSaving(true);
    setStatus("Active");
    const parsedNum = parseInt(String(version).replace(/\D/g, ""), 10);
    const nextVer = String((Number.isFinite(parsedNum) && parsedNum > 0 ? parsedNum : 1) + 1);
    try {
      await onSave({
        ...template,
        name: templateName.trim(),
        category: certType,
        logoPath: logoPath || template.logoPath || null,
        isDefault: Boolean(template.isDefault),
        certificateType: template.certificateType || certType,
        status: "Active",
        place: placeText,
        issueDate: issueDate,
        orientation,
        pageSize,
        borderStyle,
        borderColor,
        badgeBgColor,
        seal,
        qrEnabled,
        signatureType,
        content: bodyText,
        purpose: purposeText,
        version: nextVer,
        lastModified: getPresentDateFormatted(),
      });
      setVersion(nextVer);
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout title="Edit Certificate Template" subtitle="Customize the certificate layout, text, logo, signature and dynamic field placeholders in real-time." breadcrumb={["Home", "Settings", "Templates", "Edit"]}>
      <div className="cert-editor-page">
        {/* Top Action Header */}
        <header className="cert-editor-topbar">
          <button type="button" className="cms-btn cms-btn-ghost back-btn" onClick={() => navigate("/admin-dashboard/settings/templates")}>
            <ChevronLeft size={16} /> Back to Templates
          </button>
          <div className="topbar-title-wrap">
            <h2>{templateName}</h2>
            {template.builtIn && <span className="templates-builtin-badge">Default</span>}
            <span className={`templates-status-badge status-${status.toLowerCase()}`}>{status} (v{version})</span>
          </div>
          <div className="topbar-actions">
            <button type="button" className="cms-btn cms-btn-ghost" disabled={saving} onClick={() => navigate(`/admin-dashboard/settings/templates/${template.id}/preview`)}>
              <Eye size={14} /> Full Preview
            </button>
            {template.builtIn && (
              <button type="button" className="cms-btn cms-btn-ghost" disabled={saving} onClick={onResetDefault} title="Reset to original default design">
                <RotateCcw size={14} /> Reset to Default
              </button>
            )}
            <button type="button" className="cms-btn cms-btn-primary" disabled={saving} onClick={handlePublish}>
              <CheckCircle2 size={14} /> {saving ? "Saving..." : "Save Template"}
            </button>
          </div>
        </header>

        {/* 3-COLUMN EDITOR GRID */}
        <div className="cert-editor-grid">
          {/* COLUMN 1: LEFT EDITOR TOOLBAR */}
          <aside className="editor-left-sidebar">
            <nav className="editor-tools-nav">
              {[
                { id: "Fields", label: "Fields", icon: SlidersHorizontal },
                { id: "Text", label: "Text", icon: Type },
                { id: "Images", label: "Images", icon: ImageIcon },
                { id: "QR Code", label: "QR Code", icon: QrCodeIcon },
                { id: "Signature", label: "Signature", icon: PenTool },
                { id: "Shapes", label: "Shapes", icon: Square },
                { id: "Background", label: "Background", icon: Palette },
                { id: "Settings", label: "Settings", icon: Settings2 },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <button key={tool.id} type="button" className={`tool-nav-btn ${activeTool === tool.id ? "active" : ""}`} onClick={() => setActiveTool(tool.id)}>
                    <Icon size={16} />
                    <span>{tool.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* TOOL CONTENT PANEL */}
            <div className="editor-tool-panel">
              {activeTool === "Fields" && (
                <div className="tool-section">
                  <h3>Dynamic Fields</h3>
                  <p className="tool-sub">Click any token to insert into body text:</p>
                  <div className="fields-tokens-list">
                    {DYNAMIC_FIELD_TOKENS.map((token) => (
                      <button key={token} type="button" className="token-chip" onClick={() => handleInsertField(token)}>
                        {token}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeTool === "Text" && (
                <div className="tool-section">
                  <h3>Live Text Controls</h3>
                  <div className="form-group">
                    <label>Institution Name</label>
                    <input type="text" value={institutionName} onChange={(e) => setInstitutionName(e.target.value)} className="cms-input" />
                  </div>
                  <div className="form-group">
                    <label>Sub-Header Tagline</label>
                    <input type="text" value={tagline} onChange={(e) => setTagline(e.target.value)} className="cms-input" />
                  </div>
                  <div className="form-group">
                    <label>Body Content Text</label>
                    <textarea rows={5} value={bodyText} onChange={(e) => setBodyText(e.target.value)} className="cms-input" />
                  </div>
                  <div className="form-group">
                    <label>Purpose Text</label>
                    <input type="text" value={purposeText} onChange={(e) => setPurposeText(e.target.value)} className="cms-input" />
                  </div>
                  <div className="form-group">
                    <label>Place / City</label>
                    <input
                      type="text"
                      value={placeText}
                      onChange={(e) => setPlaceText(e.target.value)}
                      placeholder="e.g. Vijayawada"
                      className="cms-input"
                    />
                  </div>
                  <div className="form-group">
                    <label>Issue Date (Default: Present Date)</label>
                    <input
                      type="text"
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      placeholder="e.g. 15 Sep 2026"
                      className="cms-input"
                    />
                  </div>
                  <div className="form-group">
                    <label>Font Family</label>
                    <select value={fontFamily} onChange={(e) => setFontFamily(e.target.value)} className="cms-input">
                      <option value="Georgia, serif">Georgia Serif</option>
                      <option value="'Cinzel', serif">Cinzel Classic</option>
                      <option value="Arial, sans-serif">Arial Sans</option>
                      <option value="'Times New Roman', serif">Times New Roman</option>
                      <option value="'Playfair Display', serif">Playfair Display</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Font Size</label>
                    <select value={fontSize} onChange={(e) => setFontSize(e.target.value)} className="cms-input">
                      <option value="12px">12px Extra Small</option>
                      <option value="13.5px">13.5px Standard</option>
                      <option value="15px">15px Large</option>
                      <option value="17px">17px Extra Large</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Format & Align</label>
                    <div className="text-toolbar-row">
                      <button type="button" className={`fmt-btn ${isBold ? "active" : ""}`} onClick={() => setIsBold(!isBold)}>B</button>
                      <button type="button" className={`fmt-btn ${isItalic ? "active" : ""}`} onClick={() => setIsItalic(!isItalic)}>I</button>
                      <button type="button" className={`fmt-btn ${isUnderline ? "active" : ""}`} onClick={() => setIsUnderline(!isUnderline)}>U</button>
                      <button type="button" className={`fmt-btn ${textAlign === "left" ? "active" : ""}`} onClick={() => setTextAlign("left")}>L</button>
                      <button type="button" className={`fmt-btn ${textAlign === "center" ? "active" : ""}`} onClick={() => setTextAlign("center")}>C</button>
                      <button type="button" className={`fmt-btn ${textAlign === "right" ? "active" : ""}`} onClick={() => setTextAlign("right")}>R</button>
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Text Color</label>
                    <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} className="color-picker-input" />
                  </div>
                </div>
              )}

              {activeTool === "Images" && (
                <div className="tool-section">
                  <h3>Logo & Seal</h3>
                  <div className="form-group">
                    <label>Upload Custom Logo</label>
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="cms-file-input" />
                  </div>
                  {customLogoUrl && (
                    <div className="logo-preview-box">
                      <img src={customLogoUrl} alt="Uploaded logo" style={{ width: logoSize }} />
                      <button type="button" onClick={() => setCustomLogoUrl(null)} className="remove-logo-btn">Remove</button>
                    </div>
                  )}
                  <div className="form-group margin-top">
                    <label>Logo Size ({logoSize}px)</label>
                    <input type="range" min={28} max={90} value={logoSize} onChange={(e) => setLogoSize(Number(e.target.value))} className="cms-range" />
                  </div>
                  <div className="form-group">
                    <label>Seal Stamp Type</label>
                    <select value={seal} onChange={(e) => setSeal(e.target.value)} className="cms-input">
                      <option value="Principal Seal">Principal Seal</option>
                      <option value="College Seal">College Seal</option>
                      <option value="Board Seal">Board Seal</option>
                      <option value="Accounts Seal">Accounts Seal</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Seal Stamp Color</label>
                    <input type="color" value={sealColor} onChange={(e) => setSealColor(e.target.value)} className="color-picker-input" />
                  </div>
                </div>
              )}

              {activeTool === "QR Code" && (
                <div className="tool-section">
                  <h3>QR Code Verification</h3>
                  <label className="toggle-label">
                    <input type="checkbox" checked={qrEnabled} onChange={(e) => setQrEnabled(e.target.checked)} />
                    Show Verification QR Code
                  </label>
                  <div className="form-group margin-top">
                    <label>QR Placement</label>
                    <select value={qrPosition} onChange={(e) => setQrPosition(e.target.value)} className="cms-input">
                      <option value="Bottom Left">Bottom Left</option>
                      <option value="Bottom Right">Bottom Right</option>
                      <option value="Top Right">Top Right</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>QR Size ({qrSize}px)</label>
                    <input type="range" min={32} max={80} value={qrSize} onChange={(e) => setQrSize(Number(e.target.value))} className="cms-range" />
                  </div>
                </div>
              )}

              {activeTool === "Signature" && (
                <div className="tool-section">
                  <h3>Signature Authority</h3>
                  <div className="form-group">
                    <label>Signatory Title</label>
                    <input type="text" value={signatureType} onChange={(e) => setSignatureType(e.target.value)} className="cms-input" />
                  </div>
                  <div className="form-group">
                    <label>Signature Position</label>
                    <select value={signaturePos} onChange={(e) => setSignaturePos(e.target.value)} className="cms-input">
                      <option value="Bottom Right">Bottom Right</option>
                      <option value="Bottom Left">Bottom Left</option>
                      <option value="Bottom Center">Bottom Center</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Signature Style</label>
                    <select value={signatureStyle} onChange={(e) => setSignatureStyle(e.target.value)} className="cms-input">
                      <option value="Cursive Hand">Cursive Handwriting</option>
                      <option value="Calligraphy Script">Calligraphy Script</option>
                      <option value="Formal Sans">Formal Sans</option>
                    </select>
                  </div>
                </div>
              )}

              {activeTool === "Shapes" && (
                <div className="tool-section">
                  <h3>Shapes & Accents</h3>
                  <div className="form-group">
                    <label>Title Badge Background</label>
                    <input type="color" value={badgeBgColor} onChange={(e) => setBadgeBgColor(e.target.value)} className="color-picker-input" />
                  </div>
                  <div className="form-group">
                    <label>Title Badge Text Color</label>
                    <input type="color" value={badgeTextColor} onChange={(e) => setBadgeTextColor(e.target.value)} className="color-picker-input" />
                  </div>
                </div>
              )}

              {activeTool === "Background" && (
                <div className="tool-section">
                  <h3>Border & Background</h3>
                  <div className="form-group">
                    <label>Border Style</label>
                    <input type="text" value={borderStyle} onChange={(e) => setBorderStyle(e.target.value)} className="cms-input" />
                  </div>
                  <div className="form-group">
                    <label>Border Color</label>
                    <input type="color" value={borderColor} onChange={(e) => setBorderColor(e.target.value)} className="color-picker-input" />
                  </div>
                  <div className="form-group">
                    <label>Canvas Background Color</label>
                    <input type="color" value={bgCanvasColor} onChange={(e) => setBgCanvasColor(e.target.value)} className="color-picker-input" />
                  </div>
                  <div className="form-group">
                    <label>Watermark Text</label>
                    <input type="text" value={watermarkText} onChange={(e) => setWatermarkText(e.target.value)} className="cms-input" />
                  </div>
                  <div className="form-group">
                    <label>Watermark Opacity ({Math.round(watermarkOpacity * 100)}%)</label>
                    <input type="range" min={0} max={0.25} step={0.01} value={watermarkOpacity} onChange={(e) => setWatermarkOpacity(Number(e.target.value))} className="cms-range" />
                  </div>
                </div>
              )}

              {activeTool === "Settings" && (
                <div className="tool-section">
                  <h3>Layout & Toggles</h3>
                  <div className="form-group">
                    <label>Orientation</label>
                    <select value={orientation} onChange={(e) => setOrientation(e.target.value)} className="cms-input">
                      <option value="Landscape">Landscape</option>
                      <option value="Portrait">Portrait</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Page Size</label>
                    <select value={pageSize} onChange={(e) => setPageSize(e.target.value)} className="cms-input">
                      <option value="A4">A4 Standard</option>
                      <option value="A5">A5 Compact</option>
                      <option value="Letter">Letter</option>
                    </select>
                  </div>
                  <div className="toggles-column margin-top">
                    <label className="toggle-label">
                      <input type="checkbox" checked={useDemoDataInPreview} onChange={(e) => setUseDemoDataInPreview(e.target.checked)} /> Show Demo Student Data in Canvas
                    </label>
                    <label className="toggle-label">
                      <input type="checkbox" checked={showLogo} onChange={(e) => setShowLogo(e.target.checked)} /> Show Logo
                    </label>
                    <label className="toggle-label">
                      <input type="checkbox" checked={showSeal} onChange={(e) => setShowSeal(e.target.checked)} /> Show Seal
                    </label>
                    <label className="toggle-label">
                      <input type="checkbox" checked={showSignature} onChange={(e) => setShowSignature(e.target.checked)} /> Show Signature
                    </label>
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* COLUMN 2: CENTER CERTIFICATE CANVAS WITH REAL-TIME DEMO RENDERING */}
          <main className="editor-center-canvas">
            <div className="canvas-wrapper" style={{ transform: `scale(${zoomLevel / 100})`, transformOrigin: "top center" }}>
              <div
                className={`visual-certificate-canvas ${orientation.toLowerCase()}`}
                style={{ backgroundColor: bgCanvasColor }}
              >
                {/* Watermark overlay */}
                {watermarkText && (
                  <div className="canvas-watermark-overlay" style={{ opacity: watermarkOpacity }}>
                    {watermarkText}
                  </div>
                )}

                {/* Certificate Decorative Border */}
                <div
                  className="cert-inner-border"
                  style={{
                    borderColor: borderColor,
                    borderStyle: "double",
                    borderWidth: "4px",
                  }}
                >
                  {/* Header Branding */}
                  <header className="cert-header">
                    <div className="cert-header-grid">
                      <div className="cert-header-left">
                        {showLogo && (
                          customLogoUrl ? (
                            <img src={customLogoUrl} alt={institutionName} className="cert-college-logo" style={{ width: logoSize, height: logoSize, objectFit: "contain" }} />
                          ) : resolvedBranding.isTenantCollege ? (
                            <div
                              className="cert-seal-stamp"
                              style={{ width: logoSize + 10, height: logoSize + 10, borderColor: borderColor, color: borderColor, fontSize: "11px" }}
                            >
                              <span>{resolvedBranding.initials}</span>
                            </div>
                          ) : (
                            <img src={pirnavCollegeCrest} alt={institutionName} className="cert-logo-img" style={{ height: logoSize, width: logoSize, objectFit: "contain" }} />
                          )
                        )}
                      </div>
                      <div className="cert-header-center">
                        <h1 className="cert-institution-name" style={{ color: borderColor }}>{institutionName}</h1>
                        <p className="cert-tagline" style={{ color: borderColor }}>{tagline}</p>
                        <p className="cert-address">{addressText}</p>
                      </div>
                      <div className="cert-header-right">
                        <small>Affiliated to</small>
                        <strong>{resolvedBranding.boardName}</strong>
                        {resolvedBranding.collegeCode && <small>Code: {resolvedBranding.collegeCode}</small>}
                      </div>
                    </div>

                    <div className="cert-ref-row">
                      <span>Ref No: <strong>{template.refPrefix || "BC"}/2026/001</strong></span>
                      <span>Date: <strong>{issueDate}</strong></span>
                    </div>
                  </header>

                  {/* Certificate Title Badge */}
                  <div className="cert-title-badge">
                    <h2 style={{ backgroundColor: badgeBgColor, color: badgeTextColor }}>
                      {templateName.toUpperCase()}
                    </h2>
                  </div>

                  {/* Certificate Main Body Content */}
                  <div
                    className="cert-body-area"
                    style={{
                      fontFamily,
                      fontSize,
                      color: textColor,
                      fontWeight: isBold ? "bold" : "normal",
                      fontStyle: isItalic ? "italic" : "normal",
                      textDecoration: isUnderline ? "underline" : "none",
                      textAlign,
                    }}
                  >
                    <p className="cert-content-text">{displayBody}</p>
                    {displayPurpose && (
                      <p className="cert-purpose-text">This certificate is issued for the purpose of <strong>{displayPurpose}</strong>.</p>
                    )}
                  </div>

                  {/* Footer Section: Date, QR, Seal & Signature */}
                  <footer className={`cert-footer-area sig-pos-${signaturePos.toLowerCase().replace(/\s+/g, "-")}`}>
                    <div className="cert-footer-col left">
                      <p>Place: <strong>{placeText}</strong></p>
                      <p>Date: <strong>{issueDate}</strong></p>
                      {qrEnabled && (
                        <div className="cert-qr-placeholder">
                          <div
                            className="cert-qr-svg-wrap"
                            style={{ width: qrSize, height: qrSize }}
                            dangerouslySetInnerHTML={{
                              __html: generateQrCodeSvg(
                                `${typeof window !== "undefined" ? window.location.origin : ""}/verify-certificate/${template.refPrefix || "BC"}-2026-001`,
                                qrSize,
                                borderColor || "#1e3a8a"
                              ),
                            }}
                          />
                          <span>{qrLabel}</span>
                        </div>
                      )}
                    </div>

                    <div className="cert-footer-col center">
                      {showSeal && (
                        <div className="cert-seal-stamp" style={{ borderColor: sealColor, color: sealColor }}>
                          <span>{institutionName}</span>
                        </div>
                      )}
                    </div>

                    <div className="cert-footer-col right">
                      {showSignature && (
                        <div className="cert-sig-line">
                          <span className={`sig-handwritten style-${signatureStyle.toLowerCase().replace(/\s+/g, "-")}`}>
                            {signatureType} Signature
                          </span>
                          <strong className="sig-title">{signatureType}</strong>
                          <small>{resolvedBranding.collegeName}</small>
                        </div>
                      )}
                    </div>
                  </footer>
                </div>
              </div>
            </div>

            {/* Bottom Canvas Zoom Controls */}
            <div className="canvas-zoom-toolbar">
              <button type="button" onClick={() => setZoomLevel((z) => Math.max(50, z - 10))}>-</button>
              <span>{zoomLevel}%</span>
              <button type="button" onClick={() => setZoomLevel((z) => Math.min(150, z + 10))}>+</button>
              <button type="button" onClick={() => setZoomLevel(100)}>Fit Width</button>
              <button type="button" onClick={() => setZoomLevel(85)}>Fit Page</button>
            </div>
          </main>

          {/* COLUMN 3: RIGHT PROPERTIES PANEL */}
          <aside className="editor-right-sidebar">
            <div className="panel-box">
              <h3>Template Properties</h3>
              <div className="form-group">
                <label>Template Name</label>
                <input type="text" value={templateName} onChange={(e) => setTemplateName(e.target.value)} className="cms-input" />
              </div>
              <div className="form-group">
                <label>Category</label>
                <select value={certType} onChange={(e) => setCertType(e.target.value)} className="cms-input">
                  <option value="Student Certificate">Student Certificate</option>
                  <option value="Academic">Academic</option>
                  <option value="HR">HR</option>
                </select>
              </div>
              <div className="form-group">
                <label>Page Size</label>
                <select value={pageSize} onChange={(e) => setPageSize(e.target.value)} className="cms-input">
                  <option value="A4">A4 (Portrait / Landscape)</option>
                  <option value="A5">A5</option>
                </select>
              </div>
              <div className="form-group">
                <label>Institution Seal</label>
                <select value={seal} onChange={(e) => setSeal(e.target.value)} className="cms-input">
                  <option value="Principal Seal">Principal Seal</option>
                  <option value="College Seal">College Seal</option>
                  <option value="Board Seal">Board Seal</option>
                  <option value="Accounts Seal">Accounts Seal</option>
                </select>
              </div>
            </div>

            {/* Version History Box */}
            <div className="panel-box version-box">
              <h3>Version History</h3>
              <ul className="version-list">
                <li>
                  <div>
                    <strong>v{version} (Current)</strong>
                    <small>{template.lastModified || getPresentDateFormatted()} by Admin</small>
                  </div>
                  <span className="status-tag active">{status}</span>
                </li>
                <li>
                  <div>
                    <strong>v1</strong>
                    <small>Initial Version</small>
                  </div>
                  {template.builtIn && (
                    <button type="button" className="restore-link" onClick={onResetDefault}>Reset</button>
                  )}
                </li>
              </ul>
            </div>

            {/* Preview & Action Buttons Box */}
            <div className="panel-box actions-panel-box">
              <h3>Actions</h3>
              <div className="actions-stack">
                <button type="button" className="cms-btn cms-btn-ghost w-full" onClick={handleSaveDraft}>
                  Save Draft
                </button>
                <button type="button" className="cms-btn cms-btn-primary w-full" onClick={handlePublish}>
                  Publish Template
                </button>
                <button type="button" className="cms-btn cms-btn-ghost w-full" onClick={() => onDownload(template)}>
                  <Download size={14} /> Download Demo
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </DashboardLayout>
  );
}

// Sub-Component: Report Editor Screen
function ReportEditorScreen({ template, onSave, notify }) {
  const navigate = useNavigate();
  const [name, setName] = useState(template.name || "");
  const [format, setFormat] = useState(template.format || "Excel");
  const [columns, setColumns] = useState(
    template.columns && template.columns.length > 0
      ? template.columns
      : ["Admission No", "Student Name", "Academic Year", "Board", "Group", "Section", "Gender", "Status"]
  );
  const [saving, setSaving] = useState(false);

  const moveColumn = (index, direction) => {
    const updated = [...columns];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= updated.length) return;
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    setColumns(updated);
  };

  const handleSaveReport = async () => {
    if (!name.trim()) {
      notify("Report template name is required.");
      return;
    }
    setSaving(true);
    try {
      await onSave({
        ...template,
        name: name.trim(),
        type: "Report",
        format,
        columns,
        content: template.content || template.description || `Report columns: ${columns.join(", ")}`,
      });
      navigate("/admin-dashboard/settings/templates");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout title="Edit Report Template" subtitle="Configure report columns, format export settings and header parameters." breadcrumb={["Home", "Settings", "Templates", "Report Edit"]}>
      <div className="report-editor-page">
        <div className="report-editor-header">
          <button type="button" className="cms-btn cms-btn-ghost" onClick={() => navigate("/admin-dashboard/settings/templates")}>
            <ChevronLeft size={16} /> Back to Templates
          </button>
          <h2>Edit Report Template: {name}</h2>
          <button type="button" className="cms-btn cms-btn-primary" disabled={saving} onClick={handleSaveReport}>
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>

        <div className="report-editor-grid">
          <div className="report-settings-panel">
            <h3>Report Settings</h3>
            <div className="form-group">
              <label>Report Name</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="cms-input" />
            </div>
            <div className="form-group">
              <label>Export Format</label>
              <select value={format} onChange={(e) => setFormat(e.target.value)} className="cms-input">
                <option value="Excel">Excel Spreadsheet (.xlsx)</option>
                <option value="PDF">PDF Document (.pdf)</option>
                <option value="Word">Word Document (.docx)</option>
              </select>
            </div>

            <h4>Column Selection & Order</h4>
            <ul className="columns-order-list">
              {columns.map((col, idx) => (
                <li key={col}>
                  <span>{col}</span>
                  <div className="move-btns">
                    <button type="button" onClick={() => moveColumn(idx, -1)} disabled={idx === 0}><ArrowUp size={13} /></button>
                    <button type="button" onClick={() => moveColumn(idx, 1)} disabled={idx === columns.length - 1}><ArrowDown size={13} /></button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="report-preview-panel">
            <h3>Live Report Data Preview ({format})</h3>
            <div className="mock-report-table-wrap">
              <table className="mock-report-table">
                <thead>
                  <tr>
                    {columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {columns.map((c, i) => (
                      <td key={i}>Sample Data {i + 1}</td>
                    ))}
                  </tr>
                  <tr>
                    {columns.map((c, i) => (
                      <td key={i}>Sample Data {i + 1}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

// Sub-Component: Letter Editor Screen
function LetterEditorScreen({ template, branding, onSave, notify }) {
  const navigate = useNavigate();
  const resolvedBranding = branding || getActiveInstitutionBranding();
  const [name, setName] = useState(template.name || "");
  const [subject, setSubject] = useState(template.subject || "Official Communication");
  const [greeting, setGreeting] = useState(template.greeting || "Respected Sir / Madam,");
  const [body, setBody] = useState(template.body || template.content || "Letter body content text...");
  const [saving, setSaving] = useState(false);

  const handleSaveLetter = async () => {
    if (!name.trim()) {
      notify("Letter name is required.");
      return;
    }
    setSaving(true);
    try {
      await onSave({
        ...template,
        name: name.trim(),
        type: "Letter",
        subject,
        greeting,
        body,
        content: body,
      });
      navigate("/admin-dashboard/settings/templates");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout title="Edit Letter Template" subtitle="Customize formal letter layouts, dynamic tokens and closing signatures." breadcrumb={["Home", "Settings", "Templates", "Letter Edit"]}>
      <div className="letter-editor-page">
        <div className="letter-editor-header">
          <button type="button" className="cms-btn cms-btn-ghost" onClick={() => navigate("/admin-dashboard/settings/templates")}>
            <ChevronLeft size={16} /> Back to Templates
          </button>
          <h2>Edit Letter: {name}</h2>
          <button type="button" className="cms-btn cms-btn-primary" disabled={saving} onClick={handleSaveLetter}>
            {saving ? "Saving..." : "Save Letter Template"}
          </button>
        </div>

        <div className="letter-editor-grid">
          <div className="letter-form-panel">
            <h3>Letter Fields</h3>
            <div className="form-group">
              <label>Letter Name</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="cms-input" />
            </div>
            <div className="form-group">
              <label>Subject Line</label>
              <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className="cms-input" />
            </div>
            <div className="form-group">
              <label>Greeting</label>
              <input type="text" value={greeting} onChange={(e) => setGreeting(e.target.value)} className="cms-input" />
            </div>
            <div className="form-group">
              <label>Letter Body Content</label>
              <textarea rows={8} value={body} onChange={(e) => setBody(e.target.value)} className="cms-input" />
            </div>
          </div>

          <div className="letter-preview-panel">
            <h3>Document Preview</h3>
            <div className="word-paper-preview">
              <div className="paper-header">
                <strong>{resolvedBranding.collegeName.toUpperCase()}</strong>
                <small>Official Letterhead</small>
              </div>
              <p className="paper-date">Date: {getPresentDateFormatted()}</p>
              <p className="paper-subject"><strong>SUB:</strong> {renderWithDemoData(subject, template)}</p>
              <p className="paper-greeting">{renderWithDemoData(greeting, template)}</p>
              <p className="paper-body">{renderWithDemoData(body, template)}</p>
              <div className="paper-footer">
                <p>Yours faithfully,</p>
                <strong>Principal / Administrative Authority</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

// Sub-Component: Upload Templates Tab & Screen (Tab 5)
function UploadTemplateTabSection({ onUploaded, notify }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [templateName, setTemplateName] = useState("");
  const [templateType, setTemplateType] = useState("Certificate");
  const [category, setCategory] = useState("Student Certificate");
  const [version, setVersion] = useState("1.0");
  const [applicableModule, setApplicableModule] = useState("Certificates");
  const [description, setDescription] = useState("");
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState({});

  const [watermark, setWatermark] = useState(true);
  const [signatureBlock, setSignatureBlock] = useState(true);
  const [qrVerification, setQrVerification] = useState(true);
  const [branding, setBranding] = useState(true);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 20 * 1024 * 1024) {
        setErrors((prev) => ({ ...prev, file: "File exceeds maximum size of 20MB." }));
        notify("File exceeds maximum size of 20MB.");
        return;
      }
      setSelectedFile(file);
      setErrors((prev) => ({ ...prev, file: "" }));
      if (!templateName) {
        setTemplateName(file.name.replace(/\.[^/.]+$/, ""));
        setErrors((prev) => ({ ...prev, name: "" }));
      }
    }
  };

  const handleDownloadSample = () => {
    const sampleContent = `SAMPLE CERTIFICATE TEMPLATE\n===========================\n\nThis is to certify that {{student_name}} (Admission No: {{admission_no}}) is a bonafide student of {{college_name}} in {{group_name}} ({{academic_year}}).\n\nPlace: {{place}}\nDate: {{issue_date}}\n`;
    const blob = new Blob([sampleContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample_template.txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify("Sample template downloaded.");
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (uploading) return;

    const nextErrors = {};
    if (!selectedFile) nextErrors.file = "Please select a template file (PDF, DOCX, XLSX, PPTX).";
    if (!templateName.trim()) nextErrors.name = "Template name is required.";
    if (!version.trim()) nextErrors.version = "Version is required.";

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      notify(nextErrors.file || nextErrors.name || nextErrors.version);
      return;
    }

    setErrors({});
    const newTemp = {
      id: `upload-${Date.now()}`,
      name: templateName.trim(),
      type: templateType,
      category,
      status: "Active",
      format: selectedFile.name.endsWith(".xlsx") ? "Excel" : selectedFile.name.endsWith(".docx") ? "Word" : "PDF",
      version: version.trim(),
      builtIn: false,
      lastModified: getPresentDateFormatted(),
      description: description.trim() || `Uploaded ${templateType} template (${selectedFile.name}).`,
      content: description.trim() || `Uploaded template from ${selectedFile.name} for ${applicableModule}.`,
      orientation: "Landscape",
    };
    setUploading(true);
    try {
      await onUploaded(newTemp);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="upload-template-container">
      <div className="upload-template-grid">
        <div className="upload-left-box">
          <h3>Upload Certificate / Document Template</h3>
          <p className="upload-sub">Upload a customized template file (PDF, DOCX, XLSX, PPTX) to make it available in the system.</p>

          <label className="upload-drag-zone">
            <input type="file" accept=".pdf,.docx,.xlsx,.pptx" onChange={handleFileChange} />
            <div className="upload-zone-content">
              <UploadCloud size={44} className="upload-cloud-icon" />
              <strong>Drag and drop your file here</strong>
              <span>Support: PDF, DOCX, XLSX, PPTX (Max 20 MB)</span>
              <span className="cms-btn cms-btn-primary choose-file-btn">Choose File</span>
            </div>
          </label>
          {errors.file && (
            <p className="field-error-text" role="alert" style={{ color: "#dc2626", fontSize: "12.5px", marginTop: "8px", fontWeight: 500 }}>
              {errors.file}
            </p>
          )}

          {selectedFile && (
            <div className="file-info-badge">
              <FileCode size={20} />
              <div className="file-info-meta">
                <strong>{selectedFile.name}</strong>
                <small>{(selectedFile.size / (1024 * 1024)).toFixed(1)} MB • Ready to upload</small>
              </div>
              <button type="button" className="remove-file-btn" onClick={() => setSelectedFile(null)}><X size={15} /></button>
            </div>
          )}

          <div className="download-sample-wrap">
            <button type="button" className="cms-btn cms-btn-ghost sample-btn" onClick={handleDownloadSample}>
              <Download size={14} /> Download Sample Template
            </button>
          </div>
        </div>

        <form className="upload-center-box" onSubmit={handleUploadSubmit} noValidate>
          <h3>Template Details</h3>
          <div className="form-group">
            <label>Template Name *</label>
            <input
              type="text"
              placeholder="Enter template name"
              value={templateName}
              onChange={(e) => {
                setTemplateName(e.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: "" }));
              }}
              className="cms-input"
            />
            {errors.name && (
              <small className="field-error-text" role="alert" style={{ color: "#dc2626", display: "block", marginTop: "4px" }}>
                {errors.name}
              </small>
            )}
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Template Type *</label>
              <select value={templateType} onChange={(e) => setTemplateType(e.target.value)} className="cms-input">
                <option value="Certificate">Certificate</option>
                <option value="Report">Report</option>
                <option value="Letter">Letter</option>
                <option value="Bulk Upload">Bulk Upload</option>
              </select>
            </div>
            <div className="form-group">
              <label>Category *</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="cms-input">
                <option value="Student Certificate">Student Certificate</option>
                <option value="Academic">Academic</option>
                <option value="Report">Report</option>
                <option value="HR">HR</option>
                <option value="Finance">Finance</option>
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Version *</label>
              <input
                type="text"
                value={version}
                onChange={(e) => {
                  setVersion(e.target.value);
                  if (errors.version) setErrors((prev) => ({ ...prev, version: "" }));
                }}
                className="cms-input"
              />
              {errors.version && (
                <small className="field-error-text" role="alert" style={{ color: "#dc2626", display: "block", marginTop: "4px" }}>
                  {errors.version}
                </small>
              )}
            </div>
            <div className="form-group">
              <label>Applicable Module *</label>
              <select value={applicableModule} onChange={(e) => setApplicableModule(e.target.value)} className="cms-input">
                <option value="Certificates">Certificates</option>
                <option value="Reports">Reports</option>
                <option value="Staff Management">Staff Management</option>
                <option value="Student Management">Student Management</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Description</label>
            <textarea rows={3} placeholder="Enter description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} className="cms-input" />
          </div>

          <div className="upload-submit-row">
            <button type="submit" className="cms-btn cms-btn-primary submit-upload-btn" disabled={uploading}>
              {uploading ? "Uploading..." : "Upload Template"}
            </button>
          </div>
        </form>

        <div className="upload-right-box">
          <h3>Template Preview Settings</h3>
          <div className="toggle-setting-row">
            <div>
              <strong>Watermark</strong>
              <small>Apply background watermark logo</small>
            </div>
            <input type="checkbox" checked={watermark} onChange={(e) => setWatermark(e.target.checked)} />
          </div>
          <div className="toggle-setting-row">
            <div>
              <strong>Signature Block</strong>
              <small>Show digital signature area</small>
            </div>
            <input type="checkbox" checked={signatureBlock} onChange={(e) => setSignatureBlock(e.target.checked)} />
          </div>
          <div className="toggle-setting-row">
            <div>
              <strong>QR Verification</strong>
              <small>Enable verification QR placeholder</small>
            </div>
            <input type="checkbox" checked={qrVerification} onChange={(e) => setQrVerification(e.target.checked)} />
          </div>
          <div className="toggle-setting-row">
            <div>
              <strong>Header/Footer Branding</strong>
              <small>Include institutional header</small>
            </div>
            <input type="checkbox" checked={branding} onChange={(e) => setBranding(e.target.checked)} />
          </div>
        </div>
      </div>
    </div>
  );
}

// Sub-Component: Add New Template Wizard Screen
function AddTemplateWizardScreen({ onAdd }) {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [type, setType] = useState("Certificate");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Student Certificate");
  const [description, setDescription] = useState("");
  const [duplicateFrom, setDuplicateFrom] = useState("none");
  const [creating, setCreating] = useState(false);
  const [nameError, setNameError] = useState("");

  const handleNextToConfirm = () => {
    if (!name.trim()) {
      setNameError("Template name is required before proceeding.");
      return;
    }
    setNameError("");
    setStep(3);
  };

  const handleSubmit = async () => {
    if (creating) return;
    if (!name.trim()) {
      setNameError("Template name is required.");
      setStep(2);
      return;
    }

    let baseTemplate = {};
    if (type === "Certificate" && duplicateFrom !== "none") {
      const found = DEFAULT_CERTIFICATE_TEMPLATES.find((t) => t.id === duplicateFrom);
      if (found) {
        const { id: _ignoreId, templateCode: _ignoreCode, builtIn: _ignoreBuiltIn, ...rest } = found;
        baseTemplate = rest;
      }
    }

    const cleanName = name.trim();
    const generatedCode = `${cleanName.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 32)}_${Date.now()}`;

    setCreating(true);
    try {
      await onAdd({
        ...baseTemplate,
        id: `custom-${Date.now()}`,
        templateCode: generatedCode,
        name: cleanName,
        title: cleanName,
        type,
        certificateType: type,
        category,
        status: "Active",
        format: type === "Report" ? "Excel" : "PDF",
        version: "1",
        builtIn: false,
        lastModified: getPresentDateFormatted(),
        description: description.trim() || baseTemplate.description || "",
        content: baseTemplate.content || description.trim() || `${cleanName} template.`,
        orientation: baseTemplate.orientation || "Landscape",
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <DashboardLayout title="Add New Template" subtitle="Follow the wizard steps to configure a new document or certificate template." breadcrumb={["Home", "Settings", "Templates", "Add"]}>
      <div className="wizard-container">
        <div className="wizard-steps-header">
          <div className={`step-item ${step >= 1 ? "active" : ""}`}>1. Choose Type</div>
          <div className={`step-item ${step >= 2 ? "active" : ""}`}>2. Basic Details</div>
          <div className={`step-item ${step >= 3 ? "active" : ""}`}>3. Confirm</div>
        </div>

        <div className="wizard-body">
          {step === 1 && (
            <div className="wizard-step-content">
              <h3>Select Template Type</h3>
              <div className="type-options-grid">
                {[
                  { id: "Certificate", label: "Certificate", desc: "Bonafide, Conduct, Transfer, Study & Academic Certificates" },
                  { id: "Report", label: "Report", desc: "Excel & PDF tabular performance reports" },
                  { id: "Letter", label: "Letter", desc: "Formal notice, reminder & request letters" },
                ].map((opt) => (
                  <div key={opt.id} className={`type-card ${type === opt.id ? "selected" : ""}`} onClick={() => setType(opt.id)}>
                    <h4>{opt.label}</h4>
                    <p>{opt.desc}</p>
                  </div>
                ))}
              </div>
              <div className="wizard-foot">
                <button type="button" className="cms-btn cms-btn-ghost" onClick={() => navigate("/admin-dashboard/settings/templates")}>Cancel</button>
                <button type="button" className="cms-btn cms-btn-primary" onClick={() => setStep(2)}>Next Step <ChevronRight size={14} /></button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="wizard-step-content">
              <h3>Template Details</h3>
              <div className="form-group">
                <label>Template Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Character & Merit Certificate 2026"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError("");
                  }}
                  className="cms-input"
                />
                {nameError && (
                  <small className="field-error-text" role="alert" style={{ color: "#dc2626", display: "block", marginTop: "4px" }}>
                    {nameError}
                  </small>
                )}
              </div>
              {type === "Certificate" && (
                <div className="form-group">
                  <label>Base Template / Duplicate From</label>
                  <select value={duplicateFrom} onChange={(e) => setDuplicateFrom(e.target.value)} className="cms-input">
                    <option value="none">Blank Certificate Template</option>
                    {DEFAULT_CERTIFICATE_TEMPLATES.map((t) => (
                      <option key={t.id} value={t.id}>Duplicate {t.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="form-group">
                <label>Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="cms-input">
                  <option value="Student Certificate">Student Certificate</option>
                  <option value="Academic">Academic</option>
                  <option value="Report">Report</option>
                  <option value="HR">HR</option>
                  <option value="Finance">Finance</option>
                  <option value="Admission">Admission</option>
                </select>
              </div>
              <div className="form-group">
                <label>Description</label>
                <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="cms-input" />
              </div>
              <div className="wizard-foot">
                <button type="button" className="cms-btn cms-btn-ghost" onClick={() => setStep(1)}><ChevronLeft size={14} /> Back</button>
                <button type="button" className="cms-btn cms-btn-primary" onClick={handleNextToConfirm}>Next Step <ChevronRight size={14} /></button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="wizard-step-content">
              <h3>Confirm & Create</h3>
              <p>Ready to create <strong>{name || "New Template"}</strong> ({type})?</p>
              <div className="wizard-foot">
                <button type="button" className="cms-btn cms-btn-ghost" disabled={creating} onClick={() => setStep(2)}><ChevronLeft size={14} /> Back</button>
                <button type="button" className="cms-btn cms-btn-primary" disabled={creating} onClick={handleSubmit}>
                  {creating ? "Creating..." : "Create Template"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

// Sub-Component: Template Preview Screen (Full Read-Only Visual Preview with Demo Student Data)
function TemplatePreviewScreen({ template, branding, onDownload, notify }) {
  const navigate = useNavigate();
  const resolvedBranding = branding || getActiveInstitutionBranding();
  const collegeUpper = resolvedBranding.collegeName.toUpperCase();
  const renderedContent = useMemo(
    () =>
      renderWithDemoData(template.content, template, {
        college_name: resolvedBranding.collegeName,
        college_address: resolvedBranding.campusAddress,
        place: template.place || resolvedBranding.place,
      }),
    [template, resolvedBranding]
  );
  const renderedPurpose = useMemo(() => renderWithDemoData(template.purpose, template), [template]);

  const isReport = template.type === "Report";
  const isLetter = template.type === "Letter";

  const previewCrest = template.logoPath ? (
    <img src={template.logoPath} alt={resolvedBranding.collegeName} className="cert-logo-img" />
  ) : resolvedBranding.isTenantCollege ? (
    <div
      className="cert-seal-stamp"
      style={{ width: "52px", height: "52px", borderColor: template.borderColor || "#1e3a8a", color: template.borderColor || "#1e3a8a", fontSize: "12px" }}
    >
      <span>{resolvedBranding.initials}</span>
    </div>
  ) : (
    <img src={pirnavCollegeCrest} alt={resolvedBranding.collegeName} className="cert-logo-img" />
  );

  return (
    <DashboardLayout
      title={`${template.type || "Document"} Template Preview`}
      subtitle="Full-page visual preview of template layout, institutional branding and demo student data."
      breadcrumb={["Home", "Settings", "Templates", "Preview"]}
    >
      <div className="preview-screen-container">
        <header className="preview-topbar">
          <button type="button" className="cms-btn cms-btn-ghost" onClick={() => navigate("/admin-dashboard/settings/templates")}>
            <ChevronLeft size={16} /> Back to Templates
          </button>
          <div className="topbar-title-wrap">
            <h2>{template.name}</h2>
            {template.builtIn && <span className="templates-builtin-badge">Default</span>}
            <span className={`templates-status-badge status-${template.status.toLowerCase()}`}>{template.status}</span>
          </div>
          <div className="topbar-actions">
            <button type="button" className="cms-btn cms-btn-ghost" onClick={() => window.print()}>
              <Printer size={14} /> Print Preview
            </button>
            <button type="button" className="cms-btn cms-btn-primary" onClick={() => onDownload(template)}>
              <Download size={14} /> Download Demo {isReport ? (template.format || "Excel") : "PDF"}
            </button>
          </div>
        </header>

        <main className="preview-canvas-box">
          {isReport ? (
            <div className="visual-report-canvas">
              <header className="report-canvas-header">
                <div className="report-header-crest">{previewCrest}</div>
                <div className="report-header-titles">
                  <h1 className="report-inst-title">{collegeUpper}</h1>
                  <p className="report-sub">Affiliated to {resolvedBranding.boardName}</p>
                  <div className="report-doc-badge">
                    <h2>{template.name.toUpperCase()}</h2>
                  </div>
                </div>
                <div className="report-meta-box">
                  <div className="report-meta-row"><span>Ref Code:</span> <strong>{template.templateCode || template.id}</strong></div>
                  <div className="report-meta-row"><span>Academic Year:</span> <strong>{resolvedBranding.academicYear}</strong></div>
                  <div className="report-meta-row"><span>Generated Date:</span> <strong>{template.issueDate || getPresentDateFormatted()}</strong></div>
                  <div className="report-meta-row"><span>Export Format:</span> <strong className="format-tag">{template.format || "Excel"}</strong></div>
                </div>
              </header>

              <div className="report-desc-banner">
                <p>{template.description || "Official institutional data report extract."}</p>
              </div>

              <div className="report-preview-table-wrap">
                <table className="report-preview-table">
                  <thead>
                    <tr>
                      {(template.columns && template.columns.length > 0
                        ? template.columns
                        : ["S.No", "Admission No", "Student Name", "Group", "Section", "Status"]
                      ).map((col, idx) => (
                        <th key={idx}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["1", "ADM-2026-0017", "Rahul Kumar", "MPC", "A", "94.2%", "Eligible"],
                      ["2", "ADM-2026-0024", "Priya Sharma", "BiPC", "A", "91.8%", "Eligible"],
                      ["3", "ADM-2026-0051", "K. Sai Teja", "MEC", "B", "88.5%", "Eligible"],
                      ["4", "ADM-2026-0082", "Ananya Reddy", "MPC", "B", "96.0%", "Eligible"],
                      ["5", "ADM-2026-0105", "V. Rohan Varma", "CEC", "A", "82.4%", "Eligible"],
                    ].map((row, rIdx) => {
                      const cols = template.columns && template.columns.length > 0
                        ? template.columns
                        : ["S.No", "Admission No", "Student Name", "Group", "Section", "Status"];
                      return (
                        <tr key={rIdx}>
                          {cols.map((col, cIdx) => (
                            <td key={cIdx}>{row[cIdx % row.length]}</td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <footer className="report-canvas-footer">
                <div className="report-footer-note">
                  <small>Generated automatically by {resolvedBranding.collegeName} Management System. Verified data register.</small>
                </div>
                <div className="report-footer-sigs">
                  <div className="sig-block">
                    <span className="sig-handwritten style-cursive-hand">Verified by</span>
                    <strong>Dean of Academics</strong>
                    <small>{resolvedBranding.collegeName}</small>
                  </div>
                  <div className="sig-block">
                    <span className="sig-handwritten style-cursive-hand">Dr. S. K. Rao</span>
                    <strong>Principal</strong>
                    <small>{resolvedBranding.collegeName}</small>
                  </div>
                </div>
              </footer>
            </div>
          ) : isLetter ? (
            <div className="visual-letter-canvas">
              <header className="letter-canvas-header">
                <div className="letter-header-left">{previewCrest}</div>
                <div className="letter-header-center">
                  <h1>{collegeUpper}</h1>
                  <p className="letter-header-sub">Recognized & Affiliated to {resolvedBranding.boardName}</p>
                  <p className="letter-header-addr">{resolvedBranding.campusAddress}</p>
                </div>
              </header>
              <div className="letter-divider" />

              <div className="letter-meta-row">
                <div>Ref No: <strong>{template.refPrefix || "LTR"}/2026/042</strong></div>
                <div>Date: <strong>{template.issueDate || getPresentDateFormatted()}</strong></div>
              </div>

              <div className="letter-recipient-block">
                <p><strong>To,</strong></p>
                <p>The Parents / Guardian of <strong>{DEMO_STUDENT.student_name}</strong></p>
                <p>Admission No: {DEMO_STUDENT.admission_no} | Class: {DEMO_STUDENT.course_name}</p>
                <p>{resolvedBranding.collegeName}{resolvedBranding.campusName ? `, ${resolvedBranding.campusName}` : ""}</p>
              </div>

              <div className="letter-subject-line">
                <strong>Subject: </strong>
                <span>{renderWithDemoData(template.subject || "Official Institutional Communication", template)}</span>
              </div>

              <div className="letter-salutation">
                {renderWithDemoData(template.greeting || "Respected Sir / Madam,", template)}
              </div>

              <div className="letter-body-content">
                {(renderWithDemoData(template.body || template.content, template) || "")
                  .split("\n\n")
                  .map((paragraph, pIdx) => (
                    <p key={pIdx}>{paragraph}</p>
                  ))}
              </div>

              <footer className="letter-canvas-footer">
                <div className="letter-footer-left">
                  <div className="cert-seal-stamp" style={{ borderColor: "#1e3a8a", color: "#1e3a8a" }}>
                    <span>{collegeUpper}</span>
                  </div>
                  {template.qrEnabled !== false && (
                    <div className="cert-qr-placeholder" style={{ marginTop: "12px" }}>
                      <div
                        className="cert-qr-svg-wrap"
                        dangerouslySetInnerHTML={{
                          __html: generateQrCodeSvg(
                            `${typeof window !== "undefined" ? window.location.origin : ""}/verify-doc/${template.refPrefix || "LTR"}-2026-042`,
                            40,
                            "#1e3a8a"
                          ),
                        }}
                      />
                      <span>Scan to verify</span>
                    </div>
                  )}
                </div>

                <div className="letter-footer-right">
                  <p>Yours faithfully,</p>
                  <div className="sig-handwritten style-cursive-hand" style={{ margin: "14px 0 4px" }}>
                    {template.signatureType || "Principal"} Signature
                  </div>
                  <strong>{DEMO_STUDENT.principal_name}</strong>
                  <p className="sig-title">{template.signatureType || "Principal"}</p>
                  <small>{resolvedBranding.collegeName}{resolvedBranding.place ? `, ${resolvedBranding.place}` : ""}</small>
                </div>
              </footer>
            </div>
          ) : (
            <div
              className={`visual-certificate-canvas ${template.orientation?.toLowerCase() || 'landscape'}`}
              style={{ backgroundColor: template.bgCanvasColor || "#ffffff" }}
            >
              {/* Inner Decorative Border */}
              <div
                className="cert-inner-border"
                style={{
                  borderColor: template.borderColor || "#1e3a8a",
                  borderStyle: "double",
                  borderWidth: "4px",
                }}
              >
                {/* Header Branding */}
                <header className="cert-header">
                  <div className="cert-header-grid">
                    <div className="cert-header-left">{previewCrest}</div>
                    <div className="cert-header-center">
                      <h1 className="cert-institution-name" style={{ color: template.borderColor || "#1e3a8a" }}>
                        {collegeUpper}
                      </h1>
                      <p className="cert-tagline" style={{ color: template.borderColor || "#b45309" }}>
                        {resolvedBranding.tagline}
                      </p>
                      <p className="cert-address">
                        {resolvedBranding.campusAddress}
                      </p>
                    </div>
                    <div className="cert-header-right">
                      <small>Affiliated to</small>
                      <strong>{resolvedBranding.boardName}</strong>
                      {resolvedBranding.collegeCode && <small>Code: {resolvedBranding.collegeCode}</small>}
                    </div>
                  </div>

                  <div className="cert-ref-row">
                    <span>Ref No: <strong>{template.refPrefix || "BC"}/2026/001</strong></span>
                    <span>Date: <strong>{template.issueDate || getPresentDateFormatted()}</strong></span>
                  </div>
                </header>

                {/* Title Badge */}
                <div className="cert-title-badge">
                  <h2 style={{ backgroundColor: template.badgeBgColor || template.borderColor || "#1e3a8a", color: "#ffffff" }}>
                    {template.name.toUpperCase()}
                  </h2>
                </div>

                {/* Body Text Area */}
                <div className="cert-body-area">
                  <p className="cert-content-text">{renderedContent}</p>
                  {renderedPurpose && (
                    <p className="cert-purpose-text">This certificate is issued for the purpose of <strong>{renderedPurpose}</strong>.</p>
                  )}
                </div>

                {/* Footer Section */}
                <footer className="cert-footer-area">
                  <div className="cert-footer-col left">
                    <p>Place: <strong>{template.place || resolvedBranding.place}</strong></p>
                    <p>Date: <strong>{template.issueDate || getPresentDateFormatted()}</strong></p>
                    {template.qrEnabled !== false && (
                      <div className="cert-qr-placeholder">
                        <div
                          className="cert-qr-svg-wrap"
                          dangerouslySetInnerHTML={{
                            __html: generateQrCodeSvg(
                              `${typeof window !== "undefined" ? window.location.origin : ""}/verify-certificate/${template.refPrefix || "BC"}-2026-001`,
                              44,
                              template.borderColor || "#1e3a8a"
                            ),
                          }}
                        />
                        <span>Scan to verify</span>
                      </div>
                    )}
                  </div>

                  <div className="cert-footer-col center">
                    <div className="cert-seal-stamp" style={{ borderColor: template.borderColor || "#1e3a8a", color: template.borderColor || "#1e3a8a" }}>
                      <span>{collegeUpper}</span>
                    </div>
                  </div>

                  <div className="cert-footer-col right">
                    <div className="cert-sig-line">
                      <span className="sig-handwritten style-cursive-hand">
                        {template.signatureType || "Principal"} Signature
                      </span>
                      <strong className="sig-title">{template.signatureType || "Principal"}</strong>
                      <small>{resolvedBranding.collegeName}</small>
                    </div>
                  </div>
                </footer>
              </div>
            </div>
          )}
        </main>
      </div>
    </DashboardLayout>
  );
}
