import React, { useState } from 'react';
import {
  AlertTriangle,
  Clock,
  CheckCircle2,
  ShieldAlert,
  RefreshCw,
  AlertCircle,
  Trash2,
  Send
} from 'lucide-react';
import { useStaffInventory } from '../hooks/useStaffInventory';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/common/PageHeader';
import { Button } from '../../../components/common/Button';
import { StatCard } from '../../../components/common/StatCard';
import { DataTable } from '../../../components/tables/DataTable';
import { EmptyState } from '../../../components/common/EmptyState';
import { Modal } from '../../../components/modals/Modal';
import { StaffRequestStockModal } from '../components/StaffRequestStockModal';
import { formatDate } from '../../../utils/formatters';
import styles from '../styles/staff.module.css';

export const StaffExpiryTrackingPage = () => {
  const { success, error: toastError } = useToast();
  const {
    outletId,
    activeOutletName,
    kitchenStock = [],
    trackedExpiryItems = [],
    expiringItems = [],
    loading,
    error,
    inventoryRestricted,
    recordWaste,
    createRequest,
    refreshInventory
  } = useStaffInventory();
  const [selectedBatchForWaste, setSelectedBatchForWaste] = useState(null);
  const [wasteQty, setWasteQty] = useState('');
  const [disposalLoading, setDisposalLoading] = useState(false);
  const [expiryFilter, setExpiryFilter] = useState('ALL');
  const [reorderModal, setReorderModal] = useState({ isOpen: false, item: null });

  const expiredList = trackedExpiryItems.filter((i) => i.urgencyTag === 'expired');
  const todayList = trackedExpiryItems.filter((i) => i.urgencyTag === 'today');
  const criticalList = trackedExpiryItems.filter((i) => i.urgencyTag === 'critical');
  const soonList = trackedExpiryItems.filter((i) => i.urgencyTag === 'soon');

  const displayedItems = (() => {
    if (expiryFilter === 'URGENT') return expiringItems;
    if (expiryFilter === 'EXPIRED') return expiredList;
    if (expiryFilter === 'TODAY') return todayList;
    if (expiryFilter === 'CRITICAL') return criticalList;
    if (expiryFilter === 'SOON') return soonList;
    return trackedExpiryItems;
  })();

  const handleConfirmDisposal = async (e) => {
    e.preventDefault();
    if (!selectedBatchForWaste || !wasteQty || Number(wasteQty) <= 0) {
      toastError('Invalid Quantity', 'Please enter a valid positive quantity.');
      return;
    }
    try {
      setDisposalLoading(true);
      const targetId = selectedBatchForWaste.ingredientId || selectedBatchForWaste.id || selectedBatchForWaste.itemCode;
      const cleanBatchNo =
        selectedBatchForWaste.batchNumber && selectedBatchForWaste.batchNumber !== '—'
          ? selectedBatchForWaste.batchNumber
          : null;
      await recordWaste(
        targetId,
        Number(wasteQty),
        'Expired batch discarded',
        null,
        cleanBatchNo
      );
      success('Disposal Recorded', `Discarded ${wasteQty} ${selectedBatchForWaste.unit} of ${selectedBatchForWaste.ingredientName}.`);
      setSelectedBatchForWaste(null);
      setWasteQty('');
    } catch (err) {
      toastError('Disposal Failed', err.message || 'Error recording disposal.');
    } finally {
      setDisposalLoading(false);
    }
  };

  const columns = [
    {
      key: 'ingredientName',
      header: 'Ingredient',
      render: (val, item) => (
        <div>
          <strong style={{ color: 'var(--text-primary)', display: 'block' }}>{val}</strong>
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{item.itemCode}</span>
        </div>
      )
    },
    {
      key: 'batchNumber',
      header: 'Batch Number',
      render: (val) => (
        <code style={{
          display: 'inline-block',
          whiteSpace: 'nowrap',
          backgroundColor: 'var(--bg-muted)',
          padding: '2px 6px',
          borderRadius: '4px',
          fontSize: '11.5px',
          fontWeight: 600,
          color: 'var(--color-primary)'
        }}>
          {val || '—'}
        </code>
      )
    },
    {
      key: 'expiryDate',
      header: 'Expiry Date',
      render: (val, item) => (
        <span style={{ fontWeight: 600, whiteSpace: 'nowrap', color: item.urgencyTag === 'expired' ? 'var(--color-danger)' : 'var(--text-primary)' }}>
          {val ? formatDate(val) : '—'}
        </span>
      )
    },
    {
      key: 'urgencyTag',
      header: 'Time Status',
      render: (tag, item) => {
        const isExp = tag === 'expired';
        const isTod = tag === 'today';
        const isCrit = tag === 'critical' || tag === 'soon';
        return (
          <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            whiteSpace: 'nowrap',
            fontSize: '11px',
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: 'var(--border-radius-full)',
            backgroundColor: isExp
              ? 'var(--color-danger-bg)'
              : isTod || isCrit
                ? 'var(--color-warning-bg)'
                : 'var(--color-success-bg)',
            color: isExp
              ? 'var(--color-danger-text)'
              : isTod || isCrit
                ? 'var(--color-warning-text)'
                : 'var(--color-success-text)',
            border: `1px solid ${
              isExp
                ? 'var(--color-danger-border)'
                : isTod || isCrit
                  ? 'var(--color-warning-border)'
                  : 'var(--color-success-border)'
            }`
          }}>
            {isExp
              ? `Expired (${Math.abs(item.daysToExpiry)}d ago)`
              : isTod
                ? 'Expires Today'
                : isCrit
                  ? `Expires in ${item.daysToExpiry}d`
                  : `Valid (${item.daysToExpiry}d left)`}
          </span>
        );
      }
    },
    {
      key: 'availableQuantity',
      header: 'Remaining Qty',
      align: 'right',
      render: (val, item) => (
        <strong style={{ whiteSpace: 'nowrap' }}>{val} {item.unit}</strong>
      )
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (_, item) => (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <Button
            variant="danger"
            size="sm"
            icon={Trash2}
            title={`Discard ${item.ingredientName}`}
            aria-label={`Discard ${item.ingredientName}`}
            style={{ padding: '6px 9px' }}
            onClick={() => {
              setSelectedBatchForWaste(item);
              setWasteQty(String(item.availableQuantity));
            }}
          />
          <Button
            variant="primary"
            size="sm"
            icon={Send}
            title={`Reorder ${item.ingredientName}`}
            aria-label={`Reorder ${item.ingredientName}`}
            style={{ padding: '6px 9px' }}
            onClick={() => setReorderModal({ isOpen: true, item })}
          />
        </div>
      )
    }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <PageHeader
        title="Ingredient Expiry Tracking & Waste Prevention"
        description="Monitor batch expiration dates, prevent using compromised raw ingredients & log disposals."
        actions={
          <Button
            variant="secondary"
            icon={RefreshCw}
            loading={loading}
            onClick={() => refreshInventory()}
          >
            Refresh
          </Button>
        }
      />

      {inventoryRestricted && !error && (
        <div className={styles.infoBanner} role="status">
          <AlertCircle size={16} />
          <span>Expiry tracking data is restricted for your current role. Contact Canteen Admin to enable inventory access.</span>
        </div>
      )}

      {error && (
        <div className={styles.errorBanner} role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={refreshInventory}>
            Retry
          </Button>
        </div>
      )}

      {/* Summary Alert Cards matching Admin StatCard */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '12px'
      }}>
        <StatCard
          title="Expired Batches"
          value={expiredList.length}
          description="Must be discarded"
          icon={ShieldAlert}
          color="var(--color-danger)"
          bgColor="var(--color-danger-bg)"
          compact
        />
        <StatCard
          title="Expiring Today"
          value={todayList.length}
          description="Cook today or discard"
          icon={Clock}
          color="var(--color-warning)"
          bgColor="var(--color-warning-bg)"
          compact
        />
        <StatCard
          title="Critical (1-3 Days)"
          value={criticalList.length}
          description="Prioritize in cooking"
          icon={AlertTriangle}
          color="var(--color-warning)"
          bgColor="var(--color-warning-bg)"
          compact
        />
        <StatCard
          title="Upcoming (4-7 Days)"
          value={soonList.length}
          description="Track in next cycle"
          icon={CheckCircle2}
          color="var(--color-success)"
          bgColor="var(--color-success-bg)"
          compact
        />
      </div>

      {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {[
          { id: 'ALL', label: `All Tracked (${trackedExpiryItems.length})` },
          { id: 'URGENT', label: `Expiring <= 7 Days (${expiringItems.length})` },
          { id: 'EXPIRED', label: `Expired (${expiredList.length})` }
        ].map((tab) => {
          const isActive = expiryFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setExpiryFilter(tab.id)}
              style={{
                padding: '6px 14px',
                borderRadius: 'var(--border-radius-md)',
                border: '1px solid',
                borderColor: isActive ? 'var(--color-primary)' : 'var(--border-color)',
                backgroundColor: isActive ? 'var(--color-primary)' : 'var(--bg-surface)',
                color: isActive ? '#ffffff' : 'var(--text-secondary)',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Expiring Batches Table */}
      <DataTable
        columns={columns}
        data={displayedItems}
        loading={loading}
        emptyState={
          <EmptyState
            icon={CheckCircle2}
            title="No Tracked Expiry Batches"
            message={
              expiryFilter === 'ALL'
                ? 'No kitchen ingredients currently have an expiry date configured.'
                : 'No batches match the selected expiry timeframe.'
            }
          />
        }
      />

      {/* Disposal Confirmation Modal */}
      <Modal
        isOpen={Boolean(selectedBatchForWaste)}
        onClose={() => !disposalLoading && setSelectedBatchForWaste(null)}
        title={`Discard Batch: ${selectedBatchForWaste?.ingredientName || ''}`}
        subtitle={selectedBatchForWaste?.batchNumber ? `Batch #${selectedBatchForWaste.batchNumber}` : undefined}
        maxWidth="420px"
        respectNavbar
      >
        <form onSubmit={handleConfirmDisposal} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: 0 }}>
            Confirm quantity to discard and deduct from kitchen inventory.
          </p>

          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Discard Quantity ({selectedBatchForWaste?.unit || 'kg'})
            </label>
            <input
              type="number"
              min="0.1"
              step="any"
              required
              autoFocus
              value={wasteQty}
              onChange={(e) => setWasteQty(e.target.value)}
              className={styles.formInput}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '8px', borderTop: '1px solid var(--border-color)' }}>
            <Button variant="secondary" onClick={() => setSelectedBatchForWaste(null)} disabled={disposalLoading}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={disposalLoading}>
              Confirm Disposal
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reorder / Request Stock Modal */}
      <StaffRequestStockModal
        isOpen={reorderModal.isOpen}
        onClose={() => setReorderModal({ isOpen: false, item: null })}
        kitchenStock={kitchenStock}
        preselectedItem={reorderModal.item}
        outletId={outletId}
        outletName={activeOutletName}
        onCreateRequest={createRequest}
      />
    </div>
  );
};

export default StaffExpiryTrackingPage;
