using System.Collections.Generic;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Helpers.Canteen
{
    public class CanteenApiResponse<T>
    {
        public bool Success { get; set; }
        public string Message { get; set; } = string.Empty;
        public T? Data { get; set; }
        public List<string>? Errors { get; set; }
        public int StatusCode { get; set; } = 200;

        public static CanteenApiResponse<T> Ok(T? data, string message = "Success", int statusCode = 200)
        {
            return new CanteenApiResponse<T>
            {
                Success = true,
                Message = message,
                Data = data,
                StatusCode = statusCode
            };
        }

        public static CanteenApiResponse<T> Fail(string message, List<string>? errors = null, int statusCode = 400)
        {
            return new CanteenApiResponse<T>
            {
                Success = false,
                Message = message,
                Data = default,
                Errors = errors ?? new List<string>(),
                StatusCode = statusCode
            };
        }

        public static CanteenApiResponse<T> SuccessResponse(T? data, string message = "Success", int statusCode = 200)
        {
            return Ok(data, message, statusCode);
        }

        public static CanteenApiResponse<T> ErrorResponse(string message, List<string>? errors = null, int statusCode = 400)
        {
            return Fail(message, errors, statusCode);
        }

        public static CanteenApiResponse<T> UnauthorizedResponse(string message) =>
            Fail(message, null, StatusCodes.Status401Unauthorized);

        public static CanteenApiResponse<T> ForbiddenResponse(string message) =>
            Fail(message, null, StatusCodes.Status403Forbidden);

        public static CanteenApiResponse<T> NotFoundResponse(string message) =>
            Fail(message, null, StatusCodes.Status404NotFound);

        public static CanteenApiResponse<T> ConflictResponse(string message) =>
            Fail(message, null, StatusCodes.Status409Conflict);

        public static CanteenApiResponse<T> ServerErrorResponse(string message) =>
            Fail(message, null, StatusCodes.Status500InternalServerError);
    }

    public static class CanteenControllerResults
    {
        private static ObjectResult Create(int statusCode, CanteenApiResponse<string> payload) =>
            new(payload) { StatusCode = statusCode };

        public static IActionResult BadRequest(string message, List<string>? errors = null) =>
            Create(StatusCodes.Status400BadRequest, CanteenApiResponse<string>.ErrorResponse(message, errors, StatusCodes.Status400BadRequest));

        public static IActionResult Unauthorized(string message) =>
            Create(StatusCodes.Status401Unauthorized, CanteenApiResponse<string>.UnauthorizedResponse(message));

        public static IActionResult Forbidden(string message) =>
            Create(StatusCodes.Status403Forbidden, CanteenApiResponse<string>.ForbiddenResponse(message));

        public static IActionResult NotFound(string message) =>
            Create(StatusCodes.Status404NotFound, CanteenApiResponse<string>.NotFoundResponse(message));

        public static IActionResult Conflict(string message) =>
            Create(StatusCodes.Status409Conflict, CanteenApiResponse<string>.ConflictResponse(message));

        public static IActionResult ServerError(string message) =>
            Create(StatusCodes.Status500InternalServerError, CanteenApiResponse<string>.ServerErrorResponse(message));
    }
}
