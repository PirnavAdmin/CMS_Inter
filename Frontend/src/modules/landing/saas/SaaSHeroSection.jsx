import React from "react";
import {
  Sparkles,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Building2,
  Users,
  CreditCard,
  Clock,
  GraduationCap,
  Zap,
} from "lucide-react";

export default function SaaSHeroSection({
  heroConfig = {},
}) {
  const scrollToFunctionality = () => {
    const el = document.getElementById("functionality");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  const badgeText = heroConfig.badge || "Next-Gen Intermediate College Management Cloud ERP";
  const headlineText = heroConfig.headline || "The Complete College Management Software for Intermediate Colleges";
  const subtext =
    heroConfig.subtext ||
    "Run your entire intermediate college smoothly without paperwork or administrative confusion. CMS Central unifies student admissions, biometric attendance with instant parent SMS alerts, cashless UPI fee collections, and state board examination grading into one secure, intuitive cloud system.";
  const primaryCtaText = heroConfig.ctaText || "Explore Application Features";

  return (
    <section id="overview" className="saas-hero-section">
      <div className="hero-background-effects" aria-hidden="true">
        <div className="glow-sphere sphere-1" />
        <div className="glow-sphere sphere-2" />
        <div className="hero-grid-pattern" />
      </div>

      <div className="saas-container hero-layout">
        {/* Left Column: Value Proposition & Single Clean Action Button */}
        <div className="hero-content saas-reveal">
          {/* Heading in ONE Solid Clean Color (No half-half colors) */}
          <h1 className="hero-headline">
            {headlineText}
          </h1>

          <p className="hero-subtext">
            {subtext}
          </p>

          <div className="hero-actions">
            {/* Single Action Button: To explore application features */}
            <button
              type="button"
              className="hero-btn-primary"
              onClick={scrollToFunctionality}
            >
              <span>{primaryCtaText}</span>
              <ArrowRight size={16} />
            </button>
          </div>

          {/* Micro Value Trust Bullets */}
          <div className="hero-trust-bullets">
            <div className="trust-item">
              <CheckCircle2 size={16} className="trust-icon" />
              <span>Instant 3-Sec Parent SMS Alerts</span>
            </div>
            <div className="trust-item">
              <ShieldCheck size={16} className="trust-icon" />
              <span>100% Cashless Fee Collections</span>
            </div>
            <div className="trust-item">
              <Clock size={16} className="trust-icon" />
              <span>Pre-Built for Intermediate Streams (MPC, BiPC, CEC, MEC, HEC)</span>
            </div>
          </div>
        </div>

        {/* Right Column: Clean, High-Clarity Architecture Graphic (No fake URLs or clutter) */}
        <div className="hero-visual saas-reveal">
          <div className="arch-visual-frame">
            {/* Visual Header: Crisp Platform Header */}
            <div className="arch-visual-header">
              <div className="arch-brand-pill">
                <Building2 size={16} />
                <strong>CMS Central</strong>
                <span className="arch-divider-dot">•</span>
                <span>Cloud Hub</span>
              </div>
              <div className="system-status-indicator">
                <span className="pulse-dot green" />
                <span className="status-text">Synchronized Cloud ERP</span>
              </div>
            </div>

            {/* Central Cloud Engine & Surrounding Connected Operational Nodes */}
            <div className="arch-hub-container">
              {/* Central Core */}
              <div className="central-core-box">
                <div className="core-icon-wrap">
                  <Building2 size={26} />
                </div>
                <strong>CMS Central ERP Core</strong>
                <small>Unified Intermediate College Engine</small>
              </div>

              {/* Connected Operational Nodes (Clean & Self-Explanatory) */}
              <div className="connected-nodes-grid">
                <div className="arch-node-card">
                  <div className="node-icon-wrap blue">
                    <Users size={18} />
                  </div>
                  <div>
                    <div className="node-title-row">
                      <strong>Admissions &amp; SIS</strong>
                      <span className="node-micro-pill">Automated</span>
                    </div>
                    <small>Roll numbers, section allocation &amp; digital records</small>
                  </div>
                </div>

                <div className="arch-node-card">
                  <div className="node-icon-wrap green">
                    <Clock size={18} />
                  </div>
                  <div>
                    <div className="node-title-row">
                      <strong>Biometric &amp; RFID</strong>
                      <span className="node-micro-pill green">Real-Time</span>
                    </div>
                    <small>Turnstile sync with instant guardian SMS alerts</small>
                  </div>
                </div>

                <div className="arch-node-card">
                  <div className="node-icon-wrap emerald">
                    <CreditCard size={18} />
                  </div>
                  <div>
                    <div className="node-title-row">
                      <strong>Fee Engine &amp; UPI</strong>
                      <span className="node-micro-pill emerald">Zero Cash</span>
                    </div>
                    <small>Instant receipts, head-wise dues &amp; bank ledger sync</small>
                  </div>
                </div>

                <div className="arch-node-card">
                  <div className="node-icon-wrap purple">
                    <GraduationCap size={18} />
                  </div>
                  <div>
                    <div className="node-title-row">
                      <strong>Board Exam Cell</strong>
                      <span className="node-micro-pill purple">Compliant</span>
                    </div>
                    <small>Hall tickets, marks entry &amp; grade memorandums</small>
                  </div>
                </div>
              </div>

              {/* Bottom Synchronized Footer */}
              <div className="arch-sync-footer">
                <ShieldCheck size={15} className="text-green" />
                <span>Zero On-Premise IT Servers • 100% Dedicated College Data Isolation</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
