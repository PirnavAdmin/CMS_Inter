using System;
using System.Collections.Generic;
using CollegeManagement.API.Exceptions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Helpers
{
    public static class TransportControllerHelper
    {
        public static IActionResult ToActionResult(this ControllerBase controller, Exception ex, string? fallbackMessage = null)
        {
            return ex switch
            {
                ValidationException vex => controller.BadRequest(new
                {
                    success = false,
                    message = vex.Message,
                    errors = vex.Errors
                }),
                ArgumentException aex => controller.BadRequest(new
                {
                    success = false,
                    message = aex.Message
                }),
                ConflictException cex => controller.Conflict(new
                {
                    success = false,
                    message = cex.Message,
                    errors = cex.Errors
                }),
                NotFoundException nfex => controller.NotFound(new
                {
                    success = false,
                    message = nfex.Message
                }),
                KeyNotFoundException knfex => controller.NotFound(new
                {
                    success = false,
                    message = knfex.Message
                }),
                ForbiddenException fex => controller.StatusCode(StatusCodes.Status403Forbidden, new
                {
                    success = false,
                    message = fex.Message
                }),
                UnauthorizedException uex => controller.Unauthorized(new
                {
                    success = false,
                    message = uex.Message
                }),
                InvalidOperationException ioex => controller.BadRequest(new
                {
                    success = false,
                    message = ioex.Message
                }),
                _ => controller.StatusCode(StatusCodes.Status500InternalServerError, new
                {
                    success = false,
                    message = string.IsNullOrWhiteSpace(fallbackMessage) ? "An unexpected error occurred." : fallbackMessage,
                    error = ex.Message
                })
            };
        }
    }
}
