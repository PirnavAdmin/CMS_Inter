import React from "react";
import boardCampus3d from "@/assets/sidebar-3d/board-academic-year.png";
import roles3d from "@/assets/settings-3d/roles-permissions.png";
import audit3d from "@/assets/settings-3d/audit-logs.png";
import templates3d from "@/assets/settings-3d/templates.png";

const SPECIALTIES = [
  {
    tag: "Isolation",
    img: boardCampus3d,
    title: "Strict Multi-College & Multi-Campus Isolation",
    description:
      "Every query, student record, fee ledger, and staff permission stays scoped to its assigned college and campus branch.",
  },
  {
    tag: "Routing",
    img: roles3d,
    title: "Single Sign-In, Role-Matched Workspace",
    description:
      "One login automatically directs Super Admin, Admin, Principal, Exam Cell, Accountant, Faculty, Staff, Warden, Canteen, Driver, Student, and Parent to their exact dashboard.",
  },
  {
    tag: "Approvals",
    img: audit3d,
    title: "Connected Cross-Department Approvals",
    description:
      "Approved staff leaves flow into monthly LOP payroll, HOD/Principal verification locks marks before release, and fee clearance links to exam eligibility.",
  },
  {
    tag: "Customization",
    img: templates3d,
    title: "Configurable Templates, Certificates & Themes",
    description:
      "Customize offer letters, Bonafide/Study/TC certificates, public college pages, real-time notifications, and Light or Dark workspace themes.",
  },
];

export default function SaaSSpecialtiesGrid() {
  return (
    <section className="saas-specialties-section" id="specialties" tabIndex={-1}>
      <div className="saas-container">
        <div className="saas-section-header saas-reveal">
          <div className="saas-section-tag">Our Specialties</div>
          <h2>What makes this system reliable across branches</h2>
          <p className="saas-section-lead">
            Architectural safeguards built into our codebase so offices, faculty, and management coordinate from accurate records.
          </p>
        </div>

        <div className="specialties-grid">
          {SPECIALTIES.map((spec) => (
            <article key={spec.title} className="specialty-card saas-reveal">
              <div className="specialty-card-head">
                <div className="specialty-3d-pedestal">
                  <img
                    src={spec.img}
                    alt=""
                    aria-hidden="true"
                    className="specialty-3d-img"
                  />
                </div>
                <span className="specialty-tag-pill">{spec.tag}</span>
              </div>
              <div className="specialty-card-body">
                <h3 className="specialty-title">{spec.title}</h3>
                <p className="specialty-desc">{spec.description}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
