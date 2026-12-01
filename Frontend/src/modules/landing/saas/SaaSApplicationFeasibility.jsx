import React from "react";
import {
  ServerOff,
  Zap,
  TrendingUp,
  Smartphone,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  Database,
  Clock,
  Layers,
} from "lucide-react";

export default function SaaSApplicationFeasibility({
  feasibilityConfig = {},
}) {
  const feasibilityPillars = [
    {
      icon: ServerOff,
      colorClass: "blue",
      title: "Zero Local Infrastructure Footprint",
      subtitle: "100% Cloud-Native Feasibility",
      desc: "Colleges never need to purchase expensive on-premise servers, maintain noisy server rooms, or hire local IT maintenance technicians. CMS Central runs seamlessly on auto-scaling, high-availability cloud infrastructure.",
      highlights: [
        "Zero server hardware purchases or upgrades",
        "Automated daily encrypted offsite backups",
        "99.9% guaranteed high-availability SLA",
      ],
    },
    {
      icon: Zap,
      colorClass: "green",
      title: "Turnkey 7-Day Rapid Onboarding",
      subtitle: "Zero Academic Disruption",
      desc: "Adopting CMS Central is completely frictionless. Our assisted data onboarding pipelines ingest your historical student rosters, faculty records, and existing fee ledgers from Excel in days without stopping active classes.",
      highlights: [
        "White-glove Excel & CSV data migration",
        "Pre-configured state board academic structures",
        "Comprehensive staff and management training",
      ],
    },
    {
      icon: TrendingUp,
      colorClass: "emerald",
      title: "Institutional Cost Feasibility & ROI",
      subtitle: "Immediate Operational Payback",
      desc: "Eliminates recurrent expenses on printed admission registers, paper receipt books, third-party SMS gateway fees, and manual accounting discrepancies. The system pays for itself within the first admission cycle.",
      highlights: [
        "100% elimination of manual cash leakage",
        "Reduced administrative paperwork by 85%",
        "Volume-tiered pricing scaled to student enrollment",
      ],
    },
    {
      icon: Smartphone,
      colorClass: "purple",
      title: "Universal Any-Device Accessibility",
      subtitle: "Frictionless Stakeholder Adoption",
      desc: "Engineered with responsive web technology that works effortlessly on desktops, laptops, tablets, and smartphones. Management, faculty, students, and parents access their dedicated views from any browser.",
      highlights: [
        "Zero desktop software installations required",
        "Role-tailored interfaces for 8 distinct roles",
        "Instant real-time sync across all devices",
      ],
    },
  ];

  const timelineMetric = feasibilityConfig.timeline || "7 Days Turnkey";
  const uptimeMetric = feasibilityConfig.uptime || "99.9% Cloud SLA";
  const hardwareMetric = feasibilityConfig.hardware || "0 Local Servers";
  const isolationMetric = feasibilityConfig.isolation || "100% Isolated Data";

  return (
    <section id="feasibility" className="saas-feasibility-section">
      <div className="saas-container">
        {/* Section Header */}
        <div className="section-header-center saas-reveal">
          <h2>Why CMS Central is 100% Feasible &amp; Practical to Deploy</h2>
          <p>
            Designed from the ground up for smooth institutional adoption. No complex IT hurdles,
            no lengthy consulting contracts, and zero downtime for your campus.
          </p>
        </div>

        {/* 4 Feasibility Pillars Grid */}
        <div className="feasibility-grid">
          {feasibilityPillars.map((pillar, idx) => {
            const Icon = pillar.icon;
            return (
              <div key={idx} className="feasibility-card saas-reveal">
                <div className={`feasibility-icon-box ${pillar.colorClass}`}>
                  <Icon size={24} />
                </div>
                <span className="feasibility-subtitle">{pillar.subtitle}</span>
                <h3 className="feasibility-title">{pillar.title}</h3>
                <p className="feasibility-desc">{pillar.desc}</p>

                <div className="feasibility-highlights">
                  {pillar.highlights.map((item, hIdx) => (
                    <div key={hIdx} className="feasibility-highlight-item">
                      <CheckCircle2 size={16} className="highlight-check-icon" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Structured Feasibility Assurance Metrics Grid */}
        <div className="feasibility-assurance-bar saas-reveal">
          <div className="assurance-stat">
            <div className="assurance-icon-circle blue">
              <Clock size={20} />
            </div>
            <div className="assurance-text-col">
              <strong>{timelineMetric}</strong>
              <span>Typical Deployment Timeline</span>
            </div>
          </div>

          <div className="assurance-stat">
            <div className="assurance-icon-circle green">
              <ShieldCheck size={20} />
            </div>
            <div className="assurance-text-col">
              <strong>{uptimeMetric}</strong>
              <span>Cloud Availability Uptime</span>
            </div>
          </div>

          <div className="assurance-stat">
            <div className="assurance-icon-circle emerald">
              <ServerOff size={20} />
            </div>
            <div className="assurance-text-col">
              <strong>{hardwareMetric}</strong>
              <span>Local Hardware Footprint</span>
            </div>
          </div>

          <div className="assurance-stat">
            <div className="assurance-icon-circle purple">
              <Database size={20} />
            </div>
            <div className="assurance-text-col">
              <strong>{isolationMetric}</strong>
              <span>Isolated Tenant Data Sovereignty</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
