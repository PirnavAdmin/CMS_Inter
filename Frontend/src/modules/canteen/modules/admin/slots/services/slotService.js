/**
 * Slot Management API Service
 * Pure live backend API integration with zero localStorage fallbacks.
 */

import { apiClient, API_ENDPOINTS } from '../../../../services/api';

export const slotService = {
  getAll: async (params = {}) => {
    const response = await apiClient.get(API_ENDPOINTS.SLOTS.BASE, params);
    return response?.data ?? response ?? [];
  },

  getById: async (id) => {
    const response = await apiClient.get(API_ENDPOINTS.SLOTS.BY_ID(id));
    return response?.data ?? response ?? null;
  },

  create: async (data) => {
    if (!data.startTime || !data.endTime || !data.maxCapacity) {
      throw new Error('Start time, end time, and maximum capacity are required.');
    }
    const max = Number(data.maxCapacity);
    if (max <= 0) {
      throw new Error('Maximum order capacity must be a positive number.');
    }
    const response = await apiClient.post(API_ENDPOINTS.SLOTS.BASE, data);
    return response?.data ?? response;
  },

  updateCapacity: async (id, newMaxCapacity) => {
    const max = Number(newMaxCapacity);
    if (isNaN(max) || max <= 0) {
      throw new Error('Capacity must be a valid positive integer.');
    }
    const response = await apiClient.patch(API_ENDPOINTS.SLOTS.UPDATE_CAPACITY(id), { maxCapacity: max });
    return response?.data ?? response;
  },

  togglePause: async (id) => {
    const response = await apiClient.patch(API_ENDPOINTS.SLOTS.TOGGLE_STATUS(id));
    return response?.data ?? response;
  }
};

export default slotService;
