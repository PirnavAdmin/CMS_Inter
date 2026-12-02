import React from "react";
import { Sparkles, FileText, MessageSquare, Image as ImageIcon } from "lucide-react";

export default function SaaSCustomElementsDisplay({ items = [], className = "" }) {
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <div className={`saas-custom-elements-container ${className}`}>
      <div className="saas-custom-grid">
        {items.map((item, idx) => {
          if (!item) return null;
          if (item.type === "field") {
            return (
              <div key={item.id || idx} className="saas-custom-field-card saas-reveal">
                <span className="saas-custom-field-label">
                  <FileText size={14} className="saas-custom-icon" />
                  {item.label || "Information"}
                </span>
                <span className="saas-custom-field-value">{item.value || "—"}</span>
              </div>
            );
          }

          if (item.type === "message") {
            return (
              <div key={item.id || idx} className="saas-custom-message-card saas-reveal">
                <div className="saas-custom-msg-header">
                  <MessageSquare size={16} className="saas-custom-icon" />
                  <h4>{item.label || "Important Note"}</h4>
                </div>
                <p>{item.value}</p>
              </div>
            );
          }

          if (item.type === "image") {
            return (
              <div key={item.id || idx} className="saas-custom-image-card saas-reveal">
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
    </div>
  );
}
