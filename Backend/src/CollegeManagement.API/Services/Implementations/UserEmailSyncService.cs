using System;
using System.Collections.Generic;
using System.Data;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.Services.Interfaces;
using Dapper;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using MySqlConnector;

namespace CollegeManagement.API.Services.Implementations
{
    public class UserEmailSyncService : IUserEmailSyncService
    {
        private readonly AppDbContext _context;
        private readonly ITenantContext _tenantContext;
        private readonly ITenantCatalogService _tenantCatalogService;
        private readonly ILogger<UserEmailSyncService> _logger;

        public UserEmailSyncService(
            AppDbContext context,
            ITenantContext tenantContext,
            ITenantCatalogService tenantCatalogService,
            ILogger<UserEmailSyncService> logger)
        {
            _context = context;
            _tenantContext = tenantContext;
            _tenantCatalogService = tenantCatalogService;
            _logger = logger;
        }

        public async Task SyncEmailChangeAsync(EmailChangeSyncRequest request, CancellationToken ct = default)
        {
            if (request == null || string.IsNullOrWhiteSpace(request.NewEmail))
                return;

            var normalizedNewEmail = request.NewEmail.Trim().ToLowerInvariant();
            var normalizedOldEmail = string.IsNullOrWhiteSpace(request.OldEmail)
                ? null
                : request.OldEmail.Trim().ToLowerInvariant();

            // 1. Sync active College Tenant DB tables
            await SyncTenantDatabaseAsync(request, normalizedOldEmail, normalizedNewEmail, ct);

            // 2. Sync Master DB UserTenantDirectory
            await SyncMasterDirectoryAsync(request, normalizedOldEmail, normalizedNewEmail, ct);
        }

        private async Task SyncTenantDatabaseAsync(
            EmailChangeSyncRequest request,
            string? oldEmail,
            string newEmail,
            CancellationToken ct)
        {
            var conn = _context.Database.GetDbConnection();
            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose)
                await conn.OpenAsync(ct);

            try
            {
                // Users table
                if (request.UserId.HasValue && request.UserId.Value > 0)
                {
                    await ExecuteSafeAsync(conn,
                        "UPDATE Users SET Email = @NewEmail, UpdatedAt = UTC_TIMESTAMP() WHERE UserId = @UserId",
                        new { NewEmail = newEmail, UserId = request.UserId.Value }, ct);
                }
                else if (request.StaffId.HasValue && request.StaffId.Value > 0)
                {
                    await ExecuteSafeAsync(conn,
                        "UPDATE Users SET Email = @NewEmail, UpdatedAt = UTC_TIMESTAMP() WHERE StaffId = @StaffId",
                        new { NewEmail = newEmail, StaffId = request.StaffId.Value }, ct);
                }
                else if (request.StudentId.HasValue && request.StudentId.Value > 0)
                {
                    await ExecuteSafeAsync(conn,
                        "UPDATE Users SET Email = @NewEmail, UpdatedAt = UTC_TIMESTAMP() WHERE StudentId = @StudentId",
                        new { NewEmail = newEmail, StudentId = request.StudentId.Value }, ct);
                }
                else if (!string.IsNullOrEmpty(oldEmail))
                {
                    await ExecuteSafeAsync(conn,
                        "UPDATE Users SET Email = @NewEmail, UpdatedAt = UTC_TIMESTAMP() WHERE LOWER(Email) = @OldEmail",
                        new { NewEmail = newEmail, OldEmail = oldEmail }, ct);
                }

                // Linked entity tables (Staff, Students, Admins)
                if (request.StaffId.HasValue && request.StaffId.Value > 0)
                {
                    await ExecuteSafeAsync(conn,
                        "UPDATE Staff SET Email = @NewEmail, UpdatedAt = UTC_TIMESTAMP() WHERE Id = @StaffId AND LOWER(IFNULL(Email, '')) <> @NewEmail",
                        new { NewEmail = newEmail, StaffId = request.StaffId.Value }, ct);
                }

                if (request.StudentId.HasValue && request.StudentId.Value > 0)
                {
                    await ExecuteSafeAsync(conn,
                        "UPDATE Students SET Email = @NewEmail, UpdatedAt = UTC_TIMESTAMP() WHERE Id = @StudentId AND LOWER(IFNULL(Email, '')) <> @NewEmail",
                        new { NewEmail = newEmail, StudentId = request.StudentId.Value }, ct);
                }

                if (request.AdminId.HasValue && request.AdminId.Value > 0)
                {
                    await ExecuteSafeAsync(conn,
                        "UPDATE Admins SET Email = @NewEmail, UpdatedAt = UTC_TIMESTAMP() WHERE Id = @AdminId AND LOWER(IFNULL(Email, '')) <> @NewEmail",
                        new { NewEmail = newEmail, AdminId = request.AdminId.Value }, ct);
                }

                // CanteenOrders, CanteenFeedback, CanteenOutlets
                if (request.UserId.HasValue && request.UserId.Value > 0)
                {
                    await ExecuteSafeAsync(conn,
                        "UPDATE CanteenOrders SET CustomerEmail = @NewEmail, UpdatedAt = UTC_TIMESTAMP() WHERE UserId = @UserId",
                        new { NewEmail = newEmail, UserId = request.UserId.Value }, ct);
                }
                else if (!string.IsNullOrEmpty(oldEmail))
                {
                    await ExecuteSafeAsync(conn,
                        "UPDATE CanteenOrders SET CustomerEmail = @NewEmail, UpdatedAt = UTC_TIMESTAMP() WHERE LOWER(IFNULL(CustomerEmail, '')) = @OldEmail",
                        new { NewEmail = newEmail, OldEmail = oldEmail }, ct);
                }

                if (!string.IsNullOrEmpty(oldEmail))
                {
                    await ExecuteSafeAsync(conn,
                        "UPDATE CanteenFeedback SET CustomerEmail = @NewEmail WHERE LOWER(IFNULL(CustomerEmail, '')) = @OldEmail",
                        new { NewEmail = newEmail, OldEmail = oldEmail }, ct);
                }

                if (!string.IsNullOrEmpty(oldEmail) && !string.Equals(oldEmail, newEmail, StringComparison.OrdinalIgnoreCase))
                {
                    await ExecuteSafeAsync(conn,
                        @"UPDATE CanteenOutlets
                          SET AdminContactJson = REPLACE(AdminContactJson, @OldEmail, @NewEmail),
                              UpdatedAt = UTC_TIMESTAMP()
                          WHERE AdminContactJson IS NOT NULL
                            AND LOWER(AdminContactJson) LIKE CONCAT('%', @OldEmail, '%')",
                        new { OldEmail = oldEmail, NewEmail = newEmail }, ct);
                }
            }
            finally
            {
                if (shouldClose && conn.State == ConnectionState.Open)
                    await conn.CloseAsync();
            }
        }

        private async Task SyncMasterDirectoryAsync(
            EmailChangeSyncRequest request,
            string? oldEmail,
            string newEmail,
            CancellationToken ct)
        {
            var collegeId = request.CollegeId ?? _tenantContext.CollegeId;
            if (!collegeId.HasValue || collegeId.Value <= 0)
                return;

            try
            {
                // Deactivate old email entry in Master DB if it changed
                if (!string.IsNullOrEmpty(oldEmail) && !string.Equals(oldEmail, newEmail, StringComparison.OrdinalIgnoreCase))
                {
                    await using var masterConn = new MySqlConnection(_tenantCatalogService.MasterConnectionString);
                    await masterConn.OpenAsync(ct);
                    await masterConn.ExecuteAsync(
                        new CommandDefinition(
                            @"UPDATE UserTenantDirectory
                              SET IsActive = 0, UpdatedAt = UTC_TIMESTAMP()
                              WHERE CollegeId = @CollegeId
                                AND NormalizedIdentifier = @OldEmail
                                AND IdentifierType = 'email'",
                            new { CollegeId = collegeId.Value, OldEmail = oldEmail },
                            cancellationToken: ct));
                }

                // Resolve UserId & RoleName from tenant DB if missing
                var userId = request.UserId;
                var roleName = request.RoleName;

                if (!userId.HasValue || string.IsNullOrWhiteSpace(roleName))
                {
                    var conn = _context.Database.GetDbConnection();
                    var shouldClose = conn.State != ConnectionState.Open;
                    if (shouldClose) await conn.OpenAsync(ct);
                    try
                    {
                        var userInfo = await ResolveUserInfoAsync(conn, request, newEmail, ct);
                        if (userInfo.HasValue)
                        {
                            userId ??= userInfo.Value.UserId;
                            if (string.IsNullOrWhiteSpace(roleName))
                                roleName = userInfo.Value.RoleName;
                        }
                    }
                    finally
                    {
                        if (shouldClose && conn.State == ConnectionState.Open)
                            await conn.CloseAsync();
                    }
                }

                var extraIdentifiers = new List<(string Identifier, string Type)>();
                if (!string.IsNullOrWhiteSpace(request.EmployeeId))
                    extraIdentifiers.Add((request.EmployeeId.Trim(), "employeeId"));
                if (!string.IsNullOrWhiteSpace(request.AdmissionNumber))
                    extraIdentifiers.Add((request.AdmissionNumber.Trim(), "admissionNo"));
                if (!string.IsNullOrWhiteSpace(request.Phone))
                    extraIdentifiers.Add((request.Phone.Trim(), "phone"));

                await _tenantCatalogService.UpsertUserDirectoryEntriesAsync(
                    collegeId.Value,
                    userId,
                    newEmail,
                    roleName,
                    request.IsSuperAdmin,
                    isActive: true,
                    identifiers: extraIdentifiers,
                    ct: ct);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex,
                    "Failed to sync email change ({OldEmail} -> {NewEmail}) to Master UserTenantDirectory for CollegeId={CollegeId}",
                    oldEmail, newEmail, collegeId);
            }
        }

        private static async Task<(int UserId, string? RoleName)?> ResolveUserInfoAsync(
            System.Data.Common.DbConnection conn,
            EmailChangeSyncRequest request,
            string newEmail,
            CancellationToken ct)
        {
            string? sql = null;
            object? param = null;

            if (request.StaffId.HasValue && request.StaffId.Value > 0)
            {
                sql = @"SELECT u.UserId AS UserId, r.RoleName AS RoleName
                        FROM Users u
                        LEFT JOIN Roles r ON r.RoleId = u.RoleId
                        WHERE u.StaffId = @Id LIMIT 1";
                param = new { Id = request.StaffId.Value };
            }
            else if (request.StudentId.HasValue && request.StudentId.Value > 0)
            {
                sql = @"SELECT u.UserId AS UserId, r.RoleName AS RoleName
                        FROM Users u
                        LEFT JOIN Roles r ON r.RoleId = u.RoleId
                        WHERE u.StudentId = @Id LIMIT 1";
                param = new { Id = request.StudentId.Value };
            }
            else
            {
                sql = @"SELECT u.UserId AS UserId, r.RoleName AS RoleName
                        FROM Users u
                        LEFT JOIN Roles r ON r.RoleId = u.RoleId
                        WHERE LOWER(u.Email) = @Email LIMIT 1";
                param = new { Email = newEmail };
            }

            try
            {
                var row = await conn.QueryFirstOrDefaultAsync<UserRoleRow>(
                    new CommandDefinition(sql, param, cancellationToken: ct));
                if (row != null)
                    return (row.UserId, row.RoleName);
            }
            catch
            {
                // Ignore if Users/Roles lookup fails
            }

            return null;
        }

        private async Task ExecuteSafeAsync(
            System.Data.Common.DbConnection conn,
            string sql,
            object param,
            CancellationToken ct)
        {
            try
            {
                await conn.ExecuteAsync(new CommandDefinition(sql, param, cancellationToken: ct));
            }
            catch (Exception ex)
            {
                // Some optional tables/columns might not exist in every tenant schema
                _logger.LogDebug(ex, "Optional email sync statement skipped: {Sql}", sql);
            }
        }

        private sealed class UserRoleRow
        {
            public int UserId { get; set; }
            public string? RoleName { get; set; }
        }
    }
}
