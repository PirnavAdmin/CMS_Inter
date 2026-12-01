import React, { useState, useEffect } from "react";
import WhatsAppIcon from "@/shared/components/WhatsAppIcon.jsx";
import SaaSNavbar from "./SaaSNavbar.jsx";
import FindCampusModal from "./FindCampusModal.jsx";
import SaaSHeroSection from "./SaaSHeroSection.jsx";
import SaaSApplicationFeasibility from "./SaaSApplicationFeasibility.jsx";
import SaaSFunctionalitySuite from "./SaaSFunctionalitySuite.jsx";
import SaaSSpecialtiesGrid from "./SaaSSpecialtiesGrid.jsx";
import SaaSFAQSection from "./SaaSFAQSection.jsx";
import SaaSContactDemoSection from "./SaaSContactDemoSection.jsx";
import SaaSFooter from "./SaaSFooter.jsx";
import SaaSCustomElementsDisplay from "./SaaSCustomElementsDisplay.jsx";
import landingPageApi from "@/api/landingPageApi.js";
import "./SaaSLandingPage.css";

export default function SaaSLandingPage() {
  const [campusModalOpen, setCampusModalOpen] = useState(false);
  const [landingConfig, setLandingConfig] = useState({
    brandName: "CMS Central",
    brandBadge: "Cloud ERP",
    brandLogoUrl: "",
    portalButtonText: "Find My Campus",
    demoButtonText: "Contact & Request Demo",
    hero: {
      badge: "Next-Gen Intermediate College Management Cloud ERP",
      headline: "The Complete College Management Software for Intermediate Colleges",
      subtext:
        "Run your entire intermediate college smoothly without paperwork or administrative confusion. CMS Central unifies student admissions, biometric attendance with instant parent SMS alerts, cashless UPI fee collections, and state board examination grading into one secure, intuitive cloud system.",
      ctaText: "Explore Application Features",
    },
    feasibility: {
      timeline: "7 Days Turnkey",
      uptime: "99.9% Cloud SLA",
      hardware: "0 Local Servers",
      isolation: "100% Isolated Data",
    },
    contact: {
      helpline: "+91 9908364909 / +91 9398649798",
      email: "sales@cmscentral.com",
      whatsappNumber: "+91 9908364909",
      whatsappMessage: "Hello, I am interested in scheduling a 1-on-1 demo of CMS Central for our Intermediate College.",
      address: "Educational Tech District, Hyderabad / Vijayawada",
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
  });

  // 1. Fetch Landing Page Configuration (Saved in Super Admin)
  useEffect(() => {
    async function loadConfig() {
      try {
        const data = await landingPageApi.getPublicConfig();
        if (data) {
          let parsedHeaderBrand = {};
          if (data.headerBrandJson || data.HeaderBrandJson) {
            try {
              parsedHeaderBrand = JSON.parse(data.headerBrandJson || data.HeaderBrandJson);
            } catch {
              // Ignore JSON parse errors
            }
          }

          setLandingConfig((prev) => ({
            ...prev,
            brandName: parsedHeaderBrand.brandName || data.collegeName || prev.brandName,
            brandBadge: parsedHeaderBrand.brandBadge || prev.brandBadge,
            brandLogoUrl: parsedHeaderBrand.brandLogoUrl || data.headerLogo || prev.brandLogoUrl,
            portalButtonText: parsedHeaderBrand.portalButtonText || prev.portalButtonText,
            demoButtonText: parsedHeaderBrand.demoButtonText || prev.demoButtonText,
            hero: {
              ...prev.hero,
              badge: parsedHeaderBrand.hero?.badge || data.landingBadge || prev.hero.badge,
              headline: parsedHeaderBrand.hero?.headline || data.landingHeadline || prev.hero.headline,
              subtext: parsedHeaderBrand.hero?.subtext || data.landingDescription || prev.hero.subtext,
              ctaText: parsedHeaderBrand.hero?.ctaText || prev.hero.ctaText,
            },
            feasibility: {
              ...prev.feasibility,
              ...(parsedHeaderBrand.feasibility || {}),
            },
            modules: {
              ...(parsedHeaderBrand.modules || {}),
            },
            contact: {
              ...prev.contact,
              helpline: data.contactPhone || parsedHeaderBrand.contact?.helpline || prev.contact.helpline,
              email: data.contactEmail || parsedHeaderBrand.contact?.email || prev.contact.email,
              whatsappNumber: parsedHeaderBrand.contact?.whatsappNumber || prev.contact.whatsappNumber,
              whatsappMessage: parsedHeaderBrand.contact?.whatsappMessage || prev.contact.whatsappMessage,
              address: data.contactAddress || parsedHeaderBrand.contact?.address || prev.contact.address,
            },
            faqs: Array.isArray(parsedHeaderBrand.faqs) && parsedHeaderBrand.faqs.length > 0 ? parsedHeaderBrand.faqs : prev.faqs,
            customItems: parsedHeaderBrand.customItems || prev.customItems,
          }));
        }
      } catch (err) {
        console.warn("Using offline defaults for SaaS landing page:", err);
      }
    }
    loadConfig();
  }, []);

  // 2. Scroll-Triggered Pop-up / Reveal Animations (IntersectionObserver)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const revealElements = document.querySelectorAll(".saas-reveal");
    
    // Always mark initially visible
    revealElements.forEach((el) => {
      el.classList.add("is-visible");
    });

    if (!("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
          }
        });
      },
      {
        root: null,
        rootMargin: "80px 0px 80px 0px",
        threshold: 0.05,
      }
    );

    revealElements.forEach((el) => observer.observe(el));

    return () => {
      revealElements.forEach((el) => observer.unobserve(el));
    };
  }, [landingConfig]);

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
    <div className="saas-platform-landing">
      {/* 1. Top Fixed Header Navbar (Configurable - defaults to CMS Central) */}
      <SaaSNavbar
        onOpenFindCampus={() => setCampusModalOpen(true)}
        onOpenDemo={handleOpenDemo}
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
        onOpenFindCampus={() => setCampusModalOpen(true)}
        brandName={landingConfig.brandName}
        brandLogoUrl={landingConfig.brandLogoUrl}
        contactConfig={landingConfig.contact}
      />

      {/* 9. Floating WhatsApp Quick Connect Button */}
      {landingConfig.contact?.whatsappNumber && (
        <a
          href={`https://wa.me/${String(landingConfig.contact?.whatsappNumber || "").replace(/[^0-9]/g, "")}?text=${encodeURIComponent(String(landingConfig.contact?.whatsappMessage || "Hello, I am interested in scheduling a 1-on-1 demo of CMS Central for our Intermediate College."))}`}
          target="_blank"
          rel="noopener noreferrer"
          className="saas-floating-whatsapp"
          title="Chat directly with our Solutions Architect on WhatsApp"
          aria-label="Chat directly with our Solutions Architect on WhatsApp"
        >
          <div className="floating-wa-icon">
            <WhatsAppIcon size={24} />
          </div>
          <span className="floating-wa-text">Chat on WhatsApp</span>
        </a>
      )}

      {/* 10. Client Portal Redirection Gateway Modal */}
      <FindCampusModal
        isOpen={campusModalOpen}
        onClose={() => setCampusModalOpen(false)}
      />
    </div>
  );
}
