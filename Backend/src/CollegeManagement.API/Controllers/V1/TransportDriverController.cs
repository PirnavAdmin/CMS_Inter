using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using CollegeManagement.API.Dtos.Transport.Driver;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;
using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;

namespace CollegeManagement.API.Controllers
{
    [ApiController]
    [Route("api/v1/transport/drivers")]
    [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
    public class TransportDriverController : ControllerBase
    {
        private readonly ITransportDriverService _service;

        public TransportDriverController(ITransportDriverService service)
        {
            _service = service;
        }

        private long? GetCurrentUserId() =>
            User.FindFirst(ClaimTypes.NameIdentifier)?.Value is string s && long.TryParse(s, out var u) ? u : (long?)null;

        [HttpGet]
        public async Task<IActionResult> GetAll([FromQuery] TransportDriverFilterDto filter)
        {
            try
            {
                if (!filter.CampusId.HasValue)
                {
                    if (Request.Headers.TryGetValue("X-Campus-Id", out var campusHeader) &&
                        int.TryParse(campusHeader.ToString(), out var cId) && cId > 0)
                    {
                        filter.CampusId = cId;
                    }
                    else
                    {
                        var campusClaim = User.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId");
                        if (campusClaim != null && int.TryParse(campusClaim.Value, out int claimCampusId) && claimCampusId > 0)
                        {
                            filter.CampusId = claimCampusId;
                        }
                    }
                }

                if (!filter.CollegeId.HasValue || filter.CollegeId.Value <= 0)
                {
                    filter.CollegeId = CampusContextResolver.ResolveCollegeId(User, Request);
                }

                var result = await _service.GetAllAsync(filter);
                return Ok(result);
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve drivers.");
            }
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetById(string id)
        {
            try
            {
                var result = await _service.GetByIdOrNumberAsync(id);
                if (result != null) return Ok(result);

                return NotFound(new { success = false, message = "Driver not found." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve driver.");
            }
        }

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CreateTransportDriverDto dto)
        {
            try
            {
                var id = await _service.CreateAsync(dto, GetCurrentUserId());
                var result = await _service.GetByIdAsync(id);

                return StatusCode(StatusCodes.Status201Created, new
                {
                    success = true,
                    message = "Driver created successfully.",
                    data = result
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to create driver.");
            }
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> Update(string id, [FromBody] UpdateTransportDriverDto dto)
        {
            try
            {
                var existing = await _service.GetByIdOrNumberAsync(id);
                if (existing == null)
                {
                    return NotFound(new { success = false, message = "Driver not found." });
                }

                var updated = await _service.UpdateAsync(existing.DriverId, dto, GetCurrentUserId());
                if (updated)
                {
                    var updatedDto = await _service.GetByIdAsync(existing.DriverId);
                    return Ok(new { success = true, message = "Driver updated successfully.", data = updatedDto });
                }

                return BadRequest(new { success = false, message = "Failed to update driver." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to update driver.");
            }
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Delete(string id)
        {
            try
            {
                var existing = await _service.GetByIdOrNumberAsync(id);
                if (existing == null)
                {
                    return NotFound(new { success = false, message = "Driver not found." });
                }

                var deleted = await _service.DeleteAsync(existing.DriverId, GetCurrentUserId());
                if (!deleted)
                {
                    return NotFound(new { success = false, message = "Driver not found." });
                }

                return Ok(new { success = true, message = "Driver deleted successfully." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to delete driver.");
            }
        }

        [HttpGet("{id}/documents")]
        public async Task<IActionResult> GetDriverDocuments(string id)
        {
            try
            {
                var existing = await _service.GetByIdOrNumberAsync(id);
                if (existing == null)
                {
                    return NotFound(new { success = false, message = "Driver not found." });
                }

                var docs = await _service.GetDocumentsAsync(existing.DriverId);
                return Ok(new { success = true, data = docs });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve driver documents.");
            }
        }

        [HttpPost("{id}/documents")]
        public async Task<IActionResult> UploadDriverDocument(string id, [FromBody] DriverDocumentDto dto)
        {
            try
            {
                var existing = await _service.GetByIdOrNumberAsync(id);
                if (existing == null)
                {
                    return NotFound(new { success = false, message = "Driver not found." });
                }

                var created = await _service.CreateDocumentAsync(existing.DriverId, dto);
                return Ok(new { success = true, message = "Driver verification document uploaded successfully.", data = created });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to upload driver document.");
            }
        }

        [HttpDelete("{id}/documents/{docId}")]
        public async Task<IActionResult> DeleteDriverDocument(string id, string docId)
        {
            try
            {
                var existing = await _service.GetByIdOrNumberAsync(id);
                if (existing == null)
                {
                    return NotFound(new { success = false, message = "Driver not found." });
                }

                if (!long.TryParse(docId, out var documentId) || documentId <= 0)
                {
                    return BadRequest(new { success = false, message = "Invalid document ID." });
                }

                var deleted = await _service.DeleteDocumentAsync(documentId, existing.DriverId);
                if (!deleted)
                {
                    return NotFound(new { success = false, message = "Verification document not found." });
                }

                return Ok(new { success = true, message = "Verification document deleted successfully." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to delete driver document.");
            }
        }
    }
}
