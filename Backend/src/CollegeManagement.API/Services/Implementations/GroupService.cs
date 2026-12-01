using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Groups;
using CollegeManagement.API.Repositories;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Services
{
    public class GroupService : IGroupService
    {
        private readonly IGroupRepository _groupRepository;
        private readonly ILookupCacheService _cache;

        public GroupService(IGroupRepository groupRepository, ILookupCacheService cache)
        {
            _groupRepository = groupRepository;
            _cache = cache;
        }

        // =========================================================
        // GET ALL GROUPS
        // =========================================================

        public Task<List<GroupListItemDto>> GetAllAsync(
            string? search = null,
            int? boardId = null,
            int? academicYearId = null,
            int? academicLevelId = null,
            bool? isActive = null,
            int? masterGroupId = null,
            int? collegeId = null,
            CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(search) && !masterGroupId.HasValue)
            {
                string key = $"lookup:groups:all:{collegeId}:{boardId}:{academicYearId}:{academicLevelId}:{isActive}";
                return _cache.GetOrCreateAsync(key, () => _groupRepository.GetAllAsync(
                    search,
                    boardId,
                    academicYearId,
                    academicLevelId,
                    isActive,
                    masterGroupId,
                    collegeId,
                    cancellationToken));
            }

            return _groupRepository.GetAllAsync(
                search,
                boardId,
                academicYearId,
                academicLevelId,
                isActive,
                masterGroupId,
                collegeId,
                cancellationToken);
        }

        // =========================================================
        // GET GROUP BY ID
        // =========================================================

        public Task<GroupResponse?> GetByIdAsync(
            int groupId,
            CancellationToken cancellationToken = default)
        {
            return _groupRepository.GetByIdAsync(groupId, cancellationToken);
        }

        // =========================================================
        // GET GROUPS BY BOARD
        // =========================================================

        public Task<List<GroupListItemDto>> GetByBoardAsync(
            int boardId,
            int? academicYearId = null,
            int? academicLevelId = null,
            int? collegeId = null,
            CancellationToken cancellationToken = default)
        {
            if (!academicYearId.HasValue && !academicLevelId.HasValue)
            {
                return _cache.GetOrCreateAsync($"lookup:groups:board:{collegeId}:{boardId}", () => _groupRepository.GetByBoardAsync(boardId, null, null, collegeId, cancellationToken));
            }

            return _groupRepository.GetByBoardAsync(boardId, academicYearId, academicLevelId, collegeId, cancellationToken);
        }

        // =========================================================
        // CREATE GROUP
        // =========================================================

        public static string StandardizeGroupCode(string? code, string? groupName)
        {
            string raw = (code ?? string.Empty).Trim().ToUpperInvariant();
            if (string.IsNullOrWhiteSpace(raw))
                raw = (groupName ?? string.Empty).Trim().ToUpperInvariant();
            if (string.IsNullOrWhiteSpace(raw)) return string.Empty;

            // Normalize separators (spaces, underscores, multiple hyphens) to single hyphens
            string normalized = System.Text.RegularExpressions.Regex.Replace(raw, @"[\s_]+", "-");
            normalized = System.Text.RegularExpressions.Regex.Replace(normalized, @"[^A-Z0-9-]+", "");
            normalized = System.Text.RegularExpressions.Regex.Replace(normalized, @"-{2,}", "-").Trim('-');
            if (string.IsNullOrWhiteSpace(normalized)) return string.Empty;

            // Case 1: Ends with "-<digits>" (e.g., MPC-1, MPC-T-1, CEC-01)
            var sepMatch = System.Text.RegularExpressions.Regex.Match(normalized, @"^([A-Z0-9]+(?:-[A-Z0-9]+)*)-(\d+)$");
            if (sepMatch.Success)
            {
                string prefix = sepMatch.Groups[1].Value;
                int idx = int.TryParse(sepMatch.Groups[2].Value, out int parsed) && parsed > 0 ? parsed : 1;
                return $"{prefix}-{idx}";
            }

            // Case 2: Ends with digits directly attached to letters (e.g., BIPC2, CEC001)
            var attachedMatch = System.Text.RegularExpressions.Regex.Match(normalized, @"^([A-Z0-9-]*?[A-Z])(\d+)$");
            if (attachedMatch.Success)
            {
                string prefix = attachedMatch.Groups[1].Value;
                int idx = int.TryParse(attachedMatch.Groups[2].Value, out int parsed) && parsed > 0 ? parsed : 1;
                return $"{prefix}-{idx}";
            }

            // Case 3: Pure prefix without trailing index (e.g., MPC, MPC-T, ECE)
            return $"{normalized}-1";
        }

        public async Task<GroupResponse> CreateAsync(
            CreateGroupRequest request,
            int? collegeId = null,
            CancellationToken cancellationToken = default)
        {
            if (request == null)
                throw new System.ArgumentNullException(nameof(request));

            if (request.BoardId <= 0)
            {
                throw new Exceptions.ValidationException("BoardId is required. Please select an active Board before creating a group.");
            }

            request.GroupCode = StandardizeGroupCode(request.GroupCode, request.GroupName);

            var res = await _groupRepository.CreateAsync(request, collegeId, cancellationToken);
            _cache.RemoveByPrefix("lookup:groups");
            return res;
        }

        // =========================================================
        // UPDATE GROUP
        // =========================================================

        public async Task<GroupResponse?> UpdateAsync(
            int groupId,
            UpdateGroupRequest request,
            CancellationToken cancellationToken = default)
        {
            if (request != null && !string.IsNullOrWhiteSpace(request.GroupCode))
            {
                request.GroupCode = StandardizeGroupCode(request.GroupCode, request.GroupName);
            }

            var res = await _groupRepository.UpdateAsync(groupId, request, cancellationToken);
            _cache.RemoveByPrefix("lookup:groups");
            return res;
        }

        // =========================================================
        // DELETE GROUP
        // =========================================================

        public async Task<bool> DeleteAsync(
            int groupId,
            CancellationToken cancellationToken = default)
        {
            var res = await _groupRepository.DeleteAsync(groupId, cancellationToken);
            if (res) _cache.RemoveByPrefix("lookup:groups");
            return res;
        }

        // =========================================================
        // ACTIVATE / DEACTIVATE GROUP
        // =========================================================

        public async Task<bool> ActivateAsync(
            int groupId,
            bool isActive = true,
            CancellationToken cancellationToken = default)
        {
            var res = await _groupRepository.ActivateAsync(
                groupId,
                isActive,
                cancellationToken);
            if (res) _cache.RemoveByPrefix("lookup:groups");
            return res;
        }

        // =========================================================
        // GROUP CODE VALIDATION
        // =========================================================

        public Task<bool> GroupCodeExistsAsync(
            string groupCode,
            int? boardId = null,
            int? excludeGroupId = null,
            int? collegeId = null,
            CancellationToken cancellationToken = default)
        {
            var standardized = StandardizeGroupCode(groupCode, null);
            return _groupRepository.GroupCodeExistsAsync(
                string.IsNullOrWhiteSpace(standardized) ? groupCode : standardized,
                boardId,
                excludeGroupId,
                collegeId,
                cancellationToken);
        }

        // =========================================================
        // STUDENTS OF GROUP
        // =========================================================

        public Task<List<CollegeManagement.API.DTOs.Students.StudentListItemDto>>
            GetStudentsAsync(
                int groupId,
                CancellationToken cancellationToken = default)
        {
            return _groupRepository.GetStudentsAsync(
                groupId,
                cancellationToken);
        }

        // =========================================================
        // SUBJECTS OF GROUP
        // =========================================================

        public Task<List<CollegeManagement.API.Models.Subject>>
            GetSubjectsAsync(
                int groupId,
                CancellationToken cancellationToken = default)
        {
            return _groupRepository.GetSubjectsAsync(
                groupId,
                cancellationToken);
        }

        // =========================================================
        // GROUP SUMMARY
        // =========================================================

        public Task<GroupSummaryDto?>
            GetSummaryAsync(
                int groupId,
                CancellationToken cancellationToken = default)
        {
            return _groupRepository.GetSummaryAsync(
                groupId,
                cancellationToken);
        }

        // =========================================================
        // GET GROUP DROPDOWN
        // =========================================================

        public Task<List<GroupDropdownDto>>
            GetDropdownAsync(
                int? boardId = null,
                int? academicYearId = null,
                int? academicLevelId = null,
                int? collegeId = null,
                CancellationToken cancellationToken = default)
        {
            return _groupRepository.GetDropdownAsync(boardId, academicYearId, academicLevelId, collegeId, cancellationToken);
        }

        // =========================================================
        // GET PROGRAMS BY GROUP
        // =========================================================

        public Task<List<CollegeManagement.API.DTOs.Program.GroupProgramDto>>
            GetProgramsAsync(
                int groupId,
                CancellationToken cancellationToken = default)
        {
            return _groupRepository.GetProgramsAsync(
                groupId,
                cancellationToken);
        }

        public async Task<bool> UpdateProgramsAsync(
            int groupId,
            List<int> programIds,
            CancellationToken cancellationToken = default)
        {
            var res = await _groupRepository.UpdateProgramsAsync(groupId, programIds, cancellationToken);
            if (res) _cache.RemoveByPrefix("lookup:groups");
            return res;
        }
    }
}
