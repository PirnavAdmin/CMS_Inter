using CollegeManagement.API.DTOs.Timetable;
using FluentValidation;

namespace CollegeManagement.API.Validators.TimetableValidators
{
    public class CreateRoomDtoValidator : AbstractValidator<CreateRoomDto>
    {
        public CreateRoomDtoValidator()
        {
            RuleFor(x => x.RoomCode)
                .NotEmpty()
                .WithMessage("Room number or room code is required.")
                .MaximumLength(50).WithMessage("Room code must not exceed 50 characters.")
                .Matches(@"^[A-Za-z0-9\s\-/]+$").WithMessage("Room number may only contain letters, numbers, spaces, hyphens, and slashes.");

            RuleFor(x => x.Capacity)
                .InclusiveBetween(1, 1000)
                .WithMessage("Capacity must be an integer from 1 to 1000.");

            RuleFor(x => x.RoomType)
                .MaximumLength(50).WithMessage("Room type must not exceed 50 characters.");

            When(x => !string.IsNullOrWhiteSpace(x.BlockName), () =>
            {
                RuleFor(x => x.BlockName)
                    .MaximumLength(60).WithMessage("Block name must not exceed 60 characters.")
                    .Matches(@"^[A-Za-z0-9\s\-&().]+$").WithMessage("Block name may only contain letters, numbers, spaces, hyphens, &, (), and periods.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.Floor), () =>
            {
                RuleFor(x => x.Floor)
                    .MaximumLength(20).WithMessage("Floor must not exceed 20 characters.")
                    .Matches(@"^[A-Za-z0-9\s\-]+$").WithMessage("Floor may only contain letters, numbers, spaces, and hyphens.");
            });
        }
    }

    public class UpdateRoomDtoValidator : AbstractValidator<UpdateRoomDto>
    {
        public UpdateRoomDtoValidator()
        {
            RuleFor(x => x.RoomCode)
                .NotEmpty()
                .WithMessage("Room number or room code is required.")
                .MaximumLength(50).WithMessage("Room code must not exceed 50 characters.")
                .Matches(@"^[A-Za-z0-9\s\-/]+$").WithMessage("Room number may only contain letters, numbers, spaces, hyphens, and slashes.");

            RuleFor(x => x.Capacity)
                .InclusiveBetween(1, 1000)
                .WithMessage("Capacity must be an integer from 1 to 1000.");

            RuleFor(x => x.RoomType)
                .MaximumLength(50).WithMessage("Room type must not exceed 50 characters.");

            When(x => !string.IsNullOrWhiteSpace(x.BlockName), () =>
            {
                RuleFor(x => x.BlockName)
                    .MaximumLength(60).WithMessage("Block name must not exceed 60 characters.")
                    .Matches(@"^[A-Za-z0-9\s\-&().]+$").WithMessage("Block name may only contain letters, numbers, spaces, hyphens, &, (), and periods.");
            });

            When(x => !string.IsNullOrWhiteSpace(x.Floor), () =>
            {
                RuleFor(x => x.Floor)
                    .MaximumLength(20).WithMessage("Floor must not exceed 20 characters.")
                    .Matches(@"^[A-Za-z0-9\s\-]+$").WithMessage("Floor may only contain letters, numbers, spaces, and hyphens.");
            });
        }
    }
}
