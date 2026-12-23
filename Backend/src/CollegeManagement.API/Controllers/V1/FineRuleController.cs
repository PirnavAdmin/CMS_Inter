using CollegeManagement.API.DTOs;
using CollegeManagement.API.Filters;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;
using System.Threading.Tasks;

namespace CollegeManagement.API.Controllers.V1
{
    [ApiController]
    [Route("api/v1/fee-setup/fine-rules")]
    [EnableCors("AllowFrontend")]
    [Produces("application/json")]
    [Authorize]
    public class FineRuleController : ControllerBase
    {
        private readonly IFineRuleService _fineRuleService;

        public FineRuleController(IFineRuleService fineRuleService)
        {
            _fineRuleService = fineRuleService;
        }

        [HttpPost]
        [Authorize(Roles = "Super Admin,Admin,Principal,Accounts,Accountant")]
        [RequirePermission("fee-management", "create")]
        public async Task<IActionResult> CreateFineRule([FromBody] CreateFineRuleRequest request)
        {
            var id = await _fineRuleService.CreateAsync(request);
            return Ok(new { success = true, fineRuleId = id, message = "Fine Rule created successfully." });
        }

        [HttpGet]
        [RequirePermission("fee-management", "view")]
        public async Task<IActionResult> GetAllFineRules([FromQuery] int? campusId, [FromQuery] int? boardId, [FromQuery] int? academicYearId)
        {
            var result = await _fineRuleService.GetAllAsync(campusId, boardId, academicYearId);
            return Ok(new { success = true, data = result });
        }

        [HttpGet("{id}")]
        [RequirePermission("fee-management", "view")]
        public async Task<IActionResult> GetFineRuleById(int id)
        {
            var result = await _fineRuleService.GetByIdAsync(id);
            if (result == null) return NotFound(new { success = false, message = "Fine Rule not found." });
            return Ok(new { success = true, data = result });
        }

        [HttpPut("{id}")]
        [Authorize(Roles = "Super Admin,Admin,Principal,Accounts,Accountant")]
        [RequirePermission("fee-management", "edit")]
        public async Task<IActionResult> UpdateFineRule(int id, [FromBody] UpdateFineRuleRequest request)
        {
            var success = await _fineRuleService.UpdateAsync(id, request);
            if (!success) return NotFound(new { success = false, message = "Fine Rule not found or update failed." });
            return Ok(new { success = true, message = "Fine Rule updated successfully." });
        }

        [HttpDelete("{id}")]
        [Authorize(Roles = "Super Admin,Admin,Principal,Accounts,Accountant")]
        [RequirePermission("fee-management", "delete")]
        public async Task<IActionResult> DeleteFineRule(int id)
        {
            var success = await _fineRuleService.DeleteAsync(id);
            if (!success) return NotFound(new { success = false, message = "Fine Rule not found." });
            return Ok(new { success = true, message = "Fine Rule deactivated successfully." });
        }
    }
}
