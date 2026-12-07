import cmsApiClient from '@/api/apiClient.js';
import { apiClient } from './api/apiClient';
import { API_ENDPOINTS } from './api/apiEndpoints';

const unwrap = (res) => res?.data ?? res;

export const dispatchWalletUpdated = (detail = {}) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cms:wallet_updated', { detail }));
  }
};

export const walletService = {
  getMyWallet: async () => {
    const res = await apiClient.get(API_ENDPOINTS.WALLETS.ME);
    return unwrap(res);
  },

  getMyTransactions: async ({ type = 'ALL', category = 'ALL', search = '', page = 1, pageSize = 25 } = {}) => {
    const params = { page, pageSize };
    if (type && type !== 'ALL') params.type = type;
    if (category && category !== 'ALL') params.category = category;
    if (search && search.trim()) params.search = search.trim();
    const res = await apiClient.get(API_ENDPOINTS.WALLETS.MY_TRANSACTIONS, params);
    return unwrap(res);
  },

  getMyTopUpRequests: async () => {
    const res = await apiClient.get(API_ENDPOINTS.WALLETS.MY_TOPUPS);
    const data = unwrap(res);
    return Array.isArray(data) ? data : [];
  },

  submitTopUpRequest: async ({ amount, utrNumber, paymentMode = 'UPI', remarks = '', receiptFile }) => {
    const formData = new FormData();
    formData.append('amount', String(amount));
    formData.append('utrNumber', String(utrNumber || '').trim());
    formData.append('paymentMode', paymentMode);
    if (remarks && remarks.trim()) {
      formData.append('remarks', remarks.trim());
    }
    if (receiptFile) {
      formData.append('receiptFile', receiptFile);
    }

    const res = await apiClient.post(API_ENDPOINTS.WALLETS.MY_TOPUPS, formData);
    dispatchWalletUpdated({ action: 'TopUpSubmitted' });
    return unwrap(res);
  },

  searchTransferRecipients: async (query) => {
    if (!query || query.trim().length < 2) return [];
    const res = await apiClient.get(API_ENDPOINTS.WALLETS.TRANSFER_RECIPIENTS, { query: query.trim() });
    const data = unwrap(res);
    return Array.isArray(data) ? data : [];
  },

  transferBalance: async ({ recipientIdentifier, amount, note = '' }) => {
    const res = await apiClient.post(API_ENDPOINTS.WALLETS.TRANSFER, {
      recipientIdentifier: String(recipientIdentifier || '').trim(),
      amount: Number(amount),
      note: note ? note.trim() : undefined,
    });
    dispatchWalletUpdated({ action: 'TransferSent' });
    return unwrap(res);
  },

  // Admin / Canteen Admin / Cashier endpoints
  getAllWallets: async ({ search = '', userCategory = 'ALL' } = {}) => {
    const params = {};
    if (search && search.trim()) params.search = search.trim();
    if (userCategory && userCategory !== 'ALL') params.userCategory = userCategory;
    const res = await apiClient.get(API_ENDPOINTS.WALLETS.ALL, params);
    const data = unwrap(res);
    return Array.isArray(data) ? data : [];
  },

  getWalletTransactions: async (walletId, { type = 'ALL', category = 'ALL', page = 1, pageSize = 25 } = {}) => {
    const params = { page, pageSize };
    if (type && type !== 'ALL') params.type = type;
    if (category && category !== 'ALL') params.category = category;
    const res = await apiClient.get(API_ENDPOINTS.WALLETS.WALLET_TRANSACTIONS(walletId), params);
    return unwrap(res);
  },

  getTopUpRequests: async ({ status = 'ALL', search = '' } = {}) => {
    const params = {};
    if (status && status !== 'ALL') params.status = status;
    if (search && search.trim()) params.search = search.trim();
    const res = await apiClient.get(API_ENDPOINTS.WALLETS.TOPUPS, params);
    const data = unwrap(res);
    return Array.isArray(data) ? data : [];
  },

  fetchTopUpProofBlob: async (topUpRequestId, signal) => {
    const response = await cmsApiClient.get(`/api/v1${API_ENDPOINTS.WALLETS.TOPUP_PROOF(topUpRequestId)}`, {
      responseType: 'blob',
      signal,
      requireRealBackend: true,
    });
    return response?.data ?? response;
  },

  reviewTopUpRequest: async (topUpRequestId, { approve, reason = '' }) => {
    const res = await apiClient.post(API_ENDPOINTS.WALLETS.REVIEW_TOPUP(topUpRequestId), {
      approve: Boolean(approve),
      reason: reason ? reason.trim() : undefined,
    });
    dispatchWalletUpdated({ action: approve ? 'TopUpApproved' : 'TopUpRejected', topUpRequestId });
    return unwrap(res);
  },

  // Strictly Canteen Admin only
  adjustWalletBalance: async (walletId, { userId, adjustmentType, amount, reason }) => {
    const query = userId && Number(walletId) <= 0 ? `?userId=${Number(userId)}` : '';
    const res = await apiClient.post(`${API_ENDPOINTS.WALLETS.ADJUST(walletId)}${query}`, {
      adjustmentType,
      amount: Number(amount),
      reason: String(reason || '').trim(),
    });
    dispatchWalletUpdated({ action: 'BalanceAdjusted', walletId });
    return unwrap(res);
  },
};

export default walletService;
