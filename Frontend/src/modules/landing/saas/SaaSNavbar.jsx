import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, X, LogIn } from "lucide-react";
import ThemeToggle from "@/shared/components/ThemeToggle.jsx";
import brandCampus3d from "@/assets/sidebar-3d/board-academic-year.png";

export default function SaaSNavbar({
  brandName = "CMS Central",
  brandBadge = "",
  brandLogoUrl = "",
  portalButtonText = "Login",
  demoButtonText = "Book a Demo",
}) {
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const demoButtonLabel =
    !demoButtonText?.trim() || demoButtonText.trim() === "Contact & Request Demo"
      ? "Book a Demo"
      : demoButtonText.trim();

  const navSections = [
    { id: "overview", label: "Overview" },
    { id: "functionality", label: "College Modules" },
    { id: "specialties", label: "Specialties" },
    { id: "faq", label: "FAQ" },
    { id: "contact-demo", label: demoButtonLabel },
  ];

  const loginButtonLabel =
    !portalButtonText?.trim() || /find\s*my\s*campus/i.test(portalButtonText)
      ? "Login"
      : portalButtonText.trim();

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 24);
      if (
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 90
      ) {
        setActiveSection("contact-demo");
        return;
      }
      const scrollPos = window.scrollY + 130;
      const sectionIds = ["overview", "functionality", "specialties", "faq", "contact-demo"];
      for (let i = sectionIds.length - 1; i >= 0; i--) {
        const sec = document.getElementById(sectionIds[i]);
        if (sec && sec.offsetTop <= scrollPos) {
          setActiveSection(sectionIds[i]);
          break;
        }
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const scrollToSection = (id) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <>
      <header className={`saas-navbar-wrap ${scrolled ? "is-scrolled" : ""}`}>
        <div className="saas-nav-container">
          <div className="saas-nav-left">
            <a
              href="#overview"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection("overview");
              }}
              className="saas-nav-brand"
            >
              <div className="brand-icon-box">
                <img
                  src={brandLogoUrl || brandCampus3d}
                  alt={brandName}
                  className="brand-icon-3d"
                />
              </div>
              <div className="brand-text-group">
                <span className="brand-name">{brandName || "CMS Central"}</span>
                {brandBadge?.trim() && (
                  <span className="brand-badge-pill">{brandBadge.trim()}</span>
                )}
              </div>
            </a>

            <span className="nav-brand-divider" aria-hidden="true" />

            <nav className="saas-nav-links" aria-label="Main navigation">
              {navSections.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                    aria-current={isActive ? "location" : undefined}
                    className={`nav-link-btn ${isActive ? "is-active" : ""}`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="saas-nav-actions">
            <div className="nav-theme-toggle-wrap">
              <ThemeToggle variant="header" />
            </div>

            <button
              type="button"
              className="saas-btn-portal"
              onClick={() => navigate("/login")}
            >
              <LogIn size={15} aria-hidden="true" />
              <span>{loginButtonLabel}</span>
            </button>

            <button
              type="button"
              className="mobile-toggle-btn"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      {mobileMenuOpen && (
        <nav className="saas-mobile-menu" aria-label="Mobile navigation">
          {navSections.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className={`mobile-link ${isActive ? "is-active" : ""}`}
              >
                {item.label}
              </button>
            );
          })}
          <div className="mobile-menu-actions">
            <button
              type="button"
              className="mobile-btn-portal"
              onClick={() => {
                setMobileMenuOpen(false);
                navigate("/login");
              }}
            >
              <LogIn size={16} aria-hidden="true" />
              <span>{loginButtonLabel}</span>
            </button>
          </div>
        </nav>
      )}
    </>
  );
}
