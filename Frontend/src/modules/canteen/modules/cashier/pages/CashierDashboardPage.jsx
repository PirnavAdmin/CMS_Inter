import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLiveModuleSync } from '@/hooks/useLiveModuleSync.js';
import { Banknote, BellRing, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock3, CreditCard, ShoppingCart, RefreshCw, RotateCcw, AlertTriangle, UserRound, UtensilsCrossed, X } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip as ReTooltip } from 'recharts';
import { useAcademicContext } from '@/context/AcademicContext.jsx';
import { dashboardService } from '../../admin/dashboard/services/dashboardService';
import { orderService } from '../../admin/orders/services/orderService';
import { feedbackService } from '../../admin/feedback/services/feedbackService';
import { menuService } from '../../admin/menu/services/menuService';
import { paymentService } from '../../../services/paymentService';
import { SafeImage } from '../../../components/common/SafeImage';
import { Modal } from '../../../components/modals/Modal';
import { ORDER_STATUS } from '../../../constants/appConstants';
import { formatCurrency, formatTimeIST } from '../../../utils/formatters';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useCanteensContext } from '../../../app/providers/CanteenProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { subscribeToOrderSync } from '../../../utils/orderSync';
import { CanteenStaffCards } from '../../admin/dashboard/components/CanteenStaffCards';
import { SalesAnalyticsChart } from '../../admin/dashboard/components/SalesAnalyticsChart';
import { TopSellingItems } from '../../admin/dashboard/components/TopSellingItems';
import '../styles/cashier.css';

const getTimeGreeting = (hour = new Date().getHours()) => {
  if (hour < 12) return { message: 'Good Morning', icon: '🌅' };
  if (hour < 17) return { message: 'Good Afternoon', icon: '☀️' };
  return { message: 'Good Evening', icon: '🌙' };
};

export default function CashierDashboardPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { selectedAcademicYear } = useAcademicContext?.() || {};
  const { myAssignedOutlet, myAssignedOutletLoaded, loading: canteensLoading } = useCanteensContext();
  const [now, setNow] = useState(() => new Date());
  const assignedOutlet = myAssignedOutletLoaded
    ? (myAssignedOutlet?.outletId ?? myAssignedOutlet?.id ?? null)
    : (user?.outletId ?? user?.assignedOutletId ?? user?.canteenOutletId ?? user?.assignedOutlet?.outletId ?? user?.assignedOutlet?.id ?? null);
  const displayName = String(user?.fullName || user?.name || user?.username || 'Cashier').replace(/\s+/g, ' ').trim();
  const greeting = getTimeGreeting(now.getHours());
  const todayKey = now.toDateString();
  const lastDayRef = useRef(todayKey);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);
  const [summary, setSummary] = useState(null);
  const [liveOrders, setLiveOrders] = useState([]);
  const [todayOrders, setTodayOrders] = useState([]);
  const [outletOrders, setOutletOrders] = useState([]);
  const [topSelling, setTopSelling] = useState([]);
  const [menuImageMap, setMenuImageMap] = useState({ byId: {}, byName: {} });
  const [incomingSlideIndex, setIncomingSlideIndex] = useState(0);
  const [upiReviewOrderId, setUpiReviewOrderId] = useState(null);
  const [upiReviewDetail, setUpiReviewDetail] = useState(null);
  const [upiReviewLoading, setUpiReviewLoading] = useState(false);
  const [previewOrderItemsOpen, setPreviewOrderItemsOpen] = useState(false);
  const [selectedQueueOrder, setSelectedQueueOrder] = useState(null);
  const [queueOrderDetailLoading, setQueueOrderDetailLoading] = useState(false);
  const [chartHoverSide, setChartHoverSide] = useState('right');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [actionOrderId, setActionOrderId] = useState(null);

  const fetchDashboardData = useCallback(async (isRefresh = false) => {
    if (!myAssignedOutletLoaded && canteensLoading && !assignedOutlet) {
      return;
    }
    if (!assignedOutlet) {
      setSummary(null); setLiveOrders([]); setTodayOrders([]); setOutletOrders([]); setTopSelling([]);
      setError('You are not assigned to any canteen outlet. Please contact an administrator.');
      setLoading(false); setRefreshing(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const yearId = selectedAcademicYear?.id ?? selectedAcademicYear?.academicYearId;
      const yearParams = yearId ? { academicYearId: yearId } : {};
      const [summaryRes, liveOrdersRes, ordersRes, topSellingRes, allOutletOrdersRes, feedbacksRes, menuRes] = await Promise.allSettled([
        dashboardService.getSummary(assignedOutlet, yearParams),
        dashboardService.getLiveOrders(assignedOutlet, yearParams),
        orderService.getAll({ dateFilter: 'today', outletId: assignedOutlet, ...yearParams }),
        dashboardService.getTopSelling(assignedOutlet, yearParams),
        orderService.getAll({ outletId: assignedOutlet, ...yearParams }),
        feedbackService.getAll({ outletId: Number(assignedOutlet) }),
        menuService.getAll({ outletId: Number(assignedOutlet) })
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
      if (topSellingRes.status === 'fulfilled') {
        const rawTop = topSellingRes.value?.data || topSellingRes.value || [];
        const topList = Array.isArray(rawTop) ? rawTop : [];
        const rawFeedbacks = feedbacksRes.status === 'fulfilled'
          ? (feedbacksRes.value?.data || feedbacksRes.value || [])
          : [];
        const feedbacksList = Array.isArray(rawFeedbacks) ? rawFeedbacks : [];

        const enrichedTop = topList.map((item) => {
          const nameLower = String(item.name || '').trim().toLowerCase();
          const itemNorm = nameLower.replace(/[^a-z0-9]/g, '');
          const itemIdStr = String(item.id || item.menuItemId || item.code || '').trim();

          const dishFeedbacks = feedbacksList.filter((f) => {
            if (!f) return false;
            const ratingVal = Number(f.rating);
            if (isNaN(ratingVal) || ratingVal <= 0) return false;
            const fCat = String(f.complaintCategory || '').trim().toLowerCase();
            const fCatNorm = fCat.replace(/[^a-z0-9]/g, '');
            const fComments = String(f.comments || '').trim().toLowerCase();
            const fItemId = String(f.itemId || f.menuItemId || '').trim();
            if (itemIdStr && fItemId && fItemId === itemIdStr) return true;
            if (fCat && (fCat === nameLower || fCatNorm === itemNorm)) return true;
            if (nameLower && (
              fComments.includes(`dish: ${nameLower}`) ||
              fComments.includes(`dish: [${nameLower}]`) ||
              fComments.includes(`(${nameLower})`)
            )) return true;
            if (itemNorm.length >= 5 && fCatNorm.length >= 5 && (fCatNorm.includes(itemNorm) || itemNorm.includes(fCatNorm))) return true;
            return false;
          });

          const reviewCount = dishFeedbacks.length;
          const ratingSum = dishFeedbacks.reduce((acc, f) => acc + Number(f.rating || 0), 0);
          const averageRating = reviewCount > 0 ? (ratingSum / reviewCount).toFixed(1) : (item.averageRating ?? item.rating ?? '0');

          return {
            ...item,
            averageRating,
            rating: averageRating,
            reviewCount: reviewCount > 0 ? reviewCount : Number(item.reviewCount ?? item.reviewsCount ?? 0),
          };
        });

        setTopSelling(enrichedTop);
      }
      if (allOutletOrdersRes.status === 'fulfilled') {
        const allOrds = allOutletOrdersRes.value?.data || allOutletOrdersRes.value || [];
        setOutletOrders(Array.isArray(allOrds) ? allOrds : []);
      }
      if (menuRes.status === 'fulfilled') {
        const rawMenu = menuRes.value?.data || menuRes.value || [];
        const menuList = Array.isArray(rawMenu) ? rawMenu : [];
        const byId = {};
        const byName = {};
        menuList.forEach((m) => {
          const img = m?.imageUrl || m?.image || m?.photoUrl || '';
          if (!img) return;
          const mid = m?.id ?? m?.menuItemId;
          if (mid != null) byId[String(mid)] = img;
          const mName = String(m?.name || m?.itemName || '').trim().toLowerCase();
          if (mName) byName[mName] = img;
        });
        setMenuImageMap({ byId, byName });
      }
    } catch (err) {
      setSummary(null); setLiveOrders([]); setTodayOrders([]); setOutletOrders([]); setTopSelling([]);
      setError(err?.message || 'Failed to load cashier dashboard metrics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [assignedOutlet, myAssignedOutletLoaded, canteensLoading, selectedAcademicYear?.id, selectedAcademicYear?.academicYearId]);

  // Refresh automatically when the calendar day changes
  useEffect(() => {
    if (lastDayRef.current !== todayKey) {
      lastDayRef.current = todayKey;
      fetchDashboardData(true);
    }
  }, [todayKey, fetchDashboardData]);

  useLiveModuleSync('Canteen', () => {
    if (assignedOutlet) fetchDashboardData(true);
  });

  useEffect(() => {
    fetchDashboardData();
    if (!assignedOutlet) return undefined;
    const handleScopeChange = () => fetchDashboardData(true);
    const unsubscribe = subscribeToOrderSync(handleScopeChange, handleScopeChange);
    window.addEventListener('campus-changed', handleScopeChange);
    window.addEventListener('academic-year-changed', handleScopeChange);
    window.addEventListener('cms-auth-login', handleScopeChange);
    return () => {
      unsubscribe();
      window.removeEventListener('campus-changed', handleScopeChange);
      window.removeEventListener('academic-year-changed', handleScopeChange);
      window.removeEventListener('cms-auth-login', handleScopeChange);
    };
  }, [assignedOutlet, fetchDashboardData]);

  const isTodayOrder = useCallback((order) => {
    const rawDate = order?.orderDate || order?.createdAt || order?.date;
    if (!rawDate) return true;
    const d = new Date(rawDate);
    return !isNaN(d.getTime()) && d.toDateString() === todayKey;
  }, [todayKey]);

  const todaysOnlyOrders = useMemo(() => {
    return (Array.isArray(todayOrders) ? todayOrders : []).filter(isTodayOrder);
  }, [todayOrders, isTodayOrder]);

  // Payment Breakdown calculated strictly from today's orders
  const paymentBreakdown = useMemo(() => {
    let cash = 0, upi = 0, card = 0, wallet = 0, other = 0;

    todaysOnlyOrders.forEach(o => {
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
  }, [todaysOnlyOrders]);

  // Filter live orders strictly to today's active kitchen/counter statuses
  const activeQueueOrders = useMemo(() => {
    if (!Array.isArray(liveOrders)) return [];
    const activeStatuses = new Set(['placed', 'accepted', 'preparing', 'ready for pickup', 'ready']);
    return liveOrders.filter(o => isTodayOrder(o) && activeStatuses.has(String(o?.status || '').trim().toLowerCase()));
  }, [liveOrders, isTodayOrder]);

  const orderQueue = useMemo(() => {
    const uniqueOrders = new Map();
    [...liveOrders.filter(isTodayOrder), ...todaysOnlyOrders].forEach((order) => {
      const key = String(order.id || order.orderId || order.token || Math.random());
      if (!uniqueOrders.has(key)) uniqueOrders.set(key, order);
    });
    const isCancelledOrder = (order) => /^(cancelled|canceled|voided)$/i.test(String(order?.status || '').trim());
    const isCompletedOrder = (order) => /^(collected|completed|refunded)$/i.test(String(order?.status || '').trim());
    return [...uniqueOrders.values()]
      .filter((order) => !isCancelledOrder(order))
      .sort((a, b) => {
        const aDone = isCompletedOrder(a) ? 1 : 0;
        const bDone = isCompletedOrder(b) ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return new Date(b.orderDate || b.createdAt || 0) - new Date(a.orderDate || a.createdAt || 0);
      });
  }, [todaysOnlyOrders, liveOrders, isTodayOrder]);

  // FIFO queue of Placed orders awaiting Cashier Accept / Reject in the bottom-right modal
  const placedOrdersQueue = useMemo(() => {
    return orderQueue
      .filter((order) => String(order?.status || '').trim().toLowerCase() === 'placed')
      .sort((a, b) => new Date(a.orderDate || a.createdAt || 0) - new Date(b.orderDate || b.createdAt || 0));
  }, [orderQueue]);

  const currentIncomingOrder = placedOrdersQueue[0] || null;
  const currentIncomingOrderKey = currentIncomingOrder?.id || currentIncomingOrder?.orderId || '';

  useEffect(() => {
    setIncomingSlideIndex(0);
    setUpiReviewOrderId(null);
    setUpiReviewDetail(null);
    setUpiReviewLoading(false);
    setPreviewOrderItemsOpen(false);
  }, [currentIncomingOrderKey]);

  const handleOpenUpiReview = async (order) => {
    const id = order?.id || order?.orderId;
    if (!id) return;
    setUpiReviewOrderId(id);
    setUpiReviewDetail(null);
    setUpiReviewLoading(true);
    try {
      const full = await orderService.getById(id);
      if (full) setUpiReviewDetail(full);
    } catch {
      // Fall back to existing order object
    } finally {
      setUpiReviewLoading(false);
    }
  };

  // Distinct items for the dish image carousel (not duplicated by item quantity)
  const incomingCarouselItems = useMemo(() => {
    const rawItems = Array.isArray(currentIncomingOrder?.items) ? currentIncomingOrder.items : [];
    const seenKeys = new Set();
    return rawItems.reduce((acc, item, idx) => {
      const itemId = item?.menuItemId ?? item?.itemId ?? item?.id ?? '';
      const itemName = String(item?.name || item?.itemName || 'Item').trim();
      const dedupKey = itemId ? `id:${itemId}` : `name:${itemName.toLowerCase()}`;
      if (seenKeys.has(dedupKey)) return acc;
      seenKeys.add(dedupKey);
      const resolvedImage =
        item?.imageUrl ||
        item?.image ||
        item?.photoUrl ||
        (itemId ? menuImageMap.byId[String(itemId)] : '') ||
        menuImageMap.byName[itemName.toLowerCase()] ||
        '';
      acc.push({
        key: dedupKey || idx,
        name: itemName,
        imageUrl: resolvedImage,
      });
      return acc;
    }, []);
  }, [currentIncomingOrder, menuImageMap]);

  // Outlet sales series for SalesAnalyticsChart (scoped to cashier's assigned outlet and selected academic year)
  const salesData = useMemo(() => {
    const academicYearRange = (() => {
      if (!selectedAcademicYear) return null;
      if (selectedAcademicYear.startDate && selectedAcademicYear.endDate) {
        const s = new Date(selectedAcademicYear.startDate);
        const e = new Date(selectedAcademicYear.endDate);
        if (!isNaN(s.getTime()) && !isNaN(e.getTime())) return { start: s, end: e };
      }
      const match = String(selectedAcademicYear.name || selectedAcademicYear.label || '').match(/(\d{4})\s*[-–]\s*(\d{4})/);
      if (match) {
        return {
          start: new Date(Number(match[1]), 3, 1, 0, 0, 0),
          end: new Date(Number(match[2]), 2, 31, 23, 59, 59, 999),
        };
      }
      return null;
    })();

    const validOrders = (Array.isArray(outletOrders) ? outletOrders : []).filter((o) => {
      const status = String(o?.status || '').toLowerCase();
      if (status.includes('cancel') || status.includes('refund') || status.includes('void')) return false;
      if (academicYearRange) {
        const oDate = new Date(o.orderDate || o.createdAt || 0);
        if (!isNaN(oDate.getTime()) && (oDate < academicYearRange.start || oDate > academicYearRange.end)) {
          return false;
        }
      }
      return true;
    });

    const today = new Date();
    const todayDateStr = today.toDateString();
    const dayOfWeek = today.getDay();
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const thisWeekMonday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + mondayOffset);
    const lastWeekMonday = new Date(thisWeekMonday.getFullYear(), thisWeekMonday.getMonth(), thisWeekMonday.getDate() - 7);
    const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const buildWeek = (mondayDate, checkFuture) => DAY_NAMES.map((dayName, i) => {
      const d = new Date(mondayDate.getFullYear(), mondayDate.getMonth(), mondayDate.getDate() + i);
      const dStr = d.toDateString();
      const shortDate = `${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`;
      const isToday = dStr === todayDateStr;
      const isFuture = checkFuture && d > today && !isToday;
      let daySales = 0;
      let dayItems = 0;
      let dayOrders = 0;
      if (!isFuture) {
        validOrders.forEach((o) => {
          const oDate = new Date(o.orderDate || o.createdAt || 0);
          if (!isNaN(oDate.getTime()) && oDate.toDateString() === dStr) {
            daySales += Number(o.totalAmount ?? o.total ?? 0);
            dayItems += (Array.isArray(o.items) && o.items.length > 0)
              ? o.items.reduce((sum, it) => sum + (Number(it.quantity ?? it.qty ?? 1) || 1), 0)
              : (Number(o.itemCount ?? 1) || 1);
            dayOrders += 1;
          }
        });
      }
      return {
        day: dayName,
        label: dayName,
        shortDate,
        fullLabel: `${dayName}, ${shortDate}`,
        sales: daySales,
        items: dayItems,
        orders: dayOrders,
        isToday,
        isPastOrToday: !isFuture,
      };
    });

    return {
      thisWeek: buildWeek(thisWeekMonday, true),
      lastWeek: buildWeek(lastWeekMonday, false),
      orders: validOrders,
    };
  }, [outletOrders, selectedAcademicYear]);

  const handleAcceptOrder = async (order) => {
    const id = order?.id || order?.orderId;
    if (!id || actionOrderId) return;
    setActionOrderId(id);
    try {
      const methodUpper = String(order?.payment?.method || order?.paymentMethod || '').toUpperCase();
      const payStatusLower = String(order?.payment?.status || order?.paymentStatus || '').toLowerCase();
      let alreadyAccepted = false;

      if ((methodUpper.includes('UPI') || methodUpper.includes('QR')) && payStatusLower !== 'paid') {
        const verifyRes = await paymentService.verifyPayment({
          orderId: id,
          transactionId: order?.payment?.transactionId || undefined,
        });
        const verifiedStatus = String(
          verifyRes?.status || verifyRes?.orderStatus || verifyRes?.data?.status || ''
        ).trim().toLowerCase();
        if (verifiedStatus === 'accepted') {
          alreadyAccepted = true;
        }
      }

      if (!alreadyAccepted) {
        try {
          await orderService.updateStatus(id, ORDER_STATUS.ACCEPTED);
        } catch (statusErr) {
          const msg = String(statusErr?.message || '').toLowerCase();
          if (!msg.includes("from 'accepted' to 'accepted'")) {
            throw statusErr;
          }
        }
      }

      toast.success(`Order ${order.token || order.orderId || ''} accepted.`);
      setUpiReviewOrderId(null);
      setUpiReviewDetail(null);
      await fetchDashboardData(true);
    } catch (err) {
      toast.error(err?.message || 'Failed to accept order.');
    } finally {
      setActionOrderId(null);
    }
  };

  const handleRejectOrder = async (order) => {
    const id = order?.id || order?.orderId;
    if (!id || actionOrderId) return;
    setActionOrderId(id);
    try {
      await orderService.cancelOrder(id, 'Rejected by cashier');
      toast.info(`Order ${order.token || order.orderId || ''} rejected.`);
      setUpiReviewOrderId(null);
      await fetchDashboardData(true);
    } catch (err) {
      toast.error(err?.message || 'Failed to reject order.');
    } finally {
      setActionOrderId(null);
    }
  };

  const handleConfirmPickup = async (order) => {
    const id = order?.id || order?.orderId;
    if (!id || actionOrderId) return;
    setActionOrderId(id);
    try {
      await orderService.updateStatus(id, ORDER_STATUS.COMPLETED);
      toast.success(`Order ${order.token || order.orderId || ''} marked as collected.`);
      await fetchDashboardData(true);
    } catch (err) {
      toast.error(err?.message || 'Failed to confirm pickup.');
    } finally {
      setActionOrderId(null);
    }
  };

  const handleOpenQueueOrderDetails = async (order) => {
    if (!order) return;
    setSelectedQueueOrder(order);
    const id = order?.id || order?.orderId;
    if (!id) return;
    setQueueOrderDetailLoading(true);
    try {
      const full = await orderService.getById(id);
      if (full) {
        setSelectedQueueOrder((prev) => (prev && String(prev.id || prev.orderId) === String(id) ? { ...prev, ...full } : prev));
      }
    } catch {
      // Keep summary order data if detail fetch fails
    } finally {
      setQueueOrderDetailLoading(false);
    }
  };

  const monthlySales = useMemo(() => {
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    let sales = 0;

    (Array.isArray(outletOrders) ? outletOrders : []).forEach((o) => {
      const rawDate = o?.orderDate || o?.createdAt || o?.date;
      if (!rawDate) return;
      const d = new Date(rawDate);
      if (isNaN(d.getTime()) || d.getMonth() !== currentMonth || d.getFullYear() !== currentYear) return;

      const status = String(o?.status || '').trim().toLowerCase();
      const payStatus = String(o?.payment?.status || o?.paymentStatus || '').trim().toLowerCase();
      const amt = Number(o?.totalAmount ?? o?.total ?? 0) || 0;

      if (status.includes('refund') || payStatus.includes('refund') || status.includes('cancel') || status.includes('void')) {
        return;
      }
      sales += amt;
    });

    return sales;
  }, [outletOrders, now]);

  const cancelledOrRefundedCount = useMemo(() => {
    const uniqueOrders = new Map();
    [...liveOrders.filter(isTodayOrder), ...todaysOnlyOrders].forEach((order) => {
      const key = String(order.id || order.orderId || order.token || '');
      if (key && !uniqueOrders.has(key)) uniqueOrders.set(key, order);
    });
    return [...uniqueOrders.values()].filter((o) => {
      const status = String(o?.status || '').trim().toLowerCase();
      const payStatus = String(o?.payment?.status || o?.paymentStatus || '').trim().toLowerCase();
      return /^(cancelled|canceled|refunded|voided)$/i.test(status) || payStatus.includes('refund');
    }).length;
  }, [liveOrders, todaysOnlyOrders, isTodayOrder]);

  const activeCount = orderQueue.filter((o) => !/^(collected|completed|cancelled|refunded|voided)$/i.test(String(o?.status || ''))).length;
  const totalOrdersCount = useMemo(() => {
    const uniqueOrders = new Map();
    [...liveOrders.filter(isTodayOrder), ...todaysOnlyOrders].forEach((order) => {
      const key = String(order.id || order.orderId || order.token || '');
      if (key && !uniqueOrders.has(key)) uniqueOrders.set(key, order);
    });
    return uniqueOrders.size;
  }, [liveOrders, todaysOnlyOrders, isTodayOrder]);
  const completedCount = orderQueue.filter(o => /^(collected|completed)$/i.test(String(o.status || ''))).length;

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

      {!error && loading && (
        <>
          <section className="cashier-kpis" aria-label="Loading cashier metrics">
            {[1, 2, 3, 4, 5].map((n) => (
              <article className="kpi" key={n}>
                <div className="skeleton-box" style={{ width: 34, height: 34, borderRadius: 9, flexShrink: 0 }} />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="skeleton-box" style={{ width: '60%', height: 10 }} />
                  <div className="skeleton-box" style={{ width: '48%', height: 16 }} />
                </div>
              </article>
            ))}
          </section>
          <div className="canteen-cards-grid-3" aria-label="Loading cashier dashboard cards">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <section className="cashier-card" key={n} style={{ padding: 14, gap: 12 }}>
                <div className="skeleton-box" style={{ width: '52%', height: 14 }} />
                <div className="skeleton-box" style={{ width: '100%', height: 48, borderRadius: 10 }} />
                <div className="skeleton-box" style={{ width: '100%', height: 48, borderRadius: 10 }} />
                <div className="skeleton-box" style={{ width: '75%', height: 16, marginTop: 'auto' }} />
              </section>
            ))}
          </div>
        </>
      )}

      {!error && !loading && <>
        {/* KPI Summary Cards */}
        <section className="cashier-kpis">
          <Kpi
            icon={<Banknote size={20} />}
            label="Monthly Sales"
            value={formatCurrency(monthlySales)}
            trend="Current Month"
          />
          <Kpi
            icon={<RotateCcw size={20} />}
            label="Cancelled / Refunded"
            value={String(cancelledOrRefundedCount)}
            trend="Today's Orders"
          />
          <Kpi
            icon={<ShoppingCart size={20} />}
            label="Total Orders"
            value={String(totalOrdersCount)}
            trend="Today's Total"
          />
          <Kpi
            icon={<Clock3 size={20} />}
            label="Active Queue"
            value={String(activeCount)}
            trend="In Preparation"
            warn={activeCount > 5}
          />
          <Kpi
            icon={<CheckCircle2 size={20} />}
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
              <b>Current Order Queue ({orderQueue.length})</b>
            </div>
            {orderQueue.length > 0 ? (
              <div className="cashier-order-queue-list">
                {orderQueue.map((order, index) => {
                  const orderId = order.id || order.orderId;
                  const rawCustomer = String(
                    (typeof order.customer === 'object' ? order.customer?.name || order.customer?.fullName : order.customer) || order.customerName || ''
                  ).trim();
                  const isCashierPlacedOrder =
                    !rawCustomer ||
                    /^(walk-?in(\s+customer)?|counter|cashier|pos|guest)$/i.test(rawCustomer) ||
                    /^(pos|cashier|counter)$/i.test(String(order.orderSource || order.source || '').trim());
                  const items = order.itemCount ?? (Array.isArray(order.items) ? order.items.length : 0);
                  const status = order.status || 'Pending';
                  const isReadyForPickup = /^(ready for pickup|ready)$/i.test(String(status).trim());
                  const isBusy = Boolean(actionOrderId && String(actionOrderId) === String(orderId));
                  return (
                    <article className="cashier-order-queue-item" key={orderId || order.token || index}>
                      <span className="cashier-order-customer-icon"><UserRound size={16} /></span>
                      <div className="cashier-order-main-col">
                        <button
                          type="button"
                          className="cashier-order-token"
                          onClick={() => handleOpenQueueOrderDetails(order)}
                          title="View Order Details"
                          style={{ border: 'none', cursor: 'pointer' }}
                        >
                          {order.token || order.orderId || `#${index + 1}`}
                        </button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}>
                          {!isCashierPlacedOrder && (
                            <span className="cashier-order-customer-sub" title={rawCustomer}>{rawCustomer}</span>
                          )}
                          <span className="cashier-order-items-count">
                            <ShoppingCart size={11} /> {items} Item{items === 1 ? '' : 's'}
                          </span>
                        </div>
                      </div>
                      <div className="cashier-order-amount">
                        <strong>{formatCurrency(order.totalAmount || order.total || 0)}</strong>
                        <div className="cashier-order-status-row">
                          <span className={`cashier-order-status is-${String(status).toLowerCase().replace(/\s+/g, '-')}`}>{status}</span>
                          {isReadyForPickup && (
                            <button
                              type="button"
                              className="cashier-collect-icon-btn"
                              disabled={Boolean(actionOrderId)}
                              title={isBusy ? 'Collecting…' : 'Collected'}
                              aria-label="Collect order"
                              onClick={() => handleConfirmPickup(order)}
                            >
                              <Check size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="cashier-order-queue-empty">No orders in today&apos;s queue.</div>
            )}
          </section>

          <section className="cashier-card">
            <div className="card-heading">
              <CreditCard size={17} />
              <b>Payment Methods Breakdown</b>
            </div>
            {(() => {
              const chartSlices = [
                { name: 'Cash', value: paymentBreakdown.cash, pct: paymentBreakdown.cashPct, color: 'var(--cms-primary, #6d28d9)' },
                { name: 'UPI / QR', value: paymentBreakdown.upi, pct: paymentBreakdown.upiPct, color: 'var(--color-info, #0284c7)' },
                { name: 'Card / Wallet', value: paymentBreakdown.cardWallet, pct: paymentBreakdown.cardPct, color: 'var(--color-success, #059669)' },
                ...(paymentBreakdown.other > 0 ? [{ name: 'Other', value: paymentBreakdown.other, pct: Math.max(0, 100 - paymentBreakdown.cashPct - paymentBreakdown.upiPct - paymentBreakdown.cardPct), color: 'var(--cms-muted, #94a3b8)' }] : []),
              ];
              const activeSlices = chartSlices.filter((s) => s.value > 0);
              const pieData = activeSlices.length > 0 ? activeSlices : [{ name: 'No Sales', value: 1, color: 'var(--cms-border, #e2e8f0)', empty: true }];
              return (
                <div className="breakdown">
                  <div
                    className="cashier-breakdown-chart"
                    onMouseMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const nextSide = e.clientX < rect.left + rect.width / 2 ? 'left' : 'right';
                      if (nextSide !== chartHoverSide) setChartHoverSide(nextSide);
                    }}
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius="62%"
                          outerRadius="92%"
                          stroke="var(--cms-surface, #ffffff)"
                          strokeWidth={2}
                          isAnimationActive={false}
                        >
                          {pieData.map((entry, idx) => (
                            <Cell key={entry.name || idx} fill={entry.color} />
                          ))}
                        </Pie>
                        {activeSlices.length > 0 && (
                          <ReTooltip
                            allowEscapeViewBox={{ x: true, y: true }}
                            position={chartHoverSide === 'left' ? { x: -84, y: 46 } : { x: 134, y: 46 }}
                            wrapperStyle={{ zIndex: 30, pointerEvents: 'none' }}
                            content={({ active, payload }) => {
                              if (!active || !payload || !payload.length) return null;
                              const entry = payload[0];
                              return (
                                <div
                                  style={{
                                    backgroundColor: 'var(--cms-surface, #ffffff)',
                                    border: '1px solid var(--cms-border, #e2e8f0)',
                                    borderRadius: '7px',
                                    padding: '4px 7px',
                                    boxShadow: 'var(--shadow-md)',
                                    lineHeight: 1.25,
                                    maxWidth: '92px',
                                    textAlign: 'center',
                                  }}
                                >
                                  <div style={{ fontSize: '10px', color: 'var(--text-secondary)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {entry.name}
                                  </div>
                                  <div style={{ fontSize: '11px', color: 'var(--cms-text, #0f172a)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                    {formatCurrency(Number(entry.value || 0))}
                                  </div>
                                </div>
                              );
                            }}
                          />
                        )}
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="cashier-breakdown-center">
                      <strong>{formatCurrency(paymentBreakdown.totalSales).split('.')[0]}</strong>
                      <small>Today&apos;s Sales</small>
                    </div>
                  </div>
                  <div className="cashier-breakdown-legend">
                    {chartSlices.map((item) => (
                      <div key={item.name} className="cashier-breakdown-legend-item">
                        <span className="cashier-breakdown-dot" style={{ backgroundColor: item.color }} />
                        <div className="cashier-breakdown-legend-text">
                          <span>{item.name} ({item.pct}%)</span>
                          <strong>{formatCurrency(item.value)}</strong>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </section>

          <TopSellingItems items={topSelling} loading={loading} />

          <SalesAnalyticsChart salesData={salesData} loading={loading} />

          <CanteenStaffCards basePath="/cashier-dashboard" />
        </div>
      </>}

      {currentIncomingOrder && (() => {
        const incomingOrderId = currentIncomingOrder.id || currentIncomingOrder.orderId;
        const incomingMethod = String(currentIncomingOrder.payment?.method || currentIncomingOrder.paymentMethod || '');
        const incomingMethodUpper = incomingMethod.toUpperCase();
        const isUpiOrder = incomingMethodUpper.includes('UPI') || incomingMethodUpper.includes('QR');
        const isReviewingUpi = isUpiOrder && String(upiReviewOrderId) === String(incomingOrderId);
        const reviewSource = upiReviewDetail || currentIncomingOrder;
        const rawNotes = String(reviewSource.notes || reviewSource.cookingNotes || currentIncomingOrder.notes || '');
        const proofUrl =
          reviewSource.payment?.paymentScreenshot ||
          reviewSource.paymentScreenshot ||
          currentIncomingOrder.payment?.paymentScreenshot ||
          currentIncomingOrder.paymentScreenshot ||
          (rawNotes.includes('[Proof:') ? rawNotes.split('[Proof:')[1].split(']')[0].trim() : null);
        const txnRef =
          reviewSource.payment?.transactionId ||
          reviewSource.transactionId ||
          currentIncomingOrder.payment?.transactionId ||
          currentIncomingOrder.transactionId ||
          '';

        return (
          <aside className="cashier-incoming-modal" role="dialog" aria-label="Incoming customer order">
            <div className="cashier-incoming-head">
              <div className="cashier-incoming-title">
                <BellRing size={15} />
                <span>
                  {isReviewingUpi
                    ? `Verify UPI • ${currentIncomingOrder.token || currentIncomingOrder.orderId || ''}`
                    : `New Order ${currentIncomingOrder.token || currentIncomingOrder.orderId || ''}`}
                </span>
              </div>
              {isReviewingUpi ? (
                <button
                  type="button"
                  onClick={() => setUpiReviewOrderId(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: '2px 4px'
                  }}
                >
                  Back
                </button>
              ) : placedOrdersQueue.length > 1 ? (
                <span className="cashier-incoming-badge">1 of {placedOrdersQueue.length} pending</span>
              ) : null}
            </div>
            <div className="cashier-incoming-meta">
              <strong>
                {(typeof currentIncomingOrder.customer === 'object'
                  ? currentIncomingOrder.customer?.name || currentIncomingOrder.customer?.fullName
                  : currentIncomingOrder.customer) || currentIncomingOrder.customerName || 'Customer'}
              </strong>
              <span>{incomingMethod || 'Counter Cash'}</span>
            </div>

            {isReviewingUpi ? (
              <>
                {txnRef && (
                  <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                    <strong>UTR / Ref:</strong> <span style={{ fontFamily: 'monospace' }}>{txnRef}</span>
                  </div>
                )}
                <div style={{ border: '1px solid var(--border-color)', borderRadius: '10px', padding: '6px', backgroundColor: 'var(--bg-app)', textAlign: 'center', minHeight: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {upiReviewLoading ? (
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Loading payment receipt…</span>
                  ) : proofUrl ? (
                    <SafeImage
                      src={proofUrl}
                      alt="UPI Payment Receipt"
                      style={{ maxWidth: '100%', maxHeight: '175px', objectFit: 'contain', borderRadius: '6px' }}
                    />
                  ) : (
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No payment receipt screenshot provided.</span>
                  )}
                </div>
                <div className="cashier-incoming-total">
                  <span>Order Total</span>
                  <strong>{formatCurrency(currentIncomingOrder.totalAmount || currentIncomingOrder.total || 0)}</strong>
                </div>
                <div className="cashier-incoming-actions">
                  <button
                    type="button"
                    className="cashier-incoming-reject"
                    disabled={Boolean(actionOrderId)}
                    onClick={() => handleRejectOrder(currentIncomingOrder)}
                  >
                    <X size={14} /> Reject
                  </button>
                  <button
                    type="button"
                    className="cashier-incoming-accept"
                    disabled={Boolean(actionOrderId)}
                    onClick={() => handleAcceptOrder(currentIncomingOrder)}
                  >
                    <Check size={14} /> {actionOrderId ? 'Updating…' : 'Accept'}
                  </button>
                </div>
              </>
            ) : (
              <>
                {incomingCarouselItems.length > 0 && (() => {
                  const safeIdx = incomingSlideIndex < incomingCarouselItems.length ? incomingSlideIndex : 0;
                  const activeItem = incomingCarouselItems[safeIdx];
                  const hasMultiple = incomingCarouselItems.length > 1;
                  return (
                    <div>
                      <div
                        className="cashier-incoming-carousel"
                        onClick={() => setPreviewOrderItemsOpen(true)}
                        title="Click to view order items"
                        style={{ cursor: 'pointer' }}
                      >
                        {activeItem.imageUrl ? (
                          <SafeImage
                            src={activeItem.imageUrl}
                            alt={activeItem.name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <div className="cashier-incoming-carousel-fallback">
                            <UtensilsCrossed size={22} />
                            <span>No dish image</span>
                          </div>
                        )}

                        {hasMultiple && (
                          <>
                            <button
                              type="button"
                              className="cashier-incoming-carousel-nav prev"
                              aria-label="Previous dish"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIncomingSlideIndex((prev) => (prev - 1 + incomingCarouselItems.length) % incomingCarouselItems.length);
                              }}
                            >
                              <ChevronLeft size={14} />
                            </button>
                            <button
                              type="button"
                              className="cashier-incoming-carousel-nav next"
                              aria-label="Next dish"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIncomingSlideIndex((prev) => (prev + 1) % incomingCarouselItems.length);
                              }}
                            >
                              <ChevronRight size={14} />
                            </button>
                          </>
                        )}

                        <div className="cashier-incoming-carousel-caption">
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{activeItem.name}</span>
                          {hasMultiple && (
                            <span style={{ flexShrink: 0, fontSize: '10.5px', opacity: 0.9 }}>
                              {safeIdx + 1}/{incomingCarouselItems.length}
                            </span>
                          )}
                        </div>
                      </div>

                      {hasMultiple && (
                        <div className="cashier-incoming-carousel-dots">
                          {incomingCarouselItems.map((slide, i) => (
                            <button
                              key={slide.key}
                              type="button"
                              aria-label={`Show ${slide.name}`}
                              className={`cashier-incoming-carousel-dot ${i === safeIdx ? 'is-active' : ''}`}
                              onClick={() => setIncomingSlideIndex(i)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                <div className="cashier-incoming-items">
                  {Array.isArray(currentIncomingOrder.items) && currentIncomingOrder.items.length > 0 ? (
                    currentIncomingOrder.items.map((item, idx) => {
                      const qty = Number(item.quantity ?? item.qty ?? 1) || 1;
                      const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
                      const lineTotal = Number(item.totalPrice ?? item.subtotal ?? (unitPrice * qty));
                      return (
                        <div key={item.id || item.menuItemId || idx} className="cashier-incoming-item-row">
                          <span>{qty}× {item.name || item.itemName || 'Item'}</span>
                          <strong>{formatCurrency(lineTotal)}</strong>
                        </div>
                      );
                    })
                  ) : (
                    <div className="cashier-incoming-item-row">
                      <span>{currentIncomingOrder.itemCount || 1} Item(s)</span>
                      <strong>{formatCurrency(currentIncomingOrder.totalAmount || currentIncomingOrder.total || 0)}</strong>
                    </div>
                  )}
                </div>
                <div className="cashier-incoming-total">
                  <span>Total</span>
                  <strong>{formatCurrency(currentIncomingOrder.totalAmount || currentIncomingOrder.total || 0)}</strong>
                </div>
                {isUpiOrder ? (
                  <div className="cashier-incoming-actions" style={{ gridTemplateColumns: '1fr' }}>
                    <button
                      type="button"
                      className="cashier-incoming-accept"
                      disabled={Boolean(actionOrderId)}
                      onClick={() => handleOpenUpiReview(currentIncomingOrder)}
                    >
                      Review Payment
                    </button>
                  </div>
                ) : (
                  <div className="cashier-incoming-actions">
                    <button
                      type="button"
                      className="cashier-incoming-reject"
                      disabled={Boolean(actionOrderId)}
                      onClick={() => handleRejectOrder(currentIncomingOrder)}
                    >
                      <X size={14} /> Reject
                    </button>
                    <button
                      type="button"
                      className="cashier-incoming-accept"
                      disabled={Boolean(actionOrderId)}
                      onClick={() => handleAcceptOrder(currentIncomingOrder)}
                    >
                      <Check size={14} /> {actionOrderId ? 'Updating…' : 'Accept'}
                    </button>
                  </div>
                )}
              </>
            )}
          </aside>
        );
      })()}

      <Modal
        isOpen={Boolean(previewOrderItemsOpen && currentIncomingOrder)}
        onClose={() => setPreviewOrderItemsOpen(false)}
        title={`Order Items • ${currentIncomingOrder?.token || currentIncomingOrder?.orderId || ''}`}
        subtitle={
          currentIncomingOrder
            ? `${(typeof currentIncomingOrder.customer === 'object'
                ? currentIncomingOrder.customer?.name || currentIncomingOrder.customer?.fullName
                : currentIncomingOrder.customer) || currentIncomingOrder.customerName || 'Customer'} • ${currentIncomingOrder.payment?.method || currentIncomingOrder.paymentMethod || 'Counter Cash'}`
            : ''
        }
        respectNavbar={true}
        maxWidth="440px"
        footer={
          <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700 }}>
            <span>Total: {formatCurrency(currentIncomingOrder?.totalAmount || currentIncomingOrder?.total || 0)}</span>
            <button
              type="button"
              onClick={() => setPreviewOrderItemsOpen(false)}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Close
            </button>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {(Array.isArray(currentIncomingOrder?.items) ? currentIncomingOrder.items : []).map((item, idx) => {
            const qty = Number(item.quantity ?? item.qty ?? 1) || 1;
            const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
            const lineTotal = Number(item.totalPrice ?? item.subtotal ?? (unitPrice * qty));
            const itemId = item?.menuItemId ?? item?.itemId ?? item?.id ?? '';
            const itemName = String(item?.name || item?.itemName || 'Item').trim();
            const imgSrc =
              item?.imageUrl ||
              item?.image ||
              item?.photoUrl ||
              (itemId ? menuImageMap.byId[String(itemId)] : '') ||
              menuImageMap.byName[itemName.toLowerCase()] ||
              '';

            return (
              <div
                key={item.id || item.menuItemId || idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '8px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-app)'
                }}
              >
                <div style={{ width: '44px', height: '44px', borderRadius: '8px', overflow: 'hidden', flexShrink: 0, backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {imgSrc ? (
                    <SafeImage src={imgSrc} alt={itemName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <UtensilsCrossed size={16} style={{ color: 'var(--text-muted)' }} />
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {itemName}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                    Qty: <strong>{qty}</strong>
                  </div>
                </div>
                <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                  {formatCurrency(lineTotal)}
                </div>
              </div>
            );
          })}
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(selectedQueueOrder)}
        onClose={() => setSelectedQueueOrder(null)}
        title={`Order Details • ${selectedQueueOrder?.token || selectedQueueOrder?.orderId || ''}`}
        subtitle={
          selectedQueueOrder
            ? `${(typeof selectedQueueOrder.customer === 'object'
                ? selectedQueueOrder.customer?.name || selectedQueueOrder.customer?.fullName
                : selectedQueueOrder.customer) || selectedQueueOrder.customerName || 'Walk-in / Counter Order'} • ${selectedQueueOrder.status || 'Pending'}`
            : ''
        }
        respectNavbar={true}
        maxWidth="460px"
        footer={
          <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700 }}>
            <span>Total: {formatCurrency(selectedQueueOrder?.totalAmount || selectedQueueOrder?.total || 0)}</span>
            <button
              type="button"
              onClick={() => setSelectedQueueOrder(null)}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Close
            </button>
          </div>
        }
      >
        {selectedQueueOrder && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '6px 10px', padding: '8px 10px', borderRadius: '8px', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)', fontSize: '11.5px' }}>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Order ID: </span>
                <strong style={{ fontFamily: 'monospace' }}>{selectedQueueOrder.id || selectedQueueOrder.orderId || '—'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Payment: </span>
                <strong>{selectedQueueOrder.payment?.method || selectedQueueOrder.paymentMethod || 'Counter Cash'}</strong>
                {selectedQueueOrder.payment?.status ? ` (${selectedQueueOrder.payment.status})` : ''}
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Status: </span>
                <strong>{selectedQueueOrder.status || 'Pending'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Time: </span>
                <strong>
                  {(() => {
                    const timelineList = Array.isArray(selectedQueueOrder.timeline) ? selectedQueueOrder.timeline : [];
                    const placedEntry = timelineList.find(
                      (t) => String(t?.status || '').trim().toLowerCase() === 'placed'
                    );
                    if (placedEntry?.timestamp) {
                      return placedEntry.timestamp;
                    }
                    const rawTs = selectedQueueOrder.orderDate || selectedQueueOrder.createdAt;
                    return rawTs ? formatTimeIST(rawTs) : '—';
                  })()}
                </strong>
              </div>
            </div>

            {queueOrderDetailLoading && (!Array.isArray(selectedQueueOrder.items) || selectedQueueOrder.items.length === 0) ? (
              <div style={{ padding: '16px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                Loading order items…
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                {(Array.isArray(selectedQueueOrder.items) ? selectedQueueOrder.items : []).map((item, idx) => {
                  const qty = Number(item.quantity ?? item.qty ?? 1) || 1;
                  const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
                  const lineTotal = Number(item.totalPrice ?? item.subtotal ?? (unitPrice * qty));
                  const itemId = item?.menuItemId ?? item?.itemId ?? item?.id ?? '';
                  const itemName = String(item?.name || item?.itemName || 'Item').trim();
                  const imgSrc =
                    item?.imageUrl ||
                    item?.image ||
                    item?.photoUrl ||
                    (itemId ? menuImageMap.byId[String(itemId)] : '') ||
                    menuImageMap.byName[itemName.toLowerCase()] ||
                    '';

                  return (
                    <div
                      key={item.id || item.menuItemId || idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '7px 8px',
                        borderRadius: '9px',
                        border: '1px solid var(--border-color)',
                        backgroundColor: 'var(--bg-app)'
                      }}
                    >
                      <div style={{ width: '40px', height: '40px', borderRadius: '7px', overflow: 'hidden', flexShrink: 0, backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {imgSrc ? (
                          <SafeImage src={imgSrc} alt={itemName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <UtensilsCrossed size={15} style={{ color: 'var(--text-muted)' }} />
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {itemName}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          Qty: <strong>{qty}</strong> × {formatCurrency(unitPrice)}
                        </div>
                      </div>
                      <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                        {formatCurrency(lineTotal)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>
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
