import ReadOnlyAcademicCalendar from "@/shared/components/ReadOnlyAcademicCalendar/ReadOnlyAcademicCalendar.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";

export default function NonTeachingAcademicCalendar() {
  const { selectedCampusId, selectedCampus } = useCampusContext();
  const scope = { campusId: selectedCampusId };
  const contextLabel = selectedCampus?.name || selectedCampus?.campusName || "";

  return (
    <ReadOnlyAcademicCalendar
      audienceGroup="staff"
      staffTypeGroup="non-teaching"
      scope={scope}
      contextLabel={contextLabel}
      subtitle="View published campus events, staff schedules, and institutional holidays."
    />
  );
}
