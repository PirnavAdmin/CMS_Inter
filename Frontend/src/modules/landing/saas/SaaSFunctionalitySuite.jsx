import React, { useState } from "react";
import {
  Users,
  Clock,
  GraduationCap,
  CreditCard,
  Calendar,
  Building2,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  Zap,
} from "lucide-react";

export default function SaaSFunctionalitySuite({ modulesConfig = {} }) {
  const [activeTab, setActiveTab] = useState(0);

  const functionalities = [
    {
      id: "admissions",
      title: modulesConfig.module1Title || "Admissions & SIS",
      subtitle: "Prospect-to-Alumnus Lifecycle",
      icon: Users,
      colorClass: "blue",
      headline: "Streamline High-Volume Admissions & Student Record Archival",
      summary:
        "Digitize your entire enrollment funnel from walk-in inquiries to verified admissions, automated roll number assignments, and permanent digital student archives.",
      features: [
        "Online and walk-in application intake with instant SMS follow-up alerts",
        "Pre-configured state board streams (MPC, BiPC, CEC, MEC, HEC)",
        "Automated merit-based section allocation and roll number generation",
        "Permanent digital document vault for 10th marks memo, TC, and certificates",
        "Student 360 profile tracking academic history, parent credentials, and transport",
      ],
      badge: "Full SIS Suite",
    },
    {
      id: "attendance",
      title: modulesConfig.module2Title || "Biometric Attendance",
      subtitle: "Sub-Second Hardware Sync",
      icon: Clock,
      colorClass: "green",
      headline: "Real-Time Turnstile Synchronization with Instant Guardian Alerts",
      summary:
        "Directly integrates with hardware turnstiles, RFID gates, and biometric scanners. Daily departure and arrival notifications reach parents via automated SMS within 3 seconds.",
      features: [
        "Direct TCP/IP hardware sync with turnstiles, biometric, and RFID devices",
        "Automated parent SMS departure/arrival notifications delivered in 3 seconds",
        "Period-wise and day-wise attendance registers with instant absentee lists",
        "Faculty biometric punch tracking with automated Loss of Pay (LOP) calculations",
        "Digital leave application and multi-level approval workflows for teaching staff",
      ],
      badge: "Real-Time IoT",
    },
    {
      id: "examinations",
      title: modulesConfig.module3Title || "Exams & Gradebook",
      subtitle: "Board-Compliant Moderation",
      icon: GraduationCap,
      colorClass: "purple",
      headline: "Autonomous Examination Management & Tamper-Proof Marksheets",
      summary:
        "Complete examination cycle automation from timetable scheduling and hall tickets to multi-tier evaluator moderation and instant board-compliant marks memorandums.",
      features: [
        "QR-verified, tamper-proof hall ticket and seating arrangement generation",
        "Multi-evaluator marks entry with HOD review and Principal sign-off locks",
        "Configurable grading algorithms for State Board percentages and marks",
        "1-click batch generation of official printable marks memorandums and transcripts",
        "Automated pass percentage analytics, subject-wise trends, and toppers lists",
      ],
      badge: "Exam Cell Suite",
    },
    {
      id: "fees",
      title: modulesConfig.module4Title || "Fee Engine & UPI",
      subtitle: "Zero Cash Leakage",
      icon: CreditCard,
      colorClass: "emerald",
      headline: "Dynamic Fee Structures with Automated Bank Ledger Reconciliation",
      summary:
        "Eliminate cash-handling vulnerabilities with automated dynamic fee scheduling, instant UPI QR payments, automated receipt printing, and real-time bank ledger reconciliation.",
      features: [
        "Customizable fee heads (Tuition, Lab, Exam, Transport, Hostel, Caution)",
        "Dynamic UPI QR generation for instant payments with zero transaction errors",
        "Real-time student fee ledger with automated receipt generation and SMS confirmation",
        "Automated reminder broadcasts to parents for upcoming fee installments",
        "Consolidated daily collection cashier reports with multi-branch bank reconciliation",
      ],
      badge: "Financial Engine",
    },
    {
      id: "academics",
      title: modulesConfig.module5Title || "Timetable & Scheduling",
      subtitle: "Conflict-Free Class Routing",
      icon: Calendar,
      colorClass: "amber",
      headline: "Intelligent Workload Distribution & Smart Substitute Management",
      summary:
        "Automate complex intermediate class scheduling with conflict-free timetable generation, lab batch partitioning, and one-click faculty substitution routing.",
      features: [
        "Interactive weekly timetable grid builder for all streams and sections",
        "Automatic detection of lecturer double-booking and classroom capacity clashes",
        "One-click substitution suggestion engine when a faculty member is on leave",
        "Daily class schedule push notifications to student and lecturer mobile views",
        "Institutional academic calendar synchronization with exam schedules and holidays",
      ],
      badge: "Academic Scheduler",
    },
    {
      id: "governance",
      title: modulesConfig.module6Title || "Multi-Campus Command",
      subtitle: "Centralized Supervision",
      icon: Building2,
      colorClass: "blue",
      headline: "Consolidated Central Governance for Educational Trusts",
      summary:
        "Empowers trust owners, chairmen, and directors to supervise 1 to 20+ college branches from a single unified executive console with strict branch data isolation.",
      features: [
        "Single executive Super Admin console supervising all sister campuses",
        "Cross-campus comparative analytics on admissions, fee collections, and pass rates",
        "Strict multi-tenant boundary ensuring complete campus data confidentiality",
        "Granular Role-Based Access Control (RBAC) across 8 institutional roles",
        "Aggregated trust-wide financial balance sheets and audit trail logs",
      ],
      badge: "Group Command",
    },
  ];

  const current = functionalities[activeTab];

  return (
    <section id="functionality" className="saas-functionality-section">
      <div className="saas-container">
        {/* Section Header */}
        <div className="section-header-center saas-reveal">
          <h2>The Full Operating System for Intermediate College Management</h2>
          <p>
            Explore the 6 core operational engines that run your institution end-to-end.
            Click any module below to inspect its live workflow capabilities.
          </p>
        </div>

        {/* Functionality Tabs Strip: Structured 3-column x 2-row grid inside viewport */}
        <div className="functionality-tabs-strip saas-reveal">
          {functionalities.map((item, idx) => {
            const Icon = item.icon;
            const isActive = activeTab === idx;
            return (
              <button
                key={item.id}
                type="button"
                className={`func-tab-btn ${isActive ? "is-active" : ""}`}
                onClick={() => setActiveTab(idx)}
                aria-pressed={isActive}
              >
                <div className={`tab-icon-wrap ${item.colorClass}`}>
                  <Icon size={18} />
                </div>
                <div className="tab-text-group">
                  <strong>{item.title}</strong>
                  <small>{item.subtitle}</small>
                </div>
                {isActive && <div className="tab-active-indicator" />}
              </button>
            );
          })}
        </div>

        {/* Active Functionality Showcase Card */}
        <div className="func-showcase-card saas-reveal" key={current.id}>
          <div className="showcase-content-grid">
            {/* Left: Deep Feature List */}
            <div className="showcase-info-col">
              <div className="showcase-badge-row">
                <span className={`showcase-micro-badge ${current.colorClass}`}>
                  {current.badge}
                </span>
                <span className="showcase-module-title">{current.title}</span>
              </div>

              <h3>{current.headline}</h3>
              <p className="showcase-summary">{current.summary}</p>

              <div className="showcase-feature-list">
                {current.features.map((feat, fIdx) => (
                  <div key={fIdx} className="showcase-feature-item">
                    <CheckCircle2 size={17} className="feature-check-icon" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Operational Metric Visual */}
            <div className="showcase-visual-col">
              <div className="showcase-visual-box">
                <div className="visual-box-header">
                  <div className="pulse-dot green" />
                  <span>Module Status: Active &amp; Synchronized</span>
                </div>

                <div className="visual-core-stat">
                  <div className={`visual-stat-icon-wrap ${current.colorClass}`}>
                    <current.icon size={36} />
                  </div>
                  <h4>{current.title}</h4>
                  <p>{current.subtitle}</p>
                </div>

                <div className="visual-assurance-pills">
                  <div className="assurance-pill">
                    <ShieldCheck size={14} className="text-green" />
                    <span>Bank-Grade Encryption</span>
                  </div>
                  <div className="assurance-pill">
                    <Zap size={14} className="text-blue" />
                    <span>Real-Time Cloud Sync</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
