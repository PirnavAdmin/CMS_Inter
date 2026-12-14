import React, { useState } from "react";
import { Send, CheckCircle2, Shield, AlertCircle, Check, Mail, Phone, ExternalLink } from "lucide-react";
import enquiryApi from "../../../api/enquiryApi";
import WhatsAppIcon from "@/shared/components/WhatsAppIcon.jsx";
import { buildWhatsAppUrl } from "./whatsappUtils";
import staffDemo3d from "@/assets/dashboard-3d/teaching-staff.png";
import campusConfig3d from "@/assets/settings-3d/campus-configuration.png";

const TIME_SLOTS = [
  "Morning (10:00 AM - 12:30 PM)",
  "Afternoon (2:00 PM - 5:00 PM)",
  "Evening (5:00 PM - 7:30 PM)",
];

const WALKTHROUGH_POINTS = [
  "Multi-college & branch campus isolation setup",
  "MPC, BiPC, CEC, MEC & HEC attendance, exams & hall tickets",
  "UPI / cash fee ledgers, receipts & role-routed logins",
  "Staff payroll leaves, hostel rooms, buses & custom PDF templates",
];

const SaaSContactDemoSection = ({ brandName = "CMS Central", contactConfig }) => {
  const [formData, setFormData] = useState({
    institutionName: "",
    fullName: "",
    email: "",
    mobile: "",
    timeSlot: TIME_SLOTS[0],
    message: "",
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const c = contactConfig || {};
  const demoTag = c.demoTag || "Schedule a Walkthrough";
  const demoHeading = c.demoHeading?.trim() || `See how ${brandName} fits your college`;
  const demoLead =
    c.demoLead ||
    "Book a guided session tailored to your branches, streams, fee counters, and staff workflows—or open a direct WhatsApp chat in a new tab.";
  const walkthroughPoints =
    Array.isArray(c.walkthroughPoints) && c.walkthroughPoints.some(Boolean)
      ? c.walkthroughPoints.filter(Boolean)
      : WALKTHROUGH_POINTS;
  const demoFormTitle = c.demoFormTitle || "Book a Live Demo";
  const demoFormSubtitle =
    c.demoFormSubtitle?.trim() || `Schedule a walkthrough of ${brandName} for your campus team.`;
  const contactEmail = c.email || c.salesEmail || "";
  const contactHelpline = c.helpline || c.phone || "";
  const contactHours = c.hours || "";
  const whatsappUrl = buildWhatsAppUrl(c.whatsappNumber, c.whatsappMessage);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: "" }));
    }
    if (errorMsg) setErrorMsg("");
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.institutionName.trim()) {
      errors.institutionName = "Please enter your college name.";
    }
    if (!formData.fullName.trim()) {
      errors.fullName = "Please enter your name.";
    }
    const cleanEmail = formData.email.trim();
    if (!cleanEmail) {
      errors.email = "Please enter a work email.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.email = "Please enter a valid email address.";
    }

    const cleanMobile = formData.mobile.replace(/\D/g, "");
    if (!cleanMobile || cleanMobile.length < 10) {
      errors.mobile = "Please enter a 10-digit mobile number.";
    }

    setFieldErrors(errors);
    return {
      isValid: Object.keys(errors).length === 0,
      cleanMobile,
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    const { isValid, cleanMobile } = validateForm();
    if (!isValid) return;

    setSubmitting(true);

    try {
      const notes = [
        `Preferred Slot: ${formData.timeSlot}`,
        formData.message.trim() ? `Notes: ${formData.message.trim()}` : null,
      ]
        .filter(Boolean)
        .join(" | ");

      await enquiryApi.submitEnquiry({
        fullName: formData.fullName.trim(),
        guardianName: "Platform Demo Lead",
        email: formData.email.trim(),
        mobile: cleanMobile.slice(-10),
        enquiryType: "PlatformLead",
        subject: formData.institutionName.trim(),
        message: notes || "Requested a live walkthrough.",
        campusId: null,
      });

      setSubmitted(true);
      setFormData({
        institutionName: "",
        fullName: "",
        email: "",
        mobile: "",
        timeSlot: TIME_SLOTS[0],
        message: "",
      });
      setFieldErrors({});
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.title ||
        "We could not save your request right now. Please try again.";
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contact-demo" tabIndex={-1} className="saas-contact-demo-section">
      <div className="saas-section-inner demo-section-grid">
        <div className="contact-info-card saas-reveal">
          <div className="contact-info-top">
            <div className="saas-section-tag">{demoTag}</div>
            <h2>{demoHeading}</h2>
            <p className="demo-info-lead">{demoLead}</p>

            <div className="demo-overview-panel">
              <div className="demo-overview-head">
                <div className="demo-3d-pedestal">
                  <img src={campusConfig3d} alt="" aria-hidden="true" className="demo-overview-3d-img" />
                </div>
                <div>
                  <strong>What we cover live</strong>
                  <span>Real screens across admin, exam cell, accounts &amp; portals</span>
                </div>
              </div>
              <ul className="demo-overview-list">
                {walkthroughPoints.map((point, idx) => (
                  <li key={`${idx}-${point}`}>
                    <Check size={15} aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {(whatsappUrl || contactEmail || contactHelpline) && (
            <div className="contact-desk-grid">
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="direct-sales-desk is-whatsapp"
                >
                  <div className="desk-icon-wrap is-wa-icon" aria-hidden="true">
                    <WhatsAppIcon size={18} />
                  </div>
                  <div className="desk-text-wrap">
                    <small>WHATSAPP CHAT</small>
                    <strong>Chat on WhatsApp</strong>
                    <span>Opens official WhatsApp conversation in a separate page</span>
                  </div>
                  <ExternalLink size={15} className="desk-ext-icon" aria-hidden="true" />
                </a>
              )}

              {(contactEmail || contactHelpline) && (
                <div className="direct-sales-desk">
                  <div className="desk-icon-wrap" aria-hidden="true">
                    {contactEmail ? <Mail size={17} /> : <Phone size={17} />}
                  </div>
                  <div className="desk-text-wrap">
                    <small>ONBOARDING DESK</small>
                    <strong>{contactEmail || contactHelpline}</strong>
                    <span>
                      {[contactEmail ? contactHelpline : "", contactHours].filter(Boolean).join(" • ") ||
                        "Direct institutional support"}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="contact-form-card saas-reveal">
      <div className="card-top-header">
        <div className="card-top-header-left">
          <div className="card-top-3d-pedestal">
            <img src={staffDemo3d} alt="" aria-hidden="true" className="card-top-3d-img" />
          </div>
          <div>
            <h3>{demoFormTitle}</h3>
            <small>{demoFormSubtitle}</small>
          </div>
        </div>
        <div className="security-tag">
          <Shield size={13} aria-hidden="true" />
          <span>Private</span>
        </div>
      </div>

      {submitted ? (
        <div className="form-success-box">
          <div className="success-icon-box" aria-hidden="true">
            <CheckCircle2 size={28} />
          </div>
          <h4>Demo Request Received</h4>
          <p>
            Your request has been saved for our {brandName} onboarding team.
          </p>
          <button
            type="button"
            className="saas-btn-demo"
            onClick={() => setSubmitted(false)}
          >
            Send Another Request
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          {errorMsg && (
            <div className="form-error-banner" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="demo-fields-stack">
            <div className="dialog-two-col">
              <div className="form-field">
                <label htmlFor="demo-inst">College / Trust Name *</label>
                <input
                  id="demo-inst"
                  type="text"
                  name="institutionName"
                  autoComplete="organization"
                  placeholder="College or trust name"
                  value={formData.institutionName}
                  onChange={handleChange}
                  className={fieldErrors.institutionName ? "has-error" : ""}
                  aria-invalid={Boolean(fieldErrors.institutionName)}
                />
                {fieldErrors.institutionName && (
                  <span className="field-error-msg">
                    <AlertCircle size={12} aria-hidden="true" /> {fieldErrors.institutionName}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="demo-name">Your Name *</label>
                <input
                  id="demo-name"
                  type="text"
                  name="fullName"
                  autoComplete="name"
                  placeholder="Your full name"
                  value={formData.fullName}
                  onChange={handleChange}
                  className={fieldErrors.fullName ? "has-error" : ""}
                  aria-invalid={Boolean(fieldErrors.fullName)}
                />
                {fieldErrors.fullName && (
                  <span className="field-error-msg">
                    <AlertCircle size={12} aria-hidden="true" /> {fieldErrors.fullName}
                  </span>
                )}
              </div>
            </div>

            <div className="dialog-two-col">
              <div className="form-field">
                <label htmlFor="demo-email">Work Email *</label>
                <input
                  id="demo-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="Work email address"
                  value={formData.email}
                  onChange={handleChange}
                  className={fieldErrors.email ? "has-error" : ""}
                  aria-invalid={Boolean(fieldErrors.email)}
                />
                {fieldErrors.email && (
                  <span className="field-error-msg">
                    <AlertCircle size={12} aria-hidden="true" /> {fieldErrors.email}
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="demo-mobile">Mobile Number *</label>
                <input
                  id="demo-mobile"
                  type="tel"
                  name="mobile"
                  autoComplete="tel"
                  placeholder="10-digit mobile number"
                  value={formData.mobile}
                  onChange={handleChange}
                  className={fieldErrors.mobile ? "has-error" : ""}
                  aria-invalid={Boolean(fieldErrors.mobile)}
                />
                {fieldErrors.mobile && (
                  <span className="field-error-msg">
                    <AlertCircle size={12} aria-hidden="true" /> {fieldErrors.mobile}
                  </span>
                )}
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="demo-slot">Preferred Time Slot</label>
              <select
                id="demo-slot"
                name="timeSlot"
                value={formData.timeSlot}
                onChange={handleChange}
              >
                {TIME_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="demo-message">What would you like to review?</label>
              <textarea
                id="demo-message"
                name="message"
                rows={2}
                placeholder="Branch setup, admissions, attendance, fees, exams, or campus portals..."
                value={formData.message}
                onChange={handleChange}
              />
            </div>
          </div>

          <button type="submit" className="demo-submit-btn" disabled={submitting}>
            <span>{submitting ? "Sending Request..." : "Request Walkthrough"}</span>
            <Send size={15} aria-hidden="true" />
          </button>

          <p className="privacy-micro-note">
            Your details are only used to schedule your college demonstration.
          </p>
        </form>
      )}
        </div>
      </div>
    </section>
  );
};

export default SaaSContactDemoSection;
