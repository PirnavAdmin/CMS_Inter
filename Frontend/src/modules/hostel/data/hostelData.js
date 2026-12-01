// DB-backed Hostel Data exports (mock data removed; all records load from backend APIs)

export const hostelStats = [];

export const INITIAL_HOSTEL_STATS = {
  totalHostels: 0,
  totalRooms: 0,
  totalBeds: 0,
  occupiedBeds: 0,
  vacantBeds: 0,
  pendingOutpasses: 0,
};

export const hostelBlocks = [];
export const HOSTEL_BLOCKS = hostelBlocks;

export const recentAllocations = [];
export const INITIAL_BED_ALLOCATIONS = recentAllocations;

export const outpassRequests = [];
export const INITIAL_OUTPASS_REQUESTS = outpassRequests;

export const HOSTEL_ROOMS_DATA = [];

export * from "./hostelStore.js";
