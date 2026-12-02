using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.StaffAttendance.Requests;
using CollegeManagement.API.DTOs.StaffAttendance.Responses;
using CollegeManagement.API.Enums;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Services.Implementations
{
    public class LeaveManagementService : ILeaveManagementService
    {
        private readonly ILeaveManagementRepository _repository;
        private readonly AppDbContext? _context;

        public LeaveManagementService(ILeaveManagementRepository repository, AppDbContext? context = null)
        {
            _repository = repository;
            _context = context;
        }

        public async Task<StaffLeaveResponse> CreateStaffLeaveRequestAsync(CreateStaffLeaveRequest request, int userId)
        {
            if (request == null)
                throw new ValidationException("Request body is required.");

            request.Reason = TransportValidationHelper.TrimOrEmpty(request.Reason);

            var errors = new FieldValidationBuilder();
            if (request.StaffId <= 0)
                errors.Add("staffId", "Valid StaffId is required.");

            TransportValidationHelper.ValidateDateRange(request.StartDate, request.EndDate, "startDate", "endDate", errors, maxSpanDays: 365);

            errors.Required("reason", request.Reason, "Leave reason is required.")
                  .MaxLength("reason", request.Reason, 1000, "Leave reason cannot exceed 1000 characters.");

            errors.ThrowIfInvalid();

            if (_context != null)
            {
                var staffExists = await _context.Staffs.AsNoTracking()
                    .AnyAsync(s => s.Id == request.StaffId && !s.IsDeleted && s.Status == "Active");
                if (!staffExists)
                {
                    throw new ValidationException($"Active staff record ({request.StaffId}) was not found.",
                        new Dictionary<string, string[]> { ["staffId"] = new[] { "Staff record was not found or is inactive." } });
                }

                var start = request.StartDate.Date;
                var end = request.EndDate.Date;

                var overlapping = await _context.StaffLeaveRequests.AsNoTracking()
                    .AnyAsync(l => l.StaffId == request.StaffId
                                && (l.Status == LeaveStatus.Pending || l.Status == LeaveStatus.Approved)
                                && l.StartDate.Date <= end
                                && l.EndDate.Date >= start);

                if (overlapping)
                {
                    throw new ConflictException(
                        $"An active Pending or Approved leave request already overlaps {start:yyyy-MM-dd} to {end:yyyy-MM-dd}.",
                        new Dictionary<string, string[]>
                        {
                            ["startDate"] = new[] { $"Leave dates overlap an existing Pending or Approved leave request." }
                        });
                }
            }

            return await _repository.CreateStaffLeaveRequestAsync(request, userId);
        }

        public async Task<StaffLeaveResponse> ActionStaffLeaveRequestAsync(int leaveRequestId, StaffLeaveActionRequest request, int userId)
        {
            return await _repository.ActionStaffLeaveRequestAsync(leaveRequestId, request, userId);
        }

        public async Task<IEnumerable<StaffLeaveResponse>> GetStaffLeaveRequestsAsync(int? campusId = null, int? staffId = null, int? departmentId = null, LeaveStatus? status = null)
        {
            return await _repository.GetStaffLeaveRequestsAsync(campusId, staffId, departmentId, status);
        }

        public async Task<LeaveDetailsDto> GetStaffLeaveDetailsAsync(int leaveRequestId)
        {
            var details = await _repository.GetStaffLeaveDetailsAsync(leaveRequestId);
            if (details == null)
            {
                throw new NotFoundException($"Staff leave request with ID {leaveRequestId} not found.");
            }
            return details;
        }

        public async Task<IEnumerable<StaffLeaveHistorySummaryDto>> GetStaffLeaveHistorySummaryAsync(int? campusId = null, int? departmentId = null, string? staffType = null)
        {
            return await _repository.GetStaffLeaveHistorySummaryAsync(campusId, departmentId, staffType);
        }

        public async Task<StaffLeaveHistoryDto> GetStaffLeaveHistoryAsync(int staffId)
        {
            return await _repository.GetStaffLeaveHistoryAsync(staffId);
        }
    }
}
