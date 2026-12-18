using System.ComponentModel.DataAnnotations;

namespace CollegeManagement.API.DTOs.Admin
{
    public class CreateAdminRequest
    {
        [Required(ErrorMessage = "Email address is required.")]
        [CollegeManagement.API.Validators.StrictEmailAddress(ErrorMessage = "Please enter a valid email address.")]
        [StringLength(255)]
        public string Email { get; set; } = string.Empty;

        [StringLength(100)]
        public string? FullName { get; set; }

        /// <summary>
        /// The assigned administrator RoleId. Must be a valid Admin-domain role (e.g., Super Admin, Admin).
        /// Required for new Admin creation.
        /// </summary>
        [Required(ErrorMessage = "RoleId is required.")]
        [Range(1, int.MaxValue, ErrorMessage = "RoleId must be a valid positive integer.")]
        public int RoleId { get; set; }
    }
}
