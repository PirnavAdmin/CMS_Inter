import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Send, Trash2 } from 'lucide-react';
import { Modal } from '../../../components/modals/Modal';
import { Button } from '../../../components/common/Button';
import { IngredientMultiSelectDropdown } from '../../admin/inventory/components/IngredientMultiSelectDropdown';
import { staffInventoryService } from '../services/staffInventoryService';
import { useCanteensContext } from '../../../app/providers/CanteenProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import styles from '../styles/staff.module.css';

const UNIT_OPTIONS = [
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'g' },
  { value: 'litre', label: 'litre' },
  { value: 'ml', label: 'ml' },
  { value: 'pieces', label: 'pieces' },
  { value: 'packets', label: 'packets' },
  { value: 'boxes', label: 'boxes' },
  { value: 'bags', label: 'bags' },
  { value: 'cans', label: 'cans' }
];

const getDefaultNeededByDate = () => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow.toISOString().split('T')[0];
};

const normalizeUnitOption = (rawUnit) => {
  const u = String(rawUnit || 'kg').trim().toLowerCase();
  if (u === 'liters' || u === 'litres' || u === 'l' || u === 'ltr') return 'litre';
  if (u === 'grams' || u === 'gram' || u === 'gm') return 'g';
  if (u === 'pcs' || u === 'piece') return 'pieces';
  if (u === 'packet') return 'packets';
  if (u === 'box') return 'boxes';
  if (u === 'bag') return 'bags';
  if (u === 'can') return 'cans';
  return u || 'kg';
};

/**
 * Shared "Request Stock from Central Admin" modal for Canteen Staff pages.
 * Supports multi-selecting ingredients from Admin Central Warehouse Inventory just like Create Purchase Order.
 */
export const StaffRequestStockModal = ({
  isOpen,
  onClose,
  kitchenStock = [],
  preselectedItem = null,
  outletId,
  outletName = '',
  onCreateRequest
}) => {
  const { success, error: toastError } = useToast();
  const canteensContext = useCanteensContext();

  const warehouseOutletId = useMemo(() => {
    const list = Array.isArray(canteensContext?.canteens) ? canteensContext.canteens : [];
    const found = list.find(
      (o) =>
        o?.isCentralWarehouse ||
        String(o?.code || '').toUpperCase() === 'WH-01' ||
        String(o?.name || o?.outletName || '').toLowerCase().includes('warehouse') ||
        Number(o?.outletId ?? o?.id) === 4
    );
    return Number(found?.outletId ?? found?.id ?? 4) || 4;
  }, [canteensContext?.canteens]);

  const [centralItems, setCentralItems] = useState([]);
  const [loadingWarehouse, setLoadingWarehouse] = useState(false);
  const [warehouseError, setWarehouseError] = useState(null);

  const [selectedRows, setSelectedRows] = useState([]);
  const [priority, setPriority] = useState('Normal');
  const [neededBy, setNeededBy] = useState(getDefaultNeededByDate);
  const [reason, setReason] = useState('Kitchen stock replenishment.');
  const [submitting, setSubmitting] = useState(false);

  const fetchCentralWarehouse = useCallback(async () => {
    try {
      setLoadingWarehouse(true);
      setWarehouseError(null);
      const items = await staffInventoryService.getCentralWarehouseItems(warehouseOutletId, { skipErrorLog: true });
      setCentralItems(Array.isArray(items) ? items : []);
    } catch (err) {
      setWarehouseError(err?.message || 'Unable to load Central Warehouse items.');
    } finally {
      setLoadingWarehouse(false);
    }
  }, [warehouseOutletId]);

  const combinedMasterItems = useMemo(() => {
    const byName = new Map();
    [...(Array.isArray(centralItems) ? centralItems : []), ...(Array.isArray(kitchenStock) ? kitchenStock : [])].forEach((item) => {
      const name = String(item?.ingredientName || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!byName.has(key)) {
        byName.set(key, item);
      }
    });
    return Array.from(byName.values()).sort((a, b) =>
      String(a.ingredientName || '').localeCompare(String(b.ingredientName || ''))
    );
  }, [centralItems, kitchenStock]);

  const itemLookup = useMemo(() => {
    const map = new Map();
    combinedMasterItems.forEach((item) => {
      const key = String(item?.ingredientName || '').trim().toLowerCase();
      if (key) map.set(key, item);
    });
    return map;
  }, [combinedMasterItems]);

  const masterOptionNames = useMemo(
    () => combinedMasterItems.map((i) => i.ingredientName).filter(Boolean),
    [combinedMasterItems]
  );

  useEffect(() => {
    if (!isOpen) return;
    fetchCentralWarehouse();

    if (preselectedItem) {
      const matchedKitchen = kitchenStock.find(
        (i) =>
          (preselectedItem.ingredientId && String(i.id) === String(preselectedItem.ingredientId)) ||
          (preselectedItem.id && String(i.id) === String(preselectedItem.id)) ||
          (preselectedItem.ingredientName &&
            i.ingredientName?.trim().toLowerCase() === preselectedItem.ingredientName.trim().toLowerCase())
      );
      const source = matchedKitchen || preselectedItem;
      const qtyVal = Number(source.availableQuantity ?? preselectedItem.availableQuantity ?? 0);
      const reorderVal = Number(source.reorderLevel ?? preselectedItem.reorderLevel ?? 10);
      const isUrgentExpiry = ['expired', 'today', 'critical'].includes(preselectedItem.urgencyTag);
      const name = (preselectedItem.ingredientName || source.ingredientName || '').trim();

      setSelectedRows(
        name
          ? [
              {
                itemName: name,
                qty: String(preselectedItem.defaultQuantity ?? (reorderVal > 0 ? reorderVal : 10)),
                unit: normalizeUnitOption(preselectedItem.unit || source.unit || 'kg')
              }
            ]
          : []
      );
      setPriority(
        preselectedItem.defaultPriority ||
          (isUrgentExpiry || qtyVal <= reorderVal ? 'Urgent' : 'Normal')
      );
      setNeededBy(getDefaultNeededByDate());
      setReason(
        preselectedItem.defaultReason ||
          (preselectedItem.urgencyTag === 'expired'
            ? `Replacing expired batch (${preselectedItem.batchNumber || preselectedItem.ingredientName}).`
            : `Replenishing stock (${qtyVal} ${preselectedItem.unit || source.unit || 'kg'} remaining). Reorder required.`)
      );
    } else {
      setSelectedRows([]);
      setPriority('Normal');
      setNeededBy(getDefaultNeededByDate());
      setReason('Kitchen stock replenishment.');
    }
  }, [isOpen, preselectedItem, kitchenStock, fetchCentralWarehouse]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleSync = () => {
      fetchCentralWarehouse();
    };
    window.addEventListener('cms:inventory_updated', handleSync);
    return () => window.removeEventListener('cms:inventory_updated', handleSync);
  }, [isOpen, fetchCentralWarehouse]);

  const handleMultiSelectChange = (newSelectedNames) => {
    const updated = [];
    newSelectedNames.forEach((name) => {
      const trimmed = String(name || '').trim();
      if (!trimmed) return;
      const existing = selectedRows.find(
        (r) => r.itemName.trim().toLowerCase() === trimmed.toLowerCase()
      );
      if (existing) {
        updated.push(existing);
      } else {
        const master = itemLookup.get(trimmed.toLowerCase());
        const defaultQty = master && Number(master.reorderLevel) > 0 ? String(master.reorderLevel) : '10';
        updated.push({
          itemName: master?.ingredientName || trimmed,
          qty: defaultQty,
          unit: normalizeUnitOption(master?.unit || 'kg')
        });
      }
    });
    setSelectedRows(updated);
  };

  const handleRowChange = (index, field, val) => {
    setSelectedRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: val } : row))
    );
  };

  const handleRemoveRow = (index) => {
    setSelectedRows((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (selectedRows.length === 0) {
      toastError('Validation Error', 'Please select at least one ingredient to request.');
      return;
    }

    for (const row of selectedRows) {
      const q = Number(row.qty);
      if (!row.qty || !Number.isFinite(q) || q <= 0) {
        toastError('Validation Error', `Please enter a valid requested quantity (> 0) for "${row.itemName}".`);
        return;
      }
    }

    try {
      setSubmitting(true);
      const createdList = [];
      for (const row of selectedRows) {
        const matchedMaster = itemLookup.get(row.itemName.trim().toLowerCase()) || null;
        const created = await onCreateRequest({
          ingredientId: matchedMaster?.id || null,
          itemId: matchedMaster?.id || null,
          itemName: row.itemName.trim(),
          itemCode: matchedMaster?.itemCode || 'ING-REQ',
          category: matchedMaster?.category || 'General Kitchen Supplies',
          requestedQuantity: Number(row.qty),
          unit: row.unit || matchedMaster?.unit || 'kg',
          urgency: priority,
          requiredByDate: neededBy,
          notes: reason.trim(),
          outletId,
          outletName
        });
        createdList.push(created);
      }

      if (createdList.length === 1) {
        const reqRef = createdList[0]?.id ? `REQ-${createdList[0].id}` : 'Stock requisition';
        success(
          'Requisition Submitted',
          `${reqRef} for "${selectedRows[0].itemName}" submitted to Central Warehouse.`
        );
      } else {
        success(
          'Requisitions Submitted',
          `Submitted ${createdList.length} ingredient requests to Central Warehouse.`
        );
      }
      onClose();
    } catch (err) {
      toastError('Submission Failed', err.message || 'Failed to submit stock requisition.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title="Request Stock from Central Admin"
      subtitle={outletName ? `${outletName} • Requisition will be reviewed and dispatched by Admin` : undefined}
      maxWidth="600px"
      respectNavbar
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="staff-stock-request-form"
            variant="primary"
            icon={Send}
            loading={submitting}
            disabled={selectedRows.length === 0}
          >
            {selectedRows.length > 1
              ? `Submit ${selectedRows.length} Requests to Admin`
              : 'Submit Request to Admin'}
          </Button>
        </>
      }
    >
      <form id="staff-stock-request-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
            <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Required Ingredients / Requisition Items <span style={{ color: 'var(--color-danger)' }}>*</span>
            </label>
            {loadingWarehouse && (
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Syncing warehouse items...</span>
            )}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
            Multi-select from Central Warehouse inventory items:
          </div>

          {warehouseError && (
            <div className={styles.errorBanner} role="alert" style={{ marginBottom: '8px', fontSize: '12px' }}>
              <span>{warehouseError}</span>
            </div>
          )}

          <IngredientMultiSelectDropdown
            options={masterOptionNames}
            selected={selectedRows.map((r) => r.itemName)}
            onChange={handleMultiSelectChange}
            allowCustom={true}
            disabled={submitting}
            placeholder={
              loadingWarehouse && masterOptionNames.length === 0
                ? 'Loading Central Warehouse items...'
                : 'Search and select one or more ingredients...'
            }
          />
        </div>

        {selectedRows.length === 0 ? (
          <div style={{
            padding: '12px',
            textAlign: 'center',
            border: '1px dashed var(--border-color)',
            borderRadius: 'var(--border-radius-md)',
            color: 'var(--text-secondary)',
            fontSize: '12px',
            backgroundColor: 'var(--bg-app)'
          }}>
            No ingredients selected. Multi-select ingredients from the dropdown above to set quantities and submit.
          </div>
        ) : (
          <div style={{
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius-md)',
            padding: '10px 12px',
            backgroundColor: 'var(--bg-app)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(140px, 1.8fr) 88px 96px 28px',
              gap: '8px',
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase'
            }}>
              <div>Ingredient</div>
              <div>Qty *</div>
              <div>Unit *</div>
              <div></div>
            </div>

            {selectedRows.map((row, idx) => {
              const master = itemLookup.get(row.itemName.trim().toLowerCase());
              return (
                <div
                  key={`${row.itemName}-${idx}`}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(140px, 1.8fr) 88px 96px 28px',
                    gap: '8px',
                    alignItems: 'center'
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{
                      fontSize: '12.5px',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}>
                      {row.itemName}
                    </div>
                    {master && (
                      <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                        Warehouse: {master.availableQuantity} {master.unit} • {master.category}
                      </div>
                    )}
                  </div>

                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    required
                    placeholder="Qty"
                    value={row.qty}
                    onChange={(e) => handleRowChange(idx, 'qty', e.target.value)}
                    className={styles.formInput}
                    style={{ height: '32px', padding: '0 8px', fontSize: '12.5px' }}
                  />

                  <select
                    value={row.unit}
                    onChange={(e) => handleRowChange(idx, 'unit', e.target.value)}
                    className={styles.formInput}
                    style={{ height: '32px', padding: '0 6px', fontSize: '12.5px' }}
                  >
                    {UNIT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => handleRemoveRow(idx)}
                    title={`Remove ${row.itemName}`}
                    aria-label={`Remove ${row.itemName}`}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--color-danger)',
                      cursor: 'pointer',
                      padding: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Priority Level
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setPriority('Normal')}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 'var(--border-radius-md)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: priority === 'Normal' ? '1.5px solid var(--color-primary)' : '1px solid var(--border-color)',
                  backgroundColor: priority === 'Normal' ? 'var(--color-primary-light)' : 'var(--bg-app)',
                  color: priority === 'Normal' ? 'var(--color-primary)' : 'var(--text-secondary)'
                }}
              >
                Normal
              </button>
              <button
                type="button"
                onClick={() => setPriority('Urgent')}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 'var(--border-radius-md)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: priority === 'Urgent' ? '1.5px solid var(--color-danger)' : '1px solid var(--border-color)',
                  backgroundColor: priority === 'Urgent' ? 'var(--color-danger-bg)' : 'var(--bg-app)',
                  color: priority === 'Urgent' ? 'var(--color-danger-text)' : 'var(--text-secondary)'
                }}
              >
                Urgent
              </button>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Required Date
            </label>
            <input
              type="date"
              value={neededBy}
              onChange={(e) => setNeededBy(e.target.value)}
              min={new Date().toISOString().split('T')[0]}
              className={styles.formInput}
            />
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>
            Requisition Reason / Operational Notes
          </label>
          <textarea
            rows={3}
            placeholder="Provide details about expected usage or reason for request..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={styles.formTextarea}
          />
        </div>
      </form>
    </Modal>
  );
};

export default StaffRequestStockModal;
