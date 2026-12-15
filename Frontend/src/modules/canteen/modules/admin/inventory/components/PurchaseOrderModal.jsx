import React, { useState, useMemo, useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '../../../../components/common/Button';
import { Modal } from '../../../../components/modals/Modal';
import { SearchableSelect } from './SearchableSelect';
import { IngredientMultiSelectDropdown, DEFAULT_BASIC_INGREDIENTS } from './IngredientMultiSelectDropdown';

export const PurchaseOrderModal = ({ isOpen, onClose, suppliers = [], outlets = [], defaultOutletId = 'CENTRAL', loading = false, onCreatePO }) => {
  // Only show Active suppliers in the purchase order modal dropdown
  const activeSuppliers = useMemo(() => {
    return (suppliers || []).filter(s => (s.status || 'Active').toLowerCase() === 'active');
  }, [suppliers]);

  const [outletId, setOutletId] = useState(defaultOutletId || 'CENTRAL');
  const [supplierId, setSupplierId] = useState('');
  const [expectedDelivery, setExpectedDelivery] = useState('');
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');

  // Reset all modal fields when opened afresh
  useEffect(() => {
    if (isOpen) {
      if (defaultOutletId) setOutletId(defaultOutletId);
      if (activeSuppliers.length > 0) {
        setSupplierId(activeSuppliers[0].id);
      } else {
        setSupplierId('');
      }
      setExpectedDelivery('');
      setItems([]);
      setError('');
    }
  }, [isOpen, activeSuppliers, defaultOutletId]);

  useEffect(() => {
    // Reset items when switching supplier
    setItems([]);
    setError('');
  }, [supplierId]);

  const handleClose = () => {
    setExpectedDelivery('');
    setItems([]);
    setError('');
    onClose();
  };

  // Selected supplier details & ingredients provided by this active supplier
  const selectedSup = useMemo(() => {
    return activeSuppliers.find(s => String(s.id) === String(supplierId)) || activeSuppliers[0] || null;
  }, [activeSuppliers, supplierId]);

  const supplierIngredients = useMemo(() => {
    if (!selectedSup?.suppliedCategories) return [];
    const raw = Array.isArray(selectedSup.suppliedCategories)
      ? selectedSup.suppliedCategories
      : String(selectedSup.suppliedCategories).split(',');
    return raw.map(s => s.trim()).filter(Boolean);
  }, [selectedSup]);

  if (!isOpen) return null;

  const handleRemoveItem = (index) => {
    setItems(prev => prev.filter((_, i) => i !== index));
    setError('');
  };

  const handleItemChange = (index, field, val) => {
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: val };
    setItems(updated);
    setError('');
  };

  // Multi-select sync: selecting ingredients provided by the supplier adds/removes requisition rows
  const handleMultiSelectIngredients = (newSelected) => {
    const updated = [];
    newSelected.forEach(name => {
      const existing = items.find(it => it.ingredientName.trim().toLowerCase() === name.trim().toLowerCase());
      if (existing) {
        updated.push(existing);
      } else {
        const lower = name.toLowerCase();
        let defaultUnit = 'kg';
        if (lower.includes('milk') || lower.includes('oil') || lower.includes('beverage') || lower.includes('syrup')) {
          defaultUnit = 'liters';
        } else if (lower.includes('bun') || lower.includes('bread') || lower.includes('packet')) {
          defaultUnit = 'packets';
        } else if (lower.includes('egg') || lower.includes('box')) {
          defaultUnit = 'boxes';
        }

        updated.push({
          ingredientName: name,
          qty: '',
          unit: defaultUnit,
          unitPrice: '',
          mfgDate: '',
          expiryDate: ''
        });
      }
    });

    setItems(updated);
    setError('');
  };

  const getNextDateStr = (dateStr) => {
    if (!dateStr) return undefined;
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return undefined;
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!supplierId || !selectedSup) {
      setError('Please select an active supplier.');
      return;
    }
    if (!expectedDelivery) {
      setError('Please select an expected delivery date.');
      return;
    }
    if (items.length === 0) {
      setError('Please select at least one ingredient from the dropdown above.');
      return;
    }
    for (const it of items) {
      if (!it.ingredientName.trim()) {
        setError('All items must have a valid ingredient name.');
        return;
      }
      const qtyNum = Number(it.qty);
      if (!it.qty || !Number.isFinite(qtyNum) || qtyNum <= 0) {
        setError(`Quantity must be greater than 0 for "${it.ingredientName}".`);
        return;
      }
      const priceNum = Number(it.unitPrice);
      if (!it.unitPrice || !Number.isFinite(priceNum) || priceNum <= 0) {
        setError(`Unit price must be greater than 0 for "${it.ingredientName}".`);
        return;
      }
      if (it.mfgDate && it.expiryDate) {
        if (new Date(it.expiryDate) <= new Date(it.mfgDate)) {
          setError(`Expiry date must be greater than manufacturing date for "${it.ingredientName}".`);
          return;
        }
      }
    }

    const processedItems = items.map(it => ({
      ...it,
      qty: Number(it.qty),
      unitPrice: Number(it.unitPrice),
      total: Number(it.qty) * Number(it.unitPrice),
      mfgDate: it.mfgDate || null,
      expiryDate: it.expiryDate || null
    }));
    const totalAmount = processedItems.reduce((acc, curr) => acc + curr.total, 0);

    const isCentral = outletId === 'CENTRAL' || !outletId || Number(outletId) <= 0;
    await onCreatePO({
      outletId: isCentral ? null : Number(outletId),
      warehouseId: isCentral ? 1 : null,
      storeType: isCentral ? 'CentralWarehouse' : 'KitchenOutlet',
      supplierId,
      supplierName: selectedSup.name || 'Institutional Vendor',
      expectedDelivery,
      items: processedItems,
      totalAmount
    });
    handleClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      respectNavbar
      maxWidth="640px"
      title="Create Purchase Order"
      subtitle="Issue formal purchase requisition to registered campus kitchen suppliers."
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} type="button" disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="purchase-order-modal-form" loading={loading}>
            Submit Purchase Order
          </Button>
        </>
      }
    >
      <form
        id="purchase-order-modal-form"
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
              Supplier *
            </label>
            <SearchableSelect
              options={activeSuppliers.map(s => ({ value: String(s.id), label: s.name }))}
              value={String(supplierId || '')}
              onChange={(val) => setSupplierId(val)}
              placeholder={activeSuppliers.length === 0 ? 'No active suppliers available' : 'Select supplier...'}
              searchPlaceholder="Search supplier..."
              emptyText="No active suppliers found"
              disabled={activeSuppliers.length === 0}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
              Expected Delivery Date *
            </label>
            <input
              type="date"
              value={expectedDelivery}
              onChange={(e) => { setExpectedDelivery(e.target.value); setError(''); }}
              style={{
                width: '100%',
                height: '34px',
                padding: '0 10px',
                fontSize: '12.5px',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--border-radius-md)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                boxSizing: 'border-box'
              }}
            />
          </div>
        </div>

        <div>
          <div style={{ marginBottom: '6px' }}>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', display: 'block' }}>
              Required Ingredients / Requisition Items
            </label>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
              Multi-select from ingredients provided by <strong>{selectedSup?.name || 'Supplier'}</strong>:
            </span>
          </div>

          {/* Reference 3 styled multi-select dropdown for supplier provided ingredients (NO Others button here!) */}
          <div style={{ marginBottom: '10px' }}>
            <IngredientMultiSelectDropdown
              options={supplierIngredients}
              selected={items.map(it => it.ingredientName).filter(Boolean)}
              onChange={handleMultiSelectIngredients}
              allowCustom={false}
              placeholder={
                supplierIngredients.length > 0
                  ? `Select from ingredients provided by ${selectedSup?.name || 'supplier'}...`
                  : `No ingredients registered for ${selectedSup?.name || 'this supplier'}`
              }
            />
          </div>

          {/* Datalist for ingredient suggestions inside individual item rows */}
          <datalist id="supplier-ingredients-datalist">
            {supplierIngredients.map((ing, idx) => (
              <option key={idx} value={ing} />
            ))}
          </datalist>

          {items.length === 0 ? (
            <div style={{
              padding: '12px',
              textAlign: 'center',
              border: '1px dashed var(--border-color)',
              borderRadius: 'var(--border-radius-md)',
              color: 'var(--text-secondary)',
              fontSize: '12px',
              backgroundColor: 'var(--bg-app)'
            }}>
              No ingredients selected. Multi-select ingredients from the dropdown above to add them to this purchase order.
            </div>
          ) : (
            <div style={{ overflowX: 'auto', paddingBottom: '4px' }}>
              {/* Compact column headers for requisition items */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(130px, 2fr) 62px 72px 80px 120px 120px 28px',
                gap: '6px',
                marginBottom: '6px',
                padding: '0 4px',
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                minWidth: '610px'
              }}>
                <div>Item Name *</div>
                <div>Qty *</div>
                <div>Unit</div>
                <div>Price (₹) *</div>
                <div>Mfg Date</div>
                <div>Expiry Date</div>
                <div></div>
              </div>

              {items.map((it, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(130px, 2fr) 62px 72px 80px 120px 120px 28px',
                    gap: '6px',
                    marginBottom: '6px',
                    alignItems: 'center',
                    minWidth: '610px'
                  }}
                >
                  <input
                    type="text"
                    list="supplier-ingredients-datalist"
                    placeholder="Ingredient name"
                    value={it.ingredientName}
                    onChange={(e) => handleItemChange(idx, 'ingredientName', e.target.value)}
                    style={{ height: '32px', padding: '0 8px', fontSize: '12px', border: '1px solid var(--border-color)', borderRadius: '4px', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', width: '100%', boxSizing: 'border-box' }}
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    placeholder="Qty"
                    value={it.qty}
                    onChange={(e) => handleItemChange(idx, 'qty', e.target.value)}
                    style={{ height: '32px', padding: '0 6px', fontSize: '12px', border: '1px solid var(--border-color)', borderRadius: '4px', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', width: '100%', boxSizing: 'border-box' }}
                  />
                  <select
                    value={it.unit}
                    onChange={(e) => handleItemChange(idx, 'unit', e.target.value)}
                    style={{ height: '32px', padding: '0 4px', fontSize: '12px', border: '1px solid var(--border-color)', borderRadius: '4px', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', width: '100%', boxSizing: 'border-box' }}
                  >
                    <option value="kg">kg</option>
                    <option value="liters">liters</option>
                    <option value="packets">packets</option>
                    <option value="boxes">boxes</option>
                    <option value="pcs">pcs</option>
                  </select>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    placeholder="Price"
                    value={it.unitPrice}
                    onChange={(e) => handleItemChange(idx, 'unitPrice', e.target.value)}
                    style={{ height: '32px', padding: '0 6px', fontSize: '12px', border: '1px solid var(--border-color)', borderRadius: '4px', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', width: '100%', boxSizing: 'border-box' }}
                  />
                  <input
                    type="date"
                    title="Manufacturing Date (Optional)"
                    placeholder="Mfg date"
                    value={it.mfgDate || ''}
                    onChange={(e) => handleItemChange(idx, 'mfgDate', e.target.value)}
                    style={{ height: '32px', padding: '0 4px', fontSize: '11px', border: '1px solid var(--border-color)', borderRadius: '4px', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', width: '100%', boxSizing: 'border-box' }}
                  />
                  <input
                    type="date"
                    title="Expiry Date (Must be after Mfg Date)"
                    placeholder="Expiry date"
                    min={getNextDateStr(it.mfgDate)}
                    value={it.expiryDate || ''}
                    onChange={(e) => handleItemChange(idx, 'expiryDate', e.target.value)}
                    style={{ height: '32px', padding: '0 4px', fontSize: '11px', border: '1px solid var(--border-color)', borderRadius: '4px', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', width: '100%', boxSizing: 'border-box' }}
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(idx)}
                    title={`Delete ${it.ingredientName || 'item'}`}
                    style={{ background: 'none', border: 'none', color: 'var(--color-danger)', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {error && <div style={{ fontSize: '11.5px', color: 'var(--color-danger)' }}>{error}</div>}
      </form>
    </Modal>
  );
};

export default PurchaseOrderModal;
