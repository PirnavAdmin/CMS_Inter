import ReadOnlyAcademicCalendar from "./ReadOnlyAcademicCalendar.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { getAuthUser } from "@/modules/auth/authStorage.js";

/**
 * Shared staff-portal wrapper for ReadOnlyAcademicCalendar using the
 * authenticated staff member's campus and academic context.
 */
export default function StaffPortalAcademicCalendar({
  subtitle = "View published campus events, staff schedules, and institutional holidays.",
  includeExaminations,
}) {
  const { selectedCampusId, selectedCampus } = useCampusContext();
  const { selectedBoardId, selectedAcademicYearId, selectedAcademicYear } = useAcademicContext();
  const user = getAuthUser();
  const roleNorm = String(user?.role || "").toLowerCase().replace(/[^a-z]/g, "");
  const allowExaminations =
    typeof includeExaminations === "boolean"
      ? includeExaminations
      : !(
          roleNorm === "driver" ||
          roleNorm.includes("canteen") ||
          roleNorm.includes("kitchen") ||
          roleNorm.includes("nonteaching")
        );

  const scope = {
    campusId: selectedCampusId || user?.campusId,
    boardId: selectedBoardId || user?.boardId,
    academicYearId: selectedAcademicYearId || user?.academicYearId,
  };
  const contextLabel = [
    selectedCampus?.name || selectedCampus?.campusName || user?.campusName,
    selectedAcademicYear?.academicYearName || selectedAcademicYear?.name,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <ReadOnlyAcademicCalendar
      audienceGroup="staff"
      scope={scope}
      contextLabel={contextLabel}
      subtitle={subtitle}
      includeExaminations={allowExaminations}
    />
  );
}
