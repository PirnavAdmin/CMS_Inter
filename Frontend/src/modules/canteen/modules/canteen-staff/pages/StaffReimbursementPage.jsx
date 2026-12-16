import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReceiptIndianRupee,
  Plus,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  Banknote,
  Upload,
  FileText,
  Eye,
  Trash2,
  AlertCircle,
  Send,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { useStaffOutlet } from '../hooks/useStaffOutlet';
import { PageHeader } from '../../../components/common/PageHeader';
import { StatCard } from '../../../components/common/StatCard';
import { Card } from '../../../components/common/Card';
import { Button } from '../../../components/common/Button';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { EmptyState } from '../../../components/common/EmptyState';
import { SearchInput } from '../../../components/common/SearchInput';
import { Modal } from '../../../components/modals/Modal';
import { calculateReimbursementSummary, CLAIM_STATUSES, PAYMENT_METHODS } from '@/services/reimbursementService.js';
import { staffHrService } from '../services/staffHrService';
import styles from '../styles/staff.module.css';

const CANTEEN_EXPENSE_CATEGORIES = [
  'Kitchen Supplies',
  'Ingredients & Groceries',
  'Equipment Maintenance',
  'Travel',
  'Food & Packaging',
  'Office Supplies',
  'Other',
];

const STATUS_FILTERS = [
  'All',
  CLAIM_STATUSES.PENDING,
  CLAIM_STATUSES.UNDER_REVIEW,
  CLAIM_STATUSES.APPROVED,
  CLAIM_STATUSES.REJECTED,
  CLAIM_STATUSES.PAID,
];

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/jpg']);

const formatCurrency = (val) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(val) || 0);

const formatDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const StaffReimbursementPage = () => {
  const { user } = useAuth();
  const { activeOutletName } = useStaffOutlet();
  const { success, error: toastError } = useToast();
  const fileInputRef = useRef(null);

  const [profile, setProfile] = useState(null);
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [statusFilter, setStatusFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('Claims');

  const [submitting, setSubmitting] = useState(false);
  const [detailClaim, setDetailClaim] = useState(null);

  const [form, setForm] = useState({
    category: 'Kitchen Supplies',
    otherCategory: '',
    amount: '',
    expenseDate: new Date().toISOString().split('T')[0],
    paymentMethod: 'Bank Transfer',
    otherPaymentMethod: '',
    purpose: '',
    notes: '',
  });
  const [proofFile, setProofFile] = useState(null);
  const [declarationAccepted, setDeclarationAccepted] = useState(false);

  const staffMatchesClaim = useCallback(
    (claim) => {
      const currentStaffId = String(profile?.staffId || user?.staffId || user?.id || '').trim().toLowerCase();
      const currentEmpId = String(profile?.employeeId || user?.employeeId || '').trim().toLowerCase();
      const currentEmail = String(profile?.email || user?.email || '').trim().toLowerCase();
      const currentName = String(profile?.fullName || user?.fullName || user?.name || '').trim().toLowerCase();

      const claimStaffId = String(claim.facultyId || claim.staffId || claim.employeeId || '').trim().toLowerCase();
      const claimEmail = String(claim.email || '').trim().toLowerCase();
      const claimName = String(claim.facultyName || claim.staffName || claim.name || '').trim().toLowerCase();

      if (!claimStaffId && !claimEmail && !claimName) return true;
      if (currentStaffId && claimStaffId && claimStaffId === currentStaffId) return true;
      if (currentEmpId && claimStaffId && claimStaffId === currentEmpId) return true;
      if (currentEmail && claimEmail && claimEmail === currentEmail) return true;
      if (currentName && claimName && (claimName === currentName || claimName.includes(currentName))) return true;
      return false;
    },
    [profile, user]
  );

  const loadClaims = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [profRes, claimsRes] = await Promise.allSettled([
        staffHrService.fetchMyProfile(),
        staffHrService.getMyReimbursements(),
      ]);

      if (profRes.status === 'fulfilled' && profRes.value) {
        setProfile(profRes.value);
      }

      if (claimsRes.status === 'fulfilled') {
        setClaims(claimsRes.value || []);
      } else {
        setClaims([]);
        setError(staffHrService.getErrorMessage(claimsRes.reason, 'Failed to load reimbursement claims.'));
      }
    } catch (err) {
      setError(staffHrService.getErrorMessage(err, 'Failed to load reimbursement claims.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  const myClaims = useMemo(
    () => (claims || []).filter(staffMatchesClaim),
    [claims, staffMatchesClaim]
  );

  const summary = useMemo(() => {
    const base = calculateReimbursementSummary(myClaims);
    const rejectedCount = myClaims.filter(
      (c) => String(c.status || '').toLowerCase() === 'rejected'
    ).length;
    return { ...base, rejectedCount };
  }, [myClaims]);

  const filteredClaims = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return myClaims.filter((c) => {
      if (statusFilter !== 'All' && String(c.status || '').toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (q) {
        const hay = [c.claimId, c.category, c.purpose, c.notes, c.status, formatDate(c.expenseDate)]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [myClaims, statusFilter, searchQuery]);

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.has(String(file.type || '').toLowerCase())) {
      toastError('Invalid File', 'Only PDF, JPG, JPEG, and PNG bills/receipts are allowed.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      toastError('File Too Large', 'Receipt file must be 5 MB or smaller.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setProofFile(file);
  };

  const resetForm = () => {
    setForm({
      category: 'Kitchen Supplies',
      otherCategory: '',
      amount: '',
      expenseDate: new Date().toISOString().split('T')[0],
      paymentMethod: 'Bank Transfer',
      otherPaymentMethod: '',
      purpose: '',
      notes: '',
    });
    setProofFile(null);
    setDeclarationAccepted(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const numAmount = Number(form.amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      toastError('Invalid Amount', 'Please enter an expense amount greater than 0.');
      return;
    }
    if (!form.expenseDate || !form.purpose.trim()) {
      toastError('Missing Fields', 'Expense date and description are required.');
      return;
    }
    if (!proofFile) {
      toastError('Receipt Required', 'Please upload a bill or receipt document (PDF/JPG/PNG).');
      return;
    }
    if (!declarationAccepted) {
      toastError('Declaration Required', 'Please confirm that the claimed expense and supporting receipt are accurate.');
      return;
    }

    const category =
      form.category === 'Other' ? form.otherCategory.trim() || 'Other' : form.category;
    const paymentMethod =
      form.paymentMethod === 'Other' ? form.otherPaymentMethod.trim() || 'Other' : form.paymentMethod;

    const staffId = Number(profile?.staffId || user?.staffId || user?.id || 0);
    const employeeId = profile?.employeeId || user?.employeeId || (staffId ? String(staffId) : '');
    const staffName = profile?.fullName || user?.fullName || user?.name || '';
    const department = profile?.department || user?.department || '';
    const designation = profile?.designation || user?.designation || '';
    const email = profile?.email || user?.email || '';
    const campusId = Number(profile?.campusId || user?.campusId || 0) || undefined;

    setSubmitting(true);
    try {
      const payload = {
        ExpenseCategory: category,
        expenseCategory: category,
        Category: category,
        category,
        ExpenseDate: form.expenseDate,
        expenseDate: form.expenseDate,
        Amount: numAmount,
        amount: numAmount,
        PreferredPaymentMethod: paymentMethod,
        preferredPaymentMethod: paymentMethod,
        PaymentMethod: paymentMethod,
        paymentMethod,
        Purpose: form.purpose.trim(),
        purpose: form.purpose.trim(),
        AdditionalNotes: [activeOutletName ? `Outlet: ${activeOutletName}` : '', form.notes.trim()]
          .filter(Boolean)
          .join(' | '),
        additionalNotes: form.notes.trim(),
        Notes: form.notes.trim(),
        notes: form.notes.trim(),
        ...(campusId ? { CampusId: campusId, campusId } : {}),
        ...(staffId > 0 ? { StaffId: staffId, staffId } : {}),
        FacultyId: employeeId,
        facultyId: employeeId,
        FacultyName: staffName,
        facultyName: staffName,
        Department: department,
        department,
        Designation: designation,
        designation,
        Email: email,
        email,
        Declaration: true,
        declaration: true,
      };

      await staffHrService.submitReimbursement(payload, proofFile);
      success('Claim Submitted', 'Your reimbursement claim and receipt have been submitted.');
      resetForm();
      await loadClaims();
    } catch (err) {
      toastError('Submission Failed', staffHrService.getErrorMessage(err, 'Unable to submit reimbursement claim.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.reimbursementPage}>
      <PageHeader
        title="Reimbursements"
        description="Manage reimbursement claims, track approvals, and view payment history."
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Button variant="secondary" size="sm" icon={RefreshCw} loading={loading} onClick={loadClaims}>
              Refresh
            </Button>
          </div>
        }
      />

      <section className={styles.reimbursementStats} aria-label="Reimbursement summary">
        <StatCard title="Total Claims" value={summary.total || 0} description={`Total: ${formatCurrency(summary.totalClaimedAmount)}`} icon={ReceiptIndianRupee} />
        <StatCard title="Pending Claims" value={(summary.pending || 0) + (summary.underReview || 0)} description="Awaiting review" icon={Clock} color="var(--color-warning)" bgColor="var(--color-warning-bg)" />
        <StatCard title="Approved Claims" value={summary.approved || 0} description="Payables in account" icon={CheckCircle2} color="var(--color-success)" bgColor="var(--color-success-bg)" />
        <StatCard title="Rejected Claims" value={summary.rejectedCount || 0} description="Declined claims" icon={XCircle} color="var(--color-danger)" bgColor="var(--color-danger-bg)" />
      </section>

      <div className={styles.reimbursementToolbar}>
        <div className={styles.reimbursementTabs} role="tablist" aria-label="Reimbursement sections">
          {[
            { label: 'Claims', icon: ReceiptIndianRupee },
            { label: `My Claims (${myClaims.length})`, value: 'My Claims', icon: FileText },
            { label: `Claims History (${myClaims.length})`, value: 'Claims History', icon: Clock },
          ].map((tab) => {
            const Icon = tab.icon;
            const value = tab.value || tab.label;
            return <button key={value} type="button" role="tab" aria-selected={activeTab === value}
              className={activeTab === value ? styles.reimbursementTabActive : styles.reimbursementTab}
              onClick={() => setActiveTab(value)}><Icon size={16} />{tab.label}</button>;
          })}
        </div>
        <span className={styles.reimbursementLedger}><CheckCircle2 size={16} /> Account Ledger: {(summary.approved || 0) + (summary.paid || 0)} Integrated Payables</span>
      </div>
      {/* Claims History */}
      {activeTab !== 'Claims' && <>
      <Card
        title={activeTab === 'My Claims' ? 'My Claims' : 'Claims History'}
        subtitle={`${filteredClaims.length} claim(s)`}
        actions={
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {STATUS_FILTERS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                style={{
                  padding: '5px 11px',
                  borderRadius: 'var(--border-radius-md)',
                  fontSize: '12px',
                  fontWeight: 600,
                  border: '1px solid var(--border-color)',
                  backgroundColor: statusFilter === st ? 'var(--color-primary)' : 'var(--bg-surface)',
                  color: statusFilter === st ? '#ffffff' : 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                {st}
              </button>
            ))}
          </div>
        }
      >
        <div style={{ marginBottom: '14px', maxWidth: '360px' }}>
          <SearchInput
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search category, description, or claim ID..."
          />
        </div>

        {loading ? (
          <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading reimbursement history...
          </div>
        ) : error ? (
          <div style={{
            padding: '16px',
            borderRadius: 'var(--border-radius-md)',
            backgroundColor: 'var(--color-danger-bg)',
            border: '1px solid var(--color-danger-border)',
            color: 'var(--color-danger-text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
              <AlertCircle size={16} /> {error}
            </span>
            <Button size="sm" variant="secondary" onClick={loadClaims}>
              Retry
            </Button>
          </div>
        ) : filteredClaims.length === 0 ? (
          <EmptyState
            icon={ReceiptIndianRupee}
            title="No reimbursement claims found"
            description="Submit an expense reimbursement with your bill or receipt to start tracking approval and payout."
            action={
              <Button variant="primary" size="sm" icon={Plus} onClick={() => setActiveTab('Claims')}>
                Submit Reimbursement
              </Button>
            }
          />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Claim ID</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Category</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Expense Date</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Amount</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Description</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredClaims.map((claim, idx) => (
                  <tr key={claim.id || claim.claimId || idx} style={{ borderBottom: '1px solid var(--border-color-subtle)' }}>
                    <td style={{ padding: '12px', fontWeight: 600, color: 'var(--color-primary)' }}>
                      {claim.claimNumber || claim.claimId || `CLM-${claim.id}`}
                    </td>
                    <td style={{ padding: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {claim.category}
                    </td>
                    <td style={{ padding: '12px', color: 'var(--text-secondary)' }}>
                      {formatDate(claim.expenseDate)}
                    </td>
                    <td style={{ padding: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {formatCurrency(claim.amount)}
                    </td>
                    <td style={{ padding: '12px', color: 'var(--text-secondary)', maxWidth: '260px' }}>
                      {claim.purpose || '—'}
                    </td>
                    <td style={{ padding: '12px' }}>
                      <StatusBadge status={claim.status || 'Pending'} size="sm" />
                    </td>
                    <td style={{ padding: '12px' }}>
                      <Button size="sm" variant="secondary" icon={Eye} onClick={() => setDetailClaim(claim)}>
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      </>}

      {activeTab === 'Claims' && <Card title="Submit Reimbursement Claim" subtitle="Complete the three sections below and attach supporting receipts or invoices." className={styles.reimbursementFormCard} actions={<Button variant="secondary" onClick={resetForm}>Clear Form</Button>}>
        <form onSubmit={handleSubmit} className={styles.claimForm}>
          <section className={styles.claimFormSection}>
            <h3><span>1</span> Section 1: Staff Details</h3>
            <div className={styles.claimProfileGrid}>
              <label>Staff ID<input readOnly value={profile?.employeeId || profile?.staffId || user?.employeeId || user?.staffId || user?.id || ''} /></label>
              <label>Staff Name<input readOnly value={profile?.fullName || user?.fullName || user?.name || ''} /></label>
              <label>Department<input readOnly value={profile?.department || user?.department || 'Canteen'} /></label>
              <label>Designation<input readOnly value={profile?.designation || user?.designation || 'Canteen Staff'} /></label>
              <label>Email Address<input readOnly value={profile?.email || user?.email || ''} /></label>
            </div>
          </section>
          <section className={styles.claimFormSection}>
            <h3><span>2</span> Section 2: Expense Details</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                Expense Category *
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                style={{ width: '100%', padding: '9px 12px' }}
              >
                {CANTEEN_EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                Expense Amount (INR) *
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={form.amount}
                onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                placeholder="0.00"
                style={{ width: '100%', padding: '9px 12px' }}
              />
            </div>
          </div>

          {form.category === 'Other' && (
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                Specify Category *
              </label>
              <input
                type="text"
                required
                value={form.otherCategory}
                onChange={(e) => setForm((p) => ({ ...p, otherCategory: e.target.value }))}
                placeholder="Enter category name"
                style={{ width: '100%', padding: '9px 12px' }}
              />
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                Expense Date *
              </label>
              <input
                type="date"
                required
                max={new Date().toISOString().split('T')[0]}
                value={form.expenseDate}
                onChange={(e) => setForm((p) => ({ ...p, expenseDate: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                Preferred Payment Method
              </label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value }))}
                style={{ width: '100%', padding: '9px 12px' }}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>{pm}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Description / Purpose *
            </label>
            <textarea
              rows={2}
              required
              value={form.purpose}
              onChange={(e) => setForm((p) => ({ ...p, purpose: e.target.value }))}
              placeholder="Describe the expense item or purpose..."
              style={{ width: '100%', padding: '9px 12px' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Additional Notes
            </label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Invoice / vendor reference (optional)"
              style={{ width: '100%', padding: '9px 12px' }}
            />
          </div>

          </section>
          <section className={styles.claimFormSection}>
          <div>
            <h3><span>3</span> Section 3: Supporting Documents & Submission</h3>
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Bill / Receipt Upload *
            </label>
            <div
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: '1.5px dashed var(--border-color)',
                borderRadius: 'var(--border-radius-md)',
                padding: '16px',
                textAlign: 'center',
                cursor: 'pointer',
                backgroundColor: 'var(--bg-app)',
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={handleFileSelect}
                style={{ display: 'none' }}
              />
              {proofFile ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    <FileText size={16} style={{ color: 'var(--color-primary)' }} />
                    {proofFile.name} ({(proofFile.size / 1024).toFixed(1)} KB)
                  </span>
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setProofFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    style={{ color: 'var(--color-danger)', display: 'inline-flex', alignItems: 'center' }}
                    aria-label="Remove file"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', color: 'var(--text-muted)', fontSize: '12.5px' }}>
                  <Upload size={20} style={{ color: 'var(--color-primary)' }} />
                  <span>Click to upload bill / receipt (PDF, JPG, PNG • Max 5 MB)</span>
                </div>
              )}
            </div>
          </div>

          <label className={styles.claimDeclaration}>
            <input type="checkbox" checked={declarationAccepted} onChange={(e) => setDeclarationAccepted(e.target.checked)} />
            <span>I confirm this expense was incurred for official canteen purposes and the supporting receipt is authentic.</span>
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
            <Button variant="secondary" onClick={resetForm} disabled={submitting}>Reset Form</Button>
            <Button type="submit" icon={Send} loading={submitting}>
              Submit Claim
            </Button>
          </div>
          </div>
          </section>
        </form>
      </Card>}

      {/* Claim Detail Modal */}
      <Modal
        isOpen={Boolean(detailClaim)}
        onClose={() => setDetailClaim(null)}
        title={`Claim Details • ${detailClaim?.claimNumber || detailClaim?.claimId || ''}`}
        respectNavbar
      >
        {detailClaim && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13.5px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>Status</strong>
              <StatusBadge status={detailClaim.status} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Category</span>
              <strong>{detailClaim.category}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Expense Date</span>
              <span>{formatDate(detailClaim.expenseDate)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Claimed Amount</span>
              <strong>{formatCurrency(detailClaim.amount)}</strong>
            </div>
            {detailClaim.approvedAmount != null && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Approved Amount</span>
                <strong>{formatCurrency(detailClaim.approvedAmount)}</strong>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Payment Method</span>
              <span>{detailClaim.paymentMethod || '—'}</span>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', marginBottom: '4px' }}>Description</div>
              <div style={{ padding: '10px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
                {detailClaim.purpose || '—'}
              </div>
            </div>
            {detailClaim.rejectionReason && (
              <div style={{ padding: '10px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--color-danger-bg)', color: 'var(--color-danger-text)' }}>
                <strong>Rejection Reason:</strong> {detailClaim.rejectionReason}
              </div>
            )}
            {detailClaim.approvalRemarks && (
              <div style={{ padding: '10px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--color-success-bg)', color: 'var(--color-success-text)' }}>
                <strong>Remarks:</strong> {detailClaim.approvalRemarks}
              </div>
            )}
            {detailClaim.proofUrl && (
              <a
                href={detailClaim.proofUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}
              >
                <FileText size={15} /> Open Uploaded Receipt
              </a>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

export default StaffReimbursementPage;
