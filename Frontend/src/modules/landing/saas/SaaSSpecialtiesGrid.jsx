import React from "react";
import {
  Sparkles,
  Layers,
  CreditCard,
  Clock,
  GraduationCap,
  Building2,
  Zap,
  CheckCircle2,
} from "lucide-react";

export default function SaaSSpecialtiesGrid() {
  const specialties = [
    {
      icon: Layers,
      colorClass: "blue",
      title: "Single Source of Truth",
      subtitle: "Zero Fragmented Software",
      desc: "Admissions, academics, attendance, fee ledgers, examinations, and staff management live in one synchronized cloud ecosystem. Eliminate duplicate data entry and spreadsheet chaos forever.",
      perks: [
        "100% paperless administration",
        "Zero data silos across departments",
        "Instant cross-departmental reporting",
      ],
    },
    {
      icon: CreditCard,
      colorClass: "emerald",
      title: "Zero Cash Leakage",
      subtitle: "Automated Bank Reconciliation",
      desc: "Every rupee collected reconciles directly with your bank account via integrated UPI QR and NetBanking. Eliminates cash pilferage, manual counter slips, and days spent balancing ledgers.",
      perks: [
        "Real-time bank ledger reconciliation",
        "Instant digital receipts via SMS & WhatsApp",
        "Automated fee defaulter reminders",
      ],
    },
    {
      icon: Clock,
      colorClass: "green",
      title: "Sub-Second Biometric Sync",
      subtitle: "Instant Guardian SMS Alerts",
      desc: "Direct integration with biometric turnstiles and RFID scanners. Parents receive automated SMS alerts within 3 seconds of roll call, dramatically improving student attendance discipline.",
      perks: [
        "Direct turnstile & RFID sync",
        "Automated absentee SMS to guardians",
        "Conflict-free faculty period scheduling",
      ],
    },
    {
      icon: GraduationCap,
      colorClass: "purple",
      title: "Board Exam Specialization",
      subtitle: "Native Stream & Exam Cell",
      desc: "Engineered specifically for Intermediate colleges (MPC, BiPC, CEC, MEC, HEC). Generate state board-compliant QR-coded hall tickets, marks memorandums, and multi-tier evaluation rosters.",
      perks: [
        "Pre-configured for state board streams",
        "Multi-tier marks moderation & approval",
        "1-click batch transcript generation",
      ],
    },
    {
      icon: Building2,
      colorClass: "blue",
      title: "Multi-Campus Governance",
      subtitle: "Unified Trust Command Center",
      desc: "Manage 1 to 20+ college branches from a single executive console. Compare enrollment targets, fee collections, faculty ratios, and academic results across all institutions in real-time.",
      perks: [
        "Consolidated multi-branch dashboards",
        "Strict multi-tenant data sovereignty",
        "Role-based access for all stakeholders",
      ],
    },
    {
      icon: Zap,
      colorClass: "amber",
      title: "Turnkey 7-Day Onboarding",
      subtitle: "Zero Operational Downtime",
      desc: "Switch from your legacy software or Excel sheets without losing a single day of classes. Our dedicated implementation specialists migrate historical records and train your staff completely.",
      perks: [
        "White-glove data migration included",
        "Comprehensive faculty & admin training",
        "Dedicated technical success manager",
      ],
    },
  ];

  return (
    <section id="specialties" className="saas-specialties-section">
      <div className="saas-container">
        {/* Section Header */}
        <div className="section-header-center saas-reveal">
          <h2>Why Clients Choose CMS Central: Institutional ROI</h2>
          <p>
            Purpose-built to solve the real operational challenges of modern intermediate colleges.
            Explore the specialized capabilities that make our platform indispensable.
          </p>
        </div>

        {/* 6 Specialties Cards Grid */}
        <div className="specialties-grid">
          {specialties.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div key={idx} className="specialty-card saas-reveal">
                <div className={`specialty-icon-box ${item.colorClass}`}>
                  <Icon size={24} />
                </div>
                <span className="specialty-subtitle">{item.subtitle}</span>
                <h3 className="specialty-title">{item.title}</h3>
                <p className="specialty-desc">{item.desc}</p>

                <div className="specialty-perks">
                  {item.perks.map((perk, pIdx) => (
                    <div key={pIdx} className="specialty-perk-item">
                      <CheckCircle2 size={16} className="perk-check-icon" />
                      <span>{perk}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
