import React from "react";
import { Link } from "react-router-dom";
import { Mail, Phone, MapPin, ShieldCheck, Lock, Layers, ChevronRight, Clock } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
const FooterHubCrest = () => (
  <svg
    width="36"
    height="36"
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="brand-crest-svg"
    aria-hidden="true"
  >
    <circle cx="20" cy="20" r="19" fill="#173819" stroke="#4ade80" strokeOpacity="0.6" strokeWidth="1.4" />
    <path d="M12 14.5L20 9.5L28 14.5V16H12V14.5Z" fill="#ffffff" />
    <rect x="13.5" y="17.5" width="3" height="8" rx="0.8" fill="#dcfce7" />
    <rect x="18.5" y="17.5" width="3" height="8" rx="0.8" fill="#ffffff" />
    <rect x="23.5" y="17.5" width="3" height="8" rx="0.8" fill="#dcfce7" />
    <rect x="11" y="26.8" width="18" height="2.4" rx="1.2" fill="#4ade80" />
    <circle cx="8.5" cy="20" r="2.2" fill="#86efac" />
    <circle cx="31.5" cy="20" r="2.2" fill="#86efac" />
    <circle cx="20" cy="31.8" r="2" fill="#86efac" />
  </svg>
);

const SaaSFooter = ({
  brandName = "CMS Central",
  brandLogoUrl = "",
  portalButtonText = "Login",
  contactConfig,
  footerConfig,
  onOpenPrivacy,
}) => {
  const shouldReduce = useReducedMotion();
  const c = contactConfig || {};
  const f = footerConfig || {};
  const email = c.email || c.salesEmail || "";
  const phone = c.helpline || c.phone || "";
  const address = c.address || "";
  const hours = c.hours || "";
  const tagline =
    f.tagline?.trim() ||
    "Multi-college and multi-campus management software supporting MPC, BiPC, CEC, MEC, and HEC academic groups, fee ledgers, moderated exam workflows, and campus portals.";
  const copyrightNote = f.copyrightNote?.trim() || "Built for real college operations.";
  const year = new Date().getFullYear();

  const loginLabel =
    !portalButtonText?.trim() || /find\s*my\s*campus/i.test(portalButtonText)
      ? "Login"
      : portalButtonText.trim();

  return (
    <motion.footer
      className="saas-master-footer"
      initial={shouldReduce ? false : { opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="saas-footer-container">
        <div className="saas-footer-grid">
          <div className="footer-brand-col">
            <div className="footer-logo">
              <div className="footer-icon-box">
                {brandLogoUrl ? (
                  <img
                    src={brandLogoUrl}
                    alt={brandName}
                    className="footer-3d-logo is-custom"
                  />
                ) : (
                  <FooterHubCrest />
                )}
              </div>
              <span>{brandName}</span>
            </div>
            <p className="footer-tagline">{tagline}</p>
            {(email || phone || address || hours) ? (
              <div className="footer-contact-items">
                {email && (
                  <div className="footer-contact-row">
                    <Mail size={15} className="footer-contact-icon" aria-hidden="true" />
                    <a href={`mailto:${email}`}>{email}</a>
                  </div>
                )}
                {phone && (
                  <div className="footer-contact-row">
                    <Phone size={15} className="footer-contact-icon" aria-hidden="true" />
                    <a href={`tel:${phone.replace(/[^+\d]/g, "")}`}>{phone}</a>
                  </div>
                )}
                {address && (
                  <div className="footer-contact-row">
                    <MapPin size={15} className="footer-contact-icon" aria-hidden="true" />
                    <span>{address}</span>
                  </div>
                )}
                {hours && (
                  <div className="footer-hours-card">
                    <Clock size={14} className="footer-contact-icon" aria-hidden="true" />
                    <span>{hours}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="footer-contact-items">
                <div className="footer-contact-row">
                  <Layers size={15} className="footer-contact-icon" aria-hidden="true" />
                  <span>Multi-Campus Role Portals • Admin, Principal, Exam Cell, Staff &amp; Parent</span>
                </div>
              </div>
            )}
          </div>

          <div className="footer-links-col">
            <h2 className="footer-col-title">College Modules</h2>
            <ul>
              <li>
                <a href="#functionality" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Multi-Campus Core</span>
                </a>
              </li>
              <li>
                <a href="#functionality" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Admissions &amp; Certificates</span>
                </a>
              </li>
              <li>
                <a href="#functionality" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Attendance &amp; Fees</span>
                </a>
              </li>
              <li>
                <a href="#functionality" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Exams, Hostel &amp; Fleet</span>
                </a>
              </li>
            </ul>
          </div>

          <div className="footer-links-col">
            <h2 className="footer-col-title">Our Specialties</h2>
            <ul>
              <li>
                <a href="#specialties" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Strict Campus Isolation</span>
                </a>
              </li>
              <li>
                <a href="#specialties" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Role-Routed Sign-In</span>
                </a>
              </li>
              <li>
                <a href="#specialties" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Connected Approvals</span>
                </a>
              </li>
              <li>
                <a href="#faq" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Questions &amp; Answers</span>
                </a>
              </li>
            </ul>
          </div>

          <div className="footer-links-col">
            <h2 className="footer-col-title">Access &amp; Privacy</h2>
            <ul>
              <li>
                <Link to="/login" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>{loginLabel} to Portal</span>
                </Link>
              </li>
              <li>
                <a href="#contact-demo" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Book a Live Demo</span>
                </a>
              </li>
              <li>
                <a href="#overview" className="footer-nav-link">
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Back to Top</span>
                </a>
              </li>
              <li>
                <button type="button" className="footer-nav-link" onClick={onOpenPrivacy}>
                  <ChevronRight size={14} className="footer-link-chevron" aria-hidden="true" />
                  <span>Institutional Privacy Policy</span>
                </button>
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div className="footer-bottom-band">
        <div className="saas-footer-bottom-bar">
          <span>
            &copy; {year} {brandName}. {copyrightNote}
          </span>
          <div className="footer-security-pills">
            <span>
              <ShieldCheck size={14} aria-hidden="true" /> Campus-Scoped Isolation
            </span>
            <span>
              <Lock size={14} aria-hidden="true" /> Role-Based Permissions
            </span>
            <button type="button" className="footer-privacy-pill" onClick={onOpenPrivacy}>
              Data Privacy
            </button>
          </div>
        </div>
      </div>
    </motion.footer>
  );
};

export default SaaSFooter;
