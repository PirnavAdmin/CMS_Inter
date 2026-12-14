import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Wallet,
  Plus,
  Send,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Clock,
  XCircle,
  Copy,
  Check,
  Upload,
  FileImage,
  Eye,
  RefreshCw,
  Search,
  ArrowLeft,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../../../components/common/PageHeader';
import { Card } from '../../../../components/common/Card';
import { Button } from '../../../../components/common/Button';
import { Modal } from '../../../../components/modals/Modal';
import { DynamicQrCode } from '../../../../components/common/DynamicQrCode';
import { buildUpiIntentUri } from '../../../../utils/upiHelpers';
import { walletService } from '../../../../services/walletService';
import { paymentService } from '../../../../services/paymentService';
import { customerCanteenPath } from '../../../../utils/canteenPortalPaths';
import notificationHubService from '@/services/notificationHubService.js';

const CATEGORY_LABELS = {
  TOPUP: 'Wallet Top-Up',
  ORDER_PAYMENT: 'Canteen Order',
  ORDER_REFUND: 'Order Refund',
  ADMIN_ADJUSTMENT: 'Admin Adjustment',
  TRANSFER_IN: 'Transfer Received',
  TRANSFER_OUT: 'Transfer Sent',
};

const formatDateTime = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const CustomerWalletPage = () => {
  const navigate = useNavigate();
  const [wallet, setWallet] = useState(null);
  const [paymentConfig, setPaymentConfig] = useState({ campusWalletMaxBalance: 1000, walletMinTopUpAmount: 50, walletMaxTopUpAmount: 500 });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('transactions'); // 'transactions' | 'topups'

  // Ledger state
  const [txns, setTxns] = useState([]);
  const [txnTotal, setTxnTotal] = useState(0);
  const [txnType, setTxnType] = useState('ALL');
  const [txnCategory, setTxnCategory] = useState('ALL');
  const [txnSearch, setTxnSearch] = useState('');
  const [txnPage, setTxnPage] = useState(1);

  // Top-up requests history
  const [topUps, setTopUps] = useState([]);

  // Feedback banner
  const [banner, setBanner] = useState(null);

  // Add Money modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState('200');
  const [utrNumber, setUtrNumber] = useState('');
  const [topUpRemarks, setTopUpRemarks] = useState('');
  const [receiptFile, setReceiptFile] = useState(null);
  const [receiptPreview, setReceiptPreview] = useState(null);
  const [submittingTopUp, setSubmittingTopUp] = useState(false);
  const [topUpError, setTopUpError] = useState('');
  const [copiedVpa, setCopiedVpa] = useState(false);

  // Transfer modal
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [recipientQuery, setRecipientQuery] = useState('');
  const [recipientSuggestions, setRecipientSuggestions] = useState([]);
  const [selectedRecipient, setSelectedRecipient] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [transferError, setTransferError] = useState('');

  // Proof viewer modal
  const [proofModal, setProofModal] = useState(null);
  const proofUrlRef = useRef(null);

  const loadWalletOverview = useCallback(async () => {
    try {
      const [walletData, topUpData, paymentData] = await Promise.all([
        walletService.getMyWallet(),
        walletService.getMyTopUpRequests(),
        paymentService.getPublicConfig(),
      ]);
      setWallet(walletData);
      if (paymentData) setPaymentConfig(prev => ({ ...prev, ...paymentData }));
      setTopUps(Array.isArray(topUpData) ? topUpData : []);
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Failed to load wallet details.' });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTransactions = useCallback(async () => {
    try {
      const data = await walletService.getMyTransactions({
        type: txnType,
        category: txnCategory,
        search: txnSearch,
        page: txnPage,
        pageSize: 20,
      });
      setTxns(Array.isArray(data?.items) ? data.items : []);
      setTxnTotal(Number(data?.totalCount || 0));
    } catch {
      setTxns([]);
    }
  }, [txnType, txnCategory, txnSearch, txnPage]);

  useEffect(() => {
    loadWalletOverview();
  }, [loadWalletOverview]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  useEffect(() => {
    const refresh = () => {
      loadWalletOverview();
      loadTransactions();
    };
    const unsub = notificationHubService.subscribeCanteenWalletUpdates(refresh);
    window.addEventListener('cms:wallet_updated', refresh);
    window.addEventListener('campus-changed', refresh);
    window.addEventListener('academic-year-changed', refresh);
    window.addEventListener('cms-auth-login', refresh);
    return () => {
      unsub();
      window.removeEventListener('cms:wallet_updated', refresh);
      window.removeEventListener('campus-changed', refresh);
      window.removeEventListener('academic-year-changed', refresh);
      window.removeEventListener('cms-auth-login', refresh);
    };
  }, [loadWalletOverview, loadTransactions]);

  useEffect(() => () => {
    if (proofUrlRef.current) URL.revokeObjectURL(proofUrlRef.current);
  }, []);

  // Recipient lookup debounce
  useEffect(() => {
    if (!showTransferModal || recipientQuery.trim().length < 2) {
      setRecipientSuggestions([]);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const list = await walletService.searchTransferRecipients(recipientQuery.trim());
        setRecipientSuggestions(list);
      } catch {
        setRecipientSuggestions([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [recipientQuery, showTransferModal]);

  const numericTopUp = Number(topUpAmount || 0);
  const upiVpa = wallet?.upiVpa || 'canteen.apex@icici';
  const upiMerchant = wallet?.upiMerchantName || 'Campus Canteen';
  const upiIntentUri = buildUpiIntentUri({
    vpa: upiVpa,
    merchantName: upiMerchant,
    amount: numericTopUp > 0 ? numericTopUp : 100,
    note: `WALLET-TOPUP-${wallet?.userId || ''}`,
  });

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const okType = file.type.startsWith('image/') || file.type === 'application/pdf';
    if (!okType) {
      setTopUpError('Please upload a JPG, PNG, or PDF payment receipt.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setTopUpError('Receipt file must be 5 MB or smaller.');
      return;
    }
    setTopUpError('');
    setReceiptFile(file);
    if (file.type.startsWith('image/')) {
      setReceiptPreview(URL.createObjectURL(file));
    } else {
      setReceiptPreview(null);
    }
  };

  const handleSubmitTopUp = async (e) => {
    e.preventDefault();
    setTopUpError('');
    const minAmt = Number(wallet?.minTopUpAmount ?? paymentConfig.walletMinTopUpAmount ?? 50);
    const rawMaxAmt = Number(wallet?.maxTopUpAmount ?? paymentConfig.walletMaxTopUpAmount ?? 5000);
    const maxAmt = rawMaxAmt > minAmt ? rawMaxAmt : 5000;
    const maxBalance = Number(wallet?.maxBalance ?? paymentConfig.campusWalletMaxBalance ?? 10000);
    if (Number.isNaN(numericTopUp) || numericTopUp < minAmt || numericTopUp > maxAmt) {
      setTopUpError(`Amount must be between ₹${minAmt} and ₹${maxAmt}.`);
      return;
    }
    if (Number(wallet?.balance ?? 0) + numericTopUp > maxBalance) {
      setTopUpError(`This top-up would exceed the maximum wallet balance of ₹${maxBalance}.`);
      return;
    }
    if (!utrNumber.trim() || utrNumber.trim().length < 6) {
      setTopUpError('Please enter a valid UTR / UPI Transaction Reference number.');
      return;
    }
    if (!receiptFile) {
      setTopUpError('Please upload the payment screenshot or receipt.');
      return;
    }

    try {
      setSubmittingTopUp(true);
      await walletService.submitTopUpRequest({
        amount: numericTopUp,
        utrNumber: utrNumber.trim(),
        paymentMode: 'UPI',
        remarks: topUpRemarks.trim(),
        receiptFile,
      });
      setShowAddModal(false);
      setUtrNumber('');
      setTopUpRemarks('');
      setReceiptFile(null);
      setReceiptPreview(null);
      setActiveTab('topups');
      setBanner({
        type: 'success',
        text: 'Top-up request submitted! Admin, Canteen Admin, or Cashier will verify your UTR/receipt and approve your balance.',
      });
      await loadWalletOverview();
    } catch (err) {
      setTopUpError(err?.message || 'Failed to submit wallet top-up request.');
    } finally {
      setSubmittingTopUp(false);
    }
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    setTransferError('');
    const target = (selectedRecipient || recipientQuery).trim();
    const amt = Number(transferAmount || 0);
    if (!target) {
      setTransferError('Please enter or select a recipient email, Roll No, or Employee ID.');
      return;
    }
    if (Number.isNaN(amt) || amt <= 0) {
      setTransferError('Please enter a valid transfer amount.');
      return;
    }
    if (amt > Number(wallet?.balance || 0)) {
      setTransferError(`Insufficient wallet balance (Available: ₹${Number(wallet?.balance || 0).toFixed(2)}).`);
      return;
    }

    try {
      setTransferring(true);
      await walletService.transferBalance({
        recipientIdentifier: target,
        amount: amt,
        note: transferNote,
      });
      setShowTransferModal(false);
      setRecipientQuery('');
      setSelectedRecipient('');
      setTransferAmount('');
      setTransferNote('');
      setBanner({ type: 'success', text: `₹${amt.toFixed(2)} transferred successfully.` });
      await loadWalletOverview();
      await loadTransactions();
    } catch (err) {
      setTransferError(err?.message || 'Wallet transfer failed.');
    } finally {
      setTransferring(false);
    }
  };

  const handleViewProof = async (reqItem) => {
    try {
      setProofModal({ item: reqItem, loading: true });
      const blob = await walletService.fetchTopUpProofBlob(reqItem.topUpRequestId);
      const url = URL.createObjectURL(blob);
      if (proofUrlRef.current) URL.revokeObjectURL(proofUrlRef.current);
      proofUrlRef.current = url;
      setProofModal({ item: reqItem, url, type: blob.type, loading: false });
    } catch (err) {
      setProofModal({ item: reqItem, error: err?.message || 'Could not load payment receipt.', loading: false });
    }
  };

  const closeProofModal = () => {
    if (proofUrlRef.current) URL.revokeObjectURL(proofUrlRef.current);
    proofUrlRef.current = null;
    setProofModal(null);
  };

  if (loading) {
    return (
      <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading your Campus Wallet...
      </div>
    );
  }

  const balance = Number(wallet?.balance ?? 0);
  const policyText =
    wallet?.policyNotice ||
    'Wallet balance is non-refundable (no cash or bank withdrawal). Balances are transferable between campus users and carried forward across academic semesters.';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <PageHeader
        title="Campus Canteen Wallet"
        description="Manage your canteen wallet balance, submit UPI top-ups with UTR & receipt, transfer balance, and inspect credit/debit transactions."
      />

      {banner && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '10px',
            border: `1px solid ${banner.type === 'error' ? '#fecaca' : '#bbf7d0'}`,
            backgroundColor: banner.type === 'error' ? '#fef2f2' : '#f0fdf4',
            color: banner.type === 'error' ? '#b91c1c' : '#166534',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            fontSize: '13px',
            fontWeight: 500,
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {banner.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Mandatory Non-Refundable & Transferable Policy Notice */}
      <div
        role="note"
        style={{
          padding: '14px 18px',
          borderRadius: '12px',
          border: '1px solid #fde68a',
          backgroundColor: '#fffbeb',
          color: '#92400e',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '12px',
          fontSize: '13px',
          lineHeight: 1.5,
        }}
      >
        <ShieldCheck size={20} style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong style={{ display: 'block', marginBottom: '2px', color: '#78350f' }}>
            Important Wallet Policy Notice (Non-Refundable & Transferable)
          </strong>
          <span>{policyText} Cancelled canteen orders paid via wallet are credited back into your Campus Wallet.</span>
        </div>
      </div>

      {/* Wallet Hero Summary */}
      <Card padding="22px">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '14px',
                background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Wallet size={28} />
            </div>
            <div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Available Wallet Balance
              </div>
              <div style={{ fontSize: '32px', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.15 }}>
                ₹{balance.toFixed(2)}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                <span>Credited: <strong>₹{Number(wallet?.totalCredited ?? 0).toFixed(2)}</strong></span>
                <span>Spent: <strong>₹{Number(wallet?.totalDebited ?? 0).toFixed(2)}</strong></span>
                {Number(wallet?.pendingTopUpCount || 0) > 0 && (
                  <span style={{ color: '#b45309', fontWeight: 600 }}>
                    Pending Approval: ₹{Number(wallet?.pendingTopUpAmount ?? 0).toFixed(2)} ({wallet.pendingTopUpCount})
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <Button
              variant="primary"
              icon={Plus}
              disabled={wallet?.campusWalletEnabled === false || wallet?.status !== 'Active'}
              onClick={() => { setTopUpError(''); setShowAddModal(true); }}
            >
              Add Money
            </Button>
            {wallet?.isTransferable !== false && (
              <Button
                variant="secondary"
                icon={Send}
                disabled={balance <= 0 || wallet?.status !== 'Active'}
                onClick={() => { setTransferError(''); setShowTransferModal(true); }}
              >
                Transfer Balance
              </Button>
            )}
            <Button
              variant="secondary"
              icon={RefreshCw}
              onClick={() => { loadWalletOverview(); loadTransactions(); }}
            >
              Refresh
            </Button>
          </div>
        </div>
      </Card>

      {/* Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--border-color)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button
          type="button"
          onClick={() => setActiveTab('transactions')}
          style={{
            padding: '10px 16px',
            border: 'none',
            borderBottom: activeTab === 'transactions' ? '2.5px solid var(--color-primary)' : '2.5px solid transparent',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'transactions' ? 700 : 500,
            color: activeTab === 'transactions' ? 'var(--color-primary)' : 'var(--text-secondary)',
            fontSize: '13.5px',
          }}
        >
          Transaction History ({txnTotal})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('topups')}
          style={{
            padding: '10px 16px',
            border: 'none',
            borderBottom: activeTab === 'topups' ? '2.5px solid var(--color-primary)' : '2.5px solid transparent',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'topups' ? 700 : 500,
            color: activeTab === 'topups' ? 'var(--color-primary)' : 'var(--text-secondary)',
            fontSize: '13.5px',
          }}
        >
          Top-Up Requests ({topUps.length})
        </button>
        </div>
        <button
          type="button"
          onClick={() => navigate(customerCanteenPath('dashboard'))}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            minHeight: '32px',
            marginLeft: 'auto',
            padding: '0 10px',
            border: '1px solid var(--border-color)',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-secondary)',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          <ArrowLeft size={15} />
          Back to Canteen
        </button>
      </div>

      {activeTab === 'transactions' ? (
        <Card padding="18px">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '16px', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={txnSearch}
                onChange={(e) => { setTxnSearch(e.target.value); setTxnPage(1); }}
                placeholder="Search order ID, UTR, or usage description..."
                style={{
                  width: '100%',
                  height: '36px',
                  padding: '0 10px 0 32px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-app)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                }}
              />
            </div>
            <select
              value={txnType}
              onChange={(e) => { setTxnType(e.target.value); setTxnPage(1); }}
              style={{
                height: '36px',
                padding: '0 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-app)',
                color: 'var(--text-primary)',
                fontSize: '13px',
              }}
            >
              <option value="ALL">All Types (Credit & Debit)</option>
              <option value="CREDIT">Credits Only (+)</option>
              <option value="DEBIT">Debits Only (-)</option>
            </select>
            <select
              value={txnCategory}
              onChange={(e) => { setTxnCategory(e.target.value); setTxnPage(1); }}
              style={{
                height: '36px',
                padding: '0 10px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-app)',
                color: 'var(--text-primary)',
                fontSize: '13px',
              }}
            >
              <option value="ALL">All Purposes</option>
              <option value="TOPUP">Wallet Top-Up</option>
              <option value="ORDER_PAYMENT">Canteen Order Payment</option>
              <option value="ORDER_REFUND">Cancelled Order Refund</option>
              <option value="TRANSFER_IN">Transfer Received</option>
              <option value="TRANSFER_OUT">Transfer Sent</option>
              <option value="ADMIN_ADJUSTMENT">Canteen Admin Adjustment</option>
            </select>
          </div>

          {txns.length === 0 ? (
            <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13.5px' }}>
              No wallet transactions found yet. Add money to start using your Campus Canteen Wallet!
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '10px 8px' }}>Date</th>
                    <th style={{ padding: '10px 8px' }}>Type</th>
                    <th style={{ padding: '10px 8px' }}>Used For / Description</th>
                    <th style={{ padding: '10px 8px' }}>Reference / UTR</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Amount</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {txns.map((t) => {
                    const isCredit = t.transactionType === 'CREDIT';
                    return (
                      <tr key={t.transactionId} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '10px 8px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                          {formatDateTime(t.createdAt)}
                        </td>
                        <td style={{ padding: '10px 8px' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: '999px',
                              fontSize: '11.5px',
                              fontWeight: 700,
                              backgroundColor: isCredit ? '#dcfce7' : '#fee2e2',
                              color: isCredit ? '#15803d' : '#b91c1c',
                            }}
                          >
                            {isCredit ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                            {isCredit ? 'Credit' : 'Debit'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 8px', minWidth: '240px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {CATEGORY_LABELS[t.category] || t.category}
                          </div>
                          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {t.usedFor}
                          </div>
                        </td>
                        <td style={{ padding: '10px 8px', fontFamily: 'monospace', fontSize: '12px', color: 'var(--text-secondary)' }}>
                          {t.utrNumber ? `UTR: ${t.utrNumber}` : t.referenceId || t.transactionCode}
                        </td>
                        <td
                          style={{
                            padding: '10px 8px',
                            textAlign: 'right',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            color: isCredit ? '#16a34a' : '#dc2626',
                          }}
                        >
                          {isCredit ? '+' : '-'}₹{Number(t.amount || 0).toFixed(2)}
                        </td>
                        <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          ₹{Number(t.balanceAfter || 0).toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card padding="18px">
          {topUps.length === 0 ? (
            <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13.5px' }}>
              No top-up requests submitted yet. Click <strong>Add Money</strong> to recharge your wallet.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '10px 8px' }}>Submitted</th>
                    <th style={{ padding: '10px 8px' }}>Request ID</th>
                    <th style={{ padding: '10px 8px' }}>UTR Number</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Amount</th>
                    <th style={{ padding: '10px 8px' }}>Status</th>
                    <th style={{ padding: '10px 8px' }}>Verification Note</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {topUps.map((r) => (
                    <tr key={r.topUpRequestId} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>{formatDateTime(r.submittedAt)}</td>
                      <td style={{ padding: '10px 8px', fontFamily: 'monospace', fontSize: '12px' }}>{r.requestCode}</td>
                      <td style={{ padding: '10px 8px', fontFamily: 'monospace', fontWeight: 600 }}>{r.utrNumber}</td>
                      <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 700 }}>₹{Number(r.amount || 0).toFixed(2)}</td>
                      <td style={{ padding: '10px 8px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            backgroundColor:
                              r.status === 'Approved' ? '#dcfce7' : r.status === 'Rejected' ? '#fee2e2' : '#fef3c7',
                            color: r.status === 'Approved' ? '#15803d' : r.status === 'Rejected' ? '#b91c1c' : '#b45309',
                          }}
                        >
                          {r.status === 'Approved' ? <CheckCircle2 size={12} /> : r.status === 'Rejected' ? <XCircle size={12} /> : <Clock size={12} />}
                          {r.status}
                        </span>
                      </td>
                      <td style={{ padding: '10px 8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                        {r.status === 'Approved'
                          ? `Approved by ${r.reviewedByName || 'Verifier'}`
                          : r.status === 'Rejected'
                          ? r.rejectionReason || 'Rejected'
                          : 'Awaiting Admin / Canteen Admin / Cashier review'}
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                        {r.hasProof ? (
                          <Button variant="secondary" size="small" icon={Eye} onClick={() => handleViewProof(r)}>
                            View
                          </Button>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Add Money Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => !submittingTopUp && setShowAddModal(false)}
        title="Add Money to Campus Wallet"
        size="lg"
      >
        <form onSubmit={handleSubmitTopUp} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {topUpError && (
            <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12.5px' }}>
              {topUpError}
            </div>
          )}

          <div>
            {(() => {
              const minTop = Number(wallet?.minTopUpAmount ?? paymentConfig.walletMinTopUpAmount ?? 50);
              const rawMaxTop = Number(wallet?.maxTopUpAmount ?? paymentConfig.walletMaxTopUpAmount ?? 5000);
              const maxTop = rawMaxTop > minTop ? rawMaxTop : 5000;
              const maxBal = Number(wallet?.maxBalance ?? paymentConfig.campusWalletMaxBalance ?? 10000);
              const remainingRoom = Math.max(0, maxBal - Number(wallet?.balance ?? 0));
              const effectiveMax = Math.max(minTop, Math.min(maxTop, remainingRoom));
              const quickAmounts = [100, 200, 500, 1000].filter((amt) => amt >= minTop && amt <= effectiveMax);
              return (
                <>
                  <label style={{ fontSize: '12.5px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                    1. Select or Enter Amount (₹{minTop} – ₹{maxTop})
                  </label>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
                    {quickAmounts.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setTopUpAmount(String(amt))}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '8px',
                          border: Number(topUpAmount) === amt ? '1.5px solid #7c3aed' : '1px solid var(--border-color)',
                          backgroundColor: Number(topUpAmount) === amt ? '#f5f3ff' : 'var(--bg-app)',
                          color: Number(topUpAmount) === amt ? '#6d28d9' : 'var(--text-primary)',
                          fontWeight: 700,
                          fontSize: '12.5px',
                          cursor: 'pointer',
                        }}
                      >
                        +₹{amt}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={minTop}
                    max={effectiveMax}
                    step="1"
                    value={topUpAmount}
                    onChange={(e) => setTopUpAmount(e.target.value)}
              style={{
                width: '100%',
                height: '38px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                fontSize: '14px',
                fontWeight: 700,
              }}
            />
                </>
              );
            })()}
          </div>

          {/* Scan & Pay UPI QR */}
          <div
            style={{
              padding: '14px',
              borderRadius: '10px',
              backgroundColor: 'var(--bg-app)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              gap: '16px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ backgroundColor: '#ffffff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <DynamicQrCode value={upiIntentUri} size={115} alt="Scan to pay Canteen Wallet top-up" />
            </div>
            <div style={{ flex: 1, minWidth: '200px', fontSize: '12.5px', lineHeight: 1.5 }}>
              <strong style={{ display: 'block', fontSize: '13.5px', color: 'var(--text-primary)' }}>
                2. Pay ₹{(numericTopUp > 0 ? numericTopUp : 100).toFixed(2)} via UPI
              </strong>
              <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>
                Merchant: <strong>{upiMerchant}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
                <span>UPI VPA: <strong>{upiVpa}</strong></span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(upiVpa);
                    setCopiedVpa(true);
                    setTimeout(() => setCopiedVpa(false), 1800);
                  }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6d28d9' }}
                  title="Copy UPI VPA"
                >
                  {copiedVpa ? <Check size={14} /> : <Copy size={14} />}
                </button>
              </div>
              <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                Complete payment in GPay, PhonePe, Paytm, or BHIM, then submit your UTR &amp; screenshot below. If scanning is restricted on a personal UPI ID, copy the UPI ID above and pay manually.
              </span>
            </div>
          </div>

          <div>
            <label style={{ fontSize: '12.5px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>
              3. UTR / UPI Reference Number <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <input
              type="text"
              maxLength={30}
              value={utrNumber}
              onChange={(e) => setUtrNumber(e.target.value.replace(/\s+/g, '').toUpperCase())}
              placeholder="Enter 12-digit UTR / Transaction Ref (e.g. 432109876543)"
              style={{
                width: '100%',
                height: '38px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                fontSize: '13.5px',
                fontWeight: 600,
              }}
            />
          </div>

          <div>
            <label style={{ fontSize: '12.5px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>
              4. Upload Payment Screenshot / Receipt <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <input
                type="file"
                id="wallet-topup-receipt"
                accept="image/png,image/jpeg,application/pdf"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />
              <label
                htmlFor="wallet-topup-receipt"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-surface)',
                  cursor: 'pointer',
                  fontSize: '12.5px',
                  fontWeight: 600,
                }}
              >
                <Upload size={14} />
                <span>{receiptFile ? 'Change Receipt' : 'Choose Screenshot / PDF'}</span>
              </label>
              {receiptFile && (
                <span style={{ fontSize: '12px', color: '#16a34a', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <FileImage size={14} /> {receiptFile.name}
                </span>
              )}
            </div>
            {receiptPreview && (
              <img
                src={receiptPreview}
                alt="Receipt preview"
                style={{ marginTop: '8px', maxWidth: '140px', maxHeight: '140px', borderRadius: '8px', border: '1px solid var(--border-color)' }}
              />
            )}
          </div>

          <div>
            <label style={{ fontSize: '12.5px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>
              Remarks (Optional)
            </label>
            <input
              type="text"
              maxLength={300}
              value={topUpRemarks}
              onChange={(e) => setTopUpRemarks(e.target.value)}
              placeholder="Optional note for verifier"
              style={{
                width: '100%',
                height: '36px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                fontSize: '13px',
              }}
            />
          </div>

          <div style={{ fontSize: '11.5px', color: '#92400e', backgroundColor: '#fffbeb', padding: '8px 10px', borderRadius: '6px', border: '1px solid #fde68a' }}>
            Note: Wallet balance is non-refundable (no cash/bank withdrawal), transferable between campus users, and carried forward across semesters.
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <Button type="button" variant="secondary" disabled={submittingTopUp} onClick={() => setShowAddModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submittingTopUp} disabled={submittingTopUp}>
              Submit for Approval
            </Button>
          </div>
        </form>
      </Modal>

      {/* Transfer Balance Modal */}
      <Modal
        isOpen={showTransferModal}
        onClose={() => !transferring && setShowTransferModal(false)}
        title="Transfer Campus Wallet Balance"
        size="md"
      >
        <form onSubmit={handleTransfer} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {transferError && (
            <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12.5px' }}>
              {transferError}
            </div>
          )}

          <div>
            <label style={{ fontSize: '12.5px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>
              Recipient (Search Name / Email / Roll No / Employee ID)
            </label>
            <input
              type="text"
              value={recipientQuery}
              onChange={(e) => {
                setRecipientQuery(e.target.value);
                setSelectedRecipient('');
              }}
              placeholder="Start typing name, email, roll no, or employee ID..."
              style={{
                width: '100%',
                height: '38px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                fontSize: '13px',
              }}
            />
            {recipientSuggestions.length > 0 && !selectedRecipient && (
              <div style={{ marginTop: '4px', border: '1px solid var(--border-color)', borderRadius: '8px', maxHeight: '160px', overflowY: 'auto', backgroundColor: 'var(--bg-surface)' }}>
                {recipientSuggestions.map((r) => (
                  <button
                    key={r.userId}
                    type="button"
                    onClick={() => {
                      setSelectedRecipient(r.email);
                      setRecipientQuery(`${r.fullName} (${r.identifier || r.email})`);
                      setRecipientSuggestions([]);
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '8px 12px',
                      border: 'none',
                      borderBottom: '1px solid var(--border-color)',
                      background: 'none',
                      cursor: 'pointer',
                      fontSize: '12.5px',
                    }}
                  >
                    <strong>{r.fullName}</strong> · <span style={{ color: 'var(--text-muted)' }}>{r.roleName}</span>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>{r.identifier ? `${r.identifier} · ` : ''}{r.email}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label style={{ fontSize: '12.5px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>
              Amount (Available: ₹{balance.toFixed(2)})
            </label>
            <input
              type="number"
              min="1"
              max={balance}
              step="0.01"
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              placeholder="Enter amount to transfer"
              style={{
                width: '100%',
                height: '38px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                fontSize: '13.5px',
                fontWeight: 700,
              }}
            />
          </div>

          <div>
            <label style={{ fontSize: '12.5px', fontWeight: 600, display: 'block', marginBottom: '5px' }}>
              Note (Optional)
            </label>
            <input
              type="text"
              maxLength={200}
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
              placeholder="e.g. Lunch share"
              style={{
                width: '100%',
                height: '36px',
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                fontSize: '13px',
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <Button type="button" variant="secondary" disabled={transferring} onClick={() => setShowTransferModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={transferring} disabled={transferring}>
              Send Balance
            </Button>
          </div>
        </form>
      </Modal>

      {/* Proof Preview Modal */}
      <Modal
        isOpen={Boolean(proofModal)}
        onClose={closeProofModal}
        title={`Payment Receipt • ${proofModal?.item?.requestCode || ''}`}
        size="md"
      >
        {proofModal?.loading ? (
          <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading receipt...</div>
        ) : proofModal?.error ? (
          <div style={{ padding: '16px', color: '#b91c1c' }}>{proofModal.error}</div>
        ) : proofModal?.url && proofModal.type === 'application/pdf' ? (
          <iframe title="Payment Proof PDF" sandbox="" src={proofModal.url} style={{ width: '100%', height: '60vh', border: 0 }} />
        ) : proofModal?.url ? (
          <img src={proofModal.url} alt="Payment Receipt" style={{ width: '100%', maxHeight: '65vh', objectFit: 'contain', borderRadius: '8px' }} />
        ) : null}
      </Modal>
    </div>
  );
};

export default CustomerWalletPage;
