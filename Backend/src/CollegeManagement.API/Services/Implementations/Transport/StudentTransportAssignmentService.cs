using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading.Tasks;
using CollegeManagement.API.Common;
using CollegeManagement.API.Data;
using CollegeManagement.API.Dtos.Transport.StudentTransportAssignment;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Dapper;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using StudentEntity = CollegeManagement.API.Models.Student;

namespace CollegeManagement.API.Services.Implementations
{
    public class StudentTransportAssignmentService : IStudentTransportAssignmentService
    {
        private readonly IStudentTransportAssignmentRepository _repository;
        private readonly AppDbContext _context;
        private readonly IHttpContextAccessor? _httpContextAccessor;

        public StudentTransportAssignmentService(
            IStudentTransportAssignmentRepository repository,
            AppDbContext context,
            IHttpContextAccessor? httpContextAccessor = null)
        {
            _repository = repository;
            _context = context;
            _httpContextAccessor = httpContextAccessor;
        }

        private async Task<List<int>?> GetTenantCampusIdsAsync(int? collegeOverride = null)
        {
            int? collegeId = (collegeOverride > 0)
                ? collegeOverride
                : CampusContextResolver.ResolveCollegeId(_httpContextAccessor?.HttpContext?.User, _httpContextAccessor?.HttpContext?.Request);
            if (!collegeId.HasValue || collegeId.Value <= 0) return null;
            return await _context.Campuses.AsNoTracking()
                .Where(c => c.CollegeId == collegeId.Value)
                .Select(c => c.CampusId)
                .ToListAsync();
        }

        public async Task<PagedResult<StudentTransportAssignmentDto>> GetAllAsync(StudentTransportAssignmentFilterDto filter)
        {
            TransportValidationHelper.ValidateFilterPagination(filter.PageNumber, filter.PageSize);
            return await _repository.GetAllAsync(filter);
        }

        public async Task<StudentTransportAssignmentDto?> GetByIdAsync(long studentTransportAssignmentId)
        {
            if (studentTransportAssignmentId <= 0)
            {
                throw new ValidationException("Invalid assignment ID.", new Dictionary<string, string[]>
                {
                    ["assignmentId"] = new[] { "AssignmentId must be greater than zero." }
                });
            }

            return await _repository.GetByIdAsync(studentTransportAssignmentId);
        }

        public async Task<long> CreateAsync(CreateStudentTransportAssignmentDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            NormalizeDto(dto);

            var errors = new FieldValidationBuilder();

            if (string.IsNullOrWhiteSpace(dto.AdmissionNo) && (!dto.StudentId.HasValue || dto.StudentId.Value <= 0))
                errors.Add("admissionNo", "Student admission number or StudentId is required.");

            if (dto.RouteId <= 0)
                errors.Add("routeId", "RouteId is required and must be greater than zero.");

            if (!TransportValidationHelper.TryNormalizeStudentTransportType(
                    string.IsNullOrWhiteSpace(dto.TransportType) ? "Both" : dto.TransportType, out var normalizedType))
            {
                errors.Add("transportType", "TransportType must be one of: Pickup, Drop, Both, OneWay, TwoWay.");
            }
            else
            {
                dto.TransportType = normalizedType;
            }

            if (dto.EffectiveFrom == default || !TransportValidationHelper.IsValidCalendarDate(dto.EffectiveFrom))
                errors.Add("effectiveFrom", "EffectiveFrom must be a valid calendar date.");

            if (dto.EffectiveTo.HasValue)
            {
                if (!TransportValidationHelper.IsValidCalendarDate(dto.EffectiveTo))
                    errors.Add("effectiveTo", "EffectiveTo must be a valid calendar date.");
                else if (dto.EffectiveFrom != default && dto.EffectiveTo.Value.Date < dto.EffectiveFrom.Date)
                    errors.Add("effectiveTo", "Effective To date cannot be earlier than Effective From date.");
            }

            if (dto.MonthlyFee.HasValue)
            {
                if (dto.MonthlyFee.Value < 0)
                    errors.Add("monthlyFee", "Monthly transport fee cannot be negative.");
                else if (!TransportValidationHelper.HasMaxDecimalPlaces(dto.MonthlyFee.Value, 2))
                    errors.Add("monthlyFee", "Monthly transport fee cannot have more than 2 decimal places.");
            }

            errors.ThrowIfInvalid();

            var tenantCampusIds = await GetTenantCampusIdsAsync(dto.CollegeId);

            // Resolve active student (prefer explicit StudentId when provided; scope AdmissionNo to tenant/campus)
            var trimmedAdm = dto.AdmissionNo.Trim();
            var studentQuery = _context.Students.AsNoTracking().Where(s => s.IsActive);
            if (dto.StudentId.HasValue && dto.StudentId.Value > 0)
            {
                studentQuery = studentQuery.Where(s => s.StudentId == dto.StudentId.Value);
            }
            else if (!string.IsNullOrWhiteSpace(trimmedAdm))
            {
                studentQuery = studentQuery.Where(s => s.AdmissionNo == trimmedAdm);
                if (dto.CampusId.HasValue && dto.CampusId.Value > 0)
                    studentQuery = studentQuery.Where(s => s.CampusId == dto.CampusId.Value);
                else if (tenantCampusIds != null && tenantCampusIds.Count > 0)
                    studentQuery = studentQuery.Where(s => s.CampusId.HasValue && tenantCampusIds.Contains(s.CampusId.Value));
            }

            var student = await studentQuery.FirstOrDefaultAsync();
            if (student == null && !string.IsNullOrWhiteSpace(trimmedAdm) && (!dto.StudentId.HasValue || dto.StudentId.Value <= 0))
            {
                // Fallback if student has AdmissionNo without campus match filter above (let tenant check below decide 403 vs 400)
                student = await _context.Students.AsNoTracking()
                    .Where(s => s.IsActive && s.AdmissionNo == trimmedAdm)
                    .OrderByDescending(s => s.StudentId)
                    .FirstOrDefaultAsync();
            }

            if (student == null)
            {
                throw new ValidationException(
                    $"Active student '{(!string.IsNullOrWhiteSpace(trimmedAdm) ? trimmedAdm : dto.StudentId?.ToString())}' was not found.",
                    new Dictionary<string, string[]> { ["admissionNo"] = new[] { "Student was not found or is inactive." } });
            }

            if (!string.IsNullOrWhiteSpace(trimmedAdm) &&
                !string.Equals(student.AdmissionNo, trimmedAdm, StringComparison.OrdinalIgnoreCase))
            {
                throw new ValidationException(
                    $"Admission number '{trimmedAdm}' does not match Student ID {student.StudentId}.",
                    new Dictionary<string, string[]> { ["admissionNo"] = new[] { "Admission number does not match the selected student." } });
            }

            if (tenantCampusIds != null && (!student.CampusId.HasValue || !tenantCampusIds.Contains(student.CampusId.Value)))
            {
                throw new ForbiddenException("Access denied: Student belongs to another college.");
            }

            if (student.HostelId.HasValue && student.HostelId.Value > 0 ||
                string.Equals(student.StudentType, "Residential", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(student.StudentType, "Hosteller", StringComparison.OrdinalIgnoreCase))
            {
                throw new ValidationException(
                    "Residential/hostel students cannot be assigned to day-scholar bus transport.",
                    new Dictionary<string, string[]> { ["admissionNo"] = new[] { "Residential/hostel students are not eligible for bus transport." } });
            }

            dto.AdmissionNo = student.AdmissionNo;
            dto.StudentId = student.StudentId;
            if (!dto.CampusId.HasValue || dto.CampusId.Value <= 0) dto.CampusId = student.CampusId;

            var resolved = await ValidateReferencesAndFareAsync(
                student,
                tenantCampusIds,
                dto.RouteId,
                dto.PickupPointId,
                dto.PickupPointName,
                pId => dto.PickupPointId = pId,
                dto.VehicleAssignmentId,
                dto.VehicleId,
                vaId => dto.VehicleAssignmentId = vaId,
                dto.EffectiveFrom,
                dto.EffectiveTo,
                dto.MonthlyFee,
                isActiveAssignment: dto.Status);

            long createdId;
            await using var tx = await _context.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
            try
            {
                await EnforceLockCapacityAndNoOverlapAsync(
                    student.StudentId,
                    dto.AdmissionNo,
                    dto.CampusId,
                    resolved.VehicleId,
                    resolved.VehicleNumber,
                    resolved.VehicleCapacity,
                    dto.VehicleAssignmentId,
                    dto.EffectiveFrom,
                    dto.EffectiveTo,
                    isActiveAssignment: dto.Status,
                    excludeAssignmentId: null,
                    deactivatePriorOnCreate: true,
                    userId: userId);

                createdId = await _repository.CreateAsync(dto, userId);
                await tx.CommitAsync();
            }
            catch
            {
                await tx.RollbackAsync();
                throw;
            }

            return createdId;
        }

        public async Task<bool> UpdateAsync(long studentTransportAssignmentId, UpdateStudentTransportAssignmentDto dto, long? userId)
        {
            if (dto == null)
                throw new ValidationException("Request body is required.");

            if (studentTransportAssignmentId <= 0)
                return false;

            var existing = await _repository.GetByIdAsync(studentTransportAssignmentId);
            if (existing == null)
                return false;

            NormalizeDto(dto);

            if (dto.RouteId <= 0) dto.RouteId = existing.RouteId;
            if (string.IsNullOrWhiteSpace(dto.AdmissionNo)) dto.AdmissionNo = existing.AdmissionNo;
            if (dto.EffectiveFrom == default) dto.EffectiveFrom = existing.EffectiveFrom;

            if (string.IsNullOrWhiteSpace(dto.TransportType))
                dto.TransportType = !string.IsNullOrWhiteSpace(existing.TransportType) ? existing.TransportType : "Both";

            var errors = new FieldValidationBuilder();

            if (!TransportValidationHelper.TryNormalizeStudentTransportType(dto.TransportType, out var normalizedType))
                errors.Add("transportType", "TransportType must be one of: Pickup, Drop, Both, OneWay, TwoWay.");
            else
                dto.TransportType = normalizedType;

            if (!TransportValidationHelper.IsValidCalendarDate(dto.EffectiveFrom))
                errors.Add("effectiveFrom", "EffectiveFrom must be a valid calendar date.");

            if (dto.EffectiveTo.HasValue)
            {
                if (!TransportValidationHelper.IsValidCalendarDate(dto.EffectiveTo))
                    errors.Add("effectiveTo", "EffectiveTo must be a valid calendar date.");
                else if (dto.EffectiveTo.Value.Date < dto.EffectiveFrom.Date)
                    errors.Add("effectiveTo", "Effective To date cannot be earlier than Effective From date.");
            }

            if (dto.MonthlyFee.HasValue)
            {
                if (dto.MonthlyFee.Value < 0)
                    errors.Add("monthlyFee", "Monthly transport fee cannot be negative.");
                else if (!TransportValidationHelper.HasMaxDecimalPlaces(dto.MonthlyFee.Value, 2))
                    errors.Add("monthlyFee", "Monthly transport fee cannot have more than 2 decimal places.");
            }

            errors.ThrowIfInvalid();

            var tenantCampusIds = await GetTenantCampusIdsAsync(dto.CollegeId);
            var existingStudentQuery = _context.Students.AsNoTracking().Where(s => s.IsActive);
            if (existing.StudentId.HasValue && existing.StudentId.Value > 0)
                existingStudentQuery = existingStudentQuery.Where(s => s.StudentId == existing.StudentId.Value);
            else
                existingStudentQuery = existingStudentQuery.Where(s => s.AdmissionNo == dto.AdmissionNo.Trim() && (!existing.CampusId.HasValue || s.CampusId == existing.CampusId.Value));

            var student = await existingStudentQuery.FirstOrDefaultAsync();

            if (student == null)
            {
                throw new ValidationException(
                    $"Active student '{dto.AdmissionNo}' was not found.",
                    new Dictionary<string, string[]> { ["admissionNo"] = new[] { "Student was not found or is inactive." } });
            }

            if (tenantCampusIds != null && (!student.CampusId.HasValue || !tenantCampusIds.Contains(student.CampusId.Value)))
                throw new ForbiddenException("Access denied: Student belongs to another college.");

            if (dto.Status &&
                ((student.HostelId.HasValue && student.HostelId.Value > 0) ||
                 string.Equals(student.StudentType, "Residential", StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(student.StudentType, "Hosteller", StringComparison.OrdinalIgnoreCase)))
            {
                throw new ValidationException(
                    "Residential/hostel students cannot be assigned to day-scholar bus transport.",
                    new Dictionary<string, string[]> { ["admissionNo"] = new[] { "Residential/hostel students are not eligible for bus transport." } });
            }

            if (dto.PickupPointId <= 0 && string.IsNullOrWhiteSpace(dto.PickupPointName) && dto.RouteId == existing.RouteId && existing.PickupPointId > 0)
                dto.PickupPointId = existing.PickupPointId;

            if (dto.VehicleAssignmentId <= 0 && dto.VehicleId <= 0 && dto.RouteId == existing.RouteId && existing.VehicleAssignmentId > 0)
                dto.VehicleAssignmentId = existing.VehicleAssignmentId;

            var resolved = await ValidateReferencesAndFareAsync(
                student,
                tenantCampusIds,
                dto.RouteId,
                dto.PickupPointId,
                dto.PickupPointName,
                pId => dto.PickupPointId = pId,
                dto.VehicleAssignmentId,
                dto.VehicleId,
                vaId => dto.VehicleAssignmentId = vaId,
                dto.EffectiveFrom,
                dto.EffectiveTo,
                dto.MonthlyFee,
                isActiveAssignment: dto.Status);

            bool updated;
            await using var tx = await _context.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
            try
            {
                await EnforceLockCapacityAndNoOverlapAsync(
                    student.StudentId,
                    dto.AdmissionNo,
                    dto.CampusId ?? student.CampusId ?? existing.CampusId,
                    resolved.VehicleId,
                    resolved.VehicleNumber,
                    resolved.VehicleCapacity,
                    dto.VehicleAssignmentId,
                    dto.EffectiveFrom,
                    dto.EffectiveTo,
                    isActiveAssignment: dto.Status,
                    excludeAssignmentId: studentTransportAssignmentId,
                    deactivatePriorOnCreate: false,
                    userId: userId);

                updated = await _repository.UpdateAsync(studentTransportAssignmentId, dto, userId);
                await tx.CommitAsync();
            }
            catch
            {
                await tx.RollbackAsync();
                throw;
            }

            return updated;
        }

        public async Task<bool> DeleteAsync(long studentTransportAssignmentId, long? userId)
        {
            if (studentTransportAssignmentId <= 0)
            {
                throw new ValidationException("Invalid assignment ID.", new Dictionary<string, string[]>
                {
                    ["assignmentId"] = new[] { "AssignmentId must be greater than zero." }
                });
            }

            var existing = await _repository.GetByIdAsync(studentTransportAssignmentId);
            if (existing == null)
                return false;

            return await _repository.DeleteAsync(studentTransportAssignmentId, userId);
        }

        public async Task<IEnumerable<StudentTransportAssignmentLookupDto>> GetLookupAsync()
        {
            return await _repository.GetLookupAsync();
        }

        private sealed class ResolvedStudentAssignmentRefs
        {
            public long VehicleId { get; init; }
            public string VehicleNumber { get; init; } = string.Empty;
            public int VehicleCapacity { get; init; }
        }

        private async Task<ResolvedStudentAssignmentRefs> ValidateReferencesAndFareAsync(
            StudentEntity student,
            List<int>? tenantCampusIds,
            long routeId,
            long pickupPointId,
            string? pickupPointName,
            Action<long> setPickupPointId,
            long vehicleAssignmentId,
            long vehicleIdInput,
            Action<long> setVehicleAssignmentId,
            DateTime effectiveFrom,
            DateTime? effectiveTo,
            decimal? monthlyFee,
            bool isActiveAssignment)
        {
            var route = await _context.TransportRoutes.AsNoTracking()
                .FirstOrDefaultAsync(r => r.RouteId == routeId && !r.IsDeleted);
            if (route == null)
                throw new ValidationException($"Route ID {routeId} does not exist.", new Dictionary<string, string[]> { ["routeId"] = new[] { "Selected route does not exist." } });

            if (tenantCampusIds != null && route.CampusId.HasValue && !tenantCampusIds.Contains(route.CampusId.Value))
                throw new ForbiddenException("Access denied: Selected route belongs to another college.");

            if (isActiveAssignment && !route.Status)
                throw new ValidationException($"Route '{route.RouteName}' is inactive.", new Dictionary<string, string[]> { ["routeId"] = new[] { $"Route '{route.RouteName}' is inactive." } });

            if (student.CampusId.HasValue && student.CampusId.Value > 0 &&
                route.CampusId.HasValue && route.CampusId.Value > 0 &&
                student.CampusId.Value != route.CampusId.Value)
            {
                throw new ValidationException("Selected route belongs to a different campus than the student.",
                    new Dictionary<string, string[]> { ["routeId"] = new[] { "Route campus must match the student's campus." } });
            }

            // Resolve Pickup Point
            if (pickupPointId <= 0 && !string.IsNullOrWhiteSpace(pickupPointName))
            {
                var nameLower = pickupPointName.Trim().ToLower();
                var byName = await _context.PickupPoints.AsNoTracking()
                    .FirstOrDefaultAsync(p => p.RouteId == routeId && p.PickupPointName != null && p.PickupPointName.ToLower() == nameLower && !p.IsDeleted);
                if (byName != null)
                {
                    pickupPointId = byName.PickupPointId;
                    setPickupPointId(pickupPointId);
                }
            }

            if (pickupPointId <= 0)
                throw new ValidationException("Pickup point ID or valid pickup point name is required.", new Dictionary<string, string[]> { ["pickupPointId"] = new[] { "Pickup point is required." } });

            var pickupPoint = await _context.PickupPoints.AsNoTracking()
                .FirstOrDefaultAsync(p => p.PickupPointId == pickupPointId && !p.IsDeleted);
            if (pickupPoint == null)
                throw new ValidationException($"Pickup point ID {pickupPointId} does not exist.", new Dictionary<string, string[]> { ["pickupPointId"] = new[] { "Selected pickup point does not exist." } });

            if (pickupPoint.RouteId != routeId)
                throw new ValidationException($"Pickup point '{pickupPoint.PickupPointName}' does not belong to Route ID {routeId}.",
                    new Dictionary<string, string[]> { ["pickupPointId"] = new[] { "Selected pickup point does not belong to the selected route." } });

            if (isActiveAssignment && !pickupPoint.Status)
                throw new ValidationException($"Pickup point '{pickupPoint.PickupPointName}' is inactive.",
                    new Dictionary<string, string[]> { ["pickupPointId"] = new[] { "Selected pickup point is inactive." } });

            // Validate configured fare sanity
            if (monthlyFee.HasValue && monthlyFee.Value < 0)
                throw new ValidationException("Transport monthly fee cannot be negative.", new Dictionary<string, string[]> { ["monthlyFee"] = new[] { "Monthly fee cannot be negative." } });

            if (pickupPoint.MonthlyFee < 0 || route.NonAcBaseFare < 0 || route.AcBaseFare < 0)
                throw new ValidationException("Route or pickup point has an invalid negative fare configuration.");

            // Resolve VehicleAssignment
            Models.TransportVehicleAssignment? va = null;
            if (vehicleAssignmentId > 0)
            {
                va = await _context.TransportVehicleAssignments.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.AssignmentId == vehicleAssignmentId && !x.IsDeleted);
            }
            else if (vehicleIdInput > 0)
            {
                va = await _context.TransportVehicleAssignments.AsNoTracking()
                    .Where(x => x.RouteId == routeId && x.VehicleId == vehicleIdInput && !x.IsDeleted && (x.Status || x.IsActive))
                    .OrderByDescending(x => x.AssignmentId)
                    .FirstOrDefaultAsync();
                if (va != null)
                {
                    vehicleAssignmentId = va.AssignmentId;
                    setVehicleAssignmentId(va.AssignmentId);
                }
            }
            else
            {
                // Pick active assignment on the route if neither ID was specified (compatible with flows sending only route+pickup)
                va = await _context.TransportVehicleAssignments.AsNoTracking()
                    .Where(x => x.RouteId == routeId && !x.IsDeleted && (x.Status || x.IsActive))
                    .OrderByDescending(x => x.AssignmentId)
                    .FirstOrDefaultAsync();
                if (va != null)
                {
                    vehicleAssignmentId = va.AssignmentId;
                    setVehicleAssignmentId(va.AssignmentId);
                }
            }

            if (va == null)
            {
                if (vehicleAssignmentId > 0 || vehicleIdInput > 0)
                {
                    throw new ValidationException($"No valid vehicle assignment found for Route ID {routeId}.",
                        new Dictionary<string, string[]> { ["vehicleAssignmentId"] = new[] { "An active vehicle assignment on the selected route is required." } });
                }

                // Route + PickupPoint assignment without a bus yet (e.g. admission allocation or edit before bus assignment)
                return new ResolvedStudentAssignmentRefs
                {
                    VehicleId = 0,
                    VehicleNumber = string.Empty,
                    VehicleCapacity = 0
                };
            }

            if (va.RouteId != routeId)
                throw new ValidationException("Selected vehicle assignment does not serve the selected route.",
                    new Dictionary<string, string[]> { ["vehicleAssignmentId"] = new[] { "Vehicle assignment does not match the selected route." } });

            if (isActiveAssignment && (!va.Status || !va.IsActive))
                throw new ValidationException("Selected vehicle assignment is inactive.",
                    new Dictionary<string, string[]> { ["vehicleAssignmentId"] = new[] { "Selected vehicle assignment is inactive." } });

            if (isActiveAssignment && va.EffectiveTo.HasValue && effectiveFrom.Date > va.EffectiveTo.Value.Date)
                throw new ValidationException("Student assignment start date falls after the vehicle assignment's end date.",
                    new Dictionary<string, string[]> { ["effectiveFrom"] = new[] { "Student assignment dates fall outside the vehicle assignment's effective period." } });

            var vehicle = await _context.TransportVehicles.AsNoTracking()
                .FirstOrDefaultAsync(v => v.VehicleId == va.VehicleId && !v.IsDeleted);
            if (vehicle == null || (isActiveAssignment && !vehicle.Status))
                throw new ValidationException("Vehicle linked to the selected assignment does not exist or is inactive.",
                    new Dictionary<string, string[]> { ["vehicleAssignmentId"] = new[] { "Assigned vehicle is missing or inactive." } });

            if (isActiveAssignment)
            {
                var today = TransportValidationHelper.GetIstToday();
                var conn = _context.Database.GetDbConnection();
                var underMaintenance = await conn.ExecuteScalarAsync<int>(@"
                    SELECT COUNT(1)
                    FROM VehicleMaintenances
                    WHERE VehicleId = @VehicleId
                      AND IsDeleted = 0
                      AND Status = 'In Progress';", new { vehicle.VehicleId });
                if (underMaintenance > 0)
                    throw new ConflictException($"Vehicle '{vehicle.VehicleNumber}' is currently under maintenance and cannot receive student assignments.");

                if ((vehicle.InsuranceExpiry.HasValue && vehicle.InsuranceExpiry.Value.Date < today) ||
                    (vehicle.FitnessExpiry.HasValue && vehicle.FitnessExpiry.Value.Date < today) ||
                    (vehicle.PollutionExpiry.HasValue && vehicle.PollutionExpiry.Value.Date < today))
                {
                    throw new ValidationException($"Vehicle '{vehicle.VehicleNumber}' has expired mandatory certificate(s) and cannot accept student assignments.");
                }
            }

            return new ResolvedStudentAssignmentRefs
            {
                VehicleId = vehicle.VehicleId,
                VehicleNumber = vehicle.VehicleNumber ?? $"#{vehicle.VehicleId}",
                VehicleCapacity = vehicle.Capacity
            };
        }

        private async Task EnforceLockCapacityAndNoOverlapAsync(
            long studentId,
            string admissionNo,
            int? campusId,
            long vehicleId,
            string vehicleNumber,
            int vehicleCapacity,
            long vehicleAssignmentId,
            DateTime effectiveFrom,
            DateTime? effectiveTo,
            bool isActiveAssignment,
            long? excludeAssignmentId,
            bool deactivatePriorOnCreate,
            long? userId)
        {
            if (!isActiveAssignment)
                return;

            var conn = _context.Database.GetDbConnection();
            var dbTx = _context.Database.CurrentTransaction?.GetDbTransaction();

            // Pessimistic locks to prevent race conditions under concurrent API requests
            await conn.ExecuteScalarAsync<long?>(
                "SELECT StudentId FROM Students WHERE StudentId = @StudentId FOR UPDATE;",
                new { StudentId = studentId }, transaction: dbTx);

            if (vehicleId > 0 && vehicleAssignmentId > 0)
            {
                await conn.ExecuteScalarAsync<long?>(
                    "SELECT VehicleId FROM TransportVehicles WHERE VehicleId = @VehicleId FOR UPDATE;",
                    new { VehicleId = vehicleId }, transaction: dbTx);

                await conn.ExecuteScalarAsync<long?>(
                    "SELECT AssignmentId FROM TransportVehicleAssignments WHERE AssignmentId = @VaId FOR UPDATE;",
                    new { VaId = vehicleAssignmentId }, transaction: dbTx);
            }

            // Lock existing active student assignment rows within the transaction
            var newStart = effectiveFrom.Date;
            var newEnd = effectiveTo?.Date ?? DateTime.MaxValue.Date;

            var existingStudentRows = (await conn.QueryAsync<(long AssignmentId, DateTime EffectiveFrom, DateTime? EffectiveTo)>(@"
                SELECT StudentTransportAssignmentId AS AssignmentId, COALESCE(EffectiveFrom, StartDate, CreatedAt) AS EffectiveFrom, COALESCE(EffectiveTo, EndDate) AS EffectiveTo
                FROM StudentTransportAssignments
                WHERE (StudentId = @StudentId OR (AdmissionNo = @AdmissionNo AND (@CampusId IS NULL OR CampusId IS NULL OR CampusId = @CampusId)))
                  AND IsDeleted = 0
                  AND (Status = 1 OR IsActive = 1)
                  AND (@ExcludeId IS NULL OR StudentTransportAssignmentId != @ExcludeId)
                FOR UPDATE;",
                new { StudentId = studentId, AdmissionNo = admissionNo, CampusId = campusId, ExcludeId = excludeAssignmentId },
                transaction: dbTx)).ToList();

            var overlappingIds = new List<long>();
            foreach (var row in existingStudentRows)
            {
                var exStart = row.EffectiveFrom.Date;
                var exEnd = row.EffectiveTo?.Date ?? DateTime.MaxValue.Date;
                if (exStart <= newEnd && exEnd >= newStart)
                {
                    if (!deactivatePriorOnCreate)
                    {
                        throw new ConflictException(
                            $"Student '{admissionNo}' already has an active overlapping transport assignment (#{row.AssignmentId}).",
                            new Dictionary<string, string[]>
                            {
                                ["admissionNo"] = new[] { $"Student '{admissionNo}' already has an overlapping active transport assignment (#{row.AssignmentId})." }
                            });
                    }
                    overlappingIds.Add(row.AssignmentId);
                }
            }

            // Re-assigning via POST deactivates prior overlapping active assignments before counting bus seats
            if (deactivatePriorOnCreate && overlappingIds.Count > 0)
            {
                await conn.ExecuteAsync(@"
                    UPDATE StudentTransportAssignments
                    SET Status = 0,
                        IsActive = 0,
                        EffectiveTo = COALESCE(EffectiveTo, @EffectiveFrom),
                        EndDate = COALESCE(EndDate, @EffectiveDate),
                        UpdatedBy = @UpdatedBy,
                        UpdatedAt = NOW()
                    WHERE StudentTransportAssignmentId IN @Ids;",
                    new
                    {
                        Ids = overlappingIds,
                        EffectiveFrom = effectiveFrom,
                        EffectiveDate = effectiveFrom.Date,
                        UpdatedBy = userId
                    },
                    transaction: dbTx);
            }

            if (vehicleAssignmentId > 0 && vehicleCapacity > 0)
            {
                // Check seating capacity inside transaction lock
                var currentOccupied = await conn.ExecuteScalarAsync<int>(@"
                    SELECT COUNT(DISTINCT sta.StudentTransportAssignmentId)
                    FROM StudentTransportAssignments sta
                    WHERE sta.VehicleAssignmentId = @VaId
                      AND sta.IsDeleted = 0
                      AND sta.Status = 1
                      AND (@ExcludeId IS NULL OR sta.StudentTransportAssignmentId != @ExcludeId)
                      AND DATE(COALESCE(sta.EffectiveFrom, sta.StartDate, sta.CreatedAt)) <= @NewEnd
                      AND (COALESCE(sta.EffectiveTo, sta.EndDate) IS NULL OR DATE(COALESCE(sta.EffectiveTo, sta.EndDate)) >= @NewStart);",
                    new
                    {
                        VaId = vehicleAssignmentId,
                        ExcludeId = excludeAssignmentId,
                        NewStart = newStart,
                        NewEnd = newEnd
                    },
                    transaction: dbTx);

                if (currentOccupied >= vehicleCapacity)
                {
                    throw new ConflictException(
                        $"Seating capacity exceeded for vehicle '{vehicleNumber}' ({currentOccupied}/{vehicleCapacity} seats already occupied).",
                        new Dictionary<string, string[]>
                        {
                            ["vehicleAssignmentId"] = new[] { $"Vehicle '{vehicleNumber}' has reached its seating capacity ({currentOccupied}/{vehicleCapacity})." }
                        });
                }
            }
        }

        private static void NormalizeDto(CreateStudentTransportAssignmentDto dto)
        {
            dto.AdmissionNo = TransportValidationHelper.TrimOrEmpty(dto.AdmissionNo);
            dto.PickupPointName = TransportValidationHelper.TrimOrNull(dto.PickupPointName);
            dto.TransportType = TransportValidationHelper.TrimOrEmpty(dto.TransportType);
            dto.Remarks = TransportValidationHelper.TrimOrNull(dto.Remarks);
        }

        private static void NormalizeDto(UpdateStudentTransportAssignmentDto dto)
        {
            dto.AdmissionNo = TransportValidationHelper.TrimOrEmpty(dto.AdmissionNo);
            dto.PickupPointName = TransportValidationHelper.TrimOrNull(dto.PickupPointName);
            dto.TransportType = TransportValidationHelper.TrimOrEmpty(dto.TransportType);
            dto.Remarks = TransportValidationHelper.TrimOrNull(dto.Remarks);
        }
    }
}
