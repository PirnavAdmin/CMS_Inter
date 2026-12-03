import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Building2,
  Menu,
  X,
  Sparkles,
  LogIn,
} from "lucide-react";
import ThemeToggle from "@/shared/components/ThemeToggle.jsx";

const BASE_NAV_SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "feasibility", label: "Feasibility" },
  { id: "functionality", label: "Functionality" },
  { id: "specialties", label: "Specialties" },
  { id: "faq", label: "FAQ" },
  { id: "contact-demo", label: "Contact & Request Demo", isCta: true },
];

export default function SaaSNavbar({
  brandName = "CMS Central",
  brandBadge = "",
  brandLogoUrl = "",
  portalButtonText = "Login",
  demoButtonText = "Contact & Request Demo",
}) {
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navSections = BASE_NAV_SECTIONS.map((item) =>
    item.isCta ? { ...item, label: demoButtonText?.trim() || item.label } : item
  );
  const loginButtonLabel = !portalButtonText?.trim() || /find\s*my\s*campus/i.test(portalButtonText)
    ? "Login"
    : portalButtonText.trim();

  useEffect(() => {
    const handleScroll = () => {
      // 1. Sticky header appearance threshold
      const scrollY = window.scrollY;
      setScrolled(scrollY > 40);

      // 2. Accurate active section tracking with getBoundingClientRect
      let currentSection = BASE_NAV_SECTIONS[0].id;

      for (let i = 0; i < BASE_NAV_SECTIONS.length; i++) {
        const item = BASE_NAV_SECTIONS[i];
        const element = document.getElementById(item.id);
        if (element) {
          const rect = element.getBoundingClientRect();
          // Active when section top reaches the upper half of viewport and bottom is still visible
          if (rect.top <= window.innerHeight * 0.45 && rect.bottom >= 80) {
            currentSection = item.id;
          }
        }
      }

      // If scrolled near bottom of page, activate contact-demo
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 90) {
        currentSection = "contact-demo";
      }

      setActiveSection(currentSection);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToSection = (id) => {
    setMobileMenuOpen(false);
    setActiveSection(id);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <header className={`saas-navbar-wrap ${scrolled ? "is-scrolled" : ""}`}>
      <div className="saas-nav-container">
        {/* Left: Platform Brand (Configurable - defaults to CMS Central) */}
        <a
          href="#overview"
          onClick={(e) => {
            e.preventDefault();
            scrollToSection("overview");
          }}
          className="saas-nav-brand"
        >
          <div className="brand-icon-box">
            {brandLogoUrl ? (
              <img src={brandLogoUrl} alt={brandName} className="brand-logo-img" />
            ) : (
              <Building2 size={22} className="brand-icon" />
            )}
          </div>
          <div className="brand-text-group">
            <span className="brand-name">{brandName || "CMS Central"}</span>
            {brandBadge?.trim() && <span className="brand-badge-pill">{brandBadge.trim()}</span>}
          </div>
        </a>

        {/* Center: Navigation Links with Exact Length & Alignments */}
        {/* "Contact & Request Demo" is placed right next to "Specialties" */}
        <nav className="saas-nav-links" aria-label="Main Navigation">
          {navSections.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                aria-current={isActive ? "location" : undefined}
                className={`nav-link-btn ${isActive ? "is-active" : ""} ${item.isCta ? "is-nav-cta" : ""}`}
              >
                {item.isCta && <Sparkles size={14} className="nav-cta-sparkle" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Direct Login & Theme Toggle */}
        <div className="saas-nav-actions">
          {/* Universal Theme Toggle */}
          <div className="nav-theme-toggle-wrap">
            <ThemeToggle variant="header" />
          </div>

          {/* Direct Portal Login Button (Desktop) */}
          <button
            type="button"
            className="saas-btn-portal"
            onClick={() => navigate("/login")}
            title="Sign in to your portal"
          >
            <LogIn size={16} />
            <span>{loginButtonLabel}</span>
          </button>

          {/* Mobile Hamburger Toggle (Strictly hidden on desktop via CSS) */}
          <button
            type="button"
            className="mobile-toggle-btn"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="saas-mobile-menu">
          {navSections.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToSection(item.id)}
              className={`mobile-link ${activeSection === item.id ? "is-active" : ""} ${item.isCta ? "is-mobile-cta" : ""}`}
            >
              {item.isCta && <Sparkles size={16} className="inline mr-2" />}
              {item.label}
            </button>
          ))}
          <div className="mobile-menu-divider" />
          <button
            type="button"
            className="mobile-btn-portal"
            onClick={() => {
              setMobileMenuOpen(false);
              navigate("/login");
            }}
          >
            <LogIn size={16} /> {loginButtonLabel}
          </button>
        </div>
      )}
    </header>
  );
}
