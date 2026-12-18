import ReadOnlyAcademicCalendar from "@/shared/components/ReadOnlyAcademicCalendar/ReadOnlyAcademicCalendar.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useFacultySafe } from "../FacultyContext.jsx";

export default function FacultyAcademicCalendar() {
  const { selectedCampusId, selectedCampus } = useCampusContext();
  const { selectedBoardId, selectedAcademicYearId, selectedAcademicYear } = useAcademicContext();
  const facultyCtx = useFacultySafe();
  const profile = facultyCtx?.profileData;

  const scope = {
    campusId: selectedCampusId || profile?.campusId,
    boardId: selectedBoardId || profile?.boardId,
    academicYearId: selectedAcademicYearId,
  };
  const contextLabel = [
    selectedCampus?.name || selectedCampus?.campusName,
    selectedAcademicYear?.academicYearName || selectedAcademicYear?.name,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div style={{ padding: "8px 0" }}>
      <ReadOnlyAcademicCalendar
        audienceGroup="staff"
        staffTypeGroup="teaching"
        allowCreateEvent
        scope={scope}
        contextLabel={contextLabel}
        subtitle="View published academic events, staff schedules, holidays, and examination dates."
      />
    </div>
  );
}
