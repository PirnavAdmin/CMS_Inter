using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Linq;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.Models.Settings;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Dapper;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace CollegeManagement.API.Repositories.Implementations
{
    public class NumberSeriesRepository : INumberSeriesRepository
    {
        private readonly AppDbContext _context;
        private readonly IHttpContextAccessor? _httpContextAccessor;
        private readonly ITenantContext? _tenantContext;

        public NumberSeriesRepository(
            AppDbContext context,
            IHttpContextAccessor? httpContextAccessor = null,
            ITenantContext? tenantContext = null)
        {
            _context = context;
            _httpContextAccessor = httpContextAccessor;
            _tenantContext = tenantContext;
        }

        private int? ResolveCollegeId()
        {
            if (_tenantContext?.CollegeId is > 0) return _tenantContext.CollegeId.Value;

            var claim = _httpContextAccessor?.HttpContext?.User?.FindFirst("CollegeId")?.Value
                     ?? _httpContextAccessor?.HttpContext?.User?.FindFirst("collegeId")?.Value;
            if (int.TryParse(claim, out int cid) && cid > 0) return cid;
            return null;
        }

        private static int? NormalizeCampusId(int? campusId) => (campusId.HasValue && campusId.Value > 0 && campusId.Value != 999999999) ? campusId.Value : null;

        private async Task<int> ResolveEffectiveCollegeIdAsync(int? campusId)
        {
            campusId = NormalizeCampusId(campusId);

            // Authoritative active tenant / caller claim always takes precedence over campus fallback
            var claimCid = ResolveCollegeId();
            if (claimCid.HasValue && claimCid.Value > 0) return claimCid.Value;

            var conn = await GetOpenConnectionAsync();
            if (campusId.HasValue && campusId.Value > 0)
            {
                var cid = await conn.QueryFirstOrDefaultAsync<int?>(
                    "SELECT `CollegeId` FROM `Campuses` WHERE `CampusId` = @CampusId LIMIT 1;",
                    new { CampusId = campusId.Value },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
                if (cid.HasValue && cid.Value > 0) return cid.Value;
            }

            if (_httpContextAccessor?.HttpContext?.User?.Identity?.IsAuthenticated == true)
            {
                return 0;
            }

            var firstTenantCollege = await conn.QueryFirstOrDefaultAsync<int?>(
                "SELECT `CollegeId` FROM `Colleges` WHERE `IsDeleted` = 0 ORDER BY `CollegeId` ASC LIMIT 1;",
                transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
            if (firstTenantCollege.HasValue && firstTenantCollege.Value > 0) return firstTenantCollege.Value;

            return 0;
        }

        private async Task<DbConnection> GetOpenConnectionAsync()
        {
            var conn = _context.Database.GetDbConnection();
            if (conn.State != ConnectionState.Open)
            {
                await _context.Database.OpenConnectionAsync();
            }
            return conn;
        }

        public async Task EnsureTableAndSeedsAsync()
        {
            await Task.CompletedTask;
        }

        public async Task EnsureCollegeSeriesSeededAsync(int collegeId, int? campusId)
        {
            var conn = await GetOpenConnectionAsync();
            var college = await conn.QueryFirstOrDefaultAsync<(string? CollegeName, string? CollegeCode)>(
                "SELECT CollegeName, CollegeCode FROM Colleges WHERE CollegeId = @CollegeId LIMIT 1;",
                new { CollegeId = collegeId },
                transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
            string acronym = SuperAdminRepository.DeriveCollegeAcronym(college.CollegeName, college.CollegeCode);

            string campusPrefix = "";
            if (campusId.HasValue && campusId.Value > 0)
            {
                var campus = await conn.QueryFirstOrDefaultAsync<(string? CampusCode, string? CampusName)>(
                    "SELECT CampusCode, CampusName FROM Campuses WHERE CampusId = @CampusId LIMIT 1;",
                    new { CampusId = campusId.Value },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
                if (!string.IsNullOrWhiteSpace(campus.CampusCode))
                {
                    campusPrefix = campus.CampusCode.Trim().ToUpperInvariant();
                    if (campusPrefix.Length > 4 && campusPrefix.Contains("-"))
                    {
                        campusPrefix = campusPrefix.Split('-')[0];
                    }
                }
                else if (!string.IsNullOrWhiteSpace(campus.CampusName))
                {
                    campusPrefix = SuperAdminRepository.DeriveCollegeAcronym(campus.CampusName, null);
                }
            }

            var admPrefix = string.IsNullOrWhiteSpace(campusPrefix) ? "ADM" : $"{campusPrefix}-ADM";
            var rollPrefix = campusPrefix;

            var seriesList = new[]
            {
                new { CollegeId = collegeId, SeriesCode = "TEACHING_STAFF_ID", SeriesName = "Teaching Staff ID", Prefix = $"{acronym}TCH", FormatPattern = "{PREFIX}{SEQ}", NumberLength = 4, StartNumber = 1, CurrentSequence = 0, Description = "Configure ID series for Professors, Lecturers and Teaching staff.", CampusId = campusId, IsActive = 1 },
                new { CollegeId = collegeId, SeriesCode = "NON_TEACHING_STAFF_ID", SeriesName = "Non-Teaching Staff ID", Prefix = $"{acronym}NT", FormatPattern = "{PREFIX}{SEQ}", NumberLength = 4, StartNumber = 1, CurrentSequence = 0, Description = "Configure ID series for Administrative, Technical and Support staff.", CampusId = campusId, IsActive = 1 },
                new { CollegeId = collegeId, SeriesCode = "ROLL_NO", SeriesName = "Roll Number", Prefix = rollPrefix, FormatPattern = "{YY}{CAMPUS:2}{BOARD:1}{PROGRAM:1}{GROUP:1}{SEQ}", NumberLength = 4, StartNumber = 1, CurrentSequence = 0, Description = "Sequence resets uniquely per Campus + Board + Academic Year + Group + Program.", CampusId = campusId, IsActive = 1 },
                new { CollegeId = collegeId, SeriesCode = "ADMISSION_NO", SeriesName = "Admission No.", Prefix = admPrefix, FormatPattern = "{PREFIX}{SEQ}", NumberLength = 4, StartNumber = 1, CurrentSequence = 0, Description = "Configure admission number format for students.", CampusId = campusId, IsActive = 1 },
                new { CollegeId = collegeId, SeriesCode = "RECEIPT_NO", SeriesName = "Receipt No.", Prefix = "FEE", FormatPattern = "{CAMPUS}-{PREFIX}-{YYYYMMDD}-{SEQ}", NumberLength = 6, StartNumber = 1, CurrentSequence = 0, Description = "Configure receipt number format for fee collections.", CampusId = campusId, IsActive = 1 },
                new { CollegeId = collegeId, SeriesCode = "OFFER_LETTER_NO", SeriesName = "Staff Offer Letter Number", Prefix = $"{acronym}-OL", FormatPattern = "{CAMPUS}-{PREFIX}/{YEAR}/{SEQ}", NumberLength = 4, StartNumber = 1, CurrentSequence = 0, Description = "Official serial numbering sequence for institutional faculty & staff offer letters.", CampusId = campusId, IsActive = 1 },
                new { CollegeId = collegeId, SeriesCode = "TRANSFER_ORDER_NO", SeriesName = "Staff Transfer Order Number", Prefix = "TRF", FormatPattern = "{CAMPUS}-{PREFIX}/{YEAR}/{SEQ}", NumberLength = 4, StartNumber = 1, CurrentSequence = 0, Description = "Official serial numbering sequence for inter-campus faculty and staff transfer orders.", CampusId = campusId, IsActive = 1 },
                new { CollegeId = collegeId, SeriesCode = "EXAM_CODE", SeriesName = "Exam Code", Prefix = "EXAM", FormatPattern = "EXAM-{YEAR}-{SEQ}", NumberLength = 4, StartNumber = 1, CurrentSequence = 0, Description = "Configure code format for examination schedules and assessments.", CampusId = campusId, IsActive = 1 },
                new { CollegeId = collegeId, SeriesCode = "CERTIFICATE_NO", SeriesName = "Certificate Number", Prefix = "CERT-", FormatPattern = "{PREFIX}{YYYY}{SEQ}", NumberLength = 5, StartNumber = 1, CurrentSequence = 0, Description = "Official sequential numbering for Bonafide, Study, Conduct and Transfer Certificates.", CampusId = campusId, IsActive = 1 }
            };

            foreach (var s in seriesList)
            {
                await conn.ExecuteAsync(@"
                    INSERT INTO `NumberSeriesConfigurations` 
                    (`CollegeId`, `SeriesCode`, `SeriesName`, `Prefix`, `FormatPattern`, `NumberLength`, `StartNumber`, `CurrentSequence`, `Description`, `CampusId`, `IsActive`, `CreatedAt`, `UpdatedAt`)
                    SELECT @CollegeId, @SeriesCode, @SeriesName, @Prefix, @FormatPattern, @NumberLength, @StartNumber, @CurrentSequence, @Description, @CampusId, @IsActive, UTC_TIMESTAMP(), UTC_TIMESTAMP()
                    FROM DUAL
                    WHERE NOT EXISTS (
                        SELECT 1 FROM `NumberSeriesConfigurations` 
                        WHERE `CollegeId` = @CollegeId AND `SeriesCode` = @SeriesCode AND ((@CampusId IS NULL AND `CampusId` IS NULL) OR `CampusId` = @CampusId)
                    );", s, transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
            }
        }

        public async Task<IEnumerable<NumberSeriesConfiguration>> GetAllAsync(int? campusId = null, bool includeSubCounters = false)
        {
            campusId = NormalizeCampusId(campusId);
            var effectiveCollegeId = await ResolveEffectiveCollegeIdAsync(campusId);
            var conn = await GetOpenConnectionAsync();

            var sql = @"
                SELECT 
                    `Id`, `CollegeId`, `SeriesCode`, `SeriesName`, `Prefix`, `FormatPattern`, 
                    `NumberLength`, `StartNumber`, `CurrentSequence`, `Description`, 
                    `IsActive`, `CampusId`, `CreatedAt`, `UpdatedAt`
                FROM `NumberSeriesConfigurations`
                WHERE `CollegeId` = @collegeId
                  AND (@campusId IS NULL OR `CampusId` = @campusId OR `CampusId` IS NULL)
                  AND (@includeSubCounters = 1 OR `SeriesCode` NOT LIKE '%|%')
                ORDER BY `Id` ASC;";

            var result = (await conn.QueryAsync<NumberSeriesConfiguration>(
                sql,
                new { collegeId = effectiveCollegeId, campusId = campusId, includeSubCounters = includeSubCounters ? 1 : 0 },
                transaction: _context.Database.CurrentTransaction?.GetDbTransaction())).ToList();

            if (!result.Any(r => !r.SeriesCode.Contains('|')) ||
                (campusId.HasValue && !result.Any(r => r.CampusId == campusId.Value && !r.SeriesCode.Contains('|'))) ||
                !result.Any(r => string.Equals(r.SeriesCode, "CERTIFICATE_NO", StringComparison.OrdinalIgnoreCase) && (!campusId.HasValue || r.CampusId == campusId.Value)))
            {
                await EnsureCollegeSeriesSeededAsync(effectiveCollegeId, campusId);
                result = (await conn.QueryAsync<NumberSeriesConfiguration>(
                    sql,
                    new { collegeId = effectiveCollegeId, campusId = campusId, includeSubCounters = includeSubCounters ? 1 : 0 },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction())).ToList();
            }

            var deduped = result
                .GroupBy(x => x.SeriesCode, StringComparer.OrdinalIgnoreCase)
                .Select(g => g.OrderByDescending(x => campusId.HasValue && x.CampusId == campusId.Value)
                              .ThenByDescending(x => x.CampusId.HasValue)
                              .First())
                .ToList();

            return deduped;
        }

        public async Task<NumberSeriesConfiguration?> GetByCodeAsync(string seriesCode, int? campusId = null)
        {
            if (string.IsNullOrWhiteSpace(seriesCode)) return null;

            campusId = NormalizeCampusId(campusId);
            var effectiveCollegeId = await ResolveEffectiveCollegeIdAsync(campusId);
            var conn = await GetOpenConnectionAsync();

            var sql = @"
                SELECT 
                    `Id`, `CollegeId`, `SeriesCode`, `SeriesName`, `Prefix`, `FormatPattern`, 
                    `NumberLength`, `StartNumber`, `CurrentSequence`, `Description`, 
                    `IsActive`, `CampusId`, `CreatedAt`, `UpdatedAt`
                FROM `NumberSeriesConfigurations`
                WHERE `SeriesCode` = @seriesCode
                  AND `CollegeId` = @collegeId
                  AND (@campusId IS NULL OR `CampusId` = @campusId OR `CampusId` IS NULL)
                ORDER BY (CASE WHEN @campusId IS NOT NULL AND `CampusId` = @campusId THEN 1 WHEN `CampusId` IS NULL THEN 2 ELSE 3 END) ASC
                LIMIT 1;";

            var config = await conn.QueryFirstOrDefaultAsync<NumberSeriesConfiguration>(
                sql,
                new { seriesCode = seriesCode.Trim(), collegeId = effectiveCollegeId, campusId = campusId },
                transaction: _context.Database.CurrentTransaction?.GetDbTransaction());

            if (config == null)
            {
                await EnsureCollegeSeriesSeededAsync(effectiveCollegeId, campusId);
                config = await conn.QueryFirstOrDefaultAsync<NumberSeriesConfiguration>(
                    sql,
                    new { seriesCode = seriesCode.Trim(), collegeId = effectiveCollegeId, campusId = campusId },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
            }

            // Never fall back to CollegeId = 1 when series is missing for another college

            return config;
        }

        public async Task<NumberSeriesConfiguration?> UpdateByCodeAsync(
            string seriesCode,
            string prefix,
            string formatPattern,
            int numberLength,
            int startNumber,
            string? description,
            int? campusId = null,
            bool? isActive = null,
            string? seriesName = null,
            int? currentSequence = null)
        {
            campusId = NormalizeCampusId(campusId);
            var effectiveCollegeId = await ResolveEffectiveCollegeIdAsync(campusId);
            var conn = await GetOpenConnectionAsync();

            var existing = await GetByCodeAsync(seriesCode, campusId);
            if (existing == null || (campusId.HasValue && existing.CampusId != campusId.Value))
            {
                await EnsureCollegeSeriesSeededAsync(effectiveCollegeId, campusId);
                existing = await GetByCodeAsync(seriesCode, campusId);
            }

            if (existing != null)
            {
                int newSequence = existing.CurrentSequence;
                if (currentSequence.HasValue)
                {
                    newSequence = currentSequence.Value;
                }
                else if (startNumber > 0 && existing.StartNumber != startNumber && startNumber - 1 > existing.CurrentSequence)
                {
                    newSequence = startNumber - 1;
                }
                else if (startNumber > 0 && existing.CurrentSequence < startNumber - 1)
                {
                    newSequence = startNumber - 1;
                }

                var trimmedPrefix = prefix?.Trim() ?? string.Empty;
                var trimmedPattern = formatPattern?.Trim() ?? string.Empty;
                var normalizedLen = numberLength < 1 ? 4 : numberLength;
                var normalizedStart = startNumber < 1 ? 1 : startNumber;

                await conn.ExecuteAsync(@"
                    UPDATE `NumberSeriesConfigurations`
                    SET `Prefix` = @prefix,
                        `FormatPattern` = @formatPattern,
                        `NumberLength` = @numberLength,
                        `StartNumber` = @startNumber,
                        `CurrentSequence` = @currentSequence,
                        `Description` = COALESCE(@description, `Description`),
                        `SeriesName` = COALESCE(@seriesName, `SeriesName`),
                        `IsActive` = COALESCE(@isActive, `IsActive`),
                        `UpdatedAt` = UTC_TIMESTAMP()
                    WHERE `Id` = @id;",
                    new {
                        id = existing.Id,
                        prefix = trimmedPrefix,
                        formatPattern = trimmedPattern,
                        numberLength = normalizedLen,
                        startNumber = normalizedStart,
                        currentSequence = newSequence < 0 ? 0 : newSequence,
                        description = description?.Trim(),
                        seriesName = string.IsNullOrWhiteSpace(seriesName) ? null : seriesName.Trim(),
                        isActive = isActive.HasValue ? (isActive.Value ? 1 : 0) : (int?)null
                    },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());

                if (string.Equals(seriesCode?.Trim(), "ROLL_NO", StringComparison.OrdinalIgnoreCase) && campusId.HasValue)
                {
                    await conn.ExecuteAsync(@"
                        UPDATE `NumberSeriesConfigurations`
                        SET `Prefix` = @prefix,
                            `FormatPattern` = @formatPattern,
                            `NumberLength` = @numberLength,
                            `StartNumber` = @startNumber,
                            `UpdatedAt` = UTC_TIMESTAMP()
                        WHERE `CollegeId` = @collegeId
                          AND `CampusId` = @campusId
                          AND `SeriesCode` LIKE 'ROLL_NO|%';",
                        new {
                            collegeId = effectiveCollegeId,
                            campusId = campusId.Value,
                            prefix = trimmedPrefix,
                            formatPattern = trimmedPattern,
                            numberLength = normalizedLen,
                            startNumber = normalizedStart
                        },
                        transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
                }

                return await conn.QueryFirstOrDefaultAsync<NumberSeriesConfiguration>(
                    "SELECT * FROM `NumberSeriesConfigurations` WHERE `Id` = @id;",
                    new { id = existing.Id },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
            }

            return null;
        }

        public async Task<NumberSeriesConfiguration?> GenerateNextSequenceAsync(string seriesCode, int? campusId = null, string? baseSeriesCode = null)
        {
            campusId = NormalizeCampusId(campusId);
            var effectiveCollegeId = await ResolveEffectiveCollegeIdAsync(campusId);
            var conn = await GetOpenConnectionAsync();
            var ownsTransaction = _context.Database.CurrentTransaction == null;
            IDbContextTransaction? localTransaction = ownsTransaction ? await _context.Database.BeginTransactionAsync() : null;
            var dbTx = (_context.Database.CurrentTransaction ?? localTransaction)?.GetDbTransaction();

            try
            {
                var targetCode = seriesCode.Trim();
                var baseCode = string.IsNullOrWhiteSpace(baseSeriesCode) ? targetCode : baseSeriesCode.Trim();

                var existing = await GetByCodeAsync(targetCode, campusId);
                if (existing == null && targetCode != baseCode)
                {
                    existing = await GetByCodeAsync(baseCode, campusId);
                }

                if (existing == null || (campusId.HasValue && existing.CampusId != campusId.Value && targetCode == baseCode))
                {
                    await EnsureCollegeSeriesSeededAsync(effectiveCollegeId, campusId);
                    existing = await GetByCodeAsync(targetCode, campusId) ?? await GetByCodeAsync(baseCode, campusId);
                }

                if (existing == null)
                {
                    if (localTransaction != null) await localTransaction.CommitAsync();
                    return null;
                }

                // Acquire an exclusive row lock so concurrent callers serialize cleanly without gaps or duplicates.
                var lockedExisting = await conn.QueryFirstOrDefaultAsync<NumberSeriesConfiguration>(
                    "SELECT * FROM `NumberSeriesConfigurations` WHERE `Id` = @id FOR UPDATE;",
                    new { id = existing.Id },
                    transaction: dbTx);

                if (lockedExisting != null)
                {
                    existing = lockedExisting;
                }

                if (existing.SeriesCode != targetCode)
                {
                    await conn.ExecuteAsync(@"
                        INSERT INTO `NumberSeriesConfigurations`
                        (`CollegeId`, `SeriesCode`, `SeriesName`, `Prefix`, `FormatPattern`, `NumberLength`, `StartNumber`, `CurrentSequence`, `Description`, `CampusId`, `IsActive`, `CreatedAt`, `UpdatedAt`)
                        VALUES
                        (@collegeId, @seriesCode, @seriesName, @prefix, @formatPattern, @numberLength, @startNumber, @startNumber, @description, @campusId, 1, UTC_TIMESTAMP(), UTC_TIMESTAMP())
                        ON DUPLICATE KEY UPDATE
                            `CurrentSequence` = CASE WHEN `CurrentSequence` < `StartNumber` THEN `StartNumber` ELSE `CurrentSequence` + 1 END,
                            `UpdatedAt` = UTC_TIMESTAMP();",
                        new {
                            collegeId = effectiveCollegeId,
                            seriesCode = targetCode,
                            seriesName = $"{existing.SeriesName} - Scoped",
                            prefix = existing.Prefix,
                            formatPattern = existing.FormatPattern,
                            numberLength = existing.NumberLength,
                            startNumber = existing.StartNumber,
                            description = existing.Description,
                            campusId = campusId
                        },
                        transaction: dbTx);

                    var scopedResult = await conn.QueryFirstOrDefaultAsync<NumberSeriesConfiguration>(
                        "SELECT * FROM `NumberSeriesConfigurations` WHERE `CollegeId` = @collegeId AND `SeriesCode` = @seriesCode AND ((@campusId IS NULL AND `CampusId` IS NULL) OR `CampusId` = @campusId) LIMIT 1;",
                        new { collegeId = effectiveCollegeId, seriesCode = targetCode, campusId = campusId },
                        transaction: dbTx);

                    if (localTransaction != null) await localTransaction.CommitAsync();
                    return scopedResult;
                }

                await conn.ExecuteAsync(@"
                    UPDATE `NumberSeriesConfigurations`
                    SET `CurrentSequence` = CASE WHEN `CurrentSequence` < `StartNumber` THEN `StartNumber` ELSE `CurrentSequence` + 1 END,
                        `UpdatedAt` = UTC_TIMESTAMP()
                    WHERE `Id` = @id;",
                    new { id = existing.Id },
                    transaction: dbTx);

                var updated = await conn.QueryFirstOrDefaultAsync<NumberSeriesConfiguration>(
                    "SELECT * FROM `NumberSeriesConfigurations` WHERE `Id` = @id;",
                    new { id = existing.Id },
                    transaction: dbTx);

                if (localTransaction != null) await localTransaction.CommitAsync();
                return updated;
            }
            catch
            {
                if (localTransaction != null)
                {
                    await localTransaction.RollbackAsync();
                }
                throw;
            }
            finally
            {
                if (localTransaction != null)
                {
                    await localTransaction.DisposeAsync();
                }
            }
        }

        public async Task<bool> RollbackSequenceIfMatchesAsync(string seriesCode, int expectedSequence, int? campusId = null)
        {
            if (string.IsNullOrWhiteSpace(seriesCode) || expectedSequence <= 0) return false;

            campusId = NormalizeCampusId(campusId);
            var existing = await GetByCodeAsync(seriesCode.Trim(), campusId);
            if (existing == null || existing.CurrentSequence != expectedSequence) return false;

            var conn = await GetOpenConnectionAsync();
            var rows = await conn.ExecuteAsync(@"
                UPDATE `NumberSeriesConfigurations`
                SET `CurrentSequence` = GREATEST(0, `CurrentSequence` - 1),
                    `UpdatedAt` = UTC_TIMESTAMP()
                WHERE `Id` = @id
                  AND `CurrentSequence` = @expectedSequence;",
                new { id = existing.Id, expectedSequence },
                transaction: _context.Database.CurrentTransaction?.GetDbTransaction());

            return rows > 0;
        }

        private static (string Name, string Prefix, string Pattern, int Length, int Start) GetDefaultSeriesDefinition(string code)
        {
            var normalized = code.ToUpperInvariant().Trim();
            return normalized switch
            {
                "CERTIFICATE_NO" or "CERTIFICATE_NUMBER" => ("Certificate Number", "CERT-", "{PREFIX}{YYYY}{SEQ}", 5, 1),
                "ADMISSION_NO" => ("Admission Number", "ADM", "{CAMPUS}-{PREFIX}-{YY}-{SEQ}", 4, 1),
                "TEACHING_STAFF_ID" => ("Teaching Staff ID", "TCH", "{PREFIX}{SEQ}", 4, 1),
                "NON_TEACHING_STAFF_ID" => ("Non-Teaching Staff ID", "NT", "{PREFIX}{SEQ}", 4, 1),
                "EMPLOYEE_ID" => ("Employee ID", "EMP", "{PREFIX}{SEQ}", 4, 1),
                "ROLL_NO" => ("Student Roll Number", "R", "{YY}{CAMPUS:2}{BOARD:1}{PROGRAM:1}{GROUP:1}{SEQ}", 4, 1),
                "RECEIPT_NO" => ("Fee Receipt Number", "FEE", "{CAMPUS}-{PREFIX}-{YYYYMMDD}-{SEQ}", 6, 1),
                "OFFER_LETTER_NO" => ("Staff Offer Letter Number", "OL", "{CAMPUS}-{PREFIX}/{YEAR}/{SEQ}", 4, 1),
                "TRANSFER_ORDER_NO" => ("Staff Transfer Order Number", "TRF", "{CAMPUS}-{PREFIX}/{YEAR}/{SEQ}", 4, 1),
                "STUDENT_ID" => ("Student ID", "STU", "{PREFIX}{SEQ}", 5, 1),
                "EXAM_CODE" => ("Exam Code", "EXM", "{GROUP}-{TYPE}-{YEAR}", 4, 1),
                _ => (code, code.Substring(0, Math.Min(4, code.Length)).ToUpperInvariant(), "{PREFIX}{SEQ}", 4, 1)
            };
        }

        public async Task<int> GetMaxSequenceForBaseSeriesAsync(string baseSeriesCode, int? campusId = null, string? board = null, string? academicYear = null)
        {
            campusId = NormalizeCampusId(campusId);
            var effectiveCollegeId = await ResolveEffectiveCollegeIdAsync(campusId);
            var conn = await GetOpenConnectionAsync();

            var sql = @"
                SELECT COALESCE(MAX(`CurrentSequence`), 0)
                FROM `NumberSeriesConfigurations`
                WHERE `CollegeId` = @collegeId
                  AND (`SeriesCode` = @baseCode OR `SeriesCode` LIKE CONCAT(@baseCode, '|%'))
                  AND ((@campusId IS NULL AND `CampusId` IS NULL) OR `CampusId` = @campusId);";

            var maxSeq = await conn.ExecuteScalarAsync<int?>(
                sql,
                new { collegeId = effectiveCollegeId, baseCode = baseSeriesCode.Trim(), campusId = campusId },
                transaction: _context.Database.CurrentTransaction?.GetDbTransaction());

            return maxSeq ?? 0;
        }

        public async Task<bool> DeleteByCodeAsync(string seriesCode, int? campusId = null)
        {
            campusId = NormalizeCampusId(campusId);
            var effectiveCollegeId = await ResolveEffectiveCollegeIdAsync(campusId);
            var conn = await GetOpenConnectionAsync();

            var affected = await conn.ExecuteAsync(@"
                DELETE FROM `NumberSeriesConfigurations`
                WHERE `SeriesCode` = @seriesCode
                  AND `CollegeId` = @collegeId
                  AND (@campusId IS NULL OR `CampusId` = @campusId);",
                new { seriesCode = seriesCode.Trim(), collegeId = effectiveCollegeId, campusId = campusId },
                transaction: _context.Database.CurrentTransaction?.GetDbTransaction());

            return affected > 0;
        }

        public async Task<CollegeManagement.API.DTOs.Settings.GenerateNumberSeriesRequestDto> HydrateContextMetadataAsync(CollegeManagement.API.DTOs.Settings.GenerateNumberSeriesRequestDto? context, int? campusId)
        {
            var ctx = context ?? new CollegeManagement.API.DTOs.Settings.GenerateNumberSeriesRequestDto();
            campusId = NormalizeCampusId(campusId ?? ctx.CampusId);
            var conn = await GetOpenConnectionAsync();

            // 1. Campus resolution
            if (campusId.HasValue && campusId.Value > 0)
            {
                ctx.CampusId = campusId.Value;
                var campus = await conn.QueryFirstOrDefaultAsync<(string? CampusCode, string? CampusName)>(
                    "SELECT CampusCode, CampusName FROM Campuses WHERE CampusId = @CampusId LIMIT 1;",
                    new { CampusId = campusId.Value },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
                if (string.IsNullOrWhiteSpace(ctx.CampusCode))
                {
                    if (!string.IsNullOrWhiteSpace(campus.CampusCode))
                    {
                        ctx.CampusCode = campus.CampusCode.Trim().ToUpperInvariant();
                    }
                    else if (!string.IsNullOrWhiteSpace(campus.CampusName))
                    {
                        ctx.CampusCode = SuperAdminRepository.DeriveCollegeAcronym(campus.CampusName, null);
                    }
                }
                if (string.IsNullOrWhiteSpace(ctx.Campus) && !string.IsNullOrWhiteSpace(campus.CampusName))
                {
                    ctx.Campus = campus.CampusName.Trim();
                }
            }

            // 2. Board resolution
            if ((!ctx.BoardId.HasValue || ctx.BoardId.Value <= 0) && !string.IsNullOrWhiteSpace(ctx.Board) && int.TryParse(ctx.Board.Trim(), out int parsedBoardId) && parsedBoardId > 0)
            {
                ctx.BoardId = parsedBoardId;
                ctx.Board = null;
            }
            if (ctx.BoardId.HasValue && ctx.BoardId.Value > 0 && (string.IsNullOrWhiteSpace(ctx.BoardCode) || string.IsNullOrWhiteSpace(ctx.Board)))
            {
                var board = await conn.QueryFirstOrDefaultAsync<(string? BoardCode, string? BoardName)>(
                    "SELECT BoardCode, BoardName FROM Boards WHERE BoardId = @BoardId LIMIT 1;",
                    new { BoardId = ctx.BoardId.Value },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
                if (!string.IsNullOrWhiteSpace(board.BoardCode)) ctx.BoardCode = board.BoardCode.Trim().ToUpperInvariant();
                if (!string.IsNullOrWhiteSpace(board.BoardName)) ctx.Board = board.BoardName.Trim();
            }

            // 3. Academic Year resolution
            if ((!ctx.AcademicYearId.HasValue || ctx.AcademicYearId.Value <= 0) && !string.IsNullOrWhiteSpace(ctx.AcademicYear) && int.TryParse(ctx.AcademicYear.Trim(), out int parsedAyId) && parsedAyId > 0)
            {
                ctx.AcademicYearId = parsedAyId;
                ctx.AcademicYear = null;
            }
            if (ctx.AcademicYearId.HasValue && ctx.AcademicYearId.Value > 0 && string.IsNullOrWhiteSpace(ctx.AcademicYear))
            {
                var year = await conn.QueryFirstOrDefaultAsync<string>(
                    "SELECT AcademicYearName FROM AcademicYears WHERE AcademicYearId = @YearId LIMIT 1;",
                    new { YearId = ctx.AcademicYearId.Value },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
                if (!string.IsNullOrWhiteSpace(year)) ctx.AcademicYear = year.Trim();
            }

            // 4. Group resolution
            if (ctx.GroupId.HasValue && ctx.GroupId.Value > 0 && (string.IsNullOrWhiteSpace(ctx.GroupCode) || string.IsNullOrWhiteSpace(ctx.Group)))
            {
                var grp = await conn.QueryFirstOrDefaultAsync<(string? GroupCode, string? GroupName)>(
                    "SELECT GroupCode, GroupName FROM `Groups` WHERE GroupId = @GroupId LIMIT 1;",
                    new { GroupId = ctx.GroupId.Value },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
                if (!string.IsNullOrWhiteSpace(grp.GroupCode)) ctx.GroupCode = grp.GroupCode.Trim().ToUpperInvariant();
                if (!string.IsNullOrWhiteSpace(grp.GroupName)) ctx.Group = grp.GroupName.Trim().ToUpperInvariant();
            }

            // 5. Program resolution
            if (ctx.ProgramId.HasValue && ctx.ProgramId.Value > 0 && string.IsNullOrWhiteSpace(ctx.Program))
            {
                var prg = await conn.QueryFirstOrDefaultAsync<string>(
                    "SELECT ProgramName FROM Programs WHERE ProgramId = @ProgramId LIMIT 1;",
                    new { ProgramId = ctx.ProgramId.Value },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
                if (!string.IsNullOrWhiteSpace(prg)) ctx.Program = prg.Trim().ToUpperInvariant();
            }

            // 6. Level resolution
            if (ctx.AcademicLevelId.HasValue && ctx.AcademicLevelId.Value > 0 && (string.IsNullOrWhiteSpace(ctx.LevelCode) || string.IsNullOrWhiteSpace(ctx.Level)))
            {
                var lvl = await conn.QueryFirstOrDefaultAsync<(string? LevelCode, string? LevelName)>(
                    "SELECT LevelCode, LevelName FROM AcademicLevels WHERE AcademicLevelId = @LevelId LIMIT 1;",
                    new { LevelId = ctx.AcademicLevelId.Value },
                    transaction: _context.Database.CurrentTransaction?.GetDbTransaction());
                if (!string.IsNullOrWhiteSpace(lvl.LevelCode)) ctx.LevelCode = lvl.LevelCode.Trim().ToUpperInvariant();
                if (!string.IsNullOrWhiteSpace(lvl.LevelName)) ctx.Level = lvl.LevelName.Trim();
            }

            return ctx;
        }
    }
}
