import React, { useState, useRef } from "react";
import { CheckCircle2, Layers } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import campusConfig3d from "@/assets/sidebar-3d/dashboard.png";
import admissions3d from "@/assets/reports-3d/admissions.png";
import attendance3d from "@/assets/reports-3d/attendance.png";
import feeWallet3d from "@/assets/sidebar-3d/fee-management.png";
import exam3d from "@/assets/reports-3d/examinations.png";
import transport3d from "@/assets/sidebar-3d/transport-bus.png";
import roles3d from "@/assets/settings-3d/roles-permissions.png";
import templates3d from "@/assets/settings-3d/templates.png";
import certificates3d from "@/assets/sidebar-3d/certificates.png";
import audit3d from "@/assets/settings-3d/audit-logs.png";
import boardCampus3d from "@/assets/sidebar-3d/board-academic-year.png";
import teachingStaff3d from "@/assets/dashboard-3d/teaching-staff.png";

export default function SaaSFunctionalitySuite({
  modulesConfig = {},
  brandName = "CMS Central",
  activeTab: controlledTab,
  onTabChange,
}) {
  const [internalTab, setInternalTab] = useState(0);
  const tabRefs = useRef([]);
  const shouldReduce = useReducedMotion();

  const activeTab = typeof controlledTab === "number" ? controlledTab : internalTab;
  const selectTab = (nextIdx) => {
    if (onTabChange) onTabChange(nextIdx);
    else setInternalTab(nextIdx);
  };

  const sectionEyebrow = modulesConfig.eyebrow || "What Our Application Does";
  const sectionHeading = modulesConfig.heading || "One system covering every academic and campus workflow";
  const sectionSubtext =
    modulesConfig.subtext ||
    `Select any area below to inspect the real tools built into ${brandName} across our backend APIs and role portals.`;

  const capabilities = [
    {
      id: "multi-campus",
      label: modulesConfig.module6Title || "Multi-Campus",
      img: campusConfig3d,
      headline: modulesConfig.module6Headline || "Run multiple colleges and branch campuses with strict separation",
      summary:
        modulesConfig.module6Desc ||
        "Super Admin and college administrators manage branches, academic years, boards, courses, and custom landing configurations without cross-campus data leaks.",
      bullets:
        Array.isArray(modulesConfig.module6Bullets) && modulesConfig.module6Bullets.some(Boolean)
          ? modulesConfig.module6Bullets.filter(Boolean)
          : [
              "College and campus boundaries enforced across portals and API routes",
              "Role-based permissions for Super Admin, Admin, Principal, and office staff",
              "Configurable letterhead templates, offer letters, and theme palettes",
            ],
      stageTitle: modulesConfig.module6StageTitle || "Multi-Branch Isolation & Audit",
      stageNote: modulesConfig.module6StageNote || "Every branch keeps separate student rolls, fee slabs, and staff logs.",
      details: [
        {
          tag: "Governance",
          title: "Roles & Audit Trails",
          note: "Track important administrative actions and control screen access by role.",
          img: roles3d,
        },
        {
          tag: "Branding",
          title: "Website & PDF Settings",
          note: "Manage college branding, printable headers, and Light/Dark workspace themes.",
          img: templates3d,
        },
      ],
    },
    {
      id: "admissions",
      label: modulesConfig.module1Title || "Admissions",
      img: admissions3d,
      headline: modulesConfig.module1Headline || "Take enquiries from registration to roll number and certificates",
      summary:
        modulesConfig.module1Desc ||
        "Record walk-in or web enquiries, allocate Intermediate streams and sections, assign roll numbers using campus rules, and issue official student documents.",
      bullets:
        Array.isArray(modulesConfig.module1Bullets) && modulesConfig.module1Bullets.some(Boolean)
          ? modulesConfig.module1Bullets.filter(Boolean)
          : [
              "Enquiry tracking from initial interest through seat confirmation",
              "Automated roll number series, batch promotions, and section transfers",
              "Printable Bonafide, Study, and Transfer Certificates on college letterhead",
            ],
      stageTitle: modulesConfig.module1StageTitle || "Enquiry-to-Student Intake",
      stageNote: modulesConfig.module1StageNote || "Convert enquiries cleanly into MPC, BiPC, CEC, MEC, or HEC batches.",
      details: [
        {
          tag: "Records",
          title: "Student Profile View",
          note: "Academic history, guardians, and document uploads organized cleanly.",
          img: boardCampus3d,
        },
        {
          tag: "Documents",
          title: "Certificate Templates",
          note: "Generate printable official PDFs using saved college letterhead settings.",
          img: certificates3d,
        },
      ],
    },
    {
      id: "attendance-staff",
      label: modulesConfig.module2Title || "Attendance & Staff",
      img: attendance3d,
      headline: modulesConfig.module2Headline || "Daily class attendance, staff self-service, leaves, and payroll together",
      summary:
        modulesConfig.module2Desc ||
        "Faculty mark daily or period attendance in class while staff submit onboarding details, leaves, and reimbursement claims reviewed through approval tiers.",
      bullets:
        Array.isArray(modulesConfig.module2Bullets) && modulesConfig.module2Bullets.some(Boolean)
          ? modulesConfig.module2Bullets.filter(Boolean)
          : [
              "Daily and period-wise student roll calls with parent absence alert support",
              "Staff onboarding profile links with webcam photo capture and bank details",
              "HOD, Principal, and Admin leave approvals connected to LOP monthly payroll",
            ],
      stageTitle: modulesConfig.module2StageTitle || "Classroom & Staff HR Sync",
      stageNote: modulesConfig.module2StageNote || "Faculty attendance, leave approvals, and monthly payroll stay aligned.",
      details: [
        {
          tag: "Staff Portal",
          title: "Leaves & Reimbursements",
          note: "Teaching and non-teaching staff submit leaves and expense claims online.",
          img: teachingStaff3d,
        },
        {
          tag: "Payroll",
          title: "Payslips & Offer Letters",
          note: "Calculate monthly salaries with LOP deductions and downloadable PDF letters.",
          img: templates3d,
        },
      ],
    },
    {
      id: "fees-accounts",
      label: modulesConfig.module4Title || "Fees & Accounts",
      img: feeWallet3d,
      headline: modulesConfig.module4Headline || "Fee structures, counter receipts, UPI/Razorpay, and Accountant review",
      summary:
        modulesConfig.module4Desc ||
        "Configure tuition, exam, hostel, and transport dues per campus, record cash or online payments, and manage concessions, fines, and refunds cleanly.",
      bullets:
        Array.isArray(modulesConfig.module4Bullets) && modulesConfig.module4Bullets.some(Boolean)
          ? modulesConfig.module4Bullets.filter(Boolean)
          : [
              "Counter payment receipts plus Razorpay and dynamic UPI QR collections",
              "Accountant portal with a dedicated UTR reference review queue",
              "Concession approvals, late-fee rules, refunds, and student due ledgers",
            ],
      stageTitle: modulesConfig.module4StageTitle || "Fee Desk & Accountant Control",
      stageNote: modulesConfig.module4StageNote || "Collect cash, QR, or online payments with numbered PDF receipts.",
      details: [
        {
          tag: "Verification",
          title: "Accountant Audit Queue",
          note: "Verify parent UTR transfers and reconcile daily collection ledgers.",
          img: audit3d,
        },
        {
          tag: "Controls",
          title: "Concessions & Refunds",
          note: "Approve fee waivers and track pending balances per student and campus.",
          img: roles3d,
        },
      ],
    },
    {
      id: "exams-marks",
      label: modulesConfig.module3Title || "Exams & Marks",
      img: exam3d,
      headline: modulesConfig.module3Headline || "Scheduled exams, invigilation duties, and moderated result publishing",
      summary:
        modulesConfig.module3Desc ||
        "The Exam Cell prepares timetables and invigilation rosters, faculty enter marks by paper type, and HOD/Principal verification locks results before publishing.",
      bullets:
        Array.isArray(modulesConfig.module3Bullets) && modulesConfig.module3Bullets.some(Boolean)
          ? modulesConfig.module3Bullets.filter(Boolean)
          : [
              "Separate Exam Cell workspace for exam setup, timetables, and seating",
              "Draft, submitted, HOD verified, and Principal approved marks states",
              "Printable exam hall tickets and official marks memorandums",
            ],
      stageTitle: modulesConfig.module3StageTitle || "Exam Cell & Marks Moderation",
      stageNote: modulesConfig.module3StageNote || "HOD and Principal verification guards grades before final release.",
      details: [
        {
          tag: "Pre-Exam",
          title: "Schedules & Invigilation",
          note: "Plan theory and practical dates alongside staff duty rosters.",
          img: boardCampus3d,
        },
        {
          tag: "Publishing",
          title: "Hall Tickets & Memos",
          note: "Students and parents view verified marksheets inside their portals.",
          img: certificates3d,
        },
      ],
    },
    {
      id: "campus-services",
      label: modulesConfig.module5Title || "Hostel & Bus",
      img: transport3d,
      headline: modulesConfig.module5Headline || "Hostel rooms, college buses, library books, canteen POS, and inventory",
      summary:
        modulesConfig.module5Desc ||
        "Dedicated portals keep hostel rooms, transport routes, library books, campus inventory, and canteen billing connected to the main institution.",
      bullets:
        Array.isArray(modulesConfig.module5Bullets) && modulesConfig.module5Bullets.some(Boolean)
          ? modulesConfig.module5Bullets.filter(Boolean)
          : [
              "Hostel blocks, room/bed allocation, and warden student out-pass approvals",
              "Transport routes, stop-wise fees, vehicle management, and driver screens",
              "Library issue/return registers, lab inventory stock, and canteen POS orders",
            ],
      stageTitle: modulesConfig.module5StageTitle || "Residential & Daily Campus Logistics",
      stageNote: modulesConfig.module5StageNote || "Wardens, drivers, canteen cashiers, and store staff get dedicated tools.",
      details: [
        {
          tag: "Hostel & Travel",
          title: "Rooms, Passes & Buses",
          note: "Track hostel occupancy, night-out requests, and bus route stops.",
          img: campusConfig3d,
        },
        {
          tag: "Dining & Stock",
          title: "Canteen POS & Library",
          note: "Manage daily menus, counter orders, book circulation, and store stock.",
          img: audit3d,
        },
      ],
    },
  ];

  const safeIdx = Math.min(Math.max(0, activeTab), capabilities.length - 1);
  const currentTab = capabilities[safeIdx];

  const handleTabKeyDown = (e, idx) => {
    let nextIdx = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % capabilities.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + capabilities.length) % capabilities.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = capabilities.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      selectTab(nextIdx);
      tabRefs.current[nextIdx]?.focus();
      tabRefs.current[nextIdx]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  };

  return (
    <section id="functionality" tabIndex={-1} className="saas-section saas-functionality-section">
      <div className="saas-section-inner">
        <motion.header
          className="saas-section-header"
          initial={shouldReduce ? false : { opacity: 0, y: 26 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="saas-kicker-wrap">
            <span className="saas-kicker-line" aria-hidden="true" />
            <span className="saas-kicker">
              <Layers size={15} aria-hidden="true" />
              <span>{sectionEyebrow}</span>
            </span>
            <span className="saas-kicker-line" aria-hidden="true" />
          </div>
          <h2>{sectionHeading}</h2>
          <p>{sectionSubtext}</p>
        </motion.header>

        <div className="workspace-tabs-dock">
          <div className="workspace-tabs-bar" role="tablist" aria-label="Application capabilities">
            {capabilities.map((tab, idx) => {
              const isSelected = safeIdx === idx;
              return (
                <button
                  key={tab.id}
                  id={`saas-tab-${tab.id}`}
                  ref={(el) => { tabRefs.current[idx] = el; }}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  className={`workspace-tab-btn ${isSelected ? "is-active" : ""}`}
                  onClick={() => selectTab(idx)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                >
                  <img src={tab.img} alt="" aria-hidden="true" className="tab-3d-thumb" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          className="workspace-showcase-shell"
          role="tabpanel"
          aria-labelledby={`saas-tab-${currentTab.id}`}
          tabIndex={0}
        >
          <div className="workspace-frame-bar" aria-hidden="true">
            <div className="workspace-frame-dots">
              <span />
              <span />
              <span />
            </div>
            <div className="workspace-frame-pill">{currentTab.label} • Live Architecture</div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={currentTab.id}
              className="workspace-mock-body"
              initial={shouldReduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduce ? {} : { opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="workspace-info-card">
                <h3>{currentTab.headline}</h3>
                <p className="workspace-summary">{currentTab.summary}</p>
                <div className="showcase-feature-list">
                  {currentTab.bullets.map((bullet, bIdx) => (
                    <div key={bIdx} className="showcase-feature-item">
                      <CheckCircle2 size={16} className="feature-check-icon" aria-hidden="true" />
                      <span>{bullet}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="workspace-right-stack">
                <div className="workspace-stage-card">
                  <div className="workspace-stage-avatar">
                    <img
                      src={currentTab.img}
                      alt={currentTab.label}
                      className="workspace-stage-img"
                    />
                  </div>
                  <div>
                    <small>Built Workflow</small>
                    <strong>{currentTab.stageTitle}</strong>
                    <p>{currentTab.stageNote}</p>
                  </div>
                </div>

                {currentTab.details.map((item, dIdx) => (
                  <div key={dIdx} className="workspace-mini-panel">
                    <div className="workspace-mini-avatar">
                      <img
                        src={item.img}
                        alt=""
                        aria-hidden="true"
                        className="workspace-mini-3d-img"
                      />
                    </div>
                    <div>
                      <small>{item.tag}</small>
                      <strong>{item.title}</strong>
                      <p>{item.note}</p>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
