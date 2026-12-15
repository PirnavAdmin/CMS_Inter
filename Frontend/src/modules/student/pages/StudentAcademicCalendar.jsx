import ReadOnlyAcademicCalendar from "@/shared/components/ReadOnlyAcademicCalendar/ReadOnlyAcademicCalendar.jsx";
import { useStudentProfile } from "../context/StudentProfileContext.jsx";

export default function StudentAcademicCalendar() {
  const { profile: student } = useStudentProfile();
  const scope = {
    campusId: student?.campusId,
    boardId: student?.boardId,
    academicYearId: student?.academicYearId,
    academicLevelId: student?.academicLevelId,
    groupId: student?.groupId,
    programId: student?.programId,
    sectionId: student?.sectionId,
  };
  const contextLabel = [student?.academicYearName, student?.groupName, student?.sectionName].filter(Boolean).join(" · ");

  return (
    <div className="sp-page">
      <ReadOnlyAcademicCalendar
        audienceGroup="student"
        scope={scope}
        contextLabel={contextLabel}
        subtitle="View published academic schedules, holidays, and examination dates for your class."
      />
    </div>
  );
}
