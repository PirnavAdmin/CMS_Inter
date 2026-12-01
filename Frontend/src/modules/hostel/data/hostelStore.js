import { useState, useEffect } from "react";

// In-memory store state (zero mock data, zero localStorage/sessionStorage persistence; live data comes from backend APIs)
const buildEmptyState = () => ({
  blocks: [],
  categories: [],
  rooms: [],
  wardens: [],
  allocations: [],
  outpasses: [],
  transfers: [],
  attendanceRecords: [],
  attendanceMap: {
    morning: {},
    night: {},
  },
  attendanceStudents: [],
});

let cache = buildEmptyState();
const listeners = new Set();

export const getHostelStore = () => cache;

export const saveHostelStore = (updater) => {
  const current = getHostelStore();
  const next = typeof updater === "function" ? updater(current) : updater;
  cache = next || buildEmptyState();

  listeners.forEach((fn) => {
    try {
      fn(cache);
    } catch (err) {
      console.error("Hostel store listener error:", err);
    }
  });

  return cache;
};

export const subscribeHostelStore = (listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useHostelStore() {
  const [state, setState] = useState(() => getHostelStore());

  useEffect(() => {
    const unsubscribe = subscribeHostelStore((next) => {
      setState({ ...next });
    });
    return () => {
      unsubscribe();
    };
  }, []);

  return [state, saveHostelStore];
}

export function computeHostelMetrics(store = getHostelStore()) {
  const blocks = store.blocks || [];
  const rooms = store.rooms || [];
  const allocations = store.allocations || [];
  const outpasses = store.outpasses || [];

  const totalHostels = blocks.length;
  const totalRooms = rooms.length;
  const totalBeds = rooms.reduce((acc, r) => acc + (Number(r.capacity) || 0), 0);
  const occupiedBeds = allocations.filter(
    (a) => String(a.status || "").toLowerCase() === "active" || String(a.status || "").toLowerCase() === "allocated"
  ).length;
  const vacantBeds = Math.max(0, totalBeds - occupiedBeds);
  const occupancyRate = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;
  const pendingOutpasses = outpasses.filter(
    (o) => o.status === "Pending" || o.status === "Pending Approval"
  ).length;

  return {
    totalHostels,
    totalRooms,
    totalBeds,
    occupiedBeds,
    vacantBeds,
    occupancyRate,
    pendingOutpasses,
  };
}

export function addHostelBlock(block) {
  return saveHostelStore((prev) => ({ ...prev, blocks: [block, ...(prev.blocks || [])] }));
}

export function updateHostelBlock(id, updatedFields) {
  return saveHostelStore((prev) => ({
    ...prev,
    blocks: (prev.blocks || []).map((b) => (b.id === id ? { ...b, ...updatedFields } : b)),
  }));
}

export function deleteHostelBlock(id) {
  return saveHostelStore((prev) => ({
    ...prev,
    blocks: (prev.blocks || []).filter((b) => b.id !== id),
  }));
}

export function addHostelCategory(cat) {
  return saveHostelStore((prev) => ({ ...prev, categories: [cat, ...(prev.categories || [])] }));
}

export function updateHostelCategory(id, updatedFields) {
  return saveHostelStore((prev) => ({
    ...prev,
    categories: (prev.categories || []).map((c) => (c.id === id ? { ...c, ...updatedFields } : c)),
  }));
}

export function deleteHostelCategory(id) {
  return saveHostelStore((prev) => ({
    ...prev,
    categories: (prev.categories || []).filter((c) => c.id !== id),
  }));
}

export function addHostelRoom(room) {
  return saveHostelStore((prev) => ({ ...prev, rooms: [room, ...(prev.rooms || [])] }));
}

export function updateHostelRoom(roomNo, blockOrFields, updatedFields) {
  const fields = typeof blockOrFields === "object" && !updatedFields ? blockOrFields : updatedFields || {};
  return saveHostelStore((prev) => ({
    ...prev,
    rooms: (prev.rooms || []).map((r) => (r.roomNo === roomNo ? { ...r, ...fields } : r)),
  }));
}

export function deleteHostelRoom(roomNo, block) {
  return saveHostelStore((prev) => ({
    ...prev,
    rooms: (prev.rooms || []).filter((r) => !(r.roomNo === roomNo && (!block || r.block === block))),
  }));
}

export function addHostelWarden(warden) {
  return saveHostelStore((prev) => ({ ...prev, wardens: [warden, ...(prev.wardens || [])] }));
}

export function updateHostelWarden(id, updatedFields) {
  return saveHostelStore((prev) => ({
    ...prev,
    wardens: (prev.wardens || []).map((w) => (w.id === id ? { ...w, ...updatedFields } : w)),
  }));
}

export function deleteHostelWarden(id) {
  return saveHostelStore((prev) => ({
    ...prev,
    wardens: (prev.wardens || []).filter((w) => w.id !== id),
  }));
}

export function addHostelAllocation(allocation) {
  return saveHostelStore((prev) => ({ ...prev, allocations: [allocation, ...(prev.allocations || [])] }));
}

export function updateHostelAllocation(id, updatedFields) {
  return saveHostelStore((prev) => ({
    ...prev,
    allocations: (prev.allocations || []).map((a) => (a.id === id ? { ...a, ...updatedFields } : a)),
  }));
}

export function vacateHostelAllocation(id) {
  return saveHostelStore((prev) => ({
    ...prev,
    allocations: (prev.allocations || []).map((a) => (a.id === id ? { ...a, status: "Vacated" } : a)),
  }));
}

export function addHostelOutpass(outpass) {
  return saveHostelStore((prev) => ({ ...prev, outpasses: [outpass, ...(prev.outpasses || [])] }));
}

export function updateHostelOutpassStatus(id, status) {
  return saveHostelStore((prev) => ({
    ...prev,
    outpasses: (prev.outpasses || []).map((o) => (o.id === id ? { ...o, status } : o)),
  }));
}

export function deleteHostelOutpass(id) {
  return saveHostelStore((prev) => ({
    ...prev,
    outpasses: (prev.outpasses || []).filter((o) => o.id !== id),
  }));
}

export function addHostelTransfer(transfer) {
  return saveHostelStore((prev) => ({ ...prev, transfers: [transfer, ...(prev.transfers || [])] }));
}

export function updateHostelTransferStatus(id, status) {
  return saveHostelStore((prev) => ({
    ...prev,
    transfers: (prev.transfers || []).map((t) => (t.id === id ? { ...t, status } : t)),
  }));
}

export function deleteHostelTransfer(id) {
  return saveHostelStore((prev) => ({
    ...prev,
    transfers: (prev.transfers || []).filter((t) => t.id !== id),
  }));
}

export function updateHostelAttendanceStatus() {
  return getHostelStore();
}

export function updateAllHostelAttendanceStatus() {
  return getHostelStore();
}

export function markAllHostelAttendance() {
  return getHostelStore();
}

export function resetHostelAttendance() {
  return getHostelStore();
}

export function saveHostelAttendanceLog() {
  return getHostelStore();
}
