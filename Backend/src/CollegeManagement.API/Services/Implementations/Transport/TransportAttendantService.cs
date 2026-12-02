using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using CollegeManagement.API.Common;
using CollegeManagement.API.Data;
using CollegeManagement.API.Dtos.Transport.Attendant;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Models.Staff;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Services.Implementations
{
    public class TransportAttendantService : ITransportAttendantService
    {
        private readonly ITransportAttendantRepository _repository;
        private readonly AppDbContext _context;
        private readonly IHttpContextAccessor? _httpContextAccessor;

        public TransportAttendantService(
            ITransportAttendantRepository repository,
            AppDbContext context,
            IHttpContextAccessor? httpContextAccessor = null)
        {
            _repository = repository;
            _context = context;
            _httpContextAccessor = httpContextAccessor;
        }

        public async Task<PagedResult<TransportAttendantDto>> GetAllAsync(TransportAttendantFilterDto filter)
        {
            TransportValidationHelper.ValidateFilterPagination(filter.PageNumber, filter.PageSize);
            return await _repository.GetAllAsync(filter);
        }

        public async Task<TransportAttendantDto?> GetByIdAsync(long attendantId)
        {
            if (attendantId <= 0)
            {
                throw new ValidationException("Invalid attendant ID.", new Dictionary<string, string[]>
                {
                    ["attendantId"] = new[] { "AttendantId must be greater than zero." }
                });
            }

            return await _repository.GetByIdAsync(attendantId);
        }

        public async Task<long> CreateAsync(CreateTransportAttendantDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            dto.EmployeeId = TransportValidationHelper.TrimOrNull(dto.EmployeeId);
            dto.AttendantName = TransportValidationHelper.TrimOrNull(dto.AttendantName);
            dto.MobileNumber = TransportValidationHelper.NormalizeMobile(dto.MobileNumber);
            dto.AlternateMobileNumber = TransportValidationHelper.NormalizeMobile(dto.AlternateMobileNumber);
            dto.EmergencyContactName = TransportValidationHelper.TrimOrNull(dto.EmergencyContactName);
            dto.EmergencyContactNumber = TransportValidationHelper.NormalizeMobile(dto.EmergencyContactNumber);
            dto.Gender = TransportValidationHelper.TrimOrNull(dto.Gender);
            dto.BranchName = TransportValidationHelper.TrimOrNull(dto.BranchName);
            dto.Address = TransportValidationHelper.TrimOrNull(dto.Address);
            dto.BloodGroup = TransportValidationHelper.NormalizeUpperOrNull(dto.BloodGroup);

            // 1. Locate existing Staff record (Staff is single source of truth)
            Staff? linkedStaff = null;
            if (dto.StaffId.HasValue && dto.StaffId.Value > 0)
                linkedStaff = await _context.Staffs.FirstOrDefaultAsync(s => s.Id == dto.StaffId.Value && !s.IsDeleted);

            if (linkedStaff == null && !string.IsNullOrWhiteSpace(dto.EmployeeId) && !dto.EmployeeId.Equals("string", StringComparison.OrdinalIgnoreCase))
                linkedStaff = await _context.Staffs.FirstOrDefaultAsync(s => s.EmployeeId == dto.EmployeeId && !s.IsDeleted);

            if (linkedStaff == null && !string.IsNullOrWhiteSpace(dto.MobileNumber) && dto.MobileNumber != "0000000000")
                linkedStaff = await _context.Staffs.FirstOrDefaultAsync(s => s.Mobile == dto.MobileNumber && !s.IsDeleted);

            if (linkedStaff == null)
                throw new ValidationException("Staff record not found. Transport attendant must be linked to an existing active Staff member.",
                    new Dictionary<string, string[]> { ["staffId"] = new[] { "Valid existing Staff record is required." } });

            int? staffCollegeId = null;
            if (linkedStaff.CampusId.HasValue)
            {
                staffCollegeId = await _context.Campuses.AsNoTracking()
                    .Where(c => c.CampusId == linkedStaff.CampusId.Value)
                    .Select(c => (int?)c.CollegeId)
                    .FirstOrDefaultAsync();
            }

            var callerCollegeId = CampusContextResolver.ResolveCollegeId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);
            if (callerCollegeId.HasValue && callerCollegeId.Value > 0 && staffCollegeId.HasValue && staffCollegeId.Value != callerCollegeId.Value)
            {
                throw new ForbiddenException("Access denied: Staff member belongs to another college.");
            }

            var errors = new FieldValidationBuilder();

            if (linkedStaff.IsDeleted || string.Equals(linkedStaff.Status, "Inactive", StringComparison.OrdinalIgnoreCase))
                errors.Add("staffId", "Staff record is inactive or deleted.");

            if (!string.Equals(linkedStaff.StaffType, "Non-Teaching", StringComparison.OrdinalIgnoreCase) && linkedStaff.StaffType != "2")
                errors.Add("staffId", "Teaching staff cannot be assigned as transport attendant. StaffType must be Non-Teaching.");

            if (linkedStaff.IsDriver)
                errors.Add("staffId", $"Staff member '{linkedStaff.EmployeeId}' is assigned as a Driver and cannot be assigned as Attendant.");

            bool isAttendantRole =
                !string.IsNullOrWhiteSpace(linkedStaff.Designation) &&
                (linkedStaff.Designation.Contains("Attendant", StringComparison.OrdinalIgnoreCase) ||
                 linkedStaff.Designation.Contains("Attender", StringComparison.OrdinalIgnoreCase));

            if (!isAttendantRole)
                errors.Add("staffId", $"Staff member '{linkedStaff.EmployeeId}' is not an Attendant. Staff designation/role must indicate Attendant or Attender.");

            var effectiveMobile = !string.IsNullOrWhiteSpace(dto.MobileNumber) && dto.MobileNumber != "0000000000"
                ? dto.MobileNumber
                : TransportValidationHelper.NormalizeMobile(linkedStaff.Mobile);

            if (string.IsNullOrWhiteSpace(effectiveMobile) || !TransportValidationHelper.IsValidIndianMobile(effectiveMobile))
                errors.Add("mobileNumber", "Mobile number must be a valid 10-digit Indian mobile number starting with 6-9.");

            if (!string.IsNullOrWhiteSpace(dto.AlternateMobileNumber))
            {
                if (!TransportValidationHelper.IsValidIndianMobile(dto.AlternateMobileNumber))
                    errors.Add("alternateMobileNumber", "Alternate mobile number must be a valid 10-digit Indian mobile number starting with 6-9.");
                else if (dto.AlternateMobileNumber == effectiveMobile)
                    errors.Add("alternateMobileNumber", "Alternate mobile number cannot be the same as primary mobile number.");
            }

            if (!string.IsNullOrWhiteSpace(dto.EmergencyContactNumber) && !TransportValidationHelper.IsValidIndianMobile(dto.EmergencyContactNumber))
                errors.Add("emergencyContactNumber", "Emergency contact number must be a valid 10-digit Indian mobile number starting with 6-9.");

            if (!string.IsNullOrWhiteSpace(dto.Gender) &&
                !dto.Gender.Equals("Male", StringComparison.OrdinalIgnoreCase) &&
                !dto.Gender.Equals("Female", StringComparison.OrdinalIgnoreCase) &&
                !dto.Gender.Equals("Other", StringComparison.OrdinalIgnoreCase))
            {
                errors.Add("gender", "Gender must be Male, Female, or Other.");
            }

            if (dto.AssignedVehicleId.HasValue && dto.AssignedVehicleId.Value > 0)
            {
                var vehicleValid = await _context.TransportVehicles.AsNoTracking()
                    .AnyAsync(v => v.VehicleId == dto.AssignedVehicleId.Value
                                && !v.IsDeleted
                                && v.Status
                                && (!staffCollegeId.HasValue || v.CollegeId == staffCollegeId.Value)
                                && (!linkedStaff.CampusId.HasValue || !v.CampusId.HasValue || v.CampusId == linkedStaff.CampusId.Value));
                if (!vehicleValid)
                    errors.Add("assignedVehicleId", $"Assigned vehicle {dto.AssignedVehicleId.Value} does not exist, is inactive, or belongs to a different college/campus.");
            }

            errors.ThrowIfInvalid();

            if (await _context.TransportAttendants.AnyAsync(a => !a.IsDeleted && a.Status && (a.StaffId == linkedStaff.Id || a.EmployeeId == linkedStaff.EmployeeId)))
            {
                throw new ConflictException($"Staff member '{linkedStaff.EmployeeId}' is already registered as an active transport attendant.",
                    new Dictionary<string, string[]> { ["staffId"] = new[] { $"Staff '{linkedStaff.EmployeeId}' is already an active attendant." } });
            }

            // Preserve or standardize staff metadata safely
            linkedStaff.StaffType = "Non-Teaching";
            if (string.IsNullOrWhiteSpace(linkedStaff.Designation))
                linkedStaff.Designation = "Attendant";
            linkedStaff.DepartmentId = 79;
            linkedStaff.Department = "Transport";
            linkedStaff.Status = dto.Status ? "Active" : "Inactive";
            linkedStaff.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            dto.StaffId = linkedStaff.Id;
            dto.EmployeeId = linkedStaff.EmployeeId;
            dto.AttendantName = $"{linkedStaff.FirstName} {linkedStaff.LastName}".Trim();
            dto.MobileNumber = effectiveMobile;
            if (string.IsNullOrWhiteSpace(dto.Gender))
                dto.Gender = linkedStaff.Gender;

            var attendantId = await _repository.CreateAsync(dto, userId);

            var ta = await _context.TransportAttendants.FirstOrDefaultAsync(a => a.AttendantId == attendantId);
            if (ta != null && (!ta.StaffId.HasValue || ta.StaffId.Value <= 0))
            {
                ta.StaffId = linkedStaff.Id;
                await _context.SaveChangesAsync();
            }

            return attendantId;
        }

        public async Task<bool> UpdateAsync(long attendantId, UpdateTransportAttendantDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            var ta = await _context.TransportAttendants.FirstOrDefaultAsync(a => a.AttendantId == attendantId && !a.IsDeleted);
            if (ta == null) return false;

            Staff? linkedStaff = null;
            int? taCampusId = null;
            int? taCollegeId = null;
            if (ta.StaffId.HasValue && ta.StaffId.Value > 0)
            {
                linkedStaff = await _context.Staffs.FirstOrDefaultAsync(s => s.Id == ta.StaffId.Value && !s.IsDeleted);
                if (linkedStaff != null)
                {
                    taCampusId = linkedStaff.CampusId;
                    if (linkedStaff.CampusId.HasValue)
                    {
                        taCollegeId = await _context.Campuses.AsNoTracking()
                            .Where(c => c.CampusId == linkedStaff.CampusId.Value)
                            .Select(c => (int?)c.CollegeId)
                            .FirstOrDefaultAsync();
                    }
                }
            }

            var callerCollegeId = CampusContextResolver.ResolveCollegeId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);
            if (callerCollegeId.HasValue && callerCollegeId.Value > 0 && taCollegeId.HasValue && taCollegeId.Value != callerCollegeId.Value)
                throw new ForbiddenException("Access denied: Attendant belongs to another college.");

            dto.AttendantName = TransportValidationHelper.TrimOrNull(dto.AttendantName) ?? ta.AttendantName;
            dto.EmployeeId = TransportValidationHelper.TrimOrNull(dto.EmployeeId) ?? ta.EmployeeId;
            dto.MobileNumber = TransportValidationHelper.NormalizeMobile(dto.MobileNumber) ?? ta.MobileNumber;
            dto.AlternateMobileNumber = TransportValidationHelper.NormalizeMobile(dto.AlternateMobileNumber);
            dto.EmergencyContactName = TransportValidationHelper.TrimOrNull(dto.EmergencyContactName);
            dto.EmergencyContactNumber = TransportValidationHelper.NormalizeMobile(dto.EmergencyContactNumber);
            dto.Gender = TransportValidationHelper.TrimOrNull(dto.Gender) ?? ta.Gender;
            dto.BranchName = TransportValidationHelper.TrimOrNull(dto.BranchName);
            dto.Address = TransportValidationHelper.TrimOrNull(dto.Address);
            dto.BloodGroup = TransportValidationHelper.NormalizeUpperOrNull(dto.BloodGroup);
            if (!dto.StaffId.HasValue || dto.StaffId.Value <= 0) dto.StaffId = ta.StaffId;

            var errors = new FieldValidationBuilder();

            errors.Required("attendantName", dto.AttendantName, "Attendant name is required.")
                  .MaxLength("attendantName", dto.AttendantName, 100, "Attendant name cannot exceed 100 characters.");

            if (string.IsNullOrWhiteSpace(dto.MobileNumber) || !TransportValidationHelper.IsValidIndianMobile(dto.MobileNumber))
                errors.Add("mobileNumber", "Mobile number must be a valid 10-digit Indian mobile number starting with 6-9.");

            if (!string.IsNullOrWhiteSpace(dto.AlternateMobileNumber))
            {
                if (!TransportValidationHelper.IsValidIndianMobile(dto.AlternateMobileNumber))
                    errors.Add("alternateMobileNumber", "Alternate mobile number must be a valid 10-digit Indian mobile number starting with 6-9.");
                else if (dto.AlternateMobileNumber == dto.MobileNumber)
                    errors.Add("alternateMobileNumber", "Alternate mobile number cannot be the same as primary mobile number.");
            }

            if (!string.IsNullOrWhiteSpace(dto.EmergencyContactNumber) && !TransportValidationHelper.IsValidIndianMobile(dto.EmergencyContactNumber))
                errors.Add("emergencyContactNumber", "Emergency contact number must be a valid 10-digit Indian mobile number starting with 6-9.");

            if (dto.AssignedVehicleId.HasValue && dto.AssignedVehicleId.Value > 0)
            {
                var vehicleValid = await _context.TransportVehicles.AsNoTracking()
                    .AnyAsync(v => v.VehicleId == dto.AssignedVehicleId.Value
                                && !v.IsDeleted
                                && v.Status
                                && (!taCollegeId.HasValue || v.CollegeId == taCollegeId.Value)
                                && (!taCampusId.HasValue || !v.CampusId.HasValue || v.CampusId == taCampusId.Value));
                if (!vehicleValid)
                    errors.Add("assignedVehicleId", $"Assigned vehicle {dto.AssignedVehicleId.Value} does not exist, is inactive, or belongs to a different college/campus.");
            }

            if (ta.StaffId.HasValue && ta.StaffId.Value > 0)
            {
                if (linkedStaff == null && dto.Status)
                    errors.Add("staffId", "Linked staff record is missing or deleted.");
                else if (linkedStaff != null && dto.Status && string.Equals(linkedStaff.Status, "Inactive", StringComparison.OrdinalIgnoreCase))
                    errors.Add("status", "Cannot activate attendant while linked staff record is inactive.");
            }

            errors.ThrowIfInvalid();

            if (ta.Status && !dto.Status)
            {
                var blocker = await _repository.GetDeleteOrDeactivateBlockerAsync(attendantId, ta.StaffId, isDelete: false);
                if (!string.IsNullOrEmpty(blocker))
                    throw new ConflictException(blocker);
            }

            var updated = await _repository.UpdateAsync(attendantId, dto, userId);

            if (updated)
            {
                if (dto.AssignedVehicleId.HasValue) ta.AssignedVehicleId = dto.AssignedVehicleId.Value;
                ta.Status = dto.Status;
                ta.UpdatedAt = DateTime.UtcNow;
                if (userId.HasValue) ta.UpdatedBy = userId;

                if (linkedStaff != null)
                {
                    linkedStaff.Status = dto.Status ? "Active" : "Inactive";
                    linkedStaff.UpdatedAt = DateTime.UtcNow;
                }

                await _context.SaveChangesAsync();
            }

            return updated;
        }

        public async Task<bool> DeleteAsync(long attendantId, long? userId)
        {
            if (attendantId <= 0)
            {
                throw new ValidationException("Invalid attendant ID.", new Dictionary<string, string[]>
                {
                    ["attendantId"] = new[] { "AttendantId must be greater than zero." }
                });
            }

            var ta = await _context.TransportAttendants.AsNoTracking()
                .FirstOrDefaultAsync(a => a.AttendantId == attendantId && !a.IsDeleted);
            if (ta == null)
                return false;

            var blocker = await _repository.GetDeleteOrDeactivateBlockerAsync(attendantId, ta.StaffId, isDelete: true);
            if (!string.IsNullOrEmpty(blocker))
                throw new ConflictException(blocker);

            return await _repository.DeleteAsync(attendantId, userId);
        }

        public async Task<IEnumerable<TransportAttendantLookupDto>> GetLookupAsync()
        {
            return await _repository.GetLookupAsync();
        }

        public async Task<TransportAttendantDto?> GetByIdOrNameAsync(string attendantIdOrName)
        {
            return await _repository.GetByIdOrNameAsync(attendantIdOrName);
        }
    }
}
