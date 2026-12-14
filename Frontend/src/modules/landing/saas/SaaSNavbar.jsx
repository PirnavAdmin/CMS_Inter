import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, X, LogIn } from "lucide-react";
import ThemeToggle from "@/shared/components/ThemeToggle.jsx";
import brandCampus3d from "@/assets/sidebar-3d/board-academic-year.png";

const SECTION_IDS = ["overview", "functionality", "specialties", "faq", "contact-demo"];

export default function SaaSNavbar({
  brandName = "CMS Central",
  brandBadge = "",
  brandLogoUrl = "",
  portalButtonText = "Login",
  demoButtonText = "Book a Demo",
  navLabels = {},
}) {
  const navigate = useNavigate();
  const headerRef = useRef(null);
  const navHeightRef = useRef(64);
  const clickLockRef = useRef({ id: null, until: 0 });

  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const demoButtonLabel =
    !demoButtonText?.trim() || demoButtonText.trim() === "Contact & Request Demo"
      ? "Book a Demo"
      : demoButtonText.trim();

  const navSections = [
    { id: "overview", label: navLabels?.overview?.trim() || "Overview" },
    { id: "functionality", label: navLabels?.modules?.trim() || "College Modules" },
    { id: "specialties", label: navLabels?.specialties?.trim() || "Specialties" },
    { id: "faq", label: navLabels?.faq?.trim() || "FAQ" },
    { id: "contact-demo", label: demoButtonLabel },
  ];

  const loginButtonLabel =
    !portalButtonText?.trim() || /find\s*my\s*campus/i.test(portalButtonText)
      ? "Login"
      : portalButtonText.trim();

  const syncHeaderMetrics = useCallback(() => {
    const headerEl = headerRef.current;
    if (!headerEl) return 64;
    const h = Math.ceil(headerEl.getBoundingClientRect().height);
    if (h > 0) {
      navHeightRef.current = h;
      document.documentElement.style.setProperty("--saas-nav-height", `${h}px`);
      document.documentElement.style.setProperty("--saas-nav-offset", `${h + 12}px`);
    }
    return navHeightRef.current;
  }, []);

  const computeActiveSection = useCallback(() => {
    const scrollY = window.scrollY || window.pageYOffset || 0;
    setScrolled(scrollY > 20);

    const now = performance.now();
    if (clickLockRef.current.id && now < clickLockRef.current.until) {
      return;
    }
    clickLockRef.current.id = null;

    if (scrollY <= 14) {
      setActiveSection("overview");
      return;
    }

    const navHeight = navHeightRef.current || 64;
    const readingLine = navHeight + Math.min(Math.max(window.innerHeight * 0.22, 32), 116);

    const docEl = document.documentElement;
    const atBottom = window.innerHeight + scrollY >= docEl.scrollHeight - 10;
    if (atBottom) {
      const lastEl = document.getElementById("contact-demo");
      if (lastEl && lastEl.getBoundingClientRect().top <= window.innerHeight * 0.65) {
        setActiveSection("contact-demo");
        return;
      }
    }

    let currentId = SECTION_IDS[0];
    for (let i = 0; i < SECTION_IDS.length; i++) {
      const sec = document.getElementById(SECTION_IDS[i]);
      if (!sec) continue;
      const rect = sec.getBoundingClientRect();
      if (rect.top <= readingLine && rect.bottom > navHeight + 16) {
        currentId = SECTION_IDS[i];
      }
    }
    setActiveSection(currentId);
  }, []);

  useEffect(() => {
    syncHeaderMetrics();
    computeActiveSection();

    let ro;
    if (typeof ResizeObserver !== "undefined" && headerRef.current) {
      ro = new ResizeObserver(() => {
        syncHeaderMetrics();
        computeActiveSection();
      });
      ro.observe(headerRef.current);
    }

    let rafId = 0;
    const onScrollOrResize = () => {
      if (window.innerWidth > 1024) {
        setMobileMenuOpen(false);
      }
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        syncHeaderMetrics();
        computeActiveSection();
      });
    };

    const releaseClickLock = () => {
      clickLockRef.current.until = 0;
      clickLockRef.current.id = null;
      computeActiveSection();
    };

    const onWheelOrTouch = () => {
      if (clickLockRef.current.id) {
        clickLockRef.current.until = 0;
        clickLockRef.current.id = null;
      }
    };

    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    window.addEventListener("scrollend", releaseClickLock, { passive: true });
    window.addEventListener("wheel", onWheelOrTouch, { passive: true });
    window.addEventListener("touchstart", onWheelOrTouch, { passive: true });

    return () => {
      if (ro) ro.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scrollend", releaseClickLock);
      window.removeEventListener("wheel", onWheelOrTouch);
      window.removeEventListener("touchstart", onWheelOrTouch);
      document.documentElement.style.removeProperty("--saas-nav-height");
      document.documentElement.style.removeProperty("--saas-nav-offset");
    };
  }, [syncHeaderMetrics, computeActiveSection]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const scrollToSection = (id, e) => {
    if (e) e.preventDefault();
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (!el) return;

    const navHeight = syncHeaderMetrics();
    setActiveSection(id);
    clickLockRef.current = { id, until: performance.now() + 900 };

    const targetTop = Math.max(
      0,
      Math.round((window.scrollY || 0) + el.getBoundingClientRect().top - (navHeight + 10))
    );
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    window.scrollTo({
      top: targetTop,
      behavior: prefersReduced ? "auto" : "smooth",
    });

    if (typeof el.focus === "function") {
      el.focus({ preventScroll: true });
    }
  };

  return (
    <>
      <header ref={headerRef} className={`saas-navbar-wrap ${scrolled ? "is-scrolled" : ""}`}>
        <div className="saas-nav-container">
          <div className="saas-nav-left">
            <a
              href="#overview"
              onClick={(e) => scrollToSection("overview", e)}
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
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    onClick={(e) => scrollToSection(item.id, e)}
                    aria-current={isActive ? "true" : "false"}
                    className={`nav-link-btn ${isActive ? "is-active" : ""}`}
                  >
                    {item.label}
                  </a>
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
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => scrollToSection(item.id, e)}
                aria-current={isActive ? "true" : "false"}
                className={`mobile-link ${isActive ? "is-active" : ""}`}
              >
                {item.label}
              </a>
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
