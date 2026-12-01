import React, { useState, useEffect, useRef } from "react";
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
  Building2,
  Upload,
  Globe,
  Mail,
  Phone,
  MessageCircle,
  HelpCircle,
  Plus,
  Trash2,
  ShieldCheck,
  Layers,
  ArrowRight,
  Eye,
  RefreshCw,
  Sliders,
  Cloud,
  Zap,
  Clock,
  Database,
  GraduationCap,
  Calendar,
  CreditCard,
  Users,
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
                <div className="sa-form-group">
                  <label>Title / Label *</label>
                  <input
                    type="text"
                    value={item.label || ""}
                    onChange={(e) => onUpdate(idx, "label", e.target.value)}
                    placeholder={
                      item.type === "field"
                        ? "e.g. Board Affiliation Code"
                        : item.type === "message"
                        ? "e.g. Special Principal's Message or Announcement"
                        : "e.g. Campus Building or Laboratory Photo"
                    }
                  />
                </div>

                {item.type === "field" && (
                  <div className="sa-form-group" style={{ marginTop: "10px" }}>
                    <label>Field Value / Content *</label>
                    <input
                      type="text"
                      value={item.value || ""}
                      onChange={(e) => onUpdate(idx, "value", e.target.value)}
                      placeholder="e.g. BIE-TS-HYD-2024"
                    />
                  </div>
                )}

                {item.type === "message" && (
                  <div className="sa-form-group" style={{ marginTop: "10px" }}>
                    <label>Description / Message Content *</label>
                    <textarea
                      rows={3}
                      value={item.value || ""}
                      onChange={(e) => onUpdate(idx, "value", e.target.value)}
                      placeholder="Write your custom note or description here..."
                    />
                  </div>
                )}

                {item.type === "image" && (
                  <div className="sa-custom-image-manager" style={{ marginTop: "10px" }}>
                    <label>Photo Source (Upload or URL) *</label>
                    <div className="sa-upload-row">
                      <input
                        type="text"
                        value={item.value || ""}
                        onChange={(e) => onUpdate(idx, "value", e.target.value)}
                        placeholder="https://example.com/photo.jpg (or upload below)"
                      />
                      <label className="sa-upload-btn">
                        <Upload size={14} /> Upload Photo
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => onUploadImage(e, idx)}
                          style={{ display: "none" }}
                        />
                      </label>
                    </div>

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

  // Comprehensive SaaS Platform Marketing Configuration State
  const [config, setConfig] = useState({
    // Tab 1: Header & Platform Branding
    brandName: "CMS Central",
    brandBadge: "Cloud ERP",
    brandLogoUrl: "",
    portalButtonText: "Find My Campus",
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

          setConfig((prev) => ({
            ...prev,
            brandName: parsedHeaderBrand.brandName || data.collegeName || prev.brandName,
            brandBadge: parsedHeaderBrand.brandBadge || prev.brandBadge,
            brandLogoUrl: parsedHeaderBrand.brandLogoUrl || data.headerLogo || prev.brandLogoUrl,
            portalButtonText: parsedHeaderBrand.portalButtonText || prev.portalButtonText,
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
            whatsappNumber: parsedHeaderBrand.contact?.whatsappNumber || prev.whatsappNumber,
            whatsappMessage: parsedHeaderBrand.contact?.whatsappMessage || prev.whatsappMessage,
            contactAddress: data.contactAddress || parsedHeaderBrand.contact?.address || prev.contactAddress,
            officeHours: data.officeHours || parsedHeaderBrand.contact?.hours || prev.officeHours,
          }));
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

  const handleUploadCustomImage = async (e, sectionId, index) => {
    const file = e.target.files?.[0];
    if (!file) return;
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
    if (!file) return;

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
    setSaving(true);
    setToast(null);

    try {
      const fullPlatformConfig = {
        brandName: config.brandName.trim() || "CMS Central",
        brandBadge: config.brandBadge.trim() || "Cloud ERP",
        brandLogoUrl: config.brandLogoUrl,
        portalButtonText: config.portalButtonText.trim() || "Find My Campus",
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
        faqs: config.faqs.filter((f) => f.question && f.question.trim().length > 0),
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
        headerLogo: config.brandLogoUrl,
        contactEmail: config.contactEmail.trim(),
        contactPhone: config.contactPhone.trim(),
        contactAddress: config.contactAddress.trim(),
        officeHours: config.officeHours.trim(),
        headerBrandJson: JSON.stringify(fullPlatformConfig),
      };

      await landingPageApi.saveConfig(payload);
      setToast({
        type: "success",
        message: "Landing Page Configuration saved successfully! Prospective clients will see these changes immediately.",
      });
    } catch (err) {
      setToast({
        type: "error",
        message: err.message || "Failed to save configuration.",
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
        <div className={`sa-toast sa-toast-${toast.type}`} role="alert">
          {toast.type === "success" ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)}>&times;</button>
        </div>
      )}

      {/* Structured Section Navigation Tabs */}
      <div className="sa-config-tabs-wrapper">
        <div className="sa-config-tabs-nav" role="tablist" aria-label="Landing Page Configuration Sections">
          {CONFIG_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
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
        <form onSubmit={handleSave} className="sa-config-form">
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
                  <label>Platform Brand Name *</label>
                  <input
                    type="text"
                    name="brandName"
                    value={config.brandName}
                    onChange={handleChange}
                    placeholder="CMS Central"
                    required
                  />
                  <small className="form-hint">Displayed on the left side of the sticky header and footer.</small>
                </div>

                <div className="sa-form-group">
                  <label>Header Brand Badge / Tagline</label>
                  <input
                    type="text"
                    name="brandBadge"
                    value={config.brandBadge}
                    onChange={handleChange}
                    placeholder="Cloud ERP"
                  />
                  <small className="form-hint">Subtle pill badge next to the platform name.</small>
                </div>

                <div className="sa-form-group full-width">
                  <label>Brand Logo Image</label>
                  <div className="sa-upload-row">
                    <input
                      type="text"
                      name="brandLogoUrl"
                      value={config.brandLogoUrl}
                      onChange={handleChange}
                      placeholder="https://example.com/logo.png (or upload below)"
                    />
                    <label className="sa-upload-btn">
                      <Upload size={16} /> Upload Logo
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, "logo")}
                        style={{ display: "none" }}
                      />
                    </label>
                  </div>
                </div>

                <div className="sa-form-group">
                  <label>Special Demo CTA Button Label *</label>
                  <input
                    type="text"
                    name="demoButtonText"
                    value={config.demoButtonText}
                    onChange={handleChange}
                    placeholder="Contact & Request Demo"
                    required
                  />
                  <small className="form-hint">The standout action button in the sticky header.</small>
                </div>

                <div className="sa-form-group">
                  <label>Client Portal Gateway Button Label *</label>
                  <input
                    type="text"
                    name="portalButtonText"
                    value={config.portalButtonText}
                    onChange={handleChange}
                    placeholder="Find My Campus"
                    required
                  />
                  <small className="form-hint">Button that opens the college portal search popup.</small>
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
                  <label>Hero Eyebrow Tagline Badge</label>
                  <input
                    type="text"
                    name="eyebrow"
                    value={config.eyebrow}
                    onChange={handleChange}
                    placeholder="Next-Gen Intermediate College Management Cloud ERP"
                  />
                </div>

                <div className="sa-form-group full-width">
                  <label>Main Hero Headline *</label>
                  <input
                    type="text"
                    name="headline"
                    value={config.headline}
                    onChange={handleChange}
                    placeholder="The Complete College Management Software for Intermediate Colleges"
                    required
                  />
                  <small className="form-hint">Displayed in a single, high-clarity solid color (no two-tone text).</small>
                </div>

                <div className="sa-form-group full-width">
                  <label>Value Proposition Subtext *</label>
                  <textarea
                    name="subtitle"
                    rows={3}
                    value={config.subtitle}
                    onChange={handleChange}
                    placeholder="Run your entire intermediate college smoothly without paperwork..."
                    required
                  />
                </div>

                <div className="sa-form-group full-width">
                  <label>Primary Action Button Label</label>
                  <input
                    type="text"
                    name="primaryCtaText"
                    value={config.primaryCtaText}
                    onChange={handleChange}
                    placeholder="Explore Application Features"
                  />
                </div>

                <div className="sa-form-group">
                  <label>Trust Bullet 1</label>
                  <input
                    type="text"
                    name="bullet1"
                    value={config.bullet1}
                    onChange={handleChange}
                    placeholder="Instant 3-Sec Parent SMS Alerts"
                  />
                </div>

                <div className="sa-form-group">
                  <label>Trust Bullet 2</label>
                  <input
                    type="text"
                    name="bullet2"
                    value={config.bullet2}
                    onChange={handleChange}
                    placeholder="100% Cashless Fee Collections"
                  />
                </div>

                <div className="sa-form-group full-width">
                  <label>Trust Bullet 3</label>
                  <input
                    type="text"
                    name="bullet3"
                    value={config.bullet3}
                    onChange={handleChange}
                    placeholder="Pre-Built for Intermediate Streams (MPC, BiPC, CEC, MEC, HEC)"
                  />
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
                  <label>Deployment Timeline Metric</label>
                  <input
                    type="text"
                    name="timelineMetric"
                    value={config.timelineMetric}
                    onChange={handleChange}
                    placeholder="7 Days Turnkey"
                  />
                  <small className="form-hint">Label: Typical Deployment Timeline</small>
                </div>

                <div className="sa-form-group">
                  <label>Cloud Availability Uptime</label>
                  <input
                    type="text"
                    name="uptimeMetric"
                    value={config.uptimeMetric}
                    onChange={handleChange}
                    placeholder="99.9% Cloud SLA"
                  />
                  <small className="form-hint">Label: Cloud Availability Uptime</small>
                </div>

                <div className="sa-form-group">
                  <label>Local Hardware Footprint</label>
                  <input
                    type="text"
                    name="hardwareMetric"
                    value={config.hardwareMetric}
                    onChange={handleChange}
                    placeholder="0 Local Servers"
                  />
                  <small className="form-hint">Label: Local Hardware Footprint</small>
                </div>

                <div className="sa-form-group">
                  <label>Data Isolation Standard</label>
                  <input
                    type="text"
                    name="isolationMetric"
                    value={config.isolationMetric}
                    onChange={handleChange}
                    placeholder="100% Isolated Data"
                  />
                  <small className="form-hint">Label: Isolated Tenant Data Sovereignty</small>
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
                {/* Module 1 */}
                <div className="sa-form-group">
                  <label>Module 1 Title</label>
                  <input
                    type="text"
                    name="module1Title"
                    value={config.module1Title}
                    onChange={handleChange}
                  />
                </div>
                <div className="sa-form-group">
                  <label>Module 1 Highlight Description</label>
                  <input
                    type="text"
                    name="module1Desc"
                    value={config.module1Desc}
                    onChange={handleChange}
                  />
                </div>

                {/* Module 2 */}
                <div className="sa-form-group">
                  <label>Module 2 Title</label>
                  <input
                    type="text"
                    name="module2Title"
                    value={config.module2Title}
                    onChange={handleChange}
                  />
                </div>
                <div className="sa-form-group">
                  <label>Module 2 Highlight Description</label>
                  <input
                    type="text"
                    name="module2Desc"
                    value={config.module2Desc}
                    onChange={handleChange}
                  />
                </div>

                {/* Module 3 */}
                <div className="sa-form-group">
                  <label>Module 3 Title</label>
                  <input
                    type="text"
                    name="module3Title"
                    value={config.module3Title}
                    onChange={handleChange}
                  />
                </div>
                <div className="sa-form-group">
                  <label>Module 3 Highlight Description</label>
                  <input
                    type="text"
                    name="module3Desc"
                    value={config.module3Desc}
                    onChange={handleChange}
                  />
                </div>

                {/* Module 4 */}
                <div className="sa-form-group">
                  <label>Module 4 Title</label>
                  <input
                    type="text"
                    name="module4Title"
                    value={config.module4Title}
                    onChange={handleChange}
                  />
                </div>
                <div className="sa-form-group">
                  <label>Module 4 Highlight Description</label>
                  <input
                    type="text"
                    name="module4Desc"
                    value={config.module4Desc}
                    onChange={handleChange}
                  />
                </div>

                {/* Module 5 */}
                <div className="sa-form-group">
                  <label>Module 5 Title</label>
                  <input
                    type="text"
                    name="module5Title"
                    value={config.module5Title}
                    onChange={handleChange}
                  />
                </div>
                <div className="sa-form-group">
                  <label>Module 5 Highlight Description</label>
                  <input
                    type="text"
                    name="module5Desc"
                    value={config.module5Desc}
                    onChange={handleChange}
                  />
                </div>

                {/* Module 6 */}
                <div className="sa-form-group">
                  <label>Module 6 Title</label>
                  <input
                    type="text"
                    name="module6Title"
                    value={config.module6Title}
                    onChange={handleChange}
                  />
                </div>
                <div className="sa-form-group">
                  <label>Module 6 Highlight Description</label>
                  <input
                    type="text"
                    name="module6Desc"
                    value={config.module6Desc}
                    onChange={handleChange}
                  />
                </div>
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
                  config.faqs.map((faq, idx) => (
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
                        <label>Question *</label>
                        <input
                          type="text"
                          value={faq.question}
                          onChange={(e) => handleFaqChange(idx, "question", e.target.value)}
                          placeholder="e.g. Can we import our existing student rosters from Excel?"
                          required
                        />
                      </div>

                      <div className="sa-form-group" style={{ marginTop: "12px" }}>
                        <label>Answer Explanation *</label>
                        <textarea
                          rows={3}
                          value={faq.answer}
                          onChange={(e) => handleFaqChange(idx, "answer", e.target.value)}
                          placeholder="Provide a clear, reassuring answer for prospective college correspondents..."
                          required
                        />
                      </div>
                    </div>
                  ))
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
                  <label>Executive Sales Helpline *</label>
                  <input
                    type="text"
                    name="contactPhone"
                    value={config.contactPhone}
                    onChange={handleChange}
                    placeholder="+91 9908364909 / +91 9398649798"
                    required
                  />
                  <small className="form-hint">Displayed in the direct sales desk and footer.</small>
                </div>

                <div className="sa-form-group">
                  <label>Official Sales &amp; Inquiries Email *</label>
                  <input
                    type="email"
                    name="contactEmail"
                    value={config.contactEmail}
                    onChange={handleChange}
                    placeholder="sales@cmscentral.com"
                    required
                  />
                  <small className="form-hint">Official email displayed across the landing page.</small>
                </div>

                <div className="sa-form-group">
                  <label>Direct WhatsApp Consultation Number</label>
                  <input
                    type="text"
                    name="whatsappNumber"
                    value={config.whatsappNumber}
                    onChange={handleChange}
                    placeholder="+91 9908364909"
                  />
                  <small className="form-hint">Enables 1-click WhatsApp consultation desk and floating pill.</small>
                </div>

                <div className="sa-form-group">
                  <label>WhatsApp Default Greeting Message</label>
                  <input
                    type="text"
                    name="whatsappMessage"
                    value={config.whatsappMessage}
                    onChange={handleChange}
                    placeholder="Hello, I am interested in scheduling a 1-on-1 demo of CMS Central for our Intermediate College."
                  />
                  <small className="form-hint">Pre-filled text when a college client taps WhatsApp.</small>
                </div>

                <div className="sa-form-group full-width">
                  <label>Corporate Headquarters / Registered Address *</label>
                  <input
                    type="text"
                    name="contactAddress"
                    value={config.contactAddress}
                    onChange={handleChange}
                    placeholder="Educational Tech District, Hyderabad / Vijayawada"
                    required
                  />
                </div>

                <div className="sa-form-group full-width">
                  <label>Support &amp; Operational Desk Hours</label>
                  <input
                    type="text"
                    name="officeHours"
                    value={config.officeHours}
                    onChange={handleChange}
                    placeholder="Monday – Saturday: 9:00 AM – 6:00 PM IST"
                  />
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
            />
            </>
          )}

          {/* Bottom Save Action Bar */}
          <div className="sa-bottom-save-bar">
            <button
              type="submit"
              className="sa-btn is-primary"
              disabled={saving}
            >
              {saving ? <RefreshCw className="animate-spin" size={16} /> : <Save size={16} />}
              {saving ? "Saving Changes..." : "Save Landing Page Configuration"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
