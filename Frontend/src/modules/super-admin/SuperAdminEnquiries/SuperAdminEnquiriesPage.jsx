import React from "react";
import EnquiriesListView from "@/modules/admin/AdminEnquiry/components/EnquiriesListView.jsx";
import "./SuperAdminEnquiriesPage.css";

export default function SuperAdminEnquiriesPage() {
  return (
    <div className="sa-enquiries-container">
      <header className="sa-enquiries-header">
        <div>
          <span className="sa-enquiries-eyebrow">
            ADMISSIONS &amp; DEMO ENQUIRIES
          </span>
          <h1>Enquiry Management</h1>
          <p>
            Monitor prospective student admissions, landing page demo requests, track follow-ups, and log consultation notes.
          </p>
        </div>
      </header>

      <div className="sa-enquiries-body">
        <EnquiriesListView portalType="super-admin" />
      </div>
    </div>
  );
}
