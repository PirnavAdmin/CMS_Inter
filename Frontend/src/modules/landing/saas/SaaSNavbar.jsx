import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, X, LogIn, CalendarCheck } from "lucide-react";
import { motion } from "framer-motion";
import ThemeToggle from "@/shared/components/ThemeToggle.jsx";
const BrandHubCrest = ({ size = 28 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="brand-crest-svg"
    aria-hidden="true"
  >
    <circle cx="20" cy="20" r="19" fill="url(#cmsNavGrad)" stroke="#4ade80" strokeOpacity="0.55" strokeWidth="1.4" />
    <path d="M12 14.5L20 9.5L28 14.5V16H12V14.5Z" fill="#ffffff" />
    <rect x="13.5" y="17.5" width="3" height="8" rx="0.8" fill="#dcfce7" />
    <rect x="18.5" y="17.5" width="3" height="8" rx="0.8" fill="#ffffff" />
    <rect x="23.5" y="17.5" width="3" height="8" rx="0.8" fill="#dcfce7" />
    <rect x="11" y="26.8" width="18" height="2.4" rx="1.2" fill="#4ade80" />
    <circle cx="8.5" cy="20" r="2.2" fill="#86efac" />
    <circle cx="31.5" cy="20" r="2.2" fill="#86efac" />
    <circle cx="20" cy="31.8" r="2" fill="#86efac" />
    <path d="M10.7 20H13.2M26.8 20H29.3M20 29.2V30" stroke="#86efac" strokeWidth="1.2" strokeLinecap="round" />
    <defs>
      <linearGradient id="cmsNavGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
        <stop stopColor="#1e4620" />
        <stop offset="1" stopColor="#2f6b33" />
      </linearGradient>
    </defs>
  </svg>
);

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
  const navHeightRef = useRef(68);
  const clickLockRef = useRef({ id: null, targetTop: 0, until: 0 });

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
    { id: "contact-demo", label: demoButtonLabel, isDemo: true },
  ];

  const loginButtonLabel =
    !portalButtonText?.trim() || /find\s*my\s*campus/i.test(portalButtonText)
      ? "Login"
      : portalButtonText.trim();

  const syncHeaderMetrics = useCallback(() => {
    const headerEl = headerRef.current;
    if (!headerEl) return 68;
    const h = Math.ceil(headerEl.getBoundingClientRect().height);
    if (h > 0) {
      navHeightRef.current = h;
      document.documentElement.style.setProperty("--saas-nav-height", `${h}px`);
      document.documentElement.style.setProperty("--saas-nav-offset", `${h}px`);
    }
    return navHeightRef.current;
  }, []);

  const computeActiveSection = useCallback(() => {
    const scrollY = window.scrollY || window.pageYOffset || 0;
    setScrolled(scrollY > 10);

    const now = performance.now();
    if (clickLockRef.current.id) {
      const arrived = Math.abs(scrollY - clickLockRef.current.targetTop) <= 3;
      if (!arrived && now < clickLockRef.current.until) {
        return;
      }
      clickLockRef.current = { id: null, targetTop: 0, until: 0 };
    }

    if (scrollY <= 12) {
      setActiveSection("overview");
      return;
    }

    const navHeight = navHeightRef.current || 66;
    const vh = window.innerHeight || 900;
    const readingLine = navHeight + Math.min(Math.max((vh - navHeight) * 0.28, 36), 190);

    const docEl = document.documentElement;
    const atBottom = Math.ceil(vh + scrollY) >= docEl.scrollHeight - 24;
    if (atBottom) {
      const lastEl = document.getElementById("contact-demo");
      if (lastEl && lastEl.getBoundingClientRect().top <= vh * 0.85) {
        setActiveSection("contact-demo");
        return;
      }
    }

    let currentId = SECTION_IDS[0];
    let bestOverlap = -1;
    let bestOverlapId = SECTION_IDS[0];
    for (let i = 0; i < SECTION_IDS.length; i++) {
      const sec = document.getElementById(SECTION_IDS[i]);
      if (!sec) continue;
      const rect = sec.getBoundingClientRect();
      if (rect.top <= readingLine && rect.bottom > navHeight + 12) {
        currentId = SECTION_IDS[i];
      }
      const visiblePx = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, navHeight));
      if (visiblePx > bestOverlap) {
        bestOverlap = visiblePx;
        bestOverlapId = SECTION_IDS[i];
      }
    }
    setActiveSection(currentId || bestOverlapId);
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

    let io;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        () => {
          computeActiveSection();
        },
        { threshold: [0, 0.25, 0.5, 0.75] }
      );
      SECTION_IDS.forEach((id) => {
        const el = document.getElementById(id);
        if (el) io.observe(el);
      });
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
      clickLockRef.current = { id: null, targetTop: 0, until: 0 };
      computeActiveSection();
    };

    const onWheelOrTouch = () => {
      if (clickLockRef.current.id) {
        clickLockRef.current = { id: null, targetTop: 0, until: 0 };
      }
    };

    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    window.addEventListener("scrollend", releaseClickLock, { passive: true });
    window.addEventListener("wheel", onWheelOrTouch, { passive: true });
    window.addEventListener("touchstart", onWheelOrTouch, { passive: true });

    return () => {
      if (ro) ro.disconnect();
      if (io) io.disconnect();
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
    const targetTop = Math.max(
      0,
      Math.round((window.scrollY || 0) + el.getBoundingClientRect().top - navHeight)
    );
    setActiveSection(id);
    clickLockRef.current = { id, targetTop, until: performance.now() + 900 };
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
          <a
            href="#overview"
            onClick={(e) => scrollToSection("overview", e)}
            className="saas-nav-brand"
          >
            <div className="brand-icon-box">
              {brandLogoUrl ? (
                <img
                  src={brandLogoUrl}
                  alt={brandName}
                  className="brand-icon-3d is-custom"
                />
              ) : (
                <BrandHubCrest size={38} />
              )}
            </div>
            <div className="brand-text-group">
              <span className="brand-name">{brandName || "CMS Central"}</span>
              {brandBadge?.trim() && (
                <span className="brand-badge-pill">{brandBadge.trim()}</span>
              )}
            </div>
          </a>

          <nav className="saas-nav-links" aria-label="Main navigation">
            {navSections.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => scrollToSection(item.id, e)}
                  aria-current={isActive ? "true" : "false"}
                  className={`nav-link-btn ${isActive ? "is-active" : ""} ${item.isDemo ? "is-demo-pill" : ""}`}
                >
                  {item.isDemo && <CalendarCheck size={13} aria-hidden="true" />}
                  <span>{item.label}</span>
                  {isActive && !item.isDemo && (
                    <motion.span
                      layoutId="saasNavIndicator"
                      className="saas-nav-indicator"
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    />
                  )}
                </a>
              );
            })}
          </nav>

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
