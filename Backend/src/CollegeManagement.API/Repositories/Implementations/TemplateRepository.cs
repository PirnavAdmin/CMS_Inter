using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Settings;
using CollegeManagement.API.Models.Settings;
using CollegeManagement.API.Repositories.Interfaces;
using Dapper;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Repositories.Implementations
{
    public class TemplateRepository : ITemplateRepository
    {
        private readonly AppDbContext _context;
        private readonly ILogger<TemplateRepository>? _logger;

        public TemplateRepository(AppDbContext context, ILogger<TemplateRepository>? logger = null)
        {
            _context = context;
            _logger = logger;
        }

        private async Task<DbConnection> GetOpenConnectionAsync(CancellationToken ct = default)
        {
            var conn = _context.Database.GetDbConnection();
            if (conn.State != ConnectionState.Open)
            {
                await _context.Database.OpenConnectionAsync(ct);
            }
            return conn;
        }

        private static List<string> ParsePlaceholders(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new List<string>();
            try
            {
                var list = JsonSerializer.Deserialize<List<string>>(json);
                return list ?? new List<string>();
            }
            catch
            {
                return new List<string>();
            }
        }

        private static TemplateResponseDto MapRowToDto(dynamic row)
        {
            var dict = (IDictionary<string, object>)row;
            int ver = 1;
            if (dict.ContainsKey("Version") && dict["Version"] != null)
            {
                var cleaned = dict["Version"].ToString()?.Trim().TrimStart('v', 'V');
                int.TryParse(cleaned, out ver);
                if (ver < 1) ver = 1;
            }

            string placeholdersJson = dict.ContainsKey("PlaceholdersJson") && dict["PlaceholdersJson"] != null
                ? dict["PlaceholdersJson"].ToString() ?? "[]"
                : "[]";

            return new TemplateResponseDto
            {
                Id = Convert.ToInt32(dict["Id"]),
                TemplateCode = dict["TemplateCode"]?.ToString() ?? string.Empty,
                Title = dict["Title"]?.ToString() ?? string.Empty,
                Category = dict["Category"]?.ToString() ?? string.Empty,
                CertificateType = dict.ContainsKey("CertificateType") ? dict["CertificateType"]?.ToString() : null,
                ContentBody = dict["ContentBody"]?.ToString() ?? string.Empty,
                Placeholders = ParsePlaceholders(placeholdersJson),
                LogoPath = dict.ContainsKey("LogoPath") ? dict["LogoPath"]?.ToString() : null,
                DocumentFilePath = dict.ContainsKey("DocumentFilePath") ? dict["DocumentFilePath"]?.ToString() : null,
                IsDefault = dict.ContainsKey("IsDefault") && dict["IsDefault"] != null && Convert.ToBoolean(dict["IsDefault"]),
                IsActive = Convert.ToBoolean(dict["IsActive"]),
                Version = ver,
                CampusId = dict.ContainsKey("CampusId") && dict["CampusId"] != null && dict["CampusId"] != DBNull.Value ? Convert.ToInt32(dict["CampusId"]) : null,
                CollegeId = dict.ContainsKey("CollegeId") && dict["CollegeId"] != null && dict["CollegeId"] != DBNull.Value ? Convert.ToInt32(dict["CollegeId"]) : null,
                CreatedAt = Convert.ToDateTime(dict["CreatedAt"]),
                UpdatedAt = Convert.ToDateTime(dict["UpdatedAt"])
            };
        }

        private static Template MapRowToEntity(dynamic row)
        {
            var dict = (IDictionary<string, object>)row;
            return new Template
            {
                Id = Convert.ToInt32(dict["Id"]),
                TemplateCode = dict["TemplateCode"]?.ToString() ?? string.Empty,
                Title = dict["Title"]?.ToString() ?? string.Empty,
                Category = dict["Category"]?.ToString() ?? string.Empty,
                CertificateType = dict.ContainsKey("CertificateType") ? dict["CertificateType"]?.ToString() : null,
                ContentBody = dict["ContentBody"]?.ToString() ?? string.Empty,
                PlaceholdersJson = dict.ContainsKey("PlaceholdersJson") && dict["PlaceholdersJson"] != null ? dict["PlaceholdersJson"].ToString() ?? "[]" : "[]",
                LogoPath = dict.ContainsKey("LogoPath") ? dict["LogoPath"]?.ToString() : null,
                DocumentFilePath = dict.ContainsKey("DocumentFilePath") ? dict["DocumentFilePath"]?.ToString() : null,
                IsDefault = dict.ContainsKey("IsDefault") && dict["IsDefault"] != null && Convert.ToBoolean(dict["IsDefault"]),
                IsActive = Convert.ToBoolean(dict["IsActive"]),
                Version = dict.ContainsKey("Version") && dict["Version"] != null ? dict["Version"].ToString() ?? "1" : "1",
                CampusId = dict.ContainsKey("CampusId") && dict["CampusId"] != null && dict["CampusId"] != DBNull.Value ? Convert.ToInt32(dict["CampusId"]) : null,
                CollegeId = dict.ContainsKey("CollegeId") && dict["CollegeId"] != null && dict["CollegeId"] != DBNull.Value ? Convert.ToInt32(dict["CollegeId"]) : 0,
                CreatedAt = Convert.ToDateTime(dict["CreatedAt"]),
                UpdatedAt = Convert.ToDateTime(dict["UpdatedAt"])
            };
        }

        public async Task EnsureSeedsAsync(int? collegeId = null, CancellationToken ct = default)
        {
            if (collegeId.HasValue && collegeId.Value > 0)
            {
                var conn = await GetOpenConnectionAsync(ct);
                var parameters = new DynamicParameters();
                parameters.Add("p_CollegeId", collegeId.Value);
                await conn.ExecuteAsync(
                    "sp_SeedDefaultTemplatesForCollege",
                    parameters,
                    commandType: CommandType.StoredProcedure);
            }
        }

        public async Task<TemplatePagedResponseDto> GetAllAsync(
            int pageNumber,
            int pageSize,
            string? search,
            string? category,
            bool? isActive,
            int? campusId = null,
            CancellationToken ct = default,
            int? collegeId = null)
        {
            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_PageNumber", pageNumber);
            parameters.Add("p_PageSize", pageSize);
            parameters.Add("p_Search", string.IsNullOrWhiteSpace(search) ? null : search.Trim());
            parameters.Add("p_Category", string.IsNullOrWhiteSpace(category) ? null : category.Trim());
            parameters.Add("p_IsActive", isActive.HasValue ? (isActive.Value ? 1 : 0) : null);
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_CollegeId", collegeId);

            using var multi = await conn.QueryMultipleAsync(
                new CommandDefinition(
                    "sp_GetTemplates",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            int totalCount = await multi.ReadFirstOrDefaultAsync<int>();
            var rows = (await multi.ReadAsync()).ToList();

            var items = rows.Select(MapRowToDto).ToList();

            return new TemplatePagedResponseDto
            {
                Items = items,
                TotalCount = totalCount,
                PageNumber = pageNumber < 1 ? 1 : pageNumber,
                PageSize = pageSize < 1 ? 10 : pageSize
            };
        }

        public async Task<IReadOnlyList<Template>> GetActiveByCategoryAsync(string? category, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            var conn = await GetOpenConnectionAsync(ct);

            int? effectiveCollegeId = collegeId;
            if ((!effectiveCollegeId.HasValue || effectiveCollegeId.Value <= 0) && campusId.HasValue && campusId.Value > 0)
            {
                effectiveCollegeId = await conn.ExecuteScalarAsync<int?>(
                    new CommandDefinition(
                        "SELECT `CollegeId` FROM `Campuses` WHERE `CampusId` = @campusId LIMIT 1;",
                        new { campusId = campusId.Value },
                        cancellationToken: ct));
            }

            if (!effectiveCollegeId.HasValue || effectiveCollegeId.Value <= 0)
            {
                return Array.Empty<Template>();
            }

            var normalizedCat = string.IsNullOrWhiteSpace(category) ? "Certificate" : category.Trim();
            if (normalizedCat.Equals("Certificate", StringComparison.OrdinalIgnoreCase) ||
                normalizedCat.Equals("Student Certificate", StringComparison.OrdinalIgnoreCase))
            {
                const string sql = @"
                    SELECT 
                        Id, TemplateCode, Title, Category, CertificateType, ContentBody, 
                        PlaceholdersJson, LogoPath, DocumentFilePath, COALESCE(IsDefault, 0) AS IsDefault,
                        IsActive, Version, CreatedAt, UpdatedAt, CampusId, CollegeId
                    FROM templates
                    WHERE IsActive = 1
                      AND CollegeId = @collegeId
                      AND (@campusId IS NULL OR CampusId = @campusId OR CampusId IS NULL)
                      AND (
                          LOWER(Category) = 'certificate'
                          OR LOWER(Category) = 'student certificate'
                          OR LOWER(Category) LIKE '%certificate%'
                      )
                      AND Category <> 'BulkUpload'
                      AND TemplateCode NOT LIKE 'BULK_%'
                      AND TemplateCode NOT LIKE '%ID_CARD%'
                    ORDER BY COALESCE(IsDefault, 0) DESC, Title ASC;";

                var rows = await conn.QueryAsync(
                    new CommandDefinition(
                        sql,
                        new { collegeId = effectiveCollegeId.Value, campusId },
                        cancellationToken: ct));

                return rows.Select(MapRowToEntity).ToList();
            }

            var parameters = new DynamicParameters();
            parameters.Add("p_Category", normalizedCat);
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_CollegeId", effectiveCollegeId.Value);

            var spRows = await conn.QueryAsync(
                new CommandDefinition(
                    "sp_GetActiveTemplatesByCategory",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            return spRows.Select(MapRowToEntity).ToList();
        }

        public async Task<Template?> GetByIdAsync(int id, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_CollegeId", collegeId);

            var row = await conn.QueryFirstOrDefaultAsync(
                new CommandDefinition(
                    "sp_GetTemplateById",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            return row == null ? null : MapRowToEntity(row);
        }

        public async Task<Template?> GetByCodeAsync(string templateCode, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            if (string.IsNullOrWhiteSpace(templateCode)) return null;

            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_TemplateCode", templateCode.Trim());
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_CollegeId", collegeId);

            var row = await conn.QueryFirstOrDefaultAsync(
                new CommandDefinition(
                    "sp_GetTemplateByCode",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            return row == null ? null : MapRowToEntity(row);
        }

        public async Task<bool> ExistsByCodeAsync(string templateCode, int? excludeId = null, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            if (string.IsNullOrWhiteSpace(templateCode)) return false;

            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_TemplateCode", templateCode.Trim());
            parameters.Add("p_ExcludeId", excludeId);
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_CollegeId", collegeId);

            var count = await conn.ExecuteScalarAsync<int>(
                new CommandDefinition(
                    "sp_CheckTemplateExistsByCode",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            return count > 0;
        }

        public async Task<Template> CreateAsync(Template template, CancellationToken ct = default)
        {
            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_TemplateCode", template.TemplateCode.Trim());
            parameters.Add("p_Title", template.Title.Trim());
            parameters.Add("p_Category", template.Category.Trim());
            parameters.Add("p_CertificateType", string.IsNullOrWhiteSpace(template.CertificateType) ? null : template.CertificateType.Trim());
            parameters.Add("p_ContentBody", template.ContentBody);
            parameters.Add("p_PlaceholdersJson", template.PlaceholdersJson);
            parameters.Add("p_LogoPath", string.IsNullOrWhiteSpace(template.LogoPath) ? null : template.LogoPath.Trim());
            parameters.Add("p_DocumentFilePath", string.IsNullOrWhiteSpace(template.DocumentFilePath) ? null : template.DocumentFilePath.Trim());
            parameters.Add("p_IsDefault", template.IsDefault == true ? 1 : 0);
            parameters.Add("p_IsActive", template.IsActive ? 1 : 0);
            parameters.Add("p_CampusId", template.CampusId);
            parameters.Add("p_CollegeId", template.CollegeId > 0 ? template.CollegeId : (int?)null);

            var row = await conn.QueryFirstOrDefaultAsync(
                new CommandDefinition(
                    "sp_CreateTemplate",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            return row == null ? template : MapRowToEntity(row);
        }

        public async Task<Template?> UpdateAsync(int id, Template template, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_Title", template.Title.Trim());
            parameters.Add("p_Category", template.Category.Trim());
            parameters.Add("p_CertificateType", string.IsNullOrWhiteSpace(template.CertificateType) ? null : template.CertificateType.Trim());
            parameters.Add("p_ContentBody", template.ContentBody);
            parameters.Add("p_PlaceholdersJson", template.PlaceholdersJson);
            parameters.Add("p_LogoPath", string.IsNullOrWhiteSpace(template.LogoPath) ? null : template.LogoPath.Trim());
            parameters.Add("p_DocumentFilePath", string.IsNullOrWhiteSpace(template.DocumentFilePath) ? null : template.DocumentFilePath.Trim());
            parameters.Add("p_IsDefault", template.IsDefault == true ? 1 : 0);
            parameters.Add("p_IsActive", template.IsActive ? 1 : 0);
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_CollegeId", collegeId ?? (template.CollegeId > 0 ? template.CollegeId : (int?)null));

            var row = await conn.QueryFirstOrDefaultAsync(
                new CommandDefinition(
                    "sp_UpdateTemplate",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            return row == null ? null : MapRowToEntity(row);
        }

        public async Task<Template?> DuplicateAsync(int id, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_CollegeId", collegeId);

            var row = await conn.QueryFirstOrDefaultAsync(
                new CommandDefinition(
                    "sp_DuplicateTemplate",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            return row == null ? null : MapRowToEntity(row);
        }

        public async Task<Template?> SetDefaultAsync(int id, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_CollegeId", collegeId);

            var row = await conn.QueryFirstOrDefaultAsync(
                new CommandDefinition(
                    "sp_SetDefaultTemplate",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            return row == null ? null : MapRowToEntity(row);
        }

        public async Task<bool> DeleteAsync(int id, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_CollegeId", collegeId);

            var rows = await conn.ExecuteScalarAsync<int>(
                new CommandDefinition(
                    "sp_DeleteTemplate",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            return rows > 0;
        }

        public async Task<bool> ToggleActiveAsync(int id, int? campusId = null, CancellationToken ct = default, int? collegeId = null)
        {
            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_Id", id);
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_CollegeId", collegeId);

            var rows = await conn.ExecuteScalarAsync<int>(
                new CommandDefinition(
                    "sp_ToggleTemplateActive",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));

            return rows > 0;
        }

        public async Task<StudentTemplateLookupDto?> GetStudentPreviewDetailsAsync(int? studentId, string? admissionNo, CancellationToken ct = default)
        {
            var conn = await GetOpenConnectionAsync(ct);
            var parameters = new DynamicParameters();
            parameters.Add("p_StudentId", studentId);
            parameters.Add("p_AdmissionNo", admissionNo);

            return await conn.QueryFirstOrDefaultAsync<StudentTemplateLookupDto>(
                new CommandDefinition(
                    "sp_GetStudentDetailsForTemplatePreview",
                    parameters,
                    commandType: CommandType.StoredProcedure,
                    cancellationToken: ct));
        }

        public async Task<(string CollegeName, string CollegeCode, string CampusName, string CampusAddress)> GetBrandingAsync(int? collegeId, int? campusId, CancellationToken ct = default)
        {
            string collegeName = string.Empty;
            string collegeCode = string.Empty;
            string campusName = string.Empty;
            string campusAddress = string.Empty;

            try
            {
                var conn = await GetOpenConnectionAsync(ct);

                int? resolvedCollegeId = collegeId;
                if (campusId.HasValue && campusId.Value > 0)
                {
                    var campusRow = await conn.QueryFirstOrDefaultAsync<(int CollegeId, string? CampusName, string? Address)>(
                        new CommandDefinition(
                            "SELECT CollegeId, CampusName, Address FROM Campuses WHERE CampusId = @campusId LIMIT 1;",
                            new { campusId = campusId.Value },
                            cancellationToken: ct));

                    if (campusRow.CollegeId > 0)
                    {
                        if (!resolvedCollegeId.HasValue || resolvedCollegeId.Value <= 0)
                            resolvedCollegeId = campusRow.CollegeId;
                        campusName = campusRow.CampusName?.Trim() ?? string.Empty;
                        campusAddress = campusRow.Address?.Trim() ?? string.Empty;
                    }
                }

                if (resolvedCollegeId.HasValue && resolvedCollegeId.Value > 0)
                {
                    var collegeRow = await conn.QueryFirstOrDefaultAsync<(string? CollegeName, string? CollegeCode)>(
                        new CommandDefinition(
                            "SELECT CollegeName, CollegeCode FROM Colleges WHERE CollegeId = @collegeId LIMIT 1;",
                            new { collegeId = resolvedCollegeId.Value },
                            cancellationToken: ct));

                    collegeName = collegeRow.CollegeName?.Trim() ?? string.Empty;
                    collegeCode = collegeRow.CollegeCode?.Trim() ?? string.Empty;

                    if (string.IsNullOrWhiteSpace(campusName) && string.IsNullOrWhiteSpace(campusAddress))
                    {
                        var hqRow = await conn.QueryFirstOrDefaultAsync<(string? CampusName, string? Address)>(
                            new CommandDefinition(
                                "SELECT CampusName, Address FROM Campuses WHERE CollegeId = @collegeId ORDER BY IsHQ DESC, CampusId ASC LIMIT 1;",
                                new { collegeId = resolvedCollegeId.Value },
                                cancellationToken: ct));

                        campusName = hqRow.CampusName?.Trim() ?? string.Empty;
                        campusAddress = hqRow.Address?.Trim() ?? string.Empty;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger?.LogWarning(ex, "Failed to resolve template branding for CollegeId={CollegeId}, CampusId={CampusId}", collegeId, campusId);
            }

            return (collegeName, collegeCode, campusName, campusAddress);
        }
    }
}
