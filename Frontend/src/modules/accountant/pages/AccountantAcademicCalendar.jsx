import ReadOnlyAcademicCalendar from "@/shared/components/ReadOnlyAcademicCalendar/ReadOnlyAcademicCalendar.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";

export default function AccountantAcademicCalendar() {
  const { selectedCampusId, selectedCampus } = useCampusContext();
  const { selectedAcademicYearId, selectedAcademicYear } = useAcademicContext();

  const scope = {
    campusId: selectedCampusId,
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
        staffTypeGroup="non-teaching"
        scope={scope}
        contextLabel={contextLabel}
        subtitle="View published institutional events, fee deadlines, and staff schedules."
      />
    </div>
  );
}
