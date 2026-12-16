import React, { useState, useEffect, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '../../../../components/common/Button';
import { Modal } from '../../../../components/modals/Modal';
import { SearchableSelect } from './SearchableSelect';
import { DEFAULT_BASIC_INGREDIENTS } from './IngredientMultiSelectDropdown';

const CATEGORIES = [
  'Groceries',
  'Dairy',
  'Vegetables',
  'Fruits',
  'Spices',
  'Beverages',
  'Grains',
  'Oils',
  'Bakery',
  'Packaging',
  'Other'
];

const UNITS = ['kg', 'g', 'ltr', 'ml', 'pcs', 'packets', 'boxes', 'bags'];

export const InventoryItemModal = ({
  isOpen,
  onClose,
  onSave,
  loading = false,
  initialData = null,
  outlets = [],
  defaultOutletId = 'CENTRAL'
}) => {
  const isEdit = Boolean(initialData);

  const centralWarehouseOutlet = useMemo(() => {
    const matched = (outlets || []).find((out) => {
      const id = Number(out.outletId || out.id);
      const code = String(out.code || '').toUpperCase();
      const name = String(out.name || '').toLowerCase();
      return out.isCentralWarehouse || code === 'WH-01' || name.includes('warehouse') || id === 4;
    });
    if (matched) {
      return {
        id: String(matched.outletId || matched.id),
        name: matched.name || 'Central Warehouse (Admin Master Store)'
      };
    }
    return {
      id: String(defaultOutletId || 4),
      name: 'Central Warehouse (Admin Master Store)'
    };
  }, [outlets, defaultOutletId]);

  const [ingredientOptions, setIngredientOptions] = useState([...DEFAULT_BASIC_INGREDIENTS]);
  const [categoryOptions, setCategoryOptions] = useState(CATEGORIES.filter((c) => c !== 'Other'));
  const [customIngredientInput, setCustomIngredientInput] = useState('');
  const [customCategoryInput, setCustomCategoryInput] = useState('');

  const [formData, setFormData] = useState({
    ingredientName: '',
    category: 'Groceries',
    availableQuantity: '',
    unit: 'kg',
    reorderLevel: '10',
    costPerUnit: '',
    outletId: centralWarehouseOutlet.id,
    batchNumber: '',
    expiryDate: '',
    status: 'In Stock'
  });

  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setCustomIngredientInput('');
      setCustomCategoryInput('');

      if (initialData) {
        const initName = (initialData.ingredientName || initialData.name || '').trim();
        const initCat = (initialData.category || 'Groceries').trim();

        if (initName && !DEFAULT_BASIC_INGREDIENTS.includes(initName)) {
          setIngredientOptions((prev) => (prev.includes(initName) ? prev : [...prev, initName]));
        }
        if (initCat && initCat !== 'Other') {
          setCategoryOptions((prev) => (prev.includes(initCat) ? prev : [...prev, initCat]));
        }

        const isCentralInit = initialData.storeType === 'CentralWarehouse' || Boolean(initialData.warehouseId) || !initialData.outletId;
        setFormData({
          ingredientName: initName,
          category: initCat || 'Groceries',
          availableQuantity: initialData.availableQuantity !== undefined ? String(initialData.availableQuantity) : '',
          unit: initialData.unit || 'kg',
          reorderLevel: initialData.reorderLevel !== undefined ? String(initialData.reorderLevel) : '10',
          costPerUnit: initialData.costPerUnit !== undefined ? String(initialData.costPerUnit) : '',
          outletId: isCentralInit ? 'CENTRAL' : String(initialData.outletId),
          batchNumber: initialData.batchNumber || '',
          expiryDate: initialData.expiryDate ? initialData.expiryDate.split('T')[0] : '',
          status: initialData.status || 'In Stock'
        });
      } else {
        setFormData({
          ingredientName: '',
          category: 'Groceries',
          availableQuantity: '',
          unit: 'kg',
          reorderLevel: '10',
          costPerUnit: '',
          outletId: defaultOutletId && defaultOutletId !== 'CENTRAL' ? String(defaultOutletId) : 'CENTRAL',
          batchNumber: '',
          expiryDate: '',
          status: 'In Stock'
        });
      }
      setError('');
    }
  }, [initialData, isOpen, defaultOutletId]);

  if (!isOpen) return null;

  const handleAddCustomIngredient = () => {
    const trimmed = customIngredientInput.trim();
    if (!trimmed) {
      setError('Please enter a custom raw material / ingredient name.');
      return null;
    }
    setIngredientOptions((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setFormData((prev) => ({ ...prev, ingredientName: trimmed }));
    setCustomIngredientInput('');
    setError('');
    return trimmed;
  };

  const handleAddCustomCategory = () => {
    const trimmed = customCategoryInput.trim();
    if (!trimmed) {
      setError('Please enter a custom category name.');
      return null;
    }
    setCategoryOptions((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setFormData((prev) => ({ ...prev, category: trimmed }));
    setCustomCategoryInput('');
    setError('');
    return trimmed;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    let finalIngredientName = formData.ingredientName.trim();
    if (finalIngredientName === 'Other') {
      const added = handleAddCustomIngredient();
      if (!added) return;
      finalIngredientName = added;
    }
    if (!finalIngredientName) {
      setError('Please select or enter a raw material / ingredient name.');
      return;
    }

    let finalCategory = formData.category.trim();
    if (finalCategory === 'Other') {
      const added = handleAddCustomCategory();
      if (!added) return;
      finalCategory = added;
    }
    if (!finalCategory) {
      setError('Please select or enter a category.');
      return;
    }

    if (!formData.unit) {
      setError('Please select a measurement unit.');
      return;
    }

    const qty = Number(formData.availableQuantity);
    if (!isEdit && (!formData.availableQuantity || !Number.isFinite(qty) || qty <= 0)) {
      setError('Available stock quantity must be greater than 0.');
      return;
    }
    if (isEdit && (!Number.isFinite(qty) || qty < 0)) {
      setError('Available stock quantity must be a valid non-negative number.');
      return;
    }

    const reorder = Number(formData.reorderLevel);
    if (!formData.reorderLevel || !Number.isFinite(reorder) || reorder <= 0) {
      setError('Low stock alert threshold must be greater than 0.');
      return;
    }

    const cost = Number(formData.costPerUnit);
    if (!formData.costPerUnit || !Number.isFinite(cost) || cost <= 0) {
      setError('Estimated cost per unit must be greater than 0.');
      return;
    }

    if (formData.expiryDate) {
      const expDate = new Date(formData.expiryDate);
      if (Number.isNaN(expDate.getTime())) {
        setError('Please enter a valid expiry date.');
        return;
      }
    }
    const isCentral = formData.outletId === 'CENTRAL' || !formData.outletId || Number(formData.outletId) <= 0;
    const payload = {
      ingredientName: finalIngredientName,
      category: finalCategory,
      availableQuantity: qty,
      unit: formData.unit,
      reorderLevel: reorder,
      costPerUnit: cost,
      outletId: isCentral ? null : Number(formData.outletId),
      warehouseId: isCentral ? 1 : null,
      storeType: isCentral ? 'CentralWarehouse' : 'KitchenOutlet',
      batchNumber: formData.batchNumber.trim() || null,
      expiryDate: formData.expiryDate ? new Date(formData.expiryDate).toISOString() : null,
      status: qty <= 0 ? 'Out of Stock' : (qty <= reorder ? 'Low Stock' : 'In Stock')
    };

    try {
      await onSave(payload);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save inventory item.');
    }
  };

  const labelStyle = {
    display: 'block',
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--text-primary)',
    marginBottom: '4px'
  };

  const controlStyle = {
    width: '100%',
    height: '34px',
    padding: '0 10px',
    fontSize: '12.5px',
    border: '1px solid var(--border-color)',
    borderRadius: 'var(--border-radius-md, 6px)',
    backgroundColor: 'var(--bg-surface)',
    color: 'var(--text-primary)',
    outline: 'none',
    boxSizing: 'border-box'
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      respectNavbar
      maxWidth="540px"
      title={isEdit ? 'Edit Main Inventory Stock Item' : 'Add Raw Material / Stock Item'}
      subtitle={
        isEdit
          ? 'Update stock quantity, thresholds, and item specifications'
          : 'Register a new raw material or kitchen stock ingredient in central inventory'
      }
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" form="inventory-item-modal-form" loading={loading}>
            {isEdit ? 'Save Changes' : 'Register Stock Item'}
          </Button>
        </>
      }
    >
      <form
        id="inventory-item-modal-form"
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
      >
        {error && (
          <div style={{
            padding: '8px 12px',
            backgroundColor: 'var(--color-danger-bg, #fee2e2)',
            border: '1px solid var(--color-danger-border, #fca5a5)',
            borderRadius: 'var(--border-radius-md, 6px)',
            color: 'var(--color-danger, #ef4444)',
            fontSize: '12px',
            fontWeight: 500
          }}>
            {error}
          </div>
        )}

        {/* Item Name Dropdown with Basic Ingredients + Other */}
        <div>
          <label style={labelStyle}>
            Raw Material / Ingredient Name {!isEdit && <span style={{ color: 'var(--color-danger)' }}>*</span>}
          </label>
          <SearchableSelect
            options={[...ingredientOptions, 'Other']}
            value={formData.ingredientName}
            disabled={isEdit}
            placeholder="Select raw material / ingredient..."
            searchPlaceholder="Search ingredients..."
            onChange={(val) => {
              setFormData(prev => ({ ...prev, ingredientName: val }));
              setError('');
            }}
          />

          {!isEdit && formData.ingredientName === 'Other' && (
            <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
              <input
                type="text"
                value={customIngredientInput}
                onChange={(e) => setCustomIngredientInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomIngredient();
                  }
                }}
                placeholder="Enter custom ingredient name..."
                style={{ ...controlStyle, flex: 1 }}
              />
              <Button type="button" variant="secondary" icon={Plus} onClick={handleAddCustomIngredient}>
                Add
              </Button>
            </div>
          )}
        </div>

        {/* Category & Unit */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
          <div>
            <label style={labelStyle}>
              Category {!isEdit && <span style={{ color: 'var(--color-danger)' }}>*</span>}
            </label>
            <SearchableSelect
              options={[...categoryOptions, 'Other']}
              value={formData.category}
              disabled={isEdit}
              placeholder="Select category..."
              searchPlaceholder="Search categories..."
              onChange={(val) => {
                setFormData(prev => ({ ...prev, category: val }));
                setError('');
              }}
            />

            {!isEdit && formData.category === 'Other' && (
              <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                <input
                  type="text"
                  value={customCategoryInput}
                  onChange={(e) => setCustomCategoryInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomCategory();
                    }
                  }}
                  placeholder="Enter custom category..."
                  style={{ ...controlStyle, flex: 1 }}
                />
                <Button type="button" variant="secondary" icon={Plus} onClick={handleAddCustomCategory}>
                  Add
                </Button>
              </div>
            )}
          </div>

          <div>
            <label style={labelStyle}>
              Measurement Unit <span style={{ color: 'var(--color-danger)' }}>*</span>
            </label>
            <SearchableSelect
              options={UNITS}
              value={formData.unit}
              placeholder="Select unit..."
              searchPlaceholder="Search unit..."
              onChange={(val) => setFormData(prev => ({ ...prev, unit: val }))}
            />
          </div>
        </div>

        {/* Available Quantity & Reorder Threshold */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
          <div>
            <label style={labelStyle}>
              Available Stock Quantity {!isEdit && <span style={{ color: 'var(--color-danger)' }}>*</span>}
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="number"
                step="any"
                min={isEdit ? '0' : '0.01'}
                value={formData.availableQuantity}
                onChange={(e) => { setFormData(prev => ({ ...prev, availableQuantity: e.target.value })); setError(''); }}
                placeholder="0.00"
                disabled={isEdit}
                required={!isEdit}
                style={{
                  ...controlStyle,
                  paddingRight: '42px',
                  backgroundColor: isEdit ? 'var(--bg-muted)' : 'var(--bg-surface)',
                  color: isEdit ? 'var(--text-secondary)' : 'var(--text-primary)',
                  cursor: isEdit ? 'not-allowed' : 'text'
                }}
              />
              <span style={{
                position: 'absolute',
                right: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                fontSize: '11px',
                color: 'var(--text-muted)',
                pointerEvents: 'none'
              }}>
                {formData.unit}
              </span>
            </div>
          </div>

          <div>
            <label style={labelStyle}>
              Low Stock Alert Threshold <span style={{ color: 'var(--color-danger)' }}>*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="number"
                step="any"
                min="0.01"
                value={formData.reorderLevel}
                onChange={(e) => { setFormData(prev => ({ ...prev, reorderLevel: e.target.value })); setError(''); }}
                placeholder="10.00"
                required
                style={{ ...controlStyle, paddingRight: '42px' }}
              />
              <span style={{
                position: 'absolute',
                right: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                fontSize: '11px',
                color: 'var(--text-muted)',
                pointerEvents: 'none'
              }}>
                {formData.unit}
              </span>
            </div>
          </div>
        </div>

        {/* Cost Per Unit & Central Warehouse (Locked) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
          <div>
            <label style={labelStyle}>
              Estimated Cost / Unit (₹) <span style={{ color: 'var(--color-danger)' }}>*</span>
            </label>
            <input
              type="number"
              step="any"
              min="0.01"
              value={formData.costPerUnit}
              onChange={(e) => { setFormData(prev => ({ ...prev, costPerUnit: e.target.value })); setError(''); }}
              placeholder="0.00"
              required
              style={controlStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>
              Central Store / Outlet
            </label>
            <SearchableSelect
              options={[{ value: centralWarehouseOutlet.id, label: centralWarehouseOutlet.name }]}
              value={centralWarehouseOutlet.id}
              disabled
            />
          </div>
        </div>

        {/* Batch Number & Expiry Date */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
          <div>
            <label style={labelStyle}>
              Batch / Lot Number (Optional)
            </label>
            <input
              type="text"
              value={formData.batchNumber}
              onChange={(e) => setFormData(prev => ({ ...prev, batchNumber: e.target.value }))}
              placeholder="e.g. BAT-2026-004"
              disabled={isEdit}
              style={{
                ...controlStyle,
                backgroundColor: isEdit ? 'var(--bg-muted)' : 'var(--bg-surface)',
                color: isEdit ? 'var(--text-secondary)' : 'var(--text-primary)',
                cursor: isEdit ? 'not-allowed' : 'text'
              }}
            />
          </div>

          <div>
            <label style={labelStyle}>
              Expiry Date (Optional)
            </label>
            <input
              type="date"
              value={formData.expiryDate}
              onChange={(e) => { setFormData(prev => ({ ...prev, expiryDate: e.target.value })); setError(''); }}
              disabled={isEdit}
              style={{
                ...controlStyle,
                backgroundColor: isEdit ? 'var(--bg-muted)' : 'var(--bg-surface)',
                color: isEdit ? 'var(--text-secondary)' : 'var(--text-primary)',
                cursor: isEdit ? 'not-allowed' : 'text'
              }}
            />
          </div>
        </div>
      </form>
    </Modal>
  );
};

export default InventoryItemModal;
