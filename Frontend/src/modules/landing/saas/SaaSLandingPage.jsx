import React, { useEffect, useState, useCallback } from "react";
import { MotionConfig } from "framer-motion";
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
  const [activeModuleTab, setActiveModuleTab] = useState(0);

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

    const handleCustomUpdate = () => loadConfig();

    window.addEventListener("storage", handleStorage);
    window.addEventListener("cms-landing-config-updated", handleCustomUpdate);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("cms-landing-config-updated", handleCustomUpdate);
      if (channel) channel.close();
    };
  }, [loadConfig]);

  const scrollToSection = useCallback((sectionId, focusSelector = null) => {
    const el = document.getElementById(sectionId);
    if (!el) return;
    const navOffsetRaw = getComputedStyle(document.documentElement).getPropertyValue("--saas-nav-height");
    const navHeight = parseInt(navOffsetRaw, 10) || 66;
    const top = Math.max(0, Math.round((window.scrollY || 0) + el.getBoundingClientRect().top - navHeight));
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    window.scrollTo({ top, behavior: prefersReduced ? "auto" : "smooth" });
    if (typeof el.focus === "function") el.focus({ preventScroll: true });

    if (focusSelector) {
      const target = document.getElementById(focusSelector);
      if (target) {
        window.setTimeout(() => target.focus({ preventScroll: true }), 420);
      }
    }
  }, []);

  const scrollToDemoForm = useCallback(() => {
    scrollToSection("contact-demo", "demo-inst");
  }, [scrollToSection]);

  const handleSelectHeroPillar = useCallback(
    (tabIdx) => {
      if (typeof tabIdx === "number" && tabIdx >= 0 && tabIdx <= 5) {
        setActiveModuleTab(tabIdx);
      }
      scrollToSection("functionality");
    },
    [scrollToSection]
  );

  const whatsappUrl = buildWhatsAppUrl(
    config.contact?.whatsappNumber,
    config.contact?.whatsappMessage
  );

  return (
    <MotionConfig reducedMotion="user">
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
            onSelectModuleTab={handleSelectHeroPillar}
            heroConfig={config.hero}
            modulesConfig={config.modules}
            brandName={config.brandName}
          />
          {config.customItems?.hero?.length > 0 && (
            <div className="saas-container saas-custom-band">
              <SaaSCustomElementsDisplay items={config.customItems.hero} />
            </div>
          )}

          <SaaSFunctionalitySuite
            modulesConfig={config.modules}
            brandName={config.brandName}
            activeTab={activeModuleTab}
            onTabChange={setActiveModuleTab}
          />
          {config.customItems?.modules?.length > 0 && (
            <div className="saas-container saas-custom-band">
              <SaaSCustomElementsDisplay items={config.customItems.modules} />
            </div>
          )}

          <SaaSSpecialtiesGrid specialtiesConfig={config.specialtiesSection} />
          {config.customItems?.specialties?.length > 0 && (
            <div className="saas-container saas-custom-band">
              <SaaSCustomElementsDisplay items={config.customItems.specialties} />
            </div>
          )}

          <SaaSFAQSection faqList={config.faqs} faqSectionConfig={config.faqSection} />
          {config.customItems?.faq?.length > 0 && (
            <div className="saas-container saas-custom-band">
              <SaaSCustomElementsDisplay items={config.customItems.faq} />
            </div>
          )}

          <SaaSContactDemoSection
            brandName={config.brandName}
            contactConfig={config.contact}
          />
          {config.customItems?.contact?.length > 0 && (
            <div className="saas-container saas-custom-band">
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
    </MotionConfig>
  );
}
