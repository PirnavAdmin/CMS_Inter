import React, { useState } from 'react';
import { CheckCircle2, PackageCheck, XCircle, Loader2 } from 'lucide-react';
import { DataTable } from '../../../../components/tables/DataTable';
import { StatusBadge } from '../../../../components/common/StatusBadge';
import { formatCurrency, formatDate } from '../../../../utils/formatters';

export const PurchaseOrdersTable = ({
  orders = [],
  loading = false,
  actionLoadingId = null,
  onUpdateStatus,
  onOpenReceive,
  footer
}) => {
  const [expandedRows, setExpandedRows] = useState({});

  const toggleRowItems = (rowKey) => {
    setExpandedRows((prev) => ({
      ...prev,
      [rowKey]: !prev[rowKey]
    }));
  };

  const columns = [
    {
      key: 'poNumber',
      header: 'PO Number',
      align: 'center',
      render: (val) => (
        <code style={{
          backgroundColor: 'var(--bg-muted)',
          padding: '3px 7px',
          borderRadius: '4px',
          fontSize: '11.5px',
          fontWeight: 700,
          color: 'var(--color-primary)',
          whiteSpace: 'nowrap'
        }}>
          {val}
        </code>
      )
    },
    {
      key: 'supplierName',
      header: 'Supplier & Outlet',
      render: (val, row) => (
        <div>
          <strong
            title={val}
            style={{
              fontSize: '12.5px',
              color: 'var(--text-primary)',
              display: 'block',
              maxWidth: '160px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {val}
          </strong>
          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'block', marginTop: '2px' }}>
            {row.warehouseName || ((row.warehouseId || !row.outletId) ? 'Central Warehouse (Admin Master Store)' : (row.outletName || (row.outletId === 1 ? 'Main Canteen' : `Outlet #${row.outletId}`)))}
          </span>
        </div>
      )
    },
    {
      key: 'orderDate',
      header: 'Dates',
      render: (val, row) => (
        <div style={{ fontSize: '11px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
          <div>Ordered: {formatDate(val)}</div>
          <div>Expected: <strong>{formatDate(row.expectedDelivery)}</strong></div>
        </div>
      )
    },
    {
      key: 'items',
      header: 'Items List',
      render: (items, row) => {
        const list = Array.isArray(items) ? items : [];
        if (list.length === 0) {
          return <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>--</span>;
        }

        const rowKey = row.id || row.poNumber;
        const isExpanded = Boolean(expandedRows[rowKey]);
        const hasOverflow = list.length > 3;
        const displayedItems = isExpanded ? list : list.slice(0, 3);

        return (
          <div
            style={{
              fontSize: '11px',
              color: 'var(--text-secondary)',
              maxWidth: '240px',
              lineHeight: 1.45
            }}
          >
            {displayedItems.map((it, i) => {
              const name = it.ingredientName || it.name || 'Item';
              const qty = it.qty || it.quantity || 1;
              const recQty = it.receivedQty;
              const unit = it.unit || 'units';
              const price = it.unitPrice || it.price || 0;
              return (
                <div
                  key={i}
                  title={`${name}: ${qty} ${unit} @ ₹${price}${recQty != null ? ` (Received: ${recQty} ${unit})` : ''}`}
                  style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {name}: {recQty !== null && recQty !== undefined && Number(recQty) !== Number(qty)
                    ? `${recQty}/${qty}`
                    : qty} {unit} @ ₹{price}
                  {recQty !== null && recQty !== undefined && (
                    <span style={{ marginLeft: '4px', color: recQty >= qty ? 'var(--color-success)' : 'var(--color-warning-text, #b45309)', fontWeight: 600 }}>
                      (Rec: {recQty})
                    </span>
                  )}
                </div>
              );
            })}
            {hasOverflow && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleRowItems(rowKey);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  marginTop: '2px',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: 'var(--color-primary)',
                  cursor: 'pointer'
                }}
              >
                {isExpanded ? 'Show less' : `... (+${formattedItems.length - 3} more)`}
              </button>
            )}
          </div>
        );
      }
    },
    {
      key: 'totalAmount',
      header: 'Total Value',
      align: 'center',
      render: (val) => (
        <strong style={{ fontSize: '13px', color: 'var(--color-primary)', whiteSpace: 'nowrap' }}>
          {formatCurrency(val)}
        </strong>
      )
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      render: (val) => <StatusBadge status={val} size="sm" />
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'center',
      width: '88px',
      render: (_, row) => {
        const canApprove = row.status === 'Submitted';
        const canReceive = row.status === 'Approved' || row.status === 'Submitted' || row.status === 'Partially Received';
        const canCancel = row.status !== 'Received' && row.status !== 'Cancelled';

        if (!canApprove && !canReceive && !canCancel) {
          return (
            <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
              —
            </div>
          );
        }

        const isRowLoading = actionLoadingId === row.id;

        return (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
            {canApprove && (
              <button
                type="button"
                disabled={isRowLoading}
                onClick={() => onUpdateStatus(row.id, 'Approved')}
                style={{
                  background: 'none',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-sm)',
                  padding: '5px',
                  color: 'var(--color-accent)',
                  cursor: isRowLoading ? 'not-allowed' : 'pointer',
                  opacity: isRowLoading ? 0.7 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                title="Approve Purchase Order"
                aria-label="Approve Purchase Order"
              >
                {isRowLoading ? <Loader2 size={14} style={{ animation: 'spin 0.8s linear infinite' }} /> : <CheckCircle2 size={14} />}
              </button>
            )}

            {canReceive && (
              <button
                type="button"
                disabled={isRowLoading}
                onClick={() => (onOpenReceive ? onOpenReceive(row) : onUpdateStatus(row.id, 'Received'))}
                style={{
                  background: 'var(--color-success-bg)',
                  border: '1px solid var(--color-success-border)',
                  borderRadius: 'var(--border-radius-sm)',
                  padding: '5px',
                  color: 'var(--color-success-text)',
                  cursor: isRowLoading ? 'not-allowed' : 'pointer',
                  opacity: isRowLoading ? 0.7 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                title="Mark Delivery Received"
                aria-label="Mark Delivery Received"
              >
                {isRowLoading ? <Loader2 size={14} style={{ animation: 'spin 0.8s linear infinite' }} /> : <PackageCheck size={14} />}
              </button>
            )}

            {canCancel && (
              <button
                type="button"
                disabled={isRowLoading}
                onClick={() => onUpdateStatus(row.id, 'Cancelled')}
                style={{
                  background: 'none',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius-sm)',
                  padding: '5px',
                  color: 'var(--color-danger)',
                  cursor: isRowLoading ? 'not-allowed' : 'pointer',
                  opacity: isRowLoading ? 0.7 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
                title="Cancel Purchase Order"
                aria-label="Cancel Purchase Order"
              >
                <XCircle size={14} />
              </button>
            )}
          </div>
        );
      }
    }
  ];

  return (
    <DataTable
      columns={columns}
      data={orders}
      loading={loading}
      footer={footer}
    />
  );
};

export default PurchaseOrdersTable;
