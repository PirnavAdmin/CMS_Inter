using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using CollegeManagement.API.Common;
using CollegeManagement.API.Data;
using CollegeManagement.API.Dtos.Transport.Driver;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Services.Implementations
{
    public class TransportDriverService : ITransportDriverService
    {
        private readonly ITransportDriverRepository _repository;
        private readonly AppDbContext? _context;
        private readonly IHttpContextAccessor? _httpContextAccessor;

        public TransportDriverService(
            ITransportDriverRepository repository,
            AppDbContext? context = null,
            IHttpContextAccessor? httpContextAccessor = null)
        {
            _repository = repository;
            _context = context;
            _httpContextAccessor = httpContextAccessor;
        }

        public async Task<PagedResult<TransportDriverDto>> GetAllAsync(TransportDriverFilterDto filter)
        {
            TransportValidationHelper.ValidateFilterPagination(filter.PageNumber, filter.PageSize);
            return await _repository.GetAllAsync(filter);
        }

        public async Task<TransportDriverDto?> GetByIdAsync(long driverId)
        {
            if (driverId <= 0)
            {
                throw new ValidationException("Invalid driver ID.", new Dictionary<string, string[]>
                {
                    ["driverId"] = new[] { "DriverId must be greater than zero." }
                });
            }

            var driver = await _repository.GetByIdAsync(driverId);
            if (driver == null)
            {
                driver = await _repository.GetByIdOrNumberAsync(driverId.ToString());
            }
            return driver;
        }

        public Task<long> CreateAsync(CreateTransportDriverDto dto, long? userId)
        {
            throw new ValidationException("Independent driver creation in the Transport module has been decommissioned. Drivers are created and maintained solely through the Staff module (Non-Teaching Staff with Role: Driver).");
        }

        public async Task<bool> UpdateAsync(long driverId, UpdateTransportDriverDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            var existing = await GetByIdAsync(driverId);
            if (existing == null)
                return false;

            var errors = new FieldValidationBuilder();

            dto.DriverName = TransportValidationHelper.TrimOrNull(dto.DriverName);
            dto.EmployeeId = TransportValidationHelper.TrimOrNull(dto.EmployeeId);
            dto.LicenseNumber = TransportValidationHelper.NormalizeUpperOrNull(dto.LicenseNumber);
            dto.MobileNumber = TransportValidationHelper.NormalizeMobile(dto.MobileNumber);
            dto.AlternateMobileNumber = TransportValidationHelper.NormalizeMobile(dto.AlternateMobileNumber);
            dto.Email = TransportValidationHelper.TrimOrNull(dto.Email);
            dto.Address = TransportValidationHelper.TrimOrNull(dto.Address);
            dto.BloodGroup = TransportValidationHelper.NormalizeUpperOrNull(dto.BloodGroup);
            dto.EmergencyContactName = TransportValidationHelper.TrimOrNull(dto.EmergencyContactName);
            dto.EmergencyContactNumber = TransportValidationHelper.NormalizeMobile(dto.EmergencyContactNumber);

            var effectiveLicense = !string.IsNullOrWhiteSpace(dto.LicenseNumber)
                ? dto.LicenseNumber!
                : TransportValidationHelper.NormalizeUpper(existing.LicenseNumber);
            dto.LicenseNumber = effectiveLicense;

            if (string.IsNullOrWhiteSpace(effectiveLicense))
            {
                errors.Add("licenseNumber", "Driving license number is required.");
            }
            else if (effectiveLicense.Length > 50)
            {
                errors.Add("licenseNumber", "Driving license number cannot exceed 50 characters.");
            }
            else if (!TransportValidationHelper.IsValidDrivingLicense(effectiveLicense))
            {
                errors.Add("licenseNumber", "Invalid Indian driving license format (e.g., TS0920180012345 or AP-07-2022-0099).");
            }

            if (dto.LicenseExpiryDate.HasValue)
            {
                if (!TransportValidationHelper.IsValidCalendarDate(dto.LicenseExpiryDate))
                {
                    errors.Add("licenseExpiryDate", "License expiry date must be a valid calendar date between 1990 and 2100.");
                }
                else if (dto.Status && dto.LicenseExpiryDate.Value.Date < TransportValidationHelper.GetIstToday())
                {
                    errors.Add("licenseExpiryDate", "Cannot keep an active driver with an expired driving license.");
                }
            }

            if (!string.IsNullOrWhiteSpace(dto.MobileNumber) && !TransportValidationHelper.IsValidIndianMobile(dto.MobileNumber))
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

            if (!string.IsNullOrWhiteSpace(dto.Email) && !TransportValidationHelper.IsValidEmail(dto.Email))
                errors.Add("email", "Invalid email address format.");

            if (dto.ExperienceYears.HasValue && (dto.ExperienceYears.Value < 0 || dto.ExperienceYears.Value > 60))
                errors.Add("experienceYears", "Experience years must be between 0 and 60.");

            int? staffCollegeId = null;
            int? staffCampusId = null;
            long? targetStaffId = existing.StaffId ?? (dto.StaffId.HasValue && dto.StaffId.Value > 0 ? dto.StaffId.Value : null);

            if (_context != null && targetStaffId.HasValue && targetStaffId.Value > 0)
            {
                var staff = await _context.Staffs.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.Id == targetStaffId.Value && !s.IsDeleted);
                if (staff == null)
                {
                    errors.Add("staffId", $"Linked staff record ({targetStaffId.Value}) does not exist or is deleted.");
                }
                else
                {
                    staffCampusId = staff.CampusId;
                    if (staff.CampusId.HasValue)
                    {
                        staffCollegeId = await _context.Campuses.AsNoTracking()
                            .Where(c => c.CampusId == staff.CampusId.Value)
                            .Select(c => (int?)c.CollegeId)
                            .FirstOrDefaultAsync();
                    }

                    var callerCollegeId = CampusContextResolver.ResolveCollegeId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);
                    if (callerCollegeId.HasValue && callerCollegeId.Value > 0 && staffCollegeId.HasValue && staffCollegeId.Value != callerCollegeId.Value)
                        throw new ForbiddenException("Access denied: Driver belongs to another college.");

                    if (dto.Status && string.Equals(staff.Status, "Inactive", StringComparison.OrdinalIgnoreCase))
                        errors.Add("status", "Cannot activate transport driver while the linked staff record is inactive.");

                    if (!string.Equals(staff.StaffType, "Non-Teaching", StringComparison.OrdinalIgnoreCase) && staff.StaffType != "2")
                        errors.Add("staffId", "Driver staff type must be Non-Teaching.");

                    bool looksLikeDriver = staff.IsDriver
                        || (!string.IsNullOrWhiteSpace(staff.Designation) && staff.Designation.Contains("Driver", StringComparison.OrdinalIgnoreCase));
                    if (!looksLikeDriver)
                        errors.Add("staffId", "Linked staff member must have a Driver designation/role.");
                }
            }

            if (dto.AssignedVehicleId.HasValue && dto.AssignedVehicleId.Value > 0)
            {
                if (!await _repository.IsActiveVehicleInTenantAsync(dto.AssignedVehicleId.Value, staffCollegeId, staffCampusId))
                    errors.Add("assignedVehicleId", $"Assigned vehicle {dto.AssignedVehicleId.Value} does not exist, is inactive, or belongs to a different college/campus.");
            }

            errors.ThrowIfInvalid();

            if (await _repository.IsLicenseNumberDuplicateAsync(effectiveLicense, staffCollegeId, existing.DriverId, targetStaffId))
            {
                throw new ConflictException(
                    $"Driving license number '{effectiveLicense}' is already assigned to another driver.",
                    new Dictionary<string, string[]> { ["licenseNumber"] = new[] { $"Driving license number '{effectiveLicense}' is already assigned to another driver." } });
            }

            if (string.Equals(existing.Status, "Active", StringComparison.OrdinalIgnoreCase) && !dto.Status)
            {
                var blocker = await _repository.GetDeleteOrDeactivateBlockerAsync(existing.DriverId, targetStaffId, isDelete: false);
                if (!string.IsNullOrEmpty(blocker))
                    throw new ConflictException(blocker);
            }

            return await _repository.UpdateAsync(existing.DriverId, dto, userId);
        }

        public async Task<bool> DeleteAsync(long driverId, long? userId)
        {
            if (driverId <= 0)
            {
                throw new ValidationException("Invalid driver ID.", new Dictionary<string, string[]>
                {
                    ["driverId"] = new[] { "DriverId must be greater than zero." }
                });
            }

            var existing = await GetByIdAsync(driverId);
            if (existing == null)
                return false;

            var blocker = await _repository.GetDeleteOrDeactivateBlockerAsync(existing.DriverId, existing.StaffId, isDelete: true);
            if (!string.IsNullOrEmpty(blocker))
                throw new ConflictException(blocker);

            return await _repository.DeleteAsync(existing.DriverId, userId);
        }

        public async Task<IEnumerable<TransportDriverLookupDto>> GetLookupAsync()
        {
            return await _repository.GetLookupAsync();
        }

        public async Task<TransportDriverDto?> GetByIdOrNumberAsync(string driverIdOrNumber)
        {
            var driver = await _repository.GetByIdOrNumberAsync(driverIdOrNumber);
            if (driver == null && long.TryParse(driverIdOrNumber.Trim(), out var numericId))
            {
                driver = await _repository.GetByIdAsync(numericId);
            }
            return driver;
        }

        public async Task<IEnumerable<DriverDocumentDto>> GetDocumentsAsync(long driverId)
        {
            return await _repository.GetDocumentsAsync(driverId);
        }

        public async Task<DriverDocumentDto> CreateDocumentAsync(long driverId, DriverDocumentDto dto)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            var existing = await GetByIdAsync(driverId);
            if (existing == null)
                throw new NotFoundException($"Driver with ID {driverId} not found.");

            dto.DocumentCategory = TransportValidationHelper.TrimOrEmpty(dto.DocumentCategory);
            dto.DocumentNumber = TransportValidationHelper.NormalizeUpper(dto.DocumentNumber);
            dto.BadgeNumber = TransportValidationHelper.NormalizeUpper(dto.BadgeNumber);
            dto.Status = TransportValidationHelper.TrimOrEmpty(dto.Status);
            if (string.IsNullOrEmpty(dto.Status)) dto.Status = "Verified";
            dto.FileName = TransportValidationHelper.TrimOrEmpty(dto.FileName);

            var errors = new FieldValidationBuilder();
            errors.Required("documentCategory", dto.DocumentCategory, "Document category is required.")
                  .MaxLength("documentCategory", dto.DocumentCategory, 100, "Document category cannot exceed 100 characters.")
                  .Required("documentNumber", dto.DocumentNumber, "Document number is required.")
                  .MaxLength("documentNumber", dto.DocumentNumber, 100, "Document number cannot exceed 100 characters.")
                  .MaxLength("badgeNumber", dto.BadgeNumber, 100, "Badge number cannot exceed 100 characters.")
                  .MaxLength("fileName", dto.FileName, 255, "File name cannot exceed 255 characters.");

            if (dto.DocumentCategory.Contains("Licence", StringComparison.OrdinalIgnoreCase) ||
                dto.DocumentCategory.Contains("License", StringComparison.OrdinalIgnoreCase))
            {
                if (!string.IsNullOrWhiteSpace(dto.DocumentNumber) && !TransportValidationHelper.IsValidDrivingLicense(dto.DocumentNumber))
                    errors.Add("documentNumber", "Invalid driving license document number format.");
            }

            DateTime? parsedIssue = null;
            DateTime? parsedExpiry = null;

            if (string.IsNullOrWhiteSpace(dto.IssueDate))
            {
                errors.Add("issueDate", "Issue date is required.");
            }
            else if (!DateTime.TryParse(dto.IssueDate, out var iDt) || !TransportValidationHelper.IsValidCalendarDate(iDt))
            {
                errors.Add("issueDate", "Issue date must be a valid calendar date.");
            }
            else
            {
                parsedIssue = iDt.Date;
                dto.IssueDate = iDt.ToString("yyyy-MM-dd");
            }

            if (string.IsNullOrWhiteSpace(dto.ExpiryDate))
            {
                errors.Add("expiryDate", "Expiry date is required.");
            }
            else if (!DateTime.TryParse(dto.ExpiryDate, out var eDt) || !TransportValidationHelper.IsValidCalendarDate(eDt))
            {
                errors.Add("expiryDate", "Expiry date must be a valid calendar date.");
            }
            else
            {
                parsedExpiry = eDt.Date;
                dto.ExpiryDate = eDt.ToString("yyyy-MM-dd");
            }

            if (parsedIssue.HasValue && parsedExpiry.HasValue && parsedExpiry.Value < parsedIssue.Value)
            {
                errors.Add("expiryDate", "Expiry date cannot be earlier than the issue date.");
            }

            errors.ThrowIfInvalid();

            return await _repository.CreateDocumentAsync(existing.DriverId, dto);
        }

        public async Task<bool> DeleteDocumentAsync(long documentId, long driverId)
        {
            if (documentId <= 0 || driverId <= 0)
            {
                throw new ValidationException("Invalid document or driver ID.", new Dictionary<string, string[]>
                {
                    ["documentId"] = new[] { "DocumentId and DriverId must be greater than zero." }
                });
            }

            return await _repository.DeleteDocumentAsync(documentId, driverId);
        }
    }
}
