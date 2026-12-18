import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import ReadOnlyAcademicCalendar from "@/shared/components/ReadOnlyAcademicCalendar/ReadOnlyAcademicCalendar.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";

export default function PrincipalAcademicCalendarPage() {
  const { selectedCampusId, selectedCampus } = useCampusContext();
  const { selectedBoardId, selectedAcademicYearId, selectedAcademicYear } = useAcademicContext();

  const scope = {
    campusId: selectedCampusId,
    boardId: selectedBoardId,
    academicYearId: selectedAcademicYearId,
  };
  const contextLabel = [
    selectedCampus?.name || selectedCampus?.campusName,
    selectedAcademicYear?.academicYearName || selectedAcademicYear?.name,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <DashboardLayout
      title="Academic Calendar"
      subtitle="View published academic schedules, staff events, holidays, and examination dates."
      hidePageHeader
    >
      <ReadOnlyAcademicCalendar
        audienceGroup="staff"
        allowCreateEvent
        scope={scope}
        contextLabel={contextLabel}
        subtitle="View published academic schedules, staff events, holidays, and examination dates."
      />
    </DashboardLayout>
  );
}
