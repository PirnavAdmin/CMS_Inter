using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Dapper;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Certificate;
using CollegeManagement.API.Repositories.Interfaces;

namespace CollegeManagement.API.Repositories.Implementations;

public class CertificateRepository : ICertificateRepository
{
    private readonly DatabaseContext _database;
    private readonly Microsoft.AspNetCore.Http.IHttpContextAccessor? _httpContextAccessor;
    private readonly Microsoft.Extensions.Logging.ILogger<CertificateRepository> _logger;

    public CertificateRepository(
        DatabaseContext database,
        Microsoft.AspNetCore.Http.IHttpContextAccessor? httpContextAccessor = null,
        Microsoft.Extensions.Logging.ILogger<CertificateRepository>? logger = null)
    {
        _database = database;
        _httpContextAccessor = httpContextAccessor;
        _logger = logger ?? Microsoft.Extensions.Logging.Abstractions.NullLogger<CertificateRepository>.Instance;
    }

    private int? ResolveCollegeId()
    {
        var claim = _httpContextAccessor?.HttpContext?.User?.FindFirst("CollegeId")?.Value
                 ?? _httpContextAccessor?.HttpContext?.User?.FindFirst("collegeId")?.Value;
        if (int.TryParse(claim, out int cid) && cid > 0) return cid;
        return null;
    }

    // =========================================================
    // GET ALL (100% Stored Procedure with Multi-Tenancy & Filters)
    // =========================================================
    public async Task<IReadOnlyList<CertificateResponseDto>> GetAllAsync(
        string? search = null,
        string? status = null,
        string? certificateType = null,
        int? campusId = null,
        int? boardId = null,
        int? academicYearId = null,
        CancellationToken ct = default)
    {
        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_Search", search?.Trim(), DbType.String);
        parameters.Add("p_Status", status?.Trim(), DbType.String);
        parameters.Add("p_CertificateType", certificateType?.Trim(), DbType.String);
        parameters.Add("p_CampusId", campusId, DbType.Int32);
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
        parameters.Add("p_CollegeId", ResolveCollegeId(), DbType.Int32);

        try
        {
            var rawRows = await connection.QueryAsync<dynamic>(new CommandDefinition(
                "sp_GetCertificates",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return rawRows.Select(MapDynamicToDto).ToList();
        }
        catch (OperationCanceledException)
        {
            return new List<CertificateResponseDto>();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.GetAllAsync] Error: {Message}", ex.Message);
            return new List<CertificateResponseDto>();
        }
    }

    // =========================================================
    // GET BY ID
    // =========================================================
    public async Task<CertificateResponseDto?> GetByIdAsync(
        int id,
        CancellationToken ct = default)
    {
        if (id <= 0 || ct.IsCancellationRequested) return null;

        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_CertificateId", id, DbType.Int32);

        try
        {
            var row = await connection.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(
                "sp_GetCertificateById",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return row == null ? null : MapDynamicToDto(row);
        }
        catch (OperationCanceledException)
        {
            return null;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.GetByIdAsync] Error: {Message}", ex.Message);
            return null;
        }
    }

    // =========================================================
    // GET BY CERTIFICATE NUMBER
    // =========================================================
    public async Task<CertificateResponseDto?> GetByCertificateNumberAsync(
        string certificateNumber,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(certificateNumber)) return null;

        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_CertificateNumber", certificateNumber.Trim(), DbType.String);

        try
        {
            var row = await connection.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(
                "sp_GetCertificateByCertificateNo",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return row == null ? null : MapDynamicToDto(row);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.GetByCertificateNumberAsync] Error: {Message}", ex.Message);
            return null;
        }
    }

    // =========================================================
    // GET CERTIFICATE PREVIEW (Fully Hydrated Template & Data)
    // =========================================================
    public async Task<CertificatePreviewResponseDto?> GetPreviewAsync(
        int id,
        CancellationToken ct = default)
    {
        if (id <= 0 || ct.IsCancellationRequested) return null;

        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_CertificateId", id, DbType.Int32);

        try
        {
            var row = await connection.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(
                "sp_GetCertificatePreviewData",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            if (row == null) return null;

            var dict = (IDictionary<string, object>)row;

            int certId = id;
            if (dict.ContainsKey("CertificateId") && dict["CertificateId"] != null)
                certId = Convert.ToInt32(dict["CertificateId"]);
            else if (dict.ContainsKey("Id") && dict["Id"] != null)
                certId = Convert.ToInt32(dict["Id"]);

            string certNo = dict.ContainsKey("CertificateNumber") && dict["CertificateNumber"] != null
                ? dict["CertificateNumber"].ToString()!
                : (dict.ContainsKey("CertificateNo") && dict["CertificateNo"] != null ? dict["CertificateNo"].ToString()! : $"CERT-{certId}");

            int studentId = dict.ContainsKey("StudentId") && dict["StudentId"] != null ? Convert.ToInt32(dict["StudentId"]) : 0;
            string studentName = dict.ContainsKey("Hydrated_StudentName") && dict["Hydrated_StudentName"] != null ? dict["Hydrated_StudentName"].ToString()!.Trim() : "";
            string admissionNo = dict.ContainsKey("Hydrated_AdmissionNo") && dict["Hydrated_AdmissionNo"] != null ? dict["Hydrated_AdmissionNo"].ToString()!.Trim() : "";

            if (string.IsNullOrWhiteSpace(studentName) && !string.IsNullOrWhiteSpace(admissionNo))
                studentName = admissionNo;
            if (string.IsNullOrWhiteSpace(studentName)) studentName = "Student";
            
            int? campusId = dict.ContainsKey("CampusId") && dict["CampusId"] != null ? Convert.ToInt32(dict["CampusId"]) : null;

            string rawFather = dict.ContainsKey("Hydrated_FatherName") && dict["Hydrated_FatherName"] != null ? dict["Hydrated_FatherName"].ToString()!.Trim() : "";
            string fatherName = !string.IsNullOrWhiteSpace(rawFather) 
                && !rawFather.Equals("Parent Name", StringComparison.OrdinalIgnoreCase) 
                && !rawFather.EndsWith("Father", StringComparison.OrdinalIgnoreCase) 
                && !rawFather.Equals("string", StringComparison.OrdinalIgnoreCase)
                && !rawFather.Equals("null", StringComparison.OrdinalIgnoreCase)
                ? rawFather
                : DeriveFatherName(studentName);

            string motherName = dict.ContainsKey("Hydrated_MotherName") && dict["Hydrated_MotherName"] != null ? dict["Hydrated_MotherName"].ToString()!.Trim() : "Anita Devi";
            string rollNo = dict.ContainsKey("Hydrated_RollNo") && dict["Hydrated_RollNo"] != null ? dict["Hydrated_RollNo"].ToString()!.Trim() : "";
            if (string.IsNullOrWhiteSpace(rollNo)) rollNo = admissionNo;

            string groupName = dict.ContainsKey("Hydrated_GroupName") && dict["Hydrated_GroupName"] != null ? dict["Hydrated_GroupName"].ToString()!.Trim() : "MPC";
            if (string.IsNullOrWhiteSpace(groupName)) groupName = "MPC";

            string academicLevel = dict.ContainsKey("Hydrated_AcademicLevel") && dict["Hydrated_AcademicLevel"] != null ? dict["Hydrated_AcademicLevel"].ToString()!.Trim() : "1st Year";
            if (string.IsNullOrWhiteSpace(academicLevel)) academicLevel = "1st Year";

            string academicYear = dict.ContainsKey("Hydrated_AcademicYear") && dict["Hydrated_AcademicYear"] != null ? dict["Hydrated_AcademicYear"].ToString()!.Trim() : "2026-2027";
            if (string.IsNullOrWhiteSpace(academicYear)) academicYear = "2026-2027";

            string boardName = dict.ContainsKey("Hydrated_BoardName") && dict["Hydrated_BoardName"] != null ? dict["Hydrated_BoardName"].ToString()!.Trim() : "Board of Intermediate Education, Andhra Pradesh (BIEAP)";
            string sectionName = dict.ContainsKey("Hydrated_SectionName") && dict["Hydrated_SectionName"] != null ? dict["Hydrated_SectionName"].ToString()!.Trim() : "A";
            string medium = dict.ContainsKey("Hydrated_Medium") && dict["Hydrated_Medium"] != null ? dict["Hydrated_Medium"].ToString()!.Trim() : "English";
            string nationality = dict.ContainsKey("Hydrated_Nationality") && dict["Hydrated_Nationality"] != null ? dict["Hydrated_Nationality"].ToString()!.Trim() : "Indian";
            string religion = dict.ContainsKey("Hydrated_Religion") && dict["Hydrated_Religion"] != null ? dict["Hydrated_Religion"].ToString()!.Trim() : "Hindu";
            string caste = dict.ContainsKey("Hydrated_Caste") && dict["Hydrated_Caste"] != null ? dict["Hydrated_Caste"].ToString()!.Trim() : "General";

            string certType = dict.ContainsKey("CertificateType") && dict["CertificateType"] != null ? dict["CertificateType"].ToString()!.Trim() : "Bonafide Certificate";
            string rawPurpose = dict.ContainsKey("Purpose") && dict["Purpose"] != null ? dict["Purpose"].ToString()!.Trim() : "";
            string purpose = !string.IsNullOrWhiteSpace(rawPurpose) 
                && !rawPurpose.Equals("purpose", StringComparison.OrdinalIgnoreCase) 
                && !rawPurpose.Equals("string", StringComparison.OrdinalIgnoreCase) 
                && !rawPurpose.Equals("null", StringComparison.OrdinalIgnoreCase)
                ? rawPurpose
                : "Higher Education / Official Purpose";
            string remarks = dict.ContainsKey("Remarks") && dict["Remarks"] != null ? dict["Remarks"].ToString()!.Trim() : "";
            string status = dict.ContainsKey("Status") && dict["Status"] != null ? dict["Status"].ToString()!.Trim() : "Generated";
            string issuedBy = dict.ContainsKey("IssuedBy") && dict["IssuedBy"] != null ? dict["IssuedBy"].ToString()!.Trim() : "Dr. S. K. Rao (Principal)";

            DateTime reqDate = DateTime.UtcNow;
            if (dict.ContainsKey("RequestDate") && dict["RequestDate"] is DateTime rdt) reqDate = rdt;
            else if (dict.ContainsKey("CreatedAt") && dict["CreatedAt"] is DateTime cdt) reqDate = cdt;

            DateTime issDate = reqDate;
            if (dict.ContainsKey("IssueDate") && dict["IssueDate"] is DateTime idt) issDate = idt;

            string dobStr = "14/08/2008";
            if (dict.ContainsKey("Hydrated_Dob") && dict["Hydrated_Dob"] is DateTime dobDt) dobStr = dobDt.ToString("dd/MM/yyyy");

            string admissionDateStr = "10/06/2025";
            if (dict.ContainsKey("Hydrated_AdmissionDate") && dict["Hydrated_AdmissionDate"] is DateTime admDt) admissionDateStr = admDt.ToString("dd/MM/yyyy");

            string gender = dict.ContainsKey("Hydrated_Gender") && dict["Hydrated_Gender"] != null ? dict["Hydrated_Gender"].ToString()!.Trim() : "";
            string bloodGroup = dict.ContainsKey("Hydrated_BloodGroup") && dict["Hydrated_BloodGroup"] != null ? dict["Hydrated_BloodGroup"].ToString()!.Trim() : "O+";
            string mobile = dict.ContainsKey("Hydrated_Mobile") && dict["Hydrated_Mobile"] != null ? dict["Hydrated_Mobile"].ToString()!.Trim() : "";

            int? resolvedCampusId = dict.ContainsKey("CampusId") && dict["CampusId"] != null ? Convert.ToInt32(dict["CampusId"]) : campusId;

            // 2. Fetch template settings using stored procedure
            string canonicalType = "Bonafide Certificate";
            string codeGuess = "certificate-bonafide";
            string shortCode = "BC";
            string defaultTitle = certType;
            string defaultBorder = "#1e3a8a";
            string defaultBadgeBg = "#1e3a8a";
            string defaultOrientation = "Landscape";

            if (certType.Contains("Conduct", StringComparison.OrdinalIgnoreCase))
            {
                canonicalType = "Conduct Certificate";
                codeGuess = "certificate-conduct";
                shortCode = "CC";
                defaultTitle = "Conduct Certificate";
                defaultBorder = "#991b1b";
                defaultBadgeBg = "#991b1b";
                defaultOrientation = "Landscape";
            }
            else if (certType.Contains("Study", StringComparison.OrdinalIgnoreCase) && !certType.Contains("Bonafide", StringComparison.OrdinalIgnoreCase))
            {
                canonicalType = "Study Certificate";
                codeGuess = "certificate-study";
                shortCode = "SC";
                defaultTitle = "Study Certificate";
                defaultBorder = "#15803d";
                defaultBadgeBg = "#15803d";
                defaultOrientation = "Landscape";
            }
            else if (certType.Contains("Bonafide", StringComparison.OrdinalIgnoreCase))
            {
                canonicalType = "Bonafide Certificate";
                codeGuess = "certificate-bonafide";
                shortCode = "BC";
                defaultTitle = "Bonafide Certificate";
                defaultBorder = "#1e3a8a";
                defaultBadgeBg = "#1e3a8a";
                defaultOrientation = "Landscape";
            }
            else if (certType.Contains("Transfer", StringComparison.OrdinalIgnoreCase) || certType.Contains("TC", StringComparison.OrdinalIgnoreCase))
            {
                canonicalType = "Transfer Certificate";
                codeGuess = "certificate-transfer";
                shortCode = "TC";
                defaultTitle = "Transfer Certificate (TC)";
                defaultBorder = "#b45309";
                defaultBadgeBg = "#b45309";
                defaultOrientation = "Landscape";
            }
            else if (certType.Contains("Other", StringComparison.OrdinalIgnoreCase))
            {
                canonicalType = "Others";
                codeGuess = "certificate-others";
                shortCode = "OC";
                defaultTitle = "Other Certificate";
                defaultBorder = "#0f766e";
                defaultBadgeBg = "#0f766e";
                defaultOrientation = "Landscape";
            }

            var tParams = new DynamicParameters();
            int? resolvedCollegeId = dict.ContainsKey("CollegeId") && dict["CollegeId"] != null && dict["CollegeId"] != DBNull.Value
                ? Convert.ToInt32(dict["CollegeId"])
                : (int?)null;

            string collegeName = string.Empty;
            string collegeCode = string.Empty;
            string campusName = string.Empty;
            string campusAddress = string.Empty;

            if (resolvedCampusId.HasValue && resolvedCampusId.Value > 0)
            {
                var campusInfo = await connection.QueryFirstOrDefaultAsync<(int CollegeId, string? CampusName, string? Address)>(
                    new CommandDefinition(
                        "SELECT CollegeId, CampusName, Address FROM `Campuses` WHERE `CampusId` = @campusId LIMIT 1;",
                        new { campusId = resolvedCampusId.Value },
                        cancellationToken: ct));

                if (campusInfo.CollegeId > 0 && (!resolvedCollegeId.HasValue || resolvedCollegeId.Value <= 0))
                    resolvedCollegeId = campusInfo.CollegeId;
                campusName = campusInfo.CampusName?.Trim() ?? string.Empty;
                campusAddress = campusInfo.Address?.Trim() ?? string.Empty;
            }

            if (resolvedCollegeId.HasValue && resolvedCollegeId.Value > 0)
            {
                var collegeInfo = await connection.QueryFirstOrDefaultAsync<(string? CollegeName, string? CollegeCode)>(
                    new CommandDefinition(
                        "SELECT CollegeName, CollegeCode FROM `Colleges` WHERE `CollegeId` = @collegeId LIMIT 1;",
                        new { collegeId = resolvedCollegeId.Value },
                        cancellationToken: ct));

                collegeName = collegeInfo.CollegeName?.Trim() ?? string.Empty;
                collegeCode = collegeInfo.CollegeCode?.Trim() ?? string.Empty;

                if (string.IsNullOrWhiteSpace(campusName) && string.IsNullOrWhiteSpace(campusAddress))
                {
                    var hqInfo = await connection.QueryFirstOrDefaultAsync<(string? CampusName, string? Address)>(
                        new CommandDefinition(
                            "SELECT CampusName, Address FROM `Campuses` WHERE `CollegeId` = @collegeId ORDER BY IsHQ DESC, CampusId ASC LIMIT 1;",
                            new { collegeId = resolvedCollegeId.Value },
                            cancellationToken: ct));

                    campusName = hqInfo.CampusName?.Trim() ?? string.Empty;
                    campusAddress = hqInfo.Address?.Trim() ?? string.Empty;
                }
            }

            if (string.IsNullOrWhiteSpace(collegeName)) collegeName = "College";
            if (string.IsNullOrWhiteSpace(campusAddress)) campusAddress = !string.IsNullOrWhiteSpace(campusName) ? campusName : "Campus";
            string resolvedPlace = ExtractPlaceFromAddress(campusAddress, campusName);

            tParams.Add("p_ShortCode", shortCode, DbType.String);
            tParams.Add("p_CodeGuess", codeGuess, DbType.String);
            tParams.Add("p_CanonicalType", canonicalType, DbType.String);
            tParams.Add("p_RawType", certType.Trim(), DbType.String);
            tParams.Add("p_CampusId", resolvedCampusId, DbType.Int32);
            tParams.Add("p_CollegeId", resolvedCollegeId, DbType.Int32);

            var dbTemplate = await connection.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(
                "sp_GetTemplateForCertificate",
                tParams,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            string templateCode = shortCode;
            string templateTitle = defaultTitle;
            string rawBody = "";
            string borderColor = defaultBorder;
            string badgeBgColor = defaultBadgeBg;
            string badgeTextColor = "#ffffff";
            string orientation = defaultOrientation;

            if (dbTemplate != null)
            {
                var tDict = (IDictionary<string, object>)dbTemplate;
                if (tDict.ContainsKey("TemplateCode") && tDict["TemplateCode"] != null)
                    templateCode = tDict["TemplateCode"].ToString()!;
                if (tDict.ContainsKey("Title") && tDict["Title"] != null)
                {
                    var tTitle = tDict["Title"].ToString()!;
                    if (!string.IsNullOrWhiteSpace(tTitle))
                    {
                        if (tTitle.Equals("BC", StringComparison.OrdinalIgnoreCase)) templateTitle = "Bonafide Certificate";
                        else if (tTitle.Equals("SC", StringComparison.OrdinalIgnoreCase)) templateTitle = "Study Certificate";
                        else if (tTitle.Equals("CC", StringComparison.OrdinalIgnoreCase)) templateTitle = "Conduct Certificate";
                        else if (tTitle.Equals("TC", StringComparison.OrdinalIgnoreCase)) templateTitle = "Transfer Certificate (TC)";
                        else if (tTitle.Equals("OC", StringComparison.OrdinalIgnoreCase)) templateTitle = "Other Certificate";
                        else templateTitle = tTitle;
                    }
                }
                if (tDict.ContainsKey("ContentBody") && tDict["ContentBody"] != null)
                {
                    var bodyCandidate = tDict["ContentBody"].ToString()!;
                    if (!bodyCandidate.Contains("<table", StringComparison.OrdinalIgnoreCase) && !bodyCandidate.Contains("1. Name of the Pupil", StringComparison.OrdinalIgnoreCase))
                    {
                        rawBody = bodyCandidate;
                    }
                }
                if (tDict.ContainsKey("Orientation") && tDict["Orientation"] != null && !string.IsNullOrWhiteSpace(tDict["Orientation"].ToString()))
                {
                    var orientVal = tDict["Orientation"].ToString()!;
                    if (orientVal.Equals("Landscape", StringComparison.OrdinalIgnoreCase) || orientVal.Equals("Portrait", StringComparison.OrdinalIgnoreCase))
                        orientation = orientVal;
                }
                if (tDict.ContainsKey("BorderColor") && tDict["BorderColor"] != null && !string.IsNullOrWhiteSpace(tDict["BorderColor"].ToString()))
                    borderColor = tDict["BorderColor"].ToString()!;
                if (tDict.ContainsKey("BadgeBgColor") && tDict["BadgeBgColor"] != null && !string.IsNullOrWhiteSpace(tDict["BadgeBgColor"].ToString()))
                    badgeBgColor = tDict["BadgeBgColor"].ToString()!;
                else
                    badgeBgColor = borderColor;
            }

            // Standard fallback bodies matching Settings Templates
            if (string.IsNullOrWhiteSpace(rawBody))
            {
                if (templateCode.Contains("BONAFIDE", StringComparison.OrdinalIgnoreCase) || certType.Contains("Bonafide", StringComparison.OrdinalIgnoreCase) || templateCode == "BC")
                {
                    rawBody = "This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}) bearing Admission Number {{admission_no}} is a bonafide student of {{college_name}}, {{place}}. He/She is studying in {{group_name}} Group, {{academic_level}}, Section {{section}} during the academic year {{academic_year}}.";
                }
                else if (templateCode.Contains("STUDY", StringComparison.OrdinalIgnoreCase) || certType.Contains("Study", StringComparison.OrdinalIgnoreCase) || templateCode == "SC")
                {
                    rawBody = "This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}) bearing Admission Number {{admission_no}} has studied in this college during the period from {{study_from}} to {{study_to}} in {{group_name}} Group (Section {{section}}) and appeared for the Intermediate Public Examination conducted by the {{board_name}}.";
                }
                else if (templateCode.Contains("CONDUCT", StringComparison.OrdinalIgnoreCase) || certType.Contains("Conduct", StringComparison.OrdinalIgnoreCase) || templateCode == "CC")
                {
                    rawBody = "This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}) bearing Admission Number {{admission_no}} has been a student of this college during the academic year(s) {{academic_year}} (Section {{section}}).\nTo the best of our knowledge and records, his/her conduct and character have been Good.";
                }
                else if (templateCode.Contains("TRANSFER", StringComparison.OrdinalIgnoreCase) || certType.Contains("Transfer", StringComparison.OrdinalIgnoreCase) || templateCode == "TC")
                {
                    rawBody = "This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}) bearing Admission Number {{admission_no}} has studied in this college from {{study_from}} to {{study_to}} in {{group_name}} Group (Section {{section}}).\nHe/She is hereby relieved from this institution as he/she is seeking admission elsewhere. All dues to the college have been cleared ({{dues_cleared}}).\nWe wish him/her all the best for his/her future endeavours.";
                }
                else
                {
                    rawBody = "This is to certify that Mr./Ms. {{student_name}} (S/o / D/o {{father_name}}) bearing Admission Number {{admission_no}} is studying in {{academic_level}} ({{group_name}}) for the Academic Year {{academic_year}} (Section {{section}}).";
                }
            }

            string studentIdStr = studentId > 0 ? studentId.ToString() : (admissionNo.Length > 0 ? Regex.Replace(admissionNo, @"\D", "") : "1");
            if (string.IsNullOrWhiteSpace(studentIdStr)) studentIdStr = "1";

            var payload = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["student_name"] = studentName,
                ["studentName"] = studentName,
                ["StudentName"] = studentName,
                ["student"] = studentName,
                ["name"] = studentName,
                ["fullname"] = studentName,
                ["Student Name"] = studentName,

                ["father_name"] = fatherName,
                ["fatherName"] = fatherName,
                ["FatherName"] = fatherName,
                ["father"] = fatherName,
                ["parent_name"] = fatherName,
                ["parentName"] = fatherName,
                ["ParentName"] = fatherName,
                ["Father Name"] = fatherName,
                ["Parent Name"] = fatherName,

                ["mother_name"] = motherName,
                ["motherName"] = motherName,
                ["MotherName"] = motherName,
                ["mother"] = motherName,
                ["Mother Name"] = motherName,

                ["admission_no"] = admissionNo,
                ["admissionNo"] = admissionNo,
                ["AdmissionNo"] = admissionNo,
                ["admission_number"] = admissionNo,
                ["admissionNumber"] = admissionNo,
                ["AdmissionNumber"] = admissionNo,
                ["Admission No"] = admissionNo,

                ["student_id"] = studentIdStr,
                ["studentId"] = studentIdStr,
                ["StudentId"] = studentIdStr,
                ["roll_no"] = rollNo,
                ["rollNo"] = rollNo,
                ["RollNo"] = rollNo,
                ["Roll Number"] = rollNo,

                ["group_name"] = groupName,
                ["groupName"] = groupName,
                ["GroupName"] = groupName,
                ["group"] = groupName,
                ["Group"] = groupName,
                ["stream"] = groupName,
                ["branch"] = groupName,

                ["academic_level"] = academicLevel,
                ["academicLevel"] = academicLevel,
                ["AcademicLevel"] = academicLevel,
                ["year"] = academicLevel,
                ["Year"] = academicLevel,
                ["class"] = academicLevel,
                ["Class"] = academicLevel,

                ["academic_year"] = academicYear,
                ["academicYear"] = academicYear,
                ["AcademicYear"] = academicYear,
                ["batch"] = academicYear,
                ["Batch"] = academicYear,

                ["section"] = sectionName,
                ["Section"] = sectionName,
                ["board_name"] = boardName,
                ["boardName"] = boardName,
                ["BoardName"] = boardName,
                ["Board Name"] = boardName,

                ["course_name"] = $"Intermediate ({groupName})",
                ["courseName"] = $"Intermediate ({groupName})",
                ["CourseName"] = $"Intermediate ({groupName})",
                ["course"] = "Intermediate",
                ["Course"] = "Intermediate",

                ["certificate_number"] = certNo,
                ["certificateNumber"] = certNo,
                ["CertificateNumber"] = certNo,
                ["certificate_no"] = certNo,
                ["certificateNo"] = certNo,
                ["CertificateNo"] = certNo,
                ["ref_no"] = certNo,
                ["RefNo"] = certNo,

                ["issue_date"] = issDate.ToString("dd/MM/yyyy"),
                ["issueDate"] = issDate.ToString("dd/MM/yyyy"),
                ["IssueDate"] = issDate.ToString("dd/MM/yyyy"),
                ["date"] = issDate.ToString("dd/MM/yyyy"),
                ["Date"] = issDate.ToString("dd/MM/yyyy"),
                ["Date of Issue"] = issDate.ToString("dd/MM/yyyy"),

                ["request_date"] = reqDate.ToString("dd/MM/yyyy"),
                ["requestDate"] = reqDate.ToString("dd/MM/yyyy"),
                ["RequestDate"] = reqDate.ToString("dd/MM/yyyy"),

                ["place"] = resolvedPlace,
                ["Place"] = resolvedPlace,
                ["campus_name"] = campusName,
                ["CampusName"] = campusName,
                ["campus_id"] = resolvedCampusId?.ToString() ?? string.Empty,
                ["college_id"] = resolvedCollegeId?.ToString() ?? string.Empty,
                ["college_code"] = collegeCode,
                ["CollegeCode"] = collegeCode,
                ["purpose"] = purpose,
                ["Purpose"] = purpose,
                ["remarks"] = remarks,
                ["Remarks"] = remarks,
                ["status"] = status,
                ["Status"] = status,

                ["issued_by"] = issuedBy,
                ["issuedBy"] = issuedBy,
                ["IssuedBy"] = issuedBy,
                ["principal_name"] = issuedBy,
                ["PrincipalName"] = issuedBy,

                ["conduct_rating"] = "Good",
                ["conduct"] = "Good",
                ["Conduct"] = "Good",
                ["ConductRating"] = "Good",
                ["study_from"] = "June 2025",
                ["StudyFrom"] = "June 2025",
                ["study_to"] = "May 2027",
                ["StudyTo"] = "May 2027",

                ["dob"] = dobStr,
                ["Dob"] = dobStr,
                ["date_of_birth"] = dobStr,
                ["DateOfBirth"] = dobStr,
                ["Date of Birth"] = dobStr,
                ["gender"] = gender,
                ["Gender"] = gender,
                ["blood_group"] = bloodGroup,
                ["BloodGroup"] = bloodGroup,
                ["mobile"] = mobile,
                ["MobileNumber"] = mobile,
                ["medium"] = medium,
                ["Medium"] = medium,
                ["nationality"] = nationality,
                ["Nationality"] = nationality,
                ["religion"] = religion,
                ["Religion"] = religion,
                ["caste"] = caste,
                ["Caste"] = caste,
                ["admission_date"] = admissionDateStr,
                ["AdmissionDate"] = admissionDateStr,
                ["leaving_date"] = issDate.ToString("dd/MM/yyyy"),
                ["LeavingDate"] = issDate.ToString("dd/MM/yyyy"),
                ["reason_for_leaving"] = "Completed Course",
                ["ReasonForLeaving"] = "Completed Course",
                ["dues_cleared"] = "YES",
                ["DuesCleared"] = "YES",
                ["tuition_dues"] = "CLEARED",
                ["lib_dues"] = "CLEARED",
                ["hostel_dues"] = "NO DUES",
                ["transport_dues"] = "NO DUES",
                ["overall_dues_status"] = "CLEARED",

                ["college_name"] = collegeName,
                ["CollegeName"] = collegeName,
                ["college_address"] = campusAddress,
                ["CollegeAddress"] = campusAddress,
                ["custom_body"] = !string.IsNullOrWhiteSpace(purpose) ? purpose : "has demonstrated commendable academic performance and exemplary conduct",
                ["CustomBody"] = !string.IsNullOrWhiteSpace(purpose) ? purpose : "has demonstrated commendable academic performance and exemplary conduct"
            };

            string Interpolate(string text)
            {
                if (string.IsNullOrWhiteSpace(text)) return string.Empty;
                var res = Regex.Replace(text, @"\{\{([a-zA-Z0-9_\.\s\-]+)\}\}", m =>
                {
                    var k = m.Groups[1].Value.Trim();
                    if (payload.TryGetValue(k, out var v) && !string.IsNullOrWhiteSpace(v)) return v;
                    var cleanK = k.Replace("data.", "").Replace("record.", "").Trim();
                    if (payload.TryGetValue(cleanK, out var v2) && !string.IsNullOrWhiteSpace(v2)) return v2;
                    return string.Empty;
                }, RegexOptions.IgnoreCase);

                res = Regex.Replace(res, @"\$\{([a-zA-Z0-9_\.\s\-]+)\}", m =>
                {
                    var k = m.Groups[1].Value.Replace("data.", "").Replace("record.", "").Trim();
                    if (payload.TryGetValue(k, out var v) && !string.IsNullOrWhiteSpace(v)) return v;
                    return string.Empty;
                }, RegexOptions.IgnoreCase);

                res = Regex.Replace(res, @"\{([a-zA-Z0-9_\.\s\-]+)\}", m =>
                {
                    var k = m.Groups[1].Value.Trim();
                    if (payload.TryGetValue(k, out var v) && !string.IsNullOrWhiteSpace(v)) return v;
                    return string.Empty;
                }, RegexOptions.IgnoreCase);

                return res.Trim();
            }

            string cleanRawBody = ExtractCleanCertificateBody(rawBody);
            if (string.IsNullOrWhiteSpace(cleanRawBody)) cleanRawBody = rawBody;

            string hydratedParagraphOne = ExtractCleanCertificateBody(Interpolate(cleanRawBody));
            if (string.IsNullOrWhiteSpace(hydratedParagraphOne)) hydratedParagraphOne = ExtractCleanCertificateBody(Interpolate(rawBody));
            if (string.IsNullOrWhiteSpace(hydratedParagraphOne)) hydratedParagraphOne = Interpolate(rawBody);
            hydratedParagraphOne = SanitizeLegacyTenantText(hydratedParagraphOne, collegeName, campusName, resolvedPlace);

            string hydratedParagraphTwo = !string.IsNullOrWhiteSpace(purpose)
                ? (purpose.Trim().StartsWith("This certificate", StringComparison.OrdinalIgnoreCase)
                    ? ExtractCleanCertificateBody(Interpolate(purpose))
                    : $"This certificate is issued for the purpose of {ExtractCleanCertificateBody(Interpolate(purpose))}.")
                : string.Empty;

            var initialChar = !string.IsNullOrWhiteSpace(collegeName) ? char.ToUpperInvariant(collegeName[0]).ToString() : "C";
            var encodedCollegeUpper = System.Net.WebUtility.HtmlEncode(collegeName.ToUpperInvariant());
            var encodedTagline = System.Net.WebUtility.HtmlEncode(!string.IsNullOrWhiteSpace(campusName) ? campusName : "Academic Administration");
            var encodedAddress = System.Net.WebUtility.HtmlEncode(campusAddress);
            var encodedBoard = System.Net.WebUtility.HtmlEncode(boardName);
            var encodedPlace = System.Net.WebUtility.HtmlEncode(resolvedPlace);

            string htmlContent = $@"
<div class=""visual-certificate-canvas {orientation.ToLowerInvariant()}"" style=""background-color: #ffffff;"">
  <div class=""cert-inner-border"" style=""border-color: {borderColor}; border-style: double; border-width: 4px;"">
    <header class=""cert-header"">
      <div class=""cert-header-grid"">
        <div class=""cert-header-left"">
          <div class=""cert-default-logo"" style=""background-color: {borderColor};"">{initialChar}</div>
        </div>
        <div class=""cert-header-center"">
          <h1 class=""cert-institution-name"" style=""color: {borderColor};"">{encodedCollegeUpper}</h1>
          <p class=""cert-tagline"" style=""color: {borderColor};"">{encodedTagline}</p>
          <p class=""cert-address"">{encodedAddress}</p>
        </div>
        <div class=""cert-header-right"">
          <small>Affiliated to</small>
          <strong>{encodedBoard}</strong>
        </div>
      </div>
      <div class=""cert-title-badge-wrapper"">
        <span class=""cert-title-badge"" style=""background-color: {badgeBgColor}; color: {badgeTextColor};"">{templateTitle}</span>
      </div>
    </header>

    <div class=""cert-meta-row"">
      <div><strong>Ref No:</strong> {certNo}</div>
      <div><strong>Date:</strong> {issDate:dd/MM/yyyy}</div>
    </div>

    <div class=""cert-body"">
      <p class=""cert-para"">{hydratedParagraphOne}</p>
      {(!string.IsNullOrWhiteSpace(hydratedParagraphTwo) ? $"<p class=\"cert-para cert-purpose-para\">{hydratedParagraphTwo}</p>" : "")}
    </div>

    <footer class=""cert-footer"">
      <div class=""cert-footer-left"">
        <p><strong>Date:</strong> {issDate:dd/MM/yyyy}</p>
        <p><strong>Place:</strong> {encodedPlace}</p>
      </div>
      <div class=""cert-footer-center"">
        <div class=""cert-seal-box"">({encodedCollegeUpper} SEAL)</div>
      </div>
      <div class=""cert-footer-right"">
        <div class=""cert-signature-line""></div>
        <p><strong>PRINCIPAL</strong></p>
        <p class=""cert-principal-name"">{issuedBy}</p>
      </div>
    </footer>
  </div>
</div>";

            return new CertificatePreviewResponseDto
            {
                CertificateId = certId,
                CertificateNumber = certNo,
                CertificateType = certType,
                TemplateCode = templateCode,
                TemplateTitle = templateTitle,
                Heading = templateTitle,
                Orientation = orientation,
                BorderColor = borderColor,
                BadgeBgColor = badgeBgColor,
                BadgeTextColor = badgeTextColor,
                SealText = $"{collegeName.ToUpperInvariant()}\n{resolvedPlace.ToUpperInvariant()}",
                Purpose = purpose,
                Remarks = remarks,
                Status = status,
                IssuedBy = issuedBy,
                IssueDate = issDate,
                RequestDate = reqDate,
                ParagraphOne = hydratedParagraphOne,
                ParagraphTwo = hydratedParagraphTwo,
                HtmlContent = htmlContent,
                DataPayload = payload
            };
        }
        catch (OperationCanceledException)
        {
            return null;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.GetPreviewAsync] Error: {Message}", ex.Message);
            return null;
        }
    }

    // =========================================================
    // WORKFLOW STATS (100% Stored Procedure with Multi-Tenancy)
    // =========================================================
    public async Task<CertificateWorkflowStatsDto> GetWorkflowStatsAsync(
        int? campusId = null,
        CancellationToken ct = default)
    {
        using var connection = _database.CreateConnection();

        try
        {
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId, DbType.Int32);
            parameters.Add("p_CollegeId", ResolveCollegeId(), DbType.Int32);

            var stats = await connection.QueryFirstOrDefaultAsync<CertificateWorkflowStatsDto>(new CommandDefinition(
                "sp_GetCertificateWorkflowStats",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return stats ?? new CertificateWorkflowStatsDto();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.GetWorkflowStatsAsync] Error: {Message}", ex.Message);
            return new CertificateWorkflowStatsDto();
        }
    }

    // =========================================================
    // GET STUDENTS DROPDOWN (100% Stored Procedure)
    // =========================================================
    public async Task<IReadOnlyList<StudentCertificateDropdownDto>> GetStudentsDropdownAsync(
        int? campusId = null,
        int? boardId = null,
        int? academicYearId = null,
        CancellationToken ct = default)
    {
        using var connection = _database.CreateConnection();

        try
        {
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId, DbType.Int32);
            parameters.Add("p_BoardId", boardId, DbType.Int32);
            parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
            parameters.Add("p_CollegeId", ResolveCollegeId(), DbType.Int32);

            var list = await connection.QueryAsync<StudentCertificateDropdownDto>(new CommandDefinition(
                "sp_GetStudentsForCertificateDropdown",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return list.ToList();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.GetStudentsDropdownAsync] Error: {Message}", ex.Message);
            return new List<StudentCertificateDropdownDto>();
        }
    }

    // =========================================================
    // GENERATE CERTIFICATE (100% Stored Procedure)
    // =========================================================
    public async Task<CertificateResponseDto?> GenerateAsync(
        GenerateCertificateRequestDto request,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        using var connection = _database.CreateConnection();

        var requestDate = request.RequestDate ?? DateTime.UtcNow;

        var parameters = new DynamicParameters();
        parameters.Add("p_AdmissionNo", request.AdmissionNo.Trim(), DbType.String);
        parameters.Add("p_CertificateType", request.CertificateType.Trim(), DbType.String);
        parameters.Add("p_Purpose", request.Purpose.Trim(), DbType.String);
        parameters.Add("p_RequestDate", requestDate, DbType.DateTime);
        parameters.Add("p_Remarks", request.Remarks?.Trim(), DbType.String);
        parameters.Add("p_CertificateNo", request.CertificateNo?.Trim(), DbType.String);
        parameters.Add("p_CampusId", request.CampusId, DbType.Int32);
        parameters.Add("p_CollegeId", ResolveCollegeId(), DbType.Int32);

        try
        {
            var row = await connection.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(
                "sp_GenerateCertificate",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return row == null ? null : MapDynamicToDto(row);
        }
        catch (MySqlConnector.MySqlException ex) when (ex.SqlState == "45000")
        {
            _logger.LogWarning("[CertificateRepository.GenerateAsync] Validation failed for {AdmissionNo}: {Message}", request.AdmissionNo, ex.Message);
            throw new InvalidOperationException(ex.Message, ex);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.GenerateAsync] Error for {AdmissionNo}: {Message}", request.AdmissionNo, ex.Message);
            return null;
        }
    }

    public async Task<CertificateResponseDto?> GenerateAsync(
        GenerateCertificateDto request,
        CancellationToken ct = default)
    {
        return await GenerateAsync(new GenerateCertificateRequestDto
        {
            AdmissionNo = request.AdmissionNo,
            CertificateType = request.CertificateType,
            Purpose = request.Purpose,
            RequestDate = request.IssueDate,
            Remarks = request.Remarks
        }, ct);
    }

    // =========================================================
    // GET HISTORY (100% Stored Procedure)
    // =========================================================
    public async Task<IReadOnlyList<CertificateResponseDto>> GetHistoryAsync(
        string? admissionNo,
        CancellationToken ct = default)
    {
        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_AdmissionNo", admissionNo?.Trim(), DbType.String);
        parameters.Add("p_CampusId", null, DbType.Int32);

        try
        {
            var rawRows = await connection.QueryAsync<dynamic>(new CommandDefinition(
                "sp_GetCertificateHistory",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return rawRows.Select(MapDynamicToDto).ToList();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.GetHistoryAsync] Error: {Message}", ex.Message);
            return new List<CertificateResponseDto>();
        }
    }

    // =========================================================
    // VERIFY CERTIFICATE (100% Stored Procedure)
    // =========================================================
    public async Task<CertificateResponseDto?> VerifyAsync(
        string certificateNo,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(certificateNo))
            return null;

        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_CertificateNumber", certificateNo.Trim(), DbType.String);

        try
        {
            var row = await connection.QueryFirstOrDefaultAsync<dynamic>(new CommandDefinition(
                "sp_VerifyCertificate",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return row == null ? null : MapDynamicToDto(row);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.VerifyAsync] Error: {Message}", ex.Message);
            return null;
        }
    }

    // =========================================================
    // REISSUE CERTIFICATE
    // =========================================================
    public async Task<CertificateResponseDto?> ReissueAsync(
        ReissueCertificateDto request,
        CancellationToken ct = default)
    {
        return await GenerateAsync(new GenerateCertificateRequestDto
        {
            AdmissionNo = request.AdmissionNo,
            CertificateType = request.CertificateType,
            Purpose = request.Purpose,
            RequestDate = request.RequestDate,
            Remarks = $"[Reissue] {request.Remarks}"
        }, ct);
    }

    // =========================================================
    // UPDATE BY ADMISSION NUMBER (100% Stored Procedure)
    // =========================================================
    public async Task<CertificateResponseDto?> UpdateByAdmissionNoAsync(
        UpdateCertificateDto request,
        CancellationToken ct = default)
    {
        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_AdmissionNo", request.AdmissionNo.Trim(), DbType.String);
        parameters.Add("p_CertificateType", request.CertificateType?.Trim(), DbType.String);
        parameters.Add("p_Purpose", request.Purpose?.Trim(), DbType.String);
        parameters.Add("p_IssueDate", request.IssueDate, DbType.DateTime);
        parameters.Add("p_Remarks", request.Remarks?.Trim(), DbType.String);

        try
        {
            await connection.ExecuteAsync(new CommandDefinition(
                "sp_UpdateCertificateByAdmissionNo",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            var all = await GetAllAsync(request.AdmissionNo.Trim(), null, null, null, null, null, ct);
            return all.FirstOrDefault();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.UpdateByAdmissionNoAsync] Error: {Message}", ex.Message);
            return null;
        }
    }

    // =========================================================
    // MOVE STATUS (100% Stored Procedure)
    // =========================================================
    public async Task<bool> MoveStatusAsync(
        int id,
        string status,
        string? issuedBy = null,
        CancellationToken ct = default)
    {
        if (id <= 0 || string.IsNullOrWhiteSpace(status))
            return false;

        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_CertificateId", id, DbType.Int32);
        parameters.Add("p_NewStatus", status.Trim(), DbType.String);
        parameters.Add("p_IssuedBy", issuedBy?.Trim() ?? "Admin", DbType.String);
        parameters.Add("p_CampusId", null, DbType.Int32);

        try
        {
            var affected = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
                "sp_MoveCertificateStatus",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return affected > 0;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.MoveStatusAsync] Error: {Message}", ex.Message);
            return false;
        }
    }

    // =========================================================
    // BULK REVIEW (100% Stored Procedure with Multi-Tenancy)
    // =========================================================
    public async Task<int> BulkReviewAsync(
        string reviewedBy,
        int? campusId = null,
        CancellationToken ct = default)
    {
        using var connection = _database.CreateConnection();
        var parameters = new DynamicParameters();
        parameters.Add("p_ReviewedBy", reviewedBy.Trim(), DbType.String);
        parameters.Add("p_CampusId", campusId, DbType.Int32);
        parameters.Add("p_CollegeId", ResolveCollegeId(), DbType.Int32);

        try
        {
            var affected = await connection.ExecuteScalarAsync<int>(new CommandDefinition(
                "sp_BulkReviewCertificates",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));
            return affected;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.BulkReviewAsync] Error: {Message}", ex.Message);
            return 0;
        }
    }

    // =========================================================
    // BULK APPROVE (100% Stored Procedure with Multi-Tenancy)
    // =========================================================
    public async Task<int> BulkApproveAsync(
        string approvedBy,
        int? campusId = null,
        CancellationToken ct = default)
    {
        using var connection = _database.CreateConnection();
        var parameters = new DynamicParameters();
        parameters.Add("p_ApprovedBy", approvedBy.Trim(), DbType.String);
        parameters.Add("p_CampusId", campusId, DbType.Int32);
        parameters.Add("p_CollegeId", ResolveCollegeId(), DbType.Int32);

        try
        {
            var affected = await connection.ExecuteScalarAsync<int>(new CommandDefinition(
                "sp_BulkApproveCertificates",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));
            return affected;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.BulkApproveAsync] Error: {Message}", ex.Message);
            return 0;
        }
    }

    // =========================================================
    // BULK ISSUE (100% Stored Procedure with Multi-Tenancy)
    // =========================================================
    public async Task<int> BulkIssueAsync(
        string issuedBy,
        int? campusId = null,
        CancellationToken ct = default)
    {
        using var connection = _database.CreateConnection();
        var parameters = new DynamicParameters();
        parameters.Add("p_IssuedBy", issuedBy.Trim(), DbType.String);
        parameters.Add("p_CampusId", campusId, DbType.Int32);
        parameters.Add("p_CollegeId", ResolveCollegeId(), DbType.Int32);

        try
        {
            var affected = await connection.ExecuteScalarAsync<int>(new CommandDefinition(
                "sp_BulkIssueCertificates",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));
            return affected;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.BulkIssueAsync] Error: {Message}", ex.Message);
            return 0;
        }
    }

    private async Task<bool> ExecuteFeeClearanceRemarkUpdateAsync(
        int id,
        string remarksAddition,
        CancellationToken ct = default)
    {
        if (id <= 0) return false;
        using var connection = _database.CreateConnection();
        try
        {
            var parameters = new DynamicParameters();
            parameters.Add("p_CertificateId", id, DbType.Int32);
            parameters.Add("p_RemarksAddition", remarksAddition, DbType.String);
            parameters.Add("p_CampusId", null, DbType.Int32);

            var affected = await connection.ExecuteScalarAsync<int>(new CommandDefinition(
                "sp_UpdateCertificateFeeClearance",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));
            return affected > 0;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.ExecuteFeeClearanceRemarkUpdateAsync] Error: {Message}", ex.Message);
            return false;
        }
    }

    // =========================================================
    // UPDATE FEE CLEARANCE (100% Stored Procedure)
    // =========================================================
    public Task<bool> UpdateFeeClearanceAsync(
        int id,
        CertificateFeeClearanceRequestDto request,
        CancellationToken ct = default)
    {
        if (id <= 0) return Task.FromResult(false);
        var clearedBy = request?.ClearedBy ?? "Accounts Desk";
        var status = request?.Status ?? "Cleared";
        var remarksAddition = $" [Fee Clearance: {status} by {clearedBy} on {DateTime.UtcNow:dd/MM/yyyy HH:mm}]";
        return ExecuteFeeClearanceRemarkUpdateAsync(id, remarksAddition, ct);
    }

    // =========================================================
    // GRANT FEE EXEMPTION (100% Stored Procedure)
    // =========================================================
    public Task<bool> GrantFeeExemptionAsync(
        int id,
        CertificateFeeClearanceRequestDto request,
        CancellationToken ct = default)
    {
        if (id <= 0) return Task.FromResult(false);
        var reason = (request?.ExemptionReason ?? "Principal verbal permission").Replace("[", "(").Replace("]", ")");
        var authorizedBy = request?.ClearedBy ?? "Principal";
        var dueAmt = request?.DueAmount ?? 0;
        var remarksAddition = $" [Principal Permission Granted: {reason} (Due: Rs.{dueAmt}) by {authorizedBy} on {DateTime.UtcNow:dd/MM/yyyy HH:mm}]";
        return ExecuteFeeClearanceRemarkUpdateAsync(id, remarksAddition, ct);
    }

    // =========================================================
    // CANCEL CERTIFICATE (100% Stored Procedure)
    // =========================================================
    public async Task<bool> CancelAsync(
        int id,
        CancellationToken ct = default)
    {
        if (id <= 0) return false;

        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_CertificateId", id, DbType.Int32);
        parameters.Add("p_CampusId", null, DbType.Int32);

        try
        {
            var affected = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
                "sp_CancelCertificate",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return affected > 0;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.CancelAsync] Error: {Message}", ex.Message);
            return false;
        }
    }

    // =========================================================
    // DELETE CERTIFICATE (100% Stored Procedure)
    // =========================================================
    public async Task<bool> DeleteAsync(
        int id,
        CancellationToken ct = default)
    {
        if (id <= 0) return false;

        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_CertificateId", id, DbType.Int32);
        parameters.Add("p_CampusId", null, DbType.Int32);

        try
        {
            var affected = await connection.ExecuteScalarAsync<long>(new CommandDefinition(
                "sp_DeleteCertificate",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));

            return affected > 0;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.DeleteAsync] Error: {Message}", ex.Message);
            return false;
        }
    }

    // =========================================================
    // BULK GENERATE CERTIFICATES
    // =========================================================
    public async Task<IReadOnlyList<CertificateResponseDto>> BulkGenerateAsync(
        BulkGenerateCertificateRequestDto request,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.AdmissionNos == null || !request.AdmissionNos.Any())
            return new List<CertificateResponseDto>();

        var results = new List<CertificateResponseDto>();
        Exception? lastError = null;

        foreach (var admissionNo in request.AdmissionNos.Distinct())
        {
            if (string.IsNullOrWhiteSpace(admissionNo)) continue;

            var singleReq = new GenerateCertificateRequestDto
            {
                AdmissionNo = admissionNo.Trim(),
                CertificateType = request.CertificateType,
                Purpose = request.Purpose,
                RequestDate = request.RequestDate ?? DateTime.UtcNow,
                Remarks = request.Remarks,
                CampusId = request.CampusId
            };

            try
            {
                var created = await GenerateAsync(singleReq, ct);
                if (created != null)
                {
                    results.Add(created);
                }
            }
            catch (Exception ex)
            {
                lastError = ex;
                _logger.LogError(ex, "Error bulk generating for {AdmissionNo}: {Message}", admissionNo, ex.Message);
            }
        }

        if (results.Count == 0 && lastError != null)
        {
            throw lastError;
        }

        return results;
    }

    // =========================================================
    // GET BULK ELIGIBLE STUDENTS (100% Stored Procedure)
    // =========================================================
    public async Task<IReadOnlyList<BulkEligibleStudentDto>> GetBulkEligibleStudentsAsync(
        int? academicYearId,
        int? boardId,
        int? groupId,
        int? sectionId,
        string? search,
        int? campusId = null,
        CancellationToken ct = default)
    {
        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_GroupId", groupId, DbType.Int32);
        parameters.Add("p_SectionId", sectionId, DbType.Int32);
        parameters.Add("p_Search", search?.Trim(), DbType.String);
        parameters.Add("p_CampusId", campusId, DbType.Int32);
        parameters.Add("p_CollegeId", ResolveCollegeId(), DbType.Int32);

        try
        {
            var list = (await connection.QueryAsync<BulkEligibleStudentDto>(new CommandDefinition(
                "sp_GetBulkEligibleStudentsForCertificates",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct))).ToList();

            return list;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.GetBulkEligibleStudentsAsync] Error: {Message}", ex.Message);
            return new List<BulkEligibleStudentDto>();
        }
    }

    // =========================================================
    // GET STUDENT FOR GENERATION (100% Stored Procedure)
    // =========================================================
    public async Task<StudentGenerationLookupDto?> GetStudentForGenerationAsync(
        string admissionNo,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(admissionNo)) return null;

        using var connection = _database.CreateConnection();

        var parameters = new DynamicParameters();
        parameters.Add("p_AdmissionNo", admissionNo.Trim(), DbType.String);

        try
        {
            return await connection.QueryFirstOrDefaultAsync<StudentGenerationLookupDto>(new CommandDefinition(
                "sp_GetStudentForCertificateGeneration",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[CertificateRepository.GetStudentForGenerationAsync] Error: {ex.Message}");
            return null;
        }
    }

    // =========================================================
    // DYNAMIC ROW MAPPER (Handles all DB column names)
    // =========================================================
    private static CertificateResponseDto MapDynamicToDto(dynamic row)
    {
        var dict = (IDictionary<string, object>)row;

        int id = 0;
        if (dict.ContainsKey("CertificateId") && dict["CertificateId"] != null)
            id = Convert.ToInt32(dict["CertificateId"]);
        else if (dict.ContainsKey("Id") && dict["Id"] != null)
            id = Convert.ToInt32(dict["Id"]);

        string certNo = "";
        if (dict.ContainsKey("CertificateNumber") && dict["CertificateNumber"] != null)
            certNo = dict["CertificateNumber"].ToString()!;
        else if (dict.ContainsKey("CertificateNo") && dict["CertificateNo"] != null)
            certNo = dict["CertificateNo"].ToString()!;

        int studentId = 0;
        if (dict.ContainsKey("StudentId") && dict["StudentId"] != null)
            studentId = Convert.ToInt32(dict["StudentId"]);

        string admissionNo = "";
        if (dict.ContainsKey("AdmissionNo") && dict["AdmissionNo"] != null && !string.IsNullOrWhiteSpace(dict["AdmissionNo"].ToString()))
            admissionNo = dict["AdmissionNo"].ToString()!;
        else if (dict.ContainsKey("S_AdmissionNo") && dict["S_AdmissionNo"] != null)
            admissionNo = dict["S_AdmissionNo"].ToString()!;

        string studentName = "";
        if (dict.ContainsKey("StudentName") && dict["StudentName"] != null && !string.IsNullOrWhiteSpace(dict["StudentName"].ToString()))
            studentName = dict["StudentName"].ToString()!;
        else if (dict.ContainsKey("S_StudentName") && dict["S_StudentName"] != null)
            studentName = dict["S_StudentName"].ToString()!;

        string groupName = "";
        if (dict.ContainsKey("GroupName") && dict["GroupName"] != null && !string.IsNullOrWhiteSpace(dict["GroupName"].ToString()))
            groupName = dict["GroupName"].ToString()!;
        else if (dict.ContainsKey("S_GroupName") && dict["S_GroupName"] != null)
            groupName = dict["S_GroupName"].ToString()!;

        string academicLevel = "";
        if (dict.ContainsKey("AcademicLevel") && dict["AcademicLevel"] != null && !string.IsNullOrWhiteSpace(dict["AcademicLevel"].ToString()))
            academicLevel = dict["AcademicLevel"].ToString()!;
        else if (dict.ContainsKey("S_AcademicLevel") && dict["S_AcademicLevel"] != null)
            academicLevel = dict["S_AcademicLevel"].ToString()!;

        string academicYear = "";
        if (dict.ContainsKey("AcademicYear") && dict["AcademicYear"] != null && !string.IsNullOrWhiteSpace(dict["AcademicYear"].ToString()))
            academicYear = dict["AcademicYear"].ToString()!;
        else if (dict.ContainsKey("S_AcademicYear") && dict["S_AcademicYear"] != null)
            academicYear = dict["S_AcademicYear"].ToString()!;

        string certType = dict.ContainsKey("CertificateType") && dict["CertificateType"] != null ? dict["CertificateType"].ToString()! : "Certificate";
        string purpose = dict.ContainsKey("Purpose") && dict["Purpose"] != null ? dict["Purpose"].ToString()! : "";
        string remarks = dict.ContainsKey("Remarks") && dict["Remarks"] != null ? dict["Remarks"].ToString()! : "";
        string status = dict.ContainsKey("Status") && dict["Status"] != null ? dict["Status"].ToString()! : "Generated";
        if (status.Equals("Active", StringComparison.OrdinalIgnoreCase)) status = "Generated";

        DateTime reqDate = DateTime.UtcNow;
        if (dict.ContainsKey("RequestDate") && dict["RequestDate"] != null && dict["RequestDate"] is DateTime rdt)
            reqDate = rdt;
        else if (dict.ContainsKey("IssueDate") && dict["IssueDate"] != null && dict["IssueDate"] is DateTime idt)
            reqDate = idt;
        else if (dict.ContainsKey("CreatedAt") && dict["CreatedAt"] != null && dict["CreatedAt"] is DateTime cdt)
            reqDate = cdt;

        DateTime issDate = reqDate;
        if (dict.ContainsKey("IssueDate") && dict["IssueDate"] != null && dict["IssueDate"] is DateTime idt2)
            issDate = idt2;

        string fatherName = "";
        if (dict.ContainsKey("FatherName") && dict["FatherName"] != null && !string.IsNullOrWhiteSpace(dict["FatherName"].ToString()))
            fatherName = dict["FatherName"].ToString()!.Trim();
        else if (dict.ContainsKey("S_FatherName") && dict["S_FatherName"] != null && !string.IsNullOrWhiteSpace(dict["S_FatherName"].ToString()))
            fatherName = dict["S_FatherName"].ToString()!.Trim();

        string motherName = "";
        if (dict.ContainsKey("MotherName") && dict["MotherName"] != null && !string.IsNullOrWhiteSpace(dict["MotherName"].ToString()))
            motherName = dict["MotherName"].ToString()!.Trim();
        else if (dict.ContainsKey("S_MotherName") && dict["S_MotherName"] != null && !string.IsNullOrWhiteSpace(dict["S_MotherName"].ToString()))
            motherName = dict["S_MotherName"].ToString()!.Trim();

        string rollNo = "";
        if (dict.ContainsKey("RollNo") && dict["RollNo"] != null && !string.IsNullOrWhiteSpace(dict["RollNo"].ToString()))
            rollNo = dict["RollNo"].ToString()!.Trim();
        else if (dict.ContainsKey("S_RollNo") && dict["S_RollNo"] != null && !string.IsNullOrWhiteSpace(dict["S_RollNo"].ToString()))
            rollNo = dict["S_RollNo"].ToString()!.Trim();

        string section = "A";
        if (dict.ContainsKey("Section") && dict["Section"] != null && !string.IsNullOrWhiteSpace(dict["Section"].ToString()))
            section = dict["Section"].ToString()!.Trim();
        else if (dict.ContainsKey("S_SectionName") && dict["S_SectionName"] != null && !string.IsNullOrWhiteSpace(dict["S_SectionName"].ToString()))
            section = dict["S_SectionName"].ToString()!.Trim();

        string boardName = "Board of Intermediate Education, Andhra Pradesh (BIEAP)";
        if (dict.ContainsKey("BoardName") && dict["BoardName"] != null && !string.IsNullOrWhiteSpace(dict["BoardName"].ToString()))
            boardName = dict["BoardName"].ToString()!.Trim();
        else if (dict.ContainsKey("S_BoardName") && dict["S_BoardName"] != null && !string.IsNullOrWhiteSpace(dict["S_BoardName"].ToString()))
            boardName = dict["S_BoardName"].ToString()!.Trim();

        DateTime? dob = null;
        if (dict.ContainsKey("DateOfBirth") && dict["DateOfBirth"] is DateTime d1) dob = d1;
        else if (dict.ContainsKey("S_DateOfBirth") && dict["S_DateOfBirth"] is DateTime d2) dob = d2;

        int? collegeId = null;
        if (dict.ContainsKey("CollegeId") && dict["CollegeId"] != null)
            collegeId = Convert.ToInt32(dict["CollegeId"]);

        int? campusId = null;
        if (dict.ContainsKey("CampusId") && dict["CampusId"] != null)
            campusId = Convert.ToInt32(dict["CampusId"]);
        else if (dict.ContainsKey("S_CampusId") && dict["S_CampusId"] != null)
            campusId = Convert.ToInt32(dict["S_CampusId"]);

        string? campusName = null;
        if (dict.ContainsKey("CampusName") && dict["CampusName"] != null)
            campusName = dict["CampusName"].ToString()!.Trim();
        else if (dict.ContainsKey("S_CampusName") && dict["S_CampusName"] != null)
            campusName = dict["S_CampusName"].ToString()!.Trim();

        string feeClearanceStatus = "Pending Clearance";
        if (dict.ContainsKey("FeeClearanceStatus") && dict["FeeClearanceStatus"] != null && !string.IsNullOrWhiteSpace(dict["FeeClearanceStatus"].ToString()))
            feeClearanceStatus = dict["FeeClearanceStatus"].ToString()!.Trim();

        decimal feeDueAmount = 0m;
        if (dict.ContainsKey("FeeDueAmount") && dict["FeeDueAmount"] != null && decimal.TryParse(dict["FeeDueAmount"].ToString(), out var parsedDue))
            feeDueAmount = parsedDue;

        string? feeExemptionReason = null;
        if (dict.ContainsKey("FeeExemptionReason") && dict["FeeExemptionReason"] != null)
            feeExemptionReason = dict["FeeExemptionReason"].ToString()!.Trim();

        string? filePath = null;
        if (dict.ContainsKey("FilePath") && dict["FilePath"] != null && !string.IsNullOrWhiteSpace(dict["FilePath"].ToString()))
            filePath = dict["FilePath"].ToString()!.Trim();

        string? fileName = null;
        if (dict.ContainsKey("FileName") && dict["FileName"] != null && !string.IsNullOrWhiteSpace(dict["FileName"].ToString()))
            fileName = dict["FileName"].ToString()!.Trim();

        string fileType = "application/pdf";
        if (dict.ContainsKey("FileType") && dict["FileType"] != null && !string.IsNullOrWhiteSpace(dict["FileType"].ToString()))
            fileType = dict["FileType"].ToString()!.Trim();

        long fileSize = 0;
        if (dict.ContainsKey("FileSize") && dict["FileSize"] != null && long.TryParse(dict["FileSize"].ToString(), out var parsedSize))
            fileSize = parsedSize;

        string? generatedBy = null;
        if (dict.ContainsKey("GeneratedBy") && dict["GeneratedBy"] != null && !string.IsNullOrWhiteSpace(dict["GeneratedBy"].ToString()))
            generatedBy = dict["GeneratedBy"].ToString()!.Trim();

        if (!string.IsNullOrWhiteSpace(feeExemptionReason))
            feeClearanceStatus = "Principal Permitted";
        else if (feeDueAmount > 0)
            feeClearanceStatus = "Dues Pending";

        ApplyFeeMarkersFromRemarks(remarks, ref feeClearanceStatus, ref feeExemptionReason, ref feeDueAmount);

        if (string.IsNullOrWhiteSpace(feeClearanceStatus) || feeClearanceStatus.Equals("Pending Clearance", StringComparison.OrdinalIgnoreCase))
            feeClearanceStatus = feeDueAmount > 0 ? "Dues Pending" : "Cleared";

        return new CertificateResponseDto
        {
            CertificateId = id,
            CertificateNumber = certNo,
            StudentId = studentId,
            AdmissionNo = admissionNo,
            StudentName = studentName,
            GroupName = groupName,
            AcademicLevel = !string.IsNullOrWhiteSpace(academicLevel) ? academicLevel : "1st Year",
            AcademicYear = academicYear,
            CertificateType = certType,
            Purpose = purpose,
            Remarks = remarks,
            Status = status,
            RequestDate = reqDate,
            IssueDate = issDate,
            GeneratedAt = reqDate,
            FatherName = fatherName,
            MotherName = motherName,
            RollNo = rollNo,
            Section = section,
            BoardName = boardName,
            DateOfBirth = dob,
            CollegeId = collegeId,
            CampusId = campusId,
            CampusName = campusName,
            FeeClearanceStatus = feeClearanceStatus,
            FeeDueAmount = feeDueAmount,
            FeeExemptionReason = feeExemptionReason,
            FilePath = filePath,
            FileName = fileName,
            FileType = fileType,
            FileSize = fileSize,
            GeneratedBy = generatedBy,
            IsActive = !status.Equals("Cancelled", StringComparison.OrdinalIgnoreCase) && !status.Equals("Deleted", StringComparison.OrdinalIgnoreCase)
        };
    }

    private static string ExtractPlaceFromAddress(string? address, string? campusName)
    {
        if (!string.IsNullOrWhiteSpace(address))
        {
            var parts = address.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (parts.Length > 0)
            {
                var candidate = parts[^1];
                // Strip trailing pincode digits if last segment is "City - 500001" or "Telangana"
                var cleaned = Regex.Replace(candidate, @"\s*[-–]?\s*\d{6}\s*$", "").Trim();
                if (!string.IsNullOrWhiteSpace(cleaned) && !cleaned.Equals("India", StringComparison.OrdinalIgnoreCase))
                    return cleaned;
            }
        }
        return !string.IsNullOrWhiteSpace(campusName) ? campusName.Trim() : "Campus";
    }

    private static string SanitizeLegacyTenantText(string text, string collegeName, string campusName, string place)
    {
        if (string.IsNullOrWhiteSpace(text) || collegeName.Contains("Pirnav", StringComparison.OrdinalIgnoreCase))
            return text;

        var campusLabel = !string.IsNullOrWhiteSpace(campusName) ? $"{collegeName} ({campusName})" : collegeName;
        var updated = Regex.Replace(
            text,
            @"Pirnav\s+College\s*\([^)]*\)\s*,?\s*(?:Vijayawada)?",
            campusLabel,
            RegexOptions.IgnoreCase);
        updated = Regex.Replace(updated, @"Pirnav\s+(?:Educational\s+Society|Junior\s+College|College)", collegeName, RegexOptions.IgnoreCase);
        updated = Regex.Replace(updated, @"\bVijayawada\b", place, RegexOptions.IgnoreCase);
        return updated;
    }

    private static void ApplyFeeMarkersFromRemarks(
        string? remarks,
        ref string feeClearanceStatus,
        ref string? feeExemptionReason,
        ref decimal feeDueAmount)
    {
        if (string.IsNullOrWhiteSpace(remarks)) return;

        var exemptionMatches = Regex.Matches(remarks, @"\[Principal Permission Granted:\s*([^\]]+)\]", RegexOptions.IgnoreCase);
        if (exemptionMatches.Count > 0)
        {
            var rawNote = exemptionMatches[^1].Groups[1].Value.Trim();
            var reasonOnly = Regex.Replace(rawNote, @"\s*\(Due:\s*Rs\.[^)]*\)\s*by\s+.*$", "", RegexOptions.IgnoreCase).Trim();
            feeClearanceStatus = "Principal Permitted";
            feeExemptionReason = !string.IsNullOrWhiteSpace(reasonOnly) ? reasonOnly : "Principal Permission Granted";
            return;
        }

        var clearanceMatches = Regex.Matches(remarks, @"\[Fee Clearance:\s*([^\]\r\n]+)\]", RegexOptions.IgnoreCase);
        if (clearanceMatches.Count > 0)
        {
            var latestClearance = clearanceMatches[^1].Groups[1].Value.Trim();
            if (latestClearance.StartsWith("Cleared", StringComparison.OrdinalIgnoreCase))
            {
                feeClearanceStatus = "Cleared";
                feeDueAmount = 0m;
            }
            else if (latestClearance.StartsWith("Dues Pending", StringComparison.OrdinalIgnoreCase))
            {
                feeClearanceStatus = "Dues Pending";
            }
        }
    }

    public static string DeriveFatherName(string? studentName)
    {
        if (string.IsNullOrWhiteSpace(studentName) || studentName.Equals("Student", StringComparison.OrdinalIgnoreCase))
            return "Parent / Guardian";
        var parts = studentName.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length > 1)
        {
            var last = parts[^1];
            return $"{last}";
        }
        return "Parent / Guardian";
    }

    public static string ExtractCleanCertificateBody(string rawContent)
    {
        if (string.IsNullOrWhiteSpace(rawContent)) return string.Empty;
        var text = rawContent.Trim();

        if (text.Contains('<') && text.Contains('>'))
        {
            text = Regex.Replace(text, @"<style[^>]*>[\s\S]*?</style>", "", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"<script[^>]*>[\s\S]*?</script>", "", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"<h[1-6][^>]*>[\s\S]*?</h[1-6]>", "", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"<header[^>]*>[\s\S]*?</header>", "", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"<footer[^>]*>[\s\S]*?</footer>", "", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"<br\s*/?>", "\n", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"</p>", "\n", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"</div>", "\n", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"<[^>]+>", " ");
            text = System.Net.WebUtility.HtmlDecode(text);
        }

        // Strip known leaked legacy header phrases
        text = Regex.Replace(text, @"BOARD OF INTERMEDIATE EDUCATION[,\s]+ANDHRA PRADESH\s+(?:STUDY\s*&\s*BONAFIDE|BONAFIDE|STUDY)\s+CERTIFICATE", "", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"COLLEGE TRANSFER CERTIFICATE\s*\([^\)]*\)", "", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"BIEAP STUDY & BONAFIDE CERTIFICATE", "", RegexOptions.IgnoreCase);

        // Strip known leaked legacy footer phrases
        text = Regex.Replace(text, @"Date:\s*\d{2}/\d{2}/\d{4}\s*Place:\s*[A-Za-z\s]+PRINCIPAL\s*\([^\)]*\)", "", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"PRINCIPAL\s*\([^\)]*\)", "", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"SIGNATURE OF PRINCIPAL", "", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"\(College Seal\)", "", RegexOptions.IgnoreCase);

        var lines = text.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries)
            .Select(l => Regex.Replace(l, @"\s+", " ").Trim())
            .Where(l => !string.IsNullOrWhiteSpace(l)
                && !l.StartsWith("College Name", StringComparison.OrdinalIgnoreCase)
                && !l.StartsWith("College Address", StringComparison.OrdinalIgnoreCase)
                && !l.Contains("Office Seal", StringComparison.OrdinalIgnoreCase)
                && !l.Contains("College Seal", StringComparison.OrdinalIgnoreCase)
                && !l.Contains("Principal / Head", StringComparison.OrdinalIgnoreCase)
                && !l.Contains("Principal Signature", StringComparison.OrdinalIgnoreCase)
                && !l.Contains("Authorized Signature", StringComparison.OrdinalIgnoreCase)
                && !l.Contains("Scan to verify", StringComparison.OrdinalIgnoreCase)
                && !l.Contains("Certificate No:", StringComparison.OrdinalIgnoreCase)
                && !l.Contains("Issued by", StringComparison.OrdinalIgnoreCase)
                && !l.StartsWith("signature of principal", StringComparison.OrdinalIgnoreCase)
                && !l.StartsWith("principal (college seal)", StringComparison.OrdinalIgnoreCase))
            .ToList();

        var joined = string.Join("\n\n", lines).Trim();
        joined = Regex.Replace(joined, @"\s+([,.:;])", "$1");
        joined = Regex.Replace(joined, @"([,.:;])(?=[^\s\d])", "$1 ");
        return joined.Trim();
    }

    // =========================================================
    // UPDATE CERTIFICATE FILE (Permanent Server-Side Storage)
    // =========================================================
    public async Task<bool> UpdateCertificateFileAsync(
        int certificateId,
        string filePath,
        string fileName,
        string fileType,
        long fileSize,
        string generatedBy,
        CancellationToken ct = default)
    {
        if (certificateId <= 0) return false;

        using var connection = _database.CreateConnection();
        var parameters = new DynamicParameters();
        parameters.Add("p_CertificateId", certificateId, DbType.Int32);
        parameters.Add("p_FilePath", filePath?.Trim(), DbType.String);
        parameters.Add("p_FileName", fileName?.Trim(), DbType.String);
        parameters.Add("p_FileType", fileType?.Trim() ?? "application/pdf", DbType.String);
        parameters.Add("p_FileSize", fileSize, DbType.Int64);
        parameters.Add("p_GeneratedBy", generatedBy?.Trim() ?? "Admin", DbType.String);

        try
        {
            var rows = await connection.ExecuteAsync(new CommandDefinition(
                "sp_UpdateCertificateFile",
                parameters,
                commandType: CommandType.StoredProcedure,
                cancellationToken: ct));
            return rows > 0;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "[CertificateRepository.UpdateCertificateFileAsync] Error for {CertificateId}: {Message}", certificateId, ex.Message);
            return false;
        }
    }
}
