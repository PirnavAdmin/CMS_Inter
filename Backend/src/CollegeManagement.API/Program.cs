using System.Data;
using System.Text;
using System.Reflection;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Asp.Versioning;
using CollegeManagement.API.Data;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Interfaces;
using CollegeManagement.API.Middleware;
using CollegeManagement.API.Models;
using CollegeManagement.API.Profiles;
using CollegeManagement.API.Repositories;
using CollegeManagement.API.Repositories.Implementations;
using CollegeManagement.API.Repositories.Implementations.Hostel;
using CollegeManagement.API.Repositories.Implementations.Transport;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Repositories.Interfaces.Hostel;
using CollegeManagement.API.Repositories.Interfaces.Payroll;
using CollegeManagement.API.Repositories.Implementations.Payroll;
using CollegeManagement.API.Repositories.Interfaces.Reimbursement;
using CollegeManagement.API.Repositories.Implementations.Reimbursement;
using CollegeManagement.API.Repositories.Interfaces.Inventory;
using CollegeManagement.API.Repositories.Implementations.Inventory;
using CollegeManagement.API.Services;
using CollegeManagement.API.Services.Implementations;
using CollegeManagement.API.Services.Implementations.Hostel;
using CollegeManagement.API.Services.Implementations.Payroll;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Services.Interfaces.Hostel;
using CollegeManagement.API.Services.Interfaces.Payroll;
using CollegeManagement.API.Services.Interfaces.Reimbursement;
using CollegeManagement.API.Settings;
using CollegeManagement.API.Services.Implementations.Reimbursement;
using CollegeManagement.API.Services.Interfaces.Inventory;
using CollegeManagement.API.Services.Implementations.Inventory;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Repositories.Implementations.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Implementations.Canteen;
using CollegeManagement.API.Services.Interfaces.Transport;
using CollegeManagement.API.Services.Implementations.Transport;
using CollegeManagement.API.Services.Location;
using CollegeManagement.API.Repositories.Interfaces.LopConfiguration;
using CollegeManagement.API.Repositories.Implementations.LopConfiguration;
using CollegeManagement.API.Services.Interfaces.LopConfiguration;
using CollegeManagement.API.Services.Implementations.LopConfiguration;
using CollegeManagement.API.Validators.StaffValidators;
using FluentValidation;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.Extensions.Caching.Memory;
using MySqlConnector;

using Serilog;

Log.Logger = new LoggerConfiguration()
    .WriteTo.Console()
    .CreateBootstrapLogger();

try
{
    Log.Information("Starting CollegeManagement.API host...");
    var builder = WebApplication.CreateBuilder(args);

    builder.Host.UseSerilog((context, services, configuration) => configuration
        .ReadFrom.Configuration(context.Configuration)
        .ReadFrom.Services(services)
        .Enrich.FromLogContext()
        .WriteTo.Console(
            outputTemplate: "[{Timestamp:HH:mm:ss} {Level:u3}] [{SourceContext}] {Message:lj}{NewLine}{Exception}")
        .WriteTo.File(
            path: "Logs/api-.log",
            rollingInterval: RollingInterval.Day,
            retainedFileCountLimit: 30,
            fileSizeLimitBytes: 10 * 1024 * 1024,
            rollOnFileSizeLimit: true,
            outputTemplate: "{Timestamp:yyyy-MM-dd HH:mm:ss.fff zzz} [{Level:u3}] [{SourceContext}] {Message:lj}{NewLine}{Exception}"));
var redisEnabled = builder.Configuration.GetValue<bool>("Redis:Enabled");
var redisConnectionString = builder.Configuration["Redis:ConnectionString"];
var redisInstanceName = builder.Configuration["Redis:InstanceName"] ?? "CMS_";
var useRedis = redisEnabled && !string.IsNullOrWhiteSpace(redisConnectionString);

if (useRedis)
{
    builder.Services.AddSignalR().AddStackExchangeRedis(redisConnectionString!, options =>
    {
        options.Configuration.ChannelPrefix = StackExchange.Redis.RedisChannel.Literal($"{redisInstanceName}SignalR:");
    });
    builder.Services.AddStackExchangeRedisCache(options =>
    {
        options.Configuration = redisConnectionString;
        options.InstanceName = redisInstanceName;
    });
}
else
{
    builder.Services.AddSignalR();
    builder.Services.AddDistributedMemoryCache();
}
builder.Services.AddSession(options =>
{
    options.IdleTimeout = TimeSpan.FromHours(8);
    options.Cookie.HttpOnly = true;
    options.Cookie.IsEssential = true;
});

QuestPDF.Settings.License = QuestPDF.Infrastructure.LicenseType.Community;

#region Dapper Type Handlers
Dapper.SqlMapper.AddTypeHandler(new DateOnlyTypeHandler());
Dapper.SqlMapper.AddTypeHandler(new NullableDateOnlyTypeHandler());
Dapper.SqlMapper.AddTypeHandler(new TimeOnlyTypeHandler());
Dapper.SqlMapper.AddTypeHandler(new NullableTimeOnlyTypeHandler());
#endregion

#region Controllers & JSON
builder.Services.AddHttpContextAccessor();
builder.Services.AddControllers(options =>
    {
        options.Filters.Add<CollegeManagement.API.Filters.GlobalIsolationFilter>();
        options.Filters.Add<CollegeManagement.API.Filters.TenantIsolationActionFilter>();
    })
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new DateOnlyJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new NullableDateOnlyJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new TimeOnlyJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new NullableTimeOnlyJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new TimeSpanJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new NullableTimeSpanJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new FlexibleDecimalJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new FlexibleNullableDecimalJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter());
    });
#endregion

#region CORS
var configuredCorsOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
var clientUrlOrigin = builder.Configuration["App:ClientUrl"];
var allowedOriginSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
foreach (var o in configuredCorsOrigins)
{
    if (!string.IsNullOrWhiteSpace(o)) allowedOriginSet.Add(o.Trim().TrimEnd('/'));
}
if (!string.IsNullOrWhiteSpace(clientUrlOrigin))
{
    allowedOriginSet.Add(clientUrlOrigin.Trim().TrimEnd('/'));
}

bool IsAllowedOrigin(string? origin)
{
    if (string.IsNullOrWhiteSpace(origin)) return false;
    var clean = origin.Trim().TrimEnd('/');
    if (allowedOriginSet.Contains(clean)) return true;

    if (builder.Environment.IsDevelopment() && Uri.TryCreate(clean, UriKind.Absolute, out var uri))
    {
        if (uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || uri.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase)
            || uri.Host.EndsWith(".ngrok-free.app", StringComparison.OrdinalIgnoreCase)
            || uri.Host.EndsWith(".ngrok-free.dev", StringComparison.OrdinalIgnoreCase)
            || uri.Host.EndsWith(".ngrok.io", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }
    }
    return false;
}

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.SetIsOriginAllowed(IsAllowedOrigin)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });

    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.SetIsOriginAllowed(IsAllowedOrigin)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});
#endregion

#region Database Configuration
builder.Services.Configure<MultiTenancySettings>(builder.Configuration.GetSection("MultiTenancy"));
builder.Services.AddScoped<ITenantContext, TenantContext>();
builder.Services.AddSingleton<ITenantCatalogService, TenantCatalogService>();
builder.Services.AddSingleton<ITenantJobRunner, TenantJobRunner>();
builder.Services.AddSingleton<ITenantProvisioningService, TenantProvisioningService>();
builder.Services.AddSingleton<ITenantMigrationService, TenantMigrationService>();
builder.Services.AddScoped<IUserEmailSyncService, UserEmailSyncService>();

var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
var serverVersion = new MySqlServerVersion(new Version(8, 0, 30));

builder.Services.AddDbContext<MasterDbContext>((serviceProvider, options) =>
{
    var catalog = serviceProvider.GetRequiredService<ITenantCatalogService>();
    options.UseMySql(
        catalog.MasterConnectionString,
        serverVersion,
        mySqlOptions => mySqlOptions
            .CommandTimeout(60)
            .EnableRetryOnFailure(maxRetryCount: 3, maxRetryDelay: TimeSpan.FromSeconds(2), errorNumbersToAdd: null));
});

builder.Services.AddDbContext<AppDbContext>((serviceProvider, options) =>
{
    var tenantContext = serviceProvider.GetService<ITenantContext>();
    var effectiveConnStr = !string.IsNullOrWhiteSpace(tenantContext?.ConnectionString)
        ? tenantContext.ConnectionString
        : connectionString;

    options.UseMySql(
        effectiveConnStr,
        serverVersion,
        mySqlOptions => mySqlOptions
            .CommandTimeout(120)
            .UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery)
            .EnableRetryOnFailure(
                maxRetryCount: 5,
                maxRetryDelay: TimeSpan.FromSeconds(3),
                errorNumbersToAdd: null));

    options.ConfigureWarnings(warnings => warnings
        .Ignore(CoreEventId.FirstWithoutOrderByAndFilterWarning)
        .Ignore(RelationalEventId.MultipleCollectionIncludeWarning));
});

builder.Services.AddScoped<DatabaseContext>();

builder.Services.AddScoped<IDbConnection>(sp =>
{
    var context = sp.GetRequiredService<AppDbContext>();
    return context.Database.GetDbConnection();
});

builder.Services.AddMemoryCache();
#endregion

#region AutoMapper & Validators
builder.Services.AddAutoMapper(
    typeof(StaffMappingProfile),
    typeof(MarksMappingProfile),
    typeof(AttendanceProfile),
    typeof(CollegeManagement.API.Profiles.TimetableMappingProfile),
    typeof(SectionMappingProfile));

builder.Services.AddValidatorsFromAssemblyContaining<CreateStaffDtoValidator>();
#endregion

#region Repositories
builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<IRoleRepository, RoleRepository>();
builder.Services.AddScoped<IPermissionRepository, PermissionRepository>();
builder.Services.AddScoped<IOtpRepository, OtpRepository>();
builder.Services.AddScoped<IAdminRepository, AdminRepository>();
builder.Services.AddScoped<IAcademicYearRepository, AcademicYearRepository>();
builder.Services.AddScoped<IBoardRepository, BoardRepository>();
builder.Services.AddScoped<ICampusRepository, CampusRepository>();
builder.Services.AddScoped<IAuditLogRepository, AuditLogRepository>();
builder.Services.AddScoped<IThemePolicyRepository, ThemePolicyRepository>();
builder.Services.AddScoped<IAuditLoggingService, AuditLoggingService>();
builder.Services.AddScoped<IDesignationRepository, DesignationRepository>();
builder.Services.AddScoped<IStaffRepository, StaffRepository>();
builder.Services.AddScoped<IStaffSettingsRepository, StaffSettingsRepository>();
builder.Services.AddScoped<IStaffSettingsService, StaffSettingsService>();
builder.Services.AddScoped<IEvaluationRepository, EvaluationRepository>();
builder.Services.AddScoped<IStaffSubjectAllocationRepository, StaffSubjectAllocationRepository>();
builder.Services.AddScoped<IDepartmentRepository, DepartmentRepository>();
builder.Services.AddScoped<IGroupRepository, GroupRepository>();
builder.Services.AddScoped<CollegeManagement.API.Repositories.IProgramRepository, CollegeManagement.API.Repositories.ProgramRepository>();
builder.Services.AddScoped<ISectionRepository, SectionRepository>();
builder.Services.AddScoped<ISubjectRepository, SubjectRepository>();
builder.Services.AddScoped<IAttendanceRepository, AttendanceRepository>();
builder.Services.AddScoped<IStaffAttendanceRepository, StaffAttendanceRepository>();
builder.Services.AddScoped<ILeaveManagementRepository, LeaveManagementRepository>();
builder.Services.AddScoped<ILeaveCategoryRepository, LeaveCategoryRepository>();
builder.Services.AddScoped<IStudentRepository, StudentRepository>();
builder.Services.AddScoped<IStudentAdmissionRepository, StudentAdmissionRepository>();
builder.Services.AddScoped<IStudentImportRepository, StudentImportRepository>();
builder.Services.AddScoped<IAssignmentRepository, AssignmentRepository>();
builder.Services.AddScoped<IAssignmentSubmissionRepository, AssignmentSubmissionRepository>();
builder.Services.AddScoped<IExaminationRepository, ExaminationRepository>();
builder.Services.AddScoped<IPreviousYearPaperRepository, PreviousYearPaperRepository>();
builder.Services.AddScoped<IMarksRepository, MarksRepository>();
builder.Services.AddScoped<IEvaluationRepository, EvaluationRepository>();
builder.Services.AddScoped<IResultRepository, ResultRepository>();
builder.Services.AddScoped<IPromotionRepository, PromotionRepository>();
builder.Services.AddScoped<ITimetableRepository, TimetableRepository>();
builder.Services.AddScoped<ITimetableSubstitutionRepository, TimetableSubstitutionRepository>();
builder.Services.AddScoped<ITimetableBackupRepository, TimetableBackupRepository>();
builder.Services.AddScoped<IPeriodRepository, PeriodRepository>();
builder.Services.AddScoped<IPeriodStructureRepository, PeriodStructureRepository>();
builder.Services.AddScoped<IBreakTypeRepository, BreakTypeRepository>();
builder.Services.AddScoped<IRoomRepository, RoomRepository>();
builder.Services.AddScoped<IReportRepository, ReportRepository>();
builder.Services.AddScoped<IStudyMaterialRepository, StudyMaterialRepository>();
builder.Services.AddScoped<ICertificateRepository, CertificateRepository>();
builder.Services.AddScoped<IFeeRepository, FeeRepository>();
builder.Services.AddScoped<ISectionRollAllocationRepository, SectionRollAllocationRepository>();
builder.Services.AddScoped<IDashboardRepository, DashboardRepository>();
builder.Services.AddScoped<INumberSeriesRepository, NumberSeriesRepository>();
builder.Services.AddScoped<ITemplateRepository, TemplateRepository>();
builder.Services.AddScoped<ILandingPageRepository, LandingPageRepository>();
builder.Services.AddScoped<IHolidayRepository, HolidayRepository>();
builder.Services.AddScoped<IAttendanceTimingConfigRepository, AttendanceTimingConfigRepository>();
builder.Services.AddScoped<ILeaveCategoryRepository, LeaveCategoryRepository>();

// Academic Calendar & Notifications Repositories
builder.Services.AddScoped<IAcademicCalendarRepository, AcademicCalendarRepository>();
builder.Services.AddScoped<INotificationRepository, NotificationRepository>();

// Hostel Repositories
builder.Services.AddScoped<IHostelBlockRepository, HostelBlockRepository>();
builder.Services.AddScoped<IRoomTypeConfigRepository, RoomTypeConfigRepository>();
builder.Services.AddScoped<IRoomMasterRepository, RoomMasterRepository>();
builder.Services.AddScoped<IHostelBedRepository, HostelBedRepository>();
builder.Services.AddScoped<IHostelWardenAssignmentRepository, HostelWardenAssignmentRepository>();
builder.Services.AddScoped<IHostelStudentAllocationRepository, HostelStudentAllocationRepository>();
builder.Services.AddScoped<IHostelAttendanceRepository, HostelAttendanceRepository>();
builder.Services.AddScoped<IHostelOutpassLeaveRepository, HostelOutpassLeaveRepository>();
builder.Services.AddScoped<IHostelTransferVacateRepository, HostelTransferVacateRepository>();
builder.Services.AddScoped<IHostelDashboardRepository, HostelDashboardRepository>();
builder.Services.AddScoped<IHostelReportRepository, HostelReportRepository>();

// Transport Repositories
builder.Services.AddScoped<ITransportRouteRepository, TransportRouteRepository>();
builder.Services.AddScoped<IPickupPointRepository, PickupPointRepository>();
builder.Services.AddScoped<ITransportVehicleRepository, TransportVehicleRepository>();
builder.Services.AddScoped<ITransportDriverRepository, TransportDriverRepository>();
builder.Services.AddScoped<ITransportAttendantRepository, TransportAttendantRepository>();
builder.Services.AddScoped<ITransportVehicleAssignmentRepository, TransportVehicleAssignmentRepository>();
builder.Services.AddScoped<IStudentTransportAssignmentRepository, StudentTransportAssignmentRepository>();
builder.Services.AddScoped<IVehicleMaintenanceRepository, VehicleMaintenanceRepository>();
builder.Services.AddScoped<ITransportDashboardRepository, TransportDashboardRepository>();
builder.Services.AddScoped<ITransportReportRepository, TransportReportRepository>();
builder.Services.AddScoped<ITransportRepository, TransportRepository>();
builder.Services.AddScoped<ITransportOperationsRepository, TransportOperationsRepository>();
builder.Services.AddScoped<ITransportDriverDashboardRepository, TransportDriverDashboardRepository>();

// Payroll Repositories
builder.Services.AddScoped<IPayrollRepository, PayrollRepository>();
builder.Services.AddScoped<IReimbursementRepository, ReimbursementRepository>();

// Inventory Repository
builder.Services.AddScoped<IInventoryRepository, InventoryRepository>();
builder.Services.AddScoped<ILopConfigurationRepository, LopConfigurationRepository>();
builder.Services.AddScoped<IEnquiryRepository, EnquiryRepository>();
builder.Services.AddScoped<ILandingPageConfigRepository, LandingPageConfigRepository>();
builder.Services.AddScoped<IUserPreferencesRepository, UserPreferencesRepository>();
builder.Services.AddScoped<INonTeachingRepository, NonTeachingRepository>();
builder.Services.AddScoped<ISuperAdminRepository, SuperAdminRepository>();
builder.Services.AddScoped<ISuperAdminService, SuperAdminService>();

// Canteen Management Repositories
builder.Services.AddScoped<ICanteenOutletRepository, CanteenOutletRepository>();
builder.Services.AddScoped<ICanteenCategoryRepository, CanteenCategoryRepository>();
builder.Services.AddScoped<ICanteenMenuRepository, CanteenMenuRepository>();
builder.Services.AddScoped<ICanteenOrderRepository, CanteenOrderRepository>();
builder.Services.AddScoped<ICanteenDashboardRepository, CanteenDashboardRepository>();
builder.Services.AddScoped<ICanteenInventoryRepository, CanteenInventoryRepository>();
builder.Services.AddScoped<ICanteenFeedbackRepository, CanteenFeedbackRepository>();
builder.Services.AddScoped<ICanteenReportRepository, CanteenReportRepository>();
builder.Services.AddScoped<ICanteenSettingsRepository, CanteenSettingsRepository>();

// Syllabus Management Repository
builder.Services.AddScoped<ISyllabusRepository, SyllabusRepository>();
#endregion

#region Services
builder.Services.Configure<ChatbotSettings>(builder.Configuration.GetSection(ChatbotSettings.SectionName));
builder.Services.AddHttpClient("GeminiChatbot", client =>
{
    client.Timeout = TimeSpan.FromSeconds(30);
})
.ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
{
    PooledConnectionLifetime = TimeSpan.FromMinutes(10),
    AutomaticDecompression = System.Net.DecompressionMethods.GZip | System.Net.DecompressionMethods.Deflate
});
builder.Services.AddHttpClient("WebSearchClient", client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
})
.ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
{
    PooledConnectionLifetime = TimeSpan.FromMinutes(10),
    AutomaticDecompression = System.Net.DecompressionMethods.GZip | System.Net.DecompressionMethods.Deflate
});
builder.Services.AddSingleton<IChatbotNlpService, ChatbotNlpService>();
builder.Services.AddScoped<IWebSearchService, WebSearchService>();
builder.Services.AddScoped<IChatModerationService, ChatModerationService>();
builder.Services.AddScoped<IChatbotService, ChatbotService>();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, token) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        context.HttpContext.Response.Headers["Retry-After"] = "60";
        context.HttpContext.Response.ContentType = "application/json";
        await context.HttpContext.Response.WriteAsync(
            "{\"status\":false,\"message\":\"Too many requests. Please wait a moment and try again.\"}",
            token);
    };
    options.AddPolicy("ChatbotUserPolicy", httpContext =>
    {
        var userKey = httpContext.User?.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
            ?? httpContext.User?.FindFirst("UserId")?.Value
            ?? httpContext.User?.FindFirst("sub")?.Value
            ?? httpContext.Connection.RemoteIpAddress?.ToString()
            ?? "anonymous";

        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: $"chatbot:{userKey}",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 60,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            });
    });

    options.AddPolicy("AuthStrictPolicy", httpContext =>
    {
        var ip = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: $"auth:{ip}",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 100,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            });
    });

    options.AddPolicy("PublicEnquiryPolicy", httpContext =>
    {
        var ip = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: $"enquiry:{ip}",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 60,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            });
    });
});

builder.Services.AddScoped<IJwtTokenHelper, JwtTokenHelper>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IRoleManagementService, RoleManagementService>();
builder.Services.AddScoped<IUserManagementService, UserManagementService>();
builder.Services.AddScoped<IUserProvisioningService, UserProvisioningService>();
builder.Services.AddScoped<IEmailService, EmailService>();
builder.Services.AddScoped<IAdminService, AdminService>();
builder.Services.AddScoped<IDashboardService, DashboardService>();
builder.Services.AddScoped<ICampusAuthorizationService, CampusAuthorizationService>();
builder.Services.AddScoped<ITenantSecurityService, TenantSecurityService>();
builder.Services.AddScoped<INumberSeriesService, NumberSeriesService>();
builder.Services.AddScoped<ITemplateService, TemplateService>();
builder.Services.AddScoped<IHolidayService, HolidayService>();
builder.Services.AddScoped<IAttendanceTimingConfigService, AttendanceTimingConfigService>();

// Academic Calendar & Notifications Services
builder.Services.AddScoped<IAcademicCalendarService, AcademicCalendarService>();
builder.Services.AddScoped<INotificationService, NotificationService>();
builder.Services.AddScoped<IRealtimeEventService, RealtimeEventService>();
builder.Services.AddScoped<ISectionRollAllocationService, SectionRollAllocationService>();
builder.Services.AddScoped<IAcademicYearService, AcademicYearService>();
builder.Services.AddScoped<IBoardService, BoardService>();
builder.Services.AddScoped<ICampusService, CampusService>();
builder.Services.AddScoped<ILookupCacheService, LookupCacheService>();
builder.Services.AddScoped<IBoardExportService, BoardExportService>();
builder.Services.AddScoped<IDesignationService, DesignationService>();
builder.Services.AddScoped<IStaffService, StaffService>();
builder.Services.AddScoped<IStaffTransferService, StaffTransferService>();
builder.Services.AddScoped<IStaffExperienceService, StaffExperienceService>();
builder.Services.AddScoped<IDepartmentService, DepartmentService>();
builder.Services.AddScoped<IFeeService, FeeService>();
builder.Services.Configure<PaymentGatewaySettings>(builder.Configuration.GetSection("PaymentGateway"));
builder.Services.AddSingleton<CollegeManagement.API.Helpers.AppUrlResolver>();
builder.Services.AddScoped<IPaymentGatewayService, PaymentGatewayService>();
builder.Services.AddScoped<IPaymentSettlementService, PaymentSettlementService>();
builder.Services.AddScoped<IPaymentProofStorageService, PaymentProofStorageService>();
builder.Services.AddScoped<IPaymentUtrVerificationService, PaymentUtrVerificationService>();
builder.Services.AddScoped<IPaymentLedgerService, PaymentLedgerService>();
builder.Services.AddScoped<IPdfBrandingService, PdfBrandingService>();
builder.Services.AddScoped<IFeeReceiptPdfService, FeeReceiptPdfService>();
builder.Services.AddSingleton<CollegeManagement.API.Services.Implementations.PaymentEmailDispatchSignal>();
builder.Services.AddScoped<IPaymentEmailOutboxService, PaymentEmailOutboxService>();
builder.Services.AddScoped<IGroupService, GroupService>();
builder.Services.AddScoped<CollegeManagement.API.Services.IProgramService, CollegeManagement.API.Services.ProgramService>();
builder.Services.AddScoped<ISectionService, SectionService>();
builder.Services.AddScoped<ISubjectService, SubjectService>();
builder.Services.AddSingleton<IAttendanceCacheService, AttendanceCacheService>();
builder.Services.AddScoped<IAttendanceService, AttendanceService>();
builder.Services.AddScoped<IStaffAttendanceService, StaffAttendanceService>();
builder.Services.AddScoped<ILeaveManagementService, LeaveManagementService>();
builder.Services.AddScoped<ILeaveCategoryService, LeaveCategoryService>();
builder.Services.AddScoped<IStudentService, StudentService>();
builder.Services.AddScoped<IStudentAdmissionService, StudentAdmissionService>();
builder.Services.AddScoped<IAssignmentService, AssignmentService>();
builder.Services.AddScoped<IAssignmentSubmissionService, AssignmentSubmissionService>();
builder.Services.AddScoped<IExaminationService, ExaminationService>();
builder.Services.AddScoped<IExaminationExportService, ExaminationExportService>();
builder.Services.AddScoped<IPreviousYearPaperService, PreviousYearPaperService>();
builder.Services.AddScoped<IMarksService, MarksService>();
builder.Services.AddScoped<IEvaluationService, EvaluationService>();
builder.Services.AddScoped<IResultService, ResultService>();
builder.Services.AddScoped<IPromotionService, PromotionService>();
builder.Services.AddScoped<ICampusTransferRepository, CampusTransferRepository>();
builder.Services.AddScoped<ICampusTransferService, CampusTransferService>();
builder.Services.AddScoped<ITimetableService, TimetableService>();
builder.Services.AddScoped<ITimetableSubstitutionService, TimetableSubstitutionService>();
builder.Services.AddScoped<ITimetableExportService, TimetableExportService>();
builder.Services.AddScoped<IStudentExportService, StudentExportService>();
builder.Services.AddScoped<IStudentImportService, StudentImportService>();
builder.Services.AddScoped<IPeriodService, PeriodService>();
builder.Services.AddScoped<IPeriodStructureService, PeriodStructureService>();
builder.Services.AddScoped<IBreakTypeService, BreakTypeService>();
builder.Services.AddScoped<IRoomService, RoomService>();
builder.Services.AddScoped<IReportService, ReportService>();
builder.Services.AddScoped<IStudyMaterialService, StudyMaterialService>();
builder.Services.AddScoped<ICertificateService, CertificateService>();
builder.Services.AddScoped<ICertificateExportService, CertificateExportService>();
builder.Services.AddScoped<ICertificateDocumentStorageService, CertificateDocumentStorageService>();

// Hostel Services
builder.Services.AddScoped<IHostelBlockService, HostelBlockService>();
builder.Services.AddScoped<IRoomTypeConfigService, RoomTypeConfigService>();
builder.Services.AddScoped<IRoomMasterService, RoomMasterService>();
builder.Services.AddScoped<IHostelBedService, HostelBedService>();
builder.Services.AddScoped<IHostelWardenAssignmentService, HostelWardenAssignmentService>();
builder.Services.AddScoped<IHostelFeeConfigRepository, HostelFeeConfigRepository>();
builder.Services.AddScoped<IHostelFeeConfigService, HostelFeeConfigService>();
builder.Services.AddScoped<IFineRuleRepository, FineRuleRepository>();
builder.Services.AddScoped<IFineRuleService, FineRuleService>();
builder.Services.AddScoped<IHostelStudentAllocationService, HostelStudentAllocationService>();
builder.Services.AddScoped<IHostelAttendanceService, HostelAttendanceService>();
builder.Services.AddScoped<IHostelOutpassLeaveService, HostelOutpassLeaveService>();
builder.Services.AddScoped<IHostelTransferVacateService, HostelTransferVacateService>();
builder.Services.AddScoped<IHostelDashboardService, HostelDashboardService>();
builder.Services.AddScoped<IHostelReportService, HostelReportService>();

// Transport Services
builder.Services.AddScoped<ITransportRouteService, TransportRouteService>();
builder.Services.AddScoped<IPickupPointService, PickupPointService>();
builder.Services.AddScoped<ITransportVehicleService, TransportVehicleService>();
builder.Services.AddScoped<ITransportDriverService, TransportDriverService>();
builder.Services.AddScoped<ITransportAttendantService, TransportAttendantService>();
builder.Services.AddScoped<ITransportVehicleAssignmentService, TransportVehicleAssignmentService>();
builder.Services.AddScoped<IStudentTransportAssignmentService, StudentTransportAssignmentService>();
builder.Services.AddScoped<IVehicleMaintenanceService, VehicleMaintenanceService>();
builder.Services.AddScoped<ITransportDashboardService, TransportDashboardService>();
builder.Services.AddScoped<ITransportReportService, TransportReportService>();
builder.Services.AddScoped<IStudentTransportService, StudentTransportService>();
builder.Services.AddScoped<ITransportService, TransportService>();
builder.Services.AddScoped<IDriverAttendanceService, DriverAttendanceService>();
builder.Services.AddScoped<ITransportOperationsService, TransportOperationsService>();
builder.Services.AddScoped<ITransportDriverDashboardService, TransportDriverDashboardService>();

// Payroll Service
builder.Services.AddScoped<IPayrollService, PayrollService>();

// Reimbursement Service
builder.Services.AddScoped<IReimbursementService, ReimbursementService>();

// Inventory Service
builder.Services.AddScoped<IInventoryService, InventoryService>();
builder.Services.AddScoped<ILopConfigurationService, LopConfigurationService>();
builder.Services.AddScoped<IEnquiryService, EnquiryService>();
builder.Services.AddScoped<ILandingPageService, LandingPageService>();

builder.Services.AddHttpClient();
// Location Service
builder.Services.AddHttpClient<ILocationService, LocationService>(client =>
{
    client.BaseAddress = new Uri("https://api.postalpincode.in/");
});
builder.Services.AddHttpClient("RazorpayAssets", client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
});
// Background Services
builder.Services.AddHostedService<CollegeManagement.API.Services.Background.ExamAutoCompletionWorker>();
builder.Services.AddHostedService<CollegeManagement.API.Services.Background.FeeBackgroundHostedService>();
builder.Services.AddHostedService<CollegeManagement.API.Services.Background.NotificationHistoryCleanupWorker>();
builder.Services.AddHostedService<CollegeManagement.API.Services.Background.FeePaymentEmailDispatcherWorker>();
builder.Services.AddHostedService<CollegeManagement.API.Services.Background.DailyCanteenMenuCapacityResetWorker>();

// Canteen Management Services
builder.Services.AddScoped<ICanteenAuditService, CanteenAuditService>();
builder.Services.AddScoped<ICanteenNotificationService, CanteenNotificationService>();
builder.Services.AddScoped<ICanteenMediaStorageService, CanteenMediaStorageService>();
builder.Services.AddScoped<ICanteenOutletService, CanteenOutletService>();
builder.Services.AddScoped<ICanteenCategoryService, CanteenCategoryService>();
builder.Services.AddScoped<ICanteenMenuService, CanteenMenuService>();
builder.Services.AddScoped<ICanteenOrderService, CanteenOrderService>();
builder.Services.AddScoped<ICanteenDashboardService, CanteenDashboardService>();
builder.Services.AddScoped<ICanteenInventoryService, CanteenInventoryService>();
builder.Services.AddScoped<ICanteenFeedbackService, CanteenFeedbackService>();
builder.Services.AddScoped<ICanteenReportService, CanteenReportService>();
builder.Services.AddScoped<ICanteenSettingsService, CanteenSettingsService>();
builder.Services.AddScoped<ICanteenWalletService, CanteenWalletService>();

// Syllabus Management Service
builder.Services.AddScoped<ISyllabusService, SyllabusService>();
builder.Services.AddScoped<ISyllabusPdfExtractionService, SyllabusPdfExtractionService>();
#endregion

#region Email Configuration
builder.Services.Configure<EmailSettings>(builder.Configuration.GetSection("EmailSettings"));
#endregion

#region JWT Authentication
var jwtSettings = builder.Configuration.GetSection("JwtSettings");
var jwtKeyRaw = jwtSettings["Key"];
if (string.IsNullOrWhiteSpace(jwtKeyRaw) || Encoding.UTF8.GetByteCount(jwtKeyRaw) < 32)
{
    throw new InvalidOperationException(
        "JwtSettings:Key must be configured and at least 32 bytes long. Set JwtSettings__Key via environment variables or user secrets.");
}
var key = Encoding.UTF8.GetBytes(jwtKeyRaw);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.RequireHttpsMetadata = !builder.Environment.IsDevelopment();
    options.SaveToken = true;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = jwtSettings["Issuer"],
        ValidAudience = jwtSettings["Audience"],
        IssuerSigningKey = new SymmetricSecurityKey(key),
        ClockSkew = TimeSpan.Zero
    };
    options.Events = new JwtBearerEvents
    {
        OnTokenValidated = async context =>
        {
            var principal = context.Principal;
            if (principal == null) return;

            if (principal.IsInRole("Super Admin")
                || principal.HasClaim(c => (c.Type == ClaimTypes.Role || c.Type == "role")
                    && string.Equals(c.Value, "Super Admin", StringComparison.OrdinalIgnoreCase)))
            {
                return;
            }

            var userIdClaim = principal.FindFirst("UserId")
                           ?? principal.FindFirst(ClaimTypes.NameIdentifier)
                           ?? principal.FindFirst(JwtRegisteredClaimNames.Sub)
                           ?? principal.FindFirst("sub");

            if (userIdClaim == null || !int.TryParse(userIdClaim.Value, out int userId) || userId <= 0)
            {
                return;
            }

            var collegeIdClaim = principal.FindFirst("CollegeId") ?? principal.FindFirst("collegeId");
            int claimedCollegeId = int.TryParse(collegeIdClaim?.Value, out int cid) ? cid : 0;

            var catalog = context.HttpContext.RequestServices.GetService<ITenantCatalogService>();
            if (claimedCollegeId > 0 && catalog != null)
            {
                if (!await catalog.IsCollegeActiveAsync(claimedCollegeId, context.HttpContext.RequestAborted))
                {
                    context.Fail("Your college account is currently inactive or suspended.");
                    return;
                }
            }

            var cache = context.HttpContext.RequestServices.GetService<IMemoryCache>();
            var cacheKey = CollegeManagement.API.Helpers.RbacCacheKeys.UserActiveStatus(claimedCollegeId, userId);
            var roleCacheKey = CollegeManagement.API.Helpers.RbacCacheKeys.UserRoleId(claimedCollegeId, userId);
            var claimedRole = principal.FindFirst(ClaimTypes.Role)?.Value
                           ?? principal.FindFirst("role")?.Value;

            if (cache != null
                && cache.TryGetValue(cacheKey, out bool cachedIsActive)
                && cache.TryGetValue(roleCacheKey, out string? cachedRoleName))
            {
                if (!cachedIsActive)
                {
                    context.Fail("Account is inactive. Please contact your administrator.");
                    return;
                }
                if (!string.IsNullOrWhiteSpace(claimedRole)
                    && !string.IsNullOrWhiteSpace(cachedRoleName)
                    && !string.Equals(claimedRole.Trim(), cachedRoleName.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    context.Fail("Your role has changed. Please sign in again.");
                    return;
                }
                return;
            }

            var config = context.HttpContext.RequestServices.GetService<IConfiguration>();
            string? connStr = null;
            if (claimedCollegeId > 0 && catalog != null && catalog.IsMultiTenancyEnabled)
            {
                var tenant = await catalog.GetTenantByCollegeIdAsync(claimedCollegeId, context.HttpContext.RequestAborted);
                if (tenant != null)
                {
                    if (!tenant.IsActive)
                    {
                        context.Fail("College account is inactive or suspended.");
                        return;
                    }
                    connStr = tenant.ConnectionString;
                }
            }
            connStr ??= config?.GetConnectionString("DefaultConnection");
            if (string.IsNullOrWhiteSpace(connStr)) return;

            try
            {
                await using var conn = new MySqlConnection(connStr);
                await conn.OpenAsync(context.HttpContext.RequestAborted);
                await using var cmd = new MySqlCommand(
                    "SELECT u.IsActive, r.RoleName FROM Users u LEFT JOIN Roles r ON r.RoleId = u.RoleId WHERE u.UserId = @UserId LIMIT 1",
                    conn);
                cmd.Parameters.AddWithValue("@UserId", userId);
                await using var reader = await cmd.ExecuteReaderAsync(context.HttpContext.RequestAborted);

                if (await reader.ReadAsync(context.HttpContext.RequestAborted))
                {
                    bool isActive = !reader.IsDBNull(0) && Convert.ToBoolean(reader.GetValue(0));
                    string dbRoleName = reader.IsDBNull(1) ? string.Empty : reader.GetString(1);
                    cache?.Set(cacheKey, isActive, TimeSpan.FromSeconds(60));
                    cache?.Set(roleCacheKey, dbRoleName, TimeSpan.FromSeconds(60));
                    if (!isActive)
                    {
                        context.Fail("Account is inactive. Please contact your administrator.");
                    }
                    else if (!string.IsNullOrWhiteSpace(claimedRole)
                        && !string.IsNullOrWhiteSpace(dbRoleName)
                        && !string.Equals(claimedRole.Trim(), dbRoleName.Trim(), StringComparison.OrdinalIgnoreCase))
                    {
                        context.Fail("Your role has changed. Please sign in again.");
                    }
                }
                else
                {
                    context.Fail("User account no longer exists.");
                }
            }
            catch (Exception ex)
            {
                var logger = context.HttpContext.RequestServices
                    .GetService<ILoggerFactory>()
                    ?.CreateLogger("JwtActiveStatusValidation");
                logger?.LogWarning(ex, "Error verifying active user status for UserId {UserId} in CollegeId {CollegeId}", userId, claimedCollegeId);
                context.Fail("Unable to verify user account status.");
            }
        },
        OnMessageReceived = context =>
        {
            var accessToken = context.Request.Query["access_token"];
            var path = context.HttpContext.Request.Path;
            if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs"))
            {
                context.Token = accessToken;
            }
            return Task.CompletedTask;
        }
    };
});

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("RequireCanteenAdmin", policy =>
        policy.RequireRole("Super Admin", "Admin", "Principal", "Canteen Manager", "Canteen Admin"));
    options.AddPolicy("RequireStrictCanteenAdmin", policy =>
        policy.RequireRole("Canteen Manager", "Canteen Admin"));
    options.AddPolicy("RequireCanteenMenuAccess", policy =>
        policy.RequireRole("Super Admin", "Admin", "Principal", "Canteen Manager", "Canteen Admin", "Canteen Chef", "Canteen Staff"));
    options.AddPolicy("RequireCanteenStaffOrAdmin", policy =>
        policy.RequireRole("Super Admin", "Admin", "Principal", "Canteen Manager", "Canteen Admin", "Canteen Chef", "Canteen Staff", "Cashier", "Staff"));
    options.AddPolicy("RequireCanteenCashierOrAdmin", policy =>
        policy.RequireRole("Super Admin", "Admin", "Principal", "Canteen Manager", "Canteen Admin", "Cashier"));
    options.AddPolicy("RequireCanteenReportsAccess", policy =>
        policy.RequireRole("Super Admin", "Admin", "Principal", "Canteen Manager", "Canteen Admin", "Cashier", "Accountant"));
});
#endregion

#region API Versioning & Explorer
builder.Services.AddApiVersioning(options =>
{
    options.DefaultApiVersion = new ApiVersion(1, 0);
    options.AssumeDefaultVersionWhenUnspecified = true;
    options.ReportApiVersions = true;
})
.AddApiExplorer(options =>
{
    options.GroupNameFormat = "'v'VVV";
    options.SubstituteApiVersionInUrl = true;
});
#endregion

#region Swagger
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "Intermediate College Management System API",
        Version = "v1",
        Description = "College Management System REST APIs",
        Contact = new OpenApiContact
        {
            Name = "System Engineering Team",
            Email = "support@example.com"
        }
    });

    var xmlFile = $"{Assembly.GetExecutingAssembly().GetName().Name}.xml";
    var xmlPath = Path.Combine(AppContext.BaseDirectory, xmlFile);
    if (File.Exists(xmlPath))
    {
        c.IncludeXmlComments(xmlPath);
    }

    c.ResolveConflictingActions(apiDescriptions => apiDescriptions.First());
    c.CustomSchemaIds(type => type.FullName);

    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "JWT Authorization header using the Bearer scheme.",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT"
    });

    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});
#endregion

var app = builder.Build();

if (args.Contains("--test-timetable"))
{
    var connStr = app.Configuration.GetConnectionString("DefaultConnection")!;
    var tester = new CollegeManagement.API.Tests.TimetableOptimizationTester(connStr);
    await tester.RunAsync();
    return;
}

if (args.Contains("--deploy-certificate"))
{
    var connStr = app.Configuration.GetConnectionString("DefaultConnection")!;
    var success = await CollegeManagement.API.Tests.CertificateDbDeployer.DeployProceduresAsync(connStr);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-certificate"))
{
    var connStr = app.Configuration.GetConnectionString("DefaultConnection")!;
    var tester = new CollegeManagement.API.Tests.CertificateModuleBackendTester(connStr);
    var success = await tester.RunAllTestsAsync();
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--deploy-exam-cell"))
{
    var connStr = app.Configuration.GetConnectionString("DefaultConnection")!;
    var success = await CollegeManagement.API.Tests.ExamCellModuleDbDeployer.DeployProceduresAsync(connStr);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--deploy-driver"))
{
    var connStr = app.Configuration.GetConnectionString("DefaultConnection")!;
    var success = await CollegeManagement.API.Tests.DriverModuleDbDeployer.DeployProceduresAsync(connStr);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-driver"))
{
    var success = await CollegeManagement.API.Tests.DriverModuleBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-exam-cell"))
{
    var success = await CollegeManagement.API.Tests.ExamCellBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--deploy-inventory"))
{
    var connStr = app.Configuration.GetConnectionString("DefaultConnection")!;
    await CollegeManagement.API.Tests.InventoryDbDeployer.DeployAsync(connStr);
    return;
}

if (args.Contains("--test-inventory"))
{
    var success = await CollegeManagement.API.Tests.InventoryModuleBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--verify-inventory"))
{
    await CollegeManagement.API.Tests.InventoryVerificationRunner.RunAsync(app.Services);
    return;
}

if (args.Contains("--inspect-tenancy"))
{
    var migrator = app.Services.GetRequiredService<ITenantMigrationService>();
    var catalog = app.Services.GetRequiredService<ITenantCatalogService>();
    var report = await migrator.InspectAsync();
    Console.WriteLine($"SourceDB: {report.SourceDatabase} (Tables={report.SourceTablesCount}, Views={report.SourceViewsCount}, Routines={report.SourceRoutinesCount}, Triggers={report.SourceTriggersCount})");
    Console.WriteLine($"MasterDB: {report.MasterDatabase} (Exists={report.MasterCatalogExists}, Tenants={report.RegisteredTenantsCount}, Directory={report.DirectoryEntriesCount})");
    Console.WriteLine($"Databases: {string.Join(", ", report.Databases)}");
    Console.WriteLine("Grants:");
    foreach (var g in report.Grants) Console.WriteLine($"  {g}");
    Console.WriteLine("Source Colleges:");
    foreach (var c in report.SourceColleges)
        Console.WriteLine($"  CollegeId={c.CollegeId}, Code={c.CollegeCode}, Name={c.CollegeName}, Status={c.Status}, IsDeleted={c.IsDeleted}");

    // Collation & SP smoke audit across source and all registered tenant DBs
    await using (var srcConn = new MySqlConnection(catalog.DefaultConnectionString))
    {
        await srcConn.OpenAsync();
        await using (var cmd = new MySqlCommand(@"
            SELECT SCHEMA_NAME, DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME
            FROM information_schema.SCHEMATA
            WHERE SCHEMA_NAME = @Src OR SCHEMA_NAME = @Mst OR SCHEMA_NAME LIKE 'cms_college_%'
            ORDER BY SCHEMA_NAME;", srcConn))
        {
            cmd.Parameters.AddWithValue("@Src", report.SourceDatabase);
            cmd.Parameters.AddWithValue("@Mst", report.MasterDatabase);
            await using var rdr = await cmd.ExecuteReaderAsync();
            Console.WriteLine("Schema Collations:");
            while (await rdr.ReadAsync())
                Console.WriteLine($"  {rdr.GetString(0)}: charset={rdr.GetString(1)}, collation={rdr.GetString(2)}");
        }

        await using (var rColCmd = new MySqlCommand(@"
            SELECT ROUTINE_SCHEMA, DATABASE_COLLATION, COLLATION_CONNECTION, COUNT(*) AS Cnt
            FROM information_schema.ROUTINES
            WHERE ROUTINE_SCHEMA IN (@Src, 'cms_college_1', 'cms_college_3', 'cms_college_4', 'cms_college_8')
            GROUP BY ROUTINE_SCHEMA, DATABASE_COLLATION, COLLATION_CONNECTION
            ORDER BY ROUTINE_SCHEMA, Cnt DESC;", srcConn))
        {
            rColCmd.Parameters.AddWithValue("@Src", report.SourceDatabase);
            await using var rdr = await rColCmd.ExecuteReaderAsync();
            Console.WriteLine("Routine Collations (Source vs tenants):");
            while (await rdr.ReadAsync())
                Console.WriteLine($"  {rdr.GetString(0)}: DB_COLLATION={rdr.GetString(1)}, CONN_COLLATION={rdr.GetString(2)}, Count={rdr.GetInt32(3)}");
        }

        await using (var cColCmd = new MySqlCommand(@"
            SELECT TABLE_SCHEMA, COLLATION_NAME, COUNT(*) AS Cnt
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA IN (@Src, 'cms_college_1') AND COLLATION_NAME IS NOT NULL
            GROUP BY TABLE_SCHEMA, COLLATION_NAME
            ORDER BY TABLE_SCHEMA, Cnt DESC;", srcConn))
        {
            cColCmd.Parameters.AddWithValue("@Src", report.SourceDatabase);
            await using var rdr = await cColCmd.ExecuteReaderAsync();
            Console.WriteLine("Column Collations (Source vs cms_college_1):");
            while (await rdr.ReadAsync())
                Console.WriteLine($"  {rdr.GetString(0)}: ColCollation={rdr.GetString(1)}, Count={rdr.GetInt32(2)}");
        }

        await using (var pCmd = new MySqlCommand(@"
            SELECT SPECIFIC_SCHEMA, SPECIFIC_NAME, PARAMETER_NAME, CHARACTER_SET_NAME, COLLATION_NAME
            FROM information_schema.PARAMETERS
            WHERE SPECIFIC_SCHEMA IN (@Src, 'cms_college_1') AND SPECIFIC_NAME IN ('sp_GetRooms', 'sp_GetUserByEmail')
            ORDER BY SPECIFIC_SCHEMA, SPECIFIC_NAME, ORDINAL_POSITION;", srcConn))
        {
            pCmd.Parameters.AddWithValue("@Src", report.SourceDatabase);
            await using var rdr = await pCmd.ExecuteReaderAsync();
            Console.WriteLine("SP Parameter Collations (Source vs cms_college_1):");
            while (await rdr.ReadAsync())
                Console.WriteLine($"  {rdr.GetValue(0)}.{rdr.GetValue(1)}.{rdr.GetValue(2)}: cs={rdr.GetValue(3)}, col={rdr.GetValue(4)}");
        }

        string srcRooms = "OK", srcUsers = "OK";
        try
        {
            await using var roomCmd = new MySqlCommand("sp_GetRooms", srcConn) { CommandType = System.Data.CommandType.StoredProcedure };
            roomCmd.Parameters.AddWithValue("p_Building", DBNull.Value);
            roomCmd.Parameters.AddWithValue("p_Floor", DBNull.Value);
            roomCmd.Parameters.AddWithValue("p_RoomType", DBNull.Value);
            roomCmd.Parameters.AddWithValue("p_IsActive", 1);
            roomCmd.Parameters.AddWithValue("p_SearchTerm", DBNull.Value);
            roomCmd.Parameters.AddWithValue("p_OnlyAvailable", DBNull.Value);
            roomCmd.Parameters.AddWithValue("p_CampusId", 1);
            await using var rr = await roomCmd.ExecuteReaderAsync();
            while (await rr.ReadAsync()) { }
        }
        catch (Exception ex) { srcRooms = $"ERR: {ex.Message}"; }
        try
        {
            await using var uCmd = new MySqlCommand("sp_GetUserByEmail", srcConn) { CommandType = System.Data.CommandType.StoredProcedure };
            uCmd.Parameters.AddWithValue("p_Email", "ambalatharunkumar@gmail.com");
            await using var ur = await uCmd.ExecuteReaderAsync();
            while (await ur.ReadAsync()) { }
        }
        catch (Exception ex) { srcUsers = $"ERR: {ex.Message}"; }
        Console.WriteLine($"  SourceDB ({report.SourceDatabase}): sp_GetRooms={srcRooms} | sp_GetUserByEmail={srcUsers}");

        await using (var sc1 = new MySqlCommand("SHOW CREATE PROCEDURE `sp_GetRooms`;", srcConn))
        await using (var sr = await sc1.ExecuteReaderAsync())
        {
            if (await sr.ReadAsync()) Console.WriteLine($"  Source sp_GetRooms: charset={sr.GetValue(3)}, conn_col={sr.GetValue(4)}, db_col={sr.GetValue(5)}");
        }
        await using (var sc2 = new MySqlCommand("SHOW CREATE PROCEDURE `sp_GetUserByEmail`;", srcConn))
        await using (var sr = await sc2.ExecuteReaderAsync())
        {
            if (await sr.ReadAsync()) Console.WriteLine($"  Source sp_GetUserByEmail: charset={sr.GetValue(3)}, conn_col={sr.GetValue(4)}, db_col={sr.GetValue(5)}");
        }
    }

    foreach (var t in await catalog.GetAllActiveTenantsAsync())
    {
        try
        {
            await using var tConn = new MySqlConnection(t.ConnectionString);
            await tConn.OpenAsync();

            string? sampleEmail = null;
            await using (var eCmd = new MySqlCommand("SELECT Email FROM Users WHERE IsActive = 1 LIMIT 1;", tConn))
            {
                sampleEmail = (await eCmd.ExecuteScalarAsync())?.ToString();
            }

            try
            {
                await using (var diagCmd = new MySqlCommand(@"
                    SELECT @@collation_connection, @@collation_database, @@collation_server;", tConn))
                await using (var dr = await diagCmd.ExecuteReaderAsync())
                {
                    if (await dr.ReadAsync())
                        Console.WriteLine($"  Tenant {t.CollegeId} session: conn={dr.GetValue(0)}, db={dr.GetValue(1)}, srv={dr.GetValue(2)}");
                }
                if (t.CollegeId == 1)
                {
                    await using var rCol = new MySqlCommand(@"
                        SELECT COUNT(*) FROM information_schema.PARAMETERS
                        WHERE SPECIFIC_SCHEMA = DATABASE()
                          AND DATA_TYPE IN ('varchar', 'char', 'text', 'tinytext', 'mediumtext', 'longtext', 'enum', 'set')
                          AND COALESCE(COLLATION_NAME, '') <> 'utf8mb4_unicode_ci';", tConn);
                    var badParams = Convert.ToInt32(await rCol.ExecuteScalarAsync());
                    Console.WriteLine($"  Tenant {t.CollegeId} mismatched SP params: {badParams}");
                }
            }
            catch (Exception dx) { Console.WriteLine($"  Diag err: {dx.Message}"); }

            string roomsStatus = "OK";
            try
            {
                await using var roomCmd = new MySqlCommand("sp_GetRooms", tConn) { CommandType = System.Data.CommandType.StoredProcedure };
                roomCmd.Parameters.AddWithValue("p_Building", DBNull.Value);
                roomCmd.Parameters.AddWithValue("p_Floor", DBNull.Value);
                roomCmd.Parameters.AddWithValue("p_RoomType", DBNull.Value);
                roomCmd.Parameters.AddWithValue("p_IsActive", 1);
                roomCmd.Parameters.AddWithValue("p_SearchTerm", DBNull.Value);
                roomCmd.Parameters.AddWithValue("p_OnlyAvailable", DBNull.Value);
                roomCmd.Parameters.AddWithValue("p_CampusId", 1);
                await using var rr = await roomCmd.ExecuteReaderAsync();
                while (await rr.ReadAsync()) { }
            }
            catch (Exception ex) { roomsStatus = $"ERR: {ex.Message}"; }

            string roomsAfterSetNames = "N/A";
            try
            {
                await using var setCmd = new MySqlCommand("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;", tConn);
                await setCmd.ExecuteNonQueryAsync();
                await using var roomCmd2 = new MySqlCommand("sp_GetRooms", tConn) { CommandType = System.Data.CommandType.StoredProcedure };
                roomCmd2.Parameters.AddWithValue("p_Building", DBNull.Value);
                roomCmd2.Parameters.AddWithValue("p_Floor", DBNull.Value);
                roomCmd2.Parameters.AddWithValue("p_RoomType", DBNull.Value);
                roomCmd2.Parameters.AddWithValue("p_IsActive", 1);
                roomCmd2.Parameters.AddWithValue("p_SearchTerm", DBNull.Value);
                roomCmd2.Parameters.AddWithValue("p_OnlyAvailable", DBNull.Value);
                roomCmd2.Parameters.AddWithValue("p_CampusId", 1);
                await using var rr2 = await roomCmd2.ExecuteReaderAsync();
                while (await rr2.ReadAsync()) { }
                roomsAfterSetNames = "OK";
            }
            catch (Exception ex) { roomsAfterSetNames = $"ERR: {ex.Message}"; }

            string loginSpStatus = "N/A";
            int dirMatches = 0;
            if (!string.IsNullOrWhiteSpace(sampleEmail))
            {
                try
                {
                    await using var uCmd = new MySqlCommand("sp_GetUserByEmail", tConn) { CommandType = System.Data.CommandType.StoredProcedure };
                    uCmd.Parameters.AddWithValue("p_Email", sampleEmail);
                    await using var ur = await uCmd.ExecuteReaderAsync();
                    while (await ur.ReadAsync()) { }
                    loginSpStatus = "OK";
                }
                catch (Exception ex) { loginSpStatus = $"ERR: {ex.Message}"; }
                dirMatches = (await catalog.LookupUserTenantsAsync(sampleEmail)).Count;
            }

            Console.WriteLine($"  Tenant {t.CollegeId} ({t.DatabaseName}): sp_GetRooms={roomsStatus} | afterSetNames={roomsAfterSetNames} | sp_GetUserByEmail({sampleEmail})={loginSpStatus} | DirMatches={dirMatches}");
        }
        catch (Exception ex)
        {
            Console.WriteLine($"  Tenant {t.CollegeId} ({t.DatabaseName}) ERROR: {ex.Message}");
        }
    }
    return;
}

if (args.Contains("--migrate-shared-to-tenants"))
{
    int? onlyCollegeId = null;
    var colArg = args.FirstOrDefault(a => a.StartsWith("--college-id=", StringComparison.OrdinalIgnoreCase));
    if (colArg != null && int.TryParse(colArg.Split('=')[1], out int parsedId) && parsedId > 0)
    {
        onlyCollegeId = parsedId;
    }

    var migrator = app.Services.GetRequiredService<ITenantMigrationService>();
    var results = await migrator.MigrateSharedToTenantsAsync(onlyCollegeId);
    bool allOk = true;
    foreach (var r in results)
    {
        Console.WriteLine($"CollegeId={r.CollegeId} ({r.CollegeCode}) -> {r.TargetDatabase} | Success={r.Success} | Tables={r.TablesProcessed} | Rows={r.TotalRowsCopied} | Directory={r.DirectoryEntriesSynced} | Error={r.ErrorMessage}");
        if (!r.Success) allOk = false;
    }
    Environment.Exit(allOk ? 0 : 1);
    return;
}

if (args.Contains("--migrate-all-tenants"))
{
    var migrator = app.Services.GetRequiredService<ITenantMigrationService>();
    int count = await migrator.DeployStoredProceduresToAllTenantsAsync();
    Console.WriteLine($"Deployed stored procedures across {count} active tenant database(s).");
    return;
}

if (args.Contains("--sync-tenant-schemas"))
{
    var migrator = app.Services.GetRequiredService<ITenantMigrationService>();
    int count = await migrator.SyncAllTenantsSchemaFromSourceAsync();
    Console.WriteLine($"Synchronized schema & missing routines across {count} active tenant database(s).");
    return;
}

if (args.Contains("--rename-canteen-chef"))
{
    using var scope = app.Services.CreateScope();
    var sp = scope.ServiceProvider;
    var defaultDb = sp.GetRequiredService<CollegeManagement.API.Data.AppDbContext>();
    var masterDb = sp.GetRequiredService<CollegeManagement.API.Data.MasterDbContext>();
    var jobRunner = sp.GetRequiredService<ITenantJobRunner>();

    const string renameSql = @"
        UPDATE `Roles`
        SET `RoleName` = 'Canteen Chef', `StaffType` = 'Non-Teaching'
        WHERE `RoleName` = 'Canteen Staff'
          AND NOT EXISTS (
              SELECT 1 FROM (SELECT `RoleId` FROM `Roles` WHERE `RoleName` = 'Canteen Chef') AS existing_chef
          );";

    static async Task PrintCanteenRolesAsync(string label, CollegeManagement.API.Data.AppDbContext dbCtx, CancellationToken ct = default)
    {
        var conn = dbCtx.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
            await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT DATABASE() AS DbName, `RoleId`, `RoleName`, COALESCE(`StaffType`, '') AS StaffType FROM `Roles` WHERE `RoleName` LIKE '%Canteen%';";
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            Console.WriteLine($"[{label}] db={reader["DbName"]}, RoleId={reader["RoleId"]}, RoleName={reader["RoleName"]}, StaffType={reader["StaffType"]}");
        }
    }

    int defaultAffected = await defaultDb.Database.ExecuteSqlRawAsync(renameSql);
    int masterAffected = await masterDb.Database.ExecuteSqlRawAsync(
        "UPDATE `UserTenantDirectory` SET `RoleName` = 'Canteen Chef' WHERE `RoleName` = 'Canteen Staff';");
    Console.WriteLine($"Default DB Roles updated: {defaultAffected}; Master UserTenantDirectory updated: {masterAffected}");
    await PrintCanteenRolesAsync("Default", defaultDb);

    await jobRunner.RunForAllTenantsAsync("RenameCanteenChef", async (tenantSp, collegeId, ct) =>
    {
        var tenantDb = tenantSp.GetRequiredService<CollegeManagement.API.Data.AppDbContext>();
        int affected = await tenantDb.Database.ExecuteSqlRawAsync(renameSql, ct);
        Console.WriteLine($"Tenant CollegeId={collegeId} Roles updated: {affected}");
        await PrintCanteenRolesAsync($"Tenant:{collegeId}", tenantDb, ct);
    });
    return;
}

if (args.Contains("--rename-canteen-manager"))
{
    using var scope = app.Services.CreateScope();
    var sp = scope.ServiceProvider;
    var defaultDb = sp.GetRequiredService<CollegeManagement.API.Data.AppDbContext>();
    var masterDb = sp.GetRequiredService<CollegeManagement.API.Data.MasterDbContext>();
    var jobRunner = sp.GetRequiredService<ITenantJobRunner>();

    const string renameManagerSql = @"
        UPDATE `Roles`
        SET `RoleName` = 'Canteen Manager',
            `RoleCode` = 'CANTEEN_MANAGER',
            `StaffType` = 'Non-Teaching'
        WHERE `RoleName` = 'Canteen Admin'
          AND NOT EXISTS (
              SELECT 1 FROM (SELECT `RoleId` FROM `Roles` WHERE `RoleName` = 'Canteen Manager') AS existing_mgr
          );";

    static async Task PrintCanteenMgrRolesAsync(string label, CollegeManagement.API.Data.AppDbContext dbCtx, CancellationToken ct = default)
    {
        var conn = dbCtx.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
            await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT DATABASE() AS DbName, `RoleId`, `RoleCode`, `RoleName`, COALESCE(`StaffType`, '') AS StaffType FROM `Roles` WHERE `RoleName` LIKE '%Canteen%';";
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            Console.WriteLine($"[{label}] db={reader["DbName"]}, RoleId={reader["RoleId"]}, Code={reader["RoleCode"]}, RoleName={reader["RoleName"]}, StaffType={reader["StaffType"]}");
        }
    }

    int defaultAffected = await defaultDb.Database.ExecuteSqlRawAsync(renameManagerSql);
    int masterAffected = await masterDb.Database.ExecuteSqlRawAsync(
        "UPDATE `UserTenantDirectory` SET `RoleName` = 'Canteen Manager' WHERE `RoleName` = 'Canteen Admin';");
    Console.WriteLine($"Default DB Roles updated: {defaultAffected}; Master UserTenantDirectory updated: {masterAffected}");
    await PrintCanteenMgrRolesAsync("Default", defaultDb);

    await jobRunner.RunForAllTenantsAsync("RenameCanteenManager", async (tenantSp, collegeId, ct) =>
    {
        var tenantDb = tenantSp.GetRequiredService<CollegeManagement.API.Data.AppDbContext>();
        int affected = await tenantDb.Database.ExecuteSqlRawAsync(renameManagerSql, ct);
        Console.WriteLine($"Tenant CollegeId={collegeId} Roles updated: {affected}");
        await PrintCanteenMgrRolesAsync($"Tenant:{collegeId}", tenantDb, ct);
    });
    return;
}

if (args.Contains("--sync-wallet-schema"))
{
    const string walletSchemaSql = @"
        CREATE TABLE IF NOT EXISTS `CanteenWallets` (
            `WalletId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            `CollegeId` INT NOT NULL DEFAULT 1,
            `CampusId` INT NOT NULL DEFAULT 1,
            `UserId` INT NOT NULL,
            `Balance` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
            `TotalCredited` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
            `TotalDebited` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
            `Status` VARCHAR(20) NOT NULL DEFAULT 'Active',
            `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            `UpdatedByUserId` INT NULL,
            UNIQUE KEY `uq_canteen_wallet_campus_user` (`CampusId`, `UserId`),
            INDEX `idx_canteen_wallets_tenant` (`CollegeId`, `CampusId`),
            CONSTRAINT `fk_canteen_wallet_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

        CREATE TABLE IF NOT EXISTS `CanteenWalletTopUpRequests` (
            `TopUpRequestId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            `RequestCode` VARCHAR(40) NOT NULL,
            `CollegeId` INT NOT NULL DEFAULT 1,
            `CampusId` INT NOT NULL DEFAULT 1,
            `WalletId` INT NOT NULL,
            `UserId` INT NOT NULL,
            `Amount` DECIMAL(12,2) NOT NULL,
            `UtrNumber` VARCHAR(30) NOT NULL,
            `ActiveUtrLock` VARCHAR(30) GENERATED ALWAYS AS (CASE WHEN `Status` IN ('Pending', 'Approved') THEN `UtrNumber` ELSE NULL END) STORED,
            `PaymentMode` VARCHAR(30) NOT NULL DEFAULT 'UPI',
            `ProofFileName` VARCHAR(255) NULL,
            `ProofStoragePath` VARCHAR(500) NULL,
            `ProofContentType` VARCHAR(100) NULL,
            `Status` VARCHAR(30) NOT NULL DEFAULT 'Pending',
            `Remarks` VARCHAR(300) NULL,
            `SubmittedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `ReviewedByUserId` INT NULL,
            `ReviewedByName` VARCHAR(150) NULL,
            `ReviewedByRole` VARCHAR(60) NULL,
            `ReviewedAt` DATETIME NULL,
            `RejectionReason` VARCHAR(300) NULL,
            UNIQUE KEY `uq_canteen_wallet_topup_code` (`RequestCode`),
            UNIQUE KEY `uq_canteen_wallet_topup_active_utr` (`CampusId`, `ActiveUtrLock`),
            INDEX `idx_canteen_wallet_topup_status` (`CampusId`, `Status`, `SubmittedAt`),
            INDEX `idx_canteen_wallet_topup_user` (`UserId`, `SubmittedAt`),
            CONSTRAINT `fk_canteen_wallet_topup_wallet` FOREIGN KEY (`WalletId`) REFERENCES `CanteenWallets` (`WalletId`) ON DELETE CASCADE,
            CONSTRAINT `fk_canteen_wallet_topup_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

        CREATE TABLE IF NOT EXISTS `CanteenWalletTransactions` (
            `TransactionId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            `TransactionCode` VARCHAR(45) NOT NULL,
            `CollegeId` INT NOT NULL DEFAULT 1,
            `CampusId` INT NOT NULL DEFAULT 1,
            `WalletId` INT NOT NULL,
            `UserId` INT NOT NULL,
            `TransactionType` VARCHAR(10) NOT NULL,
            `Category` VARCHAR(30) NOT NULL,
            `Amount` DECIMAL(12,2) NOT NULL,
            `BalanceBefore` DECIMAL(12,2) NOT NULL,
            `BalanceAfter` DECIMAL(12,2) NOT NULL,
            `UsedFor` VARCHAR(300) NOT NULL,
            `ReferenceType` VARCHAR(40) NULL,
            `ReferenceId` VARCHAR(64) NULL,
            `UtrNumber` VARCHAR(30) NULL,
            `PerformedByUserId` INT NULL,
            `PerformedByName` VARCHAR(150) NULL,
            `PerformedByRole` VARCHAR(60) NULL,
            `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY `uq_canteen_wallet_txn_code` (`TransactionCode`),
            UNIQUE KEY `uq_canteen_wallet_txn_ref` (`ReferenceType`, `ReferenceId`, `Category`),
            INDEX `idx_canteen_wallet_txn_wallet` (`WalletId`, `CreatedAt`),
            INDEX `idx_canteen_wallet_txn_user` (`UserId`, `CreatedAt`),
            CONSTRAINT `fk_canteen_wallet_txn_wallet` FOREIGN KEY (`WalletId`) REFERENCES `CanteenWallets` (`WalletId`) ON DELETE CASCADE,
            CONSTRAINT `fk_canteen_wallet_txn_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ";

    using var scope = app.Services.CreateScope();
    var sp = scope.ServiceProvider;
    var defaultDb = sp.GetRequiredService<CollegeManagement.API.Data.AppDbContext>();
    var jobRunner = sp.GetRequiredService<ITenantJobRunner>();

    await defaultDb.Database.ExecuteSqlRawAsync(walletSchemaSql);
    Console.WriteLine("Default DB Canteen Wallet tables ensured.");

    await jobRunner.RunForAllTenantsAsync("SyncCanteenWalletSchema", async (tenantSp, collegeId, ct) =>
    {
        var tenantDb = tenantSp.GetRequiredService<CollegeManagement.API.Data.AppDbContext>();
        await tenantDb.Database.ExecuteSqlRawAsync(walletSchemaSql, ct);
        Console.WriteLine($"Tenant CollegeId={collegeId} Canteen Wallet tables ensured.");
    });
    return;
}

if (args.Contains("--sync-canteen-sps"))
{
    var scriptPath = Path.Combine(app.Environment.ContentRootPath, "Database", "Canteen", "01_Canteen_Schema_And_SPs.sql");
    if (!File.Exists(scriptPath))
    {
        throw new FileNotFoundException($"Canteen SQL script not found at {scriptPath}");
    }

    var targetProcs = new[]
    {
        "sp_Canteen_GetDashboardSummary",
        "sp_Canteen_GetLiveOrders",
        "sp_Canteen_GenerateNextDailyToken"
    };

    var fullSql = await File.ReadAllTextAsync(scriptPath);
    var statements = new List<string>();
    var delimiter = ";";
    var sb = new System.Text.StringBuilder();

    foreach (var rawLine in fullSql.Split(new[] { "\r\n", "\r", "\n" }, StringSplitOptions.None))
    {
        var trimmed = rawLine.Trim();
        if (trimmed.StartsWith("--") ||
            (trimmed.StartsWith("/*") && trimmed.EndsWith("*/")) ||
            trimmed.StartsWith("USE ", StringComparison.OrdinalIgnoreCase))
        {
            continue;
        }

        if (trimmed.StartsWith("DELIMITER", StringComparison.OrdinalIgnoreCase))
        {
            delimiter = trimmed.Substring(9).Trim();
            continue;
        }

        var activeDelim = string.IsNullOrEmpty(delimiter) ? ";" : delimiter;
        if (trimmed.EndsWith(activeDelim))
        {
            sb.AppendLine(rawLine.Substring(0, rawLine.LastIndexOf(activeDelim, StringComparison.Ordinal)));
            var stmt = sb.ToString().Trim();
            sb.Clear();
            if (!string.IsNullOrWhiteSpace(stmt) &&
                targetProcs.Any(p => stmt.Contains(p, StringComparison.OrdinalIgnoreCase)))
            {
                statements.Add(stmt);
            }
        }
        else
        {
            sb.AppendLine(rawLine);
        }
    }

    static async Task DeployCanteenProcsAsync(string label, CollegeManagement.API.Data.AppDbContext dbCtx, List<string> stmts, CancellationToken ct)
    {
        var conn = dbCtx.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
            await conn.OpenAsync(ct);

        var recentOrders = await Dapper.SqlMapper.QueryAsync<dynamic>(conn, new Dapper.CommandDefinition(
            @"SELECT o.OrderId, o.Token, o.Status,
                     COALESCE((SELECT pt.Status FROM CanteenPaymentTransactions pt WHERE pt.OrderId = o.OrderId ORDER BY pt.PaidAt DESC LIMIT 1), 'Pending') AS PayStatus,
                     COALESCE((SELECT pt.Method FROM CanteenPaymentTransactions pt WHERE pt.OrderId = o.OrderId ORDER BY pt.PaidAt DESC LIMIT 1), '') AS PayMethod,
                     o.TotalAmount, o.OrderDate, o.CustomerName, o.OutletId, o.CampusId
              FROM CanteenOrders o
              ORDER BY o.OrderDate DESC, o.OrderId DESC
              LIMIT 15;", cancellationToken: ct));

        Console.WriteLine($"\n[{label}] db={conn.Database} Recent CanteenOrders:");
        foreach (var o in recentOrders)
        {
            Console.WriteLine($"  OrderId={o.OrderId} Token={o.Token} Customer={o.CustomerName} Amount={o.TotalAmount} Status={o.Status} PayStatus={o.PayStatus} PayMethod={o.PayMethod} Date={o.OrderDate:yyyy-MM-dd HH:mm:ss} Outlet={o.OutletId} Campus={o.CampusId}");
        }

        foreach (var stmt in stmts)
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = stmt;
            await cmd.ExecuteNonQueryAsync(ct);
        }
        Console.WriteLine($"[{label}] Deployed {stmts.Count} Canteen SP statements.");
    }

    using var scope = app.Services.CreateScope();
    var sp = scope.ServiceProvider;
    var defaultDb = sp.GetRequiredService<CollegeManagement.API.Data.AppDbContext>();
    var jobRunner = sp.GetRequiredService<ITenantJobRunner>();

    await DeployCanteenProcsAsync("DefaultDB", defaultDb, statements, CancellationToken.None);

    await jobRunner.RunForAllTenantsAsync("SyncCanteenSPs", async (tenantSp, collegeId, ct) =>
    {
        var tenantDb = tenantSp.GetRequiredService<CollegeManagement.API.Data.AppDbContext>();
        await DeployCanteenProcsAsync($"Tenant:{collegeId}", tenantDb, statements, ct);
    });
    return;
}

if (args.Contains("--verify-superadmin-e2e"))
{
    using var scope = app.Services.CreateScope();
    var sp = scope.ServiceProvider;
    var superAdminService = sp.GetRequiredService<ISuperAdminService>();
    var catalog = sp.GetRequiredService<ITenantCatalogService>();
    var suffix = DateTime.UtcNow.ToString("yyMMddHHmmss");
    var testCode = $"TST{suffix.Substring(suffix.Length - 6)}";
    var admin1Email = $"e2e.admin1.{suffix}@testcollege.local";
    var admin2Email = $"e2e.admin2.{suffix}@testcollege.local";
    int createdCollegeId = 0;
    int admin2PlatformUserId = 0;
    string? targetDbName = null;

    try
    {
        var sw = System.Diagnostics.Stopwatch.StartNew();
        createdCollegeId = await superAdminService.CreateCollegeAsync(new CollegeManagement.API.DTOs.SuperAdmin.CreateCollegeRequest
        {
            Name = $"E2E Test College {suffix}",
            Code = testCode,
            Email = $"office.{suffix}@testcollege.local",
            Phone = "9000011111",
            Address = "Test Campus Road",
            Admin = "E2E Primary Admin",
            AdminEmail = admin1Email,
            AdminPassword = "Test@12345",
            SendWelcomeEmail = false
        }, "E2EVerifier");
        sw.Stop();
        Console.WriteLine($"[1/6] CreateCollegeAsync succeeded in {sw.Elapsed.TotalSeconds:F1}s -> CollegeId={createdCollegeId}");

        var tenant = await catalog.GetTenantByCollegeIdAsync(createdCollegeId);
        if (tenant == null || !tenant.IsActive)
            throw new Exception("Tenant record missing or inactive in cms_master.Tenants.");
        targetDbName = tenant.DatabaseName;

        await using var tenantConn = new MySqlConnection(tenant.ConnectionString);
        await tenantConn.OpenAsync();
        await using (var tblCmd = new MySqlCommand("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE';", tenantConn))
        await using (var spCmd = new MySqlCommand("SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE();", tenantConn))
        await using (var deptCmd = new MySqlCommand("SELECT COUNT(*) FROM Departments;", tenantConn))
        await using (var uCmd = new MySqlCommand("SELECT COUNT(*) FROM Users WHERE LOWER(Email) = @e;", tenantConn))
        {
            uCmd.Parameters.AddWithValue("@e", admin1Email);
            var tblCnt = Convert.ToInt32(await tblCmd.ExecuteScalarAsync());
            var spCnt = Convert.ToInt32(await spCmd.ExecuteScalarAsync());
            var deptCnt = Convert.ToInt32(await deptCmd.ExecuteScalarAsync());
            var uCnt = Convert.ToInt32(await uCmd.ExecuteScalarAsync());
            Console.WriteLine($"[2/6] Tenant DB '{targetDbName}' verified: Tables={tblCnt}, Routines={spCnt}, Departments={deptCnt}, Admin1InTenantUsers={uCnt}");
            if (tblCnt < 200 || spCnt < 1200 || uCnt != 1)
                throw new Exception($"Provisioning check failed: Tables={tblCnt}, Routines={spCnt}, Admin1={uCnt}");
        }

        var dir1 = await catalog.LookupUserTenantsAsync(admin1Email);
        if (!dir1.Any(x => x.CollegeId == createdCollegeId))
            throw new Exception("Admin1 lookup failed in cms_master.UserTenantDirectory.");
        await using (var roomTestCmd = new MySqlCommand("sp_GetRooms", tenantConn) { CommandType = System.Data.CommandType.StoredProcedure })
        {
            roomTestCmd.Parameters.AddWithValue("p_Building", DBNull.Value);
            roomTestCmd.Parameters.AddWithValue("p_Floor", DBNull.Value);
            roomTestCmd.Parameters.AddWithValue("p_RoomType", DBNull.Value);
            roomTestCmd.Parameters.AddWithValue("p_IsActive", 1);
            roomTestCmd.Parameters.AddWithValue("p_SearchTerm", DBNull.Value);
            roomTestCmd.Parameters.AddWithValue("p_OnlyAvailable", DBNull.Value);
            roomTestCmd.Parameters.AddWithValue("p_CampusId", 1);
            await using var rr = await roomTestCmd.ExecuteReaderAsync();
            while (await rr.ReadAsync()) { }
        }
        await using (var loginSpCmd = new MySqlCommand("sp_GetUserByEmail", tenantConn) { CommandType = System.Data.CommandType.StoredProcedure })
        {
            loginSpCmd.Parameters.AddWithValue("p_Email", admin1Email);
            await using var lr = await loginSpCmd.ExecuteReaderAsync();
            if (!await lr.ReadAsync()) throw new Exception("sp_GetUserByEmail returned 0 rows for new college Admin1.");
        }
        Console.WriteLine($"[3/6] Directory lookup + sp_GetRooms + sp_GetUserByEmail verified -> CollegeId={dir1[0].CollegeId}");

        admin2PlatformUserId = await superAdminService.CreateCollegeAdminAsync(new CollegeManagement.API.DTOs.SuperAdmin.CreateCollegeAdminRequest
        {
            CollegeId = createdCollegeId,
            Name = "E2E Secondary Admin",
            Email = admin2Email,
            Phone = "9000022222",
            Password = "Init@12345",
            Active = true,
            SendWelcomeEmail = false
        }, "E2EVerifier");
        var dir2 = await catalog.LookupUserTenantsAsync(admin2Email);
        string? admin2TenantHashBefore;
        await using (var hCmd = new MySqlCommand("SELECT PasswordHash FROM Users WHERE LOWER(Email) = @e LIMIT 1;", tenantConn))
        {
            hCmd.Parameters.AddWithValue("@e", admin2Email);
            admin2TenantHashBefore = (await hCmd.ExecuteScalarAsync())?.ToString();
        }
        if (string.IsNullOrEmpty(admin2TenantHashBefore) || !dir2.Any(x => x.CollegeId == createdCollegeId))
            throw new Exception("Secondary admin sync to tenant DB / directory failed.");
        Console.WriteLine($"[4/6] Secondary Admin synced to '{targetDbName}' + directory (PlatformUserId={admin2PlatformUserId}).");

        await superAdminService.ResetUserPasswordAsync(admin2PlatformUserId, "NewPass@999", "E2EVerifier");
        string? admin2TenantHashAfter;
        await using (var hCmd2 = new MySqlCommand("SELECT PasswordHash FROM Users WHERE LOWER(Email) = @e LIMIT 1;", tenantConn))
        {
            hCmd2.Parameters.AddWithValue("@e", admin2Email);
            admin2TenantHashAfter = (await hCmd2.ExecuteScalarAsync())?.ToString();
        }
        if (string.IsNullOrEmpty(admin2TenantHashAfter) || admin2TenantHashAfter == admin2TenantHashBefore ||
            !CollegeManagement.API.Helpers.PasswordHasher.VerifyPassword("NewPass@999", admin2TenantHashAfter))
            throw new Exception("Password reset did not sync to tenant DB Users table.");
        Console.WriteLine("[5/6] ResetUserPasswordAsync verified against tenant DB PasswordHash.");

        await superAdminService.UpdateCollegeStatusAsync(createdCollegeId, "Suspended", "E2EVerifier");
        var suspendedTenant = await catalog.GetTenantByCollegeIdAsync(createdCollegeId);
        if (suspendedTenant == null || suspendedTenant.IsActive)
            throw new Exception("UpdateCollegeStatusAsync('Suspended') failed to mark tenant inactive in cms_master.");
        Console.WriteLine("[6/6] UpdateCollegeStatusAsync('Suspended') verified in cms_master + tenant DB.");
        Console.WriteLine("E2E_VERIFICATION_PASSED");
    }
    finally
    {
        if (createdCollegeId > 0)
        {
            try
            {
                if (!string.IsNullOrWhiteSpace(targetDbName))
                {
                    await using var rootConn = new MySqlConnection(catalog.DefaultConnectionString);
                    await rootConn.OpenAsync();
                    await using var dropCmd = new MySqlCommand($"DROP DATABASE IF EXISTS `{targetDbName}`;", rootConn);
                    await dropCmd.ExecuteNonQueryAsync();
                }

                await using var masterConn = new MySqlConnection(catalog.MasterConnectionString);
                await masterConn.OpenAsync();
                await using (var mCmd = new MySqlCommand("DELETE FROM UserTenantDirectory WHERE CollegeId = @c; DELETE FROM TenantMigrationHistory WHERE CollegeId = @c; DELETE FROM Tenants WHERE CollegeId = @c;", masterConn))
                {
                    mCmd.Parameters.AddWithValue("@c", createdCollegeId);
                    await mCmd.ExecuteNonQueryAsync();
                }

                await using var defConn = new MySqlConnection(catalog.DefaultConnectionString);
                await defConn.OpenAsync();
                await using (var dCmd = new MySqlCommand("SET FOREIGN_KEY_CHECKS=0; DELETE FROM AuditLogs WHERE CollegeId = @c; DELETE FROM Users WHERE CollegeId = @c; DELETE FROM NumberSeriesConfigurations WHERE CollegeId = @c; DELETE FROM CollegeSubscriptions WHERE CollegeId = @c; DELETE FROM Campuses WHERE CollegeId = @c; DELETE FROM Colleges WHERE CollegeId = @c; SET FOREIGN_KEY_CHECKS=1;", defConn))
                {
                    dCmd.Parameters.AddWithValue("@c", createdCollegeId);
                    await dCmd.ExecuteNonQueryAsync();
                }

                catalog.InvalidateTenantCache(createdCollegeId, testCode);
                Console.WriteLine($"Cleanup completed for temporary CollegeId={createdCollegeId} ({targetDbName}).");
            }
            catch (Exception cleanupEx)
            {
                Console.WriteLine($"Cleanup warning: {cleanupEx.Message}");
            }
        }
    }
    return;
}

if (args.Contains("--test-student-management"))
{
    var success = await CollegeManagement.API.Tests.StudentManagementModuleBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-section-allocation"))
{
    var success = await CollegeManagement.API.Tests.SectionAllocationModuleBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-student-attendance"))
{
    var success = await CollegeManagement.API.Tests.StudentAttendanceModuleBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-promotion"))
{
    var success = await CollegeManagement.API.Tests.PromotionModuleBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-holiday"))
{
    var success = await CollegeManagement.API.Tests.HolidayModuleBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-transport"))
{
    var success = await CollegeManagement.API.Tests.TransportModuleBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-audit"))
{
    var tester = new CollegeManagement.API.Tests.AuditModuleBackendTester(app.Services);
    await tester.RunAllTestsAsync();
    return;
}

if (args.Contains("--test-student-portal"))
{
    var success = await CollegeManagement.API.Tests.StudentPortalBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-parent-portal"))
{
    var success = await CollegeManagement.API.Tests.ParentPortalBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-fee-gateway-flow"))
{
    var success = await CollegeManagement.API.Tests.PaymentSettlementReceiptEmailTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-faculty-portal"))
{
    var success = await CollegeManagement.API.Tests.FacultyPortalBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-previous-papers"))
{
    var success = await CollegeManagement.API.Tests.PreviousYearPaperBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}

if (args.Contains("--test-canteen-wallet"))
{
    var success = await CollegeManagement.API.Tests.CanteenWalletBackendTester.RunAllTestsAsync(app.Services);
    Environment.Exit(success ? 0 : 1);
    return;
}


#region Pipeline Middleware
var forwardedHeadersOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
};
forwardedHeadersOptions.KnownNetworks.Clear();
forwardedHeadersOptions.KnownProxies.Clear();
var trustedProxiesConfig = app.Configuration.GetSection("SecuritySettings:TrustedProxies").Get<string[]>() ?? Array.Empty<string>();
CollegeManagement.API.Helpers.ClientIpHelper.ConfigureTrustedProxies(trustedProxiesConfig);
foreach (var proxy in trustedProxiesConfig)
{
    if (System.Net.IPAddress.TryParse(proxy, out var ip))
    {
        forwardedHeadersOptions.KnownProxies.Add(ip);
    }
}
app.UseForwardedHeaders(forwardedHeadersOptions);

app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Frame-Options"] = "SAMEORIGIN";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    context.Response.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(self)";
    context.Response.Headers["X-XSS-Protection"] = "0";
    await next();
});

app.UseCors("AllowFrontend");
app.UseMiddleware<GlobalExceptionMiddleware>();
app.UseSerilogRequestLogging(options =>
{
    options.MessageTemplate = "HTTP {RequestMethod} {RequestPath} responded {StatusCode} in {Elapsed:0.0000} ms";
});

#region Swagger UI
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(c =>
    {
        c.SwaggerEndpoint("/swagger/v1/swagger.json", "College Management API v1");
        c.RoutePrefix = "swagger";
    });
}
#endregion

if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
app.UseStaticFiles();

var webRootPath = app.Environment.WebRootPath ?? Path.Combine(app.Environment.ContentRootPath, "wwwroot");
if (!Directory.Exists(webRootPath))
{
    Directory.CreateDirectory(webRootPath);
}

var staffPhotosDir = Path.Combine(webRootPath, "uploads", "staff-photos");
if (!Directory.Exists(staffPhotosDir))
{
    Directory.CreateDirectory(staffPhotosDir);
}

var staffDocsDir = Path.Combine(webRootPath, "uploads", "staff-documents");
if (!Directory.Exists(staffDocsDir))
{
    Directory.CreateDirectory(staffDocsDir);
}

var uploadsDir = Path.Combine(app.Environment.ContentRootPath, "Uploads");
if (!Directory.Exists(uploadsDir))
{
    Directory.CreateDirectory(uploadsDir);
}

app.Use(async (context, next) =>
{
    var reqPath = context.Request.Path.Value ?? string.Empty;
    if (reqPath.StartsWith("/uploads/offer-letters", StringComparison.OrdinalIgnoreCase)
        || reqPath.StartsWith("/uploads/staff-documents", StringComparison.OrdinalIgnoreCase)
        || reqPath.StartsWith("/uploads/submissions", StringComparison.OrdinalIgnoreCase)
        || reqPath.StartsWith("/uploads/student-documents", StringComparison.OrdinalIgnoreCase)
        || reqPath.StartsWith("/uploads/certificates", StringComparison.OrdinalIgnoreCase)
        || reqPath.StartsWith("/uploads/kyc", StringComparison.OrdinalIgnoreCase)
        || reqPath.StartsWith("/uploads/reimbursements", StringComparison.OrdinalIgnoreCase))
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return;
    }
    if (reqPath.StartsWith("/uploads", StringComparison.OrdinalIgnoreCase))
    {
        var ext = Path.GetExtension(reqPath).ToLowerInvariant();
        if (ext is ".html" or ".htm" or ".js" or ".mjs" or ".php" or ".aspx" or ".exe" or ".bat" or ".ps1" or ".sh" or ".dll")
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }
    }
    await next();
});

var wwwrootUploads = Path.Combine(webRootPath, "uploads");
if (Directory.Exists(wwwrootUploads))
{
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(wwwrootUploads),
        RequestPath = "/uploads",
        OnPrepareResponse = ctx =>
        {
            ctx.Context.Response.Headers["X-Content-Type-Options"] = "nosniff";
            ctx.Context.Response.Headers["Cache-Control"] = "private, no-store";
        }
    });
}

app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(uploadsDir),
    RequestPath = "/Uploads",
    OnPrepareResponse = ctx =>
    {
        ctx.Context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        ctx.Context.Response.Headers["Cache-Control"] = "private, no-store";
    }
});
app.UseSession();
app.UseAuthentication();
app.UseMiddleware<CollegeManagement.API.Middleware.TenantResolutionMiddleware>();

#region Legacy Route Rewrite Middleware
app.Use(async (context, next) =>
{
    var path = context.Request.Path.Value ?? "";

    if (path.Equals("/detail", StringComparison.OrdinalIgnoreCase) ||
        path.Equals("/api/detail", StringComparison.OrdinalIgnoreCase) ||
        path.Equals("/api/Evaluations/detail", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/Evaluations/admin/detail";
    }
    else if (path.Equals("/status", StringComparison.OrdinalIgnoreCase) ||
             path.Equals("/api/status", StringComparison.OrdinalIgnoreCase) ||
             path.Equals("/api/Evaluations/status", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/Evaluations/admin/status";
    }
    else if (path.Equals("/global-approval", StringComparison.OrdinalIgnoreCase) ||
             path.Equals("/api/global-approval", StringComparison.OrdinalIgnoreCase) ||
             path.Equals("/api/Evaluations/global-approval", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/Evaluations/admin/global-approval";
    }
    else if (path.Equals("/student-matrix", StringComparison.OrdinalIgnoreCase) ||
             path.Equals("/api/student-matrix", StringComparison.OrdinalIgnoreCase) ||
             path.Equals("/api/Evaluations/student-matrix", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/Evaluations/admin/student-matrix";
    }
    else if (path.Equals("/subject-analysis", StringComparison.OrdinalIgnoreCase) ||
             path.Equals("/api/subject-analysis", StringComparison.OrdinalIgnoreCase) ||
             path.Equals("/api/Evaluations/subject-analysis", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/Evaluations/admin/subject-analysis";
    }
    else if (path.Equals("/faculty/entry", StringComparison.OrdinalIgnoreCase) ||
             path.Equals("/api/faculty/entry", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/Evaluations/faculty/entry";
    }
    else if (path.Equals("/list", StringComparison.OrdinalIgnoreCase) ||
             path.Equals("/api/list", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/Evaluations/admin/list";
    }
    else if (path.StartsWith("/api/reports", StringComparison.OrdinalIgnoreCase) &&
             !path.StartsWith("/api/v1/reports", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/v1" + path.Substring(4);
    }
    else if (path.StartsWith("/api/staff", StringComparison.OrdinalIgnoreCase) &&
             !path.StartsWith("/api/v1/staff", StringComparison.OrdinalIgnoreCase) &&
             !path.StartsWith("/api/staff-attendance", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/v1" + path.Substring(4);
    }
    else if (path.StartsWith("/api/subjects", StringComparison.OrdinalIgnoreCase) &&
             !path.StartsWith("/api/v1/subjects", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/v1" + path.Substring(4);
    }
    else if (path.StartsWith("/api/dashboard", StringComparison.OrdinalIgnoreCase) &&
             !path.StartsWith("/api/v1/dashboard", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/v1" + path.Substring(4);
    }
    else if (path.StartsWith("/api/departments", StringComparison.OrdinalIgnoreCase) &&
             !path.StartsWith("/api/v1/departments", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/v1" + path.Substring(4);
    }
    else if (path.StartsWith("/api/designations", StringComparison.OrdinalIgnoreCase) &&
             !path.StartsWith("/api/v1/designations", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/v1" + path.Substring(4);
    }
    else if (path.StartsWith("/api/certificates", StringComparison.OrdinalIgnoreCase) &&
             !path.StartsWith("/api/v1/certificates", StringComparison.OrdinalIgnoreCase))
    {
        context.Request.Path = "/api/v1" + path.Substring(4);
    }

    await next();
});
#endregion

app.UseAuthorization();
app.UseRateLimiter();
app.UseMiddleware<CollegeManagement.API.Middleware.AuditRequestMiddleware>();
app.MapGet("/health", () => Results.Ok(new
{
    status = "Healthy",
    service = "CollegeManagement.API",
    timestampUtc = DateTime.UtcNow
})).AllowAnonymous();

app.MapGet("/health/ready", async (IConfiguration config, CancellationToken ct) =>
{
    try
    {
        var cs = config.GetConnectionString("MasterConnection") ?? config.GetConnectionString("DefaultConnection");
        if (string.IsNullOrWhiteSpace(cs))
        {
            return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
        }
        await using var conn = new MySqlConnection(cs);
        await conn.OpenAsync(ct);
        await using var cmd = new MySqlCommand("SELECT 1;", conn);
        await cmd.ExecuteScalarAsync(ct);
        return Results.Ok(new { status = "Ready", database = "Connected", timestampUtc = DateTime.UtcNow });
    }
    catch
    {
        return Results.Json(new { status = "Unready", database = "Unavailable" }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }
}).AllowAnonymous();

app.MapControllers();
app.MapHub<CollegeManagement.API.Hubs.DriverNotificationHub>("/hubs/driverNotifications");
app.MapHub<CollegeManagement.API.Hubs.NotificationHub>("/hubs/notifications");
app.MapHub<CollegeManagement.API.Hubs.ChatbotHub>("/hubs/chatbot");
if (app.Environment.IsDevelopment())
{
    app.MapGet("/", () => Results.Redirect("/swagger"));
}
else
{
    app.MapGet("/", () => Results.Ok(new { status = "ok" }));
}
#endregion

try
{
    using var scope = app.Services.CreateScope();
    var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();

    // 1. Ensure CollegeId column and multi-tenant schema on NumberSeriesConfigurations
    try
    {
        var colCollegeExists = await dbContext.Database.SqlQueryRaw<int>(@"
            SELECT COUNT(*) AS `Value` FROM information_schema.columns 
            WHERE table_schema = DATABASE() AND table_name = 'NumberSeriesConfigurations' AND column_name = 'CollegeId'").FirstOrDefaultAsync();
        if (colCollegeExists == 0)
        {
            await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `NumberSeriesConfigurations` ADD COLUMN `CollegeId` INT NOT NULL DEFAULT 1;");
            await dbContext.Database.ExecuteSqlRawAsync("UPDATE `NumberSeriesConfigurations` SET `CollegeId` = 1 WHERE `CollegeId` IS NULL OR `CollegeId` = 0;");
        }

        // Drop legacy single-column or non-college unique index only if present
        var existingIndexes = await dbContext.Database.SqlQueryRaw<string>(@"
            SELECT DISTINCT INDEX_NAME AS `Value`
            FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = 'NumberSeriesConfigurations'").ToListAsync();

        if (existingIndexes.Any(i => string.Equals(i, "IX_NumberSeriesConfigurations_SeriesCode", StringComparison.OrdinalIgnoreCase)))
        {
            await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `NumberSeriesConfigurations` DROP INDEX `IX_NumberSeriesConfigurations_SeriesCode`;");
        }
        if (existingIndexes.Any(i => string.Equals(i, "IX_NumberSeriesConfigurations_SeriesCode_CampusId", StringComparison.OrdinalIgnoreCase)))
        {
            await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `NumberSeriesConfigurations` DROP INDEX `IX_NumberSeriesConfigurations_SeriesCode_CampusId`;");
        }
        if (!existingIndexes.Any(i => string.Equals(i, "IX_NumberSeries_College_Series_Campus", StringComparison.OrdinalIgnoreCase)))
        {
            await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `NumberSeriesConfigurations` ADD KEY `IX_NumberSeries_College_Series_Campus` (`CollegeId`, `SeriesCode`, `CampusId`);");
        }

        // Upgrade legacy hardcoded format patterns to use {PREFIX} placeholder via parameterized ExecuteSqlRawAsync
        await dbContext.Database.ExecuteSqlRawAsync(
            "UPDATE `NumberSeriesConfigurations` SET `FormatPattern` = {0} WHERE `SeriesCode` = 'ADMISSION_NO' AND `FormatPattern` LIKE '%-ADM-%';",
            "{CAMPUS}-{PREFIX}-{YY}-{SEQ}");

        await dbContext.Database.ExecuteSqlRawAsync(
            "UPDATE `NumberSeriesConfigurations` SET `FormatPattern` = {0} WHERE `SeriesCode` = 'RECEIPT_NO' AND `FormatPattern` LIKE '%-FEE-%';",
            "{CAMPUS}-{PREFIX}-{YYYYMMDD}-{SEQ}");

        await dbContext.Database.ExecuteSqlRawAsync(
            "UPDATE `NumberSeriesConfigurations` SET `FormatPattern` = {0} WHERE `SeriesCode` = 'OFFER_LETTER_NO' AND `FormatPattern` LIKE '%-OL/%';",
            "{CAMPUS}-{PREFIX}/{YEAR}/{SEQ}");

        await dbContext.Database.ExecuteSqlRawAsync(
            "UPDATE `NumberSeriesConfigurations` SET `FormatPattern` = {0} WHERE `SeriesCode` = 'TRANSFER_ORDER_NO' AND `FormatPattern` LIKE '%-TRF/%';",
            "{CAMPUS}-{PREFIX}/{YEAR}/{SEQ}");

        await dbContext.Database.ExecuteSqlRawAsync(
            "UPDATE `NumberSeriesConfigurations` SET `FormatPattern` = {0} WHERE `SeriesCode` IN ('TEACHING_STAFF_ID', 'NON_TEACHING_STAFF_ID') AND `FormatPattern` NOT LIKE {1};",
            "{PREFIX}{SEQ}", "%{PREFIX}%");
    }
    catch (Exception ex)
    {
        app.Logger.LogWarning(ex, "Failed aligning NumberSeriesConfigurations schema on startup.");
    }

    // 1b. Scope FeeTypes and Scholarships unique indexes by CollegeId instead of global uniqueness
    try
    {
        var feeTypeIndexes = await dbContext.Database.SqlQueryRaw<string>(@"
            SELECT DISTINCT INDEX_NAME AS `Value`
            FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = 'FeeTypes'").ToListAsync();

        if (feeTypeIndexes.Any(i => string.Equals(i, "UX_FeeTypes_Name", StringComparison.OrdinalIgnoreCase)))
            await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `FeeTypes` DROP INDEX `UX_FeeTypes_Name`;");
        if (feeTypeIndexes.Any(i => string.Equals(i, "UX_FeeTypes_Code", StringComparison.OrdinalIgnoreCase)))
            await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `FeeTypes` DROP INDEX `UX_FeeTypes_Code`;");
        if (!feeTypeIndexes.Any(i => string.Equals(i, "UX_FeeTypes_College_Name", StringComparison.OrdinalIgnoreCase)))
            await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `FeeTypes` ADD UNIQUE KEY `UX_FeeTypes_College_Name` (`CollegeId`, `FeeTypeName`);");
        if (!feeTypeIndexes.Any(i => string.Equals(i, "UX_FeeTypes_College_Code", StringComparison.OrdinalIgnoreCase)))
            await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `FeeTypes` ADD UNIQUE KEY `UX_FeeTypes_College_Code` (`CollegeId`, `FeeTypeCode`);");

        var scholarshipIndexes = await dbContext.Database.SqlQueryRaw<string>(@"
            SELECT DISTINCT INDEX_NAME AS `Value`
            FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = 'Scholarships'").ToListAsync();

        if (scholarshipIndexes.Any(i => string.Equals(i, "UX_Scholarships_Name", StringComparison.OrdinalIgnoreCase)))
            await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Scholarships` DROP INDEX `UX_Scholarships_Name`;");
        if (!scholarshipIndexes.Any(i => string.Equals(i, "UX_Scholarships_College_Name", StringComparison.OrdinalIgnoreCase)))
            await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Scholarships` ADD UNIQUE KEY `UX_Scholarships_College_Name` (`CollegeId`, `ScholarshipName`);");
    }
    catch (Exception ex)
    {
        app.Logger.LogWarning(ex, "Failed aligning FeeTypes/Scholarships unique indexes on startup.");
    }

    var allRollNoConfigs = dbContext.NumberSeriesConfigurations
        .Where(n => n.SeriesCode.StartsWith("ROLL_NO"))
        .ToList();

    bool dbModified = false;
    foreach (var config in allRollNoConfigs)
    {
        if (string.IsNullOrWhiteSpace(config.FormatPattern))
        {
            config.FormatPattern = "{YY}{CAMPUS:2}{BOARD:1}{PROGRAM:1}{GROUP:1}{SEQ}";
            dbModified = true;
        }
    }

    if (dbModified)
    {
        dbContext.SaveChanges();
    }

    try
    {
        // Dashboard SP already deployed in DB - commented out to prevent startup delay
        try
        {
            var colExists = await dbContext.Database.SqlQueryRaw<int>(@"
                SELECT COUNT(*) AS `Value` FROM information_schema.columns 
                WHERE table_schema = DATABASE() AND table_name = 'FeePaymentPlans' AND column_name = 'UpdatedAt'").FirstOrDefaultAsync();
            if (colExists == 0)
            {
                await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `FeePaymentPlans` ADD COLUMN `UpdatedAt` datetime(6) NULL;");
            }

            // Align Staff table inter-campus transfer columns
            try
            {
                var isTransCol = await dbContext.Database.SqlQueryRaw<int>(@"
                    SELECT COUNT(*) AS Value FROM information_schema.columns 
                    WHERE table_schema = DATABASE() AND table_name = 'Staff' AND column_name = 'IsTransferred'").FirstOrDefaultAsync();
                if (isTransCol == 0)
                {
                    try
                    {
                        await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Staff` ADD COLUMN `IsTransferred` TINYINT(1) NOT NULL DEFAULT 0;");
                        await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Staff` ADD COLUMN `TransferredFromCampusId` INT NULL;");
                        await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Staff` ADD COLUMN `TransferredToCampusId` INT NULL;");
                        await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Staff` ADD COLUMN `TransferStatus` VARCHAR(50) NULL;");
                        await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Staff` ADD COLUMN `TransferredAt` DATETIME NULL;");
                    }
                    catch { }
                }
            }
            catch (Exception ex)
            {
                app.Logger.LogWarning(ex, "Failed to align Staff transfer columns.");
            }

            // Align Examination Module tables & columns
            await dbContext.Database.ExecuteSqlRawAsync(@"
                CREATE TABLE IF NOT EXISTS `ExaminationSubjects` (
                    `Id` INT NOT NULL AUTO_INCREMENT,
                    `ExaminationId` INT NOT NULL,
                    `SubjectId` INT NOT NULL,
                    `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (`Id`),
                    UNIQUE KEY `UQ_Exam_Subject` (`ExaminationId`, `SubjectId`),
                    KEY `IX_ExaminationSubjects_ExamId` (`ExaminationId`),
                    KEY `IX_ExaminationSubjects_SubjectId` (`SubjectId`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
            ");

            await dbContext.Database.ExecuteSqlRawAsync(@"
                CREATE TABLE IF NOT EXISTS `ExaminationSettings` (
                    `SettingId` INT NOT NULL AUTO_INCREMENT,
                    `CampusId` INT NOT NULL DEFAULT 1,
                    `MinimumPassingPercentage` DECIMAL(5,2) NOT NULL DEFAULT 35.00,
                    `MaximumGraceMarksLimit` INT NOT NULL DEFAULT 5,
                    `GradeScaleStandard` VARCHAR(100) NOT NULL DEFAULT '10-Point CGPA (UGC / AICTE Standard)',
                    `ReEvaluationWindowDays` INT NOT NULL DEFAULT 15,
                    `EnableDoubleEvaluation` TINYINT(1) NOT NULL DEFAULT 0,
                    `AllowNegativeMarking` TINYINT(1) NOT NULL DEFAULT 0,
                    `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (`SettingId`),
                    UNIQUE KEY `UQ_ExamSettings_Campus` (`CampusId`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
            ");

            try
            {
                var patExists = await dbContext.Database.SqlQueryRaw<int>(@"
                    SELECT COUNT(*) AS `Value` FROM information_schema.columns 
                    WHERE table_schema = DATABASE() AND table_name = 'ExamSchedules' AND column_name = 'PatternName'").FirstOrDefaultAsync();
                if (patExists == 0)
                {
                    await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `ExamSchedules` ADD COLUMN `PatternName` VARCHAR(100) NULL;");
                }
                var grpExists = await dbContext.Database.SqlQueryRaw<int>(@"
                    SELECT COUNT(*) AS `Value` FROM information_schema.columns 
                    WHERE table_schema = DATABASE() AND table_name = 'ExamSchedules' AND column_name = 'GroupId'").FirstOrDefaultAsync();
                if (grpExists == 0)
                {
                    await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `ExamSchedules` ADD COLUMN `GroupId` INT NULL;");
                }
                var incExists = await dbContext.Database.SqlQueryRaw<int>(@"
                    SELECT COUNT(*) AS `Value` FROM information_schema.columns 
                    WHERE table_schema = DATABASE() AND table_name = 'ExamSchedules' AND column_name = 'IncludedSubjectIds'").FirstOrDefaultAsync();
                if (incExists == 0)
                {
                    await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `ExamSchedules` ADD COLUMN `IncludedSubjectIds` TEXT NULL;");
                }

                // Align table collations to utf8mb4_unicode_ci
                try
                {
//                     await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `ExamSchedules` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;");
                }
                catch { }

                try
                {
//                     await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Examinations` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;");
                }
                catch { }

                try
                {
//                     await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `InvigilatorAssignments` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;");
                }
                catch { }

                // Auto-deploy ExaminationModule stored procedures (Commented out: already deployed to database)
            }
            catch (Exception exExamCols)
            {
                app.Logger.LogWarning(exExamCols, "Failed to verify or add ExamSchedules pattern columns.");
            }

            await dbContext.Database.ExecuteSqlRawAsync(@"
                CREATE TABLE IF NOT EXISTS `facility_transition_histories` (
                    `TransitionId` INT NOT NULL AUTO_INCREMENT,
                    `StudentId` INT NOT NULL,
                    `FromFacility` VARCHAR(50) NOT NULL,
                    `ToFacility` VARCHAR(50) NOT NULL,
                    `TransitionDate` DATETIME(6) NOT NULL,
                    `MonthsUsedFromFacility` INT NOT NULL,
                    `ProratedFromFee` DECIMAL(18,2) NOT NULL,
                    `MonthsUsedToFacility` INT NOT NULL,
                    `ProratedToFee` DECIMAL(18,2) NOT NULL,
                    `ExcessCreditTransferred` DECIMAL(18,2) NOT NULL,
                    `PreviousTotalFee` DECIMAL(18,2) NOT NULL,
                    `NewTotalFee` DECIMAL(18,2) NOT NULL,
                    `PreviousBalance` DECIMAL(18,2) NOT NULL,
                    `NewBalance` DECIMAL(18,2) NOT NULL,
                    `Remarks` VARCHAR(500) NULL,
                    `PerformedBy` VARCHAR(100) NULL,
                    `CreatedAt` DATETIME(6) NOT NULL,
                    PRIMARY KEY (`TransitionId`),
                    KEY `IX_facility_transition_histories_StudentId` (`StudentId`),
                    CONSTRAINT `FK_facility_transition_histories_Students_StudentId` FOREIGN KEY (`StudentId`) REFERENCES `Students` (`StudentId`) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
            ");
        }
        catch (Exception fpEx)
        {
            app.Logger.LogWarning(fpEx, "Failed to align FeePaymentPlans schema or facility_transition_histories table.");
        }

        try
        {
            var campExists = await dbContext.Database.SqlQueryRaw<int>(@"
                SELECT COUNT(*) AS `Value` FROM information_schema.columns 
                WHERE table_schema = DATABASE() AND table_name = 'Marks' AND column_name = 'CampusId'").FirstOrDefaultAsync();
            if (campExists == 0)
            {
                await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Marks` ADD COLUMN `CampusId` INT NOT NULL DEFAULT 1;");
            }

            var subExists = await dbContext.Database.SqlQueryRaw<int>(@"
                SELECT COUNT(*) AS `Value` FROM information_schema.columns 
                WHERE table_schema = DATABASE() AND table_name = 'Marks' AND column_name = 'SubmittedAt'").FirstOrDefaultAsync();
            if (subExists == 0)
            {
                await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Marks` ADD COLUMN `SubmittedAt` DATETIME(6) NULL;");
            }

            var resubExists = await dbContext.Database.SqlQueryRaw<int>(@"
                SELECT COUNT(*) AS `Value` FROM information_schema.columns 
                WHERE table_schema = DATABASE() AND table_name = 'Marks' AND column_name = 'ResubmissionCount'").FirstOrDefaultAsync();
            if (resubExists == 0)
            {
                await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Marks` ADD COLUMN `ResubmissionCount` INT NOT NULL DEFAULT 0;");
            }

            var uqExists = await dbContext.Database.SqlQueryRaw<int>(@"
                SELECT COUNT(*) AS `Value` FROM information_schema.statistics 
                WHERE table_schema = DATABASE() AND table_name = 'Marks' AND index_name = 'UQ_Marks_Exam_Subject_Student'").FirstOrDefaultAsync();
            if (uqExists == 0)
            {
                try
                {
                    await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Marks` ADD UNIQUE KEY `UQ_Marks_Exam_Subject_Student` (`ExaminationId`, `SubjectId`, `StudentId`);");
                }
                catch { }
            }

            var ixExists = await dbContext.Database.SqlQueryRaw<int>(@"
                SELECT COUNT(*) AS `Value` FROM information_schema.statistics 
                WHERE table_schema = DATABASE() AND table_name = 'Marks' AND index_name = 'IX_Marks_Exam_Subject_Section_Status'").FirstOrDefaultAsync();
            if (ixExists == 0)
            {
                try
                {
                    await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Marks` ADD KEY `IX_Marks_Exam_Subject_Section_Status` (`ExaminationId`, `SubjectId`, `SectionId`, `Status`, `IsActive`);");
                }
                catch { }
            }

                        // Auto-deploy MarksModule stored procedures (Commented out: already deployed to database)

            // Align Results table indexes and unified Stored Procedures
            try
            {
                var rIdxExists = await dbContext.Database.SqlQueryRaw<int>(@"
                    SELECT COUNT(*) AS Value FROM information_schema.statistics 
                    WHERE table_schema = DATABASE() AND table_name = 'Results' AND index_name = 'IX_Results_Exam_Student_Subject'").FirstOrDefaultAsync();
                if (rIdxExists == 0)
                {
                    try
                    {
                        await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Results` ADD KEY `IX_Results_Exam_Student_Subject` (`ExamId`, `StudentId`, `SubjectId`);");
                    }
                    catch { }
                }

                var rGrpIdxExists = await dbContext.Database.SqlQueryRaw<int>(@"
                    SELECT COUNT(*) AS Value FROM information_schema.statistics 
                    WHERE table_schema = DATABASE() AND table_name = 'Results' AND index_name = 'IX_Results_Exam_Group_Published'").FirstOrDefaultAsync();
                if (rGrpIdxExists == 0)
                {
                    try
                    {
                        await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `Results` ADD KEY `IX_Results_Exam_Group_Published` (`ExamId`, `GroupId`, `IsPublished`);");
                    }
                    catch { }
                }

                // Auto-deploy ResultModule stored procedures (Commented out: already deployed to database)
            }
            catch (Exception resEx)
            {
                app.Logger.LogWarning(resEx, "Failed to align Results table indexes or stored procedures.");
            }

            // Align Certificates table schema and unified Stored Procedures
            try
            {
                var certCampusCol = await dbContext.Database.SqlQueryRaw<int>(@"
                    SELECT COUNT(*) AS Value FROM information_schema.columns 
                    WHERE table_schema = DATABASE() AND table_name = 'certificates' AND column_name = 'CampusId'").FirstOrDefaultAsync();
                if (certCampusCol == 0)
                {
                    try
                    {
                        await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `certificates` ADD COLUMN `CampusId` INT NULL;");
                    }
                    catch { }
                }

                var certCampusIdx = await dbContext.Database.SqlQueryRaw<int>(@"
                    SELECT COUNT(*) AS Value FROM information_schema.statistics 
                    WHERE table_schema = DATABASE() AND table_name = 'certificates' AND index_name = 'IX_certificates_CampusId_Status'").FirstOrDefaultAsync();
                if (certCampusIdx == 0)
                {
                    try
                    {
                        await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `certificates` ADD KEY `IX_certificates_CampusId_Status` (`CampusId`, `Status`);");
                    }
                    catch { }
                }

                var certAdmIdx = await dbContext.Database.SqlQueryRaw<int>(@"
                    SELECT COUNT(*) AS Value FROM information_schema.statistics 
                    WHERE table_schema = DATABASE() AND table_name = 'certificates' AND index_name = 'IX_certificates_AdmissionNo'").FirstOrDefaultAsync();
                if (certAdmIdx == 0)
                {
                    try
                    {
                        await dbContext.Database.ExecuteSqlRawAsync("ALTER TABLE `certificates` ADD KEY `IX_certificates_AdmissionNo` (`AdmissionNo`);");
                    }
                    catch { }
                }

                // Auto-deploy CertificateModule stored procedures (Commented out: already deployed to database)
            }
            catch (Exception certEx)
            {
                app.Logger.LogWarning(certEx, "Failed to align Certificates table schema or stored procedures.");
            }
        }
        catch (Exception marksEx)
        {
            app.Logger.LogWarning(marksEx, "Failed to align Marks/Results table schema or stored procedures.");
        }
    }
    catch (Exception spEx)
    {
        app.Logger.LogWarning(spEx, "Failed to align sp_GetDashboardTodaysHighlights schema.");
    }
}
catch (Exception ex)
{
    app.Logger.LogWarning(ex, "Failed to run startup NumberSeriesConfigurations migration check.");
}

    // Align Omnichannel Payment Gateway tables (PaymentGatewayTransactions, FeePaymentAllocations, PaymentGatewayConfigs)
    try
    {
        using var pgScope = app.Services.CreateScope();
        var pgDb = pgScope.ServiceProvider.GetRequiredService<AppDbContext>();

        await pgDb.Database.ExecuteSqlRawAsync(@"
            CREATE TABLE IF NOT EXISTS `PaymentGatewayTransactions` (
                `Id` INT NOT NULL AUTO_INCREMENT,
                `StudentId` INT NOT NULL,
                `StudentFeeId` INT NOT NULL,
                `FeeInstallmentId` INT NULL,
                `FeeInstallmentIdsJson` VARCHAR(500) NULL,
                `OrderId` VARCHAR(100) NOT NULL,
                `GatewayPaymentId` VARCHAR(100) NULL,
                `UtrNumber` VARCHAR(50) NULL,
                `BankName` VARCHAR(200) NULL,
                `Amount` DECIMAL(18,2) NOT NULL,
                `Currency` VARCHAR(10) NOT NULL DEFAULT 'INR',
                `PaymentMethod` VARCHAR(50) NOT NULL DEFAULT 'UPI_QR',
                `Status` VARCHAR(30) NOT NULL DEFAULT 'Created',
                `IdempotencyKey` VARCHAR(256) NULL,
                `RequestPayloadHash` VARCHAR(128) NULL,
                `RowVersion` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                `ReceiptNumber` VARCHAR(50) NULL,
                `FeePaymentId` INT NULL,
                `CollectedByUserId` INT NULL,
                `FailureReason` VARCHAR(500) NULL,
                `Remarks` VARCHAR(500) NULL,
                `UpiUri` VARCHAR(1000) NULL,
                `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `SettledAt` DATETIME(6) NULL,
                PRIMARY KEY (`Id`),
                UNIQUE KEY `UK_PaymentGateway_OrderId` (`OrderId`),
                KEY `IX_PaymentGateway_IdempotencyKey` (`IdempotencyKey`),
                KEY `IX_PaymentGateway_PayloadHash` (`RequestPayloadHash`),
                KEY `IX_PaymentGateway_UtrNumber` (`UtrNumber`),
                KEY `IX_PaymentGateway_Status` (`Status`),
                KEY `IX_PaymentGateway_StudentFeeId` (`StudentFeeId`),
                KEY `IX_PaymentGateway_StudentId` (`StudentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        var pgColExists = await pgDb.Database.SqlQueryRaw<int>(@"
            SELECT COUNT(*) AS `Value` FROM information_schema.columns 
            WHERE table_schema = DATABASE() AND table_name = 'PaymentGatewayTransactions' AND column_name = 'FeeInstallmentIdsJson'").FirstOrDefaultAsync();
        if (pgColExists == 0)
        {
            await pgDb.Database.ExecuteSqlRawAsync("ALTER TABLE `PaymentGatewayTransactions` ADD COLUMN `FeeInstallmentIdsJson` VARCHAR(500) NULL AFTER `FeeInstallmentId`;");
        }

        await pgDb.Database.ExecuteSqlRawAsync(@"
            CREATE TABLE IF NOT EXISTS `FeePaymentAllocations` (
                `Id` INT NOT NULL AUTO_INCREMENT,
                `FeePaymentId` INT NOT NULL,
                `FeeInstallmentId` INT NOT NULL,
                `AllocatedAmount` DECIMAL(18,2) NOT NULL,
                `AllocationDate` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`Id`),
                KEY `IX_FeePaymentAllocations_PaymentId` (`FeePaymentId`),
                KEY `IX_FeePaymentAllocations_InstallmentId` (`FeeInstallmentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        await pgDb.Database.ExecuteSqlRawAsync(@"
            CREATE TABLE IF NOT EXISTS `PaymentGatewayConfigs` (
                `Id` INT NOT NULL AUTO_INCREMENT,
                `CampusId` INT NULL,
                `BankName` VARCHAR(200) NULL,
                `AccountHolderName` VARCHAR(200) NULL,
                `AccountNumber` VARCHAR(50) NULL,
                `IfscCode` VARCHAR(20) NULL,
                `BranchName` VARCHAR(200) NULL,
                `AccountType` VARCHAR(50) NOT NULL DEFAULT 'Current',
                `PayeeVpa` VARCHAR(100) NOT NULL DEFAULT '',
                `PayeeName` VARCHAR(200) NOT NULL DEFAULT '',
                `Currency` VARCHAR(10) NOT NULL DEFAULT 'INR',
                `Mcc` VARCHAR(10) NOT NULL DEFAULT '8220',
                `EnableCounterUpiQr` TINYINT(1) NOT NULL DEFAULT 0,
                `Provider` VARCHAR(50) NOT NULL DEFAULT 'Razorpay',
                `IsLiveMode` TINYINT(1) NOT NULL DEFAULT 0,
                `RazorpayKeyId` VARCHAR(100) NULL,
                `RazorpayKeySecret` VARCHAR(200) NULL,
                `RazorpayWebhookSecret` VARCHAR(200) NULL,
                `AutoCapture` TINYINT(1) NOT NULL DEFAULT 1,
                `EnableRazorpay` TINYINT(1) NOT NULL DEFAULT 0,
                `EnableOfflineUtr` TINYINT(1) NOT NULL DEFAULT 0,
                `PollingIntervalMs` INT NOT NULL DEFAULT 1200,
                `MonitoringTimeoutSeconds` INT NOT NULL DEFAULT 600,
                `BaseAppUrl` VARCHAR(255) NULL,
                `FrontendPort` INT NOT NULL DEFAULT 5173,
                `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` DATETIME(6) NULL,
                `UpdatedByUserId` INT NULL,
                PRIMARY KEY (`Id`),
                KEY `IX_PaymentGatewayConfigs_CampusId` (`CampusId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
        var extraPgColumns = new (string ColName, string AlterSql)[]
        {
            ("GatewayQrCodeId", "ALTER TABLE `PaymentGatewayTransactions` ADD COLUMN `GatewayQrCodeId` VARCHAR(100) NULL AFTER `OrderId`;"),
            ("CampusId", "ALTER TABLE `PaymentGatewayTransactions` ADD COLUMN `CampusId` INT NULL AFTER `StudentFeeId`;"),
            ("PaymentDate", "ALTER TABLE `PaymentGatewayTransactions` ADD COLUMN `PaymentDate` DATETIME(6) NULL AFTER `BankName`;"),
            ("ClientIdempotencyKey", "ALTER TABLE `PaymentGatewayTransactions` ADD COLUMN `ClientIdempotencyKey` VARCHAR(128) NULL AFTER `IdempotencyKey`;"),
            ("ExpiresAt", "ALTER TABLE `PaymentGatewayTransactions` ADD COLUMN `ExpiresAt` DATETIME(6) NULL AFTER `SettledAt`;"),
            ("LastGatewaySyncAtUtc", "ALTER TABLE `PaymentGatewayTransactions` ADD COLUMN `LastGatewaySyncAtUtc` DATETIME(6) NULL AFTER `ExpiresAt`;")
        };

        foreach (var (colName, alterSql) in extraPgColumns)
        {
            var colExists = await pgDb.Database.SqlQuery<int>(
                $"SELECT COUNT(*) AS `Value` FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'PaymentGatewayTransactions' AND column_name = {colName}").FirstOrDefaultAsync();
            if (colExists == 0)
            {
                await pgDb.Database.ExecuteSqlRawAsync(alterSql);
            }
        }

        var extraPgConfigColumns = new (string ColName, string AlterSql)[]
        {
            ("BaseAppUrl", "ALTER TABLE `PaymentGatewayConfigs` ADD COLUMN `BaseAppUrl` VARCHAR(255) NULL;"),
            ("FrontendPort", "ALTER TABLE `PaymentGatewayConfigs` ADD COLUMN `FrontendPort` INT NOT NULL DEFAULT 5173;")
        };

        foreach (var (colName, alterSql) in extraPgConfigColumns)
        {
            var colExists = await pgDb.Database.SqlQuery<int>(
                $"SELECT COUNT(*) AS `Value` FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'PaymentGatewayConfigs' AND column_name = {colName}").FirstOrDefaultAsync();
            if (colExists == 0)
            {
                await pgDb.Database.ExecuteSqlRawAsync(alterSql);
            }
        }

        // Align and persist local development configuration for CampusId = 1
        var isDevEnv = app.Environment.IsDevelopment();
        var defaultDevUrl = "http://localhost:5173";
        const int defaultDevPort = 5173;

        var campus1Config = await pgDb.PaymentGatewayConfigs
            .Where(c => c.CampusId == 1)
            .OrderByDescending(c => c.UpdatedAt ?? c.CreatedAt)
            .ThenByDescending(c => c.Id)
            .FirstOrDefaultAsync();

        if (campus1Config != null)
        {
            bool modified = false;
            if (isDevEnv)
            {
                if (campus1Config.BaseAppUrl != defaultDevUrl)
                {
                    campus1Config.BaseAppUrl = defaultDevUrl;
                    modified = true;
                }
                if (campus1Config.FrontendPort != defaultDevPort)
                {
                    campus1Config.FrontendPort = defaultDevPort;
                    modified = true;
                }
            }
            else
            {
                if (campus1Config.FrontendPort <= 0)
                {
                    campus1Config.FrontendPort = defaultDevPort;
                    modified = true;
                }
            }
            if (campus1Config.PollingIntervalMs < 500 || campus1Config.PollingIntervalMs > 10000)
            {
                campus1Config.PollingIntervalMs = 1200;
                modified = true;
            }
            if (campus1Config.MonitoringTimeoutSeconds < 60 || campus1Config.MonitoringTimeoutSeconds > 3600)
            {
                campus1Config.MonitoringTimeoutSeconds = 600;
                modified = true;
            }
            if (modified)
            {
                campus1Config.UpdatedAt = DateTime.UtcNow;
                await pgDb.SaveChangesAsync();
            }
        }
        else if (isDevEnv)
        {
            pgDb.PaymentGatewayConfigs.Add(new CollegeManagement.API.Models.Fee.PaymentGatewayConfig
            {
                CampusId = 1,
                BaseAppUrl = defaultDevUrl,
                FrontendPort = defaultDevPort,
                PollingIntervalMs = 1200,
                MonitoringTimeoutSeconds = 600,
                Currency = "INR",
                Mcc = "8220",
                Provider = "Razorpay",
                AutoCapture = true,
                CreatedAt = DateTime.UtcNow
            });
            await pgDb.SaveChangesAsync();
        }

        // Ensure no other campus configuration defaults FrontendPort to <= 0
        await pgDb.Database.ExecuteSqlRawAsync(
            "UPDATE `PaymentGatewayConfigs` SET `FrontendPort` = 5173 WHERE `FrontendPort` <= 0;");


        await pgDb.Database.ExecuteSqlRawAsync(@"
            CREATE TABLE IF NOT EXISTS `PaymentLedgerEntries` (
                `Id` INT NOT NULL AUTO_INCREMENT,
                `PaymentGatewayTransactionId` INT NULL,
                `FeePaymentId` INT NULL,
                `StudentId` INT NULL,
                `CampusId` INT NULL,
                `AcademicYearId` INT NULL,
                `EntryType` VARCHAR(30) NOT NULL DEFAULT 'Credit',
                `Amount` DECIMAL(18,2) NOT NULL,
                `StudentName` VARCHAR(200) NOT NULL,
                `AdmissionNo` VARCHAR(100) NOT NULL DEFAULT '',
                `Course` VARCHAR(200) NOT NULL DEFAULT '',
                `PaymentMethod` VARCHAR(50) NOT NULL,
                `ReferenceNumber` VARCHAR(150) NOT NULL DEFAULT '',
                `ReceiptNumber` VARCHAR(50) NOT NULL DEFAULT '',
                `Status` VARCHAR(30) NOT NULL DEFAULT 'Captured',
                `Remarks` VARCHAR(500) NULL,
                `PaymentDateUtc` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`Id`),
                KEY `IX_PaymentLedgerEntries_TxnId` (`PaymentGatewayTransactionId`),
                KEY `IX_PaymentLedgerEntries_Campus_Created` (`CampusId`, `CreatedAt`),
                KEY `IX_PaymentLedgerEntries_AcademicYearId` (`AcademicYearId`),
                KEY `IX_PaymentLedgerEntries_StudentId` (`StudentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        await pgDb.Database.ExecuteSqlRawAsync(@"
            CREATE TABLE IF NOT EXISTS `PaymentProofAttachments` (
                `Id` INT NOT NULL AUTO_INCREMENT,
                `PaymentGatewayTransactionId` INT NOT NULL,
                `OrderId` VARCHAR(100) NOT NULL,
                `StudentId` INT NOT NULL,
                `StudentFeeId` INT NOT NULL,
                `CampusId` INT NULL,
                `OriginalFileName` VARCHAR(255) NOT NULL,
                `StoredFileName` VARCHAR(255) NOT NULL,
                `StorageRelativePath` VARCHAR(500) NOT NULL,
                `ContentType` VARCHAR(100) NOT NULL,
                `FileSizeBytes` BIGINT NOT NULL,
                `Sha256Hash` VARCHAR(64) NOT NULL,
                `UploadedByUserId` INT NULL,
                `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
                `ActiveTransactionKey` INT NULL,
                `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`Id`),
                UNIQUE KEY `UK_PaymentProof_StoredFileName` (`StoredFileName`),
                UNIQUE KEY `UK_PaymentProof_ActiveTxn` (`ActiveTransactionKey`),
                KEY `IX_PaymentProof_TxnActive` (`PaymentGatewayTransactionId`, `IsActive`),
                KEY `IX_PaymentProof_OrderId` (`OrderId`),
                KEY `IX_PaymentProof_StudentFeeId` (`StudentFeeId`),
                KEY `IX_PaymentProof_CampusId` (`CampusId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `FeePaymentEmailOutbox` (
                `Id` INT NOT NULL AUTO_INCREMENT,
                `EventEntityId` INT NOT NULL,
                `FeePaymentId` INT NULL,
                `PaymentGatewayTransactionId` INT NULL,
                `StudentId` INT NOT NULL,
                `CampusId` INT NULL,
                `RecipientEmail` VARCHAR(255) NOT NULL,
                `RecipientType` VARCHAR(30) NOT NULL DEFAULT 'StudentOrParent',
                `NotificationType` VARCHAR(50) NOT NULL DEFAULT 'PAYMENT_SUCCESS_RECEIPT',
                `Status` VARCHAR(20) NOT NULL DEFAULT 'QUEUED',
                `AttemptCount` INT NOT NULL DEFAULT 0,
                `MaxAttempts` INT NOT NULL DEFAULT 5,
                `NextAttemptAtUtc` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `LockedUntilUtc` DATETIME(6) NULL,
                `SentAtUtc` DATETIME(6) NULL,
                `LastAttemptAtUtc` DATETIME(6) NULL,
                `LastError` VARCHAR(500) NULL,
                `PayloadJson` TEXT NULL,
                `CreatedAtUtc` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAtUtc` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`Id`),
                UNIQUE KEY `UX_FeePaymentEmailOutbox_Dedup` (`NotificationType`, `EventEntityId`, `RecipientEmail`),
                KEY `IX_FeePaymentEmailOutbox_Dispatch` (`Status`, `NextAttemptAtUtc`, `LockedUntilUtc`),
                KEY `IX_FeePaymentEmailOutbox_FeePaymentId` (`FeePaymentId`),
                KEY `IX_FeePaymentEmailOutbox_StudentCampus` (`StudentId`, `CampusId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `PaymentCommunicationSettings` (
                `Id` INT NOT NULL AUTO_INCREMENT,
                `CampusId` INT NULL,
                `CollegeDisplayName` VARCHAR(200) NULL,
                `CampusDisplayName` VARCHAR(200) NULL,
                `CollegeAddress` VARCHAR(500) NULL,
                `ContactNumber` VARCHAR(50) NULL,
                `ContactEmail` VARCHAR(254) NULL,
                `Website` VARCHAR(300) NULL,
                `ReceiptTitle` VARCHAR(150) NULL,
                `Layout` VARCHAR(20) NULL,
                `AccentColor` VARCHAR(20) NULL,
                `FooterMessage` VARCHAR(500) NULL,
                `AdditionalInstructions` VARCHAR(1000) NULL,
                `SignatureName` VARCHAR(150) NULL,
                `SignatureDesignation` VARCHAR(150) NULL,
                `ReceiptVisibilityJson` TEXT NULL,
                `SenderDisplayName` VARCHAR(150) NULL,
                `ReplyToEmailAddress` VARCHAR(254) NULL,
                `RecipientPreference` VARCHAR(20) NOT NULL DEFAULT 'both',
                `AttachPdfOnSuccess` TINYINT(1) NOT NULL DEFAULT 1,
                `EnablePendingVerificationEmail` TINYINT(1) NOT NULL DEFAULT 1,
                `EnablePaymentRejectedEmail` TINYINT(1) NOT NULL DEFAULT 1,
                `EnablePaymentReminderEmail` TINYINT(1) NOT NULL DEFAULT 0,
                `EmailTemplatesJson` MEDIUMTEXT NULL,
                `UpdatedByUserId` INT NULL,
                `CreatedAtUtc` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAtUtc` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`Id`),
                UNIQUE KEY `UX_PaymentCommSettings_Campus` (`CampusId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `CampusBankAccounts` (
                `Id` INT NOT NULL AUTO_INCREMENT,
                `CampusId` INT NOT NULL,
                `BankName` VARCHAR(200) NOT NULL,
                `AccountHolderName` VARCHAR(200) NOT NULL,
                `AccountNumber` VARCHAR(50) NOT NULL,
                `IfscCode` VARCHAR(20) NOT NULL,
                `BranchName` VARCHAR(200) NULL,
                `AccountType` VARCHAR(50) NOT NULL DEFAULT 'Current',
                `IsActive` TINYINT(1) NOT NULL DEFAULT 0,
                `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `UpdatedAt` DATETIME(6) NULL,
                `CreatedByUserId` INT NULL,
                `UpdatedByUserId` INT NULL,
                PRIMARY KEY (`Id`),
                KEY `IX_CampusBankAccounts_CampusId` (`CampusId`),
                KEY `IX_CampusBankAccounts_Campus_Active` (`CampusId`, `IsActive`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `CanteenWallets` (
                `WalletId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                `CollegeId` INT NOT NULL DEFAULT 1,
                `CampusId` INT NOT NULL DEFAULT 1,
                `UserId` INT NOT NULL,
                `Balance` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `TotalCredited` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `TotalDebited` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                `Status` VARCHAR(20) NOT NULL DEFAULT 'Active',
                `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `UpdatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                `UpdatedByUserId` INT NULL,
                UNIQUE KEY `uq_canteen_wallet_campus_user` (`CampusId`, `UserId`),
                INDEX `idx_canteen_wallets_tenant` (`CollegeId`, `CampusId`),
                CONSTRAINT `fk_canteen_wallet_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `CanteenWalletTopUpRequests` (
                `TopUpRequestId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                `RequestCode` VARCHAR(40) NOT NULL,
                `CollegeId` INT NOT NULL DEFAULT 1,
                `CampusId` INT NOT NULL DEFAULT 1,
                `WalletId` INT NOT NULL,
                `UserId` INT NOT NULL,
                `Amount` DECIMAL(12,2) NOT NULL,
                `UtrNumber` VARCHAR(30) NOT NULL,
                `ActiveUtrLock` VARCHAR(30) GENERATED ALWAYS AS (CASE WHEN `Status` IN ('Pending', 'Approved') THEN `UtrNumber` ELSE NULL END) STORED,
                `PaymentMode` VARCHAR(30) NOT NULL DEFAULT 'UPI',
                `ProofFileName` VARCHAR(255) NULL,
                `ProofStoragePath` VARCHAR(500) NULL,
                `ProofContentType` VARCHAR(100) NULL,
                `Status` VARCHAR(30) NOT NULL DEFAULT 'Pending',
                `Remarks` VARCHAR(300) NULL,
                `SubmittedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `ReviewedByUserId` INT NULL,
                `ReviewedByName` VARCHAR(150) NULL,
                `ReviewedByRole` VARCHAR(60) NULL,
                `ReviewedAt` DATETIME NULL,
                `RejectionReason` VARCHAR(300) NULL,
                UNIQUE KEY `uq_canteen_wallet_topup_code` (`RequestCode`),
                UNIQUE KEY `uq_canteen_wallet_topup_active_utr` (`CampusId`, `ActiveUtrLock`),
                INDEX `idx_canteen_wallet_topup_status` (`CampusId`, `Status`, `SubmittedAt`),
                INDEX `idx_canteen_wallet_topup_user` (`UserId`, `SubmittedAt`),
                CONSTRAINT `fk_canteen_wallet_topup_wallet` FOREIGN KEY (`WalletId`) REFERENCES `CanteenWallets` (`WalletId`) ON DELETE CASCADE,
                CONSTRAINT `fk_canteen_wallet_topup_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `CanteenWalletTransactions` (
                `TransactionId` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                `TransactionCode` VARCHAR(45) NOT NULL,
                `CollegeId` INT NOT NULL DEFAULT 1,
                `CampusId` INT NOT NULL DEFAULT 1,
                `WalletId` INT NOT NULL,
                `UserId` INT NOT NULL,
                `TransactionType` VARCHAR(10) NOT NULL,
                `Category` VARCHAR(30) NOT NULL,
                `Amount` DECIMAL(12,2) NOT NULL,
                `BalanceBefore` DECIMAL(12,2) NOT NULL,
                `BalanceAfter` DECIMAL(12,2) NOT NULL,
                `UsedFor` VARCHAR(300) NOT NULL,
                `ReferenceType` VARCHAR(40) NULL,
                `ReferenceId` VARCHAR(64) NULL,
                `UtrNumber` VARCHAR(30) NULL,
                `PerformedByUserId` INT NULL,
                `PerformedByName` VARCHAR(150) NULL,
                `PerformedByRole` VARCHAR(60) NULL,
                `CreatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY `uq_canteen_wallet_txn_code` (`TransactionCode`),
                UNIQUE KEY `uq_canteen_wallet_txn_ref` (`ReferenceType`, `ReferenceId`, `Category`),
                INDEX `idx_canteen_wallet_txn_wallet` (`WalletId`, `CreatedAt`),
                INDEX `idx_canteen_wallet_txn_user` (`UserId`, `CreatedAt`),
                CONSTRAINT `fk_canteen_wallet_txn_wallet` FOREIGN KEY (`WalletId`) REFERENCES `CanteenWallets` (`WalletId`) ON DELETE CASCADE,
                CONSTRAINT `fk_canteen_wallet_txn_user` FOREIGN KEY (`UserId`) REFERENCES `Users` (`UserId`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            UPDATE `Notifications` 
            SET `Message` = REPLACE(`Message`, 'â‚¹', '₹') 
            WHERE `Message` LIKE '%â‚¹%';

            UPDATE `Notifications` 
            SET `Title` = REPLACE(`Title`, 'â‚¹', '₹') 
            WHERE `Title` LIKE '%â‚¹%';
        ");
    }
    catch (Exception pgEx)
    {
        app.Logger.LogWarning(pgEx, "Failed to align PaymentGateway database tables on startup.");
    }

    try
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var deptColExists = await db.Database.SqlQueryRaw<int>(@"
            SELECT COUNT(*) AS Value FROM information_schema.COLUMNS 
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Roles' AND COLUMN_NAME = 'DepartmentId'
        ").FirstOrDefaultAsync();
        if (deptColExists == 0)
        {
            await db.Database.ExecuteSqlRawAsync("ALTER TABLE `Roles` ADD COLUMN `DepartmentId` INT NULL AFTER `Description`;");
        }

        var desigColExists = await db.Database.SqlQueryRaw<int>(@"
            SELECT COUNT(*) AS Value FROM information_schema.COLUMNS 
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Roles' AND COLUMN_NAME = 'DesignationId'
        ").FirstOrDefaultAsync();
        if (desigColExists == 0)
        {
            await db.Database.ExecuteSqlRawAsync("ALTER TABLE `Roles` ADD COLUMN `DesignationId` INT NULL AFTER `DepartmentId`;");
        }

        var stColExists = await db.Database.SqlQueryRaw<int>(@"
            SELECT COUNT(*) AS Value FROM information_schema.COLUMNS 
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Roles' AND COLUMN_NAME = 'StaffType'
        ").FirstOrDefaultAsync();
        if (stColExists == 0)
        {
            await db.Database.ExecuteSqlRawAsync("ALTER TABLE `Roles` ADD COLUMN `StaffType` VARCHAR(20) NOT NULL DEFAULT 'Both' AFTER `DesignationId`;");
        }

        await db.Database.ExecuteSqlRawAsync(@"
            INSERT IGNORE INTO `Departments` (`DepartmentCode`, `DepartmentName`, `StaffType`, `Description`, `IsActive`)
            VALUES ('DEP_SA', 'Student Affairs', 'Non-Teaching', 'Student Affairs, Front Office & Services', 1);

            INSERT IGNORE INTO `Designations` (`Name`, `StaffType`, `IsActive`, `CreatedAt`)
            VALUES ('Receptionist', 'Non-Teaching', 1, UTC_TIMESTAMP());

            UPDATE `Designations`
            SET `DepartmentId` = (SELECT `DepartmentId` FROM `Departments` WHERE `DepartmentName` = 'Student Affairs' LIMIT 1),
                `StaffType` = 'Non-Teaching'
            WHERE `Name` = 'Receptionist';

            INSERT INTO `Roles` (`RoleName`, `Description`, `StaffType`, `IsSystemRole`, `IsActive`, `DepartmentId`, `DesignationId`)
            SELECT 'Receptionist', 'Front desk visitor management, receptionist services, and prospective student enquiry handling', 'Non-Teaching', 0, 1,
                   (SELECT `DepartmentId` FROM `Departments` WHERE `DepartmentName` = 'Student Affairs' LIMIT 1),
                   (SELECT `Id` FROM `Designations` WHERE `Name` = 'Receptionist' LIMIT 1)
            WHERE NOT EXISTS (SELECT 1 FROM `Roles` WHERE `RoleName` = 'Receptionist');

            UPDATE `Roles`
            SET `StaffType` = 'Non-Teaching',
                `DepartmentId` = (SELECT `DepartmentId` FROM `Departments` WHERE `DepartmentName` = 'Student Affairs' LIMIT 1),
                `DesignationId` = (SELECT `Id` FROM `Designations` WHERE `Name` = 'Receptionist' LIMIT 1)
            WHERE `RoleName` = 'Receptionist';

            UPDATE `Roles` SET `StaffType` = 'Teaching' WHERE `RoleName` IN ('Faculty', 'Teacher', 'Lecturer', 'HOD');
            UPDATE `Roles` SET `StaffType` = 'Non-Teaching' WHERE `RoleName` IN ('Accounts', 'Accountant', 'Examination Cell', 'Library / Librarian', 'Librarian', 'Hostel Warden', 'Placement Officer', 'Bus Driver', 'Driver', 'Cleaner', 'Attendant', 'Canteen Chef', 'Canteen Staff');
            UPDATE `Roles` SET `RoleName` = 'Canteen Chef', `StaffType` = 'Non-Teaching'
            WHERE `RoleName` = 'Canteen Staff'
              AND NOT EXISTS (SELECT 1 FROM (SELECT `RoleId` FROM `Roles` WHERE `RoleName` = 'Canteen Chef') AS existing_chef);
        ");
    }
    catch (Exception roleEx)
    {
        app.Logger.LogWarning(roleEx, "Failed to align Roles department and designation schema on startup.");
    }

    try
    {
        const string chatbotTablesSql = @"
            CREATE TABLE IF NOT EXISTS `ChatSessions` (
                `ChatSessionId` INT NOT NULL AUTO_INCREMENT,
                `SessionKey` VARCHAR(64) NOT NULL,
                `UserId` INT NOT NULL,
                `CollegeId` INT NULL,
                `ResolvedRole` VARCHAR(50) NOT NULL DEFAULT 'User',
                `Title` VARCHAR(160) NOT NULL DEFAULT 'New Conversation',
                `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `LastMessageAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                `IsActive` TINYINT(1) NOT NULL DEFAULT 1,
                PRIMARY KEY (`ChatSessionId`),
                UNIQUE KEY `UX_ChatSessions_SessionKey` (`SessionKey`),
                KEY `IX_ChatSessions_UserId_LastMessageAt` (`UserId`, `LastMessageAt`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS `ChatMessages` (
                `ChatMessageId` BIGINT NOT NULL AUTO_INCREMENT,
                `ChatSessionId` INT NOT NULL,
                `Role` VARCHAR(20) NOT NULL,
                `Content` LONGTEXT NOT NULL,
                `UsedAiModel` TINYINT(1) NOT NULL DEFAULT 0,
                `DataSourcesJson` TEXT NULL,
                `ActionsJson` TEXT NULL,
                `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                PRIMARY KEY (`ChatMessageId`),
                KEY `IX_ChatMessages_Session_CreatedAt` (`ChatSessionId`, `CreatedAt`),
                CONSTRAINT `FK_ChatMessages_ChatSessions_ChatSessionId`
                    FOREIGN KEY (`ChatSessionId`) REFERENCES `ChatSessions` (`ChatSessionId`)
                    ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ";

        using var chatScope = app.Services.CreateScope();
        var defaultChatDb = chatScope.ServiceProvider.GetRequiredService<AppDbContext>();
        await defaultChatDb.Database.ExecuteSqlRawAsync(chatbotTablesSql);

        var tenantJobRunner = chatScope.ServiceProvider.GetService<ITenantJobRunner>();
        if (tenantJobRunner != null)
        {
            await tenantJobRunner.RunForAllTenantsAsync("EnsureChatbotHistoryTables", async (tenantSp, collegeId, ct) =>
            {
                var tenantDb = tenantSp.GetRequiredService<AppDbContext>();
                await tenantDb.Database.ExecuteSqlRawAsync(chatbotTablesSql, ct);
            });
        }
    }
    catch (Exception chatDbEx)
    {
        app.Logger.LogWarning(chatDbEx, "Failed to ensure Chatbot history tables on startup.");
    }

    app.Run();
}
catch (Exception ex)
{
    Log.Fatal(ex, "Application terminated unexpectedly");
}
finally
{
    Log.CloseAndFlush();
}







