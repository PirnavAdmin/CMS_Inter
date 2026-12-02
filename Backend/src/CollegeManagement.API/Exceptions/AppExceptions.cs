using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;

namespace CollegeManagement.API.Exceptions
{
    public class NotFoundException : Exception
    {
        public NotFoundException(string message) : base(message) { }
    }

    public class ConflictException : Exception
    {
        public IReadOnlyDictionary<string, string[]>? Errors { get; }

        public ConflictException(string message) : base(message) { }

        public ConflictException(string message, IDictionary<string, string[]> errors) : base(message)
        {
            Errors = new ReadOnlyDictionary<string, string[]>(new Dictionary<string, string[]>(errors));
        }
    }

    public class ValidationException : Exception
    {
        public IReadOnlyDictionary<string, string[]>? Errors { get; }

        public ValidationException(string message) : base(message) { }

        public ValidationException(string message, IDictionary<string, string[]> errors) : base(message)
        {
            Errors = new ReadOnlyDictionary<string, string[]>(new Dictionary<string, string[]>(errors));
        }
    }

    public class UnauthorizedException : Exception
    {
        public UnauthorizedException(string message) : base(message) { }
    }

    public class ForbiddenException : Exception
    {
        public ForbiddenException(string message) : base(message) { }
    }
}

