import { useMemo } from "react";
import { Users } from "lucide-react";
import { SkeletonPage } from "@/shared/components/Skeleton.jsx";
import StudentSyllabus from "@/modules/student/pages/StudentSyllabus.jsx";
import ParentLayout from "../components/ParentLayout.jsx";
import { useParentPortal } from "../context/ParentPortalContext.jsx";
import "@/modules/student/StudentDashboard.css";

const hasStudentPlacement = (student) => [
  student?.campusId ?? student?.CampusId,
  student?.boardId ?? student?.BoardId,
  student?.academicYearId ?? student?.AcademicYearId,
  student?.academicLevelId ?? student?.AcademicLevelId,
  student?.groupId ?? student?.GroupId,
  student?.programId ?? student?.ProgramId,
].every((value) => Number.isInteger(Number(value)) && Number(value) > 0);

export default function ParentSyllabusPage() {
  const { availableChildren, activeChildId, activeBaseChild, child, loading, error } = useParentPortal();
  const selectedChild = (availableChildren || []).find((item) =>
    String(item?.id || item?.studentId || "") === String(activeChildId || ""),
  ) || child || null;
  const profile = useMemo(() => selectedChild ? {
    ...(activeBaseChild || {}),
    ...(selectedChild.raw || {}),
    ...selectedChild,
    studentId: selectedChild.studentId || selectedChild.id || activeChildId,
  } : null, [activeBaseChild, activeChildId, selectedChild]);
  const waitingForPlacement = loading && selectedChild && !hasStudentPlacement(profile);

  return (
    <ParentLayout
      title={selectedChild ? `${selectedChild.name}'s Syllabus` : "Child Syllabus"}
      subtitle={selectedChild ? `${selectedChild.level} · ${selectedChild.programme} · Published syllabus and teaching progress` : "View your child's published syllabus and teaching progress."}
      breadcrumb={["Parent Portal", "Child Syllabus"]}
    >
      {loading && (!selectedChild || waitingForPlacement) ? <div className="parent-dashboard-wrapper"><SkeletonPage variant="table" columns={6} rows={5} /></div>
        : !selectedChild ? <div className="parent-dashboard-wrapper"><section className="parent-card" style={{ padding: 40, textAlign: "center" }}>
          <Users size={42} style={{ color: "var(--cms-muted)", margin: "0 auto 12px" }} />
          <h2>No linked child selected</h2>
          <p style={{ color: "var(--cms-muted)" }}>{error || "Select a linked child from the top navbar to view their syllabus."}</p>
        </section></div>
          : <div className="parent-syllabus-host" style={{
            "--sp-primary": "var(--cms-primary)",
            "--sp-primary-dark": "var(--cms-primary-dark)",
            "--sp-primary-hover": "var(--cms-primary-hover, var(--cms-primary-dark))",
            "--sp-primary-soft": "var(--cms-primary-soft)",
            "--sp-soft": "var(--cms-subtle, var(--cms-table-header, var(--cms-primary-soft)))",
            "--sp-surface": "var(--cms-surface, #fff)",
            "--sp-border": "var(--cms-border)",
            "--sp-text": "var(--cms-text)",
            "--sp-muted": "var(--cms-muted)",
          }}>
            <StudentSyllabus profileOverride={profile} showPageHeader={false} />
          </div>}
    </ParentLayout>
  );
}
