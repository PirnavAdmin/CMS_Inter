import React, { useState, useMemo, useEffect } from 'react';
import { PlusCircle, RotateCcw, AlertCircle, RefreshCw } from 'lucide-react';
import { PageHeader } from '../../../../components/common/PageHeader';
import { Button } from '../../../../components/common/Button';
import { Pagination } from '../../../../components/common/Pagination';
import { ConfirmationModal } from '../../../../components/common/ConfirmationModal';
import { useMenuItems } from '../hooks/useMenuItems';
import { MenuFilters } from '../components/MenuFilters';
import { MenuTable } from '../components/MenuTable';
import { MenuModal } from '../components/MenuModal';
import { MenuItemDetailsModal } from '../components/MenuItemDetailsModal';
import { useCanteens } from '../../outlets/hooks/useCanteens';
import { useEffectivePermissions } from '@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js';
import { ACTIONS } from '@/modules/admin/AdminRolesPermissions/rolesPermissions.constants.js';

export const MenuListPage = () => {
  const { selectedOutlet: globalOutlet, setSelectedOutlet: setGlobalOutlet, myAssignedOutlet, canteens = [], error: outletsError } = useCanteens();
  const assignedOutletId = myAssignedOutlet?.outletId ?? myAssignedOutlet?.id ?? null;
  const staffMode = Boolean(assignedOutletId);
  const isRestrictedToAssignedOutlet = staffMode;
  const effectiveStaffOutlet = assignedOutletId ? String(assignedOutletId) : 'ALL';
  const authorizedOutlets = useMemo(() => (
    assignedOutletId && myAssignedOutlet ? [myAssignedOutlet] : canteens
  ), [assignedOutletId, myAssignedOutlet, canteens]);
  const authorizedOutletIdSet = useMemo(() => (
    new Set(assignedOutletId ? [String(assignedOutletId)] : [])
  ), [assignedOutletId]);
  const permissionFlags = useMemo(() => ({ canCreate: true, canEdit: true }), []);
  const effectiveDefaultOutlet = assignedOutletId ? String(assignedOutletId) : (globalOutlet || 'ALL');

  const {
    menuItems,
    loading,
    error: menuError,
    fetchMenuItems: refreshMenu,
    createMenuItem,
    updateMenuItem,
    toggleStatus,
    togglePublish,
    deleteItem,
    resetDailyCapacity,
    restockMenuItem
  } = useMenuItems(effectiveDefaultOutlet);

  // Filters state (syncs with assigned outlet for Chef/Staff or global navbar outlet for Admin)
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedFoodType, setSelectedFoodType] = useState('ALL');
  const [selectedOutlet, setSelectedOutlet] = useState(effectiveDefaultOutlet);
  const [selectedStatus, setSelectedStatus] = useState('ALL');

  useEffect(() => {
    setSelectedOutlet(assignedOutletId ? String(assignedOutletId) : (globalOutlet || 'ALL'));
  }, [globalOutlet, assignedOutletId]);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  // Modals & action loading state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [viewingItem, setViewingItem] = useState(null);
  const [itemToToggle, setItemToToggle] = useState(null);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [itemToRestock, setItemToRestock] = useState(null);
  const [restockPortions, setRestockPortions] = useState('10');
  const [restockError, setRestockError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Filtered menu items
  const filteredItems = useMemo(() => {
    return menuItems.filter(item => {
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const matchesName = item.name?.toLowerCase().includes(q);
        const matchesCode = item.code?.toLowerCase().includes(q);
        const matchesDesc = item.description?.toLowerCase().includes(q);
        if (!matchesName && !matchesCode && !matchesDesc) return false;
      }
      if (selectedCategory !== 'ALL' && item.category !== selectedCategory) return false;
      if (selectedFoodType !== 'ALL') {
        if (selectedFoodType === 'Others') {
          if (['Veg', 'Non-veg', 'Egg'].includes(item.foodType)) return false;
        } else if (item.foodType !== selectedFoodType) {
          return false;
        }
      }
      if (staffMode && authorizedOutletIdSet.size > 0) {
        const itemOid = String(item.outletId ?? item.canteenId ?? '');
        if (!authorizedOutletIdSet.has(itemOid)) return false;
      }
      if (selectedOutlet !== 'ALL' && String(item.outletId ?? item.canteenId ?? '') !== String(selectedOutlet)) return false;
      if (selectedStatus !== 'ALL' && item.status !== selectedStatus) return false;
      return true;
    });
  }, [menuItems, searchTerm, selectedCategory, selectedFoodType, selectedOutlet, selectedStatus, staffMode, authorizedOutletIdSet]);

  // Paginated items
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, currentPage, pageSize]);

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedCategory('ALL');
    setSelectedFoodType('ALL');
    setSelectedOutlet(assignedOutletId ? String(assignedOutletId) : 'ALL');
    setSelectedStatus('ALL');
    setCurrentPage(1);
  };

  const handleOutletFilterChange = (val) => {
    if (staffMode && isRestrictedToAssignedOutlet) return;
    if (staffMode && val !== 'ALL' && authorizedOutletIdSet.size > 0 && !authorizedOutletIdSet.has(String(val))) {
      return;
    }
    setSelectedOutlet(val);
    setGlobalOutlet(val);
    setCurrentPage(1);
  };

  const handleOpenCreate = () => {
    setEditingItem(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (formData) => {
    try {
      setSubmitting(true);
      if (editingItem) {
        const targetId = editingItem.id ?? editingItem.menuItemId;
        await updateMenuItem(targetId, formData);
      } else {
        await createMenuItem(formData);
      }
      setIsModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!itemToToggle) return;
    try {
      setSubmitting(true);
      await toggleStatus(itemToToggle.id);
      setItemToToggle(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    try {
      setSubmitting(true);
      await deleteItem(itemToDelete.id);
      setItemToDelete(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenRestock = (item) => {
    setItemToRestock(item);
    setRestockPortions('10');
    setRestockError('');
  };

  const handleConfirmRestock = async (e) => {
    e.preventDefault();
    if (!itemToRestock) return;
    const qty = Number(restockPortions);
    if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
      setRestockError('Please enter a valid whole number of portions (1 – 10000).');
      return;
    }
    try {
      setSubmitting(true);
      setRestockError('');
      await restockMenuItem(itemToRestock.id ?? itemToRestock.menuItemId, qty);
      setItemToRestock(null);
    } catch (err) {
      setRestockError(err.message || 'Failed to restock item.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Menu Item Management"
        description="Configure institutional meal offerings, dietary classifications, preparation schedules, daily capacities, and publication states."
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {permissionFlags.canEdit && (
              <Button
                variant="secondary"
                icon={RotateCcw}
                onClick={() => resetDailyCapacity(true)}
                title="Reset all menu items to their full daily capacity"
              >
                Reset Daily Capacity
              </Button>
            )}
            {permissionFlags.canCreate && (
              <Button
                variant="primary"
                icon={PlusCircle}
                onClick={handleOpenCreate}
              >
                Add Menu Item
              </Button>
            )}
          </div>
        }
      />

      {(menuError || (staffMode && outletsError)) && (
        <div
          role="alert"
          style={{
            marginBottom: '16px',
            padding: '12px 16px',
            borderRadius: 'var(--border-radius-md)',
            backgroundColor: 'var(--color-danger-bg)',
            border: '1px solid var(--color-danger-border)',
            color: 'var(--color-danger-text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px'
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 500 }}>
            <AlertCircle size={16} />
            <span>{menuError || outletsError}</span>
          </span>
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={refreshMenu}>
            Retry
          </Button>
        </div>
      )}

      {/* Filter Toolbar */}
      <MenuFilters
        searchTerm={searchTerm}
        onSearchChange={(v) => { setSearchTerm(v); setCurrentPage(1); }}
        selectedCategory={selectedCategory}
        onCategoryChange={(v) => { setSelectedCategory(v); setCurrentPage(1); }}
        selectedFoodType={selectedFoodType}
        onFoodTypeChange={(v) => { setSelectedFoodType(v); setCurrentPage(1); }}
        selectedOutlet={selectedOutlet}
        onOutletChange={(v) => {
          if (assignedOutletId) return;
          setSelectedOutlet(v);
          setGlobalOutlet(v);
          setCurrentPage(1);
        }}
        lockedOutletId={assignedOutletId ? String(assignedOutletId) : null}
        selectedStatus={selectedStatus}
        onStatusChange={(v) => { setSelectedStatus(v); setCurrentPage(1); }}
        onReset={handleResetFilters}
        staffMode={staffMode}
        authorizedOutlets={staffMode ? authorizedOutlets : undefined}
        isOutletLocked={staffMode && isRestrictedToAssignedOutlet}
      />

      {/* Menu Table */}
      <MenuTable
        items={paginatedItems}
        loading={loading}
        onView={(item) => setViewingItem(item)}
        onEdit={handleOpenEdit}
        onToggleStatus={(item) => setItemToToggle(item)}
        onTogglePublish={(item) => togglePublish(item.id)}
        onDelete={(item) => setItemToDelete(item)}
        onRestock={handleOpenRestock}
        footer={
          <Pagination
            currentPage={currentPage}
            totalItems={filteredItems.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(sz) => { setPageSize(sz); setCurrentPage(1); }}
            pageSizeOptions={[5, 10, 20]}
          />
        }
      />

      {/* Create/Edit Modal */}
      <MenuModal
        isOpen={isModalOpen}
        onClose={() => !submitting && setIsModalOpen(false)}
        onSubmit={handleFormSubmit}
        initialData={editingItem}
        loading={submitting}
        title={editingItem ? 'Edit Menu Item' : 'Create New Menu Item'}
        selectedOutlet={selectedOutlet !== 'ALL' ? selectedOutlet : effectiveStaffOutlet}
        staffMode={staffMode}
        authorizedOutlets={staffMode ? authorizedOutlets : undefined}
        isOutletLocked={staffMode && isRestrictedToAssignedOutlet}
      />

      {/* Item Details View Modal */}
      <MenuItemDetailsModal
        isOpen={Boolean(viewingItem)}
        onClose={() => setViewingItem(null)}
        item={viewingItem}
      />

      {/* Status Toggle Modal */}
      {itemToToggle && (
        <ConfirmationModal
          isOpen={Boolean(itemToToggle)}
          onClose={() => !submitting && setItemToToggle(null)}
          onConfirm={handleConfirmToggle}
          loading={submitting}
          title={itemToToggle.status === 'Active' ? 'Deactivate Menu Item' : 'Activate Menu Item'}
          variant={itemToToggle.status === 'Active' ? 'warning' : 'primary'}
          message={`Are you sure you want to ${itemToToggle.status === 'Active' ? 'deactivate' : 'activate'} "${itemToToggle.name}" (${itemToToggle.code})? ${itemToToggle.status === 'Active' ? 'It will be hidden from instant ordering.' : 'It will become available for order ordering.'}`}
          confirmText={itemToToggle.status === 'Active' ? 'Deactivate' : 'Activate'}
        />
      )}

      {/* Delete Item Modal */}
      {itemToDelete && (
        <ConfirmationModal
          isOpen={Boolean(itemToDelete)}
          onClose={() => !submitting && setItemToDelete(null)}
          onConfirm={handleConfirmDelete}
          loading={submitting}
          title="Delete Menu Item"
          variant="danger"
          message={`Are you sure you want to delete "${itemToDelete.name}" (${itemToDelete.code})? If this item has existing historical orders, the institutional policy will prevent hard deletion and recommend deactivation instead.`}
          confirmText="Delete Item"
        />
      )}

      {/* Restock (Today Only) Modal */}
      {itemToRestock && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '16px'
          }}
        >
          <form
            onSubmit={handleConfirmRestock}
            style={{
              width: '100%',
              maxWidth: '420px',
              backgroundColor: 'var(--modal-bg, #ffffff)',
              color: 'var(--text-primary)',
              borderRadius: '12px',
              border: '1px solid var(--border-color)',
              boxShadow: 'var(--shadow-modal)',
              padding: '20px'
            }}
          >
            <h3 style={{ margin: '0 0 6px 0', fontSize: '16px', fontWeight: 700 }}>
              Restock for Today: {itemToRestock.name}
            </h3>
            <p style={{ margin: '0 0 14px 0', fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              Added portions apply for <strong>today only</strong>. Tomorrow morning, remaining stock automatically resets to the original daily capacity (<strong>{itemToRestock.dailyCapacity}</strong>).
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '14px', padding: '10px', borderRadius: '8px', backgroundColor: 'var(--bg-muted)' }}>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Remaining</div>
                <div style={{ fontSize: '15px', fontWeight: 700 }}>{itemToRestock.remainingCapacity ?? 0}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Today&apos;s Total</div>
                <div style={{ fontSize: '15px', fontWeight: 700 }}>
                  {(itemToRestock.effectiveDailyCapacity ?? ((itemToRestock.dailyCapacity || 0) + (itemToRestock.extraCapacityToday || 0))) + (Number(restockPortions) > 0 ? Number(restockPortions) : 0)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Tomorrow Reset</div>
                <div style={{ fontSize: '15px', fontWeight: 700 }}>{itemToRestock.dailyCapacity}</div>
              </div>
            </div>

            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Portions to Add Today *
            </label>
            <input
              type="number"
              min="1"
              max="10000"
              step="1"
              value={restockPortions}
              onChange={(e) => { setRestockPortions(e.target.value); setRestockError(''); }}
              style={{
                width: '100%',
                height: '38px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                fontSize: '14px',
                fontWeight: 700,
                backgroundColor: 'var(--bg-app)',
                color: 'var(--text-primary)'
              }}
              autoFocus
            />

            {restockError && (
              <div style={{ marginTop: '8px', fontSize: '12px', color: '#dc2626', fontWeight: 600 }}>
                {restockError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '18px' }}>
              <Button type="button" variant="secondary" disabled={submitting} onClick={() => setItemToRestock(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={submitting}>
                Add Portions Today
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default MenuListPage;
