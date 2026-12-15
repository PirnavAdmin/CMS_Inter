/**
 * Canteen API Client Adapter for CMS.
 * Delegates all HTTP requests through CMS central @/api/apiClient.js so
 * JWT bearer tokens, X-Campus-Id, X-College-Id, and 401 refresh handling work uniformly,
 * while unwrapping response.data to keep all Canteen services unchanged.
 */

import cmsApiClient, { getApiErrorMessage } from '@/api/apiClient.js';
import { syncServerTime } from '../../utils/formatters';

const normalizeCanteenUrl = (url = '') => {
  if (!url) return '/api/v1';
  if (/^https?:\/\//i.test(url) || url.startsWith('/api/')) {
    return url;
  }
  return url.startsWith('/') ? `/api/v1${url}` : `/api/v1/${url}`;
};

const formatError = (error) => {
  const status = error?.response?.status ?? error?.status ?? 500;
  const responseData = error?.response?.data;
  const parsedMessage = getApiErrorMessage(error);
  const isGenericAxiosHttpError = /^request failed with status code \d+$/i.test(String(parsedMessage || '').trim());

  let message;
  if (status === 401) {
    message = 'Session expired. Please log in again.';
  } else if (status === 403) {
    const serverMsg = responseData?.message || responseData?.Message || responseData?.detail || responseData?.Detail;
    message =
      serverMsg && !isGenericAxiosHttpError
        ? serverMsg
        : 'You do not have permission to perform this canteen action for this outlet.';
  } else if (status >= 500) {
    message = 'Something went wrong on the server. Please try again.';
  } else if (parsedMessage && !isGenericAxiosHttpError) {
    message = parsedMessage;
  } else {
    message = 'An unexpected error occurred.';
  }

  return {
    success: false,
    status,
    message,
    errors: responseData?.errors || [],
    raw: error,
  };
};

const wrapRequest = async (promise) => {
  try {
    const response = await promise;
    const payload = response?.data !== undefined ? response.data : response;
    const serverJsonTime =
      payload?.serverTime ??
      payload?.serverTimestamp ??
      payload?.currentTime ??
      payload?.data?.serverTime ??
      payload?.data?.serverTimestamp ??
      null;
    if (serverJsonTime) {
      syncServerTime(serverJsonTime, true);
    } else {
      const headerDate =
        typeof response?.headers?.get === 'function'
          ? response.headers.get('date')
          : (response?.headers?.date || response?.headers?.Date);
      if (headerDate) {
        syncServerTime(headerDate, false);
      }
    }
    return payload;
  } catch (error) {
    return Promise.reject(formatError(error));
  }
};

const prepareConfig = (data, config = {}) => {
  const isFormData =
    (typeof FormData !== 'undefined' && data instanceof FormData) ||
    (data && Object.prototype.toString.call(data) === '[object FormData]');

  const mergedConfig = {
    ...config,
    requireRealBackend: true,
    headers: { ...(config?.headers || {}) },
  };

  if (isFormData && mergedConfig.headers) {
    delete mergedConfig.headers['Content-Type'];
    delete mergedConfig.headers['content-type'];
  }

  return mergedConfig;
};

export const axiosInstance = {
  get: (url, config = {}) =>
    wrapRequest(cmsApiClient.get(normalizeCanteenUrl(url), { ...config, requireRealBackend: true })),
  post: (url, data = null, config = {}) =>
    wrapRequest(cmsApiClient.post(normalizeCanteenUrl(url), data, prepareConfig(data, config))),
  put: (url, data = null, config = {}) =>
    wrapRequest(cmsApiClient.put(normalizeCanteenUrl(url), data, prepareConfig(data, config))),
  patch: (url, data = null, config = {}) =>
    wrapRequest(cmsApiClient.patch(normalizeCanteenUrl(url), data, prepareConfig(data, config))),
  delete: (url, config = {}) =>
    wrapRequest(cmsApiClient.delete(normalizeCanteenUrl(url), { ...config, requireRealBackend: true })),
};

export const apiClient = {
  get: (url, params = null, config = {}) =>
    axiosInstance.get(url, { params, ...config }),
  post: (url, data = null, config = {}) =>
    axiosInstance.post(url, data, config),
  put: (url, data = null, config = {}) =>
    axiosInstance.put(url, data, config),
  patch: (url, data = null, config = {}) =>
    axiosInstance.patch(url, data, config),
  delete: (url, config = {}) =>
    axiosInstance.delete(url, config),
  instance: axiosInstance,
};

export default apiClient;
