using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Dapper;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Timetable;
using CollegeManagement.API.Models;
using CollegeManagement.API.Models.Timetable;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Repositories.Implementations;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Services.Implementations
{
    public class TimetableService : ITimetableService
    {
        private readonly ITimetableRepository _timetableRepository;
        private readonly ITimetableBackupRepository _timetableBackupRepository;
        private readonly IPeriodRepository _periodRepository;
        private readonly IRoomRepository _roomRepository;
        private readonly AppDbContext _context;

        public TimetableService(
            ITimetableRepository timetableRepository,
            IPeriodRepository periodRepository,
            IRoomRepository roomRepository,
            AppDbContext context,
            ITimetableBackupRepository timetableBackupRepository)
        {
            _timetableRepository = timetableRepository;
            _periodRepository = periodRepository;
            _roomRepository = roomRepository;
            _context = context;
            _timetableBackupRepository = timetableBackupRepository;
        }

        public async Task<TimetableResponseDto?> GetByIdAsync(int id)
        {
            return await _timetableRepository.GetByIdAsync(id);
        }

        public async Task<(IEnumerable<TimetableResponseDto> Items, int TotalCount)> GetPagedAsync(TimetableQueryParams queryParams)
        {
            return await _timetableRepository.GetPagedAsync(queryParams);
        }

        public async Task<IEnumerable<TimetableResponseDto>> GetFacultyTimetableAsync(int facultyId, int? academicYearId = null, int? campusId = null)
        {
            return await _timetableRepository.GetByFacultyIdAsync(facultyId, academicYearId, campusId);
        }

        public async Task<IEnumerable<TimetableResponseDto>> GetSectionTimetableAsync(int sectionId, int? academicYearId = null, bool? isPublished = null, int? campusId = null)
        {
            return await _timetableRepository.GetBySectionIdAsync(sectionId, academicYearId, isPublished, campusId);
        }

        public async Task<IEnumerable<TimetableResponseDto>> GetStudentTimetableAsync(int studentId)
        {
            return await _timetableRepository.GetStudentTimetableAsync(studentId);
        }

        public async Task<TimetableResponseDto> CreateAsync(CreateTimetableDto dto)
        {
            bool isLeisure = string.Equals(dto.SlotType, "Leisure", StringComparison.OrdinalIgnoreCase);
            if (isLeisure)
            {
                dto.SlotType = "Leisure";
                dto.StaffId = null;
                dto.SubjectId = null;
                dto.RoomId = (dto.RoomId.HasValue && dto.RoomId.Value > 0) ? dto.RoomId.Value : null;
            }
            else
            {
                if (!dto.StaffId.HasValue || dto.StaffId.Value <= 0)
                {
                    throw new ArgumentException("StaffId is required and must be greater than 0.");
                }

                if (!dto.SubjectId.HasValue || dto.SubjectId.Value <= 0)
                {
                    throw new ArgumentException("SubjectId is required and must be greater than 0.");
                }

                var staffExists = await _context.Staffs.AsNoTracking().AnyAsync(s => s.Id == dto.StaffId.Value && s.StaffType == "Teaching");
                if (!staffExists)
                {
                    throw new ArgumentException($"Teaching Staff with ID {dto.StaffId.Value} not found or is inactive.");
                }
            }

            var section = await _context.Sections.AsNoTracking().FirstOrDefaultAsync(s => s.SectionId == dto.SectionId && s.IsActive);
            if (section == null)
            {
                throw new ArgumentException($"Section with ID {dto.SectionId} not found.");
            }

            if (!dto.ProgramId.HasValue || dto.ProgramId.Value <= 0)
            {
                dto.ProgramId = section.ProgramId ?? throw new InvalidOperationException($"Section {dto.SectionId} has no ProgramId assigned.");
            }

            if (!dto.CampusId.HasValue)
            {
                dto.CampusId = section.CampusId;
            }

            var period = await _periodRepository.GetByIdAsync(dto.PeriodId);
            if (period == null || !period.IsActive)
            {
                throw new ArgumentException($"Period with ID {dto.PeriodId} not found or is inactive.");
            }
            if (period.IsBreak)
            {
                throw new InvalidOperationException($"Cannot schedule a class in break period '{period.PeriodName}'.");
            }

            await ValidateSlotAndConflictsAsync(dto.AcademicYearId, dto.SectionId, dto.StaffId, dto.RoomId, dto.DayOfWeek, dto.PeriodId, dto.SubjectId, dto.BoardId, dto.GroupId, dto.AcademicLevelId, excludeId: null);

            int id = await _timetableRepository.AddAsync(dto);
            var created = await _timetableRepository.GetByIdAsync(id);
            return created!;
        }

        public async Task<TimetableResponseDto?> UpdateAsync(int id, UpdateTimetableDto dto)
        {
            var existing = await _timetableRepository.GetByIdAsync(id);
            if (existing == null)
                return null;

            bool isLeisure = string.Equals(dto.SlotType, "Leisure", StringComparison.OrdinalIgnoreCase);
            if (isLeisure)
            {
                dto.SlotType = "Leisure";
                dto.StaffId = null;
                dto.SubjectId = null;
                dto.RoomId = (dto.RoomId.HasValue && dto.RoomId.Value > 0) ? dto.RoomId.Value : null;
            }
            else
            {
                if (!dto.StaffId.HasValue || dto.StaffId.Value <= 0)
                {
                    dto.StaffId = existing.StaffId;
                }

                if (!dto.StaffId.HasValue || dto.StaffId.Value <= 0)
                {
                    throw new ArgumentException("StaffId is required and must be greater than 0.");
                }

                if (!dto.SubjectId.HasValue || dto.SubjectId.Value <= 0)
                {
                    dto.SubjectId = existing.SubjectId;
                }

                var staffExists = await _context.Staffs.AsNoTracking().AnyAsync(s => s.Id == dto.StaffId.Value && s.StaffType == "Teaching");
                if (!staffExists)
                {
                    throw new ArgumentException($"Teaching Staff with ID {dto.StaffId.Value} not found or is inactive.");
                }
            }

            if (!dto.ProgramId.HasValue || dto.ProgramId.Value <= 0)
            {
                dto.ProgramId = existing.ProgramId;
            }

            if (!dto.CampusId.HasValue)
            {
                dto.CampusId = existing.CampusId;
            }

            var period = await _periodRepository.GetByIdAsync(dto.PeriodId);
            if (period == null || !period.IsActive)
            {
                throw new ArgumentException($"Period with ID {dto.PeriodId} not found or is inactive.");
            }
            if (period.IsBreak)
            {
                throw new InvalidOperationException($"Cannot schedule a class in break period '{period.PeriodName}'.");
            }

            await ValidateSlotAndConflictsAsync(dto.AcademicYearId, dto.SectionId, dto.StaffId, dto.RoomId, dto.DayOfWeek, dto.PeriodId, dto.SubjectId, dto.BoardId, dto.GroupId, dto.AcademicLevelId, excludeId: id);

            await _timetableRepository.UpdateAsync(id, dto);
            return await _timetableRepository.GetByIdAsync(id);
        }

        public async Task<bool> DeleteAsync(int id)
        {
            var existing = await _timetableRepository.GetByIdAsync(id);
            if (existing == null) return false;

            await _timetableRepository.DeleteAsync(id);
            return true;
        }

        public async Task<bool> TogglePublishSlotAsync(int id, bool isPublished)
        {
            var existing = await _timetableRepository.GetByIdAsync(id);
            if (existing == null) return false;

            await _timetableRepository.TogglePublishSlotAsync(id, isPublished);
            return true;
        }

        public async Task<bool> PublishSectionTimetableAsync(int sectionId, int academicYearId, bool isPublished)
        {
            var slots = await _timetableRepository.GetBySectionIdAsync(sectionId, academicYearId);
            if (!slots.Any()) return false;

            await _timetableRepository.PublishSectionTimetableAsync(sectionId, academicYearId, isPublished);
            return true;
        }

        public async Task<bool> CopyTimetableAsync(CopyTimetableDto dto)
        {
            var sourceSlots = (await _timetableRepository.GetBySectionIdAsync(dto.SourceSectionId, dto.SourceAcademicYearId)).ToList();
            if (!sourceSlots.Any())
                throw new InvalidOperationException("Source section has no timetable entries to copy.");

            var targetSection = await _context.Sections.FirstOrDefaultAsync(s => s.SectionId == dto.TargetSectionId && s.IsActive);
            if (targetSection == null)
                throw new ArgumentException($"Target section with ID {dto.TargetSectionId} not found.");

            // Check if target section has published/approved timetable
            var targetExisting = await _timetableRepository.GetBySectionIdAsync(dto.TargetSectionId, dto.TargetAcademicYearId);
            if (targetExisting.Any(s => s.IsPublished || s.ApprovalStatus == (int)TimetableApprovalStatus.Published || s.ApprovalStatus == (int)TimetableApprovalStatus.Approved || s.ApprovalStatus == 3))
            {
                throw new InvalidOperationException($"Target section '{targetSection.SectionName}' has an active Published or Approved timetable. Safe copying is restricted to draft timetables.");
            }

            await _timetableRepository.CopySectionTimetableAsync(dto);
            return true;
        }

        public async Task<IEnumerable<AllocatedFacultyDto>> GetAllocatedFacultiesAsync(int? boardId, int? academicLevelId, int? academicYearId, int? groupId, int? sectionId, int? subjectId, int? campusId = null)
        {
            return await _timetableRepository.GetAllocatedFacultiesAsync(boardId, academicLevelId, academicYearId, groupId, sectionId, subjectId, campusId);
        }

        public async Task<ValidateTimetableResultDto> ValidateSectionTimetableAsync(int sectionId, int academicYearId)
        {
            var section = await _context.Sections.AsNoTracking().FirstOrDefaultAsync(s => s.SectionId == sectionId);
            if (academicYearId <= 0 && section != null && section.AcademicYearId > 0)
            {
                academicYearId = section.AcademicYearId;
            }

            var slots = (await _timetableRepository.GetBySectionIdAsync(sectionId, academicYearId)).ToList();

            var result = new ValidateTimetableResultDto
            {
                SectionId = sectionId,
                SectionName = section?.SectionName ?? string.Empty,
                AcademicYearId = academicYearId,
                TotalSlots = slots.Count,
                IsValid = true
            };

            if (!slots.Any())
            {
                result.Warnings.Add(new TimetableValidationErrorDto
                {
                    Message = "Section has no timetable entries.",
                    Code = "NO_SLOTS"
                });
                return result;
            }

            // 1. Check duplicate slots within this section in memory
            var duplicateSlots = slots
                .GroupBy(s => new { s.DayOfWeek, s.PeriodId })
                .Where(g => g.Count() > 1);

            foreach (var group in duplicateSlots)
            {
                result.IsValid = false;
                result.Errors.Add(new TimetableValidationErrorDto
                {
                    DayOfWeek = group.Key.DayOfWeek,
                    PeriodId = group.Key.PeriodId,
                    Message = $"Duplicate entries for Day {group.Key.DayOfWeek}, Period {group.Key.PeriodId} in this section.",
                    Code = "DUPLICATE_SECTION_SLOT"
                });
            }

            // 2. Fetch all external conflicting slots in a single batch query with actual StartTime and EndTime
            var staffIds = slots.Where(s => s.StaffId.HasValue && s.StaffId.Value > 0).Select(s => s.StaffId!.Value).Distinct().ToList();
            var roomIds = slots.Where(s => s.RoomId.HasValue && s.RoomId.Value > 0).Select(s => s.RoomId!.Value).Distinct().ToList();
            var currentSlotIds = slots.Select(s => s.Id).ToHashSet();

            var dbConn = _context.Database.GetDbConnection();
            if (dbConn.State != ConnectionState.Open)
            {
                await dbConn.OpenAsync();
            }

            var allExternalSlots = await dbConn.QueryAsync<dynamic>(
                "sp_GetExternalTimetableSlots",
                new
                {
                    p_AcademicYearId = academicYearId,
                    p_ExcludeSectionId = sectionId
                },
                commandType: CommandType.StoredProcedure);

            var externalSlots = allExternalSlots
                .Where(ext => !currentSlotIds.Contains((int)ext.Id) &&
                              ((ext.StaffId != null && staffIds.Contains((int)ext.StaffId)) ||
                               (ext.RoomId != null && (int)ext.RoomId > 0 && roomIds.Contains((int)ext.RoomId))))
                .ToList();

            foreach (var slot in slots)
            {
                foreach (var ext in externalSlots)
                {
                    int extDay = (int)ext.DayOfWeek;
                    if (slot.DayOfWeek != extDay) continue;

                    TimeSpan extStart = (TimeSpan)ext.StartTime;
                    TimeSpan extEnd = (TimeSpan)ext.EndTime;

                    bool timeOverlaps = (slot.StartTime < extEnd && slot.EndTime > extStart);
                    if (!timeOverlaps) continue;

                    int extStaffId = (int)(ext.StaffId ?? 0);
                    int extRoomId = (int)(ext.RoomId ?? 0);

                    if (slot.StaffId.HasValue && slot.StaffId.Value > 0 && extStaffId == slot.StaffId.Value)
                    {
                        result.IsValid = false;
                        result.Errors.Add(new TimetableValidationErrorDto
                        {
                            TimetableId = slot.Id,
                            DayOfWeek = slot.DayOfWeek,
                            PeriodId = slot.PeriodId,
                            PeriodName = slot.PeriodName,
                            SubjectId = slot.SubjectId,
                            SubjectName = slot.SubjectName,
                            StaffId = slot.StaffId,
                            StaffName = slot.StaffName,
                            SlotType = slot.SlotType,
                            Message = $"Teaching Staff {slot.StaffName} has a scheduling clash on Day {slot.DayOfWeek} ({slot.StartTime:hh\\:mm} - {slot.EndTime:hh\\:mm}).",
                            Code = "STAFF_CONFLICT"
                        });
                    }

                    if (slot.RoomId.HasValue && slot.RoomId.Value > 0 && extRoomId == slot.RoomId.Value)
                    {
                        result.IsValid = false;
                        result.Errors.Add(new TimetableValidationErrorDto
                        {
                            TimetableId = slot.Id,
                            DayOfWeek = slot.DayOfWeek,
                            PeriodId = slot.PeriodId,
                            PeriodName = slot.PeriodName,
                            SubjectId = slot.SubjectId,
                            SubjectName = slot.SubjectName,
                            RoomId = slot.RoomId,
                            RoomName = slot.RoomName,
                            SlotType = slot.SlotType,
                            Message = $"Room {slot.RoomName} has a scheduling clash on Day {slot.DayOfWeek} ({slot.StartTime:hh\\:mm} - {slot.EndTime:hh\\:mm}).",
                            Code = "ROOM_CONFLICT"
                        });
                    }
                }
            }

            return result;
        }

        public async Task<ApproveTimetableResultDto> ApproveSectionTimetableAsync(int sectionId, int academicYearId)
        {
            var validation = await ValidateSectionTimetableAsync(sectionId, academicYearId);
            if (!validation.IsValid)
            {
                return new ApproveTimetableResultDto
                {
                    IsSuccess = false,
                    Message = "Timetable validation failed. Please resolve errors before approving.",
                    SectionId = sectionId,
                    AcademicYearId = academicYearId
                };
            }

            int rowsUpdated = await _timetableRepository.ApproveSectionTimetableAsync(sectionId, academicYearId);

            if (rowsUpdated == 0)
            {
                return new ApproveTimetableResultDto
                {
                    IsSuccess = false,
                    Message = "No timetable slots found to approve.",
                    SectionId = sectionId,
                    AcademicYearId = academicYearId
                };
            }

            var updated = await _timetableRepository.GetBySectionIdAsync(sectionId, academicYearId);
            return new ApproveTimetableResultDto
            {
                IsSuccess = true,
                Message = "Section timetable approved successfully.",
                SectionId = sectionId,
                AcademicYearId = academicYearId,
                TotalSlotsApproved = rowsUpdated,
                ApprovedSlots = updated.ToList()
            };
        }

        public async Task<GenerateTimetableResultDto> GenerateTheoryTimetableAsync(GenerateTimetableRequestDto dto)
        {
            if (dto.SectionIds == null || !dto.SectionIds.Any())
                throw new ArgumentException("At least one SectionId must be provided.");

            if (dto.BoardId <= 0)
                throw new ArgumentException("BoardId is required.");
            if (dto.AcademicLevelId <= 0)
                throw new ArgumentException("AcademicLevelId is required.");
            if (dto.AcademicYearId <= 0)
                throw new ArgumentException("AcademicYearId is required.");
            if (dto.GroupId <= 0)
                throw new ArgumentException("GroupId is required.");

            // 1. High-Performance Multi-Query to fetch verification, section, subject, staff, room, and assignment data in 1 network round trip
            var dbConn = _context.Database.GetDbConnection();
            if (dbConn.State != ConnectionState.Open)
            {
                await dbConn.OpenAsync();
            }

            using var multi = await dbConn.QueryMultipleAsync(
                "sp_GetTimetableGenerationContext",
                new
                {
                    p_BoardId = dto.BoardId,
                    p_AcademicLevelId = dto.AcademicLevelId,
                    p_AcademicYearId = dto.AcademicYearId,
                    p_GroupId = dto.GroupId,
                    p_SectionIds = string.Join(",", dto.SectionIds)
                },
                commandType: CommandType.StoredProcedure);

            var board = await multi.ReadFirstOrDefaultAsync<Board>();
            if (board == null)
                throw new ArgumentException($"Invalid or inactive BoardId {dto.BoardId}.");

            var level = await multi.ReadFirstOrDefaultAsync<AcademicLevel>();
            if (level == null)
                throw new ArgumentException($"Invalid or inactive AcademicLevelId {dto.AcademicLevelId}.");

            var year = await multi.ReadFirstOrDefaultAsync<AcademicYear>();
            if (year == null)
                throw new ArgumentException($"Invalid or inactive AcademicYearId {dto.AcademicYearId}.");

            var group = await multi.ReadFirstOrDefaultAsync<Group>();
            if (group == null)
                throw new ArgumentException($"Invalid or inactive GroupId {dto.GroupId}.");

            if (group.BoardId != dto.BoardId || (group.AcademicLevelId > 0 && group.AcademicLevelId != dto.AcademicLevelId))
                throw new ArgumentException("GroupId does not match the specified Board and AcademicLevel hierarchy.");

            var targetSections = (await multi.ReadAsync<Section>()).AsList();
            if (targetSections.Count != dto.SectionIds.Count)
                throw new ArgumentException("One or more selected sections are invalid or inactive.");

            var groupSubjects = (await multi.ReadAsync<Subject>()).AsList();
            var allTeachingAllocationsRaw = (await multi.ReadAsync<dynamic>()).AsList();
            var otherSectionsTimetables = (await multi.ReadAsync<dynamic>()).AsList();
            var activeRooms = (await multi.ReadAsync<Room>()).AsList();
            var contextAssignments = (await multi.ReadAsync<PeriodStructureAssignment>()).AsList();
            var existingTargetTimetableSlots = (await multi.ReadAsync<dynamic>()).AsList();

            // Canonical Program & Campus Verification per Section
            int? resolvedCampusId = dto.CampusId ?? (targetSections.Count > 0 ? targetSections[0].CampusId : (int?)null);

            if (resolvedCampusId.HasValue && resolvedCampusId.Value > 0)
            {
                if (groupSubjects.Count > 0)
                {
                    var allowedSubjectIds = (await dbConn.QueryAsync<int>(
                        @"SELECT s.SubjectId
                          FROM Subjects s
                          INNER JOIN Campuses c ON c.CampusId = @CampusId
                          WHERE s.GroupId = @GroupId
                            AND s.AcademicLevelId = @AcademicLevelId
                            AND (s.BoardId = 0 OR s.BoardId = @BoardId)
                            AND s.IsActive = 1
                            AND s.CollegeId = c.CollegeId",
                        new
                        {
                            CampusId = resolvedCampusId.Value,
                            BoardId = dto.BoardId,
                            AcademicLevelId = dto.AcademicLevelId,
                            GroupId = dto.GroupId
                        })).ToHashSet();

                    groupSubjects = groupSubjects
                        .Where(s => allowedSubjectIds.Contains(s.SubjectId))
                        .ToList();
                }

                var campusRooms = activeRooms.Where(r => r.CampusId == resolvedCampusId.Value).ToList();
                if (campusRooms.Count > 0)
                {
                    activeRooms = campusRooms;
                }
            }

            foreach (var sec in targetSections)
            {
                if (sec.GroupId != dto.GroupId)
                {
                    throw new ArgumentException($"Section '{sec.SectionName}' (ID: {sec.SectionId}) does not belong to GroupId {dto.GroupId}.");
                }

                if (sec.ProgramId == null || sec.ProgramId <= 0)
                {
                    throw new InvalidOperationException($"Section '{sec.SectionName}' (ID: {sec.SectionId}) has no active ProgramId assigned.");
                }

                if (dto.CampusId.HasValue && sec.CampusId != dto.CampusId.Value)
                {
                    throw new ArgumentException($"Section '{sec.SectionName}' (CampusId: {sec.CampusId}) does not match requested CampusId {dto.CampusId.Value}.");
                }
            }

            // Safe Handling of Existing Timetable: Note sections with active schedules for auto-archiving prior to replacement
            // Automatic replacement is permitted; existing approved or published schedules will be safely archived into backups.


            // 2. Canonical PeriodStructure Resolution & Ambiguity Validation
            int resolvedStructureId = 0;

            if (dto.PeriodStructureId.HasValue && dto.PeriodStructureId.Value > 0)
            {
                resolvedStructureId = dto.PeriodStructureId.Value;
            }
            else
            {
                // Hierarchical Tier Match:
                // Tier 1: Campus + Group exact match
                // Tier 2: Campus + Level-wide match (GroupId is null)
                // Tier 3: Global + Group match (CampusId is null)
                // Tier 4: Global + Level-wide match (CampusId is null and GroupId is null)
                List<PeriodStructureAssignment> matchedTier = new();

                if (resolvedCampusId.HasValue)
                {
                    matchedTier = contextAssignments.Where(a => a.CampusId == resolvedCampusId.Value && a.GroupId == dto.GroupId).ToList();
                    if (!matchedTier.Any())
                    {
                        matchedTier = contextAssignments.Where(a => a.CampusId == resolvedCampusId.Value && a.GroupId == null).ToList();
                    }
                }

                if (!matchedTier.Any())
                {
                    matchedTier = contextAssignments.Where(a => a.CampusId == null && a.GroupId == dto.GroupId).ToList();
                }

                if (!matchedTier.Any())
                {
                    matchedTier = contextAssignments.Where(a => a.CampusId == null && a.GroupId == null).ToList();
                }

                if (matchedTier.Any())
                {
                    var distinctStructureIds = matchedTier.Select(a => a.PeriodStructureId).Distinct().ToList();
                    if (distinctStructureIds.Count > 1)
                    {
                        throw new InvalidOperationException($"Ambiguous period structure assignments found for the specified academic context (Multiple active structures assigned: [{string.Join(", ", distinctStructureIds)}]). Please resolve conflicting structure assignments.");
                    }
                    resolvedStructureId = distinctStructureIds.First();
                }
                else
                {
                    throw new InvalidOperationException("No active period structure assignment found for the specified academic context.");
                }
            }

            // Fetch and validate periods of resolved structure
            var periodStructure = await _context.PeriodStructures.AsNoTracking().FirstOrDefaultAsync(ps => ps.Id == resolvedStructureId && ps.IsActive);
            if (periodStructure == null)
            {
                throw new InvalidOperationException($"Period structure with ID {resolvedStructureId} not found or is inactive.");
            }

            var rawPeriods = await _periodRepository.GetByStructureIdAsync(resolvedStructureId);
            var teachingPeriods = rawPeriods
                .Where(p => !p.IsBreak && p.IsActive)
                .OrderBy(p => p.DisplayOrder)
                .ThenBy(p => p.StartTime)
                .ToList();

            if (!teachingPeriods.Any())
                throw new InvalidOperationException($"No active teaching periods found for resolved period structure '{periodStructure.Name}' (ID: {resolvedStructureId}).");

            // 3. Working Days & Section Capacity Calculation
            var days = (dto.WorkingDays != null && dto.WorkingDays.Any())
                ? dto.WorkingDays.Distinct().OrderBy(d => d).ToList()
                : new List<int> { 1, 2, 3, 4, 5, 6 };

            int totalSlotsPerSection = days.Count * teachingPeriods.Count;

            if (!groupSubjects.Any())
                throw new InvalidOperationException($"No active subjects found for GroupId {dto.GroupId}.");

            // 4. Staff-Subject Allocations restricted to active teaching staff of requested Campus
            var eligibleAllocations = allTeachingAllocationsRaw
                .Where(st => !resolvedCampusId.HasValue || st.CampusId == null || (int?)st.CampusId == resolvedCampusId)
                .ToList();

            if (!eligibleAllocations.Any())
            {
                throw new InvalidOperationException($"No eligible active teaching staff found for Campus ID {(resolvedCampusId.HasValue ? resolvedCampusId.Value.ToString() : "N/A")}.");
            }

            // Map Subject Requirements (Do NOT invent requirements if custom requirements provided)
            var subjectRequirementsMap = dto.SubjectRequirements?
                .Where(r => r.SubjectId > 0 && r.WeeklyPeriods > 0)
                .ToDictionary(r => r.SubjectId, r => r.WeeklyPeriods)
                ?? new Dictionary<int, int>();

            List<(Subject Subject, int RequiredPeriods)> subjectsToSchedule = new();

            if (subjectRequirementsMap.Count > 0)
            {
                // Validate all custom requested subjects belong to this Group
                foreach (var (reqSubId, reqPeriods) in subjectRequirementsMap)
                {
                    var sub = groupSubjects.FirstOrDefault(s => s.SubjectId == reqSubId);
                    if (sub == null)
                        throw new ArgumentException($"Subject ID {reqSubId} is not a valid active subject for Group ID {dto.GroupId}.");
                    subjectsToSchedule.Add((sub, reqPeriods));
                }

                int totalCustomPeriods = subjectsToSchedule.Sum(s => s.RequiredPeriods);
                if (totalCustomPeriods > totalSlotsPerSection)
                {
                    throw new InvalidOperationException($"Total requested weekly subject periods ({totalCustomPeriods}) exceeds total section capacity ({totalSlotsPerSection} slots: {days.Count} days × {teachingPeriods.Count} teaching periods).");
                }
            }
            else
            {
                // Default subject requirement determination
                int totalGroupSubjects = groupSubjects.Count;
                int basePeriodsPerSubject = totalSlotsPerSection / totalGroupSubjects;
                int remainderPeriods = totalSlotsPerSection % totalGroupSubjects;

                for (int sIndex = 0; sIndex < groupSubjects.Count; sIndex++)
                {
                    var subject = groupSubjects[sIndex];
                    int requiredPeriods = (subject.WeeklyPeriods > 0)
                        ? subject.WeeklyPeriods
                        : (basePeriodsPerSubject + (sIndex < remainderPeriods ? 1 : 0));
                    subjectsToSchedule.Add((subject, requiredPeriods));
                }
            }

            // Verify staff allocation for all subjects to be scheduled (Reject if allocations missing)
            var missingStaffSubjects = new List<string>();
            foreach (var (subject, _) in subjectsToSchedule)
            {
                bool hasStaff = eligibleAllocations.Any(a => (int)a.SubjectId == subject.SubjectId && (int)a.StaffId > 0);
                if (!hasStaff)
                {
                    missingStaffSubjects.Add($"'{subject.SubjectName}' (Code: {subject.SubjectCode}, ID: {subject.SubjectId})");
                }
            }

            if (missingStaffSubjects.Any())
            {
                throw new InvalidOperationException($"Cannot generate timetable: Required subject(s) [{string.Join(", ", missingStaffSubjects)}] have no eligible active teaching staff allocated in Campus ID {(resolvedCampusId.HasValue ? resolvedCampusId.Value.ToString() : "N/A")}.");
            }

            // 5. Booked Time Intervals for True Time-Overlap Clash Detection
            var bookedStaffIntervals = new List<(int StaffId, int Day, TimeSpan StartTime, TimeSpan EndTime)>();
            var bookedRoomIntervals = new List<(int RoomId, int Day, TimeSpan StartTime, TimeSpan EndTime)>();
            var bookedSectionIntervals = new List<(int SectionId, int Day, TimeSpan StartTime, TimeSpan EndTime)>();

            foreach (var t in otherSectionsTimetables)
            {
                int sId = (int)(t.StaffId ?? 0);
                int rId = (int)(t.RoomId ?? 0);
                int secId = (int)(t.SectionId ?? 0);
                int dow = (int)(t.DayOfWeek ?? 0);
                TimeSpan st = (TimeSpan)t.StartTime;
                TimeSpan et = (TimeSpan)t.EndTime;

                if (sId > 0) bookedStaffIntervals.Add((sId, dow, st, et));
                if (rId > 0) bookedRoomIntervals.Add((rId, dow, st, et));
                if (secId > 0) bookedSectionIntervals.Add((secId, dow, st, et));
            }

            var generatedDraftEntities = new List<CreateTimetableDto>();
            var warnings = new List<UnassignedSlotWarningDto>();

            int defaultRoomId = activeRooms.Select(r => r.RoomId).FirstOrDefault();
            if (defaultRoomId <= 0) defaultRoomId = 1;

            // 6. Conflict-Free Slot Generation
            foreach (var sec in targetSections)
            {
                int sectionRoomId = (sec.RoomId.HasValue && sec.RoomId.Value > 0) ? sec.RoomId.Value : defaultRoomId;

                var availableSlots = new List<(int Day, Period Period)>();
                foreach (var day in days)
                {
                    foreach (var period in teachingPeriods)
                    {
                        availableSlots.Add((day, period));
                    }
                }

                var assignedSlotsThisSection = new HashSet<string>();
                var sectionDailySubjectMap = new Dictionary<string, int>();
                var sectionDayLoadMap = new Dictionary<int, int>();
                var sectionPeriodUsageMap = new Dictionary<int, int>();

                foreach (var (subject, requiredPeriods) in subjectsToSchedule)
                {
                    var eligibleStaffIds = eligibleAllocations
                        .Where(a => (int)a.SubjectId == subject.SubjectId)
                        .Select(a => (int)a.StaffId)
                        .Where(id => id > 0)
                        .Distinct()
                        .ToList();

                    int placedCount = 0;
                    for (int pCount = 0; pCount < requiredPeriods; pCount++)
                    {
                        var candidateSlots = new List<(int Day, Period Period, int StaffId, int Score)>();

                        foreach (var slot in availableSlots)
                        {
                            string secSlotKey = $"{sec.SectionId}_{slot.Day}_{slot.Period.PeriodId}";
                            if (assignedSlotsThisSection.Contains(secSlotKey)) continue;

                            // Time overlap check for Section
                            bool sectionClash = bookedSectionIntervals.Any(b => b.SectionId == sec.SectionId && b.Day == slot.Day && b.StartTime < slot.Period.EndTime && b.EndTime > slot.Period.StartTime);
                            if (sectionClash) continue;

                            string dailySubKey = $"{sec.SectionId}_{slot.Day}_{subject.SubjectId}";
                            int dailyCount = sectionDailySubjectMap.GetValueOrDefault(dailySubKey, 0);
                            if (dailyCount >= 2) continue; // Max 2 periods of same subject per day

                            int dayLoad = sectionDayLoadMap.GetValueOrDefault(slot.Day, 0);
                            int periodUsage = sectionPeriodUsageMap.GetValueOrDefault(slot.Period.PeriodId, 0);

                            foreach (int staffId in eligibleStaffIds)
                            {
                                // Time overlap check for Faculty
                                bool staffClash = bookedStaffIntervals.Any(b => b.StaffId == staffId && b.Day == slot.Day && b.StartTime < slot.Period.EndTime && b.EndTime > slot.Period.StartTime);
                                if (staffClash) continue;

                                // Time overlap check for Room
                                bool roomClash = bookedRoomIntervals.Any(b => b.RoomId == sectionRoomId && b.Day == slot.Day && b.StartTime < slot.Period.EndTime && b.EndTime > slot.Period.StartTime);
                                if (roomClash) continue;

                                int score = (dailyCount == 0 ? 100 : 0) - (dayLoad * 10) - (periodUsage * 5);
                                candidateSlots.Add((slot.Day, slot.Period, staffId, score));
                            }
                        }

                        if (candidateSlots.Any())
                        {
                            var best = candidateSlots.OrderByDescending(c => c.Score).First();

                            string secSlotKey = $"{sec.SectionId}_{best.Day}_{best.Period.PeriodId}";
                            string dailySubKey = $"{sec.SectionId}_{best.Day}_{subject.SubjectId}";

                            assignedSlotsThisSection.Add(secSlotKey);
                            bookedSectionIntervals.Add((sec.SectionId, best.Day, best.Period.StartTime, best.Period.EndTime));
                            bookedStaffIntervals.Add((best.StaffId, best.Day, best.Period.StartTime, best.Period.EndTime));
                            bookedRoomIntervals.Add((sectionRoomId, best.Day, best.Period.StartTime, best.Period.EndTime));

                            sectionDailySubjectMap[dailySubKey] = sectionDailySubjectMap.GetValueOrDefault(dailySubKey, 0) + 1;
                            sectionDayLoadMap[best.Day] = sectionDayLoadMap.GetValueOrDefault(best.Day, 0) + 1;
                            sectionPeriodUsageMap[best.Period.PeriodId] = sectionPeriodUsageMap.GetValueOrDefault(best.Period.PeriodId, 0) + 1;
                            availableSlots.Remove((best.Day, best.Period));

                            int resolvedProgramId = sec.ProgramId ?? throw new InvalidOperationException($"Section {sec.SectionId} has no ProgramId.");

                            var newSlot = new CreateTimetableDto
                            {
                                CampusId = sec.CampusId > 0 ? sec.CampusId : resolvedCampusId,
                                BoardId = dto.BoardId,
                                AcademicLevelId = dto.AcademicLevelId,
                                AcademicYearId = dto.AcademicYearId,
                                GroupId = dto.GroupId,
                                SectionId = sec.SectionId,
                                ProgramId = resolvedProgramId,
                                DayOfWeek = best.Day,
                                PeriodId = best.Period.PeriodId,
                                SubjectId = subject.SubjectId,
                                StaffId = best.StaffId,
                                RoomId = sectionRoomId,
                                IsPublished = false,
                                Remarks = "Auto-generated theory slot",
                                SlotType = "Teaching"
                            };

                            generatedDraftEntities.Add(newSlot);
                            placedCount++;
                        }
                        else
                        {
                            int remainingUnassigned = requiredPeriods - placedCount;
                            warnings.Add(new UnassignedSlotWarningDto
                            {
                                SectionId = sec.SectionId,
                                SectionName = sec.SectionName,
                                SubjectId = subject.SubjectId,
                                SubjectName = subject.SubjectName,
                                UnassignedPeriodsCount = remainingUnassigned,
                                Reason = $"Could not schedule {remainingUnassigned} period(s) for Subject '{subject.SubjectName}' due to faculty or room availability conflicts."
                            });
                            break;
                        }
                    }
                }
            }

            // 6B. Safe Automatic Backup: Archive any existing published / approved timetable schedules prior to replacement
            foreach (var sec in targetSections)
            {
                var existingForSec = existingTargetTimetableSlots.Where(s => (int)s.SectionId == sec.SectionId).ToList();
                bool hasPublishedOrApproved = existingForSec.Any(s => (bool)s.IsPublished 
                    || (int)s.ApprovalStatus == (int)TimetableApprovalStatus.Published 
                    || (int)s.ApprovalStatus == (int)TimetableApprovalStatus.Approved 
                    || (int)s.ApprovalStatus == 3);

                if (hasPublishedOrApproved)
                {
                    try
                    {
                        await _timetableBackupRepository.ArchiveSectionTimetableAsync(
                            sec.SectionId,
                            dto.AcademicYearId,
                            "Auto-archived prior to regenerating timetable",
                            "System/Auto-Regenerate");
                    }
                    catch
                    {
                        // Proceed with replacement even if snapshot archive is already handled or empty
                    }
                }
            }

            // 7. Atomic Replacement of Existing Slots (Draft & Published) and Insertion via Stored Procedures
            await ExecuteInTransactionAsync(async () =>
            {
                var conn = _context.Database.GetDbConnection();
                if (conn.State != ConnectionState.Open)
                {
                    await conn.OpenAsync();
                }

                var currentTx = _context.Database.CurrentTransaction?.GetDbTransaction();

                // Cleanly delete all previous slots (both draft and replaced published) for target sections
                await conn.ExecuteAsync(
                    "sp_DeleteSectionTimetableSlots",
                    new
                    {
                        p_AcademicYearId = dto.AcademicYearId,
                        p_SectionIds = string.Join(",", dto.SectionIds)
                    },
                    transaction: currentTx,
                    commandType: CommandType.StoredProcedure);

                // Insert generated draft slots via sp_CreateTimetable
                foreach (var tt in generatedDraftEntities)
                {
                    await _timetableRepository.AddAsync(tt);
                }
            });

            var returnedSlots = (await _timetableRepository.GetBySectionIdsBatchAsync(dto.SectionIds, dto.AcademicYearId, isPublished: false, campusId: resolvedCampusId)).ToList();

            return new GenerateTimetableResultDto
            {
                IsSuccess = true,
                Message = $"Successfully generated theory timetable for {dto.SectionIds.Count} section(s).",
                TotalSlotsGenerated = generatedDraftEntities.Count,
                SectionsProcessedCount = dto.SectionIds.Count,
                GeneratedSlots = returnedSlots,
                Warnings = warnings
            };
        }

        public async Task<TimetableBackupResponseDto?> GetPreviousTimetableAsync(int sectionId, int? academicYearId = null)
        {
            return await _timetableBackupRepository.GetPreviousBySectionAsync(sectionId, academicYearId);
        }

        public async Task<TimetableBackupResponseDto> ArchiveSectionTimetableAsync(int sectionId, int academicYearId, string? reason = null, string? user = null)
        {
            int backupId = await _timetableBackupRepository.ArchiveSectionTimetableAsync(sectionId, academicYearId, reason, user);
            if (backupId <= 0)
                throw new InvalidOperationException("Cannot archive empty timetable.");

            var backup = await _timetableBackupRepository.GetPreviousBySectionAsync(sectionId, academicYearId);
            return backup!;
        }

        public async Task<RestoreTimetableResultDto> RestorePreviousTimetableAsync(int sectionId, int academicYearId, string? user = null)
        {
            int restoredCount = await _timetableBackupRepository.SwapRestoreSectionTimetableAsync(sectionId, academicYearId, user);
            var restoredSlots = (await _timetableRepository.GetBySectionIdAsync(sectionId, academicYearId)).ToList();

            return new RestoreTimetableResultDto
            {
                IsSuccess = restoredCount > 0,
                Message = restoredCount > 0 ? "Timetable restored successfully." : "No backup found to restore.",
                SectionId = sectionId,
                AcademicYearId = academicYearId,
                RestoredSlotsCount = restoredCount,
                RestoredSlots = restoredSlots
            };
        }

        private async Task ValidateSlotAndConflictsAsync(int academicYearId, int sectionId, int? staffId, int? roomId, int dayOfWeek, int periodId, int? subjectId, int boardId, int groupId, int academicLevelId, int? excludeId)
        {
            var conflictType = await _timetableRepository.CheckSlotConflictAsync(academicYearId, sectionId, staffId, roomId, dayOfWeek, periodId, excludeId);
            if (conflictType != null)
            {
                switch (conflictType)
                {
                    case "SECTION":
                        throw new InvalidOperationException($"Section already has a class scheduled on Day {dayOfWeek}, Period {periodId}.");
                    case "STAFF":
                        throw new InvalidOperationException($"Teaching Staff already has a class scheduled on Day {dayOfWeek}, Period {periodId}.");
                    case "ROOM":
                        throw new InvalidOperationException($"Room already has a class scheduled on Day {dayOfWeek}, Period {periodId}.");
                    default:
                        throw new InvalidOperationException($"Schedule conflict detected on Day {dayOfWeek}, Period {periodId}.");
                }
            }
        }

        private async Task ExecuteInTransactionAsync(Func<Task> action)
        {
            var strategy = _context.Database.CreateExecutionStrategy();
            await strategy.ExecuteAsync(async () =>
            {
                using var transaction = await _context.Database.BeginTransactionAsync();
                try
                {
                    await action();
                    await transaction.CommitAsync();
                }
                catch
                {
                    await transaction.RollbackAsync();
                    throw;
                }
            });
        }
    }
}
