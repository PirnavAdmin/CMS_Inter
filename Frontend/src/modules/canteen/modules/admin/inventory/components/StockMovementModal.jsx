import React, { useState, useEffect, useMemo } from 'react';
import { Button } from '../../../../components/common/Button';
import { Modal } from '../../../../components/modals/Modal';
import { SearchableSelect } from './SearchableSelect';
import { useAuth } from '../../../../app/providers/AuthProvider';

const MOVEMENT_TYPE_OPTIONS = [
  { value: 'Stock Out', label: 'Stock Out (- Kitchen Issue)' },
  { value: 'Wastage', label: 'Wastage (- Spoilage / Expired)' },
  { value: 'Adjustment', label: 'Adjustment (Physical Audit Variance)' }
];

export const StockMovementModal = ({
  isOpen,
  onClose,
  item,
  defaultType = 'Stock Out',
  loading = false,
  onRecordMovement,
  outlets = [],
  selectedScope = 'CENTRAL',
  purchaseOrders = []
}) => {
  const [movementType, setMovementType] = useState(defaultType);
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [toOutletId, setToOutletId] = useState('');
  const { user } = useAuth();
  const performedBy = `${user?.fullName || user?.name || user?.email || 'Canteen Administrator'}${user?.role ? ` (${user.role})` : ''}`;
  const [error, setError] = useState('');

  // Normalized list of all outlets including Central Warehouse
  const allOutletOptions = useMemo(() => {
    const list = (outlets || []).map((o) => ({
      value: String(o.outletId || o.id),
      label: o.name || `Outlet #${o.outletId || o.id}`,
      isWarehouse: Boolean(
        o.isCentralWarehouse ||
        String(o.code || '').toUpperCase() === 'WH-01' ||
        String(o.name || '').toLowerCase().includes('warehouse') ||
        Number(o.outletId || o.id) === 4
      )
    }));

    if (!list.some((o) => o.isWarehouse)) {
      list.unshift({
        value: '4',
        label: 'Central Warehouse (Admin Master Store)',
        isWarehouse: true
      });
    }
    return list;
  }, [outlets]);

  // Determine the selected "From" outlet based on current scope / item
  const fromOutlet = useMemo(() => {
    const scopeStr = String(selectedScope || '');
    const isCentralScope =
      scopeStr === 'CENTRAL' ||
      scopeStr === 'ALL' ||
      scopeStr === '4' ||
      scopeStr === 'WH-01';

    if (isCentralScope) {
      return (
        allOutletOptions.find((o) => o.isWarehouse) || {
          value: '4',
          label: 'Central Warehouse (Admin Master Store)',
          isWarehouse: true
        }
      );
    }

    const matchedByScope = allOutletOptions.find((o) => o.value === scopeStr);
    if (matchedByScope) return matchedByScope;

    if (item?.outletId) {
      const matchedByItem = allOutletOptions.find((o) => o.value === String(item.outletId));
      if (matchedByItem) return matchedByItem;
      return {
        value: String(item.outletId),
        label: item.outletName || `Outlet #${item.outletId}`,
        isWarehouse: Number(item.outletId) === 4
      };
    }

    return allOutletOptions[0] || { value: '4', label: 'Central Warehouse (Admin Master Store)', isWarehouse: true };
  }, [allOutletOptions, selectedScope, item]);

  // "To" outlets exclude the currently selected "From" outlet
  const toOutletOptions = useMemo(() => {
    return allOutletOptions.filter((o) => {
      if (o.value === fromOutlet.value) return false;
      if (fromOutlet.isWarehouse && o.isWarehouse) return false;
      return true;
    });
  }, [allOutletOptions, fromOutlet]);

  // Auto-resolved PO number for Log Wastage
  const autoPONumber = useMemo(() => {
    if (!item) return '';
    if (item.poNumber) return String(item.poNumber);

    const itemNameLower = String(item.ingredientName || item.name || '').trim().toLowerCase();
    if (itemNameLower && Array.isArray(purchaseOrders) && purchaseOrders.length > 0) {
      const matchedPO = purchaseOrders.find((po) =>
        Array.isArray(po.items) &&
        po.items.some((poIt) => String(poIt.ingredientName || poIt.name || '').trim().toLowerCase() === itemNameLower)
      );
      if (matchedPO?.poNumber) return String(matchedPO.poNumber);
    }

    if (item.batchNumber && String(item.batchNumber).toUpperCase().startsWith('PO-')) {
      return String(item.batchNumber);
    }
    return '';
  }, [item, purchaseOrders]);

  useEffect(() => {
    if (item && isOpen) {
      setMovementType(defaultType);
      setQuantity('');
      setReason('');
      setReference(defaultType === 'Wastage' ? autoPONumber : '');
      setBatchNumber(item.batchNumber || '');
      setExpiryDate(item.expiryDate ? String(item.expiryDate).split('T')[0] : '');
      setToOutletId('');
      setError('');
    }
  }, [item, defaultType, isOpen, autoPONumber]);

  useEffect(() => {
    if (movementType === 'Wastage') {
      setReference(autoPONumber);
    }
  }, [movementType, autoPONumber]);

  if (!isOpen || !item) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const qty = Number(quantity);
    if (!quantity || !Number.isFinite(qty) || qty === 0) {
      setError('Please provide a valid non-zero quantity.');
      return;
    }
    if ((movementType === 'Stock Out' || movementType === 'Wastage') && qty <= 0) {
      setError('Quantity must be greater than 0.');
      return;
    }
    if (movementType === 'Stock Out' && toOutletOptions.length > 0 && !toOutletId) {
      setError('Please select a destination outlet.');
      return;
    }
    if (!reason.trim()) {
      setError('An audit reason is required for traceable institutional inventory changes.');
      return;
    }

    const selectedToOutlet = toOutletOptions.find((o) => o.value === String(toOutletId));

    await onRecordMovement({
      ingredientId: item.id,
      movementType,
      quantity: movementType === 'Stock Out' || movementType === 'Wastage' ? -Math.abs(qty) : qty,
      reason: reason.trim(),
      reference: movementType === 'Wastage' ? autoPONumber : reference.trim(),
      batchNumber: batchNumber.trim(),
      expiryDate: expiryDate || null,
      fromOutletId: Number(fromOutlet.value) || undefined,
      fromOutletName: fromOutlet.label,
      toOutletId: movementType === 'Stock Out' && selectedToOutlet ? Number(selectedToOutlet.value) : undefined,
      toOutletName: movementType === 'Stock Out' && selectedToOutlet ? selectedToOutlet.label : undefined,
      performedBy
    });
    onClose();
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
      title="Log Stock Movement"
      subtitle={`Ingredient: ${item.ingredientName}${item.itemCode ? ` (${item.itemCode})` : ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button" disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="stock-movement-modal-form" loading={loading}>
            Log Movement to Ledger
          </Button>
        </>
      }
    >
      <form
        id="stock-movement-modal-form"
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
      >
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          padding: '8px 12px',
          backgroundColor: 'var(--bg-app)',
          borderRadius: 'var(--border-radius-md)',
          fontSize: '12px',
          border: '1px solid var(--border-color)'
        }}>
          <span>Current Available Stock:</span>
          <strong style={{ color: 'var(--color-primary)' }}>{item.availableQuantity} {item.unit}</strong>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
          <div>
            <label style={labelStyle}>
              Movement Type <span style={{ color: 'var(--color-danger)' }}>*</span>
            </label>
            <SearchableSelect
              options={MOVEMENT_TYPE_OPTIONS}
              value={movementType}
              onChange={(val) => { setMovementType(val); setError(''); }}
              searchPlaceholder="Search movement type..."
            />
          </div>

          <div>
            <label style={labelStyle}>
              Quantity ({item.unit}) <span style={{ color: 'var(--color-danger)' }}>*</span>
            </label>
            <input
              type="number"
              step="any"
              min={movementType === 'Adjustment' ? undefined : '0.01'}
              value={quantity}
              onChange={(e) => { setQuantity(e.target.value); setError(''); }}
              placeholder="e.g. 10"
              style={controlStyle}
            />
          </div>
        </div>

        {movementType === 'Stock Out' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
            <div>
              <label style={labelStyle}>
                From Outlet
              </label>
              <SearchableSelect
                options={[fromOutlet]}
                value={fromOutlet.value}
                disabled
              />
            </div>

            <div>
              <label style={labelStyle}>
                To Outlet <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <SearchableSelect
                options={toOutletOptions}
                value={toOutletId}
                onChange={(val) => { setToOutletId(val); setError(''); }}
                placeholder="Select destination outlet..."
                searchPlaceholder="Search outlet..."
                emptyText="No other outlets available"
              />
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
          <div>
            <label style={labelStyle}>
              Batch / Lot #
            </label>
            <input
              type="text"
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              placeholder="e.g. B-AML-882"
              style={controlStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>
              Expiry Date
            </label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              style={controlStyle}
            />
          </div>
        </div>

        <div>
          <label style={labelStyle}>
            {movementType === 'Wastage' ? 'PO Number (Auto-filled)' : 'Reference Document (PO / Requisition / Ticket #)'}
          </label>
          <input
            type="text"
            value={movementType === 'Wastage' ? autoPONumber : reference}
            onChange={(e) => {
              if (movementType !== 'Wastage') setReference(e.target.value);
            }}
            disabled={movementType === 'Wastage'}
            readOnly={movementType === 'Wastage'}
            placeholder={movementType === 'Wastage' ? 'No linked PO number found' : 'e.g. PO-2026-0881 or REQ-KIT-LUNCH'}
            style={{
              ...controlStyle,
              backgroundColor: movementType === 'Wastage' ? 'var(--bg-muted)' : 'var(--bg-surface)',
              color: movementType === 'Wastage' ? 'var(--text-secondary)' : 'var(--text-primary)',
              cursor: movementType === 'Wastage' ? 'not-allowed' : 'text'
            }}
          />
        </div>

        <div>
          <label style={labelStyle}>
            Movement Reason & Audit Justification <span style={{ color: 'var(--color-danger)' }}>*</span>
          </label>
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => { setReason(e.target.value); setError(''); }}
            placeholder="Explain the reason for this stock adjustment or kitchen issue..."
            style={{
              width: '100%',
              padding: '7px 10px',
              fontSize: '12.5px',
              border: `1px solid ${error ? 'var(--color-danger)' : 'var(--border-color)'}`,
              borderRadius: 'var(--border-radius-md, 6px)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              resize: 'vertical',
              boxSizing: 'border-box'
            }}
          />
          {error && <span style={{ fontSize: '11.5px', color: 'var(--color-danger)' }}>{error}</span>}
        </div>
      </form>
    </Modal>
  );
};

export default StockMovementModal;
