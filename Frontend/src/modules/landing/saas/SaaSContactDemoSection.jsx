import React, { useState } from "react";
import {
  Send,
  CheckCircle2,
  AlertCircle,
  Building2,
  Mail,
  Phone,
  Sparkles,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import WhatsAppIcon from "@/shared/components/WhatsAppIcon.jsx";
import enquiryApi from "@/api/enquiryApi.js";
import { buildWhatsAppUrl } from "./whatsappUtils.js";

export default function SaaSContactDemoSection({
  contactConfig = {},
}) {
  const [formData, setFormData] = useState({
    institutionName: "",
    fullName: "",
    email: "",
    mobile: "",
    message: "",
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);

  const helpline = contactConfig.helpline?.trim() || "+91 9908364909 / +91 9398649798";
  const email = contactConfig.email?.trim() || "sales@cmscentral.com";
  const address = contactConfig.address?.trim() || "Educational Tech District, Hyderabad / Vijayawada";
  const whatsappNumber = contactConfig.whatsappNumber?.trim() || "+91 9908364909";
  const whatsappMessage =
    contactConfig.whatsappMessage?.trim() ||
    "Hello, I am interested in scheduling a 1-on-1 demo of CMS Central for our Intermediate College.";
  const officeHours = contactConfig.hours?.trim() || "Mon – Sat: 9:00 AM – 6:00 PM IST";
  const whatsappUrl = buildWhatsAppUrl(whatsappNumber, whatsappMessage);

  const validateField = (name, value) => {
    const val = (value || "").trim();
    switch (name) {
      case "institutionName":
        if (!val) return "Institution / College Name is required.";
        if (val.length < 3) return "Please enter at least 3 characters.";
        return "";
      case "fullName":
        if (!val) return "Contact Person Name is required.";
        if (val.length < 2) return "Please enter at least 2 characters.";
        if (!/^[a-zA-Z\s.'-]+$/.test(val)) return "Name can only contain letters, spaces, and periods.";
        return "";
      case "email":
        if (!val) return "Official Email ID is required.";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) return "Please enter a valid official email address.";
        return "";
      case "mobile": {
        if (!val) return "Mobile / WhatsApp Number is required.";
        const digits = val.replace(/[^0-9]/g, "");
        if (digits.length !== 10 && !(digits.length === 12 && digits.startsWith("91"))) {
          return "Please enter a valid 10-digit mobile number.";
        }
        return "";
      }
      default:
        return "";
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (touched[name]) {
      const err = validateField(name, value);
      setFieldErrors((prev) => ({ ...prev, [name]: err }));
    }
  };

  const handleBlur = (e) => {
    const { name, value } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
    const err = validateField(name, value);
    setFieldErrors((prev) => ({ ...prev, [name]: err }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    // Validate all fields on submit
    const errors = {
      institutionName: validateField("institutionName", formData.institutionName),
      fullName: validateField("fullName", formData.fullName),
      email: validateField("email", formData.email),
      mobile: validateField("mobile", formData.mobile),
    };

    setTouched({
      institutionName: true,
      fullName: true,
      email: true,
      mobile: true,
    });
    setFieldErrors(errors);

    const hasErrors = Object.values(errors).some((err) => Boolean(err));
    if (hasErrors) {
      setError("Please correct the errors in the highlighted fields before submitting.");
      return;
    }

    setLoading(true);

    try {
      const cleanMobile = formData.mobile.replace(/[^0-9]/g, "").slice(-10);
      const payload = {
        fullName: formData.fullName.trim(),
        guardianName: "Platform Demo Lead",
        email: formData.email.trim(),
        mobile: cleanMobile,
        enquiryType: "PlatformLead", // Route strictly to Super Admin Platform Leads
        subject: `Demo Request: ${formData.institutionName.trim()}`,
        message: `College/Institution: ${formData.institutionName.trim()}\nContact Person: ${formData.fullName.trim()}\nOfficial Email: ${formData.email.trim()}\nPhone/WhatsApp: ${formData.mobile.trim()}\nSpecific Requirements: ${formData.message.trim() || "Requested 1-on-1 Product Demo"}`,
        campusId: null, // Routed exclusively to Super Admin
      };

      await enquiryApi.submitEnquiry(payload);
      setSubmitted(true);
    } catch (err) {
      console.error("Failed to submit demo request:", err);
      setError(err.response?.data?.message || err.message || "Unable to send your request. Please try again or call our helpline.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="contact-demo" className="saas-contact-section">
      <div className="saas-container">
        <div className="contact-wrapper">
          {/* Left Column: Direct Consultation Info Card */}
          <div className="contact-info-card saas-reveal">
            <div>
              <h2>See How CMS Central Runs Your College Smoothly</h2>
              <p>
                Schedule a personalized 20-minute live demonstration tailored for your intermediate college.
                Our platform team will show you how admissions, biometric attendance, and fee collections work in real time.
              </p>

              <div className="contact-perks-list">
                <div className="perk-item">
                  <CheckCircle2 size={18} className="perk-icon" />
                  <div>
                    <strong>Live Walkthrough of Key Modules</strong>
                    <span>See digital admissions, turnstile biometric sync, and dynamic UPI QR fee collections in action.</span>
                  </div>
                </div>
                <div className="perk-item">
                  <CheckCircle2 size={18} className="perk-icon" />
                  <div>
                    <strong>Smooth 7-Day Data Migration</strong>
                    <span>We help import all your existing students, staff, and fee records from Excel in 7 days without stopping classes.</span>
                  </div>
                </div>
                <div className="perk-item">
                  <CheckCircle2 size={18} className="perk-icon" />
                  <div>
                    <strong>Direct Institutional Pricing Quote</strong>
                    <span>Transparent volume pricing tailored to your college strength with zero hidden setup costs.</span>
                  </div>
                </div>
                <div className="perk-item">
                  <CheckCircle2 size={18} className="perk-icon" />
                  <div>
                    <strong>Dedicated Implementation &amp; Training</strong>
                    <span>Comprehensive staff onboarding for principals, administrative clerks, accountants, and faculty included.</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Direct Consultation Channels (Helpline & WhatsApp) */}
            <div className="contact-desk-grid">
              <div className="direct-sales-desk">
                <div className="desk-icon-wrap">
                  <Phone size={20} />
                </div>
                <div className="desk-text-wrap">
                  <small>DIRECT EXECUTIVE SALES DESK</small>
                  <strong>{helpline}</strong>
                  <span>{officeHours}</span>
                </div>
              </div>

              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="direct-sales-desk is-whatsapp"
                  title={`Open WhatsApp chat with ${whatsappNumber}`}
                  aria-label={`Open WhatsApp chat with ${whatsappNumber}`}
                >
                  <div className="desk-icon-wrap whatsapp">
                    <WhatsAppIcon size={22} />
                  </div>
                  <div className="desk-text-wrap">
                    <small>INSTANT WHATSAPP CONSULTATION</small>
                    <strong>{whatsappNumber}</strong>
                    <span>Chat 1-on-1 with Solutions Specialist</span>
                  </div>
                </a>
              )}
            </div>
          </div>

          {/* Right Column: Streamlined Demo Form Card (Uniform Full-Width Fields with Inline Validations) */}
          <div className="contact-form-card saas-reveal">
            <div className="card-top-header">
              <div>
                <h3>Request a Tailored Demo</h3>
                <small>Confidential • Instant Routing to Super Admin</small>
              </div>
              <div className="security-tag">
                <ShieldCheck size={14} className="text-green" />
                <span>Verified Cloud</span>
              </div>
            </div>

            {submitted ? (
              <div className="form-success-box">
                <div className="success-icon-box">
                  <CheckCircle2 size={40} className="text-green" />
                </div>
                <h4>Thank You for Contacting Us!</h4>
                <p>
                  Your demo request for <strong>{formData.institutionName}</strong> has been received
                  and routed directly to our Super Admin team.
                </p>
                <p className="success-sub">
                  Our Senior Solutions Consultant will reach out to <strong>{formData.mobile}</strong> within 4 business hours.
                </p>
                <button
                  type="button"
                  className="saas-btn-demo"
                  onClick={() => {
                    setSubmitted(false);
                    setFormData({
                      institutionName: "",
                      fullName: "",
                      email: "",
                      mobile: "",
                      message: "",
                    });
                    setFieldErrors({});
                    setTouched({});
                  }}
                >
                  Submit Another Inquiry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="demo-inquiry-form" noValidate>
                {error && (
                  <div className="form-error-banner" role="alert">
                    <AlertCircle size={16} />
                    <span>{error}</span>
                  </div>
                )}

                {/* Symmetrical Uniform Full-Width Fields Stack */}
                <div className="demo-fields-stack">
                  {/* Field 1: Institution Name (Required) */}
                  <div className="form-field">
                    <label htmlFor="input-institutionName">
                      <span>Institution / College Name *</span>
                    </label>
                    <input
                      id="input-institutionName"
                      type="text"
                      name="institutionName"
                      value={formData.institutionName}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      placeholder="e.g. Sri Chaitanya Junior College / Gayatri Junior College"
                      className={touched.institutionName && fieldErrors.institutionName ? "has-error" : ""}
                      autoComplete="organization"
                    />
                    {touched.institutionName && fieldErrors.institutionName && (
                      <span className="field-error-msg">
                        <AlertCircle size={12} /> {fieldErrors.institutionName}
                      </span>
                    )}
                  </div>

                  {/* Field 2: Contact Person Name (Required) */}
                  <div className="form-field">
                    <label htmlFor="input-fullName">
                      <span>Contact Person Name *</span>
                    </label>
                    <input
                      id="input-fullName"
                      type="text"
                      name="fullName"
                      value={formData.fullName}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      placeholder="e.g. Dr. K. Ramesh (Principal)"
                      className={touched.fullName && fieldErrors.fullName ? "has-error" : ""}
                      autoComplete="name"
                    />
                    {touched.fullName && fieldErrors.fullName && (
                      <span className="field-error-msg">
                        <AlertCircle size={12} /> {fieldErrors.fullName}
                      </span>
                    )}
                  </div>

                  {/* Field 3: Official Email (Required) */}
                  <div className="form-field">
                    <label htmlFor="input-email">
                      <span>Official Email ID *</span>
                    </label>
                    <input
                      id="input-email"
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      placeholder="e.g. principal@college.edu.in"
                      className={touched.email && fieldErrors.email ? "has-error" : ""}
                      autoComplete="email"
                    />
                    {touched.email && fieldErrors.email && (
                      <span className="field-error-msg">
                        <AlertCircle size={12} /> {fieldErrors.email}
                      </span>
                    )}
                  </div>

                  {/* Field 4: Phone / WhatsApp Number (Required) */}
                  <div className="form-field">
                    <label htmlFor="input-mobile">
                      <span>Mobile / WhatsApp Number *</span>
                    </label>
                    <input
                      id="input-mobile"
                      type="tel"
                      name="mobile"
                      value={formData.mobile}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      placeholder="e.g. 9876543210"
                      className={touched.mobile && fieldErrors.mobile ? "has-error" : ""}
                      autoComplete="tel"
                    />
                    {touched.mobile && fieldErrors.mobile && (
                      <span className="field-error-msg">
                        <AlertCircle size={12} /> {fieldErrors.mobile}
                      </span>
                    )}
                  </div>

                  {/* Field 5: Specific Requirements / Message (Optional) */}
                  <div className="form-field">
                    <label htmlFor="input-message">
                      <span>Specific Requirements or Questions (Optional)</span>
                    </label>
                    <textarea
                      id="input-message"
                      name="message"
                      rows={2}
                      value={formData.message}
                      onChange={handleChange}
                      placeholder="e.g. Interested in turnstile biometric attendance sync and automated UPI fee collection."
                    />
                  </div>
                </div>

                {/* Single Form Submit Button */}
                <button
                  type="submit"
                  className="demo-submit-btn"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <RefreshCw className="animate-spin" size={17} />
                      <span>Sending Request...</span>
                    </>
                  ) : (
                    <>
                      <Send size={16} />
                      <span>Send Demo Request</span>
                    </>
                  )}
                </button>

                <p className="privacy-micro-note">
                  By submitting, you agree to receive a 1-on-1 institutional product walkthrough. We strictly protect your privacy.
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
