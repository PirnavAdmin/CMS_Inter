import React, { useState, useEffect, useMemo } from 'react';
import { X, PackageCheck, AlertTriangle } from 'lucide-react';
import { Button } from '../../../../components/common/Button';

export const ReceivePurchaseOrderModal = ({
  isOpen,
  onClose,
  purchaseOrder = null,
  loading = false,
  onConfirmReceive
}) => {
  const [rows, setRows] = useState([]);
  const [closeAsComplete, setCloseAsComplete] = useState(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen && purchaseOrder) {
      const items = Array.isArray(purchaseOrder.items) ? purchaseOrder.items : [];
      setRows(
        items.map((it) => {
          const orderedQty = Number(it.qty ?? it.quantity ?? 0);
          const alreadyReceived = Number(it.receivedQty ?? 0);
          const remainingQty = Math.max(0, Number((orderedQty - alreadyReceived).toFixed(3)));
          return {
            ingredientName: it.ingredientName || it.name || 'Item',
            unit: it.unit || 'kg',
            unitPrice: Number(it.unitPrice ?? it.price ?? 0),
            orderedQty,
            alreadyReceived,
            remainingQty,
            receivedQty: remainingQty > 0 ? String(remainingQty) : '0',
            isMissing: remainingQty <= 0,
            batchNumber: it.batchNumber || '',
            expiryDate: '' // Never default expiry date automatically
          };
        })
      );
      setCloseAsComplete(false);
      setNotes('');
      setError('');
    }
  }, [isOpen, purchaseOrder]);

  const summary = useMemo(() => {
    let totalReceiving = 0;
    let hasVariance = false;
    rows.forEach((r) => {
      const qtyNow = r.isMissing ? 0 : Math.max(0, Number(r.receivedQty) || 0);
      totalReceiving += qtyNow;
      if (r.alreadyReceived + qtyNow < r.orderedQty) {
        hasVariance = true;
      }
    });
    return { totalReceiving, hasVariance };
  }, [rows]);

  if (!isOpen || !purchaseOrder) return null;

  const updateRow = (index, patch) => {
    setRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (summary.totalReceiving <= 0 && !closeAsComplete) {
      setError('Enter at least one received quantity (> 0) or select "Close PO as Completed".');
      return;
    }

    for (const r of rows) {
      if (!r.isMissing && Number(r.receivedQty) < 0) {
        setError(`Received quantity for "${r.ingredientName}" cannot be negative.`);
        return;
      }
    }

    const payload = {
      items: rows.map((r) => ({
        ingredientName: r.ingredientName,
        receivedQty: r.isMissing ? 0 : Math.max(0, Number(r.receivedQty) || 0),
        unitPrice: r.unitPrice > 0 ? r.unitPrice : null,
        batchNumber: r.batchNumber.trim() || null,
        expiryDate: r.expiryDate ? new Date(r.expiryDate).toISOString() : null,
        isMissing: Boolean(r.isMissing)
      })),
      closeAsComplete: Boolean(closeAsComplete),
      notes: notes.trim() || null
    };

    try {
      await onConfirmReceive(purchaseOrder.id, payload);
      onClose();
    } catch (err) {
      setError(err?.message || 'Failed to receive purchase order.');
    }
  };

  const storeLabel = purchaseOrder.warehouseName
    || ((purchaseOrder.warehouseId || !purchaseOrder.outletId)
      ? 'Central Warehouse (Admin Master Store)'
      : (purchaseOrder.outletName || `Outlet #${purchaseOrder.outletId}`));

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.6)',
      backdropFilter: 'blur(3px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1500,
      padding: '16px'
    }}>
      <div style={{
        backgroundColor: 'var(--modal-bg, var(--bg-surface))',
        color: 'var(--text-primary)',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--border-radius-lg)',
        width: '100%',
        maxWidth: '820px',
        maxHeight: '90vh',
        overflowY: 'auto',
        boxShadow: 'var(--shadow-xl, 0 20px 25px -5px rgba(0, 0, 0, 0.2))'
      }}>
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: 'var(--bg-muted)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <PackageCheck size={20} style={{ color: 'var(--color-primary)' }} />
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                Review & Receive Delivery — {purchaseOrder.poNumber}
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-secondary)' }}>
                Supplier: <strong>{purchaseOrder.supplierName || 'Vendor'}</strong> • Target: <strong>{storeLabel}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              padding: '4px'
            }}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {error && (
            <div style={{
              padding: '10px 12px',
              borderRadius: '6px',
              backgroundColor: 'var(--color-danger-bg)',
              border: '1px solid var(--color-danger-border)',
              color: 'var(--color-danger-text)',
              fontSize: '12.5px',
              fontWeight: 500
            }}>
              {error}
            </div>
          )}

          <div style={{ overflowX: 'auto', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-muted)', textAlign: 'left', borderBottom: '1px solid var(--border-color)' }}>
                  <th style={{ padding: '10px 12px', fontWeight: 700 }}>Ingredient</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, textAlign: 'center' }}>Ordered</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, width: '115px' }}>Receiving Now</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, textAlign: 'center' }}>Missing</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, width: '130px' }}>Batch No.</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, width: '145px' }}>Expiry Date</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={`${row.ingredientName}-${idx}`} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <strong style={{ display: 'block', color: 'var(--text-primary)' }}>{row.ingredientName}</strong>
                      {row.alreadyReceived > 0 && (
                        <span style={{ fontSize: '11px', color: 'var(--color-success)' }}>
                          Already received: {row.alreadyReceived} {row.unit}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '10px 8px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                      {row.orderedQty} {row.unit}
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          disabled={row.isMissing || loading}
                          value={row.isMissing ? '0' : row.receivedQty}
                          onChange={(e) => updateRow(idx, { receivedQty: e.target.value })}
                          style={{
                            width: '74px',
                            padding: '6px 8px',
                            fontSize: '12.5px',
                            border: '1px solid var(--border-color)',
                            borderRadius: '6px',
                            backgroundColor: row.isMissing ? 'var(--bg-muted)' : 'var(--bg-app)',
                            color: 'var(--text-primary)'
                          }}
                        />
                        <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{row.unit}</span>
                      </div>
                    </td>
                    <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={row.isMissing}
                        disabled={loading}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateRow(idx, {
                            isMissing: checked,
                            receivedQty: checked ? '0' : String(row.remainingQty)
                          });
                        }}
                        title="Mark item as missing / not delivered"
                        style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                      />
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <input
                        type="text"
                        placeholder="Optional"
                        disabled={row.isMissing || loading}
                        value={row.batchNumber}
                        onChange={(e) => updateRow(idx, { batchNumber: e.target.value })}
                        style={{
                          width: '100%',
                          padding: '6px 8px',
                          fontSize: '12px',
                          border: '1px solid var(--border-color)',
                          borderRadius: '6px',
                          backgroundColor: 'var(--bg-app)',
                          color: 'var(--text-primary)'
                        }}
                      />
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <input
                        type="date"
                        disabled={row.isMissing || loading}
                        value={row.expiryDate}
                        onChange={(e) => updateRow(idx, { expiryDate: e.target.value })}
                        style={{
                          width: '100%',
                          padding: '6px 8px',
                          fontSize: '12px',
                          border: '1px solid var(--border-color)',
                          borderRadius: '6px',
                          backgroundColor: 'var(--bg-app)',
                          color: 'var(--text-primary)'
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {summary.hasVariance && (
            <div style={{
              padding: '12px 14px',
              borderRadius: '8px',
              backgroundColor: 'var(--color-warning-bg, #fffbeb)',
              border: '1px solid var(--color-warning-border, #fde68a)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              fontSize: '12.5px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, color: 'var(--color-warning-text, #92400e)' }}>
                <AlertTriangle size={16} />
                <span>Quantity variance detected (short delivery or missing items).</span>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12px' }}>
                <input
                  type="checkbox"
                  checked={closeAsComplete}
                  onChange={(e) => setCloseAsComplete(e.target.checked)}
                />
                <span>
                  Close PO as <strong>Completed (Received)</strong> — check this if no further delivery is expected for missing/short items. Otherwise PO stays <strong>Partially Received</strong>.
                </span>
              </label>
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
              Receiving Notes / Variance Remarks (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g., Supplier delivered 8kg out of 10kg; balance pending..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={loading}
              style={{
                width: '100%',
                padding: '8px 12px',
                fontSize: '12.5px',
                border: '1px solid var(--border-color)',
                borderRadius: '6px',
                backgroundColor: 'var(--bg-app)',
                color: 'var(--text-primary)',
                boxSizing: 'border-box'
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '6px' }}>
            <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" icon={PackageCheck} loading={loading}>
              Confirm & Add to Stock
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ReceivePurchaseOrderModal;
