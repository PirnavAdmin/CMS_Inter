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

export const MenuListPage = ({ staffMode = false } = {}) => {
  const {
    selectedOutlet: globalOutlet,
    setSelectedOutlet: setGlobalOutlet,
    authorizedOutlets,
    isRestrictedToAssignedOutlet,
    myAssignedOutlet,
    myAssignedOutletLoaded,
    loading: outletsLoading,
    error: outletsError
  } = useCanteens();

  const perms = useEffectivePermissions();

  const permissionFlags = useMemo(() => {
    if (!staffMode || perms.isSuperOrAdmin) {
      return { canCreate: true, canEdit: true, canDelete: true };
    }
    const list = Array.isArray(perms.permissions) ? perms.permissions : [];
    const hasMenuEntry = list.some(
      (p) => String(p?.moduleKey || p?.module || p?.key || '').toLowerCase() === 'canteen-menu'
    );
    const hasKitchenEntry = list.some(
      (p) => String(p?.moduleKey || p?.module || p?.key || '').toLowerCase() === 'canteen-kitchen'
    );
    if (!perms.hasFetched || (!hasMenuEntry && !hasKitchenEntry && list.length === 0)) {
      return { canCreate: true, canEdit: true, canDelete: false };
    }
    if (hasMenuEntry) {
      return {
        canCreate: Boolean(perms.can('canteen-menu', ACTIONS.CREATE)),
        canEdit: Boolean(perms.can('canteen-menu', ACTIONS.EDIT)),
        canDelete: Boolean(perms.can('canteen-menu', ACTIONS.DELETE))
      };
    }
    return {
      canCreate: Boolean(perms.can('canteen-kitchen', ACTIONS.CREATE)),
      canEdit: Boolean(perms.can('canteen-kitchen', ACTIONS.EDIT)),
      canDelete: Boolean(perms.can('canteen-kitchen', ACTIONS.DELETE))
    };
  }, [staffMode, perms]);

  const authorizedOutletIdSet = useMemo(() => {
    const ids = new Set();
    if (Array.isArray(authorizedOutlets)) {
      authorizedOutlets.forEach((o) => {
        const oid = String(o?.outletId ?? o?.id ?? '').trim();
        if (oid && oid !== 'ALL') ids.add(oid);
      });
    }
    return ids;
  }, [authorizedOutlets]);

  const effectiveStaffOutlet = useMemo(() => {
    if (!staffMode) return globalOutlet || 'ALL';
    if (
      globalOutlet &&
      globalOutlet !== 'ALL' &&
      (authorizedOutletIdSet.size === 0 || authorizedOutletIdSet.has(String(globalOutlet)))
    ) {
      return String(globalOutlet);
    }
    const assignedId = String(myAssignedOutlet?.outletId ?? myAssignedOutlet?.id ?? '').trim();
    if (assignedId && assignedId !== '0') return assignedId;
    if (Array.isArray(authorizedOutlets) && authorizedOutlets.length > 0) {
      return String(authorizedOutlets[0].outletId ?? authorizedOutlets[0].id);
    }
    return 'ALL';
  }, [staffMode, globalOutlet, authorizedOutletIdSet, myAssignedOutlet, authorizedOutlets]);

  const shouldSkipInitialFetch = Boolean(
    staffMode && outletsLoading && !myAssignedOutletLoaded && effectiveStaffOutlet === 'ALL'
  );

  const {
    menuItems,
    loading,
    error: menuError,
    createMenuItem,
    updateMenuItem,
    toggleStatus,
    togglePublish,
    deleteItem,
    resetDailyCapacity,
    refreshMenu
  } = useMenuItems(effectiveStaffOutlet, { skip: shouldSkipInitialFetch });

  // Filters state (syncs with global navbar outlet)
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedFoodType, setSelectedFoodType] = useState('ALL');
  const [selectedOutlet, setSelectedOutlet] = useState(effectiveStaffOutlet);
  const [selectedStatus, setSelectedStatus] = useState('ALL');

  useEffect(() => {
    setSelectedOutlet(effectiveStaffOutlet);
    setCurrentPage(1);
  }, [effectiveStaffOutlet]);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  // Modals & action loading state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [viewingItem, setViewingItem] = useState(null);
  const [itemToToggle, setItemToToggle] = useState(null);
  const [itemToDelete, setItemToDelete] = useState(null);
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
    setSelectedOutlet(staffMode ? effectiveStaffOutlet : 'ALL');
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
        onOutletChange={handleOutletFilterChange}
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
        canEdit={permissionFlags.canEdit}
        canDelete={permissionFlags.canDelete}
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
    </div>
  );
};

export default MenuListPage;
