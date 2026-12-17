import React, { useState } from "react";
import { ChevronDown, Check, HelpCircle } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import templates3d from "@/assets/settings-3d/templates.png";
import { DEFAULT_FAQS_LIST, DEFAULT_FAQ_SECTION } from "./saasLandingDefaults";

export const DEFAULT_FAQS = DEFAULT_FAQS_LIST;

const SaaSFAQSection = ({ faqList, faqSectionConfig = {} }) => {
  const [openIndex, setOpenIndex] = useState(0);
  const shouldReduce = useReducedMotion();
  const faqsToRender = Array.isArray(faqList) && faqList.length > 0 ? faqList : DEFAULT_FAQS;

  const sectionTag = faqSectionConfig.tag || DEFAULT_FAQ_SECTION.tag;
  const sectionHeading = faqSectionConfig.heading || DEFAULT_FAQ_SECTION.heading;
  const sectionLead = faqSectionConfig.lead || DEFAULT_FAQ_SECTION.lead;
  const highlightsTitle = faqSectionConfig.highlightsTitle || DEFAULT_FAQ_SECTION.highlightsTitle;
  const highlights =
    Array.isArray(faqSectionConfig.highlights) && faqSectionConfig.highlights.some(Boolean)
      ? faqSectionConfig.highlights.filter(Boolean)
      : DEFAULT_FAQ_SECTION.highlights;

  const toggleFaq = (idx) => {
    setOpenIndex((prev) => (prev === idx ? -1 : idx));
  };

  return (
    <section id="faq" tabIndex={-1} className="saas-section saas-faq-section">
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
              <HelpCircle size={15} aria-hidden="true" />
              <span>{sectionTag}</span>
            </span>
            <span className="saas-kicker-line" aria-hidden="true" />
          </div>
          <h2>{sectionHeading}</h2>
          <p>{sectionLead}</p>
        </motion.header>

        <div className="faq-stage-grid">
          <motion.div
            className="faq-intro-card"
            initial={shouldReduce ? false : { opacity: 0, x: -24 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="faq-intro-top">
              <div className="faq-icon-circle">
                <img src={templates3d} alt="" aria-hidden="true" className="faq-3d-img" />
              </div>
              <h3>{highlightsTitle}</h3>
              <p>{sectionLead}</p>
            </div>

            <div className="faq-highlights-box">
              <ul className="faq-highlights-list">
                {highlights.map((item, idx) => (
                  <li key={`${idx}-${item}`}>
                    <Check size={14} aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>

          <motion.div
            className="faq-accordion-deck"
            initial={shouldReduce ? false : { opacity: 0, x: 24 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="faq-accordion-container">
              {faqsToRender.map((faq, idx) => {
                const isOpen = openIndex === idx;
                const panelId = `faq-answer-${idx}`;
                const qText = faq.question || faq.q;
                const aText = faq.answer || faq.a;
                return (
                  <div
                    key={faq.id || idx}
                    className={`faq-accordion-item ${isOpen ? "is-open" : ""}`}
                  >
                    <button
                      type="button"
                      className="faq-question-btn"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleFaq(idx)}
                    >
                      <div className="faq-q-left">
                        <span className="faq-q-num">0{idx + 1}</span>
                        <span className="faq-q-title">{qText}</span>
                      </div>
                      <ChevronDown
                        size={18}
                        className={`faq-chevron ${isOpen ? "is-rotated" : ""}`}
                        aria-hidden="true"
                      />
                    </button>

                    {isOpen && (
                      <div className="faq-answer-panel" id={panelId}>
                        <p>{aText}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default SaaSFAQSection;
