import React, { useState } from "react";
import { ChevronDown } from "lucide-react";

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

const SaaSFAQSection = ({ faqList }) => {
  const [openIndex, setOpenIndex] = useState(0);
  const faqsToRender = Array.isArray(faqList) && faqList.length > 0 ? faqList : DEFAULT_FAQS;

  const toggleFaq = (idx) => {
    setOpenIndex((prev) => (prev === idx ? -1 : idx));
  };

  return (
    <section id="faq" className="saas-faq-section">
      <div className="saas-section-inner">
        <div className="section-header-center saas-reveal">
          <div className="saas-section-tag">Questions &amp; Answers</div>
          <h2>Before you schedule a walkthrough</h2>
          <p>
            Clear answers on multi-campus scope, academics, fees, staff tools, and campus facilities.
          </p>
        </div>

        <div className="faq-accordion-container saas-reveal">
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
    </section>
  );
};

export default SaaSFAQSection;
