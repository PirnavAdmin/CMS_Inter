import React, { useEffect, useRef } from "react";
import { X, ShieldCheck } from "lucide-react";
import cert3d from "@/assets/sidebar-3d/certificates.png";

const SaaSPrivacyModal = ({ isOpen, onClose, brandName = "CMS Central", supportEmail }) => {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleBackdropClick = (e) => {
    if (e.target === dialogRef.current) {
      onClose?.();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="saas-native-dialog"
      aria-labelledby="privacy-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onClick={handleBackdropClick}
    >
      <div className="dialog-head">
        <div className="dialog-head-left">
          <img src={cert3d} alt="" aria-hidden="true" className="card-top-3d-img" />
          <div>
            <h2 id="privacy-dialog-title">Institutional Data &amp; Privacy</h2>
            <p>How {brandName} handles college, staff, and student records.</p>
          </div>
        </div>
        <button
          type="button"
          className="dialog-close-btn"
          aria-label="Close Privacy Policy dialog"
          onClick={onClose}
        >
          <X size={17} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body">
        <div className="demo-fields-stack">
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
            <ShieldCheck size={16} className="trust-icon" aria-hidden="true" />
            <span>Your institution owns its records</span>
          </div>
          <p className="workspace-summary" style={{ marginBottom: "8px" }}>
            Student profiles, attendance logs, fee receipts, marks, and staff records belong strictly to your college. {brandName} does not sell or share institutional data.
          </p>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
            <ShieldCheck size={16} className="trust-icon" aria-hidden="true" />
            <span>Campus-scoped access control</span>
          </div>
          <p className="workspace-summary" style={{ marginBottom: "8px" }}>
            Every college branch operates inside its own campus boundary with role-based permissions and action logging across administrative and portal endpoints.
          </p>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
            <ShieldCheck size={16} className="trust-icon" aria-hidden="true" />
            <span>Demo enquiry details</span>
          </div>
          <p className="workspace-summary" style={{ marginBottom: 0 }}>
            Details submitted on the enquiry or demo request form are used solely to schedule your product walkthrough.
            {supportEmail ? ` Reach out at ${supportEmail} for privacy questions.` : ""}
          </p>
        </div>

        <div className="dialog-actions-row">
          <button type="button" className="hero-btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
};

export default SaaSPrivacyModal;
