import React, { useState, useEffect, useRef } from "react";
import WhatsAppIcon from "@/shared/components/WhatsAppIcon.jsx";
import SaaSNavbar from "./SaaSNavbar.jsx";
import SaaSHeroSection from "./SaaSHeroSection.jsx";
import SaaSApplicationFeasibility from "./SaaSApplicationFeasibility.jsx";
import SaaSFunctionalitySuite from "./SaaSFunctionalitySuite.jsx";
import SaaSSpecialtiesGrid from "./SaaSSpecialtiesGrid.jsx";
import SaaSFAQSection from "./SaaSFAQSection.jsx";
import SaaSContactDemoSection from "./SaaSContactDemoSection.jsx";
import SaaSFooter from "./SaaSFooter.jsx";
import SaaSCustomElementsDisplay from "./SaaSCustomElementsDisplay.jsx";
import landingPageApi from "@/api/landingPageApi.js";
import { buildWhatsAppUrl } from "./whatsappUtils.js";
import "./SaaSLandingPage.css";

const LANDING_CONFIG_CACHE_KEY = "cms_saas_landing_config_v1";
const LANDING_CONFIG_UPDATED_KEY = "cms_saas_landing_config_updated_at";

const DEFAULT_LANDING_CONFIG = {
  brandName: "CMS Central",
  brandBadge: "Cloud ERP",
  brandLogoUrl: "",
  portalButtonText: "Login",
  demoButtonText: "Contact & Request Demo",
  hero: {
    badge: "Complete Intermediate College Management Platform",
    headline: "The Complete College Management Software for Intermediate Colleges",
    subtext:
      "Run your entire intermediate college smoothly without paperwork or administrative confusion. CMS Central unifies student admissions, attendance & leave tracking, dynamic UPI QR / Razorpay fee collections, timetable scheduling, and board examination grading into one secure platform.",
    ctaText: "Explore Application Features",
    trustBullets: [
      "Instant 3-Sec Parent SMS Alerts",
      "100% Cashless Fee Collections",
      "Pre-Built for Intermediate Streams (MPC, BiPC, CEC, MEC, HEC)",
    ],
  },
  feasibility: {
    timeline: "7 Days Turnkey",
    uptime: "99.9% Uptime SLA",
    hardware: "0 Local Servers",
    isolation: "100% Isolated Data",
  },
  modules: {},
  contact: {
    helpline: "+91 9908364909 / +91 9398649798",
    email: "sales@cmscentral.com",
    whatsappNumber: "+91 9908364909",
    whatsappMessage: "Hello, I am interested in scheduling a 1-on-1 demo of CMS Central for our Intermediate College.",
    address: "Educational Tech District, Hyderabad / Vijayawada",
    hours: "Monday – Saturday: 9:00 AM – 6:00 PM IST",
  },
  faqs: [],
  customItems: {
    branding: [],
    hero: [],
    feasibility: [],
    modules: [],
    faq: [],
    contact: [],
  },
};

function readCachedLandingConfig() {
  try {
    const raw = window.sessionStorage?.getItem(LANDING_CONFIG_CACHE_KEY);
    if (!raw) return DEFAULT_LANDING_CONFIG;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return DEFAULT_LANDING_CONFIG;
    return {
      ...DEFAULT_LANDING_CONFIG,
      ...parsed,
      hero: { ...DEFAULT_LANDING_CONFIG.hero, ...(parsed.hero || {}) },
      feasibility: { ...DEFAULT_LANDING_CONFIG.feasibility, ...(parsed.feasibility || {}) },
      modules: { ...(parsed.modules || {}) },
      contact: { ...DEFAULT_LANDING_CONFIG.contact, ...(parsed.contact || {}) },
      customItems: { ...DEFAULT_LANDING_CONFIG.customItems, ...(parsed.customItems || {}) },
    };
  } catch {
    return DEFAULT_LANDING_CONFIG;
  }
}

export default function SaaSLandingPage() {
  const [landingConfig, setLandingConfig] = useState(readCachedLandingConfig);
  const landingRootRef = useRef(null);

  // 1. Fetch Landing Page Configuration immediately + listen for live Super Admin updates
  useEffect(() => {
    let active = true;

    async function loadConfig() {
      try {
        const data = await landingPageApi.getPublicConfig();
        if (!active || !data) return;

        let parsedHeaderBrand = {};
        if (data.headerBrandJson || data.HeaderBrandJson) {
          try {
            parsedHeaderBrand = JSON.parse(data.headerBrandJson || data.HeaderBrandJson);
          } catch {
            // Ignore JSON parse errors
          }
        }

        setLandingConfig((prev) => {
          const hasSaasBrandConfig = Boolean(parsedHeaderBrand && typeof parsedHeaderBrand === "object" && Object.keys(parsedHeaderBrand).length > 0);
          if (!hasSaasBrandConfig) {
            return prev;
          }

          const rawPortalText = parsedHeaderBrand.portalButtonText?.trim();
          const normalizedPortalText =
            !rawPortalText || /find\s*my\s*campus/i.test(rawPortalText) ? "Login" : rawPortalText;

          const nextConfig = {
            ...DEFAULT_LANDING_CONFIG,
            brandName: parsedHeaderBrand.brandName?.trim() || data.collegeName?.trim() || DEFAULT_LANDING_CONFIG.brandName,
            brandBadge: parsedHeaderBrand.brandBadge?.trim() ?? DEFAULT_LANDING_CONFIG.brandBadge,
            brandLogoUrl: parsedHeaderBrand.brandLogoUrl ?? data.headerLogo ?? DEFAULT_LANDING_CONFIG.brandLogoUrl,
            portalButtonText: normalizedPortalText,
            demoButtonText: parsedHeaderBrand.demoButtonText?.trim() || DEFAULT_LANDING_CONFIG.demoButtonText,
            hero: {
              ...DEFAULT_LANDING_CONFIG.hero,
              badge: parsedHeaderBrand.hero?.badge?.trim() || data.landingBadge?.trim() || DEFAULT_LANDING_CONFIG.hero.badge,
              headline: parsedHeaderBrand.hero?.headline?.trim() || data.landingHeadline?.trim() || DEFAULT_LANDING_CONFIG.hero.headline,
              subtext: parsedHeaderBrand.hero?.subtext?.trim() || data.landingDescription?.trim() || DEFAULT_LANDING_CONFIG.hero.subtext,
              ctaText: parsedHeaderBrand.hero?.ctaText?.trim() || DEFAULT_LANDING_CONFIG.hero.ctaText,
              trustBullets:
                Array.isArray(parsedHeaderBrand.hero?.trustBullets) && parsedHeaderBrand.hero.trustBullets.some(Boolean)
                  ? parsedHeaderBrand.hero.trustBullets
                  : DEFAULT_LANDING_CONFIG.hero.trustBullets,
            },
            feasibility: {
              ...DEFAULT_LANDING_CONFIG.feasibility,
              ...(parsedHeaderBrand.feasibility || {}),
            },
            modules: {
              ...(parsedHeaderBrand.modules || {}),
            },
            contact: {
              ...DEFAULT_LANDING_CONFIG.contact,
              helpline: data.contactPhone?.trim() || parsedHeaderBrand.contact?.helpline?.trim() || DEFAULT_LANDING_CONFIG.contact.helpline,
              email: data.contactEmail?.trim() || parsedHeaderBrand.contact?.email?.trim() || DEFAULT_LANDING_CONFIG.contact.email,
              whatsappNumber: parsedHeaderBrand.contact?.whatsappNumber?.trim() || DEFAULT_LANDING_CONFIG.contact.whatsappNumber,
              whatsappMessage: parsedHeaderBrand.contact?.whatsappMessage?.trim() || DEFAULT_LANDING_CONFIG.contact.whatsappMessage,
              address: data.contactAddress?.trim() || parsedHeaderBrand.contact?.address?.trim() || DEFAULT_LANDING_CONFIG.contact.address,
              hours: parsedHeaderBrand.contact?.hours?.trim() || data.officeHours?.trim() || DEFAULT_LANDING_CONFIG.contact.hours,
            },
            faqs: Array.isArray(parsedHeaderBrand.faqs) && parsedHeaderBrand.faqs.length > 0 ? parsedHeaderBrand.faqs : DEFAULT_LANDING_CONFIG.faqs,
            customItems: {
              ...DEFAULT_LANDING_CONFIG.customItems,
              ...(parsedHeaderBrand.customItems || {}),
            },
          };

          if (JSON.stringify(prev) === JSON.stringify(nextConfig)) {
            return prev;
          }

          try {
            window.sessionStorage?.setItem(LANDING_CONFIG_CACHE_KEY, JSON.stringify(nextConfig));
          } catch {
            // Ignore storage quota errors
          }

          return nextConfig;
        });
      } catch (err) {
        console.warn("Using cached/default configuration for SaaS landing page:", err);
      }
    }

    loadConfig();

    let channel;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel("cms-landing-config");
        channel.onmessage = (event) => {
          if (event?.data?.type === "landing-config-updated") {
            loadConfig();
          }
        };
      }
    } catch {
      // Ignore BroadcastChannel errors
    }

    const handleStorage = (e) => {
      if (e.key === LANDING_CONFIG_UPDATED_KEY) {
        loadConfig();
      }
    };
    const handleCustomConfigUpdate = () => loadConfig();
    const handleWindowFocus = () => loadConfig();

    window.addEventListener("storage", handleStorage);
    window.addEventListener("cms-landing-config-updated", handleCustomConfigUpdate);
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      active = false;
      if (channel) channel.close();
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("cms-landing-config-updated", handleCustomConfigUpdate);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, []);

  // 2. Stable Viewport Reveal Observer (triggers slightly ahead of viewport, never resets completed reveals)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const rootEl = landingRootRef.current;
    if (!rootEl) return;

    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const revealImmediately = (el) => {
      el.classList.add("is-visible");
    };

    if (prefersReducedMotion || !("IntersectionObserver" in window)) {
      rootEl.querySelectorAll(".saas-reveal").forEach(revealImmediately);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      {
        root: null,
        rootMargin: "0px 0px -24px 0px",
        threshold: 0.02,
      }
    );

    const registerElements = (scope) => {
      scope.querySelectorAll(".saas-reveal:not(.is-visible)").forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top <= window.innerHeight - 24 && rect.bottom >= 0) {
          el.classList.add("is-visible");
        } else {
          observer.observe(el);
        }
      });
    };

    let rafId2 = null;
    const rafId = window.requestAnimationFrame(() => {
      rafId2 = window.requestAnimationFrame(() => registerElements(rootEl));
    });

    const mutationObserver = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.classList.contains("saas-reveal") && !node.classList.contains("is-visible")) {
            observer.observe(node);
          }
          if (node.querySelectorAll) {
            registerElements(node);
          }
        });
      });
    });

    mutationObserver.observe(rootEl, { childList: true, subtree: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      if (rafId2 !== null) {
        window.cancelAnimationFrame(rafId2);
      }
      mutationObserver.disconnect();
      observer.disconnect();
    };
  }, []);

  const handleOpenDemo = () => {
    const el = document.getElementById("contact-demo");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
      const firstInput = document.querySelector("#contact-demo input[name='institutionName']");
      if (firstInput) {
        setTimeout(() => firstInput.focus(), 600);
      }
    }
  };

  return (
    <div className="saas-platform-landing" ref={landingRootRef}>
      {/* 1. Top Fixed Header Navbar (Configurable - defaults to CMS Central) */}
      <SaaSNavbar
        brandName={landingConfig.brandName}
        brandBadge={landingConfig.brandBadge}
        brandLogoUrl={landingConfig.brandLogoUrl}
        portalButtonText={landingConfig.portalButtonText}
        demoButtonText={landingConfig.demoButtonText}
      />

      {/* Main SaaS Product Story (100% Focused on CMS Central for Intermediate Colleges) */}
      <main>
        {/* 2. Hero Section: Value Proposition & Clean Architecture Core */}
        <SaaSHeroSection
          onOpenDemo={handleOpenDemo}
          heroConfig={landingConfig.hero}
          brandName={landingConfig.brandName}
        />
        {landingConfig.customItems?.hero?.length > 0 && (
          <div className="saas-container">
            <SaaSCustomElementsDisplay items={landingConfig.customItems.hero} />
          </div>
        )}

        {/* 3. Application Feasibility: Why CMS Central is 100% Practical to Deploy */}
        <SaaSApplicationFeasibility
          feasibilityConfig={landingConfig.feasibility}
        />
        {landingConfig.customItems?.feasibility?.length > 0 && (
          <div className="saas-container">
            <SaaSCustomElementsDisplay items={landingConfig.customItems.feasibility} />
          </div>
        )}

        {/* 4. Complete Application Functionality: 6 Full Operational Engines */}
        <SaaSFunctionalitySuite modulesConfig={landingConfig.modules} />
        {landingConfig.customItems?.modules?.length > 0 && (
          <div className="saas-container">
            <SaaSCustomElementsDisplay items={landingConfig.customItems.modules} />
          </div>
        )}

        {/* 5. Key Specialties & ROI: Why Intermediate Colleges Buy CMS Central */}
        <SaaSSpecialtiesGrid />

        {/* 6. Dynamic FAQ Accordion: Peace of Mind Before Adopting */}
        <SaaSFAQSection faqList={landingConfig.faqs} />
        {landingConfig.customItems?.faq?.length > 0 && (
          <div className="saas-container">
            <SaaSCustomElementsDisplay items={landingConfig.customItems.faq} />
          </div>
        )}

        {/* 7. Demo Consultation & Corporate Sales Inquiry Form */}
        <SaaSContactDemoSection
          contactConfig={landingConfig.contact}
        />
        {landingConfig.customItems?.contact?.length > 0 && (
          <div className="saas-container">
            <SaaSCustomElementsDisplay items={landingConfig.customItems.contact} />
          </div>
        )}
      </main>

      {/* 8. Corporate Footer & Pre-Footer Callout */}
      <SaaSFooter
        brandName={landingConfig.brandName}
        brandLogoUrl={landingConfig.brandLogoUrl}
        portalButtonText={landingConfig.portalButtonText}
        contactConfig={landingConfig.contact}
      />

      {/* 9. Floating WhatsApp Quick Connect Button */}
      {(() => {
        const floatingWhatsappUrl = buildWhatsAppUrl(
          landingConfig.contact?.whatsappNumber,
          landingConfig.contact?.whatsappMessage ||
            "Hello, I am interested in scheduling a 1-on-1 demo of CMS Central for our Intermediate College."
        );
        if (!floatingWhatsappUrl) return null;
        return (
          <a
            href={floatingWhatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="saas-floating-whatsapp"
            title={`Chat on WhatsApp with ${landingConfig.contact?.whatsappNumber}`}
            aria-label={`Chat on WhatsApp with ${landingConfig.contact?.whatsappNumber}`}
          >
            <div className="floating-wa-icon">
              <WhatsAppIcon size={24} />
            </div>
            <span className="floating-wa-text">Chat on WhatsApp</span>
          </a>
        );
      })()}
    </div>
  );
}
