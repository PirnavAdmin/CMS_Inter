import ParentLayout from "../components/ParentLayout.jsx";
import { useParentPortal } from "../context/ParentPortalContext.jsx";
import ReadOnlyAcademicCalendar from "@/shared/components/ReadOnlyAcademicCalendar/ReadOnlyAcademicCalendar.jsx";

export default function ParentAcademicCalendarPage() {
  const { child, activeChildId } = useParentPortal();
  const scope = {
    campusId: child?.campusId,
    boardId: child?.boardId,
    academicYearId: child?.academicYearId,
    academicLevelId: child?.academicLevelId,
    groupId: child?.groupId,
    programId: child?.programId,
    sectionId: child?.sectionId,
  };
  const contextLabel = [child?.name, child?.academicYearName || child?.academicYear, child?.group]
    .filter(Boolean)
    .join(" · ");

  return (
    <ParentLayout
      title="Academic Calendar"
      subtitle="View published academic schedules, holidays, and examination dates for your child."
      hidePageHeader
    >
      <ReadOnlyAcademicCalendar
        audienceGroup="student"
        scope={scope}
        contextLabel={contextLabel}
        refreshKey={activeChildId || child?.id || ""}
        subtitle="View published academic schedules, holidays, and examination dates for your selected child."
      />
    </ParentLayout>
  );
}
