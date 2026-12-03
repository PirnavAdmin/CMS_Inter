import React from "react";
import EnquiriesListView from "@/modules/admin/AdminEnquiry/components/EnquiriesListView.jsx";
import "./SuperAdminEnquiriesPage.css";

export default function SuperAdminEnquiriesPage() {
  return (
    <div className="sa-enquiries-container">
      <header className="sa-enquiries-header">
        <div>
          <span className="sa-enquiries-eyebrow">
            LANDING PAGE DEMO REQUESTS &amp; LEADS
          </span>
          <h1>Enquiry Management</h1>
          <p>
            Review live demo requests submitted directly from the landing page, contact prospective institutions, and update follow-up status.
          </p>
        </div>
      </header>

      <div className="sa-enquiries-body">
        <EnquiriesListView portalType="super-admin" />
      </div>
    </div>
  );
}
