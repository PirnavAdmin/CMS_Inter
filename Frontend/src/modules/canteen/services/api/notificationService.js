import { axiosInstance } from './apiClient';

const unwrapPayload = (response) => {
  if (response && typeof response === 'object' && 'data' in response && 'success' in response) {
    return response.data ?? response;
  }
  return response?.data ?? response;
};

/**
 * Service for Notification REST API endpoints
 */
export const notificationService = {
  /**
   * Fetch paginated notifications with optional filters
   */
  async getNotifications(params = {}) {
    const query = new URLSearchParams();
    if (params.page) query.append('page', params.page);
    if (params.pageSize) query.append('pageSize', params.pageSize);
    if (params.isRead !== undefined && params.isRead !== null && params.isRead !== '') {
      query.append('isRead', params.isRead);
    }
    if (params.category) query.append('category', params.category);
    if (params.type) query.append('type', params.type);

    const queryString = query.toString();
    const endpoint = `/notifications${queryString ? `?${queryString}` : ''}`;
    const response = await axiosInstance.get(endpoint);
    return unwrapPayload(response);
  },

  /**
   * Get unread count summary
   */
  async getUnreadCounts() {
    const response = await axiosInstance.get('/notifications/unread-count');
    return unwrapPayload(response) || { totalUnread: 0, orderUnread: 0, inventoryUnread: 0, systemUnread: 0 };
  },

  /**
   * Mark a single notification as read
   */
  async markAsRead(id) {
    const response = await axiosInstance.put(`/notifications/${id}/read`);
    return unwrapPayload(response);
  },

  /**
   * Mark all notifications as read for current user/role
   */
  async markAllAsRead() {
    const response = await axiosInstance.put('/notifications/read-all');
    return unwrapPayload(response);
  },

  /**
   * Dismiss / mark a single notification as read (backend uses PUT /notifications/{id}/read)
   */
  async deleteNotification(id) {
    const response = await axiosInstance.put(`/notifications/${id}/read`);
    return unwrapPayload(response);
  },

  /**
   * Clear/mark all notifications read for current user
   */
  async clearAll() {
    const response = await axiosInstance.put('/notifications/read-all');
    return unwrapPayload(response);
  }
};

export default notificationService;
