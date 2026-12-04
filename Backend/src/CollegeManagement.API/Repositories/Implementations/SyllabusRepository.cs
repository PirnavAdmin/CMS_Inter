using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Board.Responses;
using CollegeManagement.API.DTOs.Syllabus;
using CollegeManagement.API.Models.Syllabus;
using CollegeManagement.API.Repositories.Interfaces;
using Dapper;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations
{
    public class SyllabusRepository : ISyllabusRepository
    {
        private readonly AppDbContext _db;

        public SyllabusRepository(AppDbContext db)
        {
            _db = db;
        }

        private async Task<IDbConnection> GetOpenConnectionAsync()
        {
            var conn = _db.Database.GetDbConnection();
            if (conn.State != ConnectionState.Open)
            {
                await conn.OpenAsync();
            }
            return conn;
        }

        public async Task<int?> GetSyllabusCollegeIdAsync(int syllabusId)
        {
            return await _db.Syllabi
                .AsNoTracking()
                .Where(s => s.SyllabusId == syllabusId && !s.IsDeleted)
                .Select(s => (int?)s.CollegeId)
                .FirstOrDefaultAsync();
        }

        public async Task<int?> GetTeachingPlanCollegeIdAsync(int teachingPlanId)
        {
            return await _db.SyllabusTeachingPlans
                .AsNoTracking()
                .Where(p => p.TeachingPlanId == teachingPlanId && !p.IsDeleted)
                .Select(p => (int?)p.CollegeId)
                .FirstOrDefaultAsync();
        }

        public async Task<SyllabusLookupsResponseDto> GetLookupsAsync(int collegeId, SyllabusLookupFilterDto filter)
        {
            var conn = await GetOpenConnectionAsync();
            var result = new SyllabusLookupsResponseDto();

            const string campusesSql = @"
                SELECT CampusId AS Id, CampusName AS Name, CampusCode AS Code
                FROM Campuses
                WHERE CollegeId = @CollegeId AND IsActive = 1
                ORDER BY DisplayOrder ASC, CampusName ASC;";
            result.Campuses = (await conn.QueryAsync<SyllabusLookupOptionDto>(campusesSql, new { CollegeId = collegeId })).ToList();

            const string boardsSql = @"
                SELECT BoardId AS Id, BoardName AS Name, BoardCode AS Code
                FROM Boards
                WHERE CollegeId = @CollegeId AND IsActive = 1
                ORDER BY BoardName ASC;";
            result.Boards = (await conn.QueryAsync<SyllabusLookupOptionDto>(boardsSql, new { CollegeId = collegeId })).ToList();

            const string academicYearsSql = @"
                SELECT AcademicYearId AS Id, AcademicYearName AS Name, NULL AS Code
                FROM AcademicYears
                WHERE CollegeId = @CollegeId AND IsActive = 1
                  AND (@CampusId IS NULL OR CampusId IS NULL OR CampusId = @CampusId)
                  AND (@BoardId IS NULL OR BoardId IS NULL OR BoardId = @BoardId)
                ORDER BY AcademicYearId DESC;";
            result.AcademicYears = (await conn.QueryAsync<SyllabusLookupOptionDto>(academicYearsSql, new
            {
                CollegeId = collegeId,
                filter.CampusId,
                filter.BoardId
            })).ToList();

            const string levelsSql = @"
                SELECT AcademicLevelId AS Id, LevelName AS Name, LevelCode AS Code
                FROM AcademicLevels
                WHERE IsActive = 1
                ORDER BY DisplayOrder ASC, LevelName ASC;";
            result.AcademicLevels = (await conn.QueryAsync<SyllabusLookupOptionDto>(levelsSql)).ToList();

            const string groupsSql = @"
                SELECT DISTINCT g.GroupId AS Id, g.GroupName AS Name, g.GroupCode AS Code
                FROM `Groups` g
                WHERE g.CollegeId = @CollegeId AND g.IsActive = 1
                  AND (@BoardId IS NULL OR g.BoardId = @BoardId)
                  AND (@AcademicLevelId IS NULL OR g.AcademicLevelId IS NULL OR g.AcademicLevelId = @AcademicLevelId)
                  AND (@AcademicYearId IS NULL OR g.AcademicYearId IS NULL OR g.AcademicYearId = @AcademicYearId)
                ORDER BY g.GroupName ASC;";
            result.Groups = (await conn.QueryAsync<SyllabusLookupOptionDto>(groupsSql, new
            {
                CollegeId = collegeId,
                filter.BoardId,
                filter.AcademicLevelId,
                filter.AcademicYearId
            })).ToList();

            // Programs filtered by GroupPrograms if the group has configured links, otherwise all active programs
            bool hasGroupPrograms = false;
            if (filter.GroupId.HasValue && filter.GroupId.Value > 0)
            {
                hasGroupPrograms = await conn.ExecuteScalarAsync<int>(
                    "SELECT COUNT(*) FROM GroupPrograms WHERE GroupId = @GroupId AND IsActive = 1;",
                    new { filter.GroupId }) > 0;
            }

            string programsSql = hasGroupPrograms
                ? @"SELECT p.ProgramId AS Id, p.ProgramName AS Name, NULL AS Code
                    FROM Programs p
                    INNER JOIN GroupPrograms gp ON gp.ProgramId = p.ProgramId AND gp.IsActive = 1
                    WHERE p.IsActive = 1 AND gp.GroupId = @GroupId
                    ORDER BY p.ProgramId ASC;"
                : @"SELECT p.ProgramId AS Id, p.ProgramName AS Name, NULL AS Code
                    FROM Programs p
                    WHERE p.IsActive = 1
                    ORDER BY p.ProgramId ASC;";
            result.Programs = (await conn.QueryAsync<SyllabusLookupOptionDto>(programsSql, new { filter.GroupId })).ToList();

            const string subjectsSql = @"
                SELECT SubjectId AS Id, SubjectName AS Name, SubjectCode AS Code,
                       BoardId, AcademicLevelId, GroupId, AcademicYearId, CampusId
                FROM Subjects
                WHERE CollegeId = @CollegeId AND IsActive = 1
                  AND (@CampusId IS NULL OR CampusId IS NULL OR CampusId = @CampusId)
                  AND (@BoardId IS NULL OR BoardId = @BoardId)
                  AND (@AcademicLevelId IS NULL OR AcademicLevelId = @AcademicLevelId)
                  AND (@GroupId IS NULL OR GroupId = @GroupId)
                  AND (@AcademicYearId IS NULL OR AcademicYearId IS NULL OR AcademicYearId = @AcademicYearId)
                ORDER BY SubjectName ASC;";
            result.Subjects = (await conn.QueryAsync<SyllabusSubjectLookupDto>(subjectsSql, new
            {
                CollegeId = collegeId,
                filter.CampusId,
                filter.BoardId,
                filter.AcademicLevelId,
                filter.GroupId,
                filter.AcademicYearId
            })).ToList();

            const string sectionsSql = @"
                SELECT sec.SectionId AS Id, sec.SectionName AS Name, NULL AS Code,
                       sec.CampusId, IFNULL(sec.BoardId, 0) AS BoardId, sec.AcademicYearId,
                       IFNULL(sec.AcademicLevelId, 0) AS AcademicLevelId,
                       IFNULL(sec.GroupId, 0) AS GroupId, sec.ProgramId
                FROM Sections sec
                INNER JOIN Campuses c ON c.CampusId = sec.CampusId
                WHERE c.CollegeId = @CollegeId AND sec.IsActive = 1
                  AND (@CampusId IS NULL OR sec.CampusId = @CampusId)
                  AND (@BoardId IS NULL OR sec.BoardId IS NULL OR sec.BoardId = @BoardId)
                  AND (@AcademicYearId IS NULL OR sec.AcademicYearId = @AcademicYearId)
                  AND (@AcademicLevelId IS NULL OR sec.AcademicLevelId IS NULL OR sec.AcademicLevelId = @AcademicLevelId)
                  AND (@GroupId IS NULL OR sec.GroupId IS NULL OR sec.GroupId = @GroupId)
                  AND (@ProgramId IS NULL OR sec.ProgramId = @ProgramId)
                ORDER BY sec.SectionName ASC;";
            result.Sections = (await conn.QueryAsync<SyllabusSectionLookupDto>(sectionsSql, new
            {
                CollegeId = collegeId,
                filter.CampusId,
                filter.BoardId,
                filter.AcademicYearId,
                filter.AcademicLevelId,
                filter.GroupId,
                filter.ProgramId
            })).ToList();

            const string facultySql = @"
                SELECT st.Id AS StaffId,
                       TRIM(CONCAT(st.FirstName, ' ', st.LastName)) AS FullName,
                       st.EmployeeId,
                       st.Designation,
                       st.CampusId,
                       CASE WHEN @SubjectId IS NOT NULL AND EXISTS (
                           SELECT 1 FROM StaffSubjectAllocations ssa
                           WHERE ssa.StaffId = st.Id AND ssa.SubjectId = @SubjectId
                       ) THEN 1 ELSE 0 END AS IsAllocatedToSubject,
                       CASE WHEN @SectionId IS NOT NULL AND EXISTS (
                           SELECT 1 FROM Timetables tt
                           WHERE tt.StaffId = st.Id
                             AND tt.SectionId = @SectionId
                             AND (@SubjectId IS NULL OR tt.SubjectId = @SubjectId)
                       ) THEN 1 ELSE 0 END AS IsAssignedToSectionTimetable
                FROM Staff st
                INNER JOIN Campuses c ON c.CampusId = st.CampusId
                WHERE c.CollegeId = @CollegeId
                  AND (@CampusId IS NULL OR st.CampusId = @CampusId)
                  AND st.StaffType = 'Teaching'
                  AND st.Status = 'Active'
                  AND IFNULL(st.IsDeleted, 0) = 0
                ORDER BY IsAssignedToSectionTimetable DESC, IsAllocatedToSubject DESC, st.FirstName ASC, st.LastName ASC;";
            result.Faculty = (await conn.QueryAsync<SyllabusFacultyLookupDto>(facultySql, new
            {
                CollegeId = collegeId,
                filter.CampusId,
                filter.SubjectId,
                filter.SectionId
            })).ToList();

            // Published syllabi + chapters for Teaching Plan assignment modal
            const string pubSql = @"
                SELECT s.SyllabusId, s.Title, s.Version, s.SubjectId, sub.SubjectName,
                       s.AcademicLevelId, al.LevelName AS AcademicLevelName,
                       s.GroupId, g.GroupName, s.ProgramId, p.ProgramName
                FROM Syllabi s
                INNER JOIN Subjects sub ON sub.SubjectId = s.SubjectId
                INNER JOIN AcademicLevels al ON al.AcademicLevelId = s.AcademicLevelId
                INNER JOIN `Groups` g ON g.GroupId = s.GroupId
                INNER JOIN Programs p ON p.ProgramId = s.ProgramId
                WHERE s.IsDeleted = 0
                  AND s.CollegeId = @CollegeId
                  AND s.Status = 'Published'
                  AND (@CampusId IS NULL OR s.CampusId = @CampusId)
                  AND (@BoardId IS NULL OR s.BoardId = @BoardId)
                  AND (@AcademicYearId IS NULL OR s.AcademicYearId = @AcademicYearId)
                  AND (@AcademicLevelId IS NULL OR s.AcademicLevelId = @AcademicLevelId)
                  AND (@GroupId IS NULL OR s.GroupId = @GroupId)
                  AND (@ProgramId IS NULL OR s.ProgramId = @ProgramId)
                  AND (@SubjectId IS NULL OR s.SubjectId = @SubjectId)
                ORDER BY sub.SubjectName ASC, s.Title ASC;";

            var pubSyllabi = (await conn.QueryAsync<PublishedSyllabusLookupDto>(pubSql, new
            {
                CollegeId = collegeId,
                filter.CampusId,
                filter.BoardId,
                filter.AcademicYearId,
                filter.AcademicLevelId,
                filter.GroupId,
                filter.ProgramId,
                filter.SubjectId
            })).ToList();

            if (pubSyllabi.Count > 0)
            {
                var ids = pubSyllabi.Select(x => x.SyllabusId).ToList();
                const string chapSql = @"
                    SELECT sc.SyllabusId, sc.ChapterId, sc.ChapterName, sc.EstimatedPeriods, sc.SequenceNo,
                           (SELECT COUNT(*) FROM SyllabusTopics t WHERE t.ChapterId = sc.ChapterId AND t.IsDeleted = 0) AS TopicCount
                    FROM SyllabusChapters sc
                    WHERE sc.IsDeleted = 0 AND sc.SyllabusId IN @Ids
                    ORDER BY sc.SequenceNo ASC, sc.ChapterId ASC;";
                var chapRows = (await conn.QueryAsync<PublishedChapterRow>(chapSql, new { Ids = ids })).ToList();
                var lookup = chapRows.GroupBy(c => c.SyllabusId).ToDictionary(g => g.Key, g => g.Select(c => new PublishedSyllabusChapterOptionDto
                {
                    ChapterId = c.ChapterId,
                    ChapterName = c.ChapterName,
                    EstimatedPeriods = c.EstimatedPeriods,
                    SequenceNo = c.SequenceNo,
                    TopicCount = c.TopicCount
                }).ToList());

                foreach (var item in pubSyllabi)
                {
                    if (lookup.TryGetValue(item.SyllabusId, out var chaps))
                    {
                        item.Chapters = chaps;
                    }
                }
            }

            result.PublishedSyllabi = pubSyllabi;
            return result;
        }

        public async Task<(bool IsValid, string? ErrorMessage)> ValidateAcademicHierarchyAsync(
            int collegeId, int campusId, int boardId, int academicYearId,
            int academicLevelId, int groupId, int programId, int subjectId)
        {
            var conn = await GetOpenConnectionAsync();

            var campusCollegeId = await conn.ExecuteScalarAsync<int?>(
                "SELECT CollegeId FROM Campuses WHERE CampusId = @CampusId AND IsActive = 1 LIMIT 1;",
                new { CampusId = campusId });
            if (!campusCollegeId.HasValue || campusCollegeId.Value != collegeId)
                return (false, "Invalid campus for the active college.");

            var boardCollegeId = await conn.ExecuteScalarAsync<int?>(
                "SELECT CollegeId FROM Boards WHERE BoardId = @BoardId AND IsActive = 1 LIMIT 1;",
                new { BoardId = boardId });
            if (!boardCollegeId.HasValue || boardCollegeId.Value != collegeId)
                return (false, "Invalid board for the active college.");

            var ay = await conn.QueryFirstOrDefaultAsync<(int CollegeId, int? CampusId, int? BoardId)?>(
                "SELECT CollegeId, CampusId, BoardId FROM AcademicYears WHERE AcademicYearId = @AcademicYearId AND IsActive = 1 LIMIT 1;",
                new { AcademicYearId = academicYearId });
            if (!ay.HasValue || ay.Value.CollegeId != collegeId)
                return (false, "Invalid academic year for the active college.");
            if (ay.Value.CampusId.HasValue && ay.Value.CampusId.Value != campusId)
                return (false, "Selected academic year does not belong to the chosen campus.");
            if (ay.Value.BoardId.HasValue && ay.Value.BoardId.Value != boardId)
                return (false, "Selected academic year does not belong to the chosen board.");

            var levelExists = await conn.ExecuteScalarAsync<int>(
                "SELECT COUNT(*) FROM AcademicLevels WHERE AcademicLevelId = @AcademicLevelId AND IsActive = 1;",
                new { AcademicLevelId = academicLevelId }) > 0;
            if (!levelExists)
                return (false, "Invalid or inactive academic level.");

            var grp = await conn.QueryFirstOrDefaultAsync<(int CollegeId, int BoardId, int? AcademicLevelId, int? AcademicYearId)?>(
                "SELECT CollegeId, BoardId, AcademicLevelId, AcademicYearId FROM `Groups` WHERE GroupId = @GroupId AND IsActive = 1 LIMIT 1;",
                new { GroupId = groupId });
            if (!grp.HasValue || grp.Value.CollegeId != collegeId)
                return (false, "Invalid group for the active college.");
            if (grp.Value.BoardId != boardId)
                return (false, "Selected group does not belong to the chosen board.");
            if (grp.Value.AcademicLevelId.HasValue && grp.Value.AcademicLevelId.Value != academicLevelId)
                return (false, "Selected group does not match the chosen academic level.");

            var progExists = await conn.ExecuteScalarAsync<int>(
                "SELECT COUNT(*) FROM Programs WHERE ProgramId = @ProgramId AND IsActive = 1;",
                new { ProgramId = programId }) > 0;
            if (!progExists)
                return (false, "Invalid or inactive program.");

            var gpConfigured = await conn.ExecuteScalarAsync<int>(
                "SELECT COUNT(*) FROM GroupPrograms WHERE GroupId = @GroupId AND IsActive = 1;",
                new { GroupId = groupId }) > 0;
            if (gpConfigured)
            {
                var gpValid = await conn.ExecuteScalarAsync<int>(
                    "SELECT COUNT(*) FROM GroupPrograms WHERE GroupId = @GroupId AND ProgramId = @ProgramId AND IsActive = 1;",
                    new { GroupId = groupId, ProgramId = programId }) > 0;
                if (!gpValid)
                    return (false, "Selected program is not mapped to the chosen group.");
            }

            var sub = await conn.QueryFirstOrDefaultAsync<(int CollegeId, int? CampusId, int BoardId, int AcademicLevelId, int GroupId, int? AcademicYearId)?>(
                "SELECT CollegeId, CampusId, BoardId, AcademicLevelId, GroupId, AcademicYearId FROM Subjects WHERE SubjectId = @SubjectId AND IsActive = 1 LIMIT 1;",
                new { SubjectId = subjectId });
            if (!sub.HasValue || sub.Value.CollegeId != collegeId)
                return (false, "Invalid subject for the active college.");
            if (sub.Value.CampusId.HasValue && sub.Value.CampusId.Value != campusId)
                return (false, "Selected subject does not belong to the chosen campus.");
            if (sub.Value.BoardId != boardId)
                return (false, "Selected subject does not belong to the chosen board.");
            if (sub.Value.AcademicLevelId != academicLevelId)
                return (false, "Selected subject does not belong to the chosen academic level.");
            if (sub.Value.GroupId != groupId)
                return (false, "Selected subject does not belong to the chosen group.");
            if (sub.Value.AcademicYearId.HasValue && sub.Value.AcademicYearId.Value != academicYearId)
                return (false, "Selected subject does not belong to the chosen academic year.");

            return (true, null);
        }

        public async Task<(bool IsValid, string? ErrorMessage)> ValidateTeachingPlanContextAsync(
            int collegeId, int syllabusId, int chapterId, int sectionId, int facultyStaffId)
        {
            var syllabus = await _db.Syllabi
                .AsNoTracking()
                .FirstOrDefaultAsync(s => s.SyllabusId == syllabusId && !s.IsDeleted && s.CollegeId == collegeId);
            if (syllabus == null)
                return (false, "Selected syllabus was not found.");

            if (!string.Equals(syllabus.Status, "Published", StringComparison.OrdinalIgnoreCase))
                return (false, "Only a Published syllabus can be assigned in a teaching plan.");

            var chapterBelongs = await _db.SyllabusChapters
                .AsNoTracking()
                .AnyAsync(c => c.ChapterId == chapterId && c.SyllabusId == syllabusId && !c.IsDeleted);
            if (!chapterBelongs)
                return (false, "Selected chapter does not belong to the chosen syllabus.");

            var conn = await GetOpenConnectionAsync();

            var sec = await conn.QueryFirstOrDefaultAsync<SectionContextRow?>(
                @"SELECT sec.SectionId, c.CollegeId, sec.CampusId, sec.BoardId, sec.AcademicYearId,
                         sec.AcademicLevelId, sec.GroupId, sec.ProgramId
                  FROM Sections sec
                  INNER JOIN Campuses c ON c.CampusId = sec.CampusId
                  WHERE sec.SectionId = @SectionId AND sec.IsActive = 1 LIMIT 1;",
                new { SectionId = sectionId });

            if (sec == null || sec.CollegeId != collegeId)
                return (false, "Selected section was not found for this college.");

            if (sec.CampusId != syllabus.CampusId ||
                sec.AcademicYearId != syllabus.AcademicYearId ||
                sec.ProgramId != syllabus.ProgramId ||
                (sec.BoardId.HasValue && sec.BoardId.Value != syllabus.BoardId) ||
                (sec.AcademicLevelId.HasValue && sec.AcademicLevelId.Value != syllabus.AcademicLevelId) ||
                (sec.GroupId.HasValue && sec.GroupId.Value != syllabus.GroupId))
            {
                return (false, "Selected section does not belong to the syllabus's campus, board, academic year, level, group, or program.");
            }

            var staff = await conn.QueryFirstOrDefaultAsync<(int CollegeId, string StaffType, string Status)?>(
                @"SELECT c.CollegeId, st.StaffType, st.Status
                  FROM Staff st
                  INNER JOIN Campuses c ON c.CampusId = st.CampusId
                  WHERE st.Id = @StaffId AND IFNULL(st.IsDeleted, 0) = 0 LIMIT 1;",
                new { StaffId = facultyStaffId });

            if (!staff.HasValue || staff.Value.CollegeId != collegeId)
                return (false, "Selected faculty member was not found for this college.");
            if (!string.Equals(staff.Value.StaffType, "Teaching", StringComparison.OrdinalIgnoreCase))
                return (false, "Assigned staff member must have StaffType = Teaching.");
            if (!string.Equals(staff.Value.Status, "Active", StringComparison.OrdinalIgnoreCase))
                return (false, "Assigned faculty member must be Active.");

            return (true, null);
        }

        public async Task<SyllabusOverviewResponseDto> GetOverviewAsync(int collegeId, SyllabusOverviewFilterDto filter)
        {
            var conn = await GetOpenConnectionAsync();
            var today = DateTime.UtcNow.Date;
            var sectionPage = Math.Max(1, filter.SectionPage);
            var sectionPageSize = Math.Clamp(filter.SectionPageSize, 1, 100);
            var delayedPage = Math.Max(1, filter.DelayedPage);
            var delayedPageSize = Math.Clamp(filter.DelayedPageSize, 1, 100);

            var response = new SyllabusOverviewResponseDto();

            var statsRow = await conn.QueryFirstOrDefaultAsync<OverviewStatsRow>(
                "usp_Syllabus_GetOverviewStats",
                new
                {
                    p_CollegeId = collegeId,
                    p_CampusId = filter.CampusId,
                    p_BoardId = filter.BoardId,
                    p_AcademicYearId = filter.AcademicYearId,
                    p_AsOfDate = today
                },
                commandType: CommandType.StoredProcedure);

            // Load active teaching plan rows with weights for weighted completion + section & subject aggregations
            const string plansSql = @"
                SELECT tp.TeachingPlanId, tp.SyllabusId, tp.ChapterId, tp.SectionId, tp.FacultyStaffId,
                       tp.PlannedCompletionDate, tp.ProgressPercentage, tp.ChapterCompleted, tp.Status,
                       s.SubjectId, sub.SubjectName,
                       s.AcademicLevelId, al.LevelName AS AcademicLevelName,
                       s.GroupId, g.GroupName,
                       s.ProgramId, p.ProgramName,
                       sc.ChapterName,
                       sec.SectionName,
                       TRIM(CONCAT(st.FirstName, ' ', st.LastName)) AS FacultyName,
                       (SELECT COUNT(*) FROM SyllabusTopics t WHERE t.ChapterId = tp.ChapterId AND t.IsDeleted = 0) AS TopicCount,
                       (SELECT COUNT(*) FROM SyllabusTeachingPlanTopicProgress pt
                        INNER JOIN SyllabusTopics t ON t.TopicId = pt.TopicId AND t.IsDeleted = 0
                        WHERE pt.TeachingPlanId = tp.TeachingPlanId AND pt.IsCompleted = 1) AS CompletedTopicCount
                FROM SyllabusTeachingPlans tp
                INNER JOIN Syllabi s ON s.SyllabusId = tp.SyllabusId
                INNER JOIN SyllabusChapters sc ON sc.ChapterId = tp.ChapterId AND sc.IsDeleted = 0
                INNER JOIN Subjects sub ON sub.SubjectId = s.SubjectId
                INNER JOIN AcademicLevels al ON al.AcademicLevelId = s.AcademicLevelId
                INNER JOIN `Groups` g ON g.GroupId = s.GroupId
                INNER JOIN Programs p ON p.ProgramId = s.ProgramId
                INNER JOIN Sections sec ON sec.SectionId = tp.SectionId
                INNER JOIN Staff st ON st.Id = tp.FacultyStaffId
                WHERE tp.IsDeleted = 0
                  AND s.IsDeleted = 0
                  AND s.CollegeId = @CollegeId
                  AND (@CampusId IS NULL OR s.CampusId = @CampusId)
                  AND (@BoardId IS NULL OR s.BoardId = @BoardId)
                  AND (@AcademicYearId IS NULL OR s.AcademicYearId = @AcademicYearId);";

            var planRows = (await conn.QueryAsync<OverviewPlanRow>(plansSql, new
            {
                CollegeId = collegeId,
                filter.CampusId,
                filter.BoardId,
                filter.AcademicYearId
            })).ToList();

            var totalWeight = planRows.Sum(r => Math.Max(1, r.TopicCount));
            var completedWeight = planRows.Sum(r => r.TopicCount > 0 ? r.CompletedTopicCount : (r.ChapterCompleted ? 1 : 0));
            var overallPct = totalWeight > 0 ? (int)Math.Round(completedWeight * 100.0 / totalWeight, MidpointRounding.AwayFromZero) : 0;

            response.Kpis = new SyllabusOverviewKpisDto
            {
                TotalSubjects = statsRow?.TotalSubjects ?? 0,
                TotalChapters = statsRow?.TotalChapters ?? 0,
                CompletedPlannedChapters = statsRow?.CompletedPlannedChapters ?? 0,
                PendingPlannedChapters = statsRow?.PendingPlannedChapters ?? 0,
                OverallSyllabusCompletionPercentage = overallPct,
                DelayedTeachingPlans = statsRow?.DelayedTeachingPlans ?? 0
            };

            // Subject-wise Syllabus Completion (preserve subjects with published syllabi too)
            const string pubSubjectsSql = @"
                SELECT DISTINCT s.SubjectId, sub.SubjectName
                FROM Syllabi s
                INNER JOIN Subjects sub ON sub.SubjectId = s.SubjectId
                WHERE s.IsDeleted = 0 AND s.Status = 'Published'
                  AND s.CollegeId = @CollegeId
                  AND (@CampusId IS NULL OR s.CampusId = @CampusId)
                  AND (@BoardId IS NULL OR s.BoardId = @BoardId)
                  AND (@AcademicYearId IS NULL OR s.AcademicYearId = @AcademicYearId)
                ORDER BY sub.SubjectName ASC;";

            var pubSubjects = (await conn.QueryAsync<(int SubjectId, string SubjectName)>(pubSubjectsSql, new
            {
                CollegeId = collegeId,
                filter.CampusId,
                filter.BoardId,
                filter.AcademicYearId
            })).ToList();

            var plansBySubject = planRows.GroupBy(p => p.SubjectId).ToDictionary(g => g.Key, g => g.ToList());
            var subjectSummaries = new List<SubjectCompletionSummaryDto>();
            foreach (var sub in pubSubjects)
            {
                plansBySubject.TryGetValue(sub.SubjectId, out var subPlans);
                subPlans ??= new List<OverviewPlanRow>();
                var wTotal = subPlans.Sum(r => Math.Max(1, r.TopicCount));
                var wDone = subPlans.Sum(r => r.TopicCount > 0 ? r.CompletedTopicCount : (r.ChapterCompleted ? 1 : 0));
                subjectSummaries.Add(new SubjectCompletionSummaryDto
                {
                    SubjectId = sub.SubjectId,
                    SubjectName = sub.SubjectName,
                    CompletedChapters = subPlans.Count(r => r.ProgressPercentage == 100),
                    TotalPlannedChapters = subPlans.Count,
                    CompletionPercentage = wTotal > 0 ? (int)Math.Round(wDone * 100.0 / wTotal, MidpointRounding.AwayFromZero) : 0
                });
            }
            response.SubjectCompletion = subjectSummaries;

            // Section-wise Progress (grouped by Level + Group + Program + Section + Subject + Faculty)
            var sectionGrouped = planRows
                .GroupBy(r => new
                {
                    r.AcademicLevelId,
                    r.AcademicLevelName,
                    r.GroupId,
                    r.GroupName,
                    r.ProgramId,
                    r.ProgramName,
                    r.SectionId,
                    r.SectionName,
                    r.SubjectId,
                    r.SubjectName,
                    r.FacultyStaffId,
                    r.FacultyName
                })
                .Select(g =>
                {
                    var wTotal = g.Sum(r => Math.Max(1, r.TopicCount));
                    var wDone = g.Sum(r => r.TopicCount > 0 ? r.CompletedTopicCount : (r.ChapterCompleted ? 1 : 0));
                    var pct = wTotal > 0 ? (int)Math.Round(wDone * 100.0 / wTotal, MidpointRounding.AwayFromZero) : 0;
                    var completedChapters = g.Count(r => r.ProgressPercentage == 100);
                    return new SectionWiseProgressDto
                    {
                        AcademicLevelId = g.Key.AcademicLevelId,
                        AcademicLevelName = g.Key.AcademicLevelName,
                        GroupId = g.Key.GroupId,
                        GroupName = g.Key.GroupName,
                        ProgramId = g.Key.ProgramId,
                        ProgramName = g.Key.ProgramName,
                        SectionId = g.Key.SectionId,
                        SectionName = g.Key.SectionName,
                        SubjectId = g.Key.SubjectId,
                        SubjectName = g.Key.SubjectName,
                        FacultyStaffId = g.Key.FacultyStaffId,
                        FacultyName = g.Key.FacultyName,
                        TotalChapters = g.Count(),
                        CompletedChapters = completedChapters,
                        ProgressPercentage = pct,
                        Status = pct == 100 ? "Completed" : pct > 0 ? "In Progress" : "Not Started"
                    };
                })
                .OrderBy(x => x.AcademicLevelName)
                .ThenBy(x => x.GroupName)
                .ThenBy(x => x.ProgramName)
                .ThenBy(x => x.SectionName)
                .ThenBy(x => x.SubjectName)
                .ToList();

            var pagedSections = sectionGrouped
                .Skip((sectionPage - 1) * sectionPageSize)
                .Take(sectionPageSize)
                .ToList();
            response.SectionProgress = new PagedResult<SectionWiseProgressDto>(pagedSections, sectionGrouped.Count, sectionPage, sectionPageSize);

            // Delayed Teaching Plans
            var delayedAll = planRows
                .Where(r => r.ProgressPercentage < 100 && r.PlannedCompletionDate.Date < today)
                .Select(r =>
                {
                    var baseStatus = r.ProgressPercentage > 0 ? "In Progress" : "Not Started";
                    return new DelayedTeachingPlanDto
                    {
                        TeachingPlanId = r.TeachingPlanId,
                        SyllabusId = r.SyllabusId,
                        ChapterId = r.ChapterId,
                        SubjectId = r.SubjectId,
                        SubjectName = r.SubjectName,
                        ChapterName = r.ChapterName,
                        SectionId = r.SectionId,
                        SectionName = r.SectionName,
                        FacultyStaffId = r.FacultyStaffId,
                        FacultyName = r.FacultyName,
                        PlannedCompletionDate = r.PlannedCompletionDate,
                        ProgressPercentage = r.ProgressPercentage,
                        Status = $"{baseStatus} · Delayed",
                        DaysOverdue = Math.Max(0, (today - r.PlannedCompletionDate.Date).Days)
                    };
                })
                .OrderByDescending(d => d.DaysOverdue)
                .ThenBy(d => d.SubjectName)
                .ToList();

            var pagedDelayed = delayedAll
                .Skip((delayedPage - 1) * delayedPageSize)
                .Take(delayedPageSize)
                .ToList();
            response.DelayedPlans = new PagedResult<DelayedTeachingPlanDto>(pagedDelayed, delayedAll.Count, delayedPage, delayedPageSize);

            return response;
        }

        public async Task<(List<SyllabusListItemDto> Items, int TotalCount)> GetSyllabiAsync(int collegeId, SyllabusFilterDto filter)
        {
            var conn = await GetOpenConnectionAsync();
            var page = Math.Max(1, filter.PageNumber);
            var pageSize = Math.Clamp(filter.PageSize, 1, 200);
            var searchPattern = string.IsNullOrWhiteSpace(filter.Search) ? null : $"%{filter.Search.Trim()}%";
            var statusFilter = string.IsNullOrWhiteSpace(filter.Status) ? null : filter.Status.Trim().ToLowerInvariant();

            var countSqlBuilder = new System.Text.StringBuilder(@"
                SELECT COUNT(*)
                FROM Syllabi s
                INNER JOIN Subjects sub ON sub.SubjectId = s.SubjectId
                WHERE s.IsDeleted = 0
                  AND s.CollegeId = @CollegeId
                  AND (@CampusId IS NULL OR s.CampusId = @CampusId)
                  AND (@BoardId IS NULL OR s.BoardId = @BoardId)
                  AND (@AcademicYearId IS NULL OR s.AcademicYearId = @AcademicYearId)
                  AND (@AcademicLevelId IS NULL OR s.AcademicLevelId = @AcademicLevelId)
                  AND (@GroupId IS NULL OR s.GroupId = @GroupId)
                  AND (@ProgramId IS NULL OR s.ProgramId = @ProgramId)
                  AND (@SubjectId IS NULL OR s.SubjectId = @SubjectId)");

            if (statusFilter != null)
            {
                countSqlBuilder.Append(" AND LOWER(s.Status) = CONVERT(@StatusFilter USING utf8mb4) COLLATE utf8mb4_unicode_ci");
            }
            if (searchPattern != null)
            {
                countSqlBuilder.Append(@" AND (
                      s.Title LIKE CONVERT(@Search USING utf8mb4) COLLATE utf8mb4_unicode_ci
                      OR s.Version LIKE CONVERT(@Search USING utf8mb4) COLLATE utf8mb4_unicode_ci
                      OR IFNULL(s.TextbookReference, '') LIKE CONVERT(@Search USING utf8mb4) COLLATE utf8mb4_unicode_ci
                      OR sub.SubjectName LIKE CONVERT(@Search USING utf8mb4) COLLATE utf8mb4_unicode_ci
                      OR sub.SubjectCode LIKE CONVERT(@Search USING utf8mb4) COLLATE utf8mb4_unicode_ci
                      OR EXISTS (
                          SELECT 1 FROM SyllabusChapters sc2
                          WHERE sc2.SyllabusId = s.SyllabusId AND sc2.IsDeleted = 0
                            AND sc2.ChapterName LIKE CONVERT(@Search USING utf8mb4) COLLATE utf8mb4_unicode_ci
                      )
                  )");
            }
            countSqlBuilder.Append(";");

            var totalCount = await conn.ExecuteScalarAsync<int>(countSqlBuilder.ToString(), new
            {
                CollegeId = collegeId,
                filter.CampusId,
                filter.BoardId,
                filter.AcademicYearId,
                filter.AcademicLevelId,
                filter.GroupId,
                filter.ProgramId,
                filter.SubjectId,
                StatusFilter = statusFilter,
                Search = searchPattern
            });

            var rows = (await conn.QueryAsync<SyllabusSpRow>(
                "usp_Syllabus_GetList",
                new
                {
                    p_CollegeId = collegeId,
                    p_CampusId = filter.CampusId,
                    p_BoardId = filter.BoardId,
                    p_AcademicYearId = filter.AcademicYearId,
                    p_AcademicLevelId = filter.AcademicLevelId,
                    p_GroupId = filter.GroupId,
                    p_ProgramId = filter.ProgramId,
                    p_SubjectId = filter.SubjectId,
                    p_Status = filter.Status,
                    p_Search = filter.Search,
                    p_PageNumber = page,
                    p_PageSize = pageSize
                },
                commandType: CommandType.StoredProcedure)).ToList();

            var items = rows.Select(r => new SyllabusListItemDto
            {
                SyllabusId = r.SyllabusId,
                CollegeId = r.CollegeId,
                CampusId = r.CampusId,
                BoardId = r.BoardId,
                AcademicYearId = r.AcademicYearId,
                AcademicLevelId = r.AcademicLevelId,
                AcademicLevelName = r.AcademicLevelName,
                GroupId = r.GroupId,
                GroupName = r.GroupName,
                ProgramId = r.ProgramId,
                ProgramName = r.ProgramName,
                SubjectId = r.SubjectId,
                SubjectName = r.SubjectName,
                SubjectCode = r.SubjectCode,
                Title = r.Title,
                Version = r.Version,
                Description = r.Description,
                TextbookReference = r.TextbookReference,
                ChapterCount = r.ChapterCount,
                TopicCount = r.TopicCount,
                TotalEstimatedPeriods = r.TotalEstimatedPeriods,
                LastUpdated = r.LastUpdated,
                Status = r.Status,
                HasPdf = r.HasPdf == 1,
                PdfFileName = r.PdfFileName,
                PdfFileSizeBytes = r.PdfFileSizeBytes,
                TeachingPlanCount = r.TeachingPlanCount,
                IsStructureLocked = r.TeachingPlanCount > 0
            }).ToList();

            return (items, totalCount);
        }

        public async Task<SyllabusDetailDto?> GetSyllabusDetailByIdAsync(int syllabusId, int collegeId)
        {
            var conn = await GetOpenConnectionAsync();

            const string sql = @"
                SELECT s.SyllabusId, s.CollegeId, s.CampusId, c.CampusName,
                       s.BoardId, b.BoardName, s.AcademicYearId, ay.AcademicYearName,
                       s.AcademicLevelId, al.LevelName AS AcademicLevelName,
                       s.GroupId, g.GroupName, s.ProgramId, p.ProgramName,
                       s.SubjectId, sub.SubjectName, sub.SubjectCode,
                       s.Title, s.Version, s.Description, s.TextbookReference,
                       s.PdfFileName, s.PdfFileSizeBytes,
                       CASE WHEN s.PdfFilePath IS NOT NULL AND s.PdfFilePath <> '' THEN 1 ELSE 0 END AS HasPdf,
                       s.Status, s.UpdatedAt AS LastUpdated,
                       (SELECT COUNT(*) FROM SyllabusTeachingPlans tp WHERE tp.SyllabusId = s.SyllabusId AND tp.IsDeleted = 0) AS TeachingPlanCount
                FROM Syllabi s
                INNER JOIN Campuses c ON c.CampusId = s.CampusId
                INNER JOIN Boards b ON b.BoardId = s.BoardId
                INNER JOIN AcademicYears ay ON ay.AcademicYearId = s.AcademicYearId
                INNER JOIN AcademicLevels al ON al.AcademicLevelId = s.AcademicLevelId
                INNER JOIN `Groups` g ON g.GroupId = s.GroupId
                INNER JOIN Programs p ON p.ProgramId = s.ProgramId
                INNER JOIN Subjects sub ON sub.SubjectId = s.SubjectId
                WHERE s.SyllabusId = @SyllabusId AND s.CollegeId = @CollegeId AND s.IsDeleted = 0
                LIMIT 1;";

            var header = await conn.QueryFirstOrDefaultAsync<SyllabusDetailHeaderRow>(sql, new { SyllabusId = syllabusId, CollegeId = collegeId });
            if (header == null) return null;

            const string chapSql = @"
                SELECT ChapterId, SyllabusId, ChapterName, Description, EstimatedPeriods, SequenceNo
                FROM SyllabusChapters
                WHERE SyllabusId = @SyllabusId AND IsDeleted = 0
                ORDER BY SequenceNo ASC, ChapterId ASC;";
            var chapters = (await conn.QueryAsync<SyllabusChapterDto>(chapSql, new { SyllabusId = syllabusId })).ToList();

            const string topicSql = @"
                SELECT TopicId, ChapterId, TopicName, Description, SequenceNo
                FROM SyllabusTopics
                WHERE SyllabusId = @SyllabusId AND IsDeleted = 0
                ORDER BY SequenceNo ASC, TopicId ASC;";
            var topics = (await conn.QueryAsync<SyllabusTopicDto>(topicSql, new { SyllabusId = syllabusId })).ToList();

            var topicLookup = topics.GroupBy(t => t.ChapterId).ToDictionary(g => g.Key, g => g.ToList());
            foreach (var ch in chapters)
            {
                if (topicLookup.TryGetValue(ch.ChapterId, out var chTopics))
                {
                    ch.Topics = chTopics;
                }
            }

            bool hasPdf = header.HasPdf == 1;
            return new SyllabusDetailDto
            {
                SyllabusId = header.SyllabusId,
                CollegeId = header.CollegeId,
                CampusId = header.CampusId,
                CampusName = header.CampusName,
                BoardId = header.BoardId,
                BoardName = header.BoardName,
                AcademicYearId = header.AcademicYearId,
                AcademicYearName = header.AcademicYearName,
                AcademicLevelId = header.AcademicLevelId,
                AcademicLevelName = header.AcademicLevelName,
                GroupId = header.GroupId,
                GroupName = header.GroupName,
                ProgramId = header.ProgramId,
                ProgramName = header.ProgramName,
                SubjectId = header.SubjectId,
                SubjectName = header.SubjectName,
                SubjectCode = header.SubjectCode,
                Title = header.Title,
                Version = header.Version,
                Description = header.Description,
                TextbookReference = header.TextbookReference,
                ChapterCount = chapters.Count,
                TopicCount = topics.Count,
                TotalEstimatedPeriods = chapters.Sum(c => c.EstimatedPeriods),
                LastUpdated = header.LastUpdated,
                Status = header.Status,
                HasPdf = hasPdf,
                PdfFileName = header.PdfFileName,
                PdfFileSizeBytes = header.PdfFileSizeBytes,
                PdfDownloadUrl = hasPdf ? $"/api/v1/syllabus/{header.SyllabusId}/pdf" : null,
                TeachingPlanCount = header.TeachingPlanCount,
                IsStructureLocked = header.TeachingPlanCount > 0,
                Chapters = chapters
            };
        }

        public async Task<Syllabus?> GetSyllabusEntityForUpdateAsync(int syllabusId, int collegeId)
        {
            return await _db.Syllabi
                .Include(s => s.Chapters.Where(c => !c.IsDeleted))
                    .ThenInclude(c => c.Topics.Where(t => !t.IsDeleted))
                .FirstOrDefaultAsync(s => s.SyllabusId == syllabusId && s.CollegeId == collegeId && !s.IsDeleted);
        }

        public async Task<bool> ExistsDuplicatePublishedAsync(
            int collegeId, int campusId, int boardId, int academicYearId,
            int academicLevelId, int groupId, int programId, int subjectId,
            string version, int? excludeSyllabusId = null)
        {
            var normalizedVersion = (version ?? string.Empty).Trim().ToLowerInvariant();
            return await _db.Syllabi
                .AsNoTracking()
                .AnyAsync(s =>
                    !s.IsDeleted &&
                    s.CollegeId == collegeId &&
                    s.CampusId == campusId &&
                    s.BoardId == boardId &&
                    s.AcademicYearId == academicYearId &&
                    s.AcademicLevelId == academicLevelId &&
                    s.GroupId == groupId &&
                    s.ProgramId == programId &&
                    s.SubjectId == subjectId &&
                    s.Status == "Published" &&
                    s.Version.ToLower() == normalizedVersion &&
                    (!excludeSyllabusId.HasValue || s.SyllabusId != excludeSyllabusId.Value));
        }

        public async Task<int> CountActiveTeachingPlansForSyllabusAsync(int syllabusId)
        {
            return await _db.SyllabusTeachingPlans
                .AsNoTracking()
                .CountAsync(tp => tp.SyllabusId == syllabusId && !tp.IsDeleted);
        }

        public async Task<Syllabus> CreateSyllabusAsync(Syllabus syllabus)
        {
            var strategy = _db.Database.CreateExecutionStrategy();
            return await strategy.ExecuteAsync(async () =>
            {
                await using var tx = await _db.Database.BeginTransactionAsync();
                var now = DateTime.UtcNow;
                syllabus.CreatedAt = now;
                syllabus.UpdatedAt = now;

                // Detach child topics during first save so SyllabusId FK is populated cleanly after header insert
                var chapterTopicMap = new List<(SyllabusChapter Chapter, List<SyllabusTopic> Topics)>();
                foreach (var ch in syllabus.Chapters)
                {
                    ch.CreatedAt = now;
                    ch.UpdatedAt = now;
                    var topics = ch.Topics.ToList();
                    ch.Topics.Clear();
                    chapterTopicMap.Add((ch, topics));
                }

                _db.Syllabi.Add(syllabus);
                await _db.SaveChangesAsync();

                foreach (var (ch, topics) in chapterTopicMap)
                {
                    foreach (var topic in topics)
                    {
                        topic.SyllabusId = syllabus.SyllabusId;
                        topic.ChapterId = ch.ChapterId;
                        topic.CreatedAt = now;
                        topic.UpdatedAt = now;
                        _db.SyllabusTopics.Add(topic);
                    }
                }

                await _db.SaveChangesAsync();
                await tx.CommitAsync();
                return syllabus;
            });
        }

        public async Task UpdateSyllabusAsync(Syllabus syllabus, List<SyllabusChapter> desiredChapters)
        {
            var strategy = _db.Database.CreateExecutionStrategy();
            await strategy.ExecuteAsync(async () =>
            {
                await using var tx = await _db.Database.BeginTransactionAsync();
                var now = DateTime.UtcNow;
                syllabus.UpdatedAt = now;

                var existingChapters = syllabus.Chapters.Where(c => !c.IsDeleted).ToList();
                var desiredChapterIds = desiredChapters.Where(c => c.ChapterId > 0).Select(c => c.ChapterId).ToHashSet();

                // Soft-delete removed chapters & their topics
                foreach (var existing in existingChapters)
                {
                    if (!desiredChapterIds.Contains(existing.ChapterId))
                    {
                        existing.IsDeleted = true;
                        existing.UpdatedAt = now;
                        foreach (var t in existing.Topics.Where(t => !t.IsDeleted))
                        {
                            t.IsDeleted = true;
                            t.UpdatedAt = now;
                        }
                    }
                }

                // Add or update desired chapters
                foreach (var desiredCh in desiredChapters)
                {
                    if (desiredCh.ChapterId > 0)
                    {
                        var existingCh = existingChapters.FirstOrDefault(c => c.ChapterId == desiredCh.ChapterId);
                        if (existingCh != null)
                        {
                            existingCh.ChapterName = desiredCh.ChapterName;
                            existingCh.Description = desiredCh.Description;
                            existingCh.EstimatedPeriods = desiredCh.EstimatedPeriods;
                            existingCh.SequenceNo = desiredCh.SequenceNo;
                            existingCh.UpdatedAt = now;

                            var existingTopics = existingCh.Topics.Where(t => !t.IsDeleted).ToList();
                            var desiredTopicIds = desiredCh.Topics.Where(t => t.TopicId > 0).Select(t => t.TopicId).ToHashSet();

                            foreach (var et in existingTopics)
                            {
                                if (!desiredTopicIds.Contains(et.TopicId))
                                {
                                    et.IsDeleted = true;
                                    et.UpdatedAt = now;
                                }
                            }

                            foreach (var dt in desiredCh.Topics)
                            {
                                if (dt.TopicId > 0)
                                {
                                    var et = existingTopics.FirstOrDefault(t => t.TopicId == dt.TopicId);
                                    if (et != null)
                                    {
                                        et.TopicName = dt.TopicName;
                                        et.Description = dt.Description;
                                        et.SequenceNo = dt.SequenceNo;
                                        et.UpdatedAt = now;
                                        continue;
                                    }
                                }

                                var newTopic = new SyllabusTopic
                                {
                                    ChapterId = existingCh.ChapterId,
                                    SyllabusId = syllabus.SyllabusId,
                                    TopicName = dt.TopicName,
                                    Description = dt.Description,
                                    SequenceNo = dt.SequenceNo,
                                    IsDeleted = false,
                                    CreatedAt = now,
                                    UpdatedAt = now
                                };
                                existingCh.Topics.Add(newTopic);
                            }
                            continue;
                        }
                    }

                    var newChapter = new SyllabusChapter
                    {
                        SyllabusId = syllabus.SyllabusId,
                        ChapterName = desiredCh.ChapterName,
                        Description = desiredCh.Description,
                        EstimatedPeriods = desiredCh.EstimatedPeriods,
                        SequenceNo = desiredCh.SequenceNo,
                        IsDeleted = false,
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    _db.SyllabusChapters.Add(newChapter);
                    await _db.SaveChangesAsync();

                    foreach (var dt in desiredCh.Topics)
                    {
                        _db.SyllabusTopics.Add(new SyllabusTopic
                        {
                            ChapterId = newChapter.ChapterId,
                            SyllabusId = syllabus.SyllabusId,
                            TopicName = dt.TopicName,
                            Description = dt.Description,
                            SequenceNo = dt.SequenceNo,
                            IsDeleted = false,
                            CreatedAt = now,
                            UpdatedAt = now
                        });
                    }
                }

                await _db.SaveChangesAsync();
                await tx.CommitAsync();
            });
        }

        public async Task UpdateSyllabusEntityAsync(Syllabus syllabus)
        {
            syllabus.UpdatedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();
        }

        public async Task<bool> SoftDeleteSyllabusAsync(int syllabusId, int collegeId, int? updatedBy)
        {
            var syllabus = await _db.Syllabi
                .Include(s => s.Chapters)
                    .ThenInclude(c => c.Topics)
                .FirstOrDefaultAsync(s => s.SyllabusId == syllabusId && s.CollegeId == collegeId && !s.IsDeleted);
            if (syllabus == null) return false;

            var now = DateTime.UtcNow;
            syllabus.IsDeleted = true;
            syllabus.UpdatedBy = updatedBy;
            syllabus.UpdatedAt = now;

            foreach (var ch in syllabus.Chapters)
            {
                ch.IsDeleted = true;
                ch.UpdatedAt = now;
                foreach (var t in ch.Topics)
                {
                    t.IsDeleted = true;
                    t.UpdatedAt = now;
                }
            }

            await _db.SaveChangesAsync();
            return true;
        }

        public async Task<TeachingPlanPagedResponseDto> GetTeachingPlansAsync(int collegeId, TeachingPlanFilterDto filter)
        {
            var allItems = await QueryTeachingPlansWithTopicsAsync(collegeId, filter);
            var totalCount = allItems.Count;
            var kpis = new TeachingPlanKpisDto
            {
                TotalTeachingPlans = totalCount,
                NotStartedCount = allItems.Count(x => x.Status == "Not Started"),
                InProgressCount = allItems.Count(x => x.Status == "In Progress"),
                CompletedCount = allItems.Count(x => x.Status == "Completed"),
                DelayedCount = allItems.Count(x => x.IsDelayed)
            };

            var page = Math.Max(1, filter.PageNumber);
            var pageSize = Math.Clamp(filter.PageSize, 1, 200);
            var paged = allItems.Skip((page - 1) * pageSize).Take(pageSize).ToList();

            return new TeachingPlanPagedResponseDto
            {
                Kpis = kpis,
                Plans = new PagedResult<TeachingPlanItemDto>(paged, totalCount, page, pageSize)
            };
        }

        public async Task<ProgressTrackingPagedResponseDto> GetProgressTrackingAsync(int collegeId, TeachingPlanFilterDto filter)
        {
            var allItems = await QueryTeachingPlansWithTopicsAsync(collegeId, filter);
            var totalCount = allItems.Count;

            var weightedTotal = allItems.Sum(r => Math.Max(1, r.TopicCount));
            var weightedDone = allItems.Sum(r => r.TopicCount > 0 ? r.CompletedTopicCount : (r.ChapterCompleted ? 1 : 0));
            var overallPct = weightedTotal > 0 ? (int)Math.Round(weightedDone * 100.0 / weightedTotal, MidpointRounding.AwayFromZero) : 0;

            var kpis = new ProgressTrackingKpisDto
            {
                TotalPlannedChapters = totalCount,
                CompletedCount = allItems.Count(x => x.Status == "Completed"),
                InProgressCount = allItems.Count(x => x.Status == "In Progress"),
                NotStartedCount = allItems.Count(x => x.Status == "Not Started"),
                OverallCompletionPercentage = overallPct
            };

            var page = Math.Max(1, filter.PageNumber);
            var pageSize = Math.Clamp(filter.PageSize, 1, 200);
            var paged = allItems.Skip((page - 1) * pageSize).Take(pageSize).ToList();

            return new ProgressTrackingPagedResponseDto
            {
                Kpis = kpis,
                Items = new PagedResult<TeachingPlanItemDto>(paged, totalCount, page, pageSize)
            };
        }

        public async Task<TeachingPlanItemDto?> GetTeachingPlanDetailByIdAsync(int teachingPlanId, int collegeId)
        {
            var items = await QueryTeachingPlansWithTopicsAsync(collegeId, new TeachingPlanFilterDto(), teachingPlanId);
            return items.FirstOrDefault();
        }

        public async Task<SyllabusTeachingPlan?> GetTeachingPlanEntityAsync(int teachingPlanId, int collegeId)
        {
            return await _db.SyllabusTeachingPlans
                .Include(p => p.TopicProgressItems)
                .FirstOrDefaultAsync(p => p.TeachingPlanId == teachingPlanId && p.CollegeId == collegeId && !p.IsDeleted);
        }

        public async Task<bool> ExistsDuplicateTeachingPlanAsync(int syllabusId, int chapterId, int sectionId, int? excludeTeachingPlanId = null)
        {
            return await _db.SyllabusTeachingPlans
                .AsNoTracking()
                .AnyAsync(p =>
                    !p.IsDeleted &&
                    p.SyllabusId == syllabusId &&
                    p.ChapterId == chapterId &&
                    p.SectionId == sectionId &&
                    (!excludeTeachingPlanId.HasValue || p.TeachingPlanId != excludeTeachingPlanId.Value));
        }

        public async Task<SyllabusTeachingPlan> CreateTeachingPlanAsync(SyllabusTeachingPlan plan)
        {
            var now = DateTime.UtcNow;
            plan.CreatedAt = now;
            plan.UpdatedAt = now;
            _db.SyllabusTeachingPlans.Add(plan);
            await _db.SaveChangesAsync();
            return plan;
        }

        public async Task UpdateTeachingPlanAsync(SyllabusTeachingPlan plan)
        {
            plan.UpdatedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();
        }

        public async Task<bool> SoftDeleteTeachingPlanAsync(int teachingPlanId, int collegeId, int? updatedBy)
        {
            var plan = await _db.SyllabusTeachingPlans
                .FirstOrDefaultAsync(p => p.TeachingPlanId == teachingPlanId && p.CollegeId == collegeId && !p.IsDeleted);
            if (plan == null) return false;

            plan.IsDeleted = true;
            plan.UpdatedBy = updatedBy;
            plan.UpdatedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();
            return true;
        }

        public async Task SaveTopicProgressAsync(SyllabusTeachingPlan plan, List<int> completedTopicIds, int? updatedBy)
        {
            var strategy = _db.Database.CreateExecutionStrategy();
            await strategy.ExecuteAsync(async () =>
            {
                await using var tx = await _db.Database.BeginTransactionAsync();
                var now = DateTime.UtcNow;

                var validTopicIds = await _db.SyllabusTopics
                    .AsNoTracking()
                    .Where(t => t.ChapterId == plan.ChapterId && !t.IsDeleted)
                    .Select(t => t.TopicId)
                    .ToListAsync();

                var validSet = validTopicIds.ToHashSet();
                var selectedSet = completedTopicIds.Where(id => validSet.Contains(id)).ToHashSet();

                var existingProgress = await _db.SyllabusTeachingPlanTopicProgressItems
                    .Where(tp => tp.TeachingPlanId == plan.TeachingPlanId)
                    .ToListAsync();

                foreach (var topicId in validTopicIds)
                {
                    var isDone = selectedSet.Contains(topicId);
                    var existing = existingProgress.FirstOrDefault(p => p.TopicId == topicId);
                    if (existing != null)
                    {
                        existing.IsCompleted = isDone;
                        existing.CompletedAt = isDone ? (existing.CompletedAt ?? now) : null;
                        existing.UpdatedBy = updatedBy;
                        existing.UpdatedAt = now;
                    }
                    else if (isDone)
                    {
                        _db.SyllabusTeachingPlanTopicProgressItems.Add(new SyllabusTeachingPlanTopicProgress
                        {
                            TeachingPlanId = plan.TeachingPlanId,
                            TopicId = topicId,
                            IsCompleted = true,
                            CompletedAt = now,
                            UpdatedBy = updatedBy,
                            UpdatedAt = now
                        });
                    }
                }

                if (validTopicIds.Count > 0)
                {
                    plan.ProgressPercentage = (int)Math.Round(selectedSet.Count * 100.0 / validTopicIds.Count, MidpointRounding.AwayFromZero);
                    plan.ChapterCompleted = selectedSet.Count == validTopicIds.Count;
                }
                else
                {
                    plan.ProgressPercentage = plan.ChapterCompleted ? 100 : 0;
                }

                plan.Status = plan.ProgressPercentage == 100
                    ? "Completed"
                    : plan.ProgressPercentage > 0 ? "In Progress" : "Not Started";
                plan.UpdatedBy = updatedBy;
                plan.UpdatedAt = now;

                await _db.SaveChangesAsync();
                await tx.CommitAsync();
            });
        }

        private async Task<List<TeachingPlanItemDto>> QueryTeachingPlansWithTopicsAsync(
            int collegeId,
            TeachingPlanFilterDto filter,
            int? specificPlanId = null)
        {
            var conn = await GetOpenConnectionAsync();
            var today = DateTime.UtcNow.Date;

            const string sql = @"
                SELECT tp.TeachingPlanId, tp.CollegeId, tp.CampusId,
                       tp.SyllabusId, s.Title AS SyllabusTitle, s.Version AS SyllabusVersion,
                       tp.ChapterId, sc.ChapterName, sc.SequenceNo AS ChapterSequenceNo,
                       s.SubjectId, sub.SubjectName,
                       s.AcademicLevelId, al.LevelName AS AcademicLevelName,
                       s.GroupId, g.GroupName,
                       s.ProgramId, p.ProgramName,
                       tp.SectionId, sec.SectionName,
                       tp.FacultyStaffId, TRIM(CONCAT(st.FirstName, ' ', st.LastName)) AS FacultyName,
                       tp.PlannedStartDate, tp.PlannedCompletionDate, tp.EstimatedPeriods, tp.Remarks,
                       tp.ChapterCompleted, tp.ActualPeriods, tp.ActualCompletionDate, tp.TeachingRemarks,
                       tp.ProgressPercentage, tp.Status, tp.UpdatedAt
                FROM SyllabusTeachingPlans tp
                INNER JOIN Syllabi s ON s.SyllabusId = tp.SyllabusId
                INNER JOIN SyllabusChapters sc ON sc.ChapterId = tp.ChapterId AND sc.IsDeleted = 0
                INNER JOIN Subjects sub ON sub.SubjectId = s.SubjectId
                INNER JOIN AcademicLevels al ON al.AcademicLevelId = s.AcademicLevelId
                INNER JOIN `Groups` g ON g.GroupId = s.GroupId
                INNER JOIN Programs p ON p.ProgramId = s.ProgramId
                INNER JOIN Sections sec ON sec.SectionId = tp.SectionId
                INNER JOIN Staff st ON st.Id = tp.FacultyStaffId
                WHERE tp.IsDeleted = 0
                  AND s.IsDeleted = 0
                  AND s.CollegeId = @CollegeId
                  AND (@SpecificPlanId IS NULL OR tp.TeachingPlanId = @SpecificPlanId)
                  AND (@CampusId IS NULL OR s.CampusId = @CampusId)
                  AND (@BoardId IS NULL OR s.BoardId = @BoardId)
                  AND (@AcademicYearId IS NULL OR s.AcademicYearId = @AcademicYearId)
                  AND (@AcademicLevelId IS NULL OR s.AcademicLevelId = @AcademicLevelId)
                  AND (@GroupId IS NULL OR s.GroupId = @GroupId)
                  AND (@ProgramId IS NULL OR s.ProgramId = @ProgramId)
                  AND (@SubjectId IS NULL OR s.SubjectId = @SubjectId)
                  AND (@SectionId IS NULL OR tp.SectionId = @SectionId)
                  AND (@FacultyStaffId IS NULL OR tp.FacultyStaffId = @FacultyStaffId)
                ORDER BY tp.PlannedStartDate ASC, sc.SequenceNo ASC, tp.TeachingPlanId ASC;";

            var rows = (await conn.QueryAsync<TeachingPlanQueryRow>(sql, new
            {
                CollegeId = collegeId,
                SpecificPlanId = specificPlanId,
                filter.CampusId,
                filter.BoardId,
                filter.AcademicYearId,
                filter.AcademicLevelId,
                filter.GroupId,
                filter.ProgramId,
                filter.SubjectId,
                filter.SectionId,
                filter.FacultyStaffId
            })).ToList();

            if (rows.Count == 0)
            {
                return new List<TeachingPlanItemDto>();
            }

            var chapterIds = rows.Select(r => r.ChapterId).Distinct().ToList();
            var planIds = rows.Select(r => r.TeachingPlanId).ToList();

            const string topicsSql = @"
                SELECT ChapterId, TopicId, TopicName, Description, SequenceNo
                FROM SyllabusTopics
                WHERE IsDeleted = 0 AND ChapterId IN @ChapterIds
                ORDER BY SequenceNo ASC, TopicId ASC;";
            var allTopics = (await conn.QueryAsync<TopicQueryRow>(topicsSql, new { ChapterIds = chapterIds })).ToList();
            var topicsByChapter = allTopics.GroupBy(t => t.ChapterId).ToDictionary(g => g.Key, g => g.ToList());

            const string progressSql = @"
                SELECT TeachingPlanId, TopicId, IsCompleted, CompletedAt
                FROM SyllabusTeachingPlanTopicProgress
                WHERE TeachingPlanId IN @PlanIds AND IsCompleted = 1;";
            var completedRows = (await conn.QueryAsync<TopicProgressQueryRow>(progressSql, new { PlanIds = planIds })).ToList();
            var completedLookup = completedRows.ToDictionary(x => (x.TeachingPlanId, x.TopicId), x => x.CompletedAt);

            var items = new List<TeachingPlanItemDto>(rows.Count);
            foreach (var r in rows)
            {
                topicsByChapter.TryGetValue(r.ChapterId, out var chTopics);
                chTopics ??= new List<TopicQueryRow>();

                var topicDtos = chTopics.Select(t =>
                {
                    bool done = completedLookup.TryGetValue((r.TeachingPlanId, t.TopicId), out var completedAt);
                    return new TeachingPlanTopicProgressDto
                    {
                        TopicId = t.TopicId,
                        TopicName = t.TopicName,
                        Description = t.Description,
                        SequenceNo = t.SequenceNo,
                        IsCompleted = done,
                        CompletedAt = completedAt
                    };
                }).ToList();

                int completedTopicCount = topicDtos.Count(t => t.IsCompleted);
                int pct = topicDtos.Count > 0
                    ? (int)Math.Round(completedTopicCount * 100.0 / topicDtos.Count, MidpointRounding.AwayFromZero)
                    : (r.ChapterCompleted ? 100 : 0);
                string status = pct == 100 ? "Completed" : pct > 0 ? "In Progress" : "Not Started";
                bool isDelayed = pct < 100 && r.PlannedCompletionDate.Date < today;
                int daysOverdue = isDelayed ? Math.Max(0, (today - r.PlannedCompletionDate.Date).Days) : 0;
                string displayStatus = isDelayed ? $"{status} · Delayed" : status;

                items.Add(new TeachingPlanItemDto
                {
                    TeachingPlanId = r.TeachingPlanId,
                    CollegeId = r.CollegeId,
                    CampusId = r.CampusId,
                    SyllabusId = r.SyllabusId,
                    SyllabusTitle = r.SyllabusTitle,
                    SyllabusVersion = r.SyllabusVersion,
                    ChapterId = r.ChapterId,
                    ChapterName = r.ChapterName,
                    ChapterSequenceNo = r.ChapterSequenceNo,
                    SubjectId = r.SubjectId,
                    SubjectName = r.SubjectName,
                    AcademicLevelId = r.AcademicLevelId,
                    AcademicLevelName = r.AcademicLevelName,
                    GroupId = r.GroupId,
                    GroupName = r.GroupName,
                    ProgramId = r.ProgramId,
                    ProgramName = r.ProgramName,
                    SectionId = r.SectionId,
                    SectionName = r.SectionName,
                    FacultyStaffId = r.FacultyStaffId,
                    FacultyName = r.FacultyName,
                    PlannedStartDate = r.PlannedStartDate,
                    PlannedCompletionDate = r.PlannedCompletionDate,
                    EstimatedPeriods = r.EstimatedPeriods,
                    Remarks = r.Remarks,
                    TopicCount = topicDtos.Count,
                    CompletedTopicCount = completedTopicCount,
                    ChapterCompleted = topicDtos.Count > 0 ? completedTopicCount == topicDtos.Count : r.ChapterCompleted,
                    ActualPeriods = r.ActualPeriods,
                    ActualCompletionDate = r.ActualCompletionDate,
                    TeachingRemarks = r.TeachingRemarks,
                    ProgressPercentage = pct,
                    Status = status,
                    IsDelayed = isDelayed,
                    DaysOverdue = daysOverdue,
                    DisplayStatus = displayStatus,
                    UpdatedAt = r.UpdatedAt,
                    Topics = topicDtos
                });
            }

            if (!string.IsNullOrWhiteSpace(filter.Status))
            {
                var stFilter = filter.Status.Trim();
                if (string.Equals(stFilter, "Delayed", StringComparison.OrdinalIgnoreCase))
                {
                    items = items.Where(x => x.IsDelayed).ToList();
                }
                else
                {
                    items = items.Where(x => string.Equals(x.Status, stFilter, StringComparison.OrdinalIgnoreCase)).ToList();
                }
            }

            return items;
        }

        private sealed class PublishedChapterRow
        {
            public int SyllabusId { get; set; }
            public int ChapterId { get; set; }
            public string ChapterName { get; set; } = string.Empty;
            public int EstimatedPeriods { get; set; }
            public int SequenceNo { get; set; }
            public int TopicCount { get; set; }
        }

        private sealed class SectionContextRow
        {
            public int SectionId { get; set; }
            public int CollegeId { get; set; }
            public int CampusId { get; set; }
            public int? BoardId { get; set; }
            public int AcademicYearId { get; set; }
            public int? AcademicLevelId { get; set; }
            public int? GroupId { get; set; }
            public int ProgramId { get; set; }
        }

        private sealed class OverviewStatsRow
        {
            public int TotalSubjects { get; set; }
            public int TotalChapters { get; set; }
            public int CompletedPlannedChapters { get; set; }
            public int PendingPlannedChapters { get; set; }
            public int DelayedTeachingPlans { get; set; }
        }

        private sealed class OverviewPlanRow
        {
            public int TeachingPlanId { get; set; }
            public int SyllabusId { get; set; }
            public int ChapterId { get; set; }
            public int SectionId { get; set; }
            public int FacultyStaffId { get; set; }
            public DateTime PlannedCompletionDate { get; set; }
            public int ProgressPercentage { get; set; }
            public bool ChapterCompleted { get; set; }
            public string Status { get; set; } = string.Empty;
            public int SubjectId { get; set; }
            public string SubjectName { get; set; } = string.Empty;
            public int AcademicLevelId { get; set; }
            public string AcademicLevelName { get; set; } = string.Empty;
            public int GroupId { get; set; }
            public string GroupName { get; set; } = string.Empty;
            public int ProgramId { get; set; }
            public string ProgramName { get; set; } = string.Empty;
            public string ChapterName { get; set; } = string.Empty;
            public string SectionName { get; set; } = string.Empty;
            public string FacultyName { get; set; } = string.Empty;
            public int TopicCount { get; set; }
            public int CompletedTopicCount { get; set; }
        }

        private sealed class SyllabusSpRow
        {
            public int SyllabusId { get; set; }
            public int CollegeId { get; set; }
            public int CampusId { get; set; }
            public int BoardId { get; set; }
            public int AcademicYearId { get; set; }
            public int AcademicLevelId { get; set; }
            public string AcademicLevelName { get; set; } = string.Empty;
            public int GroupId { get; set; }
            public string GroupName { get; set; } = string.Empty;
            public int ProgramId { get; set; }
            public string ProgramName { get; set; } = string.Empty;
            public int SubjectId { get; set; }
            public string SubjectName { get; set; } = string.Empty;
            public string? SubjectCode { get; set; }
            public string Title { get; set; } = string.Empty;
            public string Version { get; set; } = string.Empty;
            public string? Description { get; set; }
            public string? TextbookReference { get; set; }
            public string? PdfFileName { get; set; }
            public long? PdfFileSizeBytes { get; set; }
            public int HasPdf { get; set; }
            public string Status { get; set; } = string.Empty;
            public DateTime LastUpdated { get; set; }
            public int ChapterCount { get; set; }
            public int TopicCount { get; set; }
            public int TotalEstimatedPeriods { get; set; }
            public int TeachingPlanCount { get; set; }
        }

        private sealed class SyllabusDetailHeaderRow
        {
            public int SyllabusId { get; set; }
            public int CollegeId { get; set; }
            public int CampusId { get; set; }
            public string CampusName { get; set; } = string.Empty;
            public int BoardId { get; set; }
            public string BoardName { get; set; } = string.Empty;
            public int AcademicYearId { get; set; }
            public string AcademicYearName { get; set; } = string.Empty;
            public int AcademicLevelId { get; set; }
            public string AcademicLevelName { get; set; } = string.Empty;
            public int GroupId { get; set; }
            public string GroupName { get; set; } = string.Empty;
            public int ProgramId { get; set; }
            public string ProgramName { get; set; } = string.Empty;
            public int SubjectId { get; set; }
            public string SubjectName { get; set; } = string.Empty;
            public string? SubjectCode { get; set; }
            public string Title { get; set; } = string.Empty;
            public string Version { get; set; } = string.Empty;
            public string? Description { get; set; }
            public string? TextbookReference { get; set; }
            public string? PdfFileName { get; set; }
            public long? PdfFileSizeBytes { get; set; }
            public int HasPdf { get; set; }
            public string Status { get; set; } = string.Empty;
            public DateTime LastUpdated { get; set; }
            public int TeachingPlanCount { get; set; }
        }

        private sealed class TeachingPlanQueryRow
        {
            public int TeachingPlanId { get; set; }
            public int CollegeId { get; set; }
            public int CampusId { get; set; }
            public int SyllabusId { get; set; }
            public string SyllabusTitle { get; set; } = string.Empty;
            public string SyllabusVersion { get; set; } = string.Empty;
            public int ChapterId { get; set; }
            public string ChapterName { get; set; } = string.Empty;
            public int ChapterSequenceNo { get; set; }
            public int SubjectId { get; set; }
            public string SubjectName { get; set; } = string.Empty;
            public int AcademicLevelId { get; set; }
            public string AcademicLevelName { get; set; } = string.Empty;
            public int GroupId { get; set; }
            public string GroupName { get; set; } = string.Empty;
            public int ProgramId { get; set; }
            public string ProgramName { get; set; } = string.Empty;
            public int SectionId { get; set; }
            public string SectionName { get; set; } = string.Empty;
            public int FacultyStaffId { get; set; }
            public string FacultyName { get; set; } = string.Empty;
            public DateTime PlannedStartDate { get; set; }
            public DateTime PlannedCompletionDate { get; set; }
            public int EstimatedPeriods { get; set; }
            public string? Remarks { get; set; }
            public bool ChapterCompleted { get; set; }
            public int? ActualPeriods { get; set; }
            public DateTime? ActualCompletionDate { get; set; }
            public string? TeachingRemarks { get; set; }
            public int ProgressPercentage { get; set; }
            public string Status { get; set; } = string.Empty;
            public DateTime UpdatedAt { get; set; }
        }

        private sealed class TopicQueryRow
        {
            public int ChapterId { get; set; }
            public int TopicId { get; set; }
            public string TopicName { get; set; } = string.Empty;
            public string? Description { get; set; }
            public int SequenceNo { get; set; }
        }

        private sealed class TopicProgressQueryRow
        {
            public int TeachingPlanId { get; set; }
            public int TopicId { get; set; }
            public DateTime? CompletedAt { get; set; }
        }
    }
}
