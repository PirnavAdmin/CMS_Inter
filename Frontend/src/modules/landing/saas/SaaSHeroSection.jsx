import React from "react";
import { ArrowRight, CalendarCheck, CheckCircle2, Building2 } from "lucide-react";
import campusDiorama3d from "@/assets/settings-3d/campus-configuration.png";
import dashboard3d from "@/assets/sidebar-3d/dashboard.png";
import roles3d from "@/assets/settings-3d/roles-permissions.png";
import feeWallet3d from "@/assets/sidebar-3d/fee-management.png";

const MINI_PILLARS_3D = [
  { img: dashboard3d, title: "Unified Workspace" },
  { img: roles3d, title: "Role-Routed Access" },
  { img: feeWallet3d, title: "Fees, Exams & Ops" },
];

export default function SaaSHeroSection({
  onOpenDemo,
  heroConfig = {},
  brandName = "CMS Central",
}) {
  const scrollToFunctionality = () => {
    const el = document.getElementById("functionality");
    if (el) {
      const navOffsetRaw = getComputedStyle(document.documentElement).getPropertyValue("--saas-nav-height");
      const navHeight = parseInt(navOffsetRaw, 10) || 64;
      const top = Math.max(0, Math.round((window.scrollY || 0) + el.getBoundingClientRect().top - (navHeight + 10)));
      window.scrollTo({ top, behavior: "smooth" });
      if (typeof el.focus === "function") el.focus({ preventScroll: true });
    }
  };

  const badgeText = heroConfig.badge || "Built for Multi-Campus Intermediate & Degree Colleges";
  const headlineText =
    heroConfig.headline || "One platform for every college branch, class, and fee desk.";
  const subtext =
    heroConfig.subtext ||
    "Manage admissions, attendance, exams, fees, payroll, hostel, transport, library, and canteen together—without scattered spreadsheets or cross-campus data leaks.";
  const primaryCtaText = heroConfig.ctaText || "Explore Modules";
  const demoCtaText = heroConfig.demoCtaText || "Book a Demo";
  const stageTitle = heroConfig.stageTitleSuffix || "Multi-Campus Core";
  const stageSubtitle =
    heroConfig.stageSubtitle ||
    "Separate college branches, classes, and portals connected cleanly";
  const rawBullets = Array.isArray(heroConfig.trustBullets)
    ? heroConfig.trustBullets.map((b) => String(b || "").trim()).filter(Boolean)
    : [];
  const trustBullets =
    rawBullets.length > 0
      ? rawBullets
      : [
          "Multi-Campus & Multi-College Isolation",
          "Role-Based Access From One Login",
          "Printable PDFs & Live Alerts",
        ];

  return (
    <section id="overview" tabIndex={-1} className="saas-hero-section">
      <div className="saas-container hero-layout">
        <div className="hero-content saas-reveal">
          <div className="hero-badge">
            <Building2 size={14} aria-hidden="true" />
            <span>{badgeText}</span>
          </div>

          <h1 className="hero-headline">{headlineText}</h1>

          <p className="hero-subtext">{subtext}</p>

          <div className="hero-actions">
            <button
              type="button"
              onClick={onOpenDemo}
              className="hero-btn-primary"
            >
              <CalendarCheck size={17} aria-hidden="true" />
              <span>{demoCtaText}</span>
            </button>

            <button
              type="button"
              onClick={scrollToFunctionality}
              className="hero-btn-secondary"
            >
              <span>{primaryCtaText}</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>

          <div className="hero-trust-bullets">
            {trustBullets.map((bullet, idx) => (
              <div key={`${idx}-${bullet}`} className="trust-item">
                <CheckCircle2 size={15} className="trust-icon" aria-hidden="true" />
                <span>{bullet}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="hero-visual hero-3d-stage saas-reveal">
          <div className="arch-visual-frame">
            <div className="arch-diorama-top">
              <img
                src={campusDiorama3d}
                alt="3D Multi-Campus College Architecture"
                className="arch-diorama-img"
              />
              <strong>{brandName} {stageTitle}</strong>
              <span>{stageSubtitle}</span>
            </div>

            <div className="hero-3d-tiles-row">
              {MINI_PILLARS_3D.map((item) => (
                <div key={item.title} className="hero-3d-mini-tile">
                  <div className="hero-3d-mini-pedestal">
                    <img
                      src={item.img}
                      alt=""
                      aria-hidden="true"
                      className="hero-3d-mini-img"
                    />
                  </div>
                  <strong>{item.title}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
