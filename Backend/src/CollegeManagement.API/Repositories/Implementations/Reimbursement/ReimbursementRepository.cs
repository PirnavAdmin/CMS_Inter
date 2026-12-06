using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Reimbursement;
using CollegeManagement.API.Repositories.Interfaces.Reimbursement;
using Dapper;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations.Reimbursement
{
    public class ReimbursementRepository : IReimbursementRepository
    {
        private readonly AppDbContext _context;

        public ReimbursementRepository(AppDbContext context)
        {
            _context = context;
        }

        private async Task<DbConnection> GetOpenConnectionAsync()
        {
            var conn = _context.Database.GetDbConnection();
            if (conn.State == ConnectionState.Broken || conn.State == ConnectionState.Closed)
            {
                try { await conn.CloseAsync(); } catch { }
                await _context.Database.OpenConnectionAsync();
            }
            else if (conn.State != ConnectionState.Open)
            {
                await _context.Database.OpenConnectionAsync();
            }
            return conn;
        }

        public async Task<CreateClaimResponseDto> CreateClaimAsync(CreateReimbursementClaimRequest request)
        {
            var conn = await GetOpenConnectionAsync();

            int? targetCollegeId = null;
            if (request.CampusId > 0)
            {
                targetCollegeId = await conn.QueryFirstOrDefaultAsync<int?>(
                    "SELECT CollegeId FROM Campuses WHERE CampusId = @CampusId LIMIT 1;",
                    new { CampusId = request.CampusId });
            }

            if (request.StaffId > 0)
            {
                var staffMatch = await conn.QueryFirstOrDefaultAsync<(int Id, int CampusId, int? CollegeId, string? Email)>(
                    @"SELECT s.Id, s.CampusId, c.CollegeId, s.Email
                      FROM Staff s
                      LEFT JOIN Campuses c ON c.CampusId = s.CampusId
                      WHERE s.Id = @StaffId AND (s.IsDeleted = 0 OR s.IsDeleted IS NULL)
                      LIMIT 1;",
                    new { StaffId = request.StaffId });

                bool validStaff = staffMatch.Id > 0 &&
                    (!targetCollegeId.HasValue || targetCollegeId.Value <= 0 || staffMatch.CollegeId == targetCollegeId.Value);

                // Reject accidental UserId -> StaffId collision (e.g. Admin UserId passed as facultyId)
                if (validStaff && request.SubmittedByUserId.HasValue && request.StaffId == request.SubmittedByUserId.Value)
                {
                    var callerUser = await conn.QueryFirstOrDefaultAsync<(int? StaffId, string? Email)>(
                        "SELECT StaffId, Email FROM Users WHERE UserId = @UserId LIMIT 1;",
                        new { UserId = request.SubmittedByUserId.Value });
                    bool explicitlyLinked = callerUser.StaffId.HasValue && callerUser.StaffId.Value == request.StaffId;
                    bool emailMatches = !string.IsNullOrWhiteSpace(staffMatch.Email) &&
                        (string.Equals(staffMatch.Email, callerUser.Email, StringComparison.OrdinalIgnoreCase) ||
                         string.Equals(staffMatch.Email, request.ClaimantEmail, StringComparison.OrdinalIgnoreCase));
                    if (!explicitlyLinked && !emailMatches)
                    {
                        validStaff = false;
                    }
                }

                if (!validStaff)
                {
                    request.StaffId = 0;
                }
            }

            if (request.StaffId <= 0 && (!string.IsNullOrWhiteSpace(request.ClaimantEmployeeId) || !string.IsNullOrWhiteSpace(request.ClaimantEmail)))
            {
                var resolvedByEmpOrEmail = await conn.QueryFirstOrDefaultAsync<int?>(
                    @"SELECT s.Id
                      FROM Staff s
                      LEFT JOIN Campuses c ON c.CampusId = s.CampusId
                      WHERE (s.IsDeleted = 0 OR s.IsDeleted IS NULL)
                        AND (@CollegeId IS NULL OR c.CollegeId = @CollegeId)
                        AND (
                            (@EmployeeId IS NOT NULL AND @EmployeeId <> '' AND s.EmployeeId = @EmployeeId)
                            OR (@Email IS NOT NULL AND @Email <> '' AND LOWER(s.Email) = LOWER(@Email))
                        )
                      ORDER BY (s.CampusId = @CampusId) DESC, s.Id ASC
                      LIMIT 1;",
                    new
                    {
                        CollegeId = targetCollegeId,
                        CampusId = request.CampusId,
                        EmployeeId = request.ClaimantEmployeeId,
                        Email = request.ClaimantEmail
                    });
                if (resolvedByEmpOrEmail.HasValue && resolvedByEmpOrEmail.Value > 0)
                {
                    request.StaffId = resolvedByEmpOrEmail.Value;
                }
            }

            if (request.StaffId <= 0 && request.SubmittedByUserId.HasValue && request.SubmittedByUserId.Value > 0)
            {
                var callerInfo = await conn.QueryFirstOrDefaultAsync<(string? FullName, string? Email)>(
                    "SELECT FullName, Email FROM Users WHERE UserId = @UserId LIMIT 1;",
                    new { UserId = request.SubmittedByUserId.Value });
                if (string.IsNullOrWhiteSpace(request.ClaimantName) && !string.IsNullOrWhiteSpace(callerInfo.FullName))
                    request.ClaimantName = callerInfo.FullName;
                if (string.IsNullOrWhiteSpace(request.ClaimantEmail) && !string.IsNullOrWhiteSpace(callerInfo.Email))
                    request.ClaimantEmail = callerInfo.Email;
                if (string.IsNullOrWhiteSpace(request.ClaimantEmployeeId) || int.TryParse(request.ClaimantEmployeeId, out _))
                    request.ClaimantEmployeeId = $"ADM-{request.SubmittedByUserId.Value}";
            }

            var parameters = new DynamicParameters();
            parameters.Add("p_StaffId", request.StaffId);
            parameters.Add("p_CampusId", request.CampusId);
            parameters.Add("p_AcademicYear", request.AcademicYear);
            parameters.Add("p_ExpenseCategory", request.ExpenseCategory);
            parameters.Add("p_ExpenseDate", request.ExpenseDate);
            parameters.Add("p_Amount", request.Amount);
            parameters.Add("p_PreferredPaymentMethod", request.PreferredPaymentMethod);
            parameters.Add("p_Purpose", request.Purpose);
            parameters.Add("p_AdditionalNotes", request.AdditionalNotes);
            parameters.Add("p_ReceiptUrl", request.ReceiptUrl);

            var created = await conn.QueryFirstOrDefaultAsync<CreateClaimResponseDto>(
                "sp_Reimbursement_Create",
                parameters,
                commandType: CommandType.StoredProcedure) ?? new CreateClaimResponseDto();

            if (created.Id > 0)
            {
                await conn.ExecuteAsync(
                    @"UPDATE reimbursement_claims
                      SET SubmittedByUserId = @SubmittedByUserId,
                          ClaimantEmployeeId = @ClaimantEmployeeId,
                          ClaimantName = @ClaimantName,
                          ClaimantDepartment = @ClaimantDepartment,
                          ClaimantDesignation = @ClaimantDesignation,
                          ClaimantEmail = @ClaimantEmail
                      WHERE Id = @Id;",
                    new
                    {
                        Id = created.Id,
                        request.SubmittedByUserId,
                        request.ClaimantEmployeeId,
                        request.ClaimantName,
                        request.ClaimantDepartment,
                        request.ClaimantDesignation,
                        request.ClaimantEmail
                    });
            }

            return created;
        }

        public async Task<IEnumerable<ReimbursementClaimDto>> GetAllClaimsAsync(int? campusId, string? status, string? category, string? search)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_Status", status);
            parameters.Add("p_Category", category);
            parameters.Add("p_Search", search);

            return await conn.QueryAsync<ReimbursementClaimDto>(
                "sp_Reimbursement_GetAll",
                parameters,
                commandType: CommandType.StoredProcedure);
        }

        public async Task<IEnumerable<ReimbursementClaimDto>> GetMyClaimsAsync(int staffId, int? campusId)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_StaffId", staffId);
            parameters.Add("p_CampusId", campusId);

            return await conn.QueryAsync<ReimbursementClaimDto>(
                "sp_Reimbursement_GetMyClaims",
                parameters,
                commandType: CommandType.StoredProcedure);
        }

        public async Task<ReimbursementClaimDto?> GetClaimByIdAsync(int id)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);

            return await conn.QueryFirstOrDefaultAsync<ReimbursementClaimDto>(
                "sp_Reimbursement_GetById",
                parameters,
                commandType: CommandType.StoredProcedure);
        }

        public async Task<ReimbursementSummaryDto> GetSummaryAsync(int? campusId)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId);

            return await conn.QueryFirstOrDefaultAsync<ReimbursementSummaryDto>(
                "sp_Reimbursement_GetSummary",
                parameters,
                commandType: CommandType.StoredProcedure) ?? new ReimbursementSummaryDto();
        }

        public async Task<(bool Success, string? AccountRef)> VerifyClaimAsync(int id, decimal? approvedAmount, string? reviewNotes, int reviewedBy)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_ApprovedAmount", approvedAmount);
            parameters.Add("p_ReviewNotes", reviewNotes);
            parameters.Add("p_ReviewedBy", reviewedBy);

            var result = await conn.QueryFirstOrDefaultAsync<dynamic>(
                "sp_Reimbursement_Verify",
                parameters,
                commandType: CommandType.StoredProcedure);

            if (result != null)
            {
                var dict = (IDictionary<string, object>)result;
                long rowsAffected = 0;
                string? accountRef = null;

                if (dict.ContainsKey("RowsAffected") && dict["RowsAffected"] != null)
                {
                    long.TryParse(dict["RowsAffected"].ToString(), out rowsAffected);
                }

                if (dict.ContainsKey("AccountRef") && dict["AccountRef"] != null)
                {
                    accountRef = dict["AccountRef"].ToString();
                }

                return (rowsAffected > 0, accountRef);
            }

            return (false, null);
        }

        public async Task<bool> RequestClarificationAsync(int id, string? notes, int reviewedBy)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_ClarificationNotes", notes);
            parameters.Add("p_ReviewedBy", reviewedBy);

            var rowsAffected = await conn.QueryFirstOrDefaultAsync<int>(
                "sp_Reimbursement_RequestClarification",
                parameters,
                commandType: CommandType.StoredProcedure);

            return rowsAffected > 0;
        }

        public async Task<bool> RejectClaimAsync(int id, string? rejectNotes, int reviewedBy)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_RejectNotes", rejectNotes);
            parameters.Add("p_ReviewedBy", reviewedBy);

            var rowsAffected = await conn.QueryFirstOrDefaultAsync<int>(
                "sp_Reimbursement_Reject",
                parameters,
                commandType: CommandType.StoredProcedure);

            return rowsAffected > 0;
        }

        public async Task<bool> MarkPaidAsync(int id, string? paymentReference, int paidBy)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_PaymentReference", paymentReference);
            parameters.Add("p_PaidBy", paidBy);

            var rowsAffected = await conn.QueryFirstOrDefaultAsync<int>(
                "sp_Reimbursement_MarkPaid",
                parameters,
                commandType: CommandType.StoredProcedure);

            return rowsAffected > 0;
        }

        public async Task<bool> UploadProofAsync(int id, string receiptUrl)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_ReceiptUrl", receiptUrl);

            var rowsAffected = await conn.QueryFirstOrDefaultAsync<int>(
                "sp_Reimbursement_UploadProof",
                parameters,
                commandType: CommandType.StoredProcedure);

            return rowsAffected > 0;
        }

        public async Task<IEnumerable<AccountEntryDto>> GetAccountEntriesAsync(int? campusId)
        {
            var conn = await GetOpenConnectionAsync();
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId);

            return await conn.QueryAsync<AccountEntryDto>(
                "sp_Reimbursement_GetAccountEntries",
                parameters,
                commandType: CommandType.StoredProcedure);
        }
    }
}
