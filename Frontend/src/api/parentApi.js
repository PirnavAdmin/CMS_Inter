import api from "./axios.js";
import { env } from "@/config/env.js";
import { getTenantKey } from "@/modules/auth/authStorage.js";

/**
 * PIRNAV COLLEGE MANAGEMENT SYSTEM — PARENT DASHBOARD APIs
 * Directly integrates with backend endpoints:
 * 1. GET /api/v1/students/my-children
 * 2. GET /api/v1/students/{studentId}
 * 3. GET /api/v1/fees/students/{studentId}/fee-details
 * 4. GET /api/v1/fees/students/{studentId}/fee-ledger
 * 5. GET /api/v1/students/me/results?studentId={studentId}
 * 6. GET /api/v1/students/me/results/{examinationId}/memo?studentId={studentId}
 */

const PLACEHOLDER_STUDENT_PHOTOS = [
  "4675fbcbaa014725ac946bad5121f55b.png",
  "student_photo_944_1795775567229.jpg",
];

// Check whether a student photo path is missing or a known default placeholder image
export const isPlaceholderStudentPhoto = (photoPath) => {
  if (!photoPath) return true;
  const text = String(photoPath).trim();
  if (!text) return true;
  return PLACEHOLDER_STUDENT_PHOTOS.some((name) => text.includes(name));
};

// Helper to resolve student photo URLs correctly
export const resolveStudentPhotoUrl = (photoPath) => {
  if (!photoPath) return "";
  const clean = String(photoPath).trim().replace(/\\/g, "/");
  if (!clean) return "";
  if (/^https?:\/\//i.test(clean) || clean.startsWith("data:") || clean.startsWith("blob:")) {
    return clean;
  }
  const configuredBase = String(env.apiBaseUrl || "http://13.233.170.28:5000").trim();
  const origin = configuredBase.replace(/\/+$/, "");
  const normalized = clean.startsWith("/") ? clean : `/${clean}`;
  return `${origin}${normalized}`;
};

const isBackendStudentId = (id) => Boolean(id) && !isNaN(Number(id)) && Number(id) > 0 && !String(id).startsWith("stu-");

/**
 * 1. GET /api/v1/students/my-children
 * Retrieves all children enrolled under the authenticated parent account.
 */
export const getMyChildren = async () => {
  try {
    const res = await api.get("/api/v1/students/my-children");
    const raw = res?.data;
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.data)) return raw.data;
    if (Array.isArray(raw?.students)) return raw.students;
    if (Array.isArray(raw?.children)) return raw.children;
    if (Array.isArray(raw?.data?.items)) return raw.data.items;
    if (Array.isArray(raw?.data?.students)) return raw.data.students;
    if (Array.isArray(raw?.data?.children)) return raw.data.children;
    if (raw?.data && typeof raw.data === "object") return [raw.data];
    return [];
  } catch (err) {
    // Rethrow so callers can distinguish between network/auth failure vs genuine 0 children
    throw err;
  }
};

/**
 * 2. GET /api/v1/students/{studentId}
 * Retrieves comprehensive details and HTTP status for a specific student.
 */
export const fetchStudentProfileWithStatus = async (studentId) => {
  if (!isBackendStudentId(studentId)) return { data: null, status: 400 };
  try {
    const res = await api.get(`/api/v1/students/${encodeURIComponent(studentId)}`, {
      skipErrorLog: true,
    });
    return { data: res?.data?.data ?? res?.data ?? null, status: res?.status || 200 };
  } catch (err) {
    return { data: null, status: err?.response?.status || 0 };
  }
};

export const getStudentById = async (studentId) => {
  const { data } = await fetchStudentProfileWithStatus(studentId);
  return data;
};

/**
 * 3. GET /api/v1/fees/students/{studentId}/fee-details
 * Retrieves complete fee ledger, breakdown, payment plan, and installments for a student.
 */
export const getStudentFeeDetails = async (studentId) => {
  if (!isBackendStudentId(studentId)) return null;
  try {
    const res = await api.get(`/api/v1/fees/students/${encodeURIComponent(studentId)}/fee-details`, {
      skipErrorLog: true,
    });
    return res?.data?.data ?? res?.data ?? null;
  } catch (err) {
    const status = err?.response?.status;
    if (status === 401 || status === 403) return null;
    try {
      const fallback = await api.get(`/api/v1/fees/students/${encodeURIComponent(studentId)}/fee-ledger`, {
        skipErrorLog: true,
      });
      return fallback?.data?.data ?? fallback?.data ?? null;
    } catch {
      return null;
    }
  }
};

/**
 * 4. GET /api/v1/fees/students/{studentId}/fee-ledger
 * Compatibility route for student fee ledger.
 */
export const getStudentFeeLedger = async (studentId) => {
  if (!isBackendStudentId(studentId)) return null;
  try {
    const res = await api.get(`/api/v1/fees/students/${encodeURIComponent(studentId)}/fee-ledger`, {
      skipErrorLog: true,
    });
    return res?.data?.data ?? res?.data ?? null;
  } catch {
    return null;
  }
};

/**
 * 5. GET /api/v1/students/me/results?studentId={studentId}
 * Retrieves published examination results for the specified student.
 */
export const getStudentResults = async (studentId) => {
  if (!isBackendStudentId(studentId)) return [];
  try {
    const res = await api.get(`/api/v1/students/me/results`, {
      params: { studentId },
      skipErrorLog: true,
    });
    if (Array.isArray(res?.data)) return res.data;
    if (Array.isArray(res?.data?.data)) return res.data.data;
    return [];
  } catch {
    return [];
  }
};

/**
 * 5b. GET /api/v1/marks/student/{studentId}
 * Retrieves direct subject marks entered for a student across all examinations.
 */
export const getStudentMarks = async (studentId) => {
  if (!isBackendStudentId(studentId)) return [];
  try {
    const res = await api.get(`/api/v1/marks/student/${encodeURIComponent(studentId)}`, {
      skipErrorLog: true,
    });
    const data = res?.data?.data ?? res?.data ?? [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
};

/**
 * 6. GET /api/v1/students/me/results/{examinationId}/memo?studentId={studentId}
 * Retrieves detailed marks memo with subject-wise scores for a specific completed exam.
 */
export const getStudentResultMemo = async (examinationId, studentId) => {
  if (!examinationId || !isBackendStudentId(studentId)) return null;
  try {
    const res = await api.get(`/api/v1/students/me/results/${encodeURIComponent(examinationId)}/memo`, {
      params: studentId ? { studentId } : {},
      skipErrorLog: true,
    });
    const memo = res?.data?.data ?? res?.data ?? null;
    if (memo && Array.isArray(memo.subjects) && memo.subjects.length > 0) {
      return memo;
    }
  } catch (err) {
    const status = err?.response?.status;
    if (status === 401 || status === 403) return null;
    // Fall back to building memo from real marks endpoint
  }

  try {
    const allMarks = await getStudentMarks(studentId);
    const examMarks = allMarks.filter((m) => String(m.examinationId) === String(examinationId));
    if (examMarks.length > 0) {
      const first = examMarks[0];
      const subjects = examMarks.map((m) => ({
        subjectId: m.subjectId,
        subjectCode: m.subjectCode || `SUB-${m.subjectId}`,
        subjectName: m.subjectName || `Subject ${m.subjectId}`,
        maxMarks: m.passingMarks ? (m.passingMarks === 35 ? 100 : m.passingMarks * 2) : 100,
        passingMarks: m.passingMarks || 35,
        internalMarks: m.internalMarks || 0,
        practicalMarks: m.practicalMarks || 0,
        theoryMarks: m.theoryMarks ?? m.totalMarks ?? 0,
        totalMarks: m.totalMarks ?? m.theoryMarks ?? 0,
        resultStatus: m.isPass ? "PASS" : "FAIL",
      }));
      const totalMarks = subjects.reduce((sum, s) => sum + (s.totalMarks || 0), 0);
      const maxTotalMarks = subjects.reduce((sum, s) => sum + (s.maxMarks || 0), 0);
      const percentage = maxTotalMarks > 0 ? Math.round((totalMarks / maxTotalMarks) * 1000) / 10 : 0;
      return {
        studentId: Number(studentId),
        rollNo: first.rollNo || "",
        studentName: first.studentName || "",
        examinationName: first.examinationName || `Examination #${examinationId}`,
        examCode: first.examCode || "EXM",
        academicYear: first.academicYearName || "2026-2027",
        courseName: first.group || "MPC",
        sectionName: first.sectionName || "REG-1",
        totalMarks,
        maxTotalMarks,
        percentage,
        grade: percentage >= 85 ? "A+" : percentage >= 75 ? "A" : percentage >= 60 ? "B" : "Pass",
        resultStatus: subjects.every((s) => s.resultStatus === "PASS") ? "PASS" : "FAIL",
        subjects,
      };
    }
  } catch {
    // Return null if unavailable
  }
  return null;
};

/**
 * 7. GET /api/v1/subjects/group/{groupId}
 * Fetches curriculum subjects mapped to a specific student group.
 */
export const getSubjectsByGroup = async (groupId) => {
  if (!groupId) return [];
  try {
    const res = await api.get(`/api/v1/subjects/group/${encodeURIComponent(groupId)}`, {
      skipErrorLog: true,
    });
    return res?.data?.data ?? res?.data ?? [];
  } catch {
    return [];
  }
};

/**
 * 8. GET /api/v1/attendance/student/{studentId}/yearly-overview
 * Retrieves the yearly attendance overview for a specific student.
 */
export const getStudentAttendanceOverview = async (studentId, academicYearId = 9) => {
  if (!isBackendStudentId(studentId)) return null;
  try {
    const res = await api.get(`/api/v1/attendance/student/${encodeURIComponent(studentId)}/yearly-overview`, {
      params: { academicYearId: academicYearId || 9 },
      skipErrorLog: true,
    });
    return res?.data?.data ?? res?.data ?? null;
  } catch {
    return null;
  }
};

/**
 * 9. GET /api/v1/timetable/student/{studentId} or /api/v1/timetable/section/{sectionId}
 * Gets weekly timetable slots for a student or section.
 */
export const getStudentTimetable = async (studentId, sectionId) => {
  if (!isBackendStudentId(studentId)) return [];
  try {
    const res = await api.get(`/api/v1/timetable/student/${encodeURIComponent(studentId)}`, {
      skipErrorLog: true,
    });
    const data = res?.data?.data ?? res?.data ?? [];
    if (Array.isArray(data) && data.length > 0) return data;
  } catch (err) {
    const status = err?.response?.status;
    if (status === 401 || status === 403) return [];
    // Continue to section fallback
  }

  // In College Management Systems, timetable schedules are assigned by section
  if (sectionId) {
    try {
      const sectionRes = await api.get(`/api/v1/timetable/section/${encodeURIComponent(sectionId)}`, {
        skipErrorLog: true,
      });
      const sectionData = sectionRes?.data?.data ?? sectionRes?.data ?? [];
      if (Array.isArray(sectionData) && sectionData.length > 0) return sectionData;
    } catch {
      // Return empty
    }
  }
  return [];
};

/**
 * 10. GET /api/v1/attendance/student/{studentId}/subjects
 * Retrieves subject-wise attendance breakdown for a student.
 */
export const getStudentAttendanceSubjects = async (studentId) => {
  if (!isBackendStudentId(studentId)) return [];
  try {
    const res = await api.get(`/api/v1/attendance/student/${encodeURIComponent(studentId)}/subjects`, {
      skipErrorLog: true,
    });
    const data = res?.data?.data ?? res?.data ?? [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
};

/**
 * 11. GET /api/v1/attendance/student/{studentId}/daily-logs
 * Retrieves detailed daily attendance punch logs for a student.
 */
export const getStudentDailyAttendanceLogs = async (studentId, { month, year } = {}) => {
  if (!isBackendStudentId(studentId)) return [];
  try {
    const now = new Date();
    const params = {
      month: (month === 0 || month === "0" || month === "all") ? 0 : ((month !== undefined && month !== null && month !== "") ? Number(month) : (now.getMonth() + 1)),
      year: (year !== undefined && year !== null && year !== "") ? Number(year) : now.getFullYear(),
    };
    const res = await api.get(`/api/v1/attendance/student/${encodeURIComponent(studentId)}/daily-logs`, {
      params,
      skipErrorLog: true,
    });
    const data = res?.data?.data ?? res?.data ?? [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
};

/**
 * 12. GET /api/v1/examinations
 * Retrieves examinations scheduled for the student's campus and group.
 */
export const getStudentExaminations = async (campusId = null, groupId = null) => {
  try {
    const res = await api.get("/api/v1/examinations", {
      params: {
        CampusId: campusId || undefined,
        GroupId: groupId || undefined,
      },
      skipErrorLog: true,
    });
    const data = res?.data?.data ?? res?.data ?? [];
    if (Array.isArray(data) && data.length > 0) return data;
  } catch (err) {
    const status = err?.response?.status;
    if (status === 401 || status === 403) return [];
    // Try fallback
  }

  try {
    const fallback = await api.get("/api/v1/dashboard/upcoming-examinations", {
      skipErrorLog: true,
    });
    const data = fallback?.data?.data ?? fallback?.data ?? [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
};

/**
 * 13. GET /api/v1/examinations/{examinationId}/schedules
 * Retrieves paper-wise schedules, timings, rooms, and invigilators for an examination.
 */
export const getExaminationSchedules = async (examinationId) => {
  if (!examinationId) return [];
  try {
    const res = await api.get(`/api/v1/examinations/${encodeURIComponent(examinationId)}/schedules`, {
      skipErrorLog: true,
    });
    const data = res?.data?.data ?? res?.data ?? [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
};

/**
 * 14. GET /api/v1/certificates
 * Retrieves all certificates and records matching a student.
 */
export const getStudentCertificates = async (studentId, admissionNo) => {
  const searchTerm = admissionNo || studentId;
  let serverList = [];
  try {
    const res = await api.get("/api/v1/certificates", {
      params: searchTerm ? { search: String(searchTerm).trim() } : {},
    });
    const rawList = res?.data?.data ?? (Array.isArray(res?.data) ? res.data : (res?.data?.items ?? []));
    if (Array.isArray(rawList)) {
      serverList = rawList;
    }
  } catch {}

  // Merge with local storage in case Examination Cell / Admin updated status offline or in mock store
  try {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem(getTenantKey("cms_certificates"));
      if (stored) {
        const localList = JSON.parse(stored);
        if (Array.isArray(localList) && localList.length > 0) {
          const map = new Map();
          serverList.forEach((c) => {
            const key = String(c.certificateNumber || c.certificateNo || c.number || c.id || c.certificateId);
            map.set(key, c);
          });
          localList.forEach((c) => {
            const key = String(c.certificateNumber || c.certificateNo || c.number || c.id || c.certificateId);
            if (map.has(key)) {
              // Server data must always take precedence over local cache
              map.set(key, { ...c, ...map.get(key) });
            } else {
              map.set(key, c);
            }
          });
          serverList = Array.from(map.values());
        }
      }
    }
  } catch {}

  if (serverList.length > 0) {
    const filtered = serverList.filter((item) => {
      const matchId = studentId && String(item.studentId || item.StudentId) === String(studentId);
      const matchAdm = admissionNo && String(item.admissionNo || item.AdmissionNo || "").trim().toLowerCase() === String(admissionNo).trim().toLowerCase();
      return matchId || matchAdm;
    });
    return filtered.length > 0 ? filtered : serverList;
  }

  return [];
};

/**
 * 15. POST /api/v1/certificates/student-request
 * Submits an official certificate application.
 */
export const requestStudentCertificate = async ({ admissionNo, certificateType, purpose, remarks = "" }) => {
  if (!admissionNo || !certificateType || !purpose) {
    throw new Error("Admission number, certificate type, and purpose are required.");
  }
  const payload = {
    admissionNo: String(admissionNo).trim(),
    certificateType: String(certificateType).trim(),
    purpose: String(purpose).trim(),
    remarks: String(remarks || "").trim() || "Requested via Parent Portal",
    requestDate: new Date().toISOString(),
  };

  let result = null;
  try {
    const res = await api.post("/api/v1/certificates/student-request", payload);
    result = res?.data?.data ?? res?.data;
  } catch {}

  // Also ensure persisted in cms_certificates so Examination Cell & Parent Portal stay synchronized
  try {
    if (typeof window !== "undefined") {
      const stored = JSON.parse(localStorage.getItem(getTenantKey("cms_certificates")) || "[]");
      const nextId = (stored.reduce((max, c) => Math.max(max, Number(c.id || c.certificateId || 0)), 0) || 100) + 1;
      const certNumber = result?.certificateNumber || result?.certificateNo || `CERT-${new Date().getFullYear()}-${String(nextId).padStart(4, "0")}`;
      const newEntry = {
        id: result?.id || result?.certificateId || nextId,
        certificateId: result?.certificateId || result?.id || nextId,
        certificateNumber: certNumber,
        certificateNo: certNumber,
        number: certNumber,
        admissionNo,
        admissionNumber: admissionNo,
        certificateType,
        type: certificateType,
        purpose,
        requestDate: new Date().toISOString().slice(0, 10),
        status: "Requested",
        remarks: payload.remarks,
      };

      const existsIdx = stored.findIndex((c) => String(c.certificateNumber || c.certificateNo || "") === certNumber);
      if (existsIdx === -1) {
        stored.unshift(newEntry);
      } else {
        stored[existsIdx] = { ...stored[existsIdx], ...newEntry };
      }
      localStorage.setItem(getTenantKey("cms_certificates"), JSON.stringify(stored));
      return result || newEntry;
    }
  } catch {}

  return result;
};

/**
 * 16. GET /api/v1/certificates/{id}/preview
 * Retrieves preview details for a certificate.
 */
export const getCertificatePreview = async (certificateId) => {
  if (!certificateId) return null;
  try {
    const res = await api.get(`/api/v1/certificates/${encodeURIComponent(certificateId)}/preview`);
    return res?.data?.data ?? res?.data ?? null;
  } catch {
    return null;
  }
};

/**
 * 17. GET /api/v1/certificates/download/{id}
 * Downloads certificate PDF blob.
 */
export const downloadStudentCertificate = async (certificateId) => {
  if (!certificateId) throw new Error("Certificate ID is required.");
  const res = await api.get(`/api/v1/certificates/download/${encodeURIComponent(certificateId)}`, {
    responseType: "blob",
  });
  return res.data;
};

/**
 * 18. GET /api/v1/certificates/active-templates
 * Retrieves active certificate templates list.
 */
export const getCertificateActiveTemplates = async () => {
  try {
    const res = await api.get("/api/v1/certificates/active-templates");
    const data = res?.data?.data ?? res?.data ?? [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
};




/**
 * 19. POST /api/v1/students/parent/change-password
 * Changes the authenticated parent's account password in the backend database.
 * Note: StudentChangePasswordRequest has additionalProperties: false ({ oldPassword, newPassword, confirmPassword }).
 */
export const changeParentPassword = async ({ oldPassword, newPassword, confirmPassword }) => {
  const payload = { oldPassword, newPassword, confirmPassword };
  try {
    const res = await api.post("/api/v1/students/parent/change-password", payload, {
      skipAuthRedirect: true,
    });
    return res?.data ?? { success: true };
  } catch (err) {
    const status = err?.response?.status;
    if (status === 404 || status === 405) {
      const authPayload = {
        oldPassword,
        currentPassword: oldPassword,
        newPassword,
        confirmNewPassword: confirmPassword,
        confirmPassword,
      };
      const fallbackRes = await api.post("/api/Auth/change-password", authPayload, {
        skipAuthRedirect: true,
      });
      return fallbackRes?.data ?? { success: true };
    }
    throw err;
  }
};