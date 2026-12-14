import React from "react";
import { Link } from "react-router-dom";
import { Mail, Phone, MapPin, ShieldCheck, Lock, Layers } from "lucide-react";
import brandCampus3d from "@/assets/sidebar-3d/board-academic-year.png";

const SaaSFooter = ({
  brandName = "CMS Central",
  brandLogoUrl = "",
  portalButtonText = "Login",
  contactConfig,
  footerConfig,
  onOpenPrivacy,
}) => {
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
    <footer className="saas-footer-wrap">
      <div className="saas-footer-container">
        <div className="footer-main-grid">
          <div className="footer-brand-col footer-3d-panel">
            <div className="footer-logo">
              <div className="footer-icon-box">
                <img
                  src={brandLogoUrl || brandCampus3d}
                  alt={brandName}
                  className="footer-3d-logo"
                />
              </div>
              <span>{brandName}</span>
            </div>
            <p className="footer-tagline">{tagline}</p>
            {(email || phone || address || hours) ? (
              <div className="footer-contact-items">
                {email && (
                  <div>
                    <Mail size={14} aria-hidden="true" />
                    <span>{email}</span>
                  </div>
                )}
                {phone && (
                  <div>
                    <Phone size={14} aria-hidden="true" />
                    <span>{phone}</span>
                  </div>
                )}
                {address && (
                  <div>
                    <MapPin size={14} aria-hidden="true" />
                    <span>{address}</span>
                  </div>
                )}
                {hours && (
                  <div className="footer-hours-note">{hours}</div>
                )}
              </div>
            ) : (
              <div className="footer-contact-items">
                <div>
                  <Layers size={14} aria-hidden="true" />
                  <span>Multi-Campus Role Portals • Admin, Principal, Exam Cell, Staff &amp; Parent</span>
                </div>
              </div>
            )}
          </div>

          <div className="footer-links-col footer-3d-panel">
            <h4>College Modules</h4>
            <ul>
              <li>
                <a href="#functionality">Multi-Campus Core</a>
              </li>
              <li>
                <a href="#functionality">Admissions &amp; Certificates</a>
              </li>
              <li>
                <a href="#functionality">Attendance &amp; Staff HR</a>
              </li>
              <li>
                <a href="#functionality">Fees, UPI &amp; Accounts</a>
              </li>
              <li>
                <a href="#functionality">Exams, Hostel &amp; Transport</a>
              </li>
            </ul>
          </div>

          <div className="footer-links-col footer-3d-panel">
            <h4>Our Specialties</h4>
            <ul>
              <li>
                <a href="#specialties">Strict Campus Isolation</a>
              </li>
              <li>
                <a href="#specialties">Role-Routed Sign-In</a>
              </li>
              <li>
                <a href="#specialties">Connected Approvals</a>
              </li>
              <li>
                <a href="#specialties">Custom PDFs &amp; Themes</a>
              </li>
              <li>
                <a href="#faq">Questions &amp; Answers</a>
              </li>
            </ul>
          </div>

          <div className="footer-links-col footer-3d-panel">
            <h4>Access &amp; Privacy</h4>
            <ul>
              <li>
                <Link to="/login">{loginLabel} to Portal</Link>
              </li>
              <li>
                <a href="#contact-demo">Book a Live Demo</a>
              </li>
              <li>
                <a href="#overview">Back to Top</a>
              </li>
              <li>
                <button type="button" className="footer-link-btn" onClick={onOpenPrivacy}>
                  Institutional Privacy Policy
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom-bar">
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
            <button type="button" className="footer-link-btn" onClick={onOpenPrivacy}>
              Data Privacy
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default SaaSFooter;
