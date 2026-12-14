import React, { useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import templates3d from "@/assets/settings-3d/templates.png";
import { DEFAULT_FAQS_LIST, DEFAULT_FAQ_SECTION } from "./saasLandingDefaults";

export const DEFAULT_FAQS = DEFAULT_FAQS_LIST;

const SaaSFAQSection = ({ faqList, faqSectionConfig = {} }) => {
  const [openIndex, setOpenIndex] = useState(0);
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
    <section id="faq" tabIndex={-1} className="saas-faq-section">
      <div className="saas-container faq-stage-grid">
        <div className="faq-intro-card saas-reveal">
          <div className="faq-intro-top">
            <div className="faq-3d-pedestal">
              <img src={templates3d} alt="" aria-hidden="true" className="faq-3d-img" />
            </div>
            <div className="saas-section-tag">{sectionTag}</div>
            <h2>{sectionHeading}</h2>
            <p>{sectionLead}</p>
          </div>

          <div className="faq-highlights-box">
            <strong>{highlightsTitle}</strong>
            <ul className="faq-highlights-list">
              {highlights.map((item, idx) => (
                <li key={`${idx}-${item}`}>
                  <Check size={14} aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="faq-accordion-deck saas-reveal">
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
        </div>
      </div>
    </section>
  );
};

export default SaaSFAQSection;
