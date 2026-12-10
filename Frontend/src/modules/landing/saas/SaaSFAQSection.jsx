import React, { useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import templates3d from "@/assets/settings-3d/templates.png";

export const DEFAULT_FAQS = [
  {
    id: "1",
    question: "Can we run multiple colleges and campus branches from one system?",
    answer:
      "Yes. Super Admin can add multiple colleges and campuses while keeping students, fee ledgers, and staff permissions strictly separated per campus.",
  },
  {
    id: "2",
    question: "How do Intermediate groups, exams, and marks moderation work?",
    answer:
      "Streams such as MPC, BiPC, CEC, MEC, and HEC support period timetables, Exam Cell duty schedules, hall tickets, and HOD/Principal verification before result release.",
  },
  {
    id: "3",
    question: "What fee collection and accounting workflows are included?",
    answer:
      "Colleges configure fee heads per campus, collect cash or Razorpay/UPI QR payments with printable PDF receipts, verify UTR references in the Accountant queue, and track concessions or refunds.",
  },
  {
    id: "4",
    question: "Are Staff self-service, Hostel, Transport, Library, and Canteen included?",
    answer:
      "Yes. Staff get onboarding profile links, camera photo capture, leaves, reimbursements, and payslips; dedicated portals handle hostel rooms/out-passes, bus routes/driver trips, library books, inventory, and canteen POS.",
  },
];

const FAQ_HIGHLIGHTS = [
  "Strict campus-level isolation across branches",
  "MPC, BiPC, CEC, MEC & HEC workflow coverage",
  "Cash, Razorpay & UPI UTR receipt verification",
];

const SaaSFAQSection = ({ faqList }) => {
  const [openIndex, setOpenIndex] = useState(0);
  const faqsToRender = Array.isArray(faqList) && faqList.length > 0 ? faqList : DEFAULT_FAQS;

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
            <div className="saas-section-tag">Questions &amp; Answers</div>
            <h2>Before you schedule a walkthrough</h2>
            <p>
              Clear answers on multi-campus scope, Intermediate groups, fee counters, staff tools, and campus facilities.
            </p>
          </div>

          <div className="faq-highlights-box">
            <strong>Included in every college rollout</strong>
            <ul className="faq-highlights-list">
              {FAQ_HIGHLIGHTS.map((item) => (
                <li key={item}>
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
