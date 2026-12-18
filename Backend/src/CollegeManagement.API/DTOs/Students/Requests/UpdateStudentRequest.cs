using System;
using System.ComponentModel.DataAnnotations;

namespace CollegeManagement.API.DTOs.Students
{
    public class UpdateStudentRequest
    {
        // =========================================================
        // ADMISSION / BASIC IDENTITY
        // =========================================================

        public int? AdmissionId { get; set; }

        [MaxLength(50)]
        public string? AdmissionNo { get; set; }
        public string? AdmissionNumber { get => AdmissionNo; set => AdmissionNo = value; }

        public DateTime? AdmissionDate { get; set; }

        [MaxLength(50)]
        public string? AdmissionType { get; set; }

        [MaxLength(50)]
        public string? AdmissionQuota { get; set; }

        [MaxLength(50)]
        public string? Medium { get; set; }

        [MaxLength(100)]
        public string? SecondLanguage { get; set; }

        [MaxLength(150)]
        public string? StudentName { get; set; }

        [MaxLength(500)]
        public string? Photo { get; set; }

        [MaxLength(20)]
        public string? Gender { get; set; }

        public DateTime? DateOfBirth { get; set; }

        [MaxLength(10)]
        public string? BloodGroup { get; set; }

        // =========================================================
        // CONTACT DETAILS
        // =========================================================

        [MaxLength(150)]
        [CollegeManagement.API.Validators.StrictEmailAddress(ErrorMessage = "Please enter a valid email address.")]
        public string? Email { get; set; }

        [MaxLength(20)]
        public string? MobileNumber { get; set; }

        // =========================================================
        // PERSONAL DETAILS
        // =========================================================

        [MaxLength(20)]
        public string? AadhaarNumber { get; set; }

        [MaxLength(50)]
        public string? Nationality { get; set; }

        [MaxLength(50)]
        public string? Religion { get; set; }

        [MaxLength(50)]
        public string? Category { get; set; }

        // =========================================================
        // ADDRESS
        // =========================================================

        [MaxLength(500)]
        public string? Address { get; set; }

        [MaxLength(100)]
        public string? City { get; set; }

        [MaxLength(100)]
        public string? District { get; set; }

        [MaxLength(100)]
        public string? State { get; set; }

        [MaxLength(20)]
        public string? Pincode { get; set; }

        // =========================================================
        // ACADEMIC ASSIGNMENT
        // =========================================================

        public int? CampusId { get; set; }

        public int? BoardId { get; set; }

        public int? AcademicYearId { get; set; }

        public int? AcademicLevelId { get; set; }

        public int? GroupId { get; set; }

        public int? ProgramId { get; set; }

        public int? SectionId { get; set; }

        [MaxLength(50)]
        public string? RollNo { get; set; }
        public string? RollNumber { get => RollNo; set => RollNo = value; }

        // =========================================================
        // PREVIOUS EDUCATION
        // =========================================================

        [MaxLength(200)]
        public string? PreviousSchool { get; set; }

        [MaxLength(100)]
        public string? PreviousHallTicketNumber { get; set; }

        [MaxLength(100)]
        public string? PreviousBoard { get; set; }

        public int? PreviousYearOfPassing { get; set; }

        public decimal? PreviousPercentage { get; set; }

        // =========================================================
        // PARENT / GUARDIAN DETAILS
        // =========================================================

        [MaxLength(150)]
        public string? FatherName { get; set; }

        [MaxLength(100)]
        public string? FatherOccupation { get; set; }

        [MaxLength(20)]
        public string? FatherMobile { get; set; }

        [MaxLength(150)]
        public string? MotherName { get; set; }

        [MaxLength(100)]
        public string? MotherOccupation { get; set; }

        [MaxLength(20)]
        public string? MotherMobile { get; set; }

        [MaxLength(150)]
        public string? GuardianName { get; set; }

        [MaxLength(20)]
        public string? GuardianMobile { get; set; }

        [MaxLength(150)]
        public string? ParentGuardianEmail { get; set; }

        // =========================================================
        // RESIDENTIAL & TRANSPORT ALLOCATION
        // =========================================================

        [MaxLength(30)]
        public string? StudentType { get; set; }

        public bool? TransportRequired { get; set; }

        [MaxLength(20)]
        public string? BusType { get; set; }

        public int? RouteId { get; set; }

        [MaxLength(100)]
        public string? BusRoute { get; set; }

        public int? PickupPointId { get; set; }

        [MaxLength(100)]
        public string? PickupPoint { get; set; }

        public int? HostelId { get; set; }

        [MaxLength(50)]
        public string? HostelBlock { get; set; }

        public int? RoomId { get; set; }

        [MaxLength(50)]
        public string? HostelRoom { get; set; }

        public int? BedId { get; set; }

        [MaxLength(50)]
        public string? HostelBed { get; set; }

        [MaxLength(50)]
        public string? HallTicketNumber { get; set; }
    }
}


