using Microsoft.AspNetCore.Http;
using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.DTOs.StudentAdmission
{
    public class CreateStudentAdmissionRequest
    {
        // Admission
        [Required]
        public DateTime AdmissionDate { get; set; }
        public string? AdmissionNo { get; set; }

        

        public string? AdmissionType { get; set; }

        public string? AdmissionQuota { get; set; }


        // Academic Relations
        public int? CampusId { get; set; }
        public int? SourceCampusId { get; set; }
        public int? AdmittedById { get; set; }
        public bool IsReferral { get; set; }
        public string? IdempotencyKey { get; set; }
        public List<int>? SelectedFeeStructureComponentIds { get; set; }

        [Required]
        public int BoardId { get; set; }

        [Required]
        public int AcademicYearId { get; set; }

        [Required]
        public int AcademicLevelId { get; set; }

        [Required]
        public int GroupId { get; set; }

        [Required]
        public int ProgramId { get; set; }

        public string? Medium { get; set; }

        public string? SecondLanguage { get; set; }


        // Student
        [Required]
        [MaxLength(100)]
        public string FirstName { get; set; } = string.Empty;

        [MaxLength(100)]
        public string? LastName { get; set; }

        [Required]
        public string Gender { get; set; } = string.Empty;

        [Required]
        public DateTime DateOfBirth { get; set; }

        public string? BloodGroup { get; set; }
        [FromForm(Name = "Email")]
        [CollegeManagement.API.Validators.StrictEmailAddress(ErrorMessage = "Please enter a valid email address.")]
        public string? StudentEmail { get; set; }
        [FromForm(Name = "Student Mobile")]
        public string? StudentMobileNumber { get; set; }

        // Photo
       
        public IFormFile? StudentPhoto { get; set; } 


        // Personal
        public string? AadhaarNumber { get; set; }

        public string? Nationality { get; set; }

        public string? Religion { get; set; }

        public string? Category { get; set; }


        // Father - Optional
        public string? FatherName { get; set; }

        public string? FatherOccupation { get; set; }

        public string? FatherMobile { get; set; }


        // Mother - Optional
        public string? MotherName { get; set; }

        public string? MotherOccupation { get; set; }

        public string? MotherMobile { get; set; }


        // Guardian - Optional
        public string? GuardianName { get; set; }

        public string? GuardianMobile { get; set; }

        [CollegeManagement.API.Validators.StrictEmailAddress(ErrorMessage = "Please enter a valid email address.")]
        public string? ParentGuardianEmail { get; set; }


        // Other
        public decimal? AnnualIncome { get; set; }
        // ADD THIS
        public int? FeeStructureId { get; set; }
        public string? PaymentPlan { get; set; }

        public string? ScholarshipStatus { get; set; }


        // Address
        // Address
        [MaxLength(100)]
        public string? HouseDoorNumber { get; set; }

        [MaxLength(200)]
        public string? StreetVillage { get; set; }

        [MaxLength(100)]
        public string? City { get; set; } // UI label: Mandal / Town

        [MaxLength(100)]
        public string? District { get; set; }

        [MaxLength(100)]
        public string? State { get; set; }

        [MaxLength(10)]
        public string? Pincode { get; set; }


        // Previous Education
        public string? PreviousSchool { get; set; }

        public string? PreviousBoard { get; set; }

        public decimal? PreviousPercentage { get; set; }

        public int? PreviousYearOfPassing { get; set; }

        // Residential & Transport Allocation
        public string? StudentType { get; set; }
        public bool? TransportRequired { get; set; }
        public string? BusType { get; set; }
        public int? RouteId { get; set; }
        public string? BusRoute { get; set; }
        public int? PickupPointId { get; set; }
        public string? PickupPoint { get; set; }
        public int? HostelId { get; set; }
        public string? HostelBlock { get; set; }
        public int? RoomId { get; set; }
        public string? HostelRoom { get; set; }
        public int? BedId { get; set; }
        public string? HostelBed { get; set; }
        [StringLength(30, ErrorMessage = "Hall Ticket Number cannot exceed 30 characters.")]
        [RegularExpression(@"^[A-Za-z0-9/-]{3,30}$", ErrorMessage = "Hall Ticket Number must be 3 to 30 alphanumeric characters (hyphens and slashes allowed).")]
        public string? HallTicketNumber { get; set; }
    }
}

