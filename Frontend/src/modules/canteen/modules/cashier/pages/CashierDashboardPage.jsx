import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Banknote, CheckCircle2, Clock3, CreditCard, ShoppingCart, RefreshCw, AlertTriangle, UserRound } from 'lucide-react';
import { dashboardService } from '../../admin/dashboard/services/dashboardService';
import { orderService } from '../../admin/orders/services/orderService';
import { formatCurrency } from '../../../utils/formatters';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useCanteensContext } from '../../../app/providers/CanteenProvider';
import { subscribeToOrderSync } from '../../../utils/orderSync';
import { CanteenStaffCards } from '../../admin/dashboard/components/CanteenStaffCards';
import '../styles/cashier.css';

const getTimeGreeting = (hour = new Date().getHours()) => {
  if (hour < 12) return { message: 'Good Morning', icon: '🌅' };
  if (hour < 17) return { message: 'Good Afternoon', icon: '☀️' };
  return { message: 'Good Evening', icon: '🌙' };
};

export default function CashierDashboardPage() {
  const { user } = useAuth();
  const { myAssignedOutlet, myAssignedOutletLoaded, loading: canteensLoading } = useCanteensContext();
  const [now, setNow] = useState(() => new Date());
  const assignedOutlet = myAssignedOutletLoaded
    ? (myAssignedOutlet?.outletId ?? myAssignedOutlet?.id ?? null)
    : (user?.outletId ?? user?.assignedOutletId ?? user?.canteenOutletId ?? user?.assignedOutlet?.outletId ?? user?.assignedOutlet?.id ?? null);
  const displayName = String(user?.fullName || user?.name || user?.username || 'Cashier').replace(/\s+/g, ' ').trim();
  const greeting = getTimeGreeting(now.getHours());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);
  const [summary, setSummary] = useState(null);
  const [liveOrders, setLiveOrders] = useState([]);
  const [todayOrders, setTodayOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [queueFilter, setQueueFilter] = useState('all');

  const fetchDashboardData = useCallback(async (isRefresh = false) => {
    if (!myAssignedOutletLoaded && canteensLoading && !assignedOutlet) {
      return;
    }
    if (!assignedOutlet) {
      setSummary(null); setLiveOrders([]); setTodayOrders([]);
      setError('You are not assigned to any canteen outlet. Please contact an administrator.');
      setLoading(false); setRefreshing(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [summaryRes, liveOrdersRes, ordersRes] = await Promise.allSettled([
        dashboardService.getSummary(assignedOutlet),
        dashboardService.getLiveOrders(assignedOutlet),
        orderService.getAll({ dateFilter: 'today', outletId: assignedOutlet })
      ]);

      if ([summaryRes, liveOrdersRes, ordersRes].some(result => result.status === 'rejected')) {
        throw new Error('Dashboard data could not be loaded. Please refresh and try again.');
      }

      if (summaryRes.status === 'fulfilled') {
        setSummary(summaryRes.value?.data || summaryRes.value || {});
      }
      if (liveOrdersRes.status === 'fulfilled') {
        const live = liveOrdersRes.value?.data || liveOrdersRes.value || [];
        setLiveOrders(Array.isArray(live) ? live : []);
      }
      if (ordersRes.status === 'fulfilled') {
        const ords = ordersRes.value?.data || ordersRes.value || [];
        setTodayOrders(Array.isArray(ords) ? ords : []);
      }
    } catch (err) {
      setSummary(null); setLiveOrders([]); setTodayOrders([]);
      setError(err?.message || 'Failed to load cashier dashboard metrics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [assignedOutlet, myAssignedOutletLoaded, canteensLoading]);

  useEffect(() => {
    fetchDashboardData();
    if (!assignedOutlet) return undefined;
    const timer = window.setInterval(() => fetchDashboardData(true), 30000);
    const handleScopeChange = () => fetchDashboardData(true);
    const unsubscribe = subscribeToOrderSync(handleScopeChange, handleScopeChange);
    window.addEventListener('campus-changed', handleScopeChange);
    window.addEventListener('academic-year-changed', handleScopeChange);
    window.addEventListener('cms-auth-login', handleScopeChange);
    return () => {
      window.clearInterval(timer);
      unsubscribe();
      window.removeEventListener('campus-changed', handleScopeChange);
      window.removeEventListener('academic-year-changed', handleScopeChange);
      window.removeEventListener('cms-auth-login', handleScopeChange);
    };
  }, [assignedOutlet, fetchDashboardData]);

  // Payment Breakdown calculated from today's orders
  const paymentBreakdown = useMemo(() => {
    let cash = 0, upi = 0, card = 0, wallet = 0, other = 0;
    const orders = Array.isArray(todayOrders) ? todayOrders : [];

    orders.forEach(o => {
      const status = String(o.payment?.status || o.paymentStatus || '').toLowerCase();
      if (status !== 'paid' || /cancel|refund|void/i.test(String(o.status || ''))) return;
      const amt = Number(o.totalAmount || o.total || 0);
      const method = String(o.payment?.method || o.paymentMethod || '').toUpperCase();
      if (method.includes('CASH')) cash += amt;
      else if (method.includes('UPI') || method.includes('QR')) upi += amt;
      else if (method.includes('WALLET')) wallet += amt;
      else if (method.includes('CARD')) card += amt;
      else other += amt;
    });

    const total = cash + upi + card + wallet + other || 1;
    const cashPct = Math.round((cash / total) * 100);
    const upiPct = Math.round((upi / total) * 100);
    const cardWallet = card + wallet;
    const cardPct = Math.round((cardWallet / total) * 100);

    return {
      cash,
      upi,
      card,
      wallet,
      cardWallet,
      other,
      cashPct,
      upiPct,
      cardPct,
      totalSales: cash + upi + cardWallet + other
    };
  }, [todayOrders]);

  // Filter live orders strictly to active kitchen/counter statuses (exclude Collected / Completed / Cancelled / Refunded)
  const activeQueueOrders = useMemo(() => {
    if (!Array.isArray(liveOrders)) return [];
    const activeStatuses = new Set(['placed', 'accepted', 'preparing', 'ready for pickup', 'ready']);
    return liveOrders.filter(o => activeStatuses.has(String(o?.status || '').trim().toLowerCase()));
  }, [liveOrders]);

  // Queue table rows from active orders
  const queueRows = useMemo(() => {
    if (activeQueueOrders.length === 0) return [];
    return activeQueueOrders.slice(0, 5).map(o => [
      (
        <span key="tok" style={{ display: 'inline-block', lineHeight: 1.25 }}>
          <strong style={{ fontSize: '12.5px' }}>{o.token || '-'}</strong>
          {o.orderId ? (
            <small style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)', fontWeight: 500 }}>
              {o.orderId}
            </small>
          ) : null}
        </span>
      ),
      (typeof o.customer === 'object' ? o.customer?.name || o.customer?.fullName : o.customer) || o.customerName || '—',
      o.itemCount ?? (Array.isArray(o.items) ? o.items.length : '—'),
      formatCurrency(o.total || o.totalAmount || 0),
      o.payment?.status || o.paymentStatus || 'Pending',
      o.status || 'Unknown'
    ]);
  }, [activeQueueOrders]);

  const orderQueue = useMemo(() => {
    const uniqueOrders = new Map();
    [...todayOrders, ...liveOrders].forEach((order) => {
      const key = String(order.id || order.orderId || order.token || Math.random());
      if (!uniqueOrders.has(key)) uniqueOrders.set(key, order);
    });
    return [...uniqueOrders.values()].sort((a, b) => new Date(b.orderDate || b.createdAt || 0) - new Date(a.orderDate || a.createdAt || 0));
  }, [todayOrders, liveOrders]);

  const queueCounts = useMemo(() => ({
    all: orderQueue.length,
    active: orderQueue.filter((order) => !/^(collected|completed|cancelled|refunded|voided)$/i.test(String(order.status || ''))).length,
    collected: orderQueue.filter((order) => /^(collected|completed)$/i.test(String(order.status || ''))).length,
  }), [orderQueue]);

  const visibleQueueOrders = useMemo(() => {
    if (queueFilter === 'active') return orderQueue.filter((order) => !/^(collected|completed|cancelled|refunded|voided)$/i.test(String(order.status || '')));
    if (queueFilter === 'collected') return orderQueue.filter((order) => /^(collected|completed)$/i.test(String(order.status || '')));
    return orderQueue;
  }, [orderQueue, queueFilter]);

  // Recent transactions from today's orders
  const recentTransactions = useMemo(() => {
    if (!todayOrders || todayOrders.length === 0) return [];
    return todayOrders.filter(o => String(o.payment?.status || o.paymentStatus || '').toLowerCase() === 'paid' && !/cancel|refund|void/i.test(String(o.status || ''))).sort((a, b) => new Date(b.orderDate || 0) - new Date(a.orderDate || 0)).slice(0, 5).map(o => {
      let timeStr = '--:--';
      if (o.orderDate) {
        try {
          timeStr = new Date(o.orderDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
        } catch {
          timeStr = '--:--';
        }
      }
      return [
        o.orderId ? `${o.token || ''} • ${o.orderId}` : (o.token || o.id || '-'),
        o.payment?.method || o.paymentMethod || 'Unknown',
        formatCurrency(o.totalAmount || o.total || 0),
        timeStr
      ];
    });
  }, [todayOrders]);

  const activeCount = summary?.activeOrders !== undefined ? summary.activeOrders : activeQueueOrders.length;
  const pendingPaymentCount = activeQueueOrders.filter(o => String(o.payment?.status || o.paymentStatus || '').toLowerCase() === 'pending').length;
  const todaySales = summary?.todayRevenue !== undefined ? summary.todayRevenue : paymentBreakdown.totalSales;
  const totalOrdersCount = summary?.todayOrders !== undefined ? summary.todayOrders : todayOrders.length;
  const completedCount = todayOrders.filter(o => /^(collected|completed)$/i.test(String(o.status || ''))).length;

  return (
    <>
      <div className="cashier-page-title">
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '21px' }}>
            <span aria-hidden="true">{greeting.icon}</span>
            <span>{greeting.message}, {displayName}!</span>
          </h1>
          <p>Live counter billing, payment reconciliation, and kitchen queue overview.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{
            fontSize: '12px',
            color: error ? 'var(--color-danger-text)' : 'var(--color-success-text)',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            backgroundColor: error ? 'var(--color-danger-bg)' : 'var(--color-success-bg)',
            padding: '4px 10px',
            borderRadius: '99px'
          }}>
            {error ? 'Some data unavailable' : loading ? 'Loading data…' : 'Live System Data'}
          </span>
          <button
            type="button"
            onClick={() => fetchDashboardData(true)}
            disabled={refreshing}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              fontSize: '12.5px',
              fontWeight: 500
            }}
          >
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
            {refreshing ? 'Updating…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <div style={{
          marginBottom: '16px',
          padding: '12px 16px',
          borderRadius: '8px',
          backgroundColor: 'var(--color-danger-bg)',
          border: '1px solid var(--color-danger-border)',
          color: 'var(--color-danger-text)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '13px'
        }}>
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {!error && !loading && <>
      {/* KPI Summary Cards */}
      <section className="cashier-kpis">
        <Kpi
          icon={<Banknote size={22} />}
          label="Today's Sales"
          value={formatCurrency(todaySales)}
          trend="Live Revenue"
        />
        <Kpi
          icon={<ShoppingCart size={22} />}
          label="Total Orders"
          value={String(totalOrdersCount)}
          trend="Today's Total"
        />
        <Kpi
          icon={<Clock3 size={22} />}
          label="Active Queue"
          value={String(activeCount)}
          trend="In Preparation"
          warn={activeCount > 5}
        />
        <Kpi
          icon={<CheckCircle2 size={22} />}
          label="Completed Orders"
          value={String(completedCount)}
          trend="Collected"
        />
      </section>

      {/* All Dashboard Cards - 3 Per Row, Equal Size & Theme-Based */}
      <div className="canteen-cards-grid-3">
        <section className="cashier-card">
          <div className="card-heading">
            <Clock3 size={17} />
            <b>Current Order Queue ({queueCounts.all})</b>
          </div>
          <div className="cashier-order-queue-tabs" role="tablist" aria-label="Order queue filter">
            {[['all', 'All'], ['active', 'Active'], ['collected', 'Collected']].map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={queueFilter === value} className={queueFilter === value ? 'is-active' : ''} onClick={() => setQueueFilter(value)}>
                {label} {queueCounts[value]}
              </button>
            ))}
          </div>
          {visibleQueueOrders.length > 0 ? (
            <div className="cashier-order-queue-list">
              {visibleQueueOrders.slice(0, 5).map((order, index) => {
                const customer = (typeof order.customer === 'object' ? order.customer?.name || order.customer?.fullName : order.customer) || order.customerName || 'Walk-in customer';
                const items = order.itemCount ?? (Array.isArray(order.items) ? order.items.length : 0);
                const payment = order.payment?.method || order.paymentMethod || order.payment?.status || order.paymentStatus || 'Unknown';
                const status = order.status || 'Pending';
                return <article className="cashier-order-queue-item" key={order.id || order.orderId || order.token || index}>
                  <span className="cashier-order-customer-icon"><UserRound size={21} /></span>
                  <div className="cashier-order-customer"><strong>{customer}</strong><small>{order.customer?.role || order.customerType || 'Customer'}</small></div>
                  <div className="cashier-order-meta"><span><ShoppingCart size={15} /> {items} Item{items === 1 ? '' : 's'}</span><span><CreditCard size={15} /> Payment: {payment}</span></div>
                  <div className="cashier-order-amount"><strong>{formatCurrency(order.totalAmount || order.total || 0)}</strong><span className={`cashier-order-status is-${String(status).toLowerCase().replace(/\s+/g, '-')}`}>{status}</span></div>
                </article>;
              })}
            </div>
          ) : (
            <div className="cashier-order-queue-empty">No {queueFilter === 'all' ? '' : queueFilter} orders in the queue.</div>
          )}
        </section>

        <section className="cashier-card">
          <div className="card-heading">
            <CreditCard size={17} />
            <b>Payment Methods Breakdown</b>
          </div>
          <div className="breakdown" style={{ flex: '1 1 auto' }}>
            <div className="donut" style={{ background: paymentBreakdown.totalSales > 0 ? `conic-gradient(var(--color-primary, #2563eb) 0 ${paymentBreakdown.cash / paymentBreakdown.totalSales * 100}%, #8b5cf6 0 ${(paymentBreakdown.cash + paymentBreakdown.upi) / paymentBreakdown.totalSales * 100}%, var(--color-success, #059669) 0 ${(paymentBreakdown.cash + paymentBreakdown.upi + paymentBreakdown.cardWallet) / paymentBreakdown.totalSales * 100}%, var(--text-muted, #94a3b8) 0 100%)` : 'var(--bg-subtle)' }}>
              <b>{formatCurrency(paymentBreakdown.totalSales).split('.')[0]}</b>
              <small>Today's Sales</small>
            </div>
            <div>
              <p>🔵 Cash — {formatCurrency(paymentBreakdown.cash)} ({paymentBreakdown.cashPct}%)</p>
              <p>🟣 UPI / QR — {formatCurrency(paymentBreakdown.upi)} ({paymentBreakdown.upiPct}%)</p>
              <p>🟢 Card / Wallet — {formatCurrency(paymentBreakdown.cardWallet)} ({paymentBreakdown.cardPct}%)</p>
              {paymentBreakdown.other > 0 && <p>Other — {formatCurrency(paymentBreakdown.other)}</p>}
            </div>
          </div>
        </section>

        <section className="cashier-card">
          <div className="card-heading">
            <CreditCard size={17} />
            <b>Recent Counter Transactions</b>
          </div>
          {recentTransactions.length > 0 ? (
            <Table
              heads={['Token / Bill', 'Payment Mode', 'Amount', 'Time']}
              rows={recentTransactions}
            />
          ) : (
            <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', margin: 'auto 0' }}>
              No transactions recorded today yet.
            </div>
          )}
        </section>

        <section className="cashier-card">
          <div className="card-heading">
            <AlertTriangle size={17} />
            <b>Operational Status &amp; Counter Alerts</b>
          </div>
          <div className="mini" style={{ flex: '1 1 auto' }}>
            <p>{activeCount} {activeCount === 1 ? 'order' : 'orders'} currently in kitchen preparation queue</p>
            {pendingPaymentCount > 0 ? (
              <p>{pendingPaymentCount} {pendingPaymentCount === 1 ? 'order' : 'orders'} pending payment confirmation</p>
            ) : (
              <p style={{ color: 'var(--text-muted)' }}>No active orders pending payment confirmation</p>
            )}
          </div>
        </section>

        <CanteenStaffCards basePath="/cashier-dashboard" />
      </div>
      </>}
    </>
  );
}

function Kpi({ icon, label, value, trend, warn }) {
  return (
    <article className={`kpi ${warn ? 'warn' : ''}`}>
      <span>{icon}</span>
      <div>
        <small>{label}</small>
        <div className="kpi-value-row">
          <strong>{value}</strong>
          {trend && <em>{trend}</em>}
        </div>
      </div>
    </article>
  );
}

function Table({ heads, rows }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {heads.map(x => <th key={x}>{x}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>
                  {j === 5 ? (
                    <span className="status" style={{
                      backgroundColor: String(cell).toLowerCase().includes('ready') ? 'var(--color-success-bg)' : 'var(--color-info-bg)',
                      color: String(cell).toLowerCase().includes('ready') ? 'var(--color-success-text)' : 'var(--color-info-text)'
                    }}>
                      {cell}
                    </span>
                  ) : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
