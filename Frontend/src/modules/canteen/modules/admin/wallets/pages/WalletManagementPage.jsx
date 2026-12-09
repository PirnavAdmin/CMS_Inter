import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Wallet,
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  Search,
  Edit3,
  History,
  RefreshCw,
  ShieldAlert,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import { PageHeader } from '../../../../components/common/PageHeader';
import { Card } from '../../../../components/common/Card';
import { Button } from '../../../../components/common/Button';
import { Modal } from '../../../../components/modals/Modal';
import { walletService } from '../../../../services/walletService';
import { getAuthUser } from '@/modules/auth/authStorage.js';
import { isCanteenManagerRole } from '@/routes/ProtectedRoute.jsx';
import notificationHubService from '@/services/notificationHubService.js';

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

export const WalletManagementPage = ({ cashierMode = false }) => {
  const authUser = getAuthUser();
  // Strictly ONLY Canteen Manager can edit wallet balances manually
  const canEditWalletBalance = isCanteenManagerRole(authUser?.role, authUser);

  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'wallets'
  const [topUps, setTopUps] = useState([]);
  const [wallets, setWallets] = useState([]);
  const [statusFilter, setStatusFilter] = useState('Pending');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);

  // Proof & Review Modal
  const [reviewModal, setReviewModal] = useState(null); // { item, action: 'Approve'|'Reject', reason }
  const [reviewProof, setReviewProof] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const proofUrlRef = useRef(null);

  // Edit Balance Modal (Canteen Admin ONLY)
  const [adjustModal, setAdjustModal] = useState(null);
  const [adjustType, setAdjustType] = useState('Credit');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [adjustError, setAdjustError] = useState('');

  // Inspect User Wallet Ledger Modal
  const [ledgerModal, setLedgerModal] = useState(null); // { account, items, loading }

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [topUpList, walletList] = await Promise.all([
        walletService.getTopUpRequests({ status: statusFilter, search }),
        walletService.getAllWallets({ search, userCategory: categoryFilter }),
      ]);
      setTopUps(topUpList);
      setWallets(walletList);
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Failed to load wallet data.' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const refresh = () => loadData();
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
  }, [loadData]);

  useEffect(() => () => {
    if (proofUrlRef.current) URL.revokeObjectURL(proofUrlRef.current);
  }, []);

  const openProofReviewModal = async (item, defaultAction = 'Approve') => {
    setReviewModal({ item, action: defaultAction, reason: '' });
    if (!item.hasProof) {
      setReviewProof({ loading: false, none: true });
      return;
    }
    setReviewProof({ loading: true });
    try {
      const blob = await walletService.fetchTopUpProofBlob(item.topUpRequestId);
      const url = URL.createObjectURL(blob);
      if (proofUrlRef.current) URL.revokeObjectURL(proofUrlRef.current);
      proofUrlRef.current = url;
      setReviewProof({ loading: false, url, type: blob.type });
    } catch (err) {
      setReviewProof({ loading: false, error: err?.message || 'Receipt unavailable.' });
    }
  };

  const closeReviewModal = () => {
    if (reviewing) return;
    if (proofUrlRef.current) URL.revokeObjectURL(proofUrlRef.current);
    proofUrlRef.current = null;
    setReviewProof(null);
    setReviewModal(null);
  };

  const handleConfirmReview = async () => {
    if (!reviewModal || reviewing) return;
    const isApprove = reviewModal.action === 'Approve';
    if (!isApprove && !reviewModal.reason.trim()) {
      setBanner({ type: 'error', text: 'A rejection reason is required.' });
      return;
    }
    try {
      setReviewing(true);
      await walletService.reviewTopUpRequest(reviewModal.item.topUpRequestId, {
        approve: isApprove,
        reason: reviewModal.reason,
      });
      setBanner({
        type: 'success',
        text: isApprove
          ? `Approved ₹${Number(reviewModal.item.amount).toFixed(2)} for ${reviewModal.item.userName} (UTR: ${reviewModal.item.utrNumber}).`
          : `Rejected top-up request ${reviewModal.item.requestCode}.`,
      });
      setReviewing(false);
      closeReviewModal();
      await loadData();
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Verification action failed.' });
      setReviewing(false);
    }
  };

  const openLedgerModal = async (account) => {
    if (!account.walletId) {
      setLedgerModal({ account, items: [], loading: false });
      return;
    }
    setLedgerModal({ account, items: [], loading: true });
    try {
      const res = await walletService.getWalletTransactions(account.walletId, { page: 1, pageSize: 50 });
      setLedgerModal({ account, items: Array.isArray(res?.items) ? res.items : [], loading: false });
    } catch {
      setLedgerModal({ account, items: [], loading: false });
    }
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!adjustModal || !canEditWalletBalance) return;
    setAdjustError('');
    const amt = Number(adjustAmount || 0);
    if (Number.isNaN(amt) || amt <= 0) {
      setAdjustError('Amount must be greater than zero.');
      return;
    }
    if (!adjustReason.trim() || adjustReason.trim().length < 3) {
      setAdjustError('Please enter a clear adjustment reason.');
      return;
    }

    try {
      setAdjusting(true);
      await walletService.adjustWalletBalance(adjustModal.walletId || 0, {
        userId: adjustModal.userId,
        adjustmentType: adjustType,
        amount: amt,
        reason: adjustReason.trim(),
      });
      setBanner({
        type: 'success',
        text: `${adjustType === 'Credit' ? 'Credited' : 'Debited'} ₹${amt.toFixed(2)} on ${adjustModal.fullName}'s wallet.`,
      });
      setAdjustModal(null);
      setAdjustAmount('');
      setAdjustReason('');
      await loadData();
    } catch (err) {
      setAdjustError(err?.message || 'Balance update failed.');
    } finally {
      setAdjusting(false);
    }
  };

  const pendingCount = topUps.filter((t) => t.status === 'Pending').length;
  const totalWalletFunds = wallets.reduce((sum, w) => sum + Number(w.balance || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <PageHeader
        title="Campus Wallet Balances & Top-Up Verification"
        description={
          cashierMode
            ? 'Verify student and staff wallet top-up UTRs/receipts and inspect campus wallet balances.'
            : 'Verify top-up UTRs/receipts, view all student and staff wallet balances, and audit wallet usage.'
        }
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
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '13px',
            fontWeight: 500,
          }}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700 }}>
            ✕
          </button>
        </div>
      )}

      {/* Role Governance Banner */}
      <div
        style={{
          padding: '10px 14px',
          borderRadius: '10px',
          backgroundColor: canEditWalletBalance ? '#eff6ff' : '#f8fafc',
          border: `1px solid ${canEditWalletBalance ? '#bfdbfe' : '#e2e8f0'}`,
          color: canEditWalletBalance ? '#1e40af' : '#475569',
          fontSize: '12.5px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <ShieldAlert size={16} />
          {canEditWalletBalance
            ? 'Canteen Manager Access: You can verify top-ups, view all balances, and manually edit wallet balances.'
            : 'View & Verification Access: Admin/Cashier can inspect balances and approve/reject top-ups. Only Canteen Manager can edit balances.'}
        </span>
        <span style={{ fontWeight: 700 }}>
          Total Campus Wallet Float: ₹{totalWalletFunds.toFixed(2)}
        </span>
      </div>

      {/* Tabs + Filters */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            style={{
              padding: '9px 15px',
              border: 'none',
              borderBottom: activeTab === 'pending' ? '2.5px solid var(--color-primary)' : '2.5px solid transparent',
              background: 'none',
              cursor: 'pointer',
              fontWeight: activeTab === 'pending' ? 700 : 500,
              color: activeTab === 'pending' ? 'var(--color-primary)' : 'var(--text-secondary)',
              fontSize: '13.5px',
            }}
          >
            Top-Up Verification Queue {pendingCount > 0 ? `(${pendingCount} Pending)` : ''}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('wallets')}
            style={{
              padding: '9px 15px',
              border: 'none',
              borderBottom: activeTab === 'wallets' ? '2.5px solid var(--color-primary)' : '2.5px solid transparent',
              background: 'none',
              cursor: 'pointer',
              fontWeight: activeTab === 'wallets' ? 700 : 500,
              color: activeTab === 'wallets' ? 'var(--color-primary)' : 'var(--text-secondary)',
              fontSize: '13.5px',
            }}
          >
            Student & Staff Balances ({wallets.length})
          </button>
        </div>

        <Button variant="secondary" size="small" icon={RefreshCw} onClick={loadData}>
          Refresh
        </Button>
      </div>

      <Card padding="18px">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={activeTab === 'pending' ? 'Search by UTR, request ID, name, or roll/employee ID...' : 'Search by name, email, role, roll no, or employee ID...'}
              style={{
                width: '100%',
                height: '36px',
                padding: '0 10px 0 32px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-app)',
                fontSize: '13px',
              }}
            />
          </div>
          {activeTab === 'pending' ? (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ height: '36px', padding: '0 10px', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '13px' }}
            >
              <option value="Pending">Pending Verification</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="ALL">All Statuses</option>
            </select>
          ) : (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              style={{ height: '36px', padding: '0 10px', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '13px' }}
            >
              <option value="ALL">All Users (Students & Staff)</option>
              <option value="Student">Students Only</option>
              <option value="Staff">Staff Only</option>
            </select>
          )}
        </div>

        {loading ? (
          <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading records...</div>
        ) : activeTab === 'pending' ? (
          topUps.length === 0 ? (
            <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)' }}>
              No top-up verification requests found for the current filter.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '10px 8px' }}>Submitted</th>
                    <th style={{ padding: '10px 8px' }}>User</th>
                    <th style={{ padding: '10px 8px' }}>UTR Number</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Amount</th>
                    <th style={{ padding: '10px 8px' }}>Status</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {topUps.map((r) => (
                    <tr key={r.topUpRequestId} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>
                        <div>{formatDateTime(r.submittedAt)}</div>
                        <small style={{ color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.requestCode}</small>
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <div style={{ fontWeight: 600 }}>{r.userName}</div>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                          {r.userRole}{r.identifier ? ` · ${r.identifier}` : ''}
                        </div>
                      </td>
                      <td style={{ padding: '10px 8px', fontFamily: 'monospace', fontWeight: 700 }}>{r.utrNumber}</td>
                      <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 800 }}>₹{Number(r.amount || 0).toFixed(2)}</td>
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
                            backgroundColor: r.status === 'Approved' ? '#dcfce7' : r.status === 'Rejected' ? '#fee2e2' : '#fef3c7',
                            color: r.status === 'Approved' ? '#15803d' : r.status === 'Rejected' ? '#b91c1c' : '#b45309',
                          }}
                        >
                          {r.status === 'Approved' ? <CheckCircle2 size={12} /> : r.status === 'Rejected' ? <XCircle size={12} /> : <Clock size={12} />}
                          {r.status}
                        </span>
                        {r.reviewedByName && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            by {r.reviewedByName}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          <Button variant="secondary" size="small" icon={Eye} onClick={() => openProofReviewModal(r, 'Approve')}>
                            {r.status === 'Pending' ? 'Verify' : 'Proof'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : wallets.length === 0 ? (
          <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)' }}>No student or staff wallets matched your search.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '10px 8px' }}>Account Holder</th>
                  <th style={{ padding: '10px 8px' }}>Role / ID</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Total Credited</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Total Spent</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Current Balance</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {wallets.map((w) => (
                  <tr key={w.userId} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '10px 8px' }}>
                      <div style={{ fontWeight: 600 }}>{w.fullName}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{w.email}</div>
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <span style={{ fontWeight: 600 }}>{w.roleName}</span>
                      {w.identifier && <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>{w.identifier}</div>}
                    </td>
                    <td style={{ padding: '10px 8px', textAlign: 'right', color: '#16a34a', fontWeight: 600 }}>
                      ₹{Number(w.totalCredited || 0).toFixed(2)}
                    </td>
                    <td style={{ padding: '10px 8px', textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>
                      ₹{Number(w.totalDebited || 0).toFixed(2)}
                    </td>
                    <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 800, fontSize: '14px' }}>
                      ₹{Number(w.balance || 0).toFixed(2)}
                    </td>
                    <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <Button variant="secondary" size="small" icon={History} onClick={() => openLedgerModal(w)}>
                          Ledger
                        </Button>
                        {canEditWalletBalance && (
                          <Button
                            variant="primary"
                            size="small"
                            icon={Edit3}
                            onClick={() => {
                              setAdjustModal(w);
                              setAdjustType('Credit');
                              setAdjustAmount('');
                              setAdjustReason('');
                              setAdjustError('');
                            }}
                          >
                            Edit Balance
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Verify / Proof Modal */}
      <Modal
        isOpen={Boolean(reviewModal)}
        onClose={closeReviewModal}
        title={`Top-Up Verification • ${reviewModal?.item?.requestCode || ''}`}
        size="lg"
      >
        {reviewModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', padding: '12px', borderRadius: '8px', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)', fontSize: '13px' }}>
              <div><span style={{ color: 'var(--text-muted)' }}>User:</span> <strong>{reviewModal.item.userName}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Role:</span> <strong>{reviewModal.item.userRole}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Amount:</span> <strong>₹{Number(reviewModal.item.amount).toFixed(2)}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>UTR:</span> <strong style={{ fontFamily: 'monospace' }}>{reviewModal.item.utrNumber}</strong></div>
            </div>

            {reviewModal.item.remarks && (
              <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                <strong>User Remarks:</strong> {reviewModal.item.remarks}
              </div>
            )}

            <div style={{ border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px', textAlign: 'center', backgroundColor: '#f8fafc' }}>
              {reviewProof?.loading ? (
                <div style={{ padding: '24px', color: 'var(--text-muted)' }}>Loading receipt proof...</div>
              ) : reviewProof?.none ? (
                <div style={{ padding: '18px', color: 'var(--text-muted)' }}>No receipt attachment provided.</div>
              ) : reviewProof?.error ? (
                <div style={{ padding: '18px', color: '#b91c1c' }}>{reviewProof.error}</div>
              ) : reviewProof?.url && reviewProof.type === 'application/pdf' ? (
                <iframe title="Payment Proof PDF" sandbox="" src={reviewProof.url} style={{ width: '100%', height: '48vh', border: 0 }} />
              ) : reviewProof?.url ? (
                <img src={reviewProof.url} alt="Top-Up Receipt Proof" style={{ maxWidth: '100%', maxHeight: '48vh', objectFit: 'contain', borderRadius: '6px' }} />
              ) : null}
            </div>

            {reviewModal.item.status === 'Pending' && (
              <>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setReviewModal({ ...reviewModal, action: 'Approve' })}
                    style={{
                      flex: 1,
                      padding: '9px',
                      borderRadius: '8px',
                      border: reviewModal.action === 'Approve' ? '2px solid #16a34a' : '1px solid var(--border-color)',
                      backgroundColor: reviewModal.action === 'Approve' ? '#f0fdf4' : 'var(--bg-surface)',
                      color: '#15803d',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    ✓ Approve & Credit ₹{Number(reviewModal.item.amount).toFixed(2)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewModal({ ...reviewModal, action: 'Reject' })}
                    style={{
                      flex: 1,
                      padding: '9px',
                      borderRadius: '8px',
                      border: reviewModal.action === 'Reject' ? '2px solid #dc2626' : '1px solid var(--border-color)',
                      backgroundColor: reviewModal.action === 'Reject' ? '#fef2f2' : 'var(--bg-surface)',
                      color: '#b91c1c',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    ✕ Reject Request
                  </button>
                </div>

                {reviewModal.action === 'Reject' && (
                  <div>
                    <label style={{ fontSize: '12.5px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>
                      Rejection Reason <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <input
                      type="text"
                      value={reviewModal.reason}
                      onChange={(e) => setReviewModal({ ...reviewModal, reason: e.target.value })}
                      placeholder="e.g. UTR mismatch or screenshot unclear"
                      style={{ width: '100%', height: '36px', padding: '0 10px', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '13px' }}
                    />
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <Button variant="secondary" disabled={reviewing} onClick={closeReviewModal}>Cancel</Button>
                  <Button
                    variant={reviewModal.action === 'Approve' ? 'primary' : 'danger'}
                    loading={reviewing}
                    disabled={reviewing}
                    onClick={handleConfirmReview}
                  >
                    {reviewModal.action === 'Approve' ? 'Confirm Approval & Credit Balance' : 'Confirm Rejection'}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Wallet Balance Modal (Strictly Canteen Manager ONLY) */}
      <Modal
        isOpen={Boolean(adjustModal)}
        onClose={() => !adjusting && setAdjustModal(null)}
        title={`Edit Wallet Balance • ${adjustModal?.fullName || ''}`}
        size="md"
      >
        {adjustModal && (
          <form onSubmit={handleAdjustSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {adjustError && (
              <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12.5px' }}>
                {adjustError}
              </div>
            )}

            <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)', fontSize: '13px' }}>
              Current Balance: <strong>₹{Number(adjustModal.balance || 0).toFixed(2)}</strong> ({adjustModal.roleName})
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              {['Credit', 'Debit'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAdjustType(t)}
                  style={{
                    flex: 1,
                    padding: '9px',
                    borderRadius: '8px',
                    border: adjustType === t ? `2px solid ${t === 'Credit' ? '#16a34a' : '#dc2626'}` : '1px solid var(--border-color)',
                    backgroundColor: adjustType === t ? (t === 'Credit' ? '#f0fdf4' : '#fef2f2') : 'var(--bg-surface)',
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontSize: '13px',
                  }}
                >
                  {t === 'Credit' ? '+ Add Balance (Credit)' : '- Deduct Balance (Debit)'}
                </button>
              ))}
            </div>

            <div>
              <label style={{ fontSize: '12.5px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Amount (₹)</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                placeholder="Enter amount"
                style={{ width: '100%', height: '38px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '14px', fontWeight: 700 }}
              />
            </div>

            <div>
              <label style={{ fontSize: '12.5px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>
                Audit Reason <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                type="text"
                maxLength={300}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="e.g. Manual cash deposit at counter / balance correction"
                style={{ width: '100%', height: '38px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '13px' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <Button type="button" variant="secondary" disabled={adjusting} onClick={() => setAdjustModal(null)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={adjusting} disabled={adjusting}>Save Balance Change</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Inspect Wallet Ledger Modal */}
      <Modal
        isOpen={Boolean(ledgerModal)}
        onClose={() => setLedgerModal(null)}
        title={`Wallet Ledger • ${ledgerModal?.account?.fullName || ''}`}
        size="lg"
      >
        {ledgerModal?.loading ? (
          <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>Loading ledger...</div>
        ) : !ledgerModal?.items?.length ? (
          <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>No transactions recorded for this user yet.</div>
        ) : (
          <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '8px' }}>Date</th>
                  <th style={{ padding: '8px' }}>Type</th>
                  <th style={{ padding: '8px' }}>Used For</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Amount</th>
                  <th style={{ padding: '8px', textAlign: 'right' }}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {ledgerModal.items.map((t) => {
                  const isCredit = t.transactionType === 'CREDIT';
                  return (
                    <tr key={t.transactionId} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '8px', whiteSpace: 'nowrap' }}>{formatDateTime(t.createdAt)}</td>
                      <td style={{ padding: '8px' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 700, color: isCredit ? '#16a34a' : '#dc2626' }}>
                          {isCredit ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                          {t.transactionType}
                        </span>
                      </td>
                      <td style={{ padding: '8px' }}>{t.usedFor}</td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 700, color: isCredit ? '#16a34a' : '#dc2626' }}>
                        {isCredit ? '+' : '-'}₹{Number(t.amount).toFixed(2)}
                      </td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 600 }}>₹{Number(t.balanceAfter).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default WalletManagementPage;
