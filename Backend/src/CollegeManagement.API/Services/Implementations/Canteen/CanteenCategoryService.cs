using CollegeManagement.API.DTOs.Canteen.Categories;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;

namespace CollegeManagement.API.Services.Implementations.Canteen
{
    public class CanteenCategoryService : ICanteenCategoryService
    {
        private readonly ICanteenCategoryRepository _repository;
        private readonly ICanteenAuditService _auditService;

        public CanteenCategoryService(ICanteenCategoryRepository repository, ICanteenAuditService auditService)
        {
            _repository = repository;
            _auditService = auditService;
        }

        public async Task<IEnumerable<CategoryDto>> GetAllAsync(int campusId)
        {
            var categories = await _repository.GetAllAsync(campusId);
            var countsMap = await _repository.GetBatchDependencyCountsAsync(campusId);
            var result = new List<CategoryDto>();

            foreach (var cat in categories)
            {
                var counts = countsMap.GetValueOrDefault(cat.CategoryId, (0, 0));
                result.Add(MapToDto(cat, counts.Item1, counts.Item2));
            }

            return result;
        }

        public async Task<CategoryDto?> GetByIdAsync(int id, int campusId)
        {
            var cat = await _repository.GetByIdAsync(id, campusId);
            if (cat == null) return null;

            var (linkedItems, orders) = await _repository.GetDependencyCountsAsync(cat.CategoryId);
            return MapToDto(cat, linkedItems, orders);
        }

        public async Task<CategoryDto> CreateAsync(CreateCategoryDto dto, int campusId, string performedBy)
        {
            if (await _repository.ExistsByNameAsync(dto.Name, campusId))
            {
                throw new InvalidOperationException($"CanteenCategory '{dto.Name}' already exists.");
            }

            var category = new CanteenCategory
            {
                CampusId = campusId,
                Name = dto.Name.Trim(),
                Description = dto.Description?.Trim(),
                DisplayOrder = dto.DisplayOrder,
                Status = dto.Status,
                CreatedAt = DateTime.UtcNow
            };

            var created = await _repository.CreateAsync(category);

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "CREATE_CATEGORY",
                "CanteenCategory",
                created.CategoryId.ToString(),
                $"Created food category '{created.Name}' with order {created.DisplayOrder}."
            );

            return MapToDto(created, 0, 0);
        }

        public async Task<CategoryDto> UpdateAsync(int id, UpdateCategoryDto dto, int campusId, string performedBy)
        {
            var category = await _repository.GetByIdAsync(id, campusId);
            if (category == null)
            {
                throw new KeyNotFoundException($"CanteenCategory with ID {id} was not found.");
            }

            if (await _repository.ExistsByNameAsync(dto.Name, campusId, id))
            {
                throw new InvalidOperationException($"Another category named '{dto.Name}' already exists.");
            }

            category.Name = dto.Name.Trim();
            category.Description = dto.Description?.Trim();
            category.DisplayOrder = dto.DisplayOrder;
            category.Status = dto.Status;

            var updated = await _repository.UpdateAsync(category);

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "UPDATE_CATEGORY",
                "CanteenCategory",
                updated.CategoryId.ToString(),
                $"Updated category '{updated.Name}' details."
            );

            var (linkedItems, orders) = await _repository.GetDependencyCountsAsync(updated.CategoryId);
            return MapToDto(updated, linkedItems, orders);
        }

        public async Task<CategoryDto> ToggleStatusAsync(int id, int campusId, string performedBy)
        {
            var category = await _repository.GetByIdAsync(id, campusId);
            if (category == null)
            {
                throw new KeyNotFoundException($"CanteenCategory with ID {id} was not found.");
            }

            category.Status = category.Status == "Active" ? "Inactive" : "Active";
            var updated = await _repository.UpdateAsync(category);

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "TOGGLE_CATEGORY_STATUS",
                "CanteenCategory",
                updated.CategoryId.ToString(),
                $"Toggled status to '{updated.Status}' for category '{updated.Name}'."
            );

            var (linkedItems, orders) = await _repository.GetDependencyCountsAsync(updated.CategoryId);
            return MapToDto(updated, linkedItems, orders);
        }

        public async Task<(bool success, bool blockedByPolicy, string? message)> DeleteAsync(int id, int campusId, string performedBy)
        {
            var category = await _repository.GetByIdAsync(id, campusId);
            if (category == null)
            {
                return (false, false, $"CanteenCategory with ID {id} was not found.");
            }

            // SRS Section 3.2 Enforcement: Prevent deletion where historical records depend on it
            var (linkedItems, orders) = await _repository.GetDependencyCountsAsync(id);
            if (linkedItems > 0 || orders > 0)
            {
                return (false, true, $"Institutional Policy Violation (SRS \u00A73.2): Category '{category.Name}' cannot be deleted because {linkedItems} menu items and {orders} historical order records depend on it. Please deactivate the category instead.");
            }

            var deleted = await _repository.DeleteAsync(id, campusId);
            if (deleted)
            {
                await _auditService.LogActionAsync(
                    campusId,
                    null,
                    performedBy,
                    "DELETE_CATEGORY",
                    "CanteenCategory",
                    id.ToString(),
                    $"Deleted category '{category.Name}'."
                );
            }

            return (deleted, false, null);
        }

        private static CategoryDto MapToDto(CanteenCategory c, int linkedItems, int orders) => new()
        {
            Id = c.CategoryId,
            CampusId = c.CampusId,
            Name = c.Name,
            Description = c.Description,
            DisplayOrder = c.DisplayOrder,
            Status = c.Status,
            LinkedItemCount = linkedItems,
            HistoricalOrderCount = orders,
            CreatedAt = c.CreatedAt,
            UpdatedAt = c.UpdatedAt
        };
    }
}


