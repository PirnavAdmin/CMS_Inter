import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCw, Camera, KeyRound, Upload, Download, Eye, EyeOff, FileText, LayoutGrid, List, Search, RefreshCw, FolderOpen, Trash2, UserRound, House, Landmark, GraduationCap, LockKeyhole, Pencil, Save, CalendarDays, Phone, Mail, MapPin, Building2, Globe, BookOpen, Users, Hash, Layers, Percent, Heart, Fingerprint, ChevronLeft, ChevronRight } from "lucide-react";
import { getApiErrorMessage } from "@/api/axios.js";
import { ConfirmDialog, Modal, SkeletonPage, Toast } from "@/shared/components/Ui.jsx";
import StudentCard from "../components/StudentCard.jsx";
import StudentEmptyState from "../components/StudentEmptyState.jsx";
import StudentPageHeader from "../components/StudentPageHeader.jsx";
import { useStudentProfile, useStudentNavigation, studentRouteValue } from "../context/StudentProfileContext.jsx";
import {
  changeCurrentStudentPassword,
  updateCurrentStudentProfile,
  uploadCurrentStudentDocument,
  uploadCurrentStudentPhoto,
  removeCurrentStudentPhoto,
  getStudentDocumentUrl,
  getCurrentStudentDocumentFile,
} from "../services/studentAcademicService.js";

const passwordFieldDefinitions = [["oldPassword", "Current Password", "current-password"], ["newPassword", "New Password", "new-password"], ["confirmPassword", "Confirm New Password", "new-password"]];
const emptyPasswords = () => ({ oldPassword: "", newPassword: "", confirmPassword: "" });
const newPasswordRequirements = ({ oldPassword, newPassword }) => [
  { label: "8–64 characters", met: newPassword.length >= 8 && newPassword.length <= 64 },
  { label: "One uppercase letter (A–Z)", met: /[A-Z]/.test(newPassword) },
  { label: "One lowercase letter (a–z)", met: /[a-z]/.test(newPassword) },
  { label: "One number (0–9)", met: /[0-9]/.test(newPassword) },
  { label: "One special character", met: /[^A-Za-z0-9\s]/.test(newPassword) },
  { label: "Different from current password", met: Boolean(newPassword) && newPassword !== oldPassword },
];
function validatePasswordChange(values) {
  const errors = {};
  if (!values.oldPassword.trim()) errors.oldPassword = "Current password is required.";
  if (!values.newPassword.trim()) errors.newPassword = "New password is required.";
  else if (newPasswordRequirements(values).some((requirement) => !requirement.met)) errors.newPassword = "New password must meet all requirements below.";
  if (!values.confirmPassword) errors.confirmPassword = "Confirm new password is required.";
  else if (values.confirmPassword !== values.newPassword) errors.confirmPassword = "New password and confirm password do not match.";
  return errors;
}

const editableFields = [
  "mobileNumber", "email", "address", "city", "district", "state", "pincode", "bloodGroup", "aadhaarNumber", "nationality", "religion",
  "previousSchool", "previousHallTicketNumber", "previousBoard", "previousYearOfPassing", "previousPercentage", "fatherMobile",
  "motherMobile", "guardianMobile", "parentGuardianEmail",
];
const labels = {
  mobileNumber: "Mobile Number", email: "Email", address: "Address", city: "City", district: "District", state: "State", pincode: "Pincode",
  bloodGroup: "Blood Group", aadhaarNumber: "Aadhaar Number", nationality: "Nationality", religion: "Religion", previousSchool: "Previous School",
  previousHallTicketNumber: "Hall Ticket Number", previousBoard: "Previous Board", previousYearOfPassing: "Year of Passing", previousPercentage: "Previous Percentage",
  fatherName: "Father Name", motherName: "Mother Name", guardianName: "Guardian Name",
  fatherMobile: "Father Mobile", motherMobile: "Mother Mobile", guardianMobile: "Guardian Mobile", parentGuardianEmail: "Parent / Guardian Email",
  gender: "Gender", dateOfBirth: "Date of Birth",
};
const groups = [
  ["personal", "Personal Details", UserRound, ["gender", "dateOfBirth", "mobileNumber", "email", "bloodGroup", "aadhaarNumber", "nationality", "religion"]],
  ["contact", "Contact & Address", House, ["address", "city", "district", "state", "pincode", "fatherName", "motherName", "guardianName", "fatherMobile", "motherMobile", "guardianMobile", "parentGuardianEmail"]],
  ["previousSchool", "Previous School", Landmark, ["previousSchool", "previousHallTicketNumber", "previousBoard", "previousYearOfPassing", "previousPercentage"]],
];
const profileSteps = [
  ["personal", "Personal Details"],
  ["contact", "Contact & Address"],
  ["previousSchool", "Previous School"],
  ["academic", "Academic Information"],
  ["documents", "Documents"],
];
const documents = [
  ["Birth Certificate", "BirthCertificate", "birthCertificate"], ["Transfer Certificate", "TransferCertificate", "transferCertificate"],
  ["Study Certificate", "StudyCertificate", "studyCertificate"], ["Aadhaar Document", "AadhaarDocument", "aadhaarDocument"],
  ["Community Certificate", "CommunityCertificate", "communityCertificate"], ["Income Certificate", "IncomeCertificate", "incomeCertificate"],
  ["Caste Certificate", "CasteCertificate", "casteCertificate"], ["Tenth Certificate", "TenthCertificate", "tenthCertificate"],
  ["Marks Memo", "MarksMemo", "marksMemo"],
];
const documentCategories = { BirthCertificate: "Identity", AadhaarDocument: "Identity", TransferCertificate: "Academic", StudyCertificate: "Academic", TenthCertificate: "Academic", MarksMemo: "Academic", IncomeCertificate: "Financial", CommunityCertificate: "Other", CasteCertificate: "Other" };
const documentFileName = (url) => {
  try { return decodeURIComponent(new URL(url).pathname.split("/").pop()); } catch { return ""; }
};
const academicRows = [
  [["Campus", "campusName", Building2], ["Board", "boardName", Landmark], ["Academic Year", "academicYearName", CalendarDays], ["Academic Level", "academicLevelName", Layers], ["Group", "groupName", Users]],
  [["Programme", "programName", BookOpen], ["Section", "sectionName", Users], ["Roll Number", "rollNo", Hash], ["Admission Number", "admissionNo", FileText], ["Admission Date", "admissionDate", CalendarDays]],
];
const fieldIcons = { gender: UserRound, dateOfBirth: CalendarDays, mobileNumber: Phone, email: Mail, bloodGroup: Heart, aadhaarNumber: Fingerprint, nationality: Globe, religion: Landmark, address: MapPin, city: Building2, district: MapPin, state: Globe, pincode: Hash, previousSchool: Landmark, previousHallTicketNumber: Hash, previousBoard: GraduationCap, previousYearOfPassing: CalendarDays, previousPercentage: Percent, fatherName: Users, motherName: Users, guardianName: Users, fatherMobile: Phone, motherMobile: Phone, guardianMobile: Phone, parentGuardianEmail: Mail };
const parentNameFields = new Set(["fatherName", "motherName", "guardianName"]);
const buildProfilePayload = (profile, draft, fields) => Object.fromEntries(editableFields.map((key) => {
  if (!fields.includes(key)) return [key, profile?.[key] ?? null];
  const value = String(draft[key] ?? "").trim();
  return [key, ["previousYearOfPassing", "previousPercentage"].includes(key) ? value === "" ? null : Number(value) : value];
}));
const emails = new Set(["email", "parentGuardianEmail"]);
const mobiles = new Set(["mobileNumber", "fatherMobile", "motherMobile", "guardianMobile"]);
const names = new Set(["nationality", "religion", "city", "district", "state"]);
const bloodGroups = new Set(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]);
const display = (value, assignment = false) => value === null || value === undefined || value === "" ? (assignment ? "Not Assigned" : "Not Provided") : String(value);
const dateDisplay = (value) => value ? new Date(value).toLocaleDateString("en-IN") : "Not Provided";
const isValidEmail = (value) => {
  const [localPart, ...domainParts] = value.split("@");
  const domain = domainParts.length === 1 ? domainParts[0] : "";
  return Boolean(
    localPart &&
    domain &&
    !/\s/.test(value) &&
    !localPart.startsWith(".") &&
    !localPart.endsWith(".") &&
    !localPart.includes("..") &&
    /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(localPart) &&
    /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(domain),
  );
};

const sanitizeNumericField = (name, rawValue) => {
  const value = String(rawValue ?? "");
  if (mobiles.has(name)) return value.replace(/\D/g, "").slice(0, 10);
  if (name === "aadhaarNumber") return value.replace(/\D/g, "").slice(0, 12);
  if (name === "pincode") return value.replace(/\D/g, "").slice(0, 6);
  if (name === "previousYearOfPassing") return value.replace(/\D/g, "").slice(0, 4);
  if (name === "previousPercentage") {
    const digitsAndDecimal = value.replace(/[^\d.]/g, "");
    const decimalIndex = digitsAndDecimal.indexOf(".");
    return decimalIndex < 0
      ? digitsAndDecimal
      : `${digitsAndDecimal.slice(0, decimalIndex)}.${digitsAndDecimal.slice(decimalIndex + 1).replace(/\./g, "")}`;
  }
  return value;
};

const validateField = (name, rawValue) => {
  const value = String(rawValue ?? "").trim();
  if (!value) return "";
  if (name === "bloodGroup" && !bloodGroups.has(value)) return "Select a valid blood group.";
  if (name === "aadhaarNumber" && !/^\d{12}$/.test(value)) return "Aadhaar number must contain exactly 12 digits.";
  if (mobiles.has(name) && !/^\d{10}$/.test(value)) return "Mobile number must contain exactly 10 digits.";
  if (emails.has(name) && !isValidEmail(value)) return "Enter a valid email address.";
  if (names.has(name) && (!/^[A-Za-z ]+$/.test(value) || value.length > 60)) return "Use letters and spaces only (maximum 60 characters).";
  if (name === "pincode" && !/^\d{6}$/.test(value)) return "Pincode must contain exactly 6 digits.";
  if (name === "address" && value.length > 250) return "Address must not exceed 250 characters.";
  if (["previousSchool", "previousBoard"].includes(name) && value.length > 120) return "Value must not exceed 120 characters.";
  if (name === "previousHallTicketNumber" && !/^[A-Za-z0-9\-/ ]+$/.test(value)) return "Use letters, numbers, spaces, hyphens or slashes only.";
  if (name === "previousYearOfPassing" && (!/^\d{4}$/.test(value) || Number(value) > new Date().getFullYear())) return "Enter a valid, non-future 4-digit year.";
  if (name === "previousPercentage" && (!/^\d+(\.\d+)?$/.test(value) || Number(value) < 0 || Number(value) > 100)) return "Percentage must be between 0 and 100.";
  return "";
};

export default function StudentProfile() {
  const navigation = useStudentNavigation();
  const navigationKey = navigation.params.toString();
  const latestNavigation = useRef(navigationKey);
  latestNavigation.current = navigationKey;
  const { profile, loading, error, refreshProfile, photoUrl, photoError, photoLoading, applyPhotoRemoval } = useStudentProfile();
  const [draft, setDraft] = useState({});
  const requestedEditStep = navigation.params.get("edit");
  const editingSection = profileSteps.some(([id]) => id === requestedEditStep) ? requestedEditStep : null;
  const requestedTab = navigation.params.get("tab");
  const activeTab = editingSection || (profileSteps.some(([id]) => id === requestedTab) ? requestedTab : "personal");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState({ message: "", type: "success" });
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [pendingDocuments, setPendingDocuments] = useState([]);
  const profileBaseline = useRef(null);
  const saveRequestLock = useRef(false);
  const passwordOpen = navigation.params.get("action") === "password";
  const setPasswordOpen = (open) => navigation.update({ action: open ? "password" : null });
  const [passwords, setPasswords] = useState({ oldPassword: "", newPassword: "", confirmPassword: "" });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const passwordRequestLock = useRef(false);
  const [passwordTouched, setPasswordTouched] = useState({});
  const [passwordVisible, setPasswordVisible] = useState({});
  const [passwordEditable, setPasswordEditable] = useState({});
  const [passwordServerErrors, setPasswordServerErrors] = useState({});
  const [passwordRequestError, setPasswordRequestError] = useState("");
  const passwordValidation = validatePasswordChange(passwords);
  const passwordScore = newPasswordRequirements(passwords).filter((requirement) => requirement.met).length + Number(passwords.newPassword.length >= 12);
  const passwordStrength = passwordScore >= 7 ? "Strong" : passwordScore >= 5 ? "Medium" : "Weak";
  const resetPasswordForm = () => {
    setPasswords(emptyPasswords());
    setPasswordTouched({});
    setPasswordVisible({});
    setPasswordEditable({});
    setPasswordServerErrors({});
    setPasswordRequestError("");
  };
  function openPasswordModal() { resetPasswordForm(); setPasswordOpen(true); }
  const closePasswordModal = () => {
    if (passwordRequestLock.current) return;
    resetPasswordForm();
    setPasswordOpen(false);
  };
  const photoRef = useRef(null);
  const videoRef = useRef(null);
  const cameraSessionRef = useRef(0);
  const photoMode = navigation.params.get("action") === "photo" && ["menu", "view", "camera", "upload", "remove"].includes(navigation.params.get("photo")) ? navigation.params.get("photo") : null;
  const setPhotoMode = (mode) => navigation.update({ action: mode ? "photo" : null, photo: mode });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoCandidateUrl, setPhotoCandidateUrl] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const removePhotoOpen = photoMode === "remove";
  const setRemovePhotoOpen = (open) => setPhotoMode(open ? "remove" : "menu");
  const [photoFlowError, setPhotoFlowError] = useState("");
  const [failedPhotoUrl, setFailedPhotoUrl] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const [candidateFailed, setCandidateFailed] = useState(false);
  const cropCanvasRef = useRef(null);
  const cropImageRef = useRef(null);
  const cropDragRef = useRef(null);
  const photoRequestLock = useRef(false);
  const [crop, setCrop] = useState({ zoom: 1, rotation: 0, x: 0, y: 0 });
  const [cropReady, setCropReady] = useState(false);

  useEffect(() => {
    setCrop({ zoom: 1, rotation: 0, x: 0, y: 0 });
    setCropReady(false);
    cropImageRef.current = null;
    if (!photoCandidateUrl) return;
    let active = true;
    const image = new Image();
    image.onload = () => { if (active) { cropImageRef.current = image; setCropReady(true); } };
    image.onerror = () => { if (active) { setCandidateFailed(true); setPhotoFlowError('This image could not be opened. Select another photo.'); } };
    image.src = photoCandidateUrl;
    return () => { active = false; };
  }, [photoCandidateUrl]);

  useEffect(() => {
    const canvas = cropCanvasRef.current, image = cropImageRef.current;
    if (!canvas || !image || !cropReady) return;
    drawStudentPhotoCrop(canvas, image, crop);
  }, [crop, cropReady]);

  useEffect(() => {
    if (!photoFile) { setPhotoCandidateUrl(""); return; }
    const url = URL.createObjectURL(photoFile);
    setPhotoCandidateUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  useEffect(() => {
    if (loading || !profile || photoMode !== "camera" || photoFile) return;
    const session = ++cameraSessionRef.current;
    let stream;
    let cancelled = false;
    setCameraReady(false);
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access is unavailable. Use HTTPS or localhost, or upload a photo instead.");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
        if (cancelled || cameraSessionRef.current !== session) { stream.getTracks().forEach((track) => track.stop()); return; }
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      } catch (cameraError) {
        if (stream) stream.getTracks().forEach((track) => track.stop());
        if (!cancelled) setPhotoFlowError(cameraError.name === "NotAllowedError" ? "Camera permission was denied. Allow camera access in your browser or upload a photo." : cameraError.name === "NotFoundError" ? "No camera was found. Upload a photo instead." : cameraError.name === "NotReadableError" ? "The camera is busy or unavailable. Close other camera apps and try again." : cameraError.message || "Unable to start the camera. Upload a photo instead.");
      }
    };
    start();
    return () => { cancelled = true; cameraSessionRef.current += 1; if (stream) stream.getTracks().forEach((track) => track.stop()); };
  }, [loading, profile, photoMode, photoFile]);
  const documentInputRef = useRef(null);
  const [documentFilter, setDocumentFilter] = studentRouteValue(navigation, "documents", "All", (value) => ["All", "Academic", "Identity", "Financial", "Other"].includes(value));
  const [documentSearch, setDocumentSearch] = studentRouteValue(navigation, "documentSearch", "");
  const [documentView, setDocumentView] = studentRouteValue(navigation, "documentView", "grid", (value) => ["grid", "list"].includes(value));
  const [documentBusy, setDocumentBusy] = useState("");
  const [documentError, setDocumentError] = useState("");
  const [uploadType, setUploadType] = useState(documents[0][1]);
  const [documentPreview, setDocumentPreviewState] = useState(null);
  const setDocumentPreview = (value) => {
    setDocumentPreviewState(value);
    if (!value) navigation.update({ action: null, document: null });
  };
  const initializedEdit = useRef("");
  const documentLoader = useRef(null);
  useEffect(() => () => { if (documentPreview?.url) URL.revokeObjectURL(documentPreview.url); }, [documentPreview]);

  const initials = useMemo(() => String(profile?.studentName || "Student").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase(), [profile]);
  const notify = (message, type = "success") => setToast({ message, type });
  const sectionFields = groups.find(([id]) => id === editingSection)?.[3].filter((key) => editableFields.includes(key)) ?? [];
  const isDirty = useMemo(() => {
    const baseline = profileBaseline.current;
    return pendingDocuments.length > 0 || Boolean(baseline && editableFields.some((key) => String(draft[key] ?? "").trim() !== String(baseline[key] ?? "").trim()));
  }, [draft, pendingDocuments]);
  const editKey = String(profile?.studentId || "self");
  const beginEdit = (id) => {
    if (editingSection || saving || !profile) return;
    const initialDraft = Object.fromEntries(editableFields.map((key) => [key, profile?.[key] ?? ""]));
    profileBaseline.current = { ...initialDraft };
    initializedEdit.current = editKey;
    setDraft(initialDraft);
    setPendingDocuments([]);
    setErrors({});
    setDocumentError("");
    navigation.update({ edit: id, tab: null });
  };
  useEffect(() => {
    if (!editingSection) {
      initializedEdit.current = "";
      return;
    }
    if (loading || !profile) return;
    if (initializedEdit.current === editKey) return;
    initializedEdit.current = editKey;
    const initialDraft = Object.fromEntries(editableFields.map((field) => [field, profile[field] ?? ""]));
    profileBaseline.current = { ...initialDraft };
    setDraft(initialDraft);
    setPendingDocuments([]);
    setErrors({});
  }, [editingSection, editKey, loading, profile]);
  const discardEdit = () => {
    setDraft({});
    setPendingDocuments([]);
    setErrors({});
    setDocumentError("");
    setCancelConfirmOpen(false);
    profileBaseline.current = null;
    initializedEdit.current = editKey;
    navigation.update({ edit: null, tab: activeTab });
  };
  const cancelEdit = () => {
    if (saving || saveRequestLock.current) return;
    if (isDirty) setCancelConfirmOpen(true);
    else discardEdit();
  };
  const change = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: validateField(key, value) }));
  };
  const validateFields = (fields) => {
    const nextErrors = Object.fromEntries(fields.map((key) => [key, validateField(key, draft[key])]).filter(([, message]) => message));
    setErrors((current) => {
      const retained = Object.fromEntries(Object.entries(current).filter(([key]) => !fields.includes(key)));
      return { ...retained, ...nextErrors };
    });
    if (Object.keys(nextErrors).length) {
      notify("Please correct the highlighted profile fields.", "warning");
      document.getElementById(`profile-${Object.keys(nextErrors)[0]}`)?.focus();
      return nextErrors;
    }
    return null;
  };
  const moveToStep = (step) => navigation.update({ edit: step, tab: null });
  const continueEdit = () => {
    if (!editingSection || saving || validateFields(sectionFields)) return;
    const index = profileSteps.findIndex(([id]) => id === editingSection);
    if (index >= 0 && index < profileSteps.length - 1) moveToStep(profileSteps[index + 1][0]);
  };
  const previousStep = () => {
    if (!editingSection || saving) return;
    const index = profileSteps.findIndex(([id]) => id === editingSection);
    if (index > 0) moveToStep(profileSteps[index - 1][0]);
  };
  useEffect(() => {
    if (!isDirty) return undefined;
    const warnBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [isDirty]);
  const save = async () => {
    if (!editingSection || saving || saveRequestLock.current) return;
    const validationErrors = validateFields(editableFields);
    if (validationErrors) {
      const firstInvalidField = Object.keys(validationErrors)[0];
      const invalidStep = groups.find(([, , , fields]) => fields.includes(firstInvalidField))?.[0] || "personal";
      if (invalidStep !== editingSection) {
        moveToStep(invalidStep);
        window.requestAnimationFrame(() => document.getElementById(`profile-${firstInvalidField}`)?.focus());
      }
      return;
    }
    const invalidDocument = pendingDocuments.find(({ file }) =>
      !file?.size || !/\.(pdf|jpe?g|png)$/i.test(file.name) || file.size > 10 * 1024 * 1024);
    if (invalidDocument) {
      setDocumentError("Check the selected documents. Only non-empty PDF, JPG, JPEG, and PNG files up to 10 MB are supported.");
      moveToStep("documents");
      return;
    }
    const baseline = profileBaseline.current || Object.fromEntries(editableFields.map((key) => [key, profile?.[key] ?? ""]));
    const profileChanged = editableFields.some((key) => String(draft[key] ?? "").trim() !== String(baseline[key] ?? "").trim());
    const documentsToUpload = [...pendingDocuments];
    saveRequestLock.current = true;
    setSaving(true);
    let uploadedCount = 0;
    try {
      for (const document of documentsToUpload) {
        await uploadCurrentStudentDocument(document.type, document.file);
        uploadedCount += 1;
        setPendingDocuments((current) => current.filter((entry) => entry.type !== document.type));
      }
      if (profileChanged) {
        await updateCurrentStudentProfile(buildProfilePayload(baseline, draft, editableFields));
      }
      let refreshError = "";
      try { await refreshProfile(); }
      catch (requestError) { refreshError = getApiErrorMessage(requestError); }
      discardEdit();
      notify(refreshError ? `Changes saved, but the profile could not be refreshed. ${refreshError}` : "Profile updated successfully.", refreshError ? "warning" : "success");
    } catch (requestError) {
      const message = getApiErrorMessage(requestError);
      notify(uploadedCount
        ? `Some changes could not be saved. ${uploadedCount} document${uploadedCount === 1 ? "" : "s"} uploaded successfully; remaining changes are still pending. ${message}`
        : message, "error");
    } finally {
      saveRequestLock.current = false;
      setSaving(false);
    }
  };
  const photoAvailable = Boolean(photoUrl && failedPhotoUrl !== photoUrl);
  const openPhotoMenu = () => { setPhotoFlowError(""); setPhotoFile(null); setPhotoMode("menu"); };
  const closePhotoFlow = () => { if (!photoRequestLock.current && !photoBusy) { setPhotoMode(null); setPhotoFile(null); setPhotoFlowError(""); } };
  const selectPhoto = (event) => {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    const validation = !file.size ? "Select a non-empty image file." : !/\.(jpe?g|png|webp)$/i.test(file.name) ? "Only JPG, JPEG, PNG, and WEBP photos are supported." : file.size > 5 * 1024 * 1024 ? "Photo file size cannot exceed 5 MB." : "";
    setPhotoFlowError(validation);
    if (validation) return;
    setCandidateFailed(false); setPhotoFile(file); setPhotoMode("upload");
  };
  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) return;
    const session = cameraSessionRef.current;
    const canvas = document.createElement("canvas"); canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) { setPhotoFlowError("Unable to capture a photo. Please upload an image instead."); return; }
    context.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (session !== cameraSessionRef.current) return;
      if (!blob) { setPhotoFlowError("Unable to capture the photo. Please try again."); return; }
      setCandidateFailed(false); setPhotoFile(new File([blob], "profile-photo.jpg", { type: "image/jpeg" }));
    }, "image/jpeg", 0.9);
  };
  const uploadPhoto = async () => {
    if (!photoFile || photoRequestLock.current || candidateFailed || !cropReady) return;
    if (photoFile.size > 5 * 1024 * 1024) { setPhotoFlowError("Photo file size cannot exceed 5 MB."); return; }
    photoRequestLock.current = true;
    setPhotoBusy(true); setPhotoFlowError("");
    try {
      const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 600;
      if (!cropImageRef.current) throw new Error('Photo preview is unavailable. Select your photo again.');
      drawStudentPhotoCrop(canvas, cropImageRef.current, crop);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      if (!blob) throw new Error('Unable to prepare this photo. Please try another image.');
      await uploadCurrentStudentPhoto(new File([blob], 'profile-photo.jpg', { type: 'image/jpeg' }));
      setPhotoMode("menu"); setPhotoFile(null);
      try { await refreshProfile(); notify("Photo uploaded successfully."); }
      catch (requestError) { setPhotoFlowError(`Photo saved, but the profile could not be refreshed. ${getApiErrorMessage(requestError)}`); }
    }
    catch (requestError) { const message = getApiErrorMessage(requestError); setPhotoFlowError(message); notify(message, "error"); }
    finally { photoRequestLock.current = false; setPhotoBusy(false); }
  };
  const removePhoto = async () => {
    if (photoBusy) return;
    setPhotoBusy(true); setPhotoFlowError("");
    try {
      await removeCurrentStudentPhoto();
      applyPhotoRemoval();
      setRemovePhotoOpen(false); setPhotoMode("menu");
      notify("Profile photo removed successfully.");
    } catch (requestError) {
      const message = getApiErrorMessage(requestError);
      setRemovePhotoOpen(false); setPhotoMode("menu"); setPhotoFlowError(message); notify(message, "error");
    } finally { setPhotoBusy(false); }
  };
  const uploadDocument = async (type, file) => {
    if (documentBusy || saving) return;
    setDocumentError("");
    const validation = !file?.size ? "Select a valid, non-empty document." : !/\.(pdf|jpe?g|png)$/i.test(file.name) ? "Only PDF, JPG, JPEG, and PNG documents are supported." : file.size > 10 * 1024 * 1024 ? "Document file size cannot exceed 10 MB." : "";
    if (validation) { setDocumentError(validation); return; }
    if (editingSection) {
      setPendingDocuments((current) => [...current.filter((entry) => entry.type !== type), { type, file }]);
      return;
    }
    setDocumentBusy(type);
    try { await uploadCurrentStudentDocument(type, file); await refreshProfile(); notify("Document uploaded successfully."); }
    catch (requestError) { const message = getApiErrorMessage(requestError); setDocumentError(message); notify(message, "error"); }
    finally { setDocumentBusy(""); }
  };
  const chooseDocument = (type) => { setUploadType(type); setDocumentError(""); documentInputRef.current?.click(); };
  const openDocument = async (label, type, path, download = false, restoring = false) => {
    if (!download && !restoring) { navigation.update({ action: "document", document: type }); return; }
    const requestKey = latestNavigation.current;
    if (documentBusy && !restoring) return;
    setDocumentBusy(type); setDocumentError("");
    try {
      const blob = await getCurrentStudentDocumentFile(path);
      const url = URL.createObjectURL(blob);
      if (download) {
        const link = document.createElement("a"); link.href = url; link.download = documentFileName(getStudentDocumentUrl(path));
        document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else if (latestNavigation.current !== requestKey) URL.revokeObjectURL(url);
      else setDocumentPreviewState({ label, type, url, image: /\.(png|jpe?g)(\?|$)/i.test(path) });
    } catch (requestError) { if (!download && latestNavigation.current !== requestKey) return; const message = getApiErrorMessage(requestError); setDocumentError(message); notify(message, "error"); }
    finally { if (download || latestNavigation.current === requestKey) setDocumentBusy(""); }
  };
  documentLoader.current = openDocument;
  const documentType = navigation.params.get("action") === "document" ? navigation.params.get("document") : null;
  useEffect(() => {
    setDocumentPreviewState(null);
    if (!documentType) { setDocumentBusy(""); return; }
    if (loading || !profile) return;
    const entry = documents.find(([, type]) => type === documentType);
    const path = entry ? profile[entry[2]] : null;
    if (!entry || !path) { setDocumentError("This document is unavailable in your student profile."); return; }
    documentLoader.current(entry[0], entry[1], path, false, true);
  }, [documentType, loading, profile]);
  const changePassword = async (event) => {
    event.preventDefault();
    if (passwordRequestLock.current) return;
    setPasswordTouched({ oldPassword: true, newPassword: true, confirmPassword: true });
    setPasswordServerErrors({});
    setPasswordRequestError("");
    const validation = validatePasswordChange(passwords);
    if (Object.keys(validation).length) {
      document.getElementById(`student-change-${Object.keys(validation)[0]}`)?.focus();
      return;
    }
    passwordRequestLock.current = true;
    setPasswordSaving(true);
    try {
      await changeCurrentStudentPassword({ ...passwords });
      resetPasswordForm();
      setPasswordOpen(false);
      notify("Password changed successfully.");
    } catch (requestError) {
      const status = requestError?.response?.status;
      const message = getApiErrorMessage(requestError);
      if (status && status < 500) {
        if (/(?:old|current) password.*(?:incorrect|invalid|wrong)|(?:incorrect|invalid|wrong).*(?:old|current) password/i.test(message)) setPasswordServerErrors({ oldPassword: "Current password is incorrect." });
        else {
          const errors = requestError.response?.data?.errors ?? requestError.response?.data?.Errors;
          const fieldErrors = {};
          if (errors && typeof errors === "object") {
            for (const [field, messages] of Object.entries(errors)) {
              const key = passwordFieldDefinitions.find(([name]) => name.toLowerCase() === field.split(".").pop().toLowerCase())?.[0];
              if (key) fieldErrors[key] = Array.isArray(messages) ? messages.join(" ") : String(messages);
            }
          }
          if (Object.keys(fieldErrors).length) setPasswordServerErrors(fieldErrors);
          else setPasswordRequestError(message);
        }
      } else setPasswordRequestError("Unable to change password. Please try again.");
    } finally { passwordRequestLock.current = false; setPasswordSaving(false); }
  };

  if (error && !profile) return <div className="sp-page"><StudentEmptyState title="Unable to load profile" text={error}/></div>;
  if (loading && !profile) return <div className="sp-page"><SkeletonPage variant="form" rows={8}/></div>;
  return <>
    <div className="sp-page sp-profile-page">
      <StudentPageHeader title="My Profile" subtitle="Review and maintain your permitted student information." action={<div className="sp-actions">{!editingSection ? <button className="sp-btn" disabled={saving} onClick={() => beginEdit("personal")}><Pencil size={14}/> Edit Profile</button> : null}<button className="sp-btn" onClick={openPasswordModal}><KeyRound size={15}/> Change Password</button></div>}/>
      <section className="sp-profile-hero"><div className="sp-photo-control"><button className="sp-photo-avatar-button" onClick={openPhotoMenu} aria-label="Open profile photo options" title="Profile photo">{photoAvailable ? <img className="sp-profile-photo" src={photoUrl} alt={profile?.studentName} onError={() => setFailedPhotoUrl(photoUrl)}/> : <span className="sp-avatar is-xl">{initials}</span>}</button><button className="sp-photo-camera-button" onClick={openPhotoMenu} aria-label="Change profile photo" title="Change profile photo"><Camera size={16}/></button></div><div className="sp-profile-identity"><h2>{profile?.studentName}</h2><span className="sp-profile-roll-badge">Roll No: {display(profile?.rollNo, true)}</span><p>Admission No: <strong>{display(profile?.admissionNo)}</strong><span aria-hidden="true"> &middot; </span>{display(profile?.sectionName, true)}</p></div><input ref={photoRef} type="file" accept=".jpg,.jpeg,.png,.webp" hidden onChange={selectPhoto}/></section>
      <nav className="sp-profile-tabs" aria-label="Profile sections">
        {profileSteps.map(([id, title], index) => <label key={id} className={editingSection && index < profileSteps.findIndex(([stepId]) => stepId === editingSection) ? "is-complete" : ""}>
          <input type="radio" name="student-profile-section" value={id} checked={activeTab === id} disabled={Boolean(editingSection)} onChange={() => navigation.update({ tab: id })} />
          <span><b className="sp-student-step-number" aria-hidden="true">{index + 1}</b>{title}</span>
        </label>)}
      </nav>
      <div className={`sp-profile-sections ${editingSection ? "has-editing" : ""}`}>
        {groups.map(([id, title, SectionIcon, fields]) => {
          const active = editingSection === id;
          const renderField = (key) => {
            const Icon = fieldIcons[key] || FileText;
            const permitted = editableFields.includes(key);
            const profileValue = profile?.[key] ?? profile?.[key[0].toUpperCase() + key.slice(1)];
            const value = parentNameFields.has(key)
              ? String(profileValue ?? "").trim() || "—"
              : key === "dateOfBirth" ? dateDisplay(profile?.[key]) : key === "previousPercentage" && profile?.[key] != null ? `${profile[key]}%` : display(profile?.[key]);
            if (!active || !permitted) return <div className={`sp-profile-value ${key === "address" ? "is-address" : ""}`} key={key}><span className="sp-profile-field-icon"><Icon size={18}/></span><div><small>{labels[key]}{active && !permitted ? <LockKeyhole size={11} title="College managed"/> : null}</small><strong>{value}</strong></div></div>;
            const inputProps = {
              id: `profile-${key}`,
              value: String(draft[key] ?? ""),
              disabled: saving,
              className: errors[key] ? "is-invalid" : "",
              "aria-invalid": Boolean(errors[key]),
              "aria-describedby": errors[key] ? `profile-${key}-error` : undefined,
              onChange: (event) => change(key, sanitizeNumericField(key, event.target.value)),
              onBlur: (event) => {
                const value = emails.has(key) ? event.target.value.trim() : event.target.value;
                if (value !== event.target.value) change(key, value);
                setErrors((current) => ({ ...current, [key]: validateField(key, value) }));
              },
            };
            const numericField = mobiles.has(key) || ["aadhaarNumber", "pincode", "previousYearOfPassing", "previousPercentage"].includes(key);
            return <label className={`sp-profile-input ${key === "address" ? "is-address" : ""}`} key={key}><span>{labels[key]}</span>{key === "bloodGroup" ? <select {...inputProps}><option value="">Not Provided</option>{[...bloodGroups].map((group) => <option key={group}>{group}</option>)}</select> : key === "address" ? <textarea {...inputProps} rows={2}/> : <input {...inputProps} type={emails.has(key) ? "email" : mobiles.has(key) ? "tel" : "text"} maxLength={mobiles.has(key) ? 10 : key === "aadhaarNumber" ? 12 : key === "pincode" ? 6 : key === "previousYearOfPassing" ? 4 : undefined} inputMode={numericField ? key === "previousPercentage" ? "decimal" : "numeric" : undefined}/>}{errors[key] ? <small className="sp-field-error" id={`profile-${key}-error`}>{errors[key]}</small> : null}</label>;
          };
          const primaryFields = id === "contact" ? fields.slice(0, 5) : fields;
          return <StudentCard key={id} className={`sp-profile-section section-${id} ${active ? "is-editing" : ""}`} title={<><SectionIcon size={20}/>{title}</>} action={active ? <div className="sp-actions">{id === "personal" ? <button className="sp-btn" disabled={saving} onClick={cancelEdit}>Cancel</button> : <button className="sp-btn" disabled={saving} onClick={previousStep}><ChevronLeft size={14}/> Previous</button>}<button className="sp-btn primary" disabled={saving} onClick={continueEdit}><ChevronRight size={14}/>{saving ? "Saving..." : "Save & Next"}</button></div> : null}>
            <div className={`sp-profile-fields ${id === "contact" ? "sp-profile-address-fields" : ""} ${active ? "is-form" : ""}`}>{primaryFields.map(renderField)}</div>
            {id === "contact" ? <div className="sp-profile-parent"><h3>Parent / Guardian</h3><div className={`sp-profile-fields ${active ? "is-form" : ""}`}>{fields.slice(5).map(renderField)}</div></div> : null}
          </StudentCard>;
        })}
      </div>
      <StudentCard className="sp-profile-academic" title={<><GraduationCap size={21}/>Academic Information</>} action={editingSection === "academic" ? <div className="sp-actions"><button className="sp-btn" disabled={saving} onClick={previousStep}><ChevronLeft size={14}/> Previous</button><button className="sp-btn primary" disabled={saving} onClick={continueEdit}><ChevronRight size={14}/>{saving ? "Saving..." : "Save & Next"}</button></div> : <span className="sp-college-managed"><LockKeyhole size={13}/> College Managed</span>}>
        {academicRows.map((row, index) => <div className="sp-profile-academic-row" key={index}>{row.map(([label, key, Icon]) => <div className="sp-profile-value" key={key}><span className="sp-profile-field-icon"><Icon size={20}/></span><div><small>{label}</small><strong>{key === "admissionDate" ? dateDisplay(profile?.[key]) : display(profile?.[key], ["rollNo", "sectionName"].includes(key))}</strong></div></div>)}</div>)}
      </StudentCard>
      <StudentCard className="sp-documents" title="Student Documents" subtitle="Upload or replace documents stored against your student record." action={editingSection === "documents" ? <div className="sp-actions"><button className="sp-btn" disabled={saving} onClick={previousStep}><ChevronLeft size={14}/> Previous</button><button className="sp-btn primary" disabled={saving} onClick={save}><Save size={14}/>{saving ? "Saving..." : "Save Changes"}</button></div> : null}>
        <input ref={documentInputRef} type="file" accept=".pdf,.jpg,.jpeg,.png" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) uploadDocument(uploadType, file); }}/>
        <div className="sp-doc-toolbar">
          <div className="sp-doc-filters" role="group" aria-label="Document categories">{["All", "Academic", "Identity", "Financial", "Other"].map((category) => <button key={category} aria-pressed={documentFilter === category} className={documentFilter === category ? "is-active" : ""} onClick={() => setDocumentFilter(category)}>{category} ({documents.filter(([, type]) => category === "All" || documentCategories[type] === category).length})</button>)}</div>
          <div className="sp-doc-controls"><div className="sp-doc-view" role="group" aria-label="Document view">{[["grid", LayoutGrid], ["list", List]].map(([view, Icon]) => <button key={view} title={`${view} view`} aria-label={`${view} view`} aria-pressed={documentView === view} className={`sp-icon-action ${documentView === view ? "is-active" : ""}`} onClick={() => setDocumentView(view)}><Icon size={17}/></button>)}</div><label className="sp-doc-search"><Search size={17}/><input aria-label="Search documents" placeholder="Search documents..." value={String(documentSearch ?? "")} onChange={(event) => setDocumentSearch(event.target.value)}/></label></div>
        </div>
        {documentError || error ? <p className="sp-doc-error" role="alert">{documentError || error}</p> : null}
        <div className={`sp-doc-grid ${documentView === "list" ? "is-list" : ""}`} aria-busy={Boolean(documentBusy) || loading}>
          {documents.filter(([label, type]) => (documentFilter === "All" || documentCategories[type] === documentFilter) && `${label} ${type}`.toLowerCase().includes(documentSearch.trim().toLowerCase())).map(([label, type, key]) => {
            const path = profile?.[key]; const url = getStudentDocumentUrl(path); const pending = pendingDocuments.find((entry) => entry.type === type); const available = Boolean(path); const category = documentCategories[type];
            const filename = pending?.file.name || documentFileName(url);
            return <article className={`sp-doc-card ${available ? "is-uploaded" : "is-missing"}`} key={type}>
              <div className="sp-doc-thumbnail"><FileText size={30}/>{url && /\.(png|jpe?g)(\?|$)/i.test(url) ? <img key={url} src={url} alt={`${label} thumbnail`} loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }}/> : null}</div>
              <div className="sp-doc-info"><h3>{label}</h3><span className="sp-doc-category">{category}</span><p>{documentBusy === type ? "Processing..." : pending ? "Pending final save" : available ? "Available" : "Not Uploaded"}</p></div>
              <div className="sp-doc-footer"><div className="sp-doc-filename">{filename ? <><FileText size={16}/><span title={filename}>{filename}</span></> : <span>{available ? "Document uploaded" : "Awaiting upload"}</span>}</div><div className="sp-doc-actions">
                {available && url ? <><button className="sp-icon-action" title={`View ${label}`} aria-label={`View ${label}`} disabled={saving || Boolean(documentBusy)} onClick={() => openDocument(label, type, path)}><Eye size={16}/></button><button className="sp-icon-action" title={`Download ${label}`} aria-label={`Download ${label}`} disabled={saving || Boolean(documentBusy)} onClick={() => openDocument(label, type, path, true)}><Download size={16}/></button></> : null}
                <button className="sp-icon-action" title={`${available ? "Replace" : "Upload"} ${label}`} aria-label={`${available ? "Replace" : "Upload"} ${label}`} disabled={saving || Boolean(documentBusy)} onClick={() => chooseDocument(type)}>{available ? <RefreshCw size={15}/> : <Upload size={16}/>}</button>
              </div></div>
            </article>;
          })}
        </div>
        {!documents.some(([label, type]) => (documentFilter === "All" || documentCategories[type] === documentFilter) && `${label} ${type}`.toLowerCase().includes(documentSearch.trim().toLowerCase())) ? <p className="sp-doc-empty">No documents match your search.</p> : null}
      </StudentCard>
    </div>
    {passwordOpen ? <Modal title="Change Password" className="sp-change-password-modal" onClose={closePasswordModal}>
      <form className="sp-password-form" autoComplete="off" noValidate onSubmit={changePassword}>
        {passwordFieldDefinitions.map(([key, label, autoComplete]) => {
          const fieldError = passwordServerErrors[key] || (passwordTouched[key] ? passwordValidation[key] : "");
          const id = `student-change-${key}`;
          return <div className="sp-password-field" key={key}>
            <label htmlFor={id}>{label} <span aria-hidden="true">*</span></label>
            <div className="sp-password-input-wrap">
              <input id={id} name={`student-change-${key}`} type={passwordVisible[key] ? "text" : "password"} autoComplete={autoComplete}
                value={String(passwords[key] ?? "")} required disabled={passwordSaving} readOnly={!passwordEditable[key]}
                onFocus={() => setPasswordEditable((current) => ({ ...current, [key]: true }))}
                onChange={(event) => {
                  setPasswords((current) => ({ ...current, [key]: event.target.value }));
                  setPasswordTouched((current) => ({ ...current, [key]: true }));
                  setPasswordServerErrors((current) => ({ ...current, [key]: "" }));
                  setPasswordRequestError("");
                }}
                onBlur={() => setPasswordTouched((current) => ({ ...current, [key]: true }))}
                aria-invalid={Boolean(fieldError)} aria-describedby={`${id}-error${key === "newPassword" && (passwordTouched.newPassword || passwords.newPassword) ? " student-password-requirements" : ""}`}
              />
              <button type="button" className="sp-password-eye" disabled={passwordSaving} aria-label={`${passwordVisible[key] ? "Hide" : "Show"} ${label.toLowerCase()}`} aria-pressed={Boolean(passwordVisible[key])} onClick={() => setPasswordVisible((current) => ({ ...current, [key]: !current[key] }))}>
                {passwordVisible[key] ? <EyeOff size={18}/> : <Eye size={18}/>}
              </button>
            </div>
            <div id={`${id}-error`} className="sp-password-field-error" aria-live="polite">{fieldError}</div>
            {key === "newPassword" && (passwordTouched.newPassword || passwords.newPassword) ? <div id="student-password-requirements" className="sp-password-requirements">
              <ul>{newPasswordRequirements(passwords).map(({ label: requirement, met }) => <li key={requirement} className={met ? "is-met" : ""}><span aria-hidden="true">{met ? "✓" : "○"}</span> {requirement}<span className="sp-visually-hidden">{met ? ": satisfied" : ": required"}</span></li>)}</ul>
              <div className="sp-password-strength">Strength: <strong>{passwordStrength}</strong><meter min="0" max="7" value={passwordScore} aria-label="New password strength"/></div>
            </div> : null}
          </div>;
        })}
        {passwordRequestError ? <div role="alert" className="sp-password-field-error">{passwordRequestError}</div> : null}
        <div className="sp-password-actions">
          <button type="button" className="cms-btn" disabled={passwordSaving} onClick={closePasswordModal}>Cancel</button>
          <button type="submit" className="cms-btn cms-btn-primary" disabled={passwordSaving}>{passwordSaving ? "Changing..." : "Change Password"}</button>
        </div>
      </form>
    </Modal> : null}
    {documentPreview && documentPreview.type === documentType ? <Modal className="sp-doc-modal" title={documentPreview.label} onClose={() => setDocumentPreview(null)}>{documentPreview.image ? <img className="sp-doc-preview-image" src={documentPreview.url} alt={documentPreview.label}/> : <iframe className="sp-doc-preview-frame" title={documentPreview.label} src={documentPreview.url}/>}</Modal> : null}
    {photoMode && !removePhotoOpen ? <Modal className={`sp-photo-modal ${photoMode === "view" ? "is-preview" : ""}`} title={photoFile ? "Crop Profile Photo" : photoMode === "camera" ? "Take Photo" : "Profile Photo"} onClose={closePhotoFlow} closeOnOverlay={!photoBusy} footer={photoMode === "camera" || photoMode === "upload" ? <><button className="cms-btn" disabled={photoBusy} onClick={() => { setPhotoFile(null); setPhotoFlowError(""); setPhotoMode("menu"); }}>Cancel</button>{photoMode === "camera" && photoFile ? <button className="cms-btn" disabled={photoBusy} onClick={() => { setPhotoFile(null); setCandidateFailed(false); setPhotoFlowError(""); }}>Retake</button> : null}{photoMode === "camera" && !photoFile ? <button className="cms-btn cms-btn-primary" disabled={!cameraReady || Boolean(photoFlowError)} onClick={capturePhoto}><Camera size={15}/> Capture</button> : <button className="cms-btn cms-btn-primary" disabled={photoBusy || !photoCandidateUrl || candidateFailed || !cropReady} onClick={uploadPhoto}>{photoBusy ? "Saving..." : "Save Photo"}</button>}</> : photoMode === "view" ? <><button className="cms-btn" onClick={() => photoRef.current?.click()}><FolderOpen size={15}/> Change Photo</button><button className="cms-btn" onClick={() => setPhotoMode("menu")}>Back</button></> : null}>
      {photoMode === "menu" ? <><div className="sp-photo-summary">{photoAvailable ? <img src={photoUrl} alt={profile?.studentName} onError={() => setFailedPhotoUrl(photoUrl)}/> : <span className="sp-photo-initials">{initials}</span>}<h3>{profile?.studentName || "Student"}</h3><p>Roll No: {display(profile?.rollNo, true)} • {display(profile?.sectionName, true)}</p></div><div className="sp-photo-menu"><button disabled={!photoAvailable || photoLoading || photoBusy} onClick={() => setPhotoMode("view")}><Eye size={20}/> View photo</button><button disabled={photoBusy} onClick={() => { setPhotoFlowError(""); setPhotoFile(null); setPhotoMode("camera"); }}><Camera size={20}/> Take photo</button><button disabled={photoBusy} onClick={() => { setPhotoFlowError(""); photoRef.current?.click(); }}><FolderOpen size={20}/> Upload photo</button><div className="sp-photo-menu-divider"/><button className="is-danger" disabled={!profile?.photo || photoBusy} onClick={() => setRemovePhotoOpen(true)}><Trash2 size={20}/> Remove photo</button></div></> : null}
      {photoMode === "upload" && !photoFile ? <p className="sp-photo-message">The local photo is unavailable after refresh. Cancel and choose your photo again.</p> : null}
      {photoMode === "view" ? photoAvailable ? <img className="sp-photo-large-preview" src={photoUrl} alt={`${profile?.studentName || "Student"} profile photo`} onError={() => setFailedPhotoUrl(photoUrl)}/> : <p className="sp-photo-message">The current photo is unavailable.</p> : null}
      {photoMode === "camera" && !photoFile ? <div className="sp-photo-capture"><video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview" onLoadedData={() => setCameraReady(true)}/>{!cameraReady && !photoFlowError ? <p role="status">Starting camera...</p> : null}</div> : null}
      {(photoMode === "upload" || photoMode === "camera") && photoCandidateUrl ? <div className="sp-student-photo-crop">
        <p>Drag to reposition. Use zoom and rotate to fit your photo inside the frame.</p>
        <canvas ref={cropCanvasRef} width={300} height={300} aria-label="Profile photo crop preview. Use arrow keys to reposition." tabIndex={0} onKeyDown={(event) => { const moves = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }; const move = moves[event.key]; if (!move || photoBusy || !cropReady) return; event.preventDefault(); setCrop((current) => clampStudentPhotoCrop(cropImageRef.current, { ...current, x: current.x + move[0], y: current.y + move[1] })); }} onPointerDown={(event) => { if (!cropReady || photoBusy) return; event.currentTarget.setPointerCapture(event.pointerId); cropDragRef.current = { x: event.clientX, y: event.clientY, startX: crop.x, startY: crop.y }; }} onPointerMove={(event) => { const drag = cropDragRef.current; if (!drag || photoBusy) return; const size = event.currentTarget.getBoundingClientRect().width; setCrop((current) => clampStudentPhotoCrop(cropImageRef.current, { ...current, x: drag.startX + (event.clientX - drag.x) / size, y: drag.startY + (event.clientY - drag.y) / size })); }} onPointerUp={() => { cropDragRef.current = null; }} onPointerCancel={() => { cropDragRef.current = null; }} onLostPointerCapture={() => { cropDragRef.current = null; }} />
        {!cropReady && !candidateFailed && <p role="status">Preparing photo...</p>}
        <label>Zoom<input type="range" min="1" max="3" step="0.05" value={crop.zoom} disabled={photoBusy || !cropReady} onChange={(event) => setCrop((current) => clampStudentPhotoCrop(cropImageRef.current, { ...current, zoom: Number(event.target.value) }))} /></label>
        <div className="sp-actions"><button className="cms-btn" disabled={photoBusy || !cropReady} onClick={() => setCrop((current) => ({ ...current, rotation: (current.rotation + 90) % 360, x: 0, y: 0 }))}><RotateCw size={15}/> Rotate</button><button className="cms-btn" disabled={photoBusy || !cropReady} onClick={() => setCrop({ zoom: 1, rotation: 0, x: 0, y: 0 })}>Reset Alignment</button></div>
      </div> : null}
      {photoMode === "upload" ? <p className="sp-photo-message">JPG, JPEG, PNG or WEBP · Maximum 5 MB.<br/>Your photo will be saved when you select Save Photo.</p> : null}
      {photoLoading && photoMode === "menu" ? <p className="sp-photo-message" role="status">Loading photo...</p> : null}
      {photoFlowError || (photoMode === "menu" && photoError) ? <p className="sp-photo-error" role="alert">{photoFlowError || "The current photo could not be loaded. You can upload a replacement."}</p> : null}
    </Modal> : null}
    {removePhotoOpen ? <ConfirmDialog title="Remove profile photo?" message="Are you sure you want to remove your profile photo?" confirmLabel="Remove Photo" loadingLabel="Removing..." danger loading={photoBusy} onCancel={() => { if (!photoBusy) setRemovePhotoOpen(false); }} onConfirm={removePhoto}/> : null}
    {cancelConfirmOpen ? <ConfirmDialog title="Discard profile changes?" message="Your unsaved profile changes and selected documents will be discarded." confirmLabel="Discard Changes" danger onCancel={() => setCancelConfirmOpen(false)} onConfirm={discardEdit}/> : null}
    <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: "", type: "success" })}/>
  </>;
}

// Pan is stored relative to the square viewport so preview and saved crops match.
export function clampStudentPhotoCrop(image, crop) {
  if (!image) return crop;
  const rotated = crop.rotation % 180 !== 0;
  const width = rotated ? image.naturalHeight : image.naturalWidth;
  const height = rotated ? image.naturalWidth : image.naturalHeight;
  const scale = crop.zoom / Math.min(width, height);
  const limitX = Math.max(0, (width * scale - 1) / 2);
  const limitY = Math.max(0, (height * scale - 1) / 2);
  return { ...crop, x: Math.max(-limitX, Math.min(limitX, crop.x)), y: Math.max(-limitY, Math.min(limitY, crop.y)) };
}
function drawStudentPhotoCrop(canvas, image, crop) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Photo editing is unavailable in this browser.');
  const bounded = clampStudentPhotoCrop(image, crop);
  const scale = canvas.width * bounded.zoom / Math.min(image.naturalWidth, image.naturalHeight);
  context.save(); context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.translate(canvas.width * (0.5 + bounded.x), canvas.height * (0.5 + bounded.y));
  context.rotate(bounded.rotation * Math.PI / 180);
  context.drawImage(image, -image.naturalWidth * scale / 2, -image.naturalHeight * scale / 2, image.naturalWidth * scale, image.naturalHeight * scale);
  context.restore();
}
