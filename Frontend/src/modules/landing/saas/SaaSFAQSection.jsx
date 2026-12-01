import React, { useState } from "react";
import { HelpCircle, ChevronDown, Sparkles } from "lucide-react";

const DEFAULT_FAQS = [
  {
    question: "Can we import our existing student rosters and pending fee dues from Excel without losing data?",
    answer:
      "Yes, 100%. Our dedicated deployment team handles white-glove Excel/CSV migration. All historical student profiles, pending fee balances, and academic streams (MPC, BiPC, CEC, MEC, HEC) are imported within 48 to 72 hours with zero class disruption.",
  },
  {
    question: "Will CMS Central integrate with our existing fingerprint and RFID biometric turnstiles?",
    answer:
      "Yes. CMS Central comes with pre-built hardware connectors for standard TCP/IP and cloud-enabled biometric machines (ESSL, Realtime, ZKTeco, and RFID scanners). There is no need to discard your existing hardware investment.",
  },
  {
    question: "Does the system support Intermediate State Board grading and marks memorandums?",
    answer:
      "Yes. The examination engine is pre-configured with intermediate first-year and second-year grading rules, practical exam marks moderation, QR-coded hall tickets, and one-click printable official marks memorandums.",
  },
  {
    question: "How quickly are parent SMS notifications delivered when students arrive or depart?",
    answer:
      "Alerts are triggered sub-second (typically within 3 seconds) through high-priority transactional SMS gateways and WhatsApp notifications as soon as the student taps their RFID card or fingerprint.",
  },
  {
    question: "Can we manage multiple college campuses from one master dashboard?",
    answer:
      "Yes. For multi-branch educational trusts, CMS Central provides an executive console to monitor fee collection velocity, attendance percentages, and admissions across all campuses in real-time.",
  },
];

export default function SaaSFAQSection({ faqList = [] }) {
  const [openIndex, setOpenIndex] = useState(0);

  const items = Array.isArray(faqList) && faqList.length > 0 ? faqList : DEFAULT_FAQS;

  const toggleItem = (idx) => {
    setOpenIndex((prev) => (prev === idx ? null : idx));
  };

  return (
    <section id="faq" className="saas-faq-section">
      <div className="saas-container">
        {/* Section Header */}
        <div className="section-header-center saas-reveal">
          <h2>Frequently Asked Questions</h2>
          <p>
            Clear, transparent answers to the most common operational and deployment questions
            from intermediate college leadership.
          </p>
        </div>

        {/* Accordion Container */}
        <div className="faq-accordion-container saas-reveal">
          {items.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div
                key={idx}
                className={`faq-accordion-item ${isOpen ? "is-open" : ""}`}
              >
                <button
                  type="button"
                  className="faq-question-btn"
                  onClick={() => toggleItem(idx)}
                  aria-expanded={isOpen}
                >
                  <div className="faq-q-left">
                    <span className="faq-q-num">0{idx + 1}</span>
                    <span className="faq-q-title">{item?.question || ""}</span>
                  </div>
                  <ChevronDown
                    size={20}
                    className={`faq-chevron ${isOpen ? "is-rotated" : ""}`}
                  />
                </button>

                {isOpen && (
                  <div className="faq-answer-panel">
                    <p>{item?.answer || ""}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
