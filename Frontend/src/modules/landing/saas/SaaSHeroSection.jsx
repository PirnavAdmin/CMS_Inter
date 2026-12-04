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
  brandName = "CMS Central",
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
  const bullets = Array.isArray(heroConfig.trustBullets) ? heroConfig.trustBullets : [];
  const bullet1Text = bullets[0] || "Multi-Campus Role-Based Portals";
  const bullet2Text = bullets[1] || "Integrated UPI QR & Razorpay Fees";
  const bullet3Text = bullets[2] || "Pre-Built for Intermediate Streams (MPC, BiPC, CEC, MEC, HEC)";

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
          {badgeText && (
            <div className="hero-badge">
              <Sparkles size={14} />
              <span>{badgeText}</span>
            </div>
          )}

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
              <span>{bullet1Text}</span>
            </div>
            <div className="trust-item">
              <ShieldCheck size={16} className="trust-icon" />
              <span>{bullet2Text}</span>
            </div>
            <div className="trust-item">
              <Clock size={16} className="trust-icon" />
              <span>{bullet3Text}</span>
            </div>
          </div>
        </div>

        {/* Right Column: Clean, High-Clarity Architecture Graphic (Matches Real Modules) */}
        <div className="hero-visual saas-reveal">
          <div className="arch-visual-frame">
            {/* Visual Header: Crisp Platform Header */}
            <div className="arch-visual-header">
              <div className="arch-brand-pill">
                <Building2 size={16} />
                <strong>{brandName || "CMS Central"}</strong>
                <span className="arch-divider-dot">•</span>
                <span>Campus Hub</span>
              </div>
              <div className="system-status-indicator">
                <span className="pulse-dot green" />
                <span className="status-text">Live Campus Sync</span>
              </div>
            </div>

            {/* Central Core & Surrounding Connected Operational Nodes */}
            <div className="arch-hub-container">
              {/* Central Core */}
              <div className="central-core-box">
                <div className="core-icon-wrap">
                  <Building2 size={26} />
                </div>
                <strong>{brandName || "CMS Central"} Core</strong>
                <small>Unified Intermediate College Platform</small>
              </div>

              {/* Connected Operational Nodes (4 Real Project Engines) */}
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
                    <small>Enquiries, roll number series &amp; section allocation</small>
                  </div>
                </div>

                <div className="arch-node-card">
                  <div className="node-icon-wrap green">
                    <Clock size={18} />
                  </div>
                  <div>
                    <div className="node-title-row">
                      <strong>Attendance &amp; Leave</strong>
                      <span className="node-micro-pill green">Tracked</span>
                    </div>
                    <small>Daily &amp; period registers, punch logs &amp; LOP rules</small>
                  </div>
                </div>

                <div className="arch-node-card">
                  <div className="node-icon-wrap emerald">
                    <CreditCard size={18} />
                  </div>
                  <div>
                    <div className="node-title-row">
                      <strong>Fees &amp; UPI Gateway</strong>
                      <span className="node-micro-pill emerald">Receipts</span>
                    </div>
                    <small>Head-wise dues, UPI QR / Razorpay &amp; PDF receipts</small>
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
                <span>Multi-Campus Isolation • Timetable, Hostel &amp; Transport Integrated</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
