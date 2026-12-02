using System.Collections.Generic;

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
    }
}
