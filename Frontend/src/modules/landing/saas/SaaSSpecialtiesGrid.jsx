import React from "react";
import { ShieldCheck } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import boardCampus3d from "@/assets/sidebar-3d/board-academic-year.png";
import roles3d from "@/assets/settings-3d/roles-permissions.png";
import audit3d from "@/assets/settings-3d/audit-logs.png";
import templates3d from "@/assets/settings-3d/templates.png";
import { DEFAULT_SPECIALTIES_SECTION } from "./saasLandingDefaults";

const SPECIALTY_IMAGES = [boardCampus3d, roles3d, audit3d, templates3d];

const SPEC_STAGGER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.04 },
  },
};

const SPEC_CARD = {
  hidden: { opacity: 0, y: 24, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] },
  },
};

export default function SaaSSpecialtiesGrid({ specialtiesConfig = {} }) {
  const shouldReduce = useReducedMotion();
  const tag = specialtiesConfig.tag || DEFAULT_SPECIALTIES_SECTION.tag;
  const heading = specialtiesConfig.heading || DEFAULT_SPECIALTIES_SECTION.heading;
  const lead = specialtiesConfig.lead || DEFAULT_SPECIALTIES_SECTION.lead;
  const items =
    Array.isArray(specialtiesConfig.items) && specialtiesConfig.items.length > 0
      ? specialtiesConfig.items
      : DEFAULT_SPECIALTIES_SECTION.items;

  return (
    <section className="saas-section is-pale saas-specialties-section" id="specialties" tabIndex={-1}>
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
              <ShieldCheck size={15} aria-hidden="true" />
              <span>{tag}</span>
            </span>
            <span className="saas-kicker-line" aria-hidden="true" />
          </div>
          <h2>{heading}</h2>
          <p>{lead}</p>
        </motion.header>

        <motion.div
          className="specialties-grid"
          variants={SPEC_STAGGER}
          initial={shouldReduce ? "visible" : "hidden"}
          whileInView="visible"
          viewport={{ once: true, amount: 0.12 }}
        >
          {items.map((spec, idx) => (
            <motion.article
              key={spec.id || idx}
              className="specialty-card"
              variants={SPEC_CARD}
              whileHover={shouldReduce ? {} : { y: -6 }}
            >
              <div className="specialty-card-head">
                <div className="specialty-icon-circle">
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
            </motion.article>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
