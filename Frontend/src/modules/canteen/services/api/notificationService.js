import { axiosInstance } from './apiClient';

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
    return response.data?.data || response.data;
  },

  /**
   * Get unread count summary
   */
  async getUnreadCounts() {
    const response = await axiosInstance.get('/notifications/unread-count');
    return response.data?.data || response.data || { totalUnread: 0, orderUnread: 0, inventoryUnread: 0, systemUnread: 0 };
  },

  /**
   * Mark a single notification as read
   */
  async markAsRead(id) {
    const response = await axiosInstance.put(`/notifications/${id}/read`);
    return response.data?.data || response.data;
  },

  /**
   * Mark all notifications as read for current user/role
   */
  async markAllAsRead() {
    const response = await axiosInstance.put('/notifications/mark-all-read');
    return response.data?.data || response.data;
  },

  /**
   * Delete a single notification
   */
  async deleteNotification(id) {
    const response = await axiosInstance.delete(`/notifications/${id}`);
    return response.data?.data || response.data;
  },

  /**
   * Clear all notifications
   */
  async clearAll() {
    const response = await axiosInstance.delete('/notifications/clear-all');
    return response.data?.data || response.data;
  }
};

export default notificationService;
