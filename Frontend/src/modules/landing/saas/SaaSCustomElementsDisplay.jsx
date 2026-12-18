import React from "react";
import { FileText, MessageSquare } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";

export default function SaaSCustomElementsDisplay({ items = [], className = "" }) {
  const shouldReduce = useReducedMotion();
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <motion.div
      className={`saas-custom-elements-container ${className}`}
      initial={shouldReduce ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="saas-custom-grid">
        {items.map((item, idx) => {
          if (!item) return null;
          if (item.type === "field") {
            return (
              <div key={item.id || idx} className="saas-custom-field-card">
                <span className="saas-custom-field-label">
                  <FileText size={14} className="saas-custom-icon" aria-hidden="true" />
                  {item.label || "Information"}
                </span>
                <span className="saas-custom-field-value">{item.value || "—"}</span>
              </div>
            );
          }

          if (item.type === "message") {
            return (
              <div key={item.id || idx} className="saas-custom-message-card">
                <div className="saas-custom-msg-header">
                  <MessageSquare size={16} className="saas-custom-icon" aria-hidden="true" />
                  <h4>{item.label || "Important Note"}</h4>
                </div>
                <p>{item.value}</p>
              </div>
            );
          }

          if (item.type === "image") {
            return (
              <div key={item.id || idx} className="saas-custom-image-card">
                {item.value && (
                  <img
                    src={item.value}
                    alt={item.label || "Feature photo"}
                    className="saas-custom-img"
                    onError={(e) => {
                      e.target.style.display = "none";
                    }}
                  />
                )}
                {item.label && <span className="saas-custom-img-caption">{item.label}</span>}
              </div>
            );
          }

          return null;
        })}
      </div>
    </motion.div>
  );
}
