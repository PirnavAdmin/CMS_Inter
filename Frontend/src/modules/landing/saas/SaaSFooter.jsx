import React from "react";
import { Link } from "react-router-dom";
import { Building2, ShieldCheck, Mail, Phone, MapPin, Lock, LogIn } from "lucide-react";

export default function SaaSFooter({
  brandName = "CMS Central",
  brandLogoUrl = "",
  portalButtonText = "Login",
  contactConfig = {},
}) {
  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  const helpline = contactConfig.helpline || "+91 9908364909 / +91 9398649798";
  const email = contactConfig.email || "sales@cmscentral.com";
  const address = contactConfig.address || "Educational Tech District, Hyderabad / Vijayawada";
  const loginButtonLabel = !portalButtonText?.trim() || /find\s*my\s*campus/i.test(portalButtonText)
    ? "Login"
    : portalButtonText.trim();

  return (
    <footer className="saas-footer-wrap">
      <div className="saas-container">
        {/* Top Pre-Footer Callout */}
        <div className="pre-footer-banner saas-reveal">
          <div>
            <h3>Ready to Modernize Your Intermediate College?</h3>
            <p>Join autonomous intermediate institutions that run on {brandName} Cloud ERP.</p>
          </div>
          <div className="pre-footer-actions">
            <Link to="/login" className="footer-btn-primary">
              <LogIn size={16} /> {loginButtonLabel}
            </Link>
          </div>
        </div>

        {/* Main Footer Links Grid */}
        <div className="footer-main-grid saas-reveal">
          {/* Col 1: Platform Brand */}
          <div className="footer-brand-col">
            <div className="footer-logo">
              {brandLogoUrl ? (
                <img src={brandLogoUrl} alt={brandName} className="brand-logo-img" />
              ) : (
                <Building2 size={24} className="logo-icon" />
              )}
              <span>{brandName}</span>
            </div>
            <p className="footer-tagline">
              The Next-Generation Intermediate College Management Operating System. Powering academic excellence, zero fee cash leakage, and synchronized operations.
            </p>
            <div className="footer-contact-items">
              <div><Mail size={14} /> {email}</div>
              <div><Phone size={14} /> {helpline}</div>
              <div><MapPin size={14} /> {address}</div>
            </div>
          </div>

          {/* Col 2: Core Functionalities */}
          <div className="footer-links-col">
            <h4>Core Functionality</h4>
            <ul>
              <li><a href="#functionality" onClick={(e) => { e.preventDefault(); scrollToSection("functionality"); }}>Admissions &amp; SIS</a></li>
              <li><a href="#functionality" onClick={(e) => { e.preventDefault(); scrollToSection("functionality"); }}>Biometric Attendance</a></li>
              <li><a href="#functionality" onClick={(e) => { e.preventDefault(); scrollToSection("functionality"); }}>Exams &amp; Gradebook</a></li>
              <li><a href="#functionality" onClick={(e) => { e.preventDefault(); scrollToSection("functionality"); }}>Dynamic Fee Engine</a></li>
              <li><a href="#functionality" onClick={(e) => { e.preventDefault(); scrollToSection("functionality"); }}>Multi-Campus Command</a></li>
            </ul>
          </div>

          {/* Col 3: Feasibility & Platform */}
          <div className="footer-links-col">
            <h4>Platform Feasibility</h4>
            <ul>
              <li><a href="#feasibility" onClick={(e) => { e.preventDefault(); scrollToSection("feasibility"); }}>Zero Server Overhead</a></li>
              <li><a href="#feasibility" onClick={(e) => { e.preventDefault(); scrollToSection("feasibility"); }}>7-Day Rapid Onboarding</a></li>
              <li><a href="#feasibility" onClick={(e) => { e.preventDefault(); scrollToSection("feasibility"); }}>Cost Feasibility &amp; ROI</a></li>
              <li><a href="#feasibility" onClick={(e) => { e.preventDefault(); scrollToSection("feasibility"); }}>Universal Device Access</a></li>
              <li><a href="#contact-demo" onClick={(e) => { e.preventDefault(); scrollToSection("contact-demo"); }}>Corporate Consultation</a></li>
            </ul>
          </div>

          {/* Col 4: Client Portal Redirection */}
          <div className="footer-links-col">
            <h4>Client Access</h4>
            <ul>
              <li><Link to="/login">Login to Portal</Link></li>
              <li><Link to="/login">Staff &amp; Student Direct Login</Link></li>
              <li><a href="#contact-demo" onClick={(e) => { e.preventDefault(); scrollToSection("contact-demo"); }}>Contact Sales Team</a></li>
              <li><a href="#feasibility" onClick={(e) => { e.preventDefault(); scrollToSection("feasibility"); }}>Data Sovereignty Guarantee</a></li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar: Copyright & Compliance */}
        <div className="footer-bottom-bar">
          <p>© {new Date().getFullYear()} {brandName} Enterprise Cloud ERP. All rights reserved.</p>
          <div className="footer-security-pills">
            <span><ShieldCheck size={14} /> 100% Tenant Data Isolation</span>
            <span><Lock size={14} /> TLS 1.3 &amp; AES-256 Encrypted</span>
            <span>99.9% High Availability SLA</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
