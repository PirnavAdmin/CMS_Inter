import React, { useEffect, useState, useCallback } from "react";
import WhatsAppIcon from "@/shared/components/WhatsAppIcon.jsx";
import SaaSNavbar from "./SaaSNavbar";
import SaaSHeroSection from "./SaaSHeroSection";
import SaaSFunctionalitySuite from "./SaaSFunctionalitySuite";
import SaaSSpecialtiesGrid from "./SaaSSpecialtiesGrid";
import SaaSFAQSection, { DEFAULT_FAQS } from "./SaaSFAQSection";
import SaaSContactDemoSection from "./SaaSContactDemoSection";
import SaaSFooter from "./SaaSFooter";
import SaaSCustomElementsDisplay from "./SaaSCustomElementsDisplay";
import SaaSPrivacyModal from "./SaaSPrivacyModal";
import landingPageApi from "../../../api/landingPageApi";
import { buildWhatsAppUrl } from "./whatsappUtils";
import {
  DEFAULT_SAAS_LANDING_CONFIG,
  normalizeSaasLandingConfig,
} from "./saasLandingDefaults";
import "./SaaSLandingPage.css";

const LANDING_CONFIG_UPDATED_KEY = "cms_saas_landing_config_updated_at";

export const DEFAULT_LANDING_CONFIG = DEFAULT_SAAS_LANDING_CONFIG;

export default function SaaSLandingPage() {
  const [config, setConfig] = useState(DEFAULT_LANDING_CONFIG);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      const data = await landingPageApi.getPublicConfig();
      if (!data) return;
      setConfig(normalizeSaasLandingConfig(data));
    } catch {
      // Keep default application showcase copy on fallback
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    let channel = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel("cms-landing-config");
        channel.onmessage = () => loadConfig();
      }
    } catch {
      // Ignore BroadcastChannel restriction
    }

    const handleStorage = (e) => {
      if (e.key === LANDING_CONFIG_UPDATED_KEY) {
        loadConfig();
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
      if (channel) channel.close();
    };
  }, [loadConfig]);

  useEffect(() => {
    const elements = Array.from(document.querySelectorAll(".saas-reveal"));
    if (elements.length === 0) return undefined;

    if (typeof IntersectionObserver === "undefined") {
      elements.forEach((el) => el.classList.add("is-visible"));
      return undefined;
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
      { threshold: 0.06, rootMargin: "0px 0px -16px 0px" }
    );

    elements.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top <= window.innerHeight - 16 && rect.bottom >= 0) {
        el.classList.add("is-visible");
      } else if (!el.classList.contains("is-visible")) {
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, [config]);

  const scrollToDemoForm = useCallback(() => {
    const section = document.getElementById("contact-demo");
    if (section) {
      section.scrollIntoView({ behavior: "smooth" });
      const firstInput = document.getElementById("demo-inst");
      if (firstInput) {
        setTimeout(() => firstInput.focus({ preventScroll: true }), 450);
      }
    }
  }, []);

  const whatsappUrl = buildWhatsAppUrl(
    config.contact?.whatsappNumber,
    config.contact?.whatsappMessage
  );

  return (
    <div className="saas-platform-landing">
      <a href="#main-content" className="saas-skip-link">
        Skip to main content
      </a>

      <SaaSNavbar
        brandName={config.brandName}
        brandBadge={config.brandBadge}
        brandLogoUrl={config.brandLogoUrl}
        portalButtonText={config.portalButtonText}
        demoButtonText={config.demoButtonText}
        navLabels={config.navLabels}
        onOpenDemo={scrollToDemoForm}
      />

      <main id="main-content" tabIndex={-1}>
        <SaaSHeroSection
          onOpenDemo={scrollToDemoForm}
          heroConfig={config.hero}
          brandName={config.brandName}
        />
        {config.customItems?.hero?.length > 0 && (
          <div className="saas-container">
            <SaaSCustomElementsDisplay items={config.customItems.hero} />
          </div>
        )}

        <SaaSFunctionalitySuite modulesConfig={config.modules} brandName={config.brandName} />
        {config.customItems?.modules?.length > 0 && (
          <div className="saas-container">
            <SaaSCustomElementsDisplay items={config.customItems.modules} />
          </div>
        )}

        <SaaSSpecialtiesGrid specialtiesConfig={config.specialtiesSection} />
        {config.customItems?.specialties?.length > 0 && (
          <div className="saas-container">
            <SaaSCustomElementsDisplay items={config.customItems.specialties} />
          </div>
        )}

        <SaaSFAQSection faqList={config.faqs} faqSectionConfig={config.faqSection} />
        {config.customItems?.faq?.length > 0 && (
          <div className="saas-container">
            <SaaSCustomElementsDisplay items={config.customItems.faq} />
          </div>
        )}

        <SaaSContactDemoSection
          brandName={config.brandName}
          contactConfig={config.contact}
        />
        {config.customItems?.contact?.length > 0 && (
          <div className="saas-container">
            <SaaSCustomElementsDisplay items={config.customItems.contact} />
          </div>
        )}
      </main>

      <SaaSFooter
        brandName={config.brandName}
        brandLogoUrl={config.brandLogoUrl}
        portalButtonText={config.portalButtonText}
        contactConfig={config.contact}
        footerConfig={config.footer}
        onOpenPrivacy={() => setPrivacyOpen(true)}
      />

      {whatsappUrl && (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="saas-floating-whatsapp"
          aria-label="Chat on WhatsApp with onboarding support"
        >
          <span className="floating-wa-icon" aria-hidden="true">
            <WhatsAppIcon size={22} />
          </span>
          <span className="floating-wa-text">Chat on WhatsApp</span>
        </a>
      )}

      <SaaSPrivacyModal
        isOpen={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        brandName={config.brandName}
        supportEmail={config.contact?.email}
      />
    </div>
  );
}
