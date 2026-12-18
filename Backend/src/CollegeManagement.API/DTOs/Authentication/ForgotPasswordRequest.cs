using System.ComponentModel.DataAnnotations;

namespace CollegeManagement.API.DTOs.Authentication
{
    public class ForgotPasswordRequest
    {
        [Required(ErrorMessage = "Email address is required.")]
        [CollegeManagement.API.Validators.StrictEmailAddress(ErrorMessage = "Please enter a valid email address.")]
        public string Email { get; set; } = string.Empty;
    }
}