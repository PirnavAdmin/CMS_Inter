/**
 * Reports & Analytics API Service
 * Pure live integration with .NET 8 Web API (Hostinger Cloud MySQL DB).
 * No mock data, no localStorage caching, no simulated fallbacks.
 */

import { apiClient, API_ENDPOINTS } from '../../../../services/api';

const sanitizeReportText = (value) => {
  if (typeof value !== 'string') return value;
  return value
    .replace(/â‚¹|â,¹|Ã¢â€šÂ¹/g, '\u20B9')
    .replace(/\(\s*â[^)]{0,6}\)/g, '(\u20B9)');
};

const normalizeReportPayload = (payload) => {
  if (!payload || typeof payload !== 'object') return payload;
  return {
    ...payload,
    title: sanitizeReportText(payload.title),
    columns: Array.isArray(payload.columns)
      ? payload.columns.map((col) => ({
          ...col,
          header: sanitizeReportText(col?.header)
        }))
      : payload.columns
  };
};

export const reportService = {
  getReportData: async (reportType = 'sales_summary', filters = {}) => {
    const isItemWise = reportType === 'item_wise' || reportType === 'items';
    const endpoint = isItemWise ? API_ENDPOINTS.REPORTS.ITEMS : API_ENDPOINTS.REPORTS.SALES;
    const params = {
      ...filters,
      reportType,
      outletId: filters.outlet && filters.outlet !== 'ALL' ? Number(filters.outlet) : undefined
    };
    const response = await apiClient.get(endpoint, params);
    return normalizeReportPayload(response?.data ?? response);
  },

  exportReport: async (reportType, format = 'csv', filters = {}) => {
    const params = {
      ...filters,
      reportType,
      format,
      outletId: filters.outlet && filters.outlet !== 'ALL' ? Number(filters.outlet) : undefined
    };
    delete params.outlet;
    const response = await apiClient.get(API_ENDPOINTS.REPORTS.EXPORT, params);
    return normalizeReportPayload(response?.data ?? response);
  }
};

export default reportService;
