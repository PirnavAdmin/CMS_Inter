import React, { useState } from "react";
import {
  Users,
  Clock,
  GraduationCap,
  CreditCard,
  Calendar,
  Building2,
  CheckCircle2,
  ShieldCheck,
  Zap,
  Bus,
  Home,
  Package,
  Award,
  Wallet,
  UserCheck,
} from "lucide-react";

export default function SaaSFunctionalitySuite({ modulesConfig = {} }) {
  const [activeTab, setActiveTab] = useState(0);

  const functionalities = [
    {
      id: "admissions",
      title: modulesConfig.module1Title || "Admissions & SIS",
      subtitle: "Enquiries to Promotions",
      icon: Users,
      colorClass: "blue",
      headline: "End-to-End Student Admissions, Roll Number Series & Archives",
      summary:
        modulesConfig.module1Desc ||
        "Manage admission enquiries, verified enrollments, automated campus/group/program roll number series, section allocation, promotions, and digital student profiles.",
      features: [
        "Admission enquiry intake tracking and direct conversion into verified students",
        "Pre-configured Intermediate boards, academic years, courses, streams & sections",
        "Automated pattern-based roll number series and section roll allocation",
        "Annual student batch promotion workflows and campus-to-campus transfers",
        "Complete Student 360 records, guardians, documents & printable certificates",
      ],
      badge: "Full SIS Suite",
    },
    {
      id: "attendance",
      title: modulesConfig.module2Title || "Attendance & Leave",
      subtitle: "Student, Staff & LOP",
      icon: Clock,
      colorClass: "green",
      headline: "Student Registers, Staff Punch Logs, Shifts & Leave Workflows",
      summary:
        modulesConfig.module2Desc ||
        "Track period-wise and daily student attendance alongside staff punch-in/out logs, regularization requests, configurable shift timings, leaves, and LOP rules.",
      features: [
        "Subject/period-wise and daily student attendance marking with Excel bulk import",
        "Staff self punch-in/punch-out, shift timing rules & grace-period tracking",
        "Attendance regularization submissions with principal/admin review approvals",
        "Automated Loss of Pay (LOP) calculation aligned with campus attendance policies",
        "Department-wise leave categories, balances & real-time portal notifications",
      ],
      badge: "Attendance Suite",
    },
    {
      id: "examinations",
      title: modulesConfig.module3Title || "Exams & Gradebook",
      subtitle: "Hall Tickets to Results",
      icon: GraduationCap,
      colorClass: "purple",
      headline: "Complete Examination Cycles, Marks Entry & Printable Results",
      summary:
        modulesConfig.module3Desc ||
        "Automate exam schedules, downloadable hall ticket PDFs, subject-wise marks entry, result moderation, faculty evaluations, and student study materials.",
      features: [
        "Batch hall ticket generation with direct student PDF download",
        "Dedicated Exam Cell portal for exam schedules and invigilation workflows",
        "Structured faculty marks entry with HOD/Principal moderation & locking",
        "Official printable student results, percentage/grade summaries & analytics",
        "Integrated assignments, submissions grading & digital study material sharing",
      ],
      badge: "Exam Cell Suite",
    },
    {
      id: "fees",
      title: modulesConfig.module4Title || "Fee Engine & UPI",
      subtitle: "Counter, QR & Razorpay",
      icon: CreditCard,
      colorClass: "emerald",
      headline: "Flexible Fee Structures, UPI QR / Razorpay & Automated Receipts",
      summary:
        modulesConfig.module4Desc ||
        "Manage campus fee heads, late-fee fine rules, dynamic UPI QR codes, Razorpay online checkout, UTR verification queues, PDF receipts, and ledger exports.",
      features: [
        "Head-wise fee plans across tuition, lab, exam, hostel & transport dues",
        "Counter collections plus dynamic UPI QR generation & Razorpay online payments",
        "Student UTR payment proof upload with Accountant approval & reversal controls",
        "Instant downloadable PDF fee receipts & configurable email payment confirmations",
        "Automated fine rules engine, overdue due tracking & CSV/Excel ledger export",
      ],
      badge: "Financial Engine",
    },
    {
      id: "academics",
      title: modulesConfig.module5Title || "Timetable & Academics",
      subtitle: "Periods & Substitutions",
      icon: Calendar,
      colorClass: "amber",
      headline: "Conflict-Free Timetables, Academic Calendar & Smart Substitutions",
      summary:
        modulesConfig.module5Desc ||
        "Organize period structures, break schedules, subject-to-faculty allocations, academic calendars, and instant substitute teacher assignments during staff leave.",
      features: [
        "Flexible period & break templates tailored for morning/afternoon college shifts",
        "Weekly class timetable builder with faculty subject-allocation enforcement",
        "Smart leave-driven timetable substitution routing with replacement tracking",
        "Centralized campus holiday and academic calendar visible across all portals",
        "Faculty task assignments, workload visibility & personal schedule views",
      ],
      badge: "Academic Scheduler",
    },
    {
      id: "governance",
      title: modulesConfig.module6Title || "Multi-Campus Command",
      subtitle: "Super Admin & RBAC",
      icon: Building2,
      colorClass: "blue",
      headline: "Multi-Branch Supervision with Granular Roles & Audit Logs",
      summary:
        modulesConfig.module6Desc ||
        "Govern multiple college campuses from one Super Admin platform with strict tenant isolation, custom Role-Based Access Control (RBAC), theme policies, and audit trails.",
      features: [
        "Super Admin command console for onboarding, subscriptions & campus analytics",
        "Strict campus-scoped data isolation across admissions, fees, exams & staff",
        "Fine-grained Role & Permission matrix covering 10+ institutional user roles",
        "Built-in credentials generator, support tickets & custom certificate templates",
        "Immutable action audit logs tracking sensitive administrative updates",
      ],
      badge: "Group Command",
    },
  ];

  const includedCampusSuites = [
    {
      icon: Home,
      title: "Hostel Management",
      desc: "Room allocations, hostel attendance & dedicated hostel fee billing",
    },
    {
      icon: Bus,
      title: "Transport & Fleet",
      desc: "Routes, pickup points, vehicles, maintenance, driver & GPS views",
    },
    {
      icon: Wallet,
      title: "Payroll & Expenses",
      desc: "Monthly staff salary runs, LOP deductions & expense reimbursements",
    },
    {
      icon: Package,
      title: "Campus Inventory",
      desc: "Stock items, asset issues, campus requisitions & inventory audits",
    },
    {
      icon: Award,
      title: "Certificates & Templates",
      desc: "Bonafide, TC & custom document templates with instant generation",
    },
    {
      icon: UserCheck,
      title: "10+ Role Portals",
      desc: "Dedicated views for Admin, Principal, Faculty, Accountant, Student & Parent",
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
        <div className="saas-reveal">
          <div className="func-showcase-card" key={current.id}>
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
                      <span>Campus-Scoped Security</span>
                    </div>
                    <div className="assurance-pill">
                      <Zap size={14} className="text-blue" />
                      <span>Unified Real-Time APIs</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Additional Integrated Campus Operations Included */}
        <div className="included-modules-strip saas-reveal">
          <div className="included-modules-header">
            <span>Plus Complete Campus Operations Built In</span>
          </div>
          <div className="included-modules-grid">
            {includedCampusSuites.map((suite, idx) => {
              const SuiteIcon = suite.icon;
              return (
                <div key={idx} className="included-module-chip">
                  <div className="included-chip-icon">
                    <SuiteIcon size={16} />
                  </div>
                  <div className="included-chip-text">
                    <strong>{suite.title}</strong>
                    <span>{suite.desc}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
