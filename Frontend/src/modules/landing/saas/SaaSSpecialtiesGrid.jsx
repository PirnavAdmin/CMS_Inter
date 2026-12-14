import React from "react";
import boardCampus3d from "@/assets/sidebar-3d/board-academic-year.png";
import roles3d from "@/assets/settings-3d/roles-permissions.png";
import audit3d from "@/assets/settings-3d/audit-logs.png";
import templates3d from "@/assets/settings-3d/templates.png";
import { DEFAULT_SPECIALTIES_SECTION } from "./saasLandingDefaults";

const SPECIALTY_IMAGES = [boardCampus3d, roles3d, audit3d, templates3d];

export default function SaaSSpecialtiesGrid({ specialtiesConfig = {} }) {
  const tag = specialtiesConfig.tag || DEFAULT_SPECIALTIES_SECTION.tag;
  const heading = specialtiesConfig.heading || DEFAULT_SPECIALTIES_SECTION.heading;
  const lead = specialtiesConfig.lead || DEFAULT_SPECIALTIES_SECTION.lead;
  const items =
    Array.isArray(specialtiesConfig.items) && specialtiesConfig.items.length > 0
      ? specialtiesConfig.items
      : DEFAULT_SPECIALTIES_SECTION.items;

  return (
    <section className="saas-specialties-section" id="specialties" tabIndex={-1}>
      <div className="saas-container">
        <div className="saas-section-header saas-reveal">
          <div className="saas-section-tag">{tag}</div>
          <h2>{heading}</h2>
          <p className="saas-section-lead">{lead}</p>
        </div>

        <div className="specialties-grid">
          {items.map((spec, idx) => (
            <article key={spec.id || idx} className="specialty-card saas-reveal">
              <div className="specialty-card-head">
                <div className="specialty-3d-pedestal">
                  <img
                    src={SPECIALTY_IMAGES[idx % SPECIALTY_IMAGES.length]}
                    alt=""
                    aria-hidden="true"
                    className="specialty-3d-img"
                  />
                </div>
                <span className="specialty-tag-pill">{spec.tag || "Highlight"}</span>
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
