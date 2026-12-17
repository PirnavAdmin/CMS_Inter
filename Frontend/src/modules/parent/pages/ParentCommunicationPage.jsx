import { Users } from "lucide-react";
import ParentLayout from "../components/ParentLayout.jsx";
import { useParentPortal } from "../context/ParentPortalContext.jsx";
import "../ParentDashboard.css";

export default function ParentCommunicationPage() {
  const { availableChildren = [] } = useParentPortal() || {};
  const mentors = Array.from(
    availableChildren
      .filter((c) => c?.mentor && c.mentor !== "—")
      .reduce((map, c) => {
        const key = `${String(c.mentor).trim().toLowerCase()}|${String(c.mentorMobile || c.mentorEmail || "").trim().toLowerCase()}`;
        if (!map.has(key)) {
          map.set(key, {
            id: c.id,
            name: c.mentor,
            role: c.mentorDesignation || "Class Teacher / Mentor",
            subject: c.programme || c.group || "Academic Mentor",
            contact: c.mentorMobile || c.mentorEmail || "—",
          });
        }
        return map;
      }, new Map())
      .values()
  );

  return (
    <ParentLayout
      title="Communication"
      subtitle="Connect with class teachers, academic mentors, and college leadership"
      breadcrumb={["Parent Portal", "Communication"]}
    >
      <div className="parent-dashboard-wrapper">
        <div className="parent-card">
          <div className="parent-card-header">
            <h3 className="parent-card-title">
              <Users size={18} /> Faculty & Mentor Directory
            </h3>
            <span style={{ fontSize: 13, color: "var(--cms-muted)" }}>Available for parent consultations</span>
          </div>
          <div className="parent-card-body">
            {mentors.length === 0 ? (
              <div style={{ textAlign: "center", padding: "24px 12px", color: "var(--cms-muted)", fontSize: 13.5 }}>
                No faculty mentors assigned yet for the selected student records.
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
                {mentors.map((tea) => (
                  <div key={tea.id} style={{ border: "1px solid var(--cms-border)", borderRadius: 12, padding: 16, background: "var(--cms-bg)" }}>
                    <div style={{ marginBottom: 8 }}>
                      <strong style={{ fontSize: 14.5, display: "block" }}>{tea.name}</strong>
                      <span style={{ fontSize: 12.5, color: "var(--cms-muted)" }}>{tea.subject} • {tea.role}</span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--cms-muted)" }}>
                      Contact: <strong>{tea.contact}</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </ParentLayout>
  );
}
