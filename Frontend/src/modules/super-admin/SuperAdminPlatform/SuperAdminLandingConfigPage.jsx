import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  PlusCircle,
  ChevronDown,
  FileText,
  MessageSquare,
  Image as ImageIcon,
  Sparkles,
  Save,
  CheckCircle2,
  AlertCircle,
  Upload,
  Mail,
  HelpCircle,
  Plus,
  Trash2,
  Layers,
  Eye,
  RefreshCw,
  Sliders,
  Zap,
} from "lucide-react";
import landingPageApi from "@/api/landingPageApi.js";
import "./SuperAdminLandingConfigPage.css";

const CONFIG_TABS = [
  { id: "branding", label: "Header & Branding", icon: Sliders },
  { id: "hero", label: "First Page (Hero Section)", icon: Sparkles },
  { id: "feasibility", label: "Feasibility & Metrics", icon: Zap },
  { id: "modules", label: "Core Operational Modules", icon: Layers },
  { id: "faq", label: "Client FAQ Accordion", icon: HelpCircle },
  { id: "contact", label: "Corporate Sales & Contact", icon: Mail },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_CHARS_REGEX = /^[+\d\s()-]+$/;
const IMAGE_URL_REGEX = /^(https?:\/\/[^\s]+|\/[^\s]+|data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+)$/i;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/svg+xml"]);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const CORE_FIELD_RULES = {
  brandName: { tab: "branding", label: "Platform Brand Name", required: true, min: 2, max: 80 },
  brandBadge: { tab: "branding", label: "Header Brand Badge", required: false, max: 30 },
  brandLogoUrl: { tab: "branding", label: "Brand Logo URL", required: false, max: 500, isImageUrl: true },
  demoButtonText: { tab: "branding", label: "Demo CTA Button Label", required: true, min: 2, max: 40 },
  portalButtonText: { tab: "branding", label: "Portal Login Button Label", required: true, min: 2, max: 30 },

  eyebrow: { tab: "hero", label: "Hero Eyebrow Tagline Badge", required: true, min: 3, max: 150 },
  headline: { tab: "hero", label: "Main Hero Headline", required: true, min: 5, max: 180 },
  subtitle: { tab: "hero", label: "Value Proposition Subtext", required: true, min: 15, max: 600 },
  primaryCtaText: { tab: "hero", label: "Primary Action Button Label", required: true, min: 2, max: 50 },
  bullet1: { tab: "hero", label: "Trust Bullet 1", required: true, min: 3, max: 120 },
  bullet2: { tab: "hero", label: "Trust Bullet 2", required: true, min: 3, max: 120 },
  bullet3: { tab: "hero", label: "Trust Bullet 3", required: true, min: 3, max: 120 },

  timelineMetric: { tab: "feasibility", label: "Deployment Timeline Metric", required: true, min: 2, max: 60 },
  uptimeMetric: { tab: "feasibility", label: "Cloud Availability Uptime", required: true, min: 2, max: 60 },
  hardwareMetric: { tab: "feasibility", label: "Local Hardware Footprint", required: true, min: 2, max: 60 },
  isolationMetric: { tab: "feasibility", label: "Data Isolation Standard", required: true, min: 2, max: 60 },

  module1Title: { tab: "modules", label: "Module 1 Title", required: true, min: 2, max: 80 },
  module1Desc: { tab: "modules", label: "Module 1 Description", required: true, min: 10, max: 300 },
  module2Title: { tab: "modules", label: "Module 2 Title", required: true, min: 2, max: 80 },
  module2Desc: { tab: "modules", label: "Module 2 Description", required: true, min: 10, max: 300 },
  module3Title: { tab: "modules", label: "Module 3 Title", required: true, min: 2, max: 80 },
  module3Desc: { tab: "modules", label: "Module 3 Description", required: true, min: 10, max: 300 },
  module4Title: { tab: "modules", label: "Module 4 Title", required: true, min: 2, max: 80 },
  module4Desc: { tab: "modules", label: "Module 4 Description", required: true, min: 10, max: 300 },
  module5Title: { tab: "modules", label: "Module 5 Title", required: true, min: 2, max: 80 },
  module5Desc: { tab: "modules", label: "Module 5 Description", required: true, min: 10, max: 300 },
  module6Title: { tab: "modules", label: "Module 6 Title", required: true, min: 2, max: 80 },
  module6Desc: { tab: "modules", label: "Module 6 Description", required: true, min: 10, max: 300 },

  contactPhone: { tab: "contact", label: "Executive Sales Helpline", required: true, max: 50, isPhoneList: true },
  contactEmail: { tab: "contact", label: "Official Sales Email", required: true, max: 150, isEmail: true },
  whatsappNumber: { tab: "contact", label: "Direct WhatsApp Number", required: false, max: 20, isSinglePhone: true },
  whatsappMessage: { tab: "contact", label: "WhatsApp Greeting Message", required: false, max: 300 },
  contactAddress: { tab: "contact", label: "Corporate Address", required: true, min: 5, max: 300 },
  officeHours: { tab: "contact", label: "Support & Operational Desk Hours", required: true, min: 4, max: 120 },
};

function validatePhoneNumberSegment(raw) {
  const segment = raw.trim();
  if (!segment || !PHONE_CHARS_REGEX.test(segment)) return false;
  const digits = segment.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

function validateCoreField(name, rawValue, allConfig) {
  const rule = CORE_FIELD_RULES[name];
  if (!rule) return "";
  const val = String(rawValue ?? "").trim();

  if (rule.required && !val) {
    return `${rule.label} is required.`;
  }
  if (!val) {
    return "";
  }
  if (rule.min && val.length < rule.min) {
    return `${rule.label} must be at least ${rule.min} characters.`;
  }
  if (rule.max && val.length > rule.max) {
    return `${rule.label} must not exceed ${rule.max} characters.`;
  }
  if (rule.isEmail && !EMAIL_REGEX.test(val)) {
    return "Enter a valid email address (e.g., sales@cmscentral.com).";
  }
  if (rule.isPhoneList) {
    const parts = val.split(/[/,]/).map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0 || !parts.every(validatePhoneNumberSegment)) {
      return "Enter valid 10–15 digit phone number(s) separated by / if needed.";
    }
  }
  if (rule.isSinglePhone && !validatePhoneNumberSegment(val)) {
    return "Enter a valid 10–15 digit WhatsApp number (e.g., +91 9908364909).";
  }
  if (rule.isImageUrl && !IMAGE_URL_REGEX.test(val)) {
    return "Enter a valid image URL (https://...) or upload a logo image.";
  }
  if (name === "whatsappMessage" && String(allConfig?.whatsappNumber ?? "").trim() && val.length < 5) {
    return "WhatsApp Greeting Message must be at least 5 characters when WhatsApp number is set.";
  }
  return "";
}

function validateEntireConfig(cfg) {
  const errors = {};
  const tabByKey = {};

  Object.keys(CORE_FIELD_RULES).forEach((name) => {
    tabByKey[name] = CORE_FIELD_RULES[name].tab;
    const msg = validateCoreField(name, cfg[name], cfg);
    if (msg) errors[name] = msg;
  });

  if (String(cfg.whatsappNumber ?? "").trim()) {
    const msg = String(cfg.whatsappMessage ?? "").trim();
    if (!msg) {
      errors.whatsappMessage = "WhatsApp Greeting Message is required when a WhatsApp number is configured.";
      tabByKey.whatsappMessage = "contact";
    } else if (msg.length < 5) {
      errors.whatsappMessage = "WhatsApp Greeting Message must be at least 5 characters.";
      tabByKey.whatsappMessage = "contact";
    }
  }

  (cfg.faqs || []).forEach((faq, idx) => {
    const qKey = `faq_${idx}_question`;
    const aKey = `faq_${idx}_answer`;
    tabByKey[qKey] = "faq";
    tabByKey[aKey] = "faq";
    const q = String(faq?.question ?? "").trim();
    const a = String(faq?.answer ?? "").trim();

    if (!q) errors[qKey] = `FAQ #${idx + 1} question is required.`;
    else if (q.length < 5) errors[qKey] = `FAQ #${idx + 1} question must be at least 5 characters.`;
    else if (q.length > 250) errors[qKey] = `FAQ #${idx + 1} question must not exceed 250 characters.`;

    if (!a) errors[aKey] = `FAQ #${idx + 1} answer is required.`;
    else if (a.length < 10) errors[aKey] = `FAQ #${idx + 1} answer must be at least 10 characters.`;
    else if (a.length > 1200) errors[aKey] = `FAQ #${idx + 1} answer must not exceed 1200 characters.`;
  });

  CONFIG_TABS.forEach(({ id: sectionId }) => {
    const sectionItems = cfg.customItems?.[sectionId] || [];
    sectionItems.forEach((item, idx) => {
      const labelKey = `custom_${sectionId}_${idx}_label`;
      const valKey = `custom_${sectionId}_${idx}_value`;
      tabByKey[labelKey] = sectionId;
      tabByKey[valKey] = sectionId;
      const lbl = String(item?.label ?? "").trim();
      const val = String(item?.value ?? "").trim();

      if (!lbl) errors[labelKey] = "Title / Label is required.";
      else if (lbl.length < 2) errors[labelKey] = "Title / Label must be at least 2 characters.";
      else if (lbl.length > 100) errors[labelKey] = "Title / Label must not exceed 100 characters.";

      if (item?.type === "image") {
        if (!val) errors[valKey] = "Provide a valid photo URL or upload an image.";
        else if (val.length > 500) errors[valKey] = "Photo URL must not exceed 500 characters.";
        else if (!IMAGE_URL_REGEX.test(val)) errors[valKey] = "Enter a valid image URL (https://...) or upload a photo.";
      } else if (item?.type === "message") {
        if (!val) errors[valKey] = "Description / Message Content is required.";
        else if (val.length < 5) errors[valKey] = "Description must be at least 5 characters.";
        else if (val.length > 1000) errors[valKey] = "Description must not exceed 1000 characters.";
      } else {
        if (!val) errors[valKey] = "Field Value / Content is required.";
        else if (val.length > 250) errors[valKey] = "Field Value must not exceed 250 characters.";
      }
    });
  });

  return { errors, tabByKey };
}

const DEFAULT_FAQS = [
  {
    id: "1",
    question: "Can we import our existing student rosters and pending fee dues from Excel without losing data?",
    answer: "Yes, 100%. Our dedicated deployment team handles white-glove Excel/CSV migration. All historical student profiles, pending fee balances, and academic streams (MPC, BiPC, CEC, MEC, HEC) are imported within 48 to 72 hours with zero class disruption.",
  },
  {
    id: "2",
    question: "Will CMS Central integrate with our existing fingerprint and RFID biometric turnstiles?",
    answer: "Yes. CMS Central comes with pre-built hardware connectors for standard TCP/IP and cloud-enabled biometric machines (ESSL, Realtime, ZKTeco, and RFID scanners). There is no need to discard your existing hardware investment.",
  },
  {
    id: "3",
    question: "Does the system support Intermediate State Board grading and marks memorandums?",
    answer: "Yes. The examination engine is pre-configured with intermediate first-year and second-year grading rules, practical exam marks moderation, QR-coded hall tickets, and one-click printable official marks memorandums.",
  },
  {
    id: "4",
    question: "How quickly are parent SMS notifications delivered when students arrive or depart?",
    answer: "Alerts are triggered sub-second (typically within 3 seconds) through high-priority transactional SMS gateways and WhatsApp notifications as soon as the student taps their RFID card or fingerprint.",
  },
  {
    id: "5",
    question: "Can we manage multiple college campuses from one master dashboard?",
    answer: "Yes. For multi-branch educational trusts, CMS Central provides an executive console to monitor fee collection velocity, attendance percentages, and admissions across all campuses in real-time.",
  },
];


function CustomSectionManager({
  sectionId,
  sectionTitle,
  items = [],
  onAdd,
  onUpdate,
  onRemove,
  onUploadImage,
  fieldErrors = {},
  touchedFields = {},
  submitAttempted = false,
  onFieldBlur,
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    if (dropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [dropdownOpen]);

  return (
    <div className="sa-custom-elements-section">
      <div className="sa-custom-section-header">
        <div className="sa-custom-title-block">
          <div className="sa-custom-title-row">
            <PlusCircle size={18} className="sa-icon-accent" />
            <h3>Custom Dynamic Content &amp; Media ({sectionTitle})</h3>
          </div>
          <p>Add custom text fields, rich descriptions/announcements, or photos to this page section.</p>
        </div>

        {/* Dropdown Add Button */}
        <div className="sa-custom-add-dropdown-wrap" ref={dropdownRef}>
          <button
            type="button"
            className="sa-btn is-primary sa-custom-add-trigger"
            onClick={() => setDropdownOpen((prev) => !prev)}
            aria-expanded={dropdownOpen}
          >
            <Plus size={16} />
            <span>Add</span>
            <ChevronDown size={14} className={dropdownOpen ? "sa-chevron-up" : ""} />
          </button>

          {dropdownOpen && (
            <div className="sa-custom-dropdown-menu">
              <button
                type="button"
                className="sa-dropdown-item"
                onClick={() => {
                  onAdd("field");
                  setDropdownOpen(false);
                }}
              >
                <FileText size={16} className="sa-dropdown-icon is-field" />
                <div className="sa-dropdown-text">
                  <strong>Add Custom Field</strong>
                  <small>Key-value pair (e.g. Affiliation, Recognition, Timings)</small>
                </div>
              </button>

              <button
                type="button"
                className="sa-dropdown-item"
                onClick={() => {
                  onAdd("message");
                  setDropdownOpen(false);
                }}
              >
                <MessageSquare size={16} className="sa-dropdown-icon is-message" />
                <div className="sa-dropdown-text">
                  <strong>Add Custom Message / Description</strong>
                  <small>Detailed multiline notes, announcements, or disclaimers</small>
                </div>
              </button>

              <button
                type="button"
                className="sa-dropdown-item"
                onClick={() => {
                  onAdd("image");
                  setDropdownOpen(false);
                }}
              >
                <ImageIcon size={16} className="sa-dropdown-icon is-image" />
                <div className="sa-dropdown-text">
                  <strong>Add Custom Photo / Image</strong>
                  <small>Upload photo or provide image URL with live preview</small>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Items List */}
      <div className="sa-custom-items-list">
        {items.length === 0 ? (
          <div className="sa-custom-empty-state">
            <p>No custom fields, messages, or photos added to this section yet. Click the <strong>&ldquo;Add&rdquo;</strong> button above to customize.</p>
          </div>
        ) : (
          items.map((item, idx) => (
            <div key={item.id || idx} className="sa-custom-card">
              <div className="sa-custom-card-header">
                <div className="sa-custom-card-type">
                  {item.type === "field" && (
                    <span className="sa-custom-pill is-field">
                      <FileText size={13} /> Custom Field #{idx + 1}
                    </span>
                  )}
                  {item.type === "message" && (
                    <span className="sa-custom-pill is-message">
                      <MessageSquare size={13} /> Custom Message #{idx + 1}
                    </span>
                  )}
                  {item.type === "image" && (
                    <span className="sa-custom-pill is-image">
                      <ImageIcon size={13} /> Custom Photo #{idx + 1}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="sa-custom-delete-btn"
                  onClick={() => onRemove(idx)}
                  title="Remove this custom item"
                >
                  <Trash2 size={14} /> Remove
                </button>
              </div>

              <div className="sa-custom-card-body">
                {(() => {
                  const labelKey = `custom_${sectionId}_${idx}_label`;
                  const valueKey = `custom_${sectionId}_${idx}_value`;
                  const labelError = (submitAttempted || touchedFields[labelKey]) ? fieldErrors[labelKey] : "";
                  const valueError = (submitAttempted || touchedFields[valueKey]) ? fieldErrors[valueKey] : "";
                  return (
                    <>
                      <div className="sa-form-group">
                        <label htmlFor={`field-${labelKey}`}>Title / Label *</label>
                        <input
                          id={`field-${labelKey}`}
                          type="text"
                          value={item.label || ""}
                          onChange={(e) => onUpdate(idx, "label", e.target.value)}
                          onBlur={() => onFieldBlur?.(labelKey)}
                          aria-invalid={Boolean(labelError)}
                          aria-describedby={labelError ? `err-${labelKey}` : undefined}
                          placeholder={
                            item.type === "field"
                              ? "e.g. Board Affiliation Code"
                              : item.type === "message"
                              ? "e.g. Special Principal's Message or Announcement"
                              : "e.g. Campus Building or Laboratory Photo"
                          }
                        />
                        {labelError && (
                          <span id={`err-${labelKey}`} className="sa-field-error">
                            {labelError}
                          </span>
                        )}
                      </div>

                      {item.type === "field" && (
                        <div className="sa-form-group" style={{ marginTop: "10px" }}>
                          <label htmlFor={`field-${valueKey}`}>Field Value / Content *</label>
                          <input
                            id={`field-${valueKey}`}
                            type="text"
                            value={item.value || ""}
                            onChange={(e) => onUpdate(idx, "value", e.target.value)}
                            onBlur={() => onFieldBlur?.(valueKey)}
                            aria-invalid={Boolean(valueError)}
                            aria-describedby={valueError ? `err-${valueKey}` : undefined}
                            placeholder="e.g. BIE-TS-HYD-2024"
                          />
                          {valueError && (
                            <span id={`err-${valueKey}`} className="sa-field-error">
                              {valueError}
                            </span>
                          )}
                        </div>
                      )}

                      {item.type === "message" && (
                        <div className="sa-form-group" style={{ marginTop: "10px" }}>
                          <label htmlFor={`field-${valueKey}`}>Description / Message Content *</label>
                          <textarea
                            id={`field-${valueKey}`}
                            rows={3}
                            value={item.value || ""}
                            onChange={(e) => onUpdate(idx, "value", e.target.value)}
                            onBlur={() => onFieldBlur?.(valueKey)}
                            aria-invalid={Boolean(valueError)}
                            aria-describedby={valueError ? `err-${valueKey}` : undefined}
                            placeholder="Write your custom note or description here..."
                          />
                          {valueError && (
                            <span id={`err-${valueKey}`} className="sa-field-error">
                              {valueError}
                            </span>
                          )}
                        </div>
                      )}

                      {item.type === "image" && (
                        <div className="sa-custom-image-manager" style={{ marginTop: "10px" }}>
                          <label htmlFor={`field-${valueKey}`}>Photo Source (Upload or URL) *</label>
                          <div className="sa-upload-row">
                            <input
                              id={`field-${valueKey}`}
                              type="text"
                              value={item.value || ""}
                              onChange={(e) => onUpdate(idx, "value", e.target.value)}
                              onBlur={() => onFieldBlur?.(valueKey)}
                              aria-invalid={Boolean(valueError)}
                              aria-describedby={valueError ? `err-${valueKey}` : undefined}
                              placeholder="https://example.com/photo.jpg (or upload below)"
                            />
                            <label className="sa-upload-btn">
                              <Upload size={14} /> Upload Photo
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                onChange={(e) => onUploadImage(e, idx)}
                                style={{ display: "none" }}
                              />
                            </label>
                          </div>
                          {valueError && (
                            <span id={`err-${valueKey}`} className="sa-field-error">
                              {valueError}
                            </span>
                          )}

                          {item.value && (
                            <div className="sa-custom-img-preview-box">
                              <img
                                src={item.value}
                                alt={item.label || "Custom upload preview"}
                                className="sa-custom-img-preview"
                                onError={(e) => {
                                  e.target.style.display = "none";
                                }}
                              />
                              <span className="sa-preview-hint">Live Photo Preview</span>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function SuperAdminLandingConfigPage() {
  const [activeTab, setActiveTab] = useState("branding");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [toastPaused, setToastPaused] = useState(false);
  const [touchedFields, setTouchedFields] = useState({});
  const [submitAttempted, setSubmitAttempted] = useState(false);

  // Comprehensive SaaS Platform Marketing Configuration State
  const [config, setConfig] = useState({
    // Tab 1: Header & Platform Branding
    brandName: "CMS Central",
    brandBadge: "Cloud ERP",
    brandLogoUrl: "",
    portalButtonText: "Login",
    demoButtonText: "Contact & Request Demo",

    // Tab 2: First Page (Hero Section)
    eyebrow: "Next-Gen Intermediate College Management Cloud ERP",
    headline: "The Complete College Management Software for Intermediate Colleges",
    subtitle:
      "Run your entire intermediate college smoothly without paperwork or administrative confusion. CMS Central unifies student admissions, biometric attendance with instant parent SMS alerts, cashless UPI fee collections, and state board examination grading into one secure, intuitive cloud system.",
    primaryCtaText: "Explore Application Features",
    bullet1: "Instant 3-Sec Parent SMS Alerts",
    bullet2: "100% Cashless Fee Collections",
    bullet3: "Pre-Built for Intermediate Streams (MPC, BiPC, CEC, MEC, HEC)",

    // Tab 3: Feasibility & Deployment Metrics
    timelineMetric: "7 Days Turnkey",
    uptimeMetric: "99.9% Cloud SLA",
    hardwareMetric: "0 Local Servers",
    isolationMetric: "100% Isolated Data",

    // Tab 4: 6 Core Operational Modules (Fully Editable - No Mock Data)
    module1Title: "Admissions & Student SIS",
    module1Desc: "Digital inquiries, verified admissions, roll number allocation, and permanent marksheet digital archives.",
    module2Title: "Biometric Attendance",
    module2Desc: "Turnstile & RFID hardware sync with sub-second automated guardian SMS departure/arrival notifications.",
    module3Title: "Exams & Gradebook",
    module3Desc: "Board-compliant hall tickets, marks moderation, and one-click printable official marks memorandums.",
    module4Title: "Dynamic Fee Engine & UPI",
    module4Desc: "Zero cash leakage, dynamic UPI QR generation, instant digital receipts, and real-time bank ledger reconciliation.",
    module5Title: "Timetable & Scheduling",
    module5Desc: "Conflict-free intermediate class timetable grid generation and instant one-click faculty substitution routing.",
    module6Title: "Multi-Campus Command",
    module6Desc: "Consolidated executive supervision console for multi-branch intermediate educational trusts.",

        // Dynamic Custom Elements & Media (Photos, Fields, Messages)
    customItems: {
      branding: [],
      hero: [],
      feasibility: [],
      modules: [],
      faq: [],
      contact: [],
    },

    // Tab 5: Dynamic Client FAQ Accordion (Full Add/Edit/Delete Feasibility)
    faqs: DEFAULT_FAQS,

    // Tab 6: Corporate Sales & Contact Routing
    contactEmail: "sales@cmscentral.com",
    contactPhone: "+91 9908364909 / +91 9398649798",
    whatsappNumber: "+91 9908364909",
    whatsappMessage: "Hello, I am interested in scheduling a 1-on-1 demo of CMS Central for our Intermediate College.",
    contactAddress: "Educational Tech District, Hyderabad / Vijayawada",
    officeHours: "Monday – Saturday: 9:00 AM – 6:00 PM IST",
  });

  useEffect(() => {
    if (!toast || toastPaused) return undefined;
    const duration = toast.type === "error" ? 4500 : 3000;
    const timer = window.setTimeout(() => setToast(null), duration);
    return () => window.clearTimeout(timer);
  }, [toast, toastPaused]);

  const validation = useMemo(() => validateEntireConfig(config), [config]);
  const tabErrorCounts = useMemo(() => {
    const counts = {};
    Object.keys(validation.errors).forEach((key) => {
      const tab = validation.tabByKey[key];
      if (!tab) return;
      if (submitAttempted || touchedFields[key]) {
        counts[tab] = (counts[tab] || 0) + 1;
      }
    });
    return counts;
  }, [validation, submitAttempted, touchedFields]);

  useEffect(() => {
    async function fetchConfig() {
      setLoading(true);
      try {
        const data = await landingPageApi.getConfig(1);
        if (data) {
          let parsedHeaderBrand = {};
          if (data.headerBrandJson || data.HeaderBrandJson) {
            try {
              parsedHeaderBrand = JSON.parse(data.headerBrandJson || data.HeaderBrandJson);
            } catch {
              // Ignore parse errors
            }
          }

          const hasSaasBrandConfig = Boolean(parsedHeaderBrand && typeof parsedHeaderBrand === "object" && Object.keys(parsedHeaderBrand).length > 0);
          if (!hasSaasBrandConfig) {
            return;
          }

          setConfig((prev) => {
            const rawPortalText = parsedHeaderBrand.portalButtonText?.trim();
            const normalizedPortalText =
              !rawPortalText || /find\s*my\s*campus/i.test(rawPortalText) ? "Login" : rawPortalText;

            return {
              ...prev,
              brandName: parsedHeaderBrand.brandName || data.collegeName || prev.brandName,
              brandBadge: parsedHeaderBrand.brandBadge ?? prev.brandBadge,
              brandLogoUrl: parsedHeaderBrand.brandLogoUrl ?? data.headerLogo ?? prev.brandLogoUrl,
              portalButtonText: normalizedPortalText,
              demoButtonText: parsedHeaderBrand.demoButtonText || prev.demoButtonText,

              eyebrow: parsedHeaderBrand.hero?.badge || data.landingBadge || prev.eyebrow,
              headline: parsedHeaderBrand.hero?.headline || data.landingHeadline || prev.headline,
              subtitle: parsedHeaderBrand.hero?.subtext || data.landingDescription || prev.subtitle,
              primaryCtaText: parsedHeaderBrand.hero?.ctaText || prev.primaryCtaText,
              bullet1: parsedHeaderBrand.hero?.trustBullets?.[0] || prev.bullet1,
              bullet2: parsedHeaderBrand.hero?.trustBullets?.[1] || prev.bullet2,
              bullet3: parsedHeaderBrand.hero?.trustBullets?.[2] || prev.bullet3,

              timelineMetric: parsedHeaderBrand.feasibility?.timeline || prev.timelineMetric,
              uptimeMetric: parsedHeaderBrand.feasibility?.uptime || prev.uptimeMetric,
              hardwareMetric: parsedHeaderBrand.feasibility?.hardware || prev.hardwareMetric,
              isolationMetric: parsedHeaderBrand.feasibility?.isolation || prev.isolationMetric,

              module1Title: parsedHeaderBrand.modules?.module1Title || prev.module1Title,
              module1Desc: parsedHeaderBrand.modules?.module1Desc || prev.module1Desc,
              module2Title: parsedHeaderBrand.modules?.module2Title || prev.module2Title,
              module2Desc: parsedHeaderBrand.modules?.module2Desc || prev.module2Desc,
              module3Title: parsedHeaderBrand.modules?.module3Title || prev.module3Title,
              module3Desc: parsedHeaderBrand.modules?.module3Desc || prev.module3Desc,
              module4Title: parsedHeaderBrand.modules?.module4Title || prev.module4Title,
              module4Desc: parsedHeaderBrand.modules?.module4Desc || prev.module4Desc,
              module5Title: parsedHeaderBrand.modules?.module5Title || prev.module5Title,
              module5Desc: parsedHeaderBrand.modules?.module5Desc || prev.module5Desc,
              module6Title: parsedHeaderBrand.modules?.module6Title || prev.module6Title,
              module6Desc: parsedHeaderBrand.modules?.module6Desc || prev.module6Desc,

              customItems: {
                branding: parsedHeaderBrand.customItems?.branding || [],
                hero: parsedHeaderBrand.customItems?.hero || [],
                feasibility: parsedHeaderBrand.customItems?.feasibility || [],
                modules: parsedHeaderBrand.customItems?.modules || [],
                faq: parsedHeaderBrand.customItems?.faq || [],
                contact: parsedHeaderBrand.customItems?.contact || [],
              },

              faqs: Array.isArray(parsedHeaderBrand.faqs) && parsedHeaderBrand.faqs.length > 0 ? parsedHeaderBrand.faqs : prev.faqs,

              contactEmail: data.contactEmail || parsedHeaderBrand.contact?.email || prev.contactEmail,
              contactPhone: data.contactPhone || parsedHeaderBrand.contact?.helpline || prev.contactPhone,
              whatsappNumber: parsedHeaderBrand.contact?.whatsappNumber ?? prev.whatsappNumber,
              whatsappMessage: parsedHeaderBrand.contact?.whatsappMessage ?? prev.whatsappMessage,
              contactAddress: data.contactAddress || parsedHeaderBrand.contact?.address || prev.contactAddress,
              officeHours: data.officeHours || parsedHeaderBrand.contact?.hours || prev.officeHours,
            };
          });
        }
      } catch (err) {
        console.warn("Could not load existing config, using live defaults:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchConfig();
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setConfig((prev) => ({ ...prev, [name]: value }));
  };

  const handleFieldBlur = (name) => {
    setTouchedFields((prev) => (prev[name] ? prev : { ...prev, [name]: true }));
  };

  const getFieldError = (name) => ((submitAttempted || touchedFields[name]) ? validation.errors[name] || "" : "");

  const getInputAriaProps = (name, hintId = null) => {
    const errorMsg = getFieldError(name);
    const ids = [hintId, errorMsg ? `err-${name}` : null].filter(Boolean);
    return {
      id: `field-${name}`,
      onBlur: () => handleFieldBlur(name),
      "aria-invalid": errorMsg ? "true" : "false",
      ...(ids.length > 0 ? { "aria-describedby": ids.join(" ") } : {}),
    };
  };

  const renderFieldError = (name) => {
    const errorMsg = getFieldError(name);
    if (!errorMsg) return null;
    return (
      <span id={`err-${name}`} className="sa-field-error">
        {errorMsg}
      </span>
    );
  };

  const handleFaqChange = (index, field, value) => {
    setConfig((prev) => {
      const nextFaqs = [...prev.faqs];
      nextFaqs[index] = { ...nextFaqs[index], [field]: value };
      return { ...prev, faqs: nextFaqs };
    });
  };

  const handleAddFaq = () => {
    setConfig((prev) => ({
      ...prev,
      faqs: [
        ...prev.faqs,
        {
          id: Date.now().toString(),
          question: "",
          answer: "",
        },
      ],
    }));
  };

  const handleRemoveFaq = (index) => {
    setConfig((prev) => {
      const nextFaqs = prev.faqs.filter((_, idx) => idx !== index);
      return { ...prev, faqs: nextFaqs };
    });
  };

  
  const handleAddCustomItem = (sectionId, type) => {
    setConfig((prev) => {
      const existing = prev.customItems?.[sectionId] || [];
      const newItem = {
        id: Date.now().toString(),
        type, // 'field' | 'message' | 'image'
        label: "",
        value: "",
      };
      return {
        ...prev,
        customItems: {
          ...prev.customItems,
          [sectionId]: [...existing, newItem],
        },
      };
    });
  };

  const handleUpdateCustomItem = (sectionId, index, key, value) => {
    setConfig((prev) => {
      const existing = [...(prev.customItems?.[sectionId] || [])];
      if (!existing[index]) return prev;
      existing[index] = { ...existing[index], [key]: value };
      return {
        ...prev,
        customItems: {
          ...prev.customItems,
          [sectionId]: existing,
        },
      };
    });
  };

  const handleRemoveCustomItem = (sectionId, index) => {
    setConfig((prev) => {
      const existing = (prev.customItems?.[sectionId] || []).filter((_, idx) => idx !== index);
      return {
        ...prev,
        customItems: {
          ...prev.customItems,
          [sectionId]: existing,
        },
      };
    });
  };

  const validateImageFile = (file) => {
    if (!file) return "Please select an image file.";
    if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
      return "Allowed image formats are PNG, JPG, WebP, and SVG.";
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return "Image file size must be 2 MB or less.";
    }
    return "";
  };

  const handleUploadCustomImage = async (e, sectionId, index) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const fileError = validateImageFile(file);
    if (fileError) {
      setToast({ type: "error", message: fileError });
      return;
    }
    try {
      const url = await landingPageApi.uploadImage(file, `custom_${sectionId}`, 1);
      if (url) {
        handleUpdateCustomItem(sectionId, index, "value", url);
        setToast({ type: "success", message: "Custom photo uploaded successfully!" });
      }
    } catch (err) {
      setToast({ type: "error", message: `Failed to upload photo: ${err.message}` });
    }
  };

  const handleImageUpload = async (e, slot) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const fileError = validateImageFile(file);
    if (fileError) {
      setToast({ type: "error", message: fileError });
      return;
    }

    try {
      const url = await landingPageApi.uploadImage(file, slot, 1);
      if (url) {
        setConfig((prev) => ({
          ...prev,
          brandLogoUrl: url,
        }));
        setToast({ type: "success", message: "Platform logo uploaded successfully!" });
      }
    } catch (err) {
      setToast({ type: "error", message: `Failed to upload image: ${err.message}` });
    }
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    setSubmitAttempted(true);

    const { errors, tabByKey } = validateEntireConfig(config);
    const errorKeys = Object.keys(errors);
    if (errorKeys.length > 0) {
      const firstKey = errorKeys[0];
      const firstTab = tabByKey[firstKey] || activeTab;
      setActiveTab(firstTab);
      setToast({
        type: "error",
        message: `Please fix ${errorKeys.length} validation ${errorKeys.length === 1 ? "issue" : "issues"} before saving.`,
      });
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          document.getElementById(`field-${firstKey}`)?.focus();
        });
      });
      return;
    }

    setSaving(true);
    setToast(null);

    try {
      const fullPlatformConfig = {
        brandName: config.brandName.trim() || "CMS Central",
        brandBadge: config.brandBadge.trim(),
        brandLogoUrl: config.brandLogoUrl.trim(),
        portalButtonText: config.portalButtonText.trim() || "Login",
        demoButtonText: config.demoButtonText.trim() || "Contact & Request Demo",
        hero: {
          badge: config.eyebrow.trim(),
          headline: config.headline.trim(),
          subtext: config.subtitle.trim(),
          ctaText: config.primaryCtaText.trim(),
          trustBullets: [
            config.bullet1.trim(),
            config.bullet2.trim(),
            config.bullet3.trim(),
          ],
        },
        feasibility: {
          timeline: config.timelineMetric.trim(),
          uptime: config.uptimeMetric.trim(),
          hardware: config.hardwareMetric.trim(),
          isolation: config.isolationMetric.trim(),
        },
        modules: {
          module1Title: config.module1Title.trim(),
          module1Desc: config.module1Desc.trim(),
          module2Title: config.module2Title.trim(),
          module2Desc: config.module2Desc.trim(),
          module3Title: config.module3Title.trim(),
          module3Desc: config.module3Desc.trim(),
          module4Title: config.module4Title.trim(),
          module4Desc: config.module4Desc.trim(),
          module5Title: config.module5Title.trim(),
          module5Desc: config.module5Desc.trim(),
          module6Title: config.module6Title.trim(),
          module6Desc: config.module6Desc.trim(),
        },
        customItems: config.customItems || {},
        faqs: config.faqs.map((f) => ({
          ...f,
          question: f.question.trim(),
          answer: f.answer.trim(),
        })),
        contact: {
          helpline: config.contactPhone.trim(),
          email: config.contactEmail.trim(),
          whatsappNumber: config.whatsappNumber.trim(),
          whatsappMessage: config.whatsappMessage.trim(),
          address: config.contactAddress.trim(),
          hours: config.officeHours.trim(),
        },
      };

      const payload = {
        campusId: 1,
        collegeName: config.brandName.trim(),
        landingBadge: config.eyebrow.trim(),
        landingHeadline: config.headline.trim(),
        landingDescription: config.subtitle.trim(),
        footerDescription: `The Next-Generation Intermediate College Operating System. Powering academic excellence and synchronized operations.`,
        headerLogo: config.brandLogoUrl.trim(),
        contactEmail: config.contactEmail.trim(),
        contactPhone: config.contactPhone.trim(),
        contactAddress: config.contactAddress.trim(),
        officeHours: config.officeHours.trim(),
        headerBrandJson: JSON.stringify(fullPlatformConfig),
      };

      await landingPageApi.saveConfig(payload);
      setToast({
        type: "success",
        message: "Landing Page Configuration saved and published to the live landing page.",
      });
    } catch (err) {
      setToast({
        type: "error",
        message: err?.response?.data?.message || err.message || "Failed to save configuration.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sa-landing-config-container">
      {/* Page Title & Header Actions */}
      <header className="sa-config-header">
        <div>

          <h1>Landing Page Configuration &amp; Customization</h1>
          <p>
            Easily configure and customize every section of the public-facing SaaS landing page for <strong>CMS Central</strong>.
            Clients and colleges will see this branding when viewing the product demo portal.
          </p>
        </div>
        <div className="sa-config-header-actions">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="sa-btn is-outline"
          >
            <Eye size={16} /> Preview Live Landing Page
          </a>
          <button
            type="button"
            className="sa-btn is-primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? <RefreshCw className="animate-spin" size={16} /> : <Save size={16} />}
            {saving ? "Saving Changes..." : "Save Configuration"}
          </button>
        </div>
      </header>

      {/* Notifications Toast */}
      {toast && (
        <div
          className={`sa-toast sa-toast-${toast.type}`}
          role={toast.type === "error" ? "alert" : "status"}
          aria-live={toast.type === "error" ? "assertive" : "polite"}
          onMouseEnter={() => setToastPaused(true)}
          onMouseLeave={() => setToastPaused(false)}
          onFocus={() => setToastPaused(true)}
          onBlur={() => setToastPaused(false)}
        >
          {toast.type === "success" ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">&times;</button>
        </div>
      )}

      {/* Structured Section Navigation Tabs */}
      <div className="sa-config-tabs-wrapper">
        <div className="sa-config-tabs-nav" role="tablist" aria-label="Landing Page Configuration Sections">
          {CONFIG_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const errCount = tabErrorCounts[tab.id] || 0;
            return (
              <button
                key={tab.id}
                type="button"
                className={`sa-config-tab-btn ${isActive ? "is-active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
                role="tab"
                aria-selected={isActive}
              >
                <Icon size={16} className="sa-tab-icon" />
                <span className="sa-tab-label">{tab.label}</span>
                {errCount > 0 && <span className="sa-tab-error-badge">{errCount}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="sa-loading-box">
          <RefreshCw className="animate-spin" size={24} />
          <span>Loading platform configuration...</span>
        </div>
      ) : (
        <form onSubmit={handleSave} className="sa-config-form" noValidate>
          {/* TAB 1: Header & Platform Branding */}
          {activeTab === "branding" && (
            <>
            <div className="sa-card">
              <div className="sa-card-header">
                <Sliders size={20} className="sa-icon-accent" />
                <div>
                  <h2>Header Identity &amp; Platform Branding</h2>
                  <small>Configure the top sticky header brand name, logo, and action buttons.</small>
                </div>
              </div>

              <div className="sa-form-grid">
                <div className="sa-form-group">
                  <label htmlFor="field-brandName">Platform Brand Name *</label>
                  <input
                    type="text"
                    name="brandName"
                    value={config.brandName}
                    onChange={handleChange}
                    placeholder="CMS Central"
                    required
                    {...getInputAriaProps("brandName", "hint-brandName")}
                  />
                  {renderFieldError("brandName")}
                  <small id="hint-brandName" className="form-hint">Displayed on the left side of the sticky header and footer.</small>
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-brandBadge">Header Brand Badge / Tagline</label>
                  <input
                    type="text"
                    name="brandBadge"
                    value={config.brandBadge}
                    onChange={handleChange}
                    placeholder="Cloud ERP"
                    {...getInputAriaProps("brandBadge", "hint-brandBadge")}
                  />
                  {renderFieldError("brandBadge")}
                  <small id="hint-brandBadge" className="form-hint">Subtle pill badge next to the platform name.</small>
                </div>

                <div className="sa-form-group full-width">
                  <label htmlFor="field-brandLogoUrl">Brand Logo Image</label>
                  <div className="sa-upload-row">
                    <input
                      type="text"
                      name="brandLogoUrl"
                      value={config.brandLogoUrl}
                      onChange={handleChange}
                      placeholder="https://example.com/logo.png (or upload below)"
                      {...getInputAriaProps("brandLogoUrl")}
                    />
                    <label className="sa-upload-btn">
                      <Upload size={16} /> Upload Logo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={(e) => handleImageUpload(e, "logo")}
                        style={{ display: "none" }}
                      />
                    </label>
                  </div>
                  {renderFieldError("brandLogoUrl")}
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-demoButtonText">Special Demo CTA Button Label *</label>
                  <input
                    type="text"
                    name="demoButtonText"
                    value={config.demoButtonText}
                    onChange={handleChange}
                    placeholder="Contact & Request Demo"
                    required
                    {...getInputAriaProps("demoButtonText", "hint-demoButtonText")}
                  />
                  {renderFieldError("demoButtonText")}
                  <small id="hint-demoButtonText" className="form-hint">The standout action button in the sticky header.</small>
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-portalButtonText">Portal Login Button Label *</label>
                  <input
                    type="text"
                    name="portalButtonText"
                    value={config.portalButtonText}
                    onChange={handleChange}
                    placeholder="Login"
                    required
                    {...getInputAriaProps("portalButtonText", "hint-portalButtonText")}
                  />
                  {renderFieldError("portalButtonText")}
                  <small id="hint-portalButtonText" className="form-hint">Button in the header and footer that navigates directly to the Login page.</small>
                </div>
              </div>
            </div>
            <CustomSectionManager
              sectionId="branding"
              sectionTitle="Header & Branding"
              items={config.customItems?.branding || []}
              onAdd={(type) => handleAddCustomItem("branding", type)}
              onUpdate={(index, key, val) => handleUpdateCustomItem("branding", index, key, val)}
              onRemove={(index) => handleRemoveCustomItem("branding", index)}
              onUploadImage={(e, index) => handleUploadCustomImage(e, "branding", index)}
              fieldErrors={validation.errors}
              touchedFields={touchedFields}
              submitAttempted={submitAttempted}
              onFieldBlur={handleFieldBlur}
            />
            </>
          )}

          {/* TAB 2: First Page (Hero Section) */}
          {activeTab === "hero" && (
            <>
            <div className="sa-card">
              <div className="sa-card-header">
                <Sparkles size={20} className="sa-icon-accent" />
                <div>
                  <h2>First Page: Hero Section Value Proposition</h2>
                  <small>Headlines and value proposition visible above the fold for Intermediate Colleges.</small>
                </div>
              </div>

              <div className="sa-form-grid">
                <div className="sa-form-group full-width">
                  <label htmlFor="field-eyebrow">Hero Eyebrow Tagline Badge *</label>
                  <input
                    type="text"
                    name="eyebrow"
                    value={config.eyebrow}
                    onChange={handleChange}
                    placeholder="Next-Gen Intermediate College Management Cloud ERP"
                    required
                    {...getInputAriaProps("eyebrow")}
                  />
                  {renderFieldError("eyebrow")}
                </div>

                <div className="sa-form-group full-width">
                  <label htmlFor="field-headline">Main Hero Headline *</label>
                  <input
                    type="text"
                    name="headline"
                    value={config.headline}
                    onChange={handleChange}
                    placeholder="The Complete College Management Software for Intermediate Colleges"
                    required
                    {...getInputAriaProps("headline", "hint-headline")}
                  />
                  {renderFieldError("headline")}
                  <small id="hint-headline" className="form-hint">Displayed in a single, high-clarity solid color (no two-tone text).</small>
                </div>

                <div className="sa-form-group full-width">
                  <label htmlFor="field-subtitle">Value Proposition Subtext *</label>
                  <textarea
                    name="subtitle"
                    rows={3}
                    value={config.subtitle}
                    onChange={handleChange}
                    placeholder="Run your entire intermediate college smoothly without paperwork..."
                    required
                    {...getInputAriaProps("subtitle")}
                  />
                  {renderFieldError("subtitle")}
                </div>

                <div className="sa-form-group full-width">
                  <label htmlFor="field-primaryCtaText">Primary Action Button Label *</label>
                  <input
                    type="text"
                    name="primaryCtaText"
                    value={config.primaryCtaText}
                    onChange={handleChange}
                    placeholder="Explore Application Features"
                    required
                    {...getInputAriaProps("primaryCtaText")}
                  />
                  {renderFieldError("primaryCtaText")}
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-bullet1">Trust Bullet 1 *</label>
                  <input
                    type="text"
                    name="bullet1"
                    value={config.bullet1}
                    onChange={handleChange}
                    placeholder="Instant 3-Sec Parent SMS Alerts"
                    required
                    {...getInputAriaProps("bullet1")}
                  />
                  {renderFieldError("bullet1")}
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-bullet2">Trust Bullet 2 *</label>
                  <input
                    type="text"
                    name="bullet2"
                    value={config.bullet2}
                    onChange={handleChange}
                    placeholder="100% Cashless Fee Collections"
                    required
                    {...getInputAriaProps("bullet2")}
                  />
                  {renderFieldError("bullet2")}
                </div>

                <div className="sa-form-group full-width">
                  <label htmlFor="field-bullet3">Trust Bullet 3 *</label>
                  <input
                    type="text"
                    name="bullet3"
                    value={config.bullet3}
                    onChange={handleChange}
                    placeholder="Pre-Built for Intermediate Streams (MPC, BiPC, CEC, MEC, HEC)"
                    required
                    {...getInputAriaProps("bullet3")}
                  />
                  {renderFieldError("bullet3")}
                </div>
              </div>
            </div>
            <CustomSectionManager
              sectionId="hero"
              sectionTitle="First Page (Hero Section)"
              items={config.customItems?.hero || []}
              onAdd={(type) => handleAddCustomItem("hero", type)}
              onUpdate={(index, key, val) => handleUpdateCustomItem("hero", index, key, val)}
              onRemove={(index) => handleRemoveCustomItem("hero", index)}
              onUploadImage={(e, index) => handleUploadCustomImage(e, "hero", index)}
              fieldErrors={validation.errors}
              touchedFields={touchedFields}
              submitAttempted={submitAttempted}
              onFieldBlur={handleFieldBlur}
            />
            </>
          )}

          {/* TAB 3: Feasibility & Deployment Metrics */}
          {activeTab === "feasibility" && (
            <>
            <div className="sa-card">
              <div className="sa-card-header">
                <Zap size={20} className="sa-icon-accent" />
                <div>
                  <h2>Second Page: Application Feasibility &amp; Metrics</h2>
                  <small>Concrete operational metrics highlighting why CMS Central is 100% practical to adopt.</small>
                </div>
              </div>

              <div className="sa-form-grid">
                <div className="sa-form-group">
                  <label htmlFor="field-timelineMetric">Deployment Timeline Metric *</label>
                  <input
                    type="text"
                    name="timelineMetric"
                    value={config.timelineMetric}
                    onChange={handleChange}
                    placeholder="7 Days Turnkey"
                    required
                    {...getInputAriaProps("timelineMetric", "hint-timelineMetric")}
                  />
                  {renderFieldError("timelineMetric")}
                  <small id="hint-timelineMetric" className="form-hint">Label: Typical Deployment Timeline</small>
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-uptimeMetric">Cloud Availability Uptime *</label>
                  <input
                    type="text"
                    name="uptimeMetric"
                    value={config.uptimeMetric}
                    onChange={handleChange}
                    placeholder="99.9% Cloud SLA"
                    required
                    {...getInputAriaProps("uptimeMetric", "hint-uptimeMetric")}
                  />
                  {renderFieldError("uptimeMetric")}
                  <small id="hint-uptimeMetric" className="form-hint">Label: Cloud Availability Uptime</small>
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-hardwareMetric">Local Hardware Footprint *</label>
                  <input
                    type="text"
                    name="hardwareMetric"
                    value={config.hardwareMetric}
                    onChange={handleChange}
                    placeholder="0 Local Servers"
                    required
                    {...getInputAriaProps("hardwareMetric", "hint-hardwareMetric")}
                  />
                  {renderFieldError("hardwareMetric")}
                  <small id="hint-hardwareMetric" className="form-hint">Label: Local Hardware Footprint</small>
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-isolationMetric">Data Isolation Standard *</label>
                  <input
                    type="text"
                    name="isolationMetric"
                    value={config.isolationMetric}
                    onChange={handleChange}
                    placeholder="100% Isolated Data"
                    required
                    {...getInputAriaProps("isolationMetric", "hint-isolationMetric")}
                  />
                  {renderFieldError("isolationMetric")}
                  <small id="hint-isolationMetric" className="form-hint">Label: Isolated Tenant Data Sovereignty</small>
                </div>
              </div>
            </div>
            <CustomSectionManager
              sectionId="feasibility"
              sectionTitle="Feasibility & Metrics"
              items={config.customItems?.feasibility || []}
              onAdd={(type) => handleAddCustomItem("feasibility", type)}
              onUpdate={(index, key, val) => handleUpdateCustomItem("feasibility", index, key, val)}
              onRemove={(index) => handleRemoveCustomItem("feasibility", index)}
              onUploadImage={(e, index) => handleUploadCustomImage(e, "feasibility", index)}
              fieldErrors={validation.errors}
              touchedFields={touchedFields}
              submitAttempted={submitAttempted}
              onFieldBlur={handleFieldBlur}
            />
            </>
          )}

          {/* TAB 4: Core Operational Modules (Fully Editable Form - ZERO Mock Data) */}
          {activeTab === "modules" && (
            <>
            <div className="sa-card">
              <div className="sa-card-header">
                <Layers size={20} className="sa-icon-accent" />
                <div>
                  <h2>Third Page: Core Operational Modules Customization</h2>
                  <small>Customize the titles and operational descriptions of all 6 intermediate application engines.</small>
                </div>
              </div>

              <div className="sa-form-grid">
                {[1, 2, 3, 4, 5, 6].map((num) => {
                  const titleName = `module${num}Title`;
                  const descName = `module${num}Desc`;
                  return (
                    <React.Fragment key={num}>
                      <div className="sa-form-group">
                        <label htmlFor={`field-${titleName}`}>Module {num} Title *</label>
                        <input
                          type="text"
                          name={titleName}
                          value={config[titleName]}
                          onChange={handleChange}
                          required
                          {...getInputAriaProps(titleName)}
                        />
                        {renderFieldError(titleName)}
                      </div>
                      <div className="sa-form-group">
                        <label htmlFor={`field-${descName}`}>Module {num} Highlight Description *</label>
                        <input
                          type="text"
                          name={descName}
                          value={config[descName]}
                          onChange={handleChange}
                          required
                          {...getInputAriaProps(descName)}
                        />
                        {renderFieldError(descName)}
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
            <CustomSectionManager
              sectionId="modules"
              sectionTitle="Core Operational Modules"
              items={config.customItems?.modules || []}
              onAdd={(type) => handleAddCustomItem("modules", type)}
              onUpdate={(index, key, val) => handleUpdateCustomItem("modules", index, key, val)}
              onRemove={(index) => handleRemoveCustomItem("modules", index)}
              onUploadImage={(e, index) => handleUploadCustomImage(e, "modules", index)}
              fieldErrors={validation.errors}
              touchedFields={touchedFields}
              submitAttempted={submitAttempted}
              onFieldBlur={handleFieldBlur}
            />
            </>
          )}

          {/* TAB 5: Client FAQ Accordion (Full Add/Edit/Delete Feasibility) */}
          {activeTab === "faq" && (
            <>
            <div className="sa-card">
              <div className="sa-card-header sa-card-header-actions">
                <div className="sa-header-title-wrap">
                  <HelpCircle size={20} className="sa-icon-accent" />
                  <div>
                    <h2>Client Frequently Asked Questions (FAQ)</h2>
                    <small>
                      Configure questions and answers displayed in the interactive accordion on the landing page.
                    </small>
                  </div>
                </div>
                <button
                  type="button"
                  className="sa-btn is-outline sa-add-faq-btn"
                  onClick={handleAddFaq}
                >
                  <Plus size={16} /> Add New FAQ Question
                </button>
              </div>

              <div className="sa-faq-builder-list">
                {config.faqs.length === 0 ? (
                  <div className="sa-empty-faq-box">
                    <p>No FAQs configured. Click &ldquo;Add New FAQ Question&rdquo; above to create one.</p>
                  </div>
                ) : (
                  config.faqs.map((faq, idx) => {
                    const qKey = `faq_${idx}_question`;
                    const aKey = `faq_${idx}_answer`;
                    return (
                      <div key={faq.id || idx} className="sa-faq-item-card">
                        <div className="sa-faq-card-top">
                          <span className="sa-faq-badge">Question #{idx + 1}</span>
                          <button
                            type="button"
                            className="sa-faq-delete-btn"
                            onClick={() => handleRemoveFaq(idx)}
                            title="Delete this question"
                          >
                            <Trash2 size={15} /> Remove
                          </button>
                        </div>

                        <div className="sa-form-group">
                          <label htmlFor={`field-${qKey}`}>Question *</label>
                          <input
                            type="text"
                            value={faq.question}
                            onChange={(e) => handleFaqChange(idx, "question", e.target.value)}
                            placeholder="e.g. Can we import our existing student rosters from Excel?"
                            required
                            {...getInputAriaProps(qKey)}
                          />
                          {renderFieldError(qKey)}
                        </div>

                        <div className="sa-form-group" style={{ marginTop: "12px" }}>
                          <label htmlFor={`field-${aKey}`}>Answer Explanation *</label>
                          <textarea
                            rows={3}
                            value={faq.answer}
                            onChange={(e) => handleFaqChange(idx, "answer", e.target.value)}
                            placeholder="Provide a clear, reassuring answer for prospective college correspondents..."
                            required
                            {...getInputAriaProps(aKey)}
                          />
                          {renderFieldError(aKey)}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            <CustomSectionManager
              sectionId="faq"
              sectionTitle="Client FAQ Accordion"
              items={config.customItems?.faq || []}
              onAdd={(type) => handleAddCustomItem("faq", type)}
              onUpdate={(index, key, val) => handleUpdateCustomItem("faq", index, key, val)}
              onRemove={(index) => handleRemoveCustomItem("faq", index)}
              onUploadImage={(e, index) => handleUploadCustomImage(e, "faq", index)}
              fieldErrors={validation.errors}
              touchedFields={touchedFields}
              submitAttempted={submitAttempted}
              onFieldBlur={handleFieldBlur}
            />
            </>
          )}

          {/* TAB 6: Corporate Sales & Contact */}
          {activeTab === "contact" && (
            <>
            <div className="sa-card">
              <div className="sa-card-header">
                <Mail size={20} className="sa-icon-accent" />
                <div>
                  <h2>Demo Request Routing &amp; Corporate Sales Helpline</h2>
                  <small>Official contact details displayed on the demo form, helpline desk, WhatsApp, and footer.</small>
                </div>
              </div>

              <div className="sa-form-grid">
                <div className="sa-form-group">
                  <label htmlFor="field-contactPhone">Executive Sales Helpline *</label>
                  <input
                    type="text"
                    name="contactPhone"
                    value={config.contactPhone}
                    onChange={handleChange}
                    placeholder="+91 9908364909 / +91 9398649798"
                    required
                    {...getInputAriaProps("contactPhone", "hint-contactPhone")}
                  />
                  {renderFieldError("contactPhone")}
                  <small id="hint-contactPhone" className="form-hint">Displayed in the direct sales desk and footer.</small>
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-contactEmail">Official Sales &amp; Inquiries Email *</label>
                  <input
                    type="email"
                    name="contactEmail"
                    value={config.contactEmail}
                    onChange={handleChange}
                    placeholder="sales@cmscentral.com"
                    required
                    {...getInputAriaProps("contactEmail", "hint-contactEmail")}
                  />
                  {renderFieldError("contactEmail")}
                  <small id="hint-contactEmail" className="form-hint">Official email displayed across the landing page.</small>
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-whatsappNumber">Direct WhatsApp Consultation Number</label>
                  <input
                    type="text"
                    name="whatsappNumber"
                    value={config.whatsappNumber}
                    onChange={handleChange}
                    placeholder="+91 9908364909"
                    {...getInputAriaProps("whatsappNumber", "hint-whatsappNumber")}
                  />
                  {renderFieldError("whatsappNumber")}
                  <small id="hint-whatsappNumber" className="form-hint">Enables 1-click WhatsApp consultation desk and floating pill.</small>
                </div>

                <div className="sa-form-group">
                  <label htmlFor="field-whatsappMessage">WhatsApp Default Greeting Message</label>
                  <input
                    type="text"
                    name="whatsappMessage"
                    value={config.whatsappMessage}
                    onChange={handleChange}
                    placeholder="Hello, I am interested in scheduling a 1-on-1 demo of CMS Central for our Intermediate College."
                    {...getInputAriaProps("whatsappMessage", "hint-whatsappMessage")}
                  />
                  {renderFieldError("whatsappMessage")}
                  <small id="hint-whatsappMessage" className="form-hint">Pre-filled text when a college client taps WhatsApp.</small>
                </div>

                <div className="sa-form-group full-width">
                  <label htmlFor="field-contactAddress">Corporate Headquarters / Registered Address *</label>
                  <input
                    type="text"
                    name="contactAddress"
                    value={config.contactAddress}
                    onChange={handleChange}
                    placeholder="Educational Tech District, Hyderabad / Vijayawada"
                    required
                    {...getInputAriaProps("contactAddress")}
                  />
                  {renderFieldError("contactAddress")}
                </div>

                <div className="sa-form-group full-width">
                  <label htmlFor="field-officeHours">Support &amp; Operational Desk Hours *</label>
                  <input
                    type="text"
                    name="officeHours"
                    value={config.officeHours}
                    onChange={handleChange}
                    placeholder="Monday – Saturday: 9:00 AM – 6:00 PM IST"
                    required
                    {...getInputAriaProps("officeHours")}
                  />
                  {renderFieldError("officeHours")}
                </div>
              </div>
            </div>
            <CustomSectionManager
              sectionId="contact"
              sectionTitle="Corporate Sales & Contact"
              items={config.customItems?.contact || []}
              onAdd={(type) => handleAddCustomItem("contact", type)}
              onUpdate={(index, key, val) => handleUpdateCustomItem("contact", index, key, val)}
              onRemove={(index) => handleRemoveCustomItem("contact", index)}
              onUploadImage={(e, index) => handleUploadCustomImage(e, "contact", index)}
              fieldErrors={validation.errors}
              touchedFields={touchedFields}
              submitAttempted={submitAttempted}
              onFieldBlur={handleFieldBlur}
            />
            </>
          )}
        </form>
      )}
    </div>
  );
}
