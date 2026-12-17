import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  PlusCircle,
  ChevronDown,
  ChevronUp,
  ArrowUp,
  ArrowDown,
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
  ShieldCheck,
  RotateCcw,
  ExternalLink,
} from "lucide-react";
import brandCampus3d from "@/assets/cms-central-logo.jpg";
import heroStageDefaultImg from "@/assets/cms-central-hub.jpg";
import landingPageApi from "@/api/landingPageApi.js";
import { buildWhatsAppUrl } from "@/modules/landing/saas/whatsappUtils.js";
import {
  CONFIG_TABS,
  MODULE_ORDER,
  CORE_FIELD_RULES,
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  buildInitialFormState,
  mapApiDataToFormState,
  resetTabDefaults,
  validateEntireConfig,
  buildSavePayload,
} from "./landingConfigValidation.js";
import "./SuperAdminLandingConfigPage.css";

const TAB_ICONS = {
  branding: Sliders,
  hero: Sparkles,
  modules: Layers,
  specialties: ShieldCheck,
  faq: HelpCircle,
  contact: Mail,
};

function CharCounter({ value, max }) {
  if (!max) return null;
  const len = String(value ?? "").length;
  const ratio = len / max;
  const stateClass = len > max ? "is-over" : ratio >= 0.85 ? "is-near" : "";
  return (
    <span className={`sa-char-counter ${stateClass}`}>
      {len}/{max}
    </span>
  );
}

function LabelRow({ htmlFor, children, value, max, ruleName }) {
  const effectiveMax = max ?? CORE_FIELD_RULES[ruleName]?.max;
  return (
    <div className="sa-label-row">
      <label htmlFor={htmlFor}>{children}</label>
      <CharCounter value={value} max={effectiveMax} />
    </div>
  );
}

function DynamicStringListEditor({
  title,
  hint,
  prefix,
  items = [],
  minItems = 1,
  maxItems = 5,
  maxLength = 120,
  placeholder = "Enter bullet item...",
  itemLabel = "Item",
  onChange,
  fieldErrors = {},
  touchedFields = {},
  submitAttempted = false,
  onFieldBlur,
}) {
  const listKey = `${prefix}_list`;
  const listError = submitAttempted || touchedFields[listKey] ? fieldErrors[listKey] : "";

  const handleItemChange = (idx, val) => {
    const next = [...items];
    next[idx] = val;
    onChange(next);
  };

  const handleAdd = () => {
    if (items.length >= maxItems) return;
    onChange([...items, ""]);
  };

  const handleRemove = (idx) => {
    if (items.length <= minItems) return;
    onChange(items.filter((_, i) => i !== idx));
    onFieldBlur?.(listKey);
  };

  const handleMove = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  return (
    <div className="sa-repeater-box" id={`field-${listKey}`}>
      <div className="sa-repeater-head">
        <div>
          <strong>
            {title} ({items.length}/{maxItems})
          </strong>
          {hint && <small className="form-hint" style={{ display: "block" }}>{hint}</small>}
        </div>
        <button
          type="button"
          className="sa-btn is-outline is-compact"
          onClick={handleAdd}
          disabled={items.length >= maxItems}
        >
          <Plus size={14} /> Add {itemLabel}
        </button>
      </div>

      {listError && <span className="sa-field-error">{listError}</span>}

      <div className="sa-repeater-list">
        {items.map((val, idx) => {
          const key = `${prefix}_${idx}`;
          const err = submitAttempted || touchedFields[key] ? fieldErrors[key] : "";
          return (
            <div key={key} className="sa-repeater-row-wrap">
              <div className="sa-repeater-row">
                <span className="sa-repeater-index">#{idx + 1}</span>
                <input
                  id={`field-${key}`}
                  type="text"
                  value={val}
                  onChange={(e) => handleItemChange(idx, e.target.value)}
                  onBlur={() => onFieldBlur?.(key)}
                  placeholder={placeholder}
                  aria-invalid={Boolean(err)}
                  aria-describedby={err ? `err-${key}` : undefined}
                />
                <CharCounter value={val} max={maxLength} />
                <div className="sa-row-actions">
                  <button
                    type="button"
                    className="sa-icon-action-btn"
                    onClick={() => handleMove(idx, -1)}
                    disabled={idx === 0}
                    title="Move up"
                    aria-label={`Move ${itemLabel} ${idx + 1} up`}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="sa-icon-action-btn"
                    onClick={() => handleMove(idx, 1)}
                    disabled={idx === items.length - 1}
                    title="Move down"
                    aria-label={`Move ${itemLabel} ${idx + 1} down`}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="sa-icon-action-btn is-danger"
                    onClick={() => handleRemove(idx)}
                    disabled={items.length <= minItems}
                    title={items.length <= minItems ? `At least ${minItems} required` : "Remove"}
                    aria-label={`Remove ${itemLabel} ${idx + 1}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              {err && (
                <span id={`err-${key}`} className="sa-field-error">
                  {err}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CustomSectionManager({
  sectionId,
  sectionTitle,
  items = [],
  onAdd,
  onUpdate,
  onRemove,
  onMove,
  onUploadImage,
  fieldErrors = {},
  touchedFields = {},
  submitAttempted = false,
  onFieldBlur,
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [brokenImgMap, setBrokenImgMap] = useState({});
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
          <p>Add extra info cards, announcements, or images displayed below this landing page section.</p>
        </div>

        <div className="sa-custom-add-dropdown-wrap" ref={dropdownRef}>
          <button
            type="button"
            className="sa-btn is-primary sa-custom-add-trigger"
            onClick={() => setDropdownOpen((prev) => !prev)}
            aria-expanded={dropdownOpen}
          >
            <Plus size={16} />
            <span>Add Custom Block</span>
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
                  <small>Key-value badge (e.g. Affiliation, Code, Award)</small>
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
                  <strong>Add Custom Message / Note</strong>
                  <small>Multiline announcement or release highlight</small>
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
                  <small>Upload photo or provide image URL with preview</small>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="sa-custom-items-list">
        {items.length === 0 ? (
          <div className="sa-custom-empty-state">
            <p>
              No custom fields, messages, or photos added to this section yet. Click <strong>&ldquo;Add Custom Block&rdquo;</strong> above to customize.
            </p>
          </div>
        ) : (
          items.map((item, idx) => {
            const labelKey = `custom_${sectionId}_${idx}_label`;
            const valueKey = `custom_${sectionId}_${idx}_value`;
            const labelError = submitAttempted || touchedFields[labelKey] ? fieldErrors[labelKey] : "";
            const valueError = submitAttempted || touchedFields[valueKey] ? fieldErrors[valueKey] : "";
            const imgBroken = Boolean(brokenImgMap[`${idx}-${item.value}`]);

            return (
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
                  <div className="sa-row-actions">
                    <button
                      type="button"
                      className="sa-icon-action-btn"
                      onClick={() => onMove(idx, -1)}
                      disabled={idx === 0}
                      title="Move up"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="sa-icon-action-btn"
                      onClick={() => onMove(idx, 1)}
                      disabled={idx === items.length - 1}
                      title="Move down"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="sa-custom-delete-btn"
                      onClick={() => onRemove(idx)}
                      title="Remove this custom item"
                    >
                      <Trash2 size={14} /> Remove
                    </button>
                  </div>
                </div>

                <div className="sa-custom-card-body">
                  <div className="sa-form-group">
                    <LabelRow htmlFor={`field-${labelKey}`} value={item.label} max={100}>
                      Title / Label *
                    </LabelRow>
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
                          ? "e.g. Board Compatibility"
                          : item.type === "message"
                          ? "e.g. Academic Year Rollout Notice"
                          : "e.g. Product Architecture Banner"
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
                      <LabelRow htmlFor={`field-${valueKey}`} value={item.value} max={250}>
                        Field Value / Content *
                      </LabelRow>
                      <input
                        id={`field-${valueKey}`}
                        type="text"
                        value={item.value || ""}
                        onChange={(e) => onUpdate(idx, "value", e.target.value)}
                        onBlur={() => onFieldBlur?.(valueKey)}
                        aria-invalid={Boolean(valueError)}
                        aria-describedby={valueError ? `err-${valueKey}` : undefined}
                        placeholder="e.g. State Board & Degree Streams"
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
                      <LabelRow htmlFor={`field-${valueKey}`} value={item.value} max={1000}>
                        Description / Message Content *
                      </LabelRow>
                      <textarea
                        id={`field-${valueKey}`}
                        rows={3}
                        value={item.value || ""}
                        onChange={(e) => onUpdate(idx, "value", e.target.value)}
                        onBlur={() => onFieldBlur?.(valueKey)}
                        aria-invalid={Boolean(valueError)}
                        aria-describedby={valueError ? `err-${valueKey}` : undefined}
                        placeholder="Write your custom note or announcement..."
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
                      <LabelRow htmlFor={`field-${valueKey}`} value={item.value} max={500}>
                        Photo Source (Upload or URL) *
                      </LabelRow>
                      <div className="sa-upload-row">
                        <input
                          id={`field-${valueKey}`}
                          type="text"
                          value={item.value || ""}
                          onChange={(e) => {
                            onUpdate(idx, "value", e.target.value);
                            setBrokenImgMap((prev) => ({ ...prev, [`${idx}-${e.target.value}`]: false }));
                          }}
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
                          {!imgBroken ? (
                            <img
                              src={item.value}
                              alt={item.label || "Custom upload preview"}
                              className="sa-custom-img-preview"
                              onLoad={() =>
                                setBrokenImgMap((prev) => ({ ...prev, [`${idx}-${item.value}`]: false }))
                              }
                              onError={() =>
                                setBrokenImgMap((prev) => ({ ...prev, [`${idx}-${item.value}`]: true }))
                              }
                            />
                          ) : (
                            <span className="sa-field-error">
                              Image failed to load — verify the URL is reachable.
                            </span>
                          )}
                          <span className="sa-preview-hint">Live Photo Preview</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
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
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [confirmResetTab, setConfirmResetTab] = useState(null);
  const [logoLoadError, setLogoLoadError] = useState(false);
  const [orbImgLoadError, setOrbImgLoadError] = useState(false);
  const [expandedModules, setExpandedModules] = useState({ module6: true });

  const [config, setConfig] = useState(() => buildInitialFormState());
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(buildInitialFormState()));

  const isDirty = useMemo(() => JSON.stringify(config) !== savedSnapshot, [config, savedSnapshot]);

  useEffect(() => {
    if (!toast || toastPaused) return undefined;
    const duration = toast.type === "error" ? 4500 : 3200;
    const timer = window.setTimeout(() => setToast(null), duration);
    return () => window.clearTimeout(timer);
  }, [toast, toastPaused]);

  useEffect(() => {
    if (!isDirty) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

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
          const mapped = mapApiDataToFormState(data);
          setConfig(mapped);
          setSavedSnapshot(JSON.stringify(mapped));
        }
      } catch (err) {
        console.warn("Could not load existing config, using live SaaS defaults:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchConfig();
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "brandLogoUrl") setLogoLoadError(false);
    if (name === "orbImageUrl") setOrbImgLoadError(false);
    setConfig((prev) => ({ ...prev, [name]: value }));
  };

  const handleFieldBlur = useCallback((name) => {
    setTouchedFields((prev) => (prev[name] ? prev : { ...prev, [name]: true }));
  }, []);

  const getFieldError = (name) =>
    submitAttempted || touchedFields[name] ? validation.errors[name] || "" : "";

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

  const focusValidationKey = useCallback(
    (key) => {
      const targetTab = validation.tabByKey[key] || activeTab;
      setActiveTab(targetTab);
      const matchedModule = MODULE_ORDER.find((m) => key.startsWith(m.key));
      if (matchedModule) {
        setExpandedModules((prev) => ({ ...prev, [matchedModule.key]: true }));
      }
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const el = document.getElementById(`field-${key}`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            if (typeof el.focus === "function") el.focus({ preventScroll: true });
          }
        });
      });
    },
    [validation.tabByKey, activeTab]
  );

  // Specialty cards handlers
  const handleSpecialtyChange = (idx, field, value) => {
    setConfig((prev) => {
      const next = [...prev.specialties];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, specialties: next };
    });
  };

  const handleAddSpecialty = () => {
    if ((config.specialties || []).length >= 8) {
      setToast({ type: "error", message: "Maximum 8 specialty cards are allowed." });
      return;
    }
    setConfig((prev) => ({
      ...prev,
      specialties: [
        ...prev.specialties,
        { id: `spec-${Date.now()}`, tag: "", title: "", description: "" },
      ],
    }));
  };

  const handleRemoveSpecialty = (idx) => {
    if ((config.specialties || []).length <= 2) return;
    setConfig((prev) => ({
      ...prev,
      specialties: prev.specialties.filter((_, i) => i !== idx),
    }));
    handleFieldBlur("specialties_list");
  };

  const handleMoveSpecialty = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= config.specialties.length) return;
    setConfig((prev) => {
      const next = [...prev.specialties];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, specialties: next };
    });
  };

  // FAQ handlers
  const handleFaqChange = (index, field, value) => {
    setConfig((prev) => {
      const nextFaqs = [...prev.faqs];
      nextFaqs[index] = { ...nextFaqs[index], [field]: value };
      return { ...prev, faqs: nextFaqs };
    });
  };

  const handleAddFaq = () => {
    if ((config.faqs || []).length >= 25) {
      setToast({ type: "error", message: "Maximum 25 FAQ items can be added." });
      return;
    }
    setConfig((prev) => ({
      ...prev,
      faqs: [...prev.faqs, { id: Date.now().toString(), question: "", answer: "" }],
    }));
  };

  const handleRemoveFaq = (index) => {
    setConfig((prev) => ({
      ...prev,
      faqs: prev.faqs.filter((_, idx) => idx !== index),
    }));
    handleFieldBlur("faq_list");
  };

  const handleMoveFaq = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= config.faqs.length) return;
    setConfig((prev) => {
      const next = [...prev.faqs];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, faqs: next };
    });
  };

  // Custom block handlers
  const handleAddCustomItem = (sectionId, type) => {
    setConfig((prev) => ({
      ...prev,
      customItems: {
        ...prev.customItems,
        [sectionId]: [
          ...(prev.customItems?.[sectionId] || []),
          { id: Date.now().toString(), type, label: "", value: "" },
        ],
      },
    }));
  };

  const handleUpdateCustomItem = (sectionId, index, key, value) => {
    setConfig((prev) => {
      const existing = [...(prev.customItems?.[sectionId] || [])];
      if (!existing[index]) return prev;
      existing[index] = { ...existing[index], [key]: value };
      return {
        ...prev,
        customItems: { ...prev.customItems, [sectionId]: existing },
      };
    });
  };

  const handleRemoveCustomItem = (sectionId, index) => {
    setConfig((prev) => ({
      ...prev,
      customItems: {
        ...prev.customItems,
        [sectionId]: (prev.customItems?.[sectionId] || []).filter((_, idx) => idx !== index),
      },
    }));
  };

  const handleMoveCustomItem = (sectionId, idx, dir) => {
    const list = config.customItems?.[sectionId] || [];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[idx], next[target]] = [next[target], next[idx]];
    setConfig((prev) => ({
      ...prev,
      customItems: { ...prev.customItems, [sectionId]: next },
    }));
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
        if (slot === "hero") {
          setOrbImgLoadError(false);
          setConfig((prev) => ({ ...prev, orbImageUrl: url }));
          setToast({ type: "success", message: "Hero circular orb image uploaded successfully!" });
        } else {
          setLogoLoadError(false);
          setConfig((prev) => ({ ...prev, brandLogoUrl: url }));
          setToast({ type: "success", message: "Platform logo uploaded successfully!" });
        }
      }
    } catch (err) {
      setToast({ type: "error", message: `Failed to upload image: ${err.message}` });
    }
  };

  const handleHighlightStripChange = (idx, field, val) => {
    setConfig((prev) => {
      const next = [...(prev.highlightsStrip || [])];
      next[idx] = { ...next[idx], [field]: val };
      return { ...prev, highlightsStrip: next };
    });
  };

  const handleAddHighlightStrip = () => {
    if ((config.highlightsStrip || []).length >= 5) return;
    setConfig((prev) => ({
      ...prev,
      highlightsStrip: [
        ...(prev.highlightsStrip || []),
        { id: `hl-${Date.now()}`, title: "", subtitle: "" },
      ],
    }));
  };

  const handleRemoveHighlightStrip = (idx) => {
    if ((config.highlightsStrip || []).length <= 2) return;
    setConfig((prev) => ({
      ...prev,
      highlightsStrip: (prev.highlightsStrip || []).filter((_, i) => i !== idx),
    }));
  };

  const handleResetAllDefaults = () => {
    setConfig(buildInitialFormState());
    setTouchedFields({});
    setSubmitAttempted(false);
    setConfirmResetAll(false);
    setLogoLoadError(false);
    setOrbImgLoadError(false);
    setToast({
      type: "success",
      message: "Restored all sections to live defaults. Click Save Configuration to publish.",
    });
  };

  const handleResetSection = (tabId) => {
    const next = resetTabDefaults(config, tabId);
    setConfig(next);
    setConfirmResetTab(null);
    if (tabId === "branding") setLogoLoadError(false);
    if (tabId === "hero") setOrbImgLoadError(false);
    const label = CONFIG_TABS.find((t) => t.id === tabId)?.label || "Section";
    setToast({
      type: "success",
      message: `Reset "${label}" to defaults. Click Save Configuration to publish.`,
    });
  };

  const handleDiscardChanges = () => {
    try {
      setConfig(JSON.parse(savedSnapshot));
      setTouchedFields({});
      setSubmitAttempted(false);
      setLogoLoadError(false);
      setOrbImgLoadError(false);
      setToast({ type: "success", message: "Unsaved changes discarded." });
    } catch {
      // Ignore snapshot parse issues
    }
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    setSubmitAttempted(true);

    const { errors } = validateEntireConfig(config);
    const errorKeys = Object.keys(errors);
    if (errorKeys.length > 0) {
      focusValidationKey(errorKeys[0]);
      setToast({
        type: "error",
        message: `Please fix ${errorKeys.length} validation ${errorKeys.length === 1 ? "issue" : "issues"} before saving.`,
      });
      return;
    }

    setSaving(true);
    setToast(null);

    try {
      const payload = buildSavePayload(config);
      await landingPageApi.saveConfig(payload);
      setSavedSnapshot(JSON.stringify(config));
      setSubmitAttempted(false);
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

  const errorEntries = Object.entries(validation.errors);
  const waPreviewUrl = buildWhatsAppUrl(config.whatsappNumber, config.whatsappMessage);

  const renderSectionResetControl = (tabId) => (
    <div className="sa-section-reset-wrap">
      {confirmResetTab === tabId ? (
        <div className="sa-inline-confirm">
          <span>Reset this tab?</span>
          <button
            type="button"
            className="sa-btn is-outline is-compact"
            onClick={() => handleResetSection(tabId)}
          >
            Confirm
          </button>
          <button
            type="button"
            className="sa-btn is-outline is-compact"
            onClick={() => setConfirmResetTab(null)}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="sa-btn is-outline is-compact"
          onClick={() => setConfirmResetTab(tabId)}
        >
          <RotateCcw size={13} /> Reset Section
        </button>
      )}
    </div>
  );

  return (
    <div className="sa-landing-config-container">
      <header className="sa-config-header">
        <div>
          <h1>Landing Page Configuration &amp; Customization</h1>
          <p>
            Customize every section of the public SaaS landing page to match your brand and workflow needs, with
            live visual previews, reorderable cards, character guides, and automatic validation.
          </p>
        </div>
        <div className="sa-config-header-actions">
          {confirmResetAll ? (
            <div className="sa-inline-confirm">
              <span>Reset all 6 tabs?</span>
              <button type="button" className="sa-btn is-outline" onClick={handleResetAllDefaults}>
                Confirm Reset
              </button>
              <button type="button" className="sa-btn is-outline" onClick={() => setConfirmResetAll(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="sa-btn is-outline"
              onClick={() => setConfirmResetAll(true)}
              title="Reset all tabs to live landing page defaults"
            >
              <RotateCcw size={15} /> Reset All Defaults
            </button>
          )}
          <a href="/" target="_blank" rel="noopener noreferrer" className="sa-btn is-outline">
            <Eye size={16} /> Preview Live Page
          </a>
          <button type="button" className="sa-btn is-primary" onClick={handleSave} disabled={saving}>
            {saving ? <RefreshCw className="animate-spin" size={16} /> : <Save size={16} />}
            {saving ? "Saving..." : "Save Configuration"}
          </button>
        </div>
      </header>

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
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">
            &times;
          </button>
        </div>
      )}

      {submitAttempted && errorEntries.length > 0 && (
        <div className="sa-validation-summary" role="alert">
          <div className="sa-validation-summary-head">
            <AlertCircle size={17} />
            <strong>
              {errorEntries.length} validation {errorEntries.length === 1 ? "issue needs" : "issues need"} attention (click an issue to jump right to it):
            </strong>
          </div>
          <div className="sa-validation-chips">
            {errorEntries.slice(0, 6).map(([key, msg]) => {
              const tabLabel = CONFIG_TABS.find((t) => t.id === validation.tabByKey[key])?.label || "Section";
              return (
                <button
                  key={key}
                  type="button"
                  className="sa-validation-chip"
                  onClick={() => focusValidationKey(key)}
                >
                  <span>{tabLabel}:</span> {msg}
                </button>
              );
            })}
            {errorEntries.length > 6 && (
              <span className="sa-validation-more">+{errorEntries.length - 6} more</span>
            )}
          </div>
        </div>
      )}

      <div className="sa-config-tabs-wrapper">
        <div className="sa-config-tabs-nav" role="tablist" aria-label="Landing Page Configuration Sections">
          {CONFIG_TABS.map((tab) => {
            const Icon = TAB_ICONS[tab.id] || Layers;
            const isActive = activeTab === tab.id;
            const errCount = tabErrorCounts[tab.id] || 0;
            return (
              <button
                key={tab.id}
                type="button"
                className={`sa-config-tab-btn ${isActive ? "is-active" : ""}`}
                onClick={() => {
                  setActiveTab(tab.id);
                  setConfirmResetTab(null);
                }}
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
          {/* TAB 1: Sticky Header & Platform Branding */}
          {activeTab === "branding" && (
            <div className="sa-card">
              <div className="sa-card-header sa-card-header-actions">
                <div className="sa-header-title-wrap">
                  <Sliders size={20} className="sa-icon-accent" />
                  <div>
                    <h2>Sticky Header &amp; Platform Branding</h2>
                    <small>Controls the top navigation bar, brand identity, section link labels, and portal button.</small>
                  </div>
                </div>
                {renderSectionResetControl("branding")}
              </div>

              {/* Live Sticky Header Visual Preview */}
              <div className="sa-live-preview-strip" aria-label="Live header bar preview">
                <div className="sa-live-preview-label">LIVE STICKY HEADER PREVIEW</div>
                <div className="sa-preview-navbar-mock">
                  <div className="sa-preview-brand">
                    {!logoLoadError && config.brandLogoUrl ? (
                      <img
                        src={config.brandLogoUrl}
                        alt="Brand logo preview"
                        className="sa-preview-logo-img"
                        onError={() => {
                          if (config.brandLogoUrl) setLogoLoadError(true);
                        }}
                      />
                    ) : (
                      <svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true">
                        <circle cx="20" cy="20" r="19" fill="#1e4620" stroke="#4ade80" strokeOpacity="0.6" strokeWidth="1.4" />
                        <path d="M12 14.5L20 9.5L28 14.5V16H12V14.5Z" fill="#ffffff" />
                        <rect x="13.5" y="17.5" width="3" height="8" rx="0.8" fill="#dcfce7" />
                        <rect x="18.5" y="17.5" width="3" height="8" rx="0.8" fill="#ffffff" />
                        <rect x="23.5" y="17.5" width="3" height="8" rx="0.8" fill="#dcfce7" />
                        <rect x="11" y="26.8" width="18" height="2.4" rx="1.2" fill="#4ade80" />
                        <circle cx="8.5" cy="20" r="2.2" fill="#86efac" />
                        <circle cx="31.5" cy="20" r="2.2" fill="#86efac" />
                        <circle cx="20" cy="31.8" r="2" fill="#86efac" />
                      </svg>
                    )}
                    <span className="sa-preview-brand-name">{config.brandName || "CMS Central"}</span>
                    {config.brandBadge?.trim() && (
                      <span className="sa-preview-badge">{config.brandBadge.trim()}</span>
                    )}
                  </div>
                  <div className="sa-preview-nav-links">
                    <span className="is-active">{config.navOverviewLabel || "Overview"}</span>
                    <span>{config.navModulesLabel || "College Modules"}</span>
                    <span>{config.navSpecialtiesLabel || "Specialties"}</span>
                    <span>{config.navFaqLabel || "FAQ"}</span>
                    <span>{config.demoButtonText || "Book a Demo"}</span>
                  </div>
                  <span className="sa-preview-login-pill">{config.portalButtonText || "Login"}</span>
                </div>
                {logoLoadError && config.brandLogoUrl && (
                  <span className="sa-field-error" style={{ marginTop: "8px" }}>
                    Logo image URL could not be loaded — falling back to default 3D crest until fixed.
                  </span>
                )}
              </div>

              <div className="sa-form-grid">
                <div className="sa-form-group">
                  <LabelRow htmlFor="field-brandName" value={config.brandName} ruleName="brandName">
                    Platform Brand Name *
                  </LabelRow>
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
                  <small id="hint-brandName" className="form-hint">
                    Shown in the sticky header, Hero 3D card, Demo card, Privacy modal, and Footer.
                  </small>
                </div>

                <div className="sa-form-group">
                  <LabelRow htmlFor="field-brandBadge" value={config.brandBadge} ruleName="brandBadge">
                    Header Brand Badge (Optional)
                  </LabelRow>
                  <input
                    type="text"
                    name="brandBadge"
                    value={config.brandBadge}
                    onChange={handleChange}
                    placeholder="Leave blank for clean logo bar"
                    {...getInputAriaProps("brandBadge", "hint-brandBadge")}
                  />
                  {renderFieldError("brandBadge")}
                  <small id="hint-brandBadge" className="form-hint">
                    Optional subtle pill next to your platform name (max 30 chars).
                  </small>
                </div>

                <div className="sa-form-group full-width">
                  <LabelRow htmlFor="field-brandLogoUrl" value={config.brandLogoUrl} ruleName="brandLogoUrl">
                    Brand Logo Image (Optional)
                  </LabelRow>
                  <div className="sa-upload-row">
                    <input
                      type="text"
                      name="brandLogoUrl"
                      value={config.brandLogoUrl}
                      onChange={handleChange}
                      placeholder="Leave empty for default 3D Crest, or enter URL / upload (PNG, JPG, WebP, SVG <= 2MB)"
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
                    {config.brandLogoUrl && (
                      <button
                        type="button"
                        className="sa-btn is-outline"
                        onClick={() => {
                          setLogoLoadError(false);
                          setConfig((prev) => ({ ...prev, brandLogoUrl: "" }));
                        }}
                      >
                        Reset Default Logo
                      </button>
                    )}
                  </div>
                  {renderFieldError("brandLogoUrl")}
                </div>

                <div className="sa-form-group">
                  <LabelRow htmlFor="field-portalButtonText" value={config.portalButtonText} ruleName="portalButtonText">
                    Portal Login Button Label *
                  </LabelRow>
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
                  <small id="hint-portalButtonText" className="form-hint">
                    Action button in the sticky header and footer portal link.
                  </small>
                </div>

                <div className="sa-form-group">
                  <LabelRow htmlFor="field-demoButtonText" value={config.demoButtonText} ruleName="demoButtonText">
                    Header Demo Nav Label *
                  </LabelRow>
                  <input
                    type="text"
                    name="demoButtonText"
                    value={config.demoButtonText}
                    onChange={handleChange}
                    placeholder="Book a Demo"
                    required
                    {...getInputAriaProps("demoButtonText", "hint-demoButtonText")}
                  />
                  {renderFieldError("demoButtonText")}
                  <small id="hint-demoButtonText" className="form-hint">
                    Last anchor link in the sticky navbar scrolling to Book a Live Demo.
                  </small>
                </div>

                <div className="sa-form-group">
                  <LabelRow htmlFor="field-navOverviewLabel" value={config.navOverviewLabel} ruleName="navOverviewLabel">
                    Nav Link 1 (Overview) *
                  </LabelRow>
                  <input
                    type="text"
                    name="navOverviewLabel"
                    value={config.navOverviewLabel}
                    onChange={handleChange}
                    required
                    {...getInputAriaProps("navOverviewLabel")}
                  />
                  {renderFieldError("navOverviewLabel")}
                </div>

                <div className="sa-form-group">
                  <LabelRow htmlFor="field-navModulesLabel" value={config.navModulesLabel} ruleName="navModulesLabel">
                    Nav Link 2 (College Modules) *
                  </LabelRow>
                  <input
                    type="text"
                    name="navModulesLabel"
                    value={config.navModulesLabel}
                    onChange={handleChange}
                    required
                    {...getInputAriaProps("navModulesLabel")}
                  />
                  {renderFieldError("navModulesLabel")}
                </div>

                <div className="sa-form-group">
                  <LabelRow htmlFor="field-navSpecialtiesLabel" value={config.navSpecialtiesLabel} ruleName="navSpecialtiesLabel">
                    Nav Link 3 (Specialties) *
                  </LabelRow>
                  <input
                    type="text"
                    name="navSpecialtiesLabel"
                    value={config.navSpecialtiesLabel}
                    onChange={handleChange}
                    required
                    {...getInputAriaProps("navSpecialtiesLabel")}
                  />
                  {renderFieldError("navSpecialtiesLabel")}
                </div>

                <div className="sa-form-group">
                  <LabelRow htmlFor="field-navFaqLabel" value={config.navFaqLabel} ruleName="navFaqLabel">
                    Nav Link 4 (FAQ) *
                  </LabelRow>
                  <input
                    type="text"
                    name="navFaqLabel"
                    value={config.navFaqLabel}
                    onChange={handleChange}
                    required
                    {...getInputAriaProps("navFaqLabel")}
                  />
                  {renderFieldError("navFaqLabel")}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: First Page (Hero Section) */}
          {activeTab === "hero" && (
            <>
              <div className="sa-card">
                <div className="sa-card-header sa-card-header-actions">
                  <div className="sa-header-title-wrap">
                    <Sparkles size={20} className="sa-icon-accent" />
                    <div>
                      <h2>First Page: Hero Showcase &amp; Animated Circular Orb</h2>
                      <small>Content, circular orbital showcase image, floating badges, and pine-green highlights strip.</small>
                    </div>
                  </div>
                  {renderSectionResetControl("hero")}
                </div>

                {/* Live Hero Circular Orb & Highlights Preview */}
                <div className="sa-live-preview-strip sa-hero-orb-preview-strip" aria-label="Live hero circular orb preview">
                  <div className="sa-live-preview-label">LIVE HERO CIRCULAR ORB &amp; BADGES PREVIEW</div>
                  <div className="sa-hero-orb-preview-grid">
                    <div className="sa-hero-orb-preview-copy">
                      <span className="sa-preview-eyebrow">{config.eyebrow || "Badge"}</span>
                      <h3>{config.headline || "Headline"}</h3>
                      <p>{config.subtitle || "Subtitle"}</p>
                    </div>
                    <div className="sa-hero-orb-mock-stage">
                      <div className="sa-orb-ring-dashed" />
                      <div className="sa-orb-core-circle">
                        <img
                          src={(!orbImgLoadError && config.orbImageUrl) || heroStageDefaultImg}
                          alt="Hero orb preview"
                          className="sa-orb-core-photo"
                          onError={() => setOrbImgLoadError(true)}
                        />
                      </div>
                      <div className="sa-orb-mini-badge is-top">
                        <strong>{config.orbBadgeTopTitle || "Multi-Campus Core"}</strong>
                        <span>{config.orbBadgeTopSub || "Strict Tenant Isolation"}</span>
                      </div>
                      <div className="sa-orb-mini-badge is-bottom">
                        <strong>{config.orbBadgeBottomTitle || "12 Role Portals"}</strong>
                        <span>{config.orbBadgeBottomSub || "One Smart Sign-In"}</span>
                      </div>
                    </div>
                  </div>
                  {orbImgLoadError && config.orbImageUrl && (
                    <span className="sa-field-error" style={{ marginTop: "8px" }}>
                      Orb image URL could not be loaded — falling back to default 3D platform graphic until fixed.
                    </span>
                  )}
                </div>

                <div className="sa-form-grid">
                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-eyebrow" value={config.eyebrow} ruleName="eyebrow">
                      Hero Badge Label *
                    </LabelRow>
                    <input
                      type="text"
                      name="eyebrow"
                      value={config.eyebrow}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("eyebrow")}
                    />
                    {renderFieldError("eyebrow")}
                  </div>

                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-headline" value={config.headline} ruleName="headline">
                      Main Hero Headline *
                    </LabelRow>
                    <input
                      type="text"
                      name="headline"
                      value={config.headline}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("headline")}
                    />
                    {renderFieldError("headline")}
                  </div>

                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-subtitle" value={config.subtitle} ruleName="subtitle">
                      Hero Subtext *
                    </LabelRow>
                    <textarea
                      name="subtitle"
                      rows={3}
                      value={config.subtitle}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("subtitle")}
                    />
                    {renderFieldError("subtitle")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-heroDemoCtaText" value={config.heroDemoCtaText} ruleName="heroDemoCtaText">
                      Primary Demo CTA Button *
                    </LabelRow>
                    <input
                      type="text"
                      name="heroDemoCtaText"
                      value={config.heroDemoCtaText}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("heroDemoCtaText")}
                    />
                    {renderFieldError("heroDemoCtaText")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-primaryCtaText" value={config.primaryCtaText} ruleName="primaryCtaText">
                      Secondary Explore CTA Button *
                    </LabelRow>
                    <input
                      type="text"
                      name="primaryCtaText"
                      value={config.primaryCtaText}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("primaryCtaText")}
                    />
                    {renderFieldError("primaryCtaText")}
                  </div>

                  <div className="sa-form-group full-width">
                    <DynamicStringListEditor
                      title="Hero Trust Highlights"
                      hint="Add 1 to 5 crisp trust bullets shown below the Hero CTA buttons."
                      prefix="heroBullet"
                      items={config.heroBullets}
                      minItems={1}
                      maxItems={5}
                      maxLength={120}
                      placeholder="e.g. Multi-Campus & Multi-College Isolation"
                      itemLabel="Highlight"
                      onChange={(next) => setConfig((prev) => ({ ...prev, heroBullets: next }))}
                      fieldErrors={validation.errors}
                      touchedFields={touchedFields}
                      submitAttempted={submitAttempted}
                      onFieldBlur={handleFieldBlur}
                    />
                  </div>

                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-orbImageUrl" value={config.orbImageUrl} ruleName="orbImageUrl">
                      Right Circular Orb Showcase Image (Optional)
                    </LabelRow>
                    <div className="sa-upload-row">
                      <input
                        type="text"
                        name="orbImageUrl"
                        value={config.orbImageUrl}
                        onChange={handleChange}
                        placeholder="Leave blank for default 3D CMS Core inside the rotating circle, or paste URL / upload (<= 2MB)"
                        {...getInputAriaProps("orbImageUrl")}
                      />
                      <label className="sa-upload-btn">
                        <Upload size={16} /> Upload Orb Photo
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={(e) => handleImageUpload(e, "hero")}
                          style={{ display: "none" }}
                        />
                      </label>
                      {config.orbImageUrl && (
                        <button
                          type="button"
                          className="sa-btn is-outline"
                          onClick={() => {
                            setOrbImgLoadError(false);
                            setConfig((prev) => ({ ...prev, orbImageUrl: "" }));
                          }}
                        >
                          Use 3D Default
                        </button>
                      )}
                    </div>
                    {renderFieldError("orbImageUrl")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-orbBadgeTopTitle" value={config.orbBadgeTopTitle} ruleName="orbBadgeTopTitle">
                      Orb Top Floating Badge Title *
                    </LabelRow>
                    <input
                      type="text"
                      name="orbBadgeTopTitle"
                      value={config.orbBadgeTopTitle}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("orbBadgeTopTitle")}
                    />
                    {renderFieldError("orbBadgeTopTitle")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-orbBadgeTopSub" value={config.orbBadgeTopSub} ruleName="orbBadgeTopSub">
                      Orb Top Floating Badge Subtitle *
                    </LabelRow>
                    <input
                      type="text"
                      name="orbBadgeTopSub"
                      value={config.orbBadgeTopSub}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("orbBadgeTopSub")}
                    />
                    {renderFieldError("orbBadgeTopSub")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-orbBadgeBottomTitle" value={config.orbBadgeBottomTitle} ruleName="orbBadgeBottomTitle">
                      Orb Bottom Floating Badge Title *
                    </LabelRow>
                    <input
                      type="text"
                      name="orbBadgeBottomTitle"
                      value={config.orbBadgeBottomTitle}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("orbBadgeBottomTitle")}
                    />
                    {renderFieldError("orbBadgeBottomTitle")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-orbBadgeBottomSub" value={config.orbBadgeBottomSub} ruleName="orbBadgeBottomSub">
                      Orb Bottom Floating Badge Subtitle *
                    </LabelRow>
                    <input
                      type="text"
                      name="orbBadgeBottomSub"
                      value={config.orbBadgeBottomSub}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("orbBadgeBottomSub")}
                    />
                    {renderFieldError("orbBadgeBottomSub")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-heroStageTitleSuffix" value={config.heroStageTitleSuffix} ruleName="heroStageTitleSuffix">
                      Orb Center Core Fallback Title *
                    </LabelRow>
                    <input
                      type="text"
                      name="heroStageTitleSuffix"
                      value={config.heroStageTitleSuffix}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("heroStageTitleSuffix", "hint-heroStageTitleSuffix")}
                    />
                    {renderFieldError("heroStageTitleSuffix")}
                    <small id="hint-heroStageTitleSuffix" className="form-hint">
                      Shown inside the circular orb below &ldquo;{config.brandName || "CMS Central"}&rdquo; when no custom photo is uploaded.
                    </small>
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-heroStageSubtitle" value={config.heroStageSubtitle} ruleName="heroStageSubtitle">
                      Orb Center Core Subtitle *
                    </LabelRow>
                    <input
                      type="text"
                      name="heroStageSubtitle"
                      value={config.heroStageSubtitle}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("heroStageSubtitle")}
                    />
                    {renderFieldError("heroStageSubtitle")}
                  </div>

                  <div className="sa-form-group full-width">
                    <div className="sa-repeater-box">
                      <div className="sa-repeater-head">
                        <div>
                          <label style={{ display: "block", fontWeight: 700, fontSize: "0.86rem" }}>
                            Pine-Green Highlights Strip ({(config.highlightsStrip || []).length}/5)
                          </label>
                          <small className="form-hint">
                            2 to 5 metric/capability pills displayed in the full-width green ribbon below the 5 hero tiles.
                          </small>
                        </div>
                        <button
                          type="button"
                          className="sa-btn is-outline is-compact"
                          onClick={handleAddHighlightStrip}
                          disabled={(config.highlightsStrip || []).length >= 5}
                        >
                          <Plus size={14} /> Add Strip Item
                        </button>
                      </div>
                      {renderFieldError("highlightsStrip_list")}
                      <div className="sa-repeater-list" id="field-highlightsStrip_list">
                        {(config.highlightsStrip || []).map((hl, idx) => (
                          <div key={hl.id || idx} className="sa-repeater-row-wrap">
                            <div className="sa-repeater-row">
                              <span className="sa-repeater-index">#{idx + 1}</span>
                              <input
                                type="text"
                                value={hl.title}
                                onChange={(e) => handleHighlightStripChange(idx, "title", e.target.value)}
                                placeholder="Title (e.g. 12 Role Portals)"
                                {...getInputAriaProps(`hl_${idx}_title`)}
                              />
                              <input
                                type="text"
                                value={hl.subtitle}
                                onChange={(e) => handleHighlightStripChange(idx, "subtitle", e.target.value)}
                                placeholder="Subtitle (e.g. Admin, Staff & Student)"
                                {...getInputAriaProps(`hl_${idx}_sub`)}
                              />
                              <button
                                type="button"
                                className="sa-icon-action-btn is-danger"
                                onClick={() => handleRemoveHighlightStrip(idx)}
                                disabled={(config.highlightsStrip || []).length <= 2}
                                title="Remove highlight"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                            {(getFieldError(`hl_${idx}_title`) || getFieldError(`hl_${idx}_sub`)) && (
                              <span className="sa-field-error">
                                {getFieldError(`hl_${idx}_title`) || getFieldError(`hl_${idx}_sub`)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <CustomSectionManager
                sectionId="hero"
                sectionTitle="Hero Section"
                items={config.customItems?.hero || []}
                onAdd={(type) => handleAddCustomItem("hero", type)}
                onUpdate={(index, key, val) => handleUpdateCustomItem("hero", index, key, val)}
                onRemove={(index) => handleRemoveCustomItem("hero", index)}
                onMove={(idx, dir) => handleMoveCustomItem("hero", idx, dir)}
                onUploadImage={(e, index) => handleUploadCustomImage(e, "hero", index)}
                fieldErrors={validation.errors}
                touchedFields={touchedFields}
                submitAttempted={submitAttempted}
                onFieldBlur={handleFieldBlur}
              />
            </>
          )}

          {/* TAB 3: College Modules (Collapsible Interactive Tabs) */}
          {activeTab === "modules" && (
            <>
              <div className="sa-card">
                <div className="sa-card-header sa-card-header-actions">
                  <div className="sa-header-title-wrap">
                    <Layers size={20} className="sa-icon-accent" />
                    <div>
                      <h2>College Modules Interactive Suite</h2>
                      <small>Expand any module tab below to edit its tab label, headline, summary, capability bullets, and 3D stage panel.</small>
                    </div>
                  </div>
                  <div className="sa-row-actions">
                    <button
                      type="button"
                      className="sa-btn is-outline is-compact"
                      onClick={() => {
                        const allOpen = MODULE_ORDER.every((m) => expandedModules[m.key]);
                        const next = {};
                        MODULE_ORDER.forEach((m) => { next[m.key] = !allOpen; });
                        setExpandedModules(next);
                      }}
                    >
                      {MODULE_ORDER.every((m) => expandedModules[m.key]) ? "Collapse All" : "Expand All"}
                    </button>
                    {renderSectionResetControl("modules")}
                  </div>
                </div>

                <div className="sa-form-grid" style={{ marginBottom: "22px" }}>
                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-modulesEyebrow" value={config.modulesEyebrow} ruleName="modulesEyebrow">
                      Section Eyebrow *
                    </LabelRow>
                    <input
                      type="text"
                      name="modulesEyebrow"
                      value={config.modulesEyebrow}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("modulesEyebrow")}
                    />
                    {renderFieldError("modulesEyebrow")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-modulesHeading" value={config.modulesHeading} ruleName="modulesHeading">
                      Section Heading *
                    </LabelRow>
                    <input
                      type="text"
                      name="modulesHeading"
                      value={config.modulesHeading}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("modulesHeading")}
                    />
                    {renderFieldError("modulesHeading")}
                  </div>

                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-modulesSubtext" value={config.modulesSubtext} ruleName="modulesSubtext">
                      Section Subtext *
                    </LabelRow>
                    <textarea
                      name="modulesSubtext"
                      rows={2}
                      value={config.modulesSubtext}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("modulesSubtext")}
                    />
                    {renderFieldError("modulesSubtext")}
                  </div>
                </div>

                <div className="sa-subblock-stack">
                  {MODULE_ORDER.map(({ key, label }) => {
                    const tName = `${key}Title`;
                    const hName = `${key}Headline`;
                    const dName = `${key}Desc`;
                    const stName = `${key}StageTitle`;
                    const snName = `${key}StageNote`;
                    const bulletsName = `${key}Bullets`;
                    const isOpen = Boolean(expandedModules[key]);

                    const modErrCount = Object.keys(validation.errors).filter(
                      (errKey) =>
                        (submitAttempted || touchedFields[errKey]) &&
                        (errKey.startsWith(key) || validation.tabByKey[`__mod_${errKey}`] === key)
                    ).length;

                    return (
                      <div key={key} className={`sa-faq-item-card sa-module-accordion ${isOpen ? "is-open" : ""}`}>
                        <button
                          type="button"
                          className="sa-accordion-trigger"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setExpandedModules((prev) => ({ ...prev, [key]: !prev[key] }))
                          }
                        >
                          <div className="sa-accordion-title-group">
                            <span className="sa-faq-badge">{label}</span>
                            <strong className="sa-accordion-preview-title">
                              {config[tName] || label}
                            </strong>
                            {modErrCount > 0 && (
                              <span className="sa-tab-error-badge">{modErrCount}</span>
                            )}
                          </div>
                          {isOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                        </button>

                        {isOpen && (
                          <div className="sa-accordion-body">
                            <div className="sa-form-grid">
                              <div className="sa-form-group">
                                <LabelRow htmlFor={`field-${tName}`} value={config[tName]} ruleName={tName}>
                                  Tab Label *
                                </LabelRow>
                                <input
                                  type="text"
                                  name={tName}
                                  value={config[tName]}
                                  onChange={handleChange}
                                  required
                                  {...getInputAriaProps(tName)}
                                />
                                {renderFieldError(tName)}
                              </div>

                              <div className="sa-form-group">
                                <LabelRow htmlFor={`field-${stName}`} value={config[stName]} ruleName={stName}>
                                  3D Stage Title *
                                </LabelRow>
                                <input
                                  type="text"
                                  name={stName}
                                  value={config[stName]}
                                  onChange={handleChange}
                                  required
                                  {...getInputAriaProps(stName)}
                                />
                                {renderFieldError(stName)}
                              </div>

                              <div className="sa-form-group full-width">
                                <LabelRow htmlFor={`field-${hName}`} value={config[hName]} ruleName={hName}>
                                  Panel Headline *
                                </LabelRow>
                                <input
                                  type="text"
                                  name={hName}
                                  value={config[hName]}
                                  onChange={handleChange}
                                  required
                                  {...getInputAriaProps(hName)}
                                />
                                {renderFieldError(hName)}
                              </div>

                              <div className="sa-form-group full-width">
                                <LabelRow htmlFor={`field-${dName}`} value={config[dName]} ruleName={dName}>
                                  Workflow Summary *
                                </LabelRow>
                                <textarea
                                  name={dName}
                                  rows={2}
                                  value={config[dName]}
                                  onChange={handleChange}
                                  required
                                  {...getInputAriaProps(dName)}
                                />
                                {renderFieldError(dName)}
                              </div>

                              <div className="sa-form-group full-width">
                                <DynamicStringListEditor
                                  title="Key Workflow Bullets"
                                  hint="1 to 5 bullet highlights shown inside this module tab."
                                  prefix={`${key}Bullet`}
                                  items={config[bulletsName] || []}
                                  minItems={1}
                                  maxItems={5}
                                  maxLength={160}
                                  placeholder="Describe a real workflow inside this module..."
                                  itemLabel="Capability"
                                  onChange={(next) =>
                                    setConfig((prev) => ({ ...prev, [bulletsName]: next }))
                                  }
                                  fieldErrors={validation.errors}
                                  touchedFields={touchedFields}
                                  submitAttempted={submitAttempted}
                                  onFieldBlur={handleFieldBlur}
                                />
                              </div>

                              <div className="sa-form-group full-width">
                                <LabelRow htmlFor={`field-${snName}`} value={config[snName]} ruleName={snName}>
                                  3D Stage Note *
                                </LabelRow>
                                <input
                                  type="text"
                                  name={snName}
                                  value={config[snName]}
                                  onChange={handleChange}
                                  required
                                  {...getInputAriaProps(snName)}
                                />
                                {renderFieldError(snName)}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <CustomSectionManager
                sectionId="modules"
                sectionTitle="College Modules"
                items={config.customItems?.modules || []}
                onAdd={(type) => handleAddCustomItem("modules", type)}
                onUpdate={(index, key, val) => handleUpdateCustomItem("modules", index, key, val)}
                onRemove={(index) => handleRemoveCustomItem("modules", index)}
                onMove={(idx, dir) => handleMoveCustomItem("modules", idx, dir)}
                onUploadImage={(e, index) => handleUploadCustomImage(e, "modules", index)}
                fieldErrors={validation.errors}
                touchedFields={touchedFields}
                submitAttempted={submitAttempted}
                onFieldBlur={handleFieldBlur}
              />
            </>
          )}

          {/* TAB 4: Our Specialties (Dynamic 2-8 Card Showcase) */}
          {activeTab === "specialties" && (
            <>
              <div className="sa-card">
                <div className="sa-card-header sa-card-header-actions">
                  <div className="sa-header-title-wrap">
                    <ShieldCheck size={20} className="sa-icon-accent" />
                    <div>
                      <h2>Specialties Section &amp; Cards ({(config.specialties || []).length}/8)</h2>
                      <small>Add, remove, reorder, and customize specialty cards displayed in the Specialties grid.</small>
                    </div>
                  </div>
                  <div className="sa-row-actions">
                    <button
                      type="button"
                      className="sa-btn is-outline is-compact"
                      onClick={handleAddSpecialty}
                      disabled={(config.specialties || []).length >= 8}
                    >
                      <Plus size={14} /> Add Specialty Card
                    </button>
                    {renderSectionResetControl("specialties")}
                  </div>
                </div>

                <div className="sa-form-grid" style={{ marginBottom: "22px" }}>
                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-specialtiesTag" value={config.specialtiesTag} ruleName="specialtiesTag">
                      Section Eyebrow Tag *
                    </LabelRow>
                    <input
                      type="text"
                      name="specialtiesTag"
                      value={config.specialtiesTag}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("specialtiesTag")}
                    />
                    {renderFieldError("specialtiesTag")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-specialtiesHeading" value={config.specialtiesHeading} ruleName="specialtiesHeading">
                      Section Heading *
                    </LabelRow>
                    <input
                      type="text"
                      name="specialtiesHeading"
                      value={config.specialtiesHeading}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("specialtiesHeading")}
                    />
                    {renderFieldError("specialtiesHeading")}
                  </div>

                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-specialtiesLead" value={config.specialtiesLead} ruleName="specialtiesLead">
                      Section Lead Paragraph *
                    </LabelRow>
                    <textarea
                      name="specialtiesLead"
                      rows={2}
                      value={config.specialtiesLead}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("specialtiesLead")}
                    />
                    {renderFieldError("specialtiesLead")}
                  </div>
                </div>

                {renderFieldError("specialties_list")}

                <div className="sa-subblock-stack" id="field-specialties_list">
                  {(config.specialties || []).map((spec, idx) => {
                    const tKey = `spec_${idx}_tag`;
                    const titleKey = `spec_${idx}_title`;
                    const dKey = `spec_${idx}_desc`;

                    return (
                      <div key={spec.id || idx} className="sa-faq-item-card">
                        <div className="sa-faq-card-top">
                          <span className="sa-faq-badge">Specialty Card #{idx + 1}</span>
                          <div className="sa-row-actions">
                            <button
                              type="button"
                              className="sa-icon-action-btn"
                              onClick={() => handleMoveSpecialty(idx, -1)}
                              disabled={idx === 0}
                              title="Move up"
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              className="sa-icon-action-btn"
                              onClick={() => handleMoveSpecialty(idx, 1)}
                              disabled={idx === config.specialties.length - 1}
                              title="Move down"
                            >
                              <ArrowDown size={13} />
                            </button>
                            <button
                              type="button"
                              className="sa-faq-delete-btn"
                              onClick={() => handleRemoveSpecialty(idx)}
                              disabled={config.specialties.length <= 2}
                              title={config.specialties.length <= 2 ? "Minimum 2 cards required" : "Remove card"}
                            >
                              <Trash2 size={14} /> Remove
                            </button>
                          </div>
                        </div>

                        <div className="sa-form-grid">
                          <div className="sa-form-group">
                            <LabelRow htmlFor={`field-${tKey}`} value={spec.tag} max={30}>
                              Pill Tag *
                            </LabelRow>
                            <input
                              type="text"
                              value={spec.tag}
                              onChange={(e) => handleSpecialtyChange(idx, "tag", e.target.value)}
                              placeholder="e.g. Isolation"
                              required
                              {...getInputAriaProps(tKey)}
                            />
                            {renderFieldError(tKey)}
                          </div>

                          <div className="sa-form-group">
                            <LabelRow htmlFor={`field-${titleKey}`} value={spec.title} max={100}>
                              Card Title *
                            </LabelRow>
                            <input
                              type="text"
                              value={spec.title}
                              onChange={(e) => handleSpecialtyChange(idx, "title", e.target.value)}
                              placeholder="e.g. Strict Multi-College & Multi-Campus Isolation"
                              required
                              {...getInputAriaProps(titleKey)}
                            />
                            {renderFieldError(titleKey)}
                          </div>

                          <div className="sa-form-group full-width">
                            <LabelRow htmlFor={`field-${dKey}`} value={spec.description} max={320}>
                              Card Description *
                            </LabelRow>
                            <textarea
                              rows={2}
                              value={spec.description}
                              onChange={(e) => handleSpecialtyChange(idx, "description", e.target.value)}
                              placeholder="Describe this architectural strength clearly..."
                              required
                              {...getInputAriaProps(dKey)}
                            />
                            {renderFieldError(dKey)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <CustomSectionManager
                sectionId="specialties"
                sectionTitle="Specialties"
                items={config.customItems?.specialties || []}
                onAdd={(type) => handleAddCustomItem("specialties", type)}
                onUpdate={(index, key, val) => handleUpdateCustomItem("specialties", index, key, val)}
                onRemove={(index) => handleRemoveCustomItem("specialties", index)}
                onMove={(idx, dir) => handleMoveCustomItem("specialties", idx, dir)}
                onUploadImage={(e, index) => handleUploadCustomImage(e, "specialties", index)}
                fieldErrors={validation.errors}
                touchedFields={touchedFields}
                submitAttempted={submitAttempted}
                onFieldBlur={handleFieldBlur}
              />
            </>
          )}

          {/* TAB 5: FAQ Accordion */}
          {activeTab === "faq" && (
            <>
              <div className="sa-card">
                <div className="sa-card-header sa-card-header-actions">
                  <div className="sa-header-title-wrap">
                    <HelpCircle size={20} className="sa-icon-accent" />
                    <div>
                      <h2>FAQ Intro Panel &amp; Rollout Highlights</h2>
                      <small>Controls the left intro card rendered alongside the FAQ accordion.</small>
                    </div>
                  </div>
                  {renderSectionResetControl("faq")}
                </div>

                <div className="sa-form-grid">
                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-faqTag" value={config.faqTag} ruleName="faqTag">
                      Section Tag *
                    </LabelRow>
                    <input
                      type="text"
                      name="faqTag"
                      value={config.faqTag}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("faqTag")}
                    />
                    {renderFieldError("faqTag")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-faqHeading" value={config.faqHeading} ruleName="faqHeading">
                      Section Heading *
                    </LabelRow>
                    <input
                      type="text"
                      name="faqHeading"
                      value={config.faqHeading}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("faqHeading")}
                    />
                    {renderFieldError("faqHeading")}
                  </div>

                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-faqLead" value={config.faqLead} ruleName="faqLead">
                      Section Lead Paragraph *
                    </LabelRow>
                    <textarea
                      name="faqLead"
                      rows={2}
                      value={config.faqLead}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("faqLead")}
                    />
                    {renderFieldError("faqLead")}
                  </div>

                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-faqHighlightsTitle" value={config.faqHighlightsTitle} ruleName="faqHighlightsTitle">
                      Highlights Box Heading *
                    </LabelRow>
                    <input
                      type="text"
                      name="faqHighlightsTitle"
                      value={config.faqHighlightsTitle}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("faqHighlightsTitle")}
                    />
                    {renderFieldError("faqHighlightsTitle")}
                  </div>

                  <div className="sa-form-group full-width">
                    <DynamicStringListEditor
                      title="Rollout Highlights"
                      hint="Add 1 to 6 checklist bullets inside the FAQ highlights box."
                      prefix="faqHighlight"
                      items={config.faqHighlights}
                      minItems={1}
                      maxItems={6}
                      maxLength={120}
                      placeholder="e.g. Strict campus-level isolation across branches"
                      itemLabel="Highlight"
                      onChange={(next) => setConfig((prev) => ({ ...prev, faqHighlights: next }))}
                      fieldErrors={validation.errors}
                      touchedFields={touchedFields}
                      submitAttempted={submitAttempted}
                      onFieldBlur={handleFieldBlur}
                    />
                  </div>
                </div>
              </div>

              <div className="sa-card">
                <div className="sa-card-header sa-card-header-actions">
                  <div className="sa-header-title-wrap">
                    <HelpCircle size={20} className="sa-icon-accent" />
                    <div>
                      <h2>FAQ Accordion Questions ({config.faqs.length}/25)</h2>
                      <small>Add, edit, reorder, or remove questions shown in the interactive FAQ deck.</small>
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

                {renderFieldError("faq_list")}

                <div className="sa-faq-builder-list" id="field-faq_list">
                  {config.faqs.length === 0 ? (
                    <div className="sa-empty-faq-box">
                      <p>No FAQs configured. Click &ldquo;Add New FAQ Question&rdquo; above to add one.</p>
                    </div>
                  ) : (
                    config.faqs.map((faq, idx) => {
                      const qKey = `faq_${idx}_question`;
                      const aKey = `faq_${idx}_answer`;
                      return (
                        <div key={faq.id || idx} className="sa-faq-item-card">
                          <div className="sa-faq-card-top">
                            <span className="sa-faq-badge">Question #{idx + 1}</span>
                            <div className="sa-row-actions">
                              <button
                                type="button"
                                className="sa-icon-action-btn"
                                onClick={() => handleMoveFaq(idx, -1)}
                                disabled={idx === 0}
                                title="Move up"
                              >
                                <ArrowUp size={13} />
                              </button>
                              <button
                                type="button"
                                className="sa-icon-action-btn"
                                onClick={() => handleMoveFaq(idx, 1)}
                                disabled={idx === config.faqs.length - 1}
                                title="Move down"
                              >
                                <ArrowDown size={13} />
                              </button>
                              <button
                                type="button"
                                className="sa-faq-delete-btn"
                                onClick={() => handleRemoveFaq(idx)}
                                title="Delete this question"
                              >
                                <Trash2 size={15} /> Remove
                              </button>
                            </div>
                          </div>

                          <div className="sa-form-group">
                            <LabelRow htmlFor={`field-${qKey}`} value={faq.question} max={250}>
                              Question *
                            </LabelRow>
                            <input
                              type="text"
                              value={faq.question}
                              onChange={(e) => handleFaqChange(idx, "question", e.target.value)}
                              placeholder="e.g. Can we run multiple colleges and campus branches from one system?"
                              required
                              {...getInputAriaProps(qKey)}
                            />
                            {renderFieldError(qKey)}
                          </div>

                          <div className="sa-form-group" style={{ marginTop: "12px" }}>
                            <LabelRow htmlFor={`field-${aKey}`} value={faq.answer} max={1200}>
                              Answer Explanation *
                            </LabelRow>
                            <textarea
                              rows={3}
                              value={faq.answer}
                              onChange={(e) => handleFaqChange(idx, "answer", e.target.value)}
                              placeholder="Provide a clear, accurate answer..."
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
                sectionTitle="FAQ Accordion"
                items={config.customItems?.faq || []}
                onAdd={(type) => handleAddCustomItem("faq", type)}
                onUpdate={(index, key, val) => handleUpdateCustomItem("faq", index, key, val)}
                onRemove={(index) => handleRemoveCustomItem("faq", index)}
                onMove={(idx, dir) => handleMoveCustomItem("faq", idx, dir)}
                onUploadImage={(e, index) => handleUploadCustomImage(e, "faq", index)}
                fieldErrors={validation.errors}
                touchedFields={touchedFields}
                submitAttempted={submitAttempted}
                onFieldBlur={handleFieldBlur}
              />
            </>
          )}

          {/* TAB 6: Book a Demo, WhatsApp & Footer */}
          {activeTab === "contact" && (
            <>
              <div className="sa-card">
                <div className="sa-card-header sa-card-header-actions">
                  <div className="sa-header-title-wrap">
                    <Mail size={20} className="sa-icon-accent" />
                    <div>
                      <h2>Book a Demo Walkthrough &amp; Form Copy</h2>
                      <small>Controls the Schedule a Walkthrough left deck and Book a Live Demo right form header.</small>
                    </div>
                  </div>
                  {renderSectionResetControl("contact")}
                </div>

                <div className="sa-form-grid">
                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-demoTag" value={config.demoTag} ruleName="demoTag">
                      Walkthrough Eyebrow Tag *
                    </LabelRow>
                    <input
                      type="text"
                      name="demoTag"
                      value={config.demoTag}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("demoTag")}
                    />
                    {renderFieldError("demoTag")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-demoHeading" value={config.demoHeading} ruleName="demoHeading">
                      Walkthrough Heading (Optional override)
                    </LabelRow>
                    <input
                      type="text"
                      name="demoHeading"
                      value={config.demoHeading}
                      onChange={handleChange}
                      placeholder={`Defaults to: See how ${config.brandName || "CMS Central"} fits your college`}
                      {...getInputAriaProps("demoHeading")}
                    />
                    {renderFieldError("demoHeading")}
                  </div>

                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-demoLead" value={config.demoLead} ruleName="demoLead">
                      Walkthrough Lead Description *
                    </LabelRow>
                    <textarea
                      name="demoLead"
                      rows={2}
                      value={config.demoLead}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("demoLead")}
                    />
                    {renderFieldError("demoLead")}
                  </div>

                  <div className="sa-form-group full-width">
                    <DynamicStringListEditor
                      title="Walkthrough Checklist Points"
                      hint="Add 1 to 6 topics covered during live walkthrough sessions."
                      prefix="walkthroughPoint"
                      items={config.walkthroughPoints}
                      minItems={1}
                      maxItems={6}
                      maxLength={140}
                      placeholder="e.g. Multi-college & branch campus isolation setup"
                      itemLabel="Point"
                      onChange={(next) => setConfig((prev) => ({ ...prev, walkthroughPoints: next }))}
                      fieldErrors={validation.errors}
                      touchedFields={touchedFields}
                      submitAttempted={submitAttempted}
                      onFieldBlur={handleFieldBlur}
                    />
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-demoFormTitle" value={config.demoFormTitle} ruleName="demoFormTitle">
                      Demo Form Card Title *
                    </LabelRow>
                    <input
                      type="text"
                      name="demoFormTitle"
                      value={config.demoFormTitle}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("demoFormTitle")}
                    />
                    {renderFieldError("demoFormTitle")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-demoFormSubtitle" value={config.demoFormSubtitle} ruleName="demoFormSubtitle">
                      Demo Form Subtitle (Optional override)
                    </LabelRow>
                    <input
                      type="text"
                      name="demoFormSubtitle"
                      value={config.demoFormSubtitle}
                      onChange={handleChange}
                      placeholder={`Defaults to: Schedule a walkthrough of ${config.brandName || "CMS Central"} for your campus team.`}
                      {...getInputAriaProps("demoFormSubtitle")}
                    />
                    {renderFieldError("demoFormSubtitle")}
                  </div>
                </div>
              </div>

              <div className="sa-card">
                <div className="sa-card-header">
                  <Mail size={20} className="sa-icon-accent" />
                  <div>
                    <h2>WhatsApp Chat &amp; Onboarding Desk Details</h2>
                    <small>At least one direct channel (WhatsApp, Helpline, or Email) is required for visitor inquiries.</small>
                  </div>
                </div>

                <div className="sa-form-grid">
                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-whatsappNumber" value={config.whatsappNumber} ruleName="whatsappNumber">
                      Direct WhatsApp Number
                    </LabelRow>
                    <input
                      type="text"
                      name="whatsappNumber"
                      value={config.whatsappNumber}
                      onChange={handleChange}
                      placeholder="+91 9908364909"
                      {...getInputAriaProps("whatsappNumber", "hint-whatsappNumber")}
                    />
                    {renderFieldError("whatsappNumber")}
                    <small id="hint-whatsappNumber" className="form-hint">
                      Powers the floating WhatsApp button &amp; Direct WhatsApp Chat card (opens wa.me).
                    </small>
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-whatsappMessage" value={config.whatsappMessage} ruleName="whatsappMessage">
                      WhatsApp Greeting Message
                    </LabelRow>
                    <input
                      type="text"
                      name="whatsappMessage"
                      value={config.whatsappMessage}
                      onChange={handleChange}
                      placeholder="Hello, I would like a walkthrough of CMS Central for our college."
                      {...getInputAriaProps("whatsappMessage", "hint-whatsappMessage")}
                    />
                    {renderFieldError("whatsappMessage")}
                    <small id="hint-whatsappMessage" className="form-hint">
                      Required (5–300 chars) when a WhatsApp number is configured.
                    </small>
                  </div>

                  {waPreviewUrl && (
                    <div className="sa-form-group full-width">
                      <div className="sa-wa-preview-bar">
                        <span>Live WhatsApp Deep Link:</span>
                        <a href={waPreviewUrl} target="_blank" rel="noopener noreferrer">
                          {waPreviewUrl} <ExternalLink size={13} />
                        </a>
                      </div>
                    </div>
                  )}

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-contactPhone" value={config.contactPhone} ruleName="contactPhone">
                      Onboarding Helpline (Optional)
                    </LabelRow>
                    <input
                      type="text"
                      name="contactPhone"
                      value={config.contactPhone}
                      onChange={handleChange}
                      placeholder="e.g. +91 9908364909 (optional)"
                      {...getInputAriaProps("contactPhone", "hint-contactPhone")}
                    />
                    {renderFieldError("contactPhone")}
                    <small id="hint-contactPhone" className="form-hint">
                      10–15 digit phone number(s). Leave blank to omit from Onboarding Desk &amp; Footer.
                    </small>
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-contactEmail" value={config.contactEmail} ruleName="contactEmail">
                      Onboarding Desk Email (Optional)
                    </LabelRow>
                    <input
                      type="email"
                      name="contactEmail"
                      value={config.contactEmail}
                      onChange={handleChange}
                      placeholder="e.g. onboarding@cmscentral.com (optional)"
                      {...getInputAriaProps("contactEmail", "hint-contactEmail")}
                    />
                    {renderFieldError("contactEmail")}
                    <small id="hint-contactEmail" className="form-hint">
                      Shown on Onboarding Desk, Privacy modal, and Footer when provided.
                    </small>
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-contactAddress" value={config.contactAddress} ruleName="contactAddress">
                      Office Address (Optional)
                    </LabelRow>
                    <input
                      type="text"
                      name="contactAddress"
                      value={config.contactAddress}
                      onChange={handleChange}
                      placeholder="Leave blank if hidden in Footer"
                      {...getInputAriaProps("contactAddress")}
                    />
                    {renderFieldError("contactAddress")}
                  </div>

                  <div className="sa-form-group">
                    <LabelRow htmlFor="field-officeHours" value={config.officeHours} ruleName="officeHours">
                      Support Hours (Optional)
                    </LabelRow>
                    <input
                      type="text"
                      name="officeHours"
                      value={config.officeHours}
                      onChange={handleChange}
                      placeholder="e.g. Mon – Sat: 9:00 AM – 6:00 PM IST"
                      {...getInputAriaProps("officeHours")}
                    />
                    {renderFieldError("officeHours")}
                  </div>
                </div>
              </div>

              <div className="sa-card">
                <div className="sa-card-header">
                  <Layers size={20} className="sa-icon-accent" />
                  <div>
                    <h2>Footer Summary &amp; Copyright</h2>
                    <small>Controls the multi-column SaaS footer brand description and bottom copyright note.</small>
                  </div>
                </div>

                <div className="sa-form-grid">
                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-footerTagline" value={config.footerTagline} ruleName="footerTagline">
                      Footer Brand Description *
                    </LabelRow>
                    <textarea
                      name="footerTagline"
                      rows={3}
                      value={config.footerTagline}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("footerTagline")}
                    />
                    {renderFieldError("footerTagline")}
                  </div>

                  <div className="sa-form-group full-width">
                    <LabelRow htmlFor="field-footerCopyrightNote" value={config.footerCopyrightNote} ruleName="footerCopyrightNote">
                      Copyright Bar Tagline *
                    </LabelRow>
                    <input
                      type="text"
                      name="footerCopyrightNote"
                      value={config.footerCopyrightNote}
                      onChange={handleChange}
                      required
                      {...getInputAriaProps("footerCopyrightNote", "hint-footerCopyrightNote")}
                    />
                    {renderFieldError("footerCopyrightNote")}
                    <small id="hint-footerCopyrightNote" className="form-hint">
                      Live preview: &copy; {new Date().getFullYear()} {config.brandName || "CMS Central"}.{" "}
                      {config.footerCopyrightNote || "Built for real college operations."}
                    </small>
                  </div>
                </div>
              </div>

              <CustomSectionManager
                sectionId="contact"
                sectionTitle="Demo & Contact"
                items={config.customItems?.contact || []}
                onAdd={(type) => handleAddCustomItem("contact", type)}
                onUpdate={(index, key, val) => handleUpdateCustomItem("contact", index, key, val)}
                onRemove={(index) => handleRemoveCustomItem("contact", index)}
                onMove={(idx, dir) => handleMoveCustomItem("contact", idx, dir)}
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

      {/* Sticky Bottom Save Bar when Unsaved Changes Exist */}
      {isDirty && !loading && (
        <div className="sa-sticky-save-bar" role="region" aria-label="Unsaved configuration changes">
          <div className="sa-sticky-save-info">
            <span className="sa-dirty-dot" aria-hidden="true" />
            <span>
              You have unsaved landing page changes
              {errorEntries.length > 0 && submitAttempted ? ` (${errorEntries.length} issues to fix)` : "."}
            </span>
          </div>
          <div className="sa-sticky-save-actions">
            <button type="button" className="sa-btn is-outline is-compact" onClick={handleDiscardChanges}>
              Discard Changes
            </button>
            <button
              type="button"
              className="sa-btn is-primary is-compact"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? <RefreshCw className="animate-spin" size={14} /> : <Save size={14} />}
              {saving ? "Publishing..." : "Save & Publish"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
