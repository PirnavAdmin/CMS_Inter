using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.DTOs.Staff;
using CollegeManagement.API.Models.Staff;
using CollegeManagement.API.Repositories;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/staff")]
    [EnableCors("AllowFrontend")]
    [Produces("application/json")]
    [Authorize]
    public class StaffSubjectAllocationController : ControllerBase
    {
        private readonly IStaffService _staffService;
        private readonly IRealtimeEventService? _realtimeEventService;

        public StaffSubjectAllocationController(
            IStaffService staffService,
            IRealtimeEventService? realtimeEventService = null)
        {
            _staffService = staffService;
            _realtimeEventService = realtimeEventService;
        }

        /// <summary>
        /// 2. POST /api/v1/staff/assign-subject
        /// Assign a subject to a staff member.
        /// </summary>
        [HttpPost("assign-subject")]
        [Authorize(Roles = "Admin,Super Admin,Principal,Staff,Faculty,Teacher,Teaching Staff")]
        [ProducesResponseType(typeof(StaffSubjectAllocationResponseDto), StatusCodes.Status201Created)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> AssignSubject([FromBody] AssignStaffSubjectDto dto)
        {
            var result = await _staffService.AssignSubjectAsync(dto);
            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Subjects", "Assigned", null, dto.StaffId.ToString());
            }
            return StatusCode(StatusCodes.Status201Created, result);
        }

        /// <summary>
        /// 3. PUT /api/v1/staff/assign-subject/{id}
        /// Update an existing staff subject allocation.
        /// </summary>
        [HttpPut("assign-subject/{id:int}")]
        [Authorize(Roles = "Admin,Super Admin,Principal")]
        [ProducesResponseType(typeof(StaffSubjectAllocationResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> UpdateSubjectAllocation(int id, [FromBody] UpdateStaffSubjectAllocationDto dto)
        {
            var result = await _staffService.UpdateSubjectAllocationAsync(id, dto);
            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Subjects", "AllocationUpdated", null, id.ToString());
            }
            return Ok(result);
        }

        /// <summary>
        /// 3. DELETE /api/v1/staff/assign-subject/{id}
        /// Remove a staff subject allocation by primary allocation ID.
        /// </summary>
        [HttpDelete("assign-subject/{id:int}")]
        [Authorize(Roles = "Admin,Super Admin,Principal")]
        [ProducesResponseType(StatusCodes.Status204NoContent)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> DeleteSubjectAllocation(int id)
        {
            await _staffService.DeleteSubjectAllocationAsync(id);
            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Subjects", "AllocationDeleted", null, id.ToString());
            }
            return NoContent();
        }

        /// <summary>
        /// 3b. DELETE /api/v1/staff/{staffId:int}/unassign-subject
        /// Unassign a subject from a staff member by subject name or subject ID.
        /// </summary>
        [HttpDelete("{staffId:int}/unassign-subject")]
        [Authorize(Roles = "Admin,Super Admin,Principal")]
        public async Task<IActionResult> UnassignSubject(
            int staffId,
            [FromQuery] string? subjectName = null,
            [FromQuery] int? subjectId = null)
        {
            await _staffService.UnassignSubjectAsync(staffId, subjectName, subjectId);
            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Subjects", "Unassigned", null, staffId.ToString());
            }
            return NoContent();
        }

        /// <summary>
        /// 4. GET /api/v1/staff/{staffId:int}/subject-allocations
        /// Get all subject allocations for a specific staff member.
        /// </summary>
        [HttpGet("{staffId:int}/subject-allocations")]
        [HttpGet("subject-allocations/{staffId:int}")]
        [HttpGet("my/subject-allocations")]
        [Authorize(Roles = "Admin,Teacher,Faculty,Teaching Staff,Staff,Principal,Super Admin")]
        [ProducesResponseType(typeof(System.Collections.Generic.List<StaffSubjectAllocationResponseDto>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetStaffSubjectAllocations([FromRoute] int? staffId = null)
        {
            var callerStaffClaim = User.FindFirst("StaffId")?.Value ?? User.FindFirst("staff_id")?.Value ?? User.FindFirst("id")?.Value;
            int? callerStaffId = int.TryParse(callerStaffClaim, out var sId) ? sId : null;

            if (!User.IsInRole("Admin") && !User.IsInRole("Super Admin") && !User.IsInRole("Principal"))
            {
                staffId = callerStaffId ?? 0;
            }
            else if (!staffId.HasValue || staffId.Value <= 0)
            {
                staffId = callerStaffId ?? 0;
            }

            var result = await _staffService.GetStaffSubjectAllocationsAsync(staffId.Value);
            return Ok(result);
        }

        /// <summary>
        /// 5. GET /api/v1/staff/workload/{staffId:int}
        /// Get summary workload details and subject allocations for a staff member.
        /// </summary>
        [HttpGet("workload/{staffId:int}")]
        [HttpGet("workload/me")]
        [Authorize(Roles = "Admin,Teacher,Faculty,Teaching Staff,Staff,Principal,Super Admin")]
        [ProducesResponseType(typeof(StaffWorkloadResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetStaffWorkload([FromRoute] int? staffId = null)
        {
            var callerStaffClaim = User.FindFirst("StaffId")?.Value ?? User.FindFirst("staff_id")?.Value ?? User.FindFirst("id")?.Value;
            int? callerStaffId = int.TryParse(callerStaffClaim, out var sId) ? sId : null;

            if (!User.IsInRole("Admin") && !User.IsInRole("Super Admin") && !User.IsInRole("Principal"))
            {
                staffId = callerStaffId ?? 0;
            }
            else if (!staffId.HasValue || staffId.Value <= 0)
            {
                staffId = callerStaffId ?? 0;
            }

            var result = await _staffService.GetStaffWorkloadAsync(staffId.Value);
            return Ok(result);
        }
    }
}
