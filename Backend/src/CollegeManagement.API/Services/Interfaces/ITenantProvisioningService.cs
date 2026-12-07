using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Models.Tenancy;

namespace CollegeManagement.API.Services.Interfaces
{
    public interface ITenantProvisioningService
    {
        Task<TenantRecord> ProvisionNewCollegeDatabaseAsync(
            int collegeId,
            string collegeCode,
            string collegeName,
            string officialEmail,
            string? contactPhone,
            string? address,
            string? logoUrl,
            string adminFullName,
            string adminEmail,
            string? adminPasswordHash,
            CancellationToken ct = default);

        Task CloneSchemaAndRoutinesAsync(
            string sourceDatabaseName,
            string targetDatabaseName,
            bool includeTriggers,
            CancellationToken ct = default);

        Task<IReadOnlyList<string>> ApplyTriggersAsync(
            string sourceDatabaseName,
            string targetDatabaseName,
            CancellationToken ct = default);

        Task SyncCollegeMetadataToTenantAsync(
            int collegeId,
            string? collegeName = null,
            string? contactPhone = null,
            string? address = null,
            string? logoUrl = null,
            string? status = null,
            CancellationToken ct = default);

        Task SyncAdminUserToTenantAsync(
            int collegeId,
            string fullName,
            string email,
            string phone,
            string passwordHash,
            bool isActive,
            CancellationToken ct = default);

        Task SyncUserMutationToTenantAsync(
            int collegeId,
            string lookupEmail,
            string? newFullName = null,
            string? newEmail = null,
            string? newPhone = null,
            bool? newIsActive = null,
            string? newPasswordHash = null,
            CancellationToken ct = default);
    }
}
