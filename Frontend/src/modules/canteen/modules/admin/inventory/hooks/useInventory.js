import { useState, useEffect, useCallback } from 'react';
import { inventoryService } from '../services/inventoryService';
import { useToast } from '../../../../app/providers/ToastProvider';
import { getAuthUser } from '@/modules/auth/authStorage.js';

export const useInventory = (selectedOutlet = 'ALL') => {
  const [items, setItems] = useState([]);
  const [centralItems, setCentralItems] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [kitchenRequests, setKitchenRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { success, error: toastError, info } = useToast();

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const isAll = !selectedOutlet || selectedOutlet === 'ALL';
      const isWarehouse = String(selectedOutlet) === 'CENTRAL' || String(selectedOutlet) === '4' || String(selectedOutlet) === 'WH-01';
      const outletParams = isWarehouse
        ? { storeType: 'CentralWarehouse' }
        : (!isAll && Number(selectedOutlet) > 0 ? { outletId: Number(selectedOutlet) } : {});
      
      // For stock requests:
      // When All Outlets or Warehouse is selected, query all campus kitchen requests.
      // In a specific kitchen outlet view (e.g. outlet 1 Main Canteen), query with that outletId.
      const requestParams = (isAll || isWarehouse) ? {} : outletParams;

      const [itms, ledg, pos, sups, reqs, cItems] = await Promise.all([
        inventoryService.getItems(outletParams),
        inventoryService.getLedger(outletParams),
        inventoryService.getPurchaseOrders((isAll || isWarehouse) ? {} : outletParams),
        inventoryService.getSuppliers(),
        inventoryService.getStockRequests(requestParams),
        inventoryService.getItems({ storeType: 'CentralWarehouse' }).catch(() => [])
      ]);

      const rawLedger = Array.isArray(ledg) ? ledg : [];
      const scopedLedger = isWarehouse
        ? rawLedger.filter(l => {
            const st = String(l.storeType || '').toLowerCase();
            const oName = String(l.outletName || '').toLowerCase();
            const oid = l.outletId ?? l.OutletId;
            if (st.includes('central') || st.includes('warehouse')) return true;
            if (oName.includes('warehouse') || oName.includes('central')) return true;
            if (oid !== undefined && oid !== null && Number(oid) === 4) return true;
            return false;
          })
        : (!isAll && Number(selectedOutlet) > 0
            ? rawLedger.filter(l => {
                const oid = l.outletId ?? l.OutletId;
                return oid !== undefined && oid !== null ? Number(oid) === Number(selectedOutlet) : true;
              })
            : rawLedger);

      const rawReqs = Array.isArray(reqs) ? reqs : (reqs?.data || reqs?.requests || []);
      const outletFilteredReqs = (isAll || isWarehouse)
        ? rawReqs
        : rawReqs.filter(r => {
            const oid = r.outletId ?? r.OutletId;
            return oid !== undefined && oid !== null ? Number(oid) === Number(selectedOutlet) : false;
          });

      // Filter kitchen requests: only show requests which are NOT accepted or issued (exclude issued, dispatched, approved, accepted, received, completed)
      const unissuedReqs = outletFilteredReqs.filter(r => {
        const s = String(r.status || 'Pending Review').toLowerCase();
        const isIssued = s.includes('issued') || s.includes('dispatch') || s.includes('approved') || s.includes('accept');
        const isReceived = s.includes('received') || s.includes('fulfilled') || s.includes('completed');
        return !isIssued && !isReceived;
      });

      setItems(Array.isArray(itms) ? itms : []);
      setCentralItems(Array.isArray(cItems) ? cItems : []);
      setLedger(scopedLedger);
      setPurchaseOrders(pos);
      setSuppliers(sups);
      setKitchenRequests(unissuedReqs);
    } catch (err) {
      console.error('Failed to load inventory data:', err);
      setError(err.message || 'Error loading inventory');
      toastError('Inventory Error', 'Unable to retrieve inventory data.');
    } finally {
      setLoading(false);
    }
  }, [selectedOutlet, toastError]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const handleSync = () => {
      loadAll();
    };
    window.addEventListener('cms:stock_request_created', handleSync);
    window.addEventListener('cms:stock_request_updated', handleSync);
    window.addEventListener('cms:inventory_updated', handleSync);
    window.addEventListener('campus-changed', handleSync);
    window.addEventListener('academic-year-changed', handleSync);
    window.addEventListener('cms-auth-login', handleSync);
    return () => {
      window.removeEventListener('cms:stock_request_created', handleSync);
      window.removeEventListener('cms:stock_request_updated', handleSync);
      window.removeEventListener('cms:inventory_updated', handleSync);
      window.removeEventListener('campus-changed', handleSync);
      window.removeEventListener('academic-year-changed', handleSync);
      window.removeEventListener('cms-auth-login', handleSync);
    };
  }, [loadAll]);

  const recordMovement = useCallback(async (movementData) => {
    try {
      const isWarehouse = String(selectedOutlet) === 'CENTRAL' || String(selectedOutlet) === '4' || String(selectedOutlet) === 'WH-01';
      const scopeParams = isWarehouse
        ? { storeType: 'CentralWarehouse' }
        : (selectedOutlet && selectedOutlet !== 'ALL' && Number(selectedOutlet) > 0 ? { outletId: Number(selectedOutlet) } : {});
      const res = await inventoryService.recordMovement({ ...movementData, scopeParams });
      const ingredient = items.find(i => Number(i.id) === Number(movementData.ingredientId)) || {};
      const isCentralItem = ingredient.storeType === 'CentralWarehouse' || Boolean(ingredient.warehouseId) || isWarehouse;

      const movementEntry = {
        id: res.movement?.id || `mov-${Date.now()}`,
        dateTime: res.movement?.dateTime || res.movement?.createdAt || new Date().toISOString(),
        ingredientName: res.movement?.ingredientName || ingredient.ingredientName || 'Raw Material',
        outletId: res.movement?.outletId ?? (isCentralItem ? null : (ingredient.outletId || (selectedOutlet !== 'ALL' && selectedOutlet !== 'CENTRAL' ? Number(selectedOutlet) : null))),
        warehouseId: res.movement?.warehouseId ?? (isCentralItem ? (ingredient.warehouseId || 1) : null),
        storeType: res.movement?.storeType || ingredient.storeType || (isCentralItem ? 'CentralWarehouse' : 'KitchenOutlet'),
        outletName: res.movement?.outletName || ingredient.outletName || (isCentralItem ? 'Central Warehouse (Admin Master Store)' : ''),
        movementType: movementData.movementType,
        quantity: Number(movementData.quantity),
        unit: res.movement?.unit || ingredient.unit || 'kg',
        batchNumber: movementData.batchNumber || res.movement?.batchNumber || ingredient.batchNumber || 'N/A',
        reference: movementData.reference || res.movement?.reference || 'N/A',
        reason: movementData.reason || res.movement?.reason || '',
        performedBy: movementData.performedBy || (() => { const u = getAuthUser(); return u?.fullName || u?.name || 'Canteen Manager'; })()
      };

      setItems(prev => prev.map(i => i.id === res.item.id ? res.item : i));
      setLedger(prev => [movementEntry, ...prev]);
      success('Stock Movement Logged', `Logged ${movementData.movementType} (${movementData.quantity} ${movementEntry.unit}) for ${movementEntry.ingredientName}.`);
      return res;
    } catch (err) {
      toastError('Movement Failed', err.message);
      throw err;
    }
  }, [items, selectedOutlet, success, toastError]);

  const createPO = useCallback(async (poData) => {
    try {
      const newPO = await inventoryService.createPurchaseOrder(poData);
      setPurchaseOrders(prev => [newPO, ...prev]);
      success('PO Submitted', `Purchase Order ${newPO.poNumber} created successfully.`);
      return newPO;
    } catch (err) {
      toastError('Creation Failed', err.message);
      throw err;
    }
  }, [success, toastError]);

  const updatePOStatus = useCallback(async (id, status) => {
    try {
      const updated = await inventoryService.updatePOStatus(id, status);
      setPurchaseOrders(prev => prev.map(p => p.id === id ? updated : p));

      // Step 5 -> Step 6: When marked Received, auto-reload stock and ledger so tabs reflect inward immediately!
      if (status === 'Received') {
        const outletParams = selectedOutlet && selectedOutlet !== 'ALL' && Number(selectedOutlet) > 0 ? { outletId: Number(selectedOutlet) } : {};
        const [updatedItems, updatedLedger] = await Promise.all([
          inventoryService.getItems(outletParams).catch(() => null),
          inventoryService.getLedger(outletParams).catch(() => null)
        ]);
        if (Array.isArray(updatedItems)) {
          setItems(updatedItems);
        }

        let freshLedger = Array.isArray(updatedLedger) ? updatedLedger : [];
        const poNum = updated.poNumber || `PO-${id}`;
        const hasPoInLedger = freshLedger.some(l => (l.reference || '').includes(poNum) || (l.reason || '').includes(poNum));
        if (!hasPoInLedger && updated.items) {
          const poItems = Array.isArray(updated.items) ? updated.items : [];
          const generatedEntries = poItems.map((item, idx) => ({
            id: `po-mov-${updated.id || id}-${idx}-${Date.now()}`,
            dateTime: new Date().toISOString(),
            ingredientName: item.ingredientName || item.name || 'Raw Material',
            outletId: updated.outletId || (selectedOutlet !== 'ALL' ? Number(selectedOutlet) : 1),
            outletName: updated.outletName || 'Main Canteen',
            movementType: 'Stock In',
            quantity: Math.abs(Number(item.qty || item.quantity || 1)),
            unit: item.unit || 'kg',
            batchNumber: item.batchNumber || `PO-${updated.id || id}-${Date.now().toString().slice(-4)}`,
            reference: poNum,
            reason: `Procurement arrival from ${updated.supplierName || 'Supplier'} (${poNum})`,
            performedBy: (() => { const u = getAuthUser(); return u?.fullName || u?.name || 'Canteen Manager'; })()
          }));
          freshLedger = [...generatedEntries, ...freshLedger];
        }
        if (freshLedger.length > 0) {
          setLedger(freshLedger);
        }
        success('Delivery Received', `Stock inward completed for PO ${updated.poNumber}. Stock & Movement Ledger updated!`);
      } else {
        info('PO Updated', `Purchase Order ${updated.poNumber} moved to ${status}.`);
      }

      return updated;
    } catch (err) {
      toastError('Status Failed', err.message);
      throw err;
    }
  }, [info, success, toastError, selectedOutlet]);

  const createSupplier = useCallback(async (supData) => {
    try {
      const newSup = await inventoryService.createSupplier(supData);
      setSuppliers(prev => [newSup, ...prev]);
      success('Supplier Registered', `Registered vendor "${newSup.name}".`);
      return newSup;
    } catch (err) {
      toastError('Registration Failed', err.message);
      throw err;
    }
  }, [success, toastError]);

  const updateSupplier = useCallback(async (id, updatedData) => {
    try {
      const updated = await inventoryService.updateSupplier(id, updatedData);
      setSuppliers(prev => prev.map(s => {
        const isMatch = s.id === id || String(s.id) === String(id);
        return isMatch ? { ...s, ...updated, status: updated?.status || updatedData?.status || s.status } : s;
      }));
      success('Supplier Updated', `Updated details for "${updated?.name || updatedData?.name || 'Supplier'}".`);
      return updated;
    } catch (err) {
      toastError('Update Failed', err.message || 'Failed to update supplier.');
      throw err;
    }
  }, [success, toastError]);

  const deleteSupplier = useCallback(async (id) => {
    try {
      const result = await inventoryService.deleteSupplier(id);
      if (result?.actionTaken === 'SOFT_DELETED') {
        setSuppliers(prev => prev.map(s => {
          const isMatch = s.id === id || String(s.id) === String(id);
          return isMatch ? { ...s, status: 'Inactive' } : s;
        }));
        info('Supplier Inactivated', result?.message || 'Supplier has linked purchase orders, so status was set to Inactive.');
      } else {
        setSuppliers(prev => prev.filter(s => !(s.id === id || String(s.id) === String(id))));
        success('Supplier Deleted', result?.message || 'Supplier deleted successfully.');
      }
      return result;
    } catch (err) {
      toastError('Delete Failed', err.message || 'Failed to delete supplier.');
      throw err;
    }
  }, [success, info, toastError]);

  const deactivateSupplier = useCallback(async (id) => {
    try {
      const current = suppliers.find(s => s.id === id || String(s.id) === String(id));
      const nextStatus = current?.status === 'Inactive' ? 'Active' : 'Inactive';
      const updated = await inventoryService.updateSupplierStatus(id, nextStatus);
      setSuppliers(prev => prev.map(s => {
        const isMatch = s.id === id || String(s.id) === String(id);
        return isMatch ? { ...s, ...updated, status: nextStatus } : s;
      }));
      info('Status Updated', `Supplier "${current?.name || current?.contactPerson || 'Supplier'}" marked as ${nextStatus}.`);
      return updated;
    } catch (err) {
      toastError('Status Update Failed', err.message || 'Failed to update supplier status.');
      throw err;
    }
  }, [suppliers, info, toastError]);

  const approveKitchenRequest = useCallback(async (request, issuedQty) => {
    try {
      const reqId = request?.requestId || request?.id;
      if (!reqId || !String(reqId).trim()) {
        toastError('Approval Failed', 'Stock requisition ID is missing or invalid. Please refresh the list.');
        return false;
      }

      const qty = Number(issuedQty);

      // 1. Dispatch the stock request on backend
      try {
        await inventoryService.dispatchStockRequest(reqId, {
          issuedQuantity: qty,
          adminNotes: 'Approved & Dispatched from Central Warehouse'
        });
      } catch (dispErr) {
        console.warn('Dispatch endpoint fallback to status update:', dispErr);
        await inventoryService.updateStockRequestStatus(reqId, 'Dispatched', 'Approved & Dispatched from Central Warehouse').catch(() => null);
      }

      // 2. Subtract the issued quantity from Central Warehouse raw material inventory
      const warehouseItems = centralItems && centralItems.length > 0 ? centralItems : items;
      const targetItem = (warehouseItems || []).find(i =>
        (request.ingredientId && String(i.id) === String(request.ingredientId)) ||
        ((request.itemName || request.ingredientName) && (i.ingredientName || '').trim().toLowerCase() === (request.itemName || request.ingredientName).trim().toLowerCase()) ||
        (request.itemCode && (i.itemCode || '').trim().toLowerCase() === request.itemCode.trim().toLowerCase())
      );

      if (targetItem) {
        try {
          // Record Stock Out movement from Central Warehouse
          await inventoryService.recordMovement({
            ingredientId: targetItem.id,
            movementType: 'Stock Out',
            quantity: qty,
            reference: `REQ-${reqId}`,
            reason: `Dispatched to ${request.outletName || (request.outletId === 1 ? 'Main Canteen' : `Outlet #${request.outletId}`)} Kitchen`,
            performedBy: 'Central Warehouse Admin'
          });

          // Deduct available quantity on the Central Warehouse item
          const currentQty = Number(targetItem.availableQuantity ?? targetItem.quantity ?? 0);
          const newQty = Math.max(0, currentQty - qty);
          await inventoryService.updateItem(targetItem.id, {
            availableQuantity: newQty
          }).catch(() => null);
        } catch (movErr) {
          console.warn('Auto stock deduction on dispatch error:', movErr);
        }
      }

      window.dispatchEvent(new CustomEvent('cms:stock_request_updated', { detail: { id: reqId, status: 'Dispatched' } }));
      window.dispatchEvent(new CustomEvent('cms:inventory_updated', { detail: { id: reqId } }));

      await loadAll();

      success('Stock Issued & Dispatched', `Successfully dispatched ${qty} ${request.unit || 'units'} of ${request.itemName || request.ingredientName} from Central Warehouse.`);
      return true;
    } catch (err) {
      console.error('Approval dispatch error:', err);
      toastError('Approval Failed', err.message || 'Failed to dispatch stock request.');
      throw err;
    }
  }, [centralItems, items, loadAll, success, toastError]);

  const markKitchenRequestReceived = useCallback(async (request) => {
    try {
      const reqId = request?.requestId || request?.id;
      if (!reqId || !String(reqId).trim()) {
        toastError('Update Failed', 'Stock requisition ID is missing or invalid.');
        return false;
      }

      const qty = Number(request.issuedQuantity || request.requestedQuantity || request.quantity || 1);

      // 1. Mark request as received on backend
      try {
        await inventoryService.markStockRequestReceived(reqId);
      } catch (recErr) {
        console.warn('Received endpoint fallback to status update:', recErr);
        await inventoryService.updateStockRequestStatus(reqId, 'Received').catch(() => null);
      }

      // 2. Inward / Add the received quantity to Kitchen Outlet inventory
      const targetItem = (items || []).find(i =>
        (request.ingredientId && String(i.id) === String(request.ingredientId)) ||
        ((request.itemName || request.ingredientName) && (i.ingredientName || '').trim().toLowerCase() === (request.itemName || request.ingredientName).trim().toLowerCase()) ||
        (request.itemCode && (i.itemCode || '').trim().toLowerCase() === request.itemCode.trim().toLowerCase())
      );

      if (targetItem) {
        try {
          // Record Stock In movement in Kitchen inventory
          await inventoryService.recordMovement({
            ingredientId: targetItem.id,
            movementType: 'Stock In',
            quantity: qty,
            reference: `REQ-${reqId}`,
            reason: 'Received from Central Warehouse',
            performedBy: 'Kitchen Staff'
          });

          // Add to available quantity on kitchen outlet item
          const currentQty = Number(targetItem.availableQuantity ?? targetItem.quantity ?? 0);
          await inventoryService.updateItem(targetItem.id, {
            availableQuantity: currentQty + qty
          }).catch(() => null);
        } catch (movErr) {
          console.warn('Auto stock inward on receive error:', movErr);
        }
      }

      window.dispatchEvent(new CustomEvent('cms:stock_request_updated', { detail: { id: reqId, status: 'Received' } }));
      window.dispatchEvent(new CustomEvent('cms:inventory_updated', { detail: { id: reqId } }));

      await loadAll();

      success('Stock Confirmed Received', `Kitchen request #${reqId} marked as Received into Kitchen Inventory.`);
      return true;
    } catch (err) {
      toastError('Update Failed', err.message || 'Failed to confirm stock receipt.');
      throw err;
    }
  }, [items, loadAll, success, toastError]);

  const createStockRequest = useCallback(async (requestData) => {
    try {
      const res = await inventoryService.createStockRequest(requestData);
      await loadAll();
      return res;
    } catch (err) {
      toastError('Requisition Failed', err.message || 'Failed to submit stock request.');
      throw err;
    }
  }, [loadAll, toastError]);

  const submitBatchStockRequests = useCallback(async (itemsList, commonData) => {
    try {
      setLoading(true);
      const results = [];
      for (const it of itemsList) {
        const payload = {
          outletId: Number(commonData.outletId),
          itemId: it.itemId || null,
          itemCode: it.itemCode || 'ING-REQ',
          itemName: (it.ingredientName || it.itemName || '').trim(),
          category: it.category || 'Groceries',
          requestedQuantity: Number(it.qty || it.requestedQuantity),
          unit: it.unit || 'kg',
          urgency: commonData.urgency || 'Normal',
          notes: commonData.notes || '',
          requiredByDate: commonData.requiredByDate || null,
          requestedBy: commonData.requestedBy || 'Kitchen Staff'
        };
        const res = await inventoryService.createStockRequest(payload);
        results.push(res);
      }
      success('Requisition Submitted', `Submitted ${itemsList.length} item requisition(s) to Central Warehouse.`);
      await loadAll();
      return results;
    } catch (err) {
      toastError('Requisition Error', err.message || 'Failed to submit requisition.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [loadAll, success, toastError]);

  const updateKitchenRequest = useCallback(async (request, newQty, additionalData = {}) => {
    try {
      const reqId = request?.requestId || request?.id;
      if (!reqId || !String(reqId).trim()) {
        toastError('Update Failed', 'Stock requisition ID is missing or invalid.');
        return false;
      }

      const payload = {
        ...request,
        requestedQuantity: Number(newQty),
        quantity: Number(newQty),
        notes: additionalData.notes !== undefined ? additionalData.notes : (request.notes || ''),
        requiredByDate: additionalData.requiredByDate || request.requiredByDate || null
      };

      await inventoryService.updateStockRequest(reqId, payload);
      window.dispatchEvent(new CustomEvent('cms:stock_request_updated', { detail: { id: reqId, request: payload } }));
      await loadAll();
      success('Requisition Updated', `Updated quantity for "${request.itemName || request.ingredientName}" to ${newQty} ${request.unit || 'units'}.`);
      return true;
    } catch (err) {
      console.error('Update kitchen request error:', err);
      toastError('Update Failed', err.message || 'Failed to update requisition.');
      throw err;
    }
  }, [loadAll, success, toastError]);

  const deleteKitchenRequest = useCallback(async (request) => {
    try {
      const reqId = request?.requestId || request?.id;
      if (!reqId || !String(reqId).trim()) {
        toastError('Deletion Failed', 'Stock requisition ID is missing or invalid.');
        return false;
      }

      await inventoryService.deleteStockRequest(reqId);
      window.dispatchEvent(new CustomEvent('cms:stock_request_updated', { detail: { id: reqId, deleted: true } }));
      await loadAll();
      success('Requisition Deleted', `Successfully deleted stock requisition #${reqId}.`);
      return true;
    } catch (err) {
      console.error('Delete kitchen request error:', err);
      toastError('Deletion Failed', err.message || 'Failed to delete requisition.');
      throw err;
    }
  }, [loadAll, success, toastError]);

  const rejectKitchenRequest = useCallback(async (request, reason) => {
    try {
      const reqId = request?.requestId || request?.id;
      if (!reqId || !String(reqId).trim()) {
        toastError('Rejection Failed', 'Stock requisition ID is missing or invalid.');
        return false;
      }

      await inventoryService.rejectStockRequest(reqId, reason);

      window.dispatchEvent(new CustomEvent('cms:stock_request_updated', {
        detail: { id: reqId, status: 'Rejected', rejectionReason: reason }
      }));
      window.dispatchEvent(new CustomEvent('cms:inventory_updated', { detail: { id: reqId } }));

      await loadAll();
      info('Requisition Rejected', `Stock requisition #${reqId} has been marked as Rejected.`);
      return true;
    } catch (err) {
      console.error('Reject kitchen request error:', err);
      toastError('Rejection Failed', err.message || 'Failed to reject requisition.');
      throw err;
    }
  }, [info, loadAll, toastError]);

  const createItem = useCallback(async (itemData) => {
    try {
      const newItem = await inventoryService.createItem(itemData);
      setItems(prev => [newItem, ...prev]);
      success('Material Registered', `Raw material '${newItem.ingredientName || itemData.ingredientName}' added to inventory.`);
      loadAll();
      return newItem;
    } catch (err) {
      toastError('Failed to Add Item', err.message);
      throw err;
    }
  }, [loadAll, success, toastError]);

  const updateItem = useCallback(async (id, itemData) => {
    try {
      const updated = await inventoryService.updateItem(id, itemData);
      setItems(prev => prev.map(i => i.id === id ? { ...i, ...updated } : i));
      success('Stock Updated', `Inventory item '${updated.ingredientName || itemData.ingredientName || 'Stock'}' updated successfully.`);
      loadAll();
      return updated;
    } catch (err) {
      toastError('Update Failed', err.message);
      throw err;
    }
  }, [loadAll, success, toastError]);

  const deleteItem = useCallback(async (id) => {
    try {
      await inventoryService.deleteItem(id);
      setItems(prev => prev.filter(i => i.id !== id));
      success('Item Removed', 'Inventory item removed successfully.');
      return true;
    } catch (err) {
      toastError('Delete Failed', err.message);
      throw err;
    }
  }, [success, toastError]);

  return {
    items,
    centralItems,
    ledger,
    purchaseOrders,
    suppliers,
    kitchenRequests,
    loading,
    error,
    createItem,
    updateItem,
    deleteItem,
    recordMovement,
    createPO,
    updatePOStatus,
    createSupplier,
    updateSupplier,
    deleteSupplier,
    deactivateSupplier,
    approveKitchenRequest,
    rejectKitchenRequest,
    markKitchenRequestReceived,
    updateKitchenRequest,
    deleteKitchenRequest,
    createStockRequest,
    submitBatchStockRequests,
    refreshInventory: loadAll
  };
};

export default useInventory;
