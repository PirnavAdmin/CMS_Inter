using System;
using System.Collections.Generic;
using System.Net;
using System.Text.Json;
using System.Threading.Tasks;
using CollegeManagement.API.Exceptions;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Middleware
{
    public class GlobalExceptionMiddleware
    {
        private readonly RequestDelegate _next;
        private readonly ILogger<GlobalExceptionMiddleware> _logger;
        private readonly IHostEnvironment _env;

        public GlobalExceptionMiddleware(RequestDelegate next, ILogger<GlobalExceptionMiddleware> logger, IHostEnvironment env)
        {
            _next = next;
            _logger = logger;
            _env = env;
        }

        public async Task InvokeAsync(HttpContext context)
        {
            try
            {
                await _next(context);
            }
            catch (Exception ex)
            {
                if (ex is NotFoundException || ex is KeyNotFoundException || ex is ConflictException || ex is ValidationException || ex is UnauthorizedException || ex is ForbiddenException || ex is ArgumentException)
                {
                    _logger.LogWarning("A client error occurred during HTTP request processing at {Path} (TraceId: {TraceId}): {Message}", context.Request.Path, context.TraceIdentifier, ex.Message);
                }
                else
                {
                    _logger.LogError(ex, "An unhandled server exception occurred during HTTP request processing at {Path} (TraceId: {TraceId}).", context.Request.Path, context.TraceIdentifier);
                }
                await HandleExceptionAsync(context, ex);
            }
        }

        private Task HandleExceptionAsync(HttpContext context, Exception exception)
        {
            context.Response.ContentType = "application/json";

            var (statusCode, message) = exception switch
            {
                ValidationException => (HttpStatusCode.BadRequest, exception.Message),

                ArgumentException => (HttpStatusCode.BadRequest, exception.Message),

                NotFoundException => (HttpStatusCode.NotFound, exception.Message),

                KeyNotFoundException => (HttpStatusCode.NotFound, exception.Message),

                ConflictException => (HttpStatusCode.Conflict, exception.Message),

                UnauthorizedException => (HttpStatusCode.Unauthorized, exception.Message),

                ForbiddenException => (HttpStatusCode.Forbidden, exception.Message),

                BadHttpRequestException badHttpRequest when badHttpRequest.StatusCode == StatusCodes.Status413PayloadTooLarge
                    => (HttpStatusCode.RequestEntityTooLarge, "Request payload exceeds the maximum allowed size."),

                BadHttpRequestException badHttpRequest
                    => ((HttpStatusCode)badHttpRequest.StatusCode, badHttpRequest.Message),

                _ => (HttpStatusCode.InternalServerError, "An unexpected server error occurred.")
            };

            if (!context.Response.HasStarted)
            {
                context.Response.StatusCode = (int)statusCode;
            }

            IReadOnlyDictionary<string, string[]>? fieldErrors = exception switch
            {
                ValidationException vex => vex.Errors,
                ConflictException cex => cex.Errors,
                _ => null
            };

            bool isDev = _env.IsDevelopment();
            string? devDetails = isDev
                ? (exception.InnerException != null ? $"{exception.Message} --> {exception.InnerException.Message}" : exception.Message)
                : null;

            object response = fieldErrors != null
                ? new
                {
                    success = false,
                    statusCode = context.Response.StatusCode,
                    message = message,
                    errors = fieldErrors,
                    details = devDetails,
                    traceId = context.TraceIdentifier,
                    path = context.Request.Path.Value,
                    timestamp = DateTime.UtcNow
                }
                : new
                {
                    success = false,
                    statusCode = context.Response.StatusCode,
                    message = message,
                    details = devDetails,
                    traceId = context.TraceIdentifier,
                    path = context.Request.Path.Value,
                    timestamp = DateTime.UtcNow
                };

            var options = new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
            return context.Response.WriteAsync(JsonSerializer.Serialize(response, options));
        }
    }
}
