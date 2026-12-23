/**
 * Canteen Staff Order Service
 * Pure live backend API integration with .NET 8 Web API.
 * No mock data, no localStorage caching, no simulated fallbacks.
 */

import { apiClient, API_ENDPOINTS } from '../../../services/api';
import { ORDER_STATUS } from '../../../constants/appConstants';
import { notifyOrderStatusUpdated } from '../../../utils/orderSync';
import {
  formatTimeIST,
  getIstDateString,
  isSameIstDate,
  getServerNowMs,
  isValidOrderTimestamp,
  parseOrderTimestamp,
  toCanonicalUtcIso
} from '../../../utils/formatters';

const extractValidTimestamp = (...candidates) => {
  for (const val of candidates) {
    if (isValidOrderTimestamp(val)) {
      return val;
    }
  }
  return null;
};

const extractTimelineEventTimestamp = (tl) => {
  if (!tl || typeof tl !== 'object') return null;
  const rawTs = tl.timestamp ?? tl.Timestamp;
  const isoFromTs =
    typeof rawTs === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawTs.trim())
      ? rawTs.trim()
      : null;

  return extractValidTimestamp(
    tl.fullTimestamp,
    tl.FullTimestamp,
    tl.occurredAt,
    tl.OccurredAt,
    tl.createdAt,
    tl.CreatedAt,
    tl.updatedAt,
    tl.UpdatedAt,
    tl.timestampUtc,
    tl.TimestampUtc,
    tl.recordedAt,
    tl.RecordedAt,
    tl.changedAt,
    tl.ChangedAt,
    tl.at,
    tl.At,
    tl.eventTime,
    tl.EventTime,
    tl.dateTime,
    tl.DateTime,
    isoFromTs,
    tl.date,
    tl.Date
  );
};

const combineIstDateAndTimeLabel = (timeLabel, baseDateVal) => {
  if (!timeLabel || !baseDateVal || typeof timeLabel !== 'string') return null;
  const trimmed = timeLabel.trim();
  const m = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) return null;
  const baseDateStr = getIstDateString(baseDateVal);
  if (!baseDateStr) return null;

  let hrs = parseInt(m[1], 10);
  const mins = parseInt(m[2], 10);
  const secs = m[3] ? parseInt(m[3], 10) : 0;
  const ampm = m[4] ? m[4].toUpperCase() : '';
  if (ampm === 'PM' && hrs < 12) hrs += 12;
  if (ampm === 'AM' && hrs === 12) hrs = 0;
  if (hrs > 23 || mins > 59 || secs > 59) return null;

  const iso = `${baseDateStr}T${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}+05:30`;
  return toCanonicalUtcIso(iso);
};

const extractElapsedSecondsField = (raw) => {
  if (!raw || typeof raw !== 'object') return 0;
  const candidate =
    raw.elapsedSeconds ??
    raw.ElapsedSeconds ??
    raw.elapsed_seconds ??
    raw.elapsedPrepSeconds ??
    raw.prepElapsedSeconds ??
    raw.preparationElapsedSeconds ??
    0;
  const parsed = Number(candidate);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
};

const unwrapOrderEntity = (response) =>
  response?.data?.order ??
  response?.data?.item ??
  response?.data ??
  response?.order ??
  response?.item ??
  response;

const emitOrderStatusBroadcast = (_orderId, _canonicalStatus, updatedOrder) => {
  if (typeof window === 'undefined' || !updatedOrder) return;
  notifyOrderStatusUpdated(updatedOrder);
};

// Runtime in-memory bridge (zero localStorage) so route transitions between Order Management
// and KDS preserve freshly resolved preparation timestamps within the same authenticated session.
const sessionPrepMetaCache = new Map();

export const getSessionPrepMeta = (orderId) => {
  const key = String(orderId ?? '').trim();
  return key ? sessionPrepMetaCache.get(key) || null : null;
};

export const setSessionPrepMeta = (orderId, meta = {}) => {
  const key = String(orderId ?? '').trim();
  if (!key || !meta || typeof meta !== 'object') return;
  const prev = sessionPrepMetaCache.get(key) || {};
  sessionPrepMetaCache.set(key, {
    prepStartedAt: meta.prepStartedAt || prev.prepStartedAt || null,
    prepCompletedAt: meta.prepCompletedAt || prev.prepCompletedAt || null,
    prepDurationSeconds: meta.prepDurationSeconds ?? prev.prepDurationSeconds ?? 0,
    prepDurationFormatted: meta.prepDurationFormatted || prev.prepDurationFormatted || ''
  });
};

export const clearSessionPrepMeta = () => {
  sessionPrepMetaCache.clear();
};

export const formatDurationHMS = (totalSeconds) => {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const inFlightStartPrepMap = new Map();

const extractPositiveMinutes = (obj) => {
  if (!obj || typeof obj !== 'object') return null;
  const rawVal =
    obj.preparationTimeMinutes ??
    obj.PreparationTimeMinutes ??
    obj.prepTimeMinutes ??
    obj.PrepTimeMinutes ??
    obj.preparationTime ??
    obj.PreparationTime ??
    obj.prepTime ??
    obj.PrepTime ??
    obj.estimatedPrepTime ??
    obj.EstimatedPrepTime ??
    obj.estimatedPrepMinutes ??
    obj.EstimatedPrepMinutes ??
    obj.cookingTime ??
    obj.CookingTime ??
    obj.slaMinutes ??
    obj.SlaMinutes ??
    null;
  const parsed = Number(rawVal);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

/**
 * Safely parses and normalizes outlet ID to positive integer for backend model binding.
 */
export const cleanOutletId = (raw) => {
  if (raw === null || raw === undefined || raw === 'all' || raw === 'ALL' || raw === '') return undefined;
  if (typeof raw === 'number' && !isNaN(raw) && raw > 0) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const num = parseInt(trimmed, 10);
      return num > 0 ? num : undefined;
    }
    const match = trimmed.match(/\d+/);
    if (match) {
      const num = parseInt(match[0], 10);
      return num > 0 ? num : undefined;
    }
  }
  return undefined;
};

/**
 * Normalizes backend order status values to standard contract
 */
export const normalizeOrderStatus = (rawStatus) => {
  if (!rawStatus) return ORDER_STATUS.PLACED;
  const s = String(rawStatus).trim().toLowerCase();
  if (s === 'placed' || s === 'new') return ORDER_STATUS.PLACED;
  if (s === 'accepted') return ORDER_STATUS.ACCEPTED;
  if (
    s === 'preparing' ||
    s === 'cooking' ||
    s === 'in_progress' ||
    s === 'preparation started' ||
    s === 'preparation_started' ||
    s === 'prep started'
  ) {
    return ORDER_STATUS.PREPARING;
  }
  if (s === 'ready for pickup' || s === 'ready_for_pickup' || s === 'ready') return ORDER_STATUS.READY_FOR_PICKUP;
  if (s === 'collected' || s === 'completed') return 'Collected';
  if (s === 'cancelled' || s === 'canceled' || s === 'rejected') return ORDER_STATUS.CANCELLED;
  if (s === 'refunded') return ORDER_STATUS.REFUNDED;
  return rawStatus;
};

export const isStatusPlaced = (status) => {
  const s = String(status || '').trim().toLowerCase();
  return s === 'placed' || s === 'new';
};

export const isStatusAccepted = (status) => {
  const s = String(status || '').trim().toLowerCase();
  return s === 'accepted';
};

export const isStatusPreparing = (status) => {
  const s = String(status || '').trim().toLowerCase();
  return (
    s === 'preparing' ||
    s === 'cooking' ||
    s === 'in_progress' ||
    s === 'preparation started' ||
    s === 'preparation_started' ||
    s === 'prep started'
  );
};

export const isStatusReady = (status) => {
  const s = String(status || '').trim().toLowerCase();
  return s === 'ready for pickup' || s === 'ready_for_pickup' || s === 'ready';
};

export const isStatusCompleted = (status) => {
  const s = String(status || '').trim().toLowerCase();
  return s === 'completed' || s === 'collected';
};

export const isStatusCancelled = (status) => {
  const s = String(status || '').trim().toLowerCase();
  return s === 'cancelled' || s === 'canceled' || s === 'rejected' || s === 'refunded';
};

/**
 * Verifies whether an order has been approved/accepted by the Cashier for Canteen Staff visibility.
 * Orders still in Placed state or cancelled/rejected prior to Cashier acceptance are excluded.
 */
export const isOrderApprovedForStaff = (order) => {
  if (!order || typeof order !== 'object') return false;
  if (isStatusPlaced(order.status)) return false;

  if (isStatusCancelled(order.status)) {
    if (order.acceptedAt || order.preparingAt || order.prepStartedAt || order.readyAt || order.collectedAt) {
      return true;
    }
    const timeline = Array.isArray(order.timeline) ? order.timeline : [];
    return timeline.some((t) => {
      const st = String(t?.status || '').trim().toLowerCase();
      return (
        st === 'accepted' ||
        st === 'approved' ||
        st === 'preparing' ||
        st === 'cooking' ||
        st === 'in_progress' ||
        st === 'ready for pickup' ||
        st === 'ready_for_pickup' ||
        st === 'ready' ||
        st === 'collected' ||
        st === 'completed'
      );
    });
  }

  return (
    isStatusAccepted(order.status) ||
    isStatusPreparing(order.status) ||
    isStatusReady(order.status) ||
    isStatusCompleted(order.status)
  );
};

/**
 * Verifies if an order was collected/completed on the current local IST business date.
 * Does NOT count orders from previous dates as collected today.
 */
export const isOrderCompletedToday = (order) => {
  if (!order) return false;
  if (!isStatusCompleted(order.status)) return false;

  if (order.completedAt) {
    return isSameIstDate(order.completedAt);
  }

  if (order.updatedAt) {
    return isSameIstDate(order.updatedAt);
  }

  if (Array.isArray(order.timeline)) {
    const entry = order.timeline.find((t) => isStatusCompleted(t.status));
    if (entry?.date) return isSameIstDate(entry.date);
    if (entry?.fullTimestamp) return isSameIstDate(entry.fullTimestamp);
    if (entry?.createdAt) return isSameIstDate(entry.createdAt);
  }

  const ordDate = order.orderDate || order.createdAt;
  if (ordDate && isSameIstDate(ordDate)) {
    return true;
  }

  return false;
};

/**
 * Normalizes backend order payload into consistent shape expected by UI components.
 * Supports both PascalCase (.NET DTOs) and camelCase properties.
 */
export const normalizeOrder = (raw) => {
  if (!raw || typeof raw !== 'object') return raw;

  const id = raw.id ?? raw.Id ?? raw.orderId ?? raw.OrderId ?? '';
  const token = raw.token ?? raw.Token ?? raw.orderToken ?? (id ? `T-${String(id).slice(-3)}` : '');
  const orderNumber = raw.orderNumber ?? raw.OrderNumber ?? raw.orderCode ?? (id ? `ORD-${id}` : '');
  const status = normalizeOrderStatus(raw.status ?? raw.Status ?? raw.newStatus ?? raw.NewStatus ?? ORDER_STATUS.PLACED);
  const orderType = raw.orderType ?? raw.OrderType ?? 'Pickup';
  const orderDate = raw.orderDate ?? raw.OrderDate ?? raw.createdAt ?? raw.CreatedAt ?? null;
  const createdAt = raw.createdAt ?? raw.CreatedAt ?? orderDate;

  const rawCustomer = raw.customer ?? raw.Customer ?? {};
  const customer = {
    name: rawCustomer.name ?? rawCustomer.fullName ?? raw.customerName ?? raw.CustomerName ?? 'Customer',
    role: rawCustomer.role ?? raw.customerRole ?? raw.CustomerRole ?? '',
    rollNo: rawCustomer.rollNo ?? rawCustomer.rollNumber ?? raw.rollNo ?? raw.rollNumber ?? raw.RollNo ?? '—',
    phone: rawCustomer.phone ?? raw.customerPhone ?? raw.CustomerPhone ?? raw.phone ?? '—',
    email: rawCustomer.email ?? raw.customerEmail ?? raw.CustomerEmail ?? raw.email ?? '—'
  };

  const rawItems = raw.items ?? raw.Items ?? raw.orderItems ?? raw.OrderItems ?? [];
  const items = (Array.isArray(rawItems) ? rawItems : []).map((item) => ({
    id: item.id ?? item.Id ?? item.itemId ?? item.menuItemId,
    name: item.name ?? item.Name ?? item.itemName ?? item.ItemName ?? 'Food Item',
    imageUrl: item.imageUrl ?? item.ImageUrl ?? item.image ?? item.Image ?? item.photoUrl ?? item.photo ?? null,
    menuItemId: item.menuItemId ?? item.MenuItemId ?? item.itemId ?? item.id ?? null,
    quantity: Number(item.quantity ?? item.Quantity ?? item.qty ?? item.Qty ?? 1),
    price: Number(item.price ?? item.Price ?? item.unitPrice ?? item.UnitPrice ?? 0),
    variant: item.variant ?? item.Variant ?? item.variantName ?? item.notes ?? '',
    category: item.category ?? item.Category ?? '',
    categoryId: item.categoryId ?? item.CategoryId ?? null,
    stationId: item.stationId ?? item.StationId ?? null,
    preparationTimeMinutes: extractPositiveMinutes(item)
  }));

  const rawTimeline = raw.timeline ?? raw.Timeline ?? raw.orderTimelines ?? raw.OrderTimelines ?? [];
  const hasRealTimeline = Array.isArray(rawTimeline) && rawTimeline.length > 0;
  const timeline = hasRealTimeline
    ? rawTimeline.map((tl) => {
      const rawTs = tl.timestamp ?? tl.Timestamp;
      const fullTimestamp =
        extractTimelineEventTimestamp(tl) ||
        combineIstDateAndTimeLabel(rawTs, orderDate || createdAt);
      return {
        status: normalizeOrderStatus(tl.status ?? tl.Status ?? status),
        timestamp: rawTs ?? (fullTimestamp ? formatTimeIST(fullTimestamp) : '—'),
        note: tl.note ?? tl.Note ?? '',
        operator: tl.operator ?? tl.Operator ?? 'Staff',
        fullTimestamp
      };
    })
    : [];

  const totalAmount = Number(raw.totalAmount ?? raw.TotalAmount ?? raw.total ?? 0);
  const rawPayment = raw.payment ?? raw.Payment ?? {};
  const paymentStatus = raw.paymentStatus ?? raw.PaymentStatus ?? rawPayment.status ?? '—';
  const paymentMethod = raw.paymentMethod ?? raw.PaymentMethod ?? rawPayment.method ?? '—';
  const payment = {
    method: paymentMethod,
    status: paymentStatus,
    transactionId: rawPayment.transactionId ?? rawPayment.TransactionId ?? raw.transactionId ?? raw.TransactionId ?? raw.utrNumber ?? raw.UtrNumber ?? '',
    paymentScreenshot: rawPayment.paymentScreenshot ?? rawPayment.PaymentScreenshot ?? rawPayment.proofUrl ?? rawPayment.ProofUrl ?? raw.paymentScreenshot ?? raw.PaymentScreenshot ?? raw.proofUrl ?? raw.ProofUrl ?? null
  };

  let completedAt = raw.completedAt ?? raw.CompletedAt ?? null;
  if (!completedAt && isStatusCompleted(status)) {
    if (raw.updatedAt && isSameIstDate(raw.updatedAt)) {
      completedAt = raw.updatedAt;
    } else if (orderDate && isSameIstDate(orderDate)) {
      completedAt = orderDate;
    }
  }

  let collectedAt = raw.collectedAt ?? raw.CollectedAt ?? completedAt;
  if (Array.isArray(timeline)) {
    for (const t of timeline) {
      if (t.note && t.note.includes('ORDER_COLLECTED:')) {
        const m = t.note.match(/ORDER_COLLECTED:([^\s;]+)/);
        if (m && m[1]) {
          collectedAt = m[1];
          break;
        }
      }
    }
  }

  let acceptedAt = raw.acceptedAt ?? raw.AcceptedAt ?? null;
  if (!acceptedAt && Array.isArray(timeline)) {
    for (const t of timeline) {
      if (t.note && t.note.includes('ORDER_ACCEPTED:')) {
        const m = t.note.match(/ORDER_ACCEPTED:([^\s;]+)/);
        if (m && m[1]) {
          acceptedAt = m[1];
          break;
        }
      }
      if (String(t.status).toLowerCase() === 'accepted' && (t.fullTimestamp || t.timestamp)) {
        acceptedAt = t.fullTimestamp || t.timestamp;
      }
    }
  }

  const refNowMs = getServerNowMs();

  let rawPrepStartedAt = extractValidTimestamp(
    raw.preparationStartedAt,
    raw.PreparationStartedAt,
    raw.preparation_started_at,
    raw.preparationStartTime,
    raw.PreparationStartTime,
    raw.prepStartedAt,
    raw.PrepStartedAt,
    raw.prep_started_at,
    raw.preparingAt,
    raw.PreparingAt,
    raw.preparing_at,
    raw.startedPreparingAt,
    raw.started_preparing_at,
    raw.cookingStartedAt,
    raw.cooking_started_at,
    raw.kitchenStartedAt,
    raw.KitchenStartedAt,
    raw.kdsStartedAt,
    raw.startedAt,
    raw.StartedAt
  );

  if (!rawPrepStartedAt && hasRealTimeline) {
    for (const t of timeline) {
      if (t.note && t.note.includes('PREP_STARTED:')) {
        const match = t.note.match(/PREP_STARTED:([^\s;]+)/);
        if (match && match[1] && isValidOrderTimestamp(match[1])) {
          rawPrepStartedAt = match[1];
          break;
        }
      }
      if (isStatusPreparing(t.status) && t.fullTimestamp && isValidOrderTimestamp(t.fullTimestamp)) {
        rawPrepStartedAt = t.fullTimestamp;
        break;
      }
      if (t.note && t.note.includes('PREP_COMPLETED:')) {
        const startMatch = t.note.match(/start=([^\s;]+)/);
        if (startMatch && startMatch[1] && isValidOrderTimestamp(startMatch[1])) {
          rawPrepStartedAt = startMatch[1];
          break;
        }
      }
    }
  }

  if (!rawPrepStartedAt && isStatusPreparing(status)) {
    const elapsedSecs = extractElapsedSecondsField(raw);
    if (elapsedSecs > 0) {
      rawPrepStartedAt = new Date(refNowMs - elapsedSecs * 1000).toISOString();
    } else {
      const rawUpdatedAt = extractValidTimestamp(
        raw.updatedAt,
        raw.UpdatedAt,
        raw.modifiedAt,
        raw.ModifiedAt,
        raw.statusUpdatedAt,
        raw.StatusUpdatedAt
      );
      if (rawUpdatedAt) {
        const updatedObj = parseOrderTimestamp(rawUpdatedAt, refNowMs);
        const createdObj = parseOrderTimestamp(createdAt, refNowMs);
        if (updatedObj && (!createdObj || updatedObj.getTime() > createdObj.getTime())) {
          rawPrepStartedAt = rawUpdatedAt;
        }
      }
    }
  }

  let rawPrepCompletedAt = extractValidTimestamp(
    raw.preparationCompletedAt,
    raw.PreparationCompletedAt,
    raw.preparation_completed_at,
    raw.prepCompletedAt,
    raw.PrepCompletedAt,
    raw.prep_completed_at,
    raw.readyForPickupAt,
    raw.ready_for_pickup_at,
    raw.readyAt,
    raw.ReadyAt,
    raw.ready_at,
    raw.preparationEndTime,
    raw.prepEndTime,
    raw.completedPrepAt
  );
  let prepDurationSeconds = Number(
    raw.prepDurationSeconds ??
    raw.preparationDurationSeconds ??
    raw.preparation_duration_seconds ??
    raw.durationSeconds ??
    raw.DurationSeconds ??
    0
  );
  let prepDurationFormatted = '';

  if (Array.isArray(timeline)) {
    for (const t of timeline) {
      if (t.note && t.note.includes('PREP_COMPLETED:')) {
        const durMatch = t.note.match(/duration=(\d+)s?/);
        if (durMatch && durMatch[1] && prepDurationSeconds <= 0) {
          prepDurationSeconds = parseInt(durMatch[1], 10);
        }
        const startMatch = t.note.match(/start=([^\s;]+)/);
        if (startMatch && startMatch[1] && !rawPrepStartedAt && isValidOrderTimestamp(startMatch[1])) {
          rawPrepStartedAt = startMatch[1];
        }
        const endMatch = t.note.match(/end=([^\s;]+)/);
        if (endMatch && endMatch[1] && !rawPrepCompletedAt && isValidOrderTimestamp(endMatch[1])) {
          rawPrepCompletedAt = endMatch[1];
        }
      } else if (!rawPrepCompletedAt && isStatusReady(t.status) && t.fullTimestamp && isValidOrderTimestamp(t.fullTimestamp)) {
        rawPrepCompletedAt = t.fullTimestamp;
      }
    }
  }

  if (!rawPrepCompletedAt && isStatusReady(status)) {
    const rawUpdatedAt = extractValidTimestamp(
      raw.updatedAt,
      raw.UpdatedAt,
      raw.modifiedAt,
      raw.ModifiedAt,
      raw.statusUpdatedAt,
      raw.StatusUpdatedAt
    );
    if (rawUpdatedAt) {
      const updatedObj = parseOrderTimestamp(rawUpdatedAt, refNowMs);
      const refStartObj = parseOrderTimestamp(rawPrepStartedAt || createdAt, refNowMs);
      if (updatedObj && (!refStartObj || updatedObj.getTime() >= refStartObj.getTime())) {
        rawPrepCompletedAt = rawUpdatedAt;
      }
    }
  }

  const prepStartedAt = toCanonicalUtcIso(rawPrepStartedAt, refNowMs);
  const prepCompletedAt = toCanonicalUtcIso(rawPrepCompletedAt, refNowMs);

  if (prepDurationSeconds <= 0 && prepStartedAt && prepCompletedAt) {
    const startObj = parseOrderTimestamp(prepStartedAt, refNowMs);
    const endObj = parseOrderTimestamp(prepCompletedAt, refNowMs);
    if (startObj && endObj) {
      prepDurationSeconds = Math.max(0, Math.floor((endObj.getTime() - startObj.getTime()) / 1000));
    }
  }

  if (prepDurationSeconds > 0 || (prepStartedAt && prepCompletedAt)) {
    prepDurationFormatted = formatDurationHMS(prepDurationSeconds);
  }

  const orderConfiguredMinutes = extractPositiveMinutes(raw);
  const itemConfiguredMinutesList = items
    .map((it) => it.preparationTimeMinutes)
    .filter((m) => Number.isFinite(m) && m > 0);
  const configuredPrepMinutes =
    orderConfiguredMinutes ??
    (itemConfiguredMinutesList.length > 0 ? Math.max(...itemConfiguredMinutesList) : null);

  const resolvedOutletId = cleanOutletId(raw.outletId ?? raw.OutletId) ?? raw.outletId ?? raw.OutletId ?? null;

  return {
    ...raw,
    id,
    token,
    orderNumber,
    status,
    orderType,
    orderDate,
    createdAt,
    customer,
    items,
    timeline,
    totalAmount,
    payment,
    paymentStatus,
    paymentMethod,
    outletId: resolvedOutletId,
    outletName: raw.outletName ?? raw.OutletName ?? '',
    notes: raw.notes ?? raw.Notes ?? '',
    acceptedAt,
    preparingAt: raw.preparingAt ?? raw.PreparingAt ?? null,
    readyAt: raw.readyAt ?? raw.ReadyAt ?? null,
    completedAt,
    collectedAt,
    cancelledAt: raw.cancelledAt ?? raw.CancelledAt ?? null,
    prepStartedAt,
    preparationStartedAt: prepStartedAt,
    prepCompletedAt,
    preparationCompletedAt: prepCompletedAt,
    prepDurationSeconds,
    prepDurationFormatted,
    configuredPrepMinutes
  };
};

export const staffOrderService = {
  formatDurationHMS,
  /**
   * GET /api/v1/canteen-orders
   * Retrieve all canteen orders from live backend API.
   * Propagates errors instead of returning empty fallback data.
   */
  getAllOrders: async (params = {}) => {
    const response = await apiClient.get(API_ENDPOINTS.ORDERS.BASE, params);
    const raw = response?.data ?? response;
    const list = Array.isArray(raw)
      ? raw
      : (Array.isArray(raw?.items) ? raw.items : (Array.isArray(raw?.orders) ? raw.orders : []));
    return list.map(normalizeOrder);
  },

  /**
   * GET /api/v1/canteen-orders/{id}
   * Get single order by ID from live backend API
   */
  getOrderById: async (orderId) => {
    const response = await apiClient.get(API_ENDPOINTS.ORDERS.BY_ID(orderId));
    const raw = response?.data ?? response;
    return normalizeOrder(raw);
  },

  /**
   * GET /api/v1/canteen-orders/kds
   * Retrieve active cooking tickets and station prep queue for Kitchen Display System
   */
  getKdsOrders: async (params = {}) => {
    const response = await apiClient.get(API_ENDPOINTS.ORDERS.KDS, params);
    const raw = response?.data ?? response;
    let rawList = [];
    if (Array.isArray(raw)) {
      rawList = raw;
    } else if (raw && typeof raw === 'object') {
      const grouped = [
        raw.items,
        raw.orders,
        raw.tickets,
        raw.activeQueue,
        raw.activeOrders,
        raw.preparingOrders,
        raw.preparing,
        raw.acceptedOrders,
        raw.accepted,
        raw.readyOrders,
        raw.readyForPickup,
        raw.ready
      ].filter(Array.isArray);
      rawList = grouped.flat();
    }

    const seenIds = new Set();
    const normalized = [];
    for (const entry of rawList) {
      const item = normalizeOrder(entry);
      const oid = String(item?.id ?? '');
      if (oid && seenIds.has(oid)) continue;
      if (oid) seenIds.add(oid);
      normalized.push(item);
    }
    return normalized;
  },

  /**
   * GET /api/v1/canteen-categories & GET /api/v1/canteen-menu
   * Backend OrdersController does not define /canteen-orders/stations (which previously
   * matched /canteen-orders/{id} with id="stations"). Derive live kitchen prep stations
   * directly from active database food categories and outlet menu items.
   */
  getKitchenStationData: async (params = {}) => {
    const cleanOutId = cleanOutletId(params.outletId);
    const menuParams = cleanOutId ? { outletId: cleanOutId } : {};

    const [catResponse, menuResponse] = await Promise.all([
      apiClient.get(API_ENDPOINTS.CATEGORIES.BASE),
      apiClient.get(API_ENDPOINTS.MENU.BASE, menuParams)
    ]);

    const rawCategories = catResponse?.data ?? catResponse;
    const categoryList = Array.isArray(rawCategories)
      ? rawCategories
      : (Array.isArray(rawCategories?.items) ? rawCategories.items : (Array.isArray(rawCategories?.categories) ? rawCategories.categories : []));

    const rawMenu = menuResponse?.data ?? menuResponse;
    const menuList = Array.isArray(rawMenu)
      ? rawMenu
      : (Array.isArray(rawMenu?.items) ? rawMenu.items : []);

    const byMenuItemId = {};
    const byItemName = {};
    const prepMinutesByMenuItemId = {};
    const prepMinutesByItemName = {};
    const outletCategoryIds = new Set();

    menuList.forEach((m) => {
      const catId = m.categoryId ?? m.CategoryId;
      const itemId = m.id ?? m.Id ?? m.menuItemId;
      const itemName = (m.name ?? m.Name ?? '').trim().toLowerCase();
      const itemPrepMins = extractPositiveMinutes(m);
      if (itemPrepMins !== null) {
        if (itemId !== undefined && itemId !== null) {
          prepMinutesByMenuItemId[String(itemId)] = itemPrepMins;
        }
        if (itemName) {
          prepMinutesByItemName[itemName] = itemPrepMins;
        }
      }
      if (catId !== undefined && catId !== null) {
        const strCatId = String(catId);
        outletCategoryIds.add(strCatId);
        if (itemId !== undefined && itemId !== null) {
          byMenuItemId[String(itemId)] = strCatId;
        }
        if (itemName) {
          byItemName[itemName] = strCatId;
        }
      }
    });

    const activeCategories = categoryList
      .filter((c) => !c.status || String(c.status).toLowerCase() === 'active')
      .sort((a, b) => Number(a.displayOrder ?? 999) - Number(b.displayOrder ?? 999));

    const scopedCategories = cleanOutId
      ? activeCategories.filter((c) => outletCategoryIds.has(String(c.id ?? c.categoryId)))
      : activeCategories;

    const stations = (scopedCategories.length > 0 ? scopedCategories : activeCategories)
      .map((c) => ({
        id: String(c.id ?? c.categoryId ?? ''),
        name: c.name ?? c.categoryName ?? ''
      }))
      .filter((s) => s.id && s.name);

    return {
      stations,
      itemStationMap: { byMenuItemId, byItemName },
      itemPrepTimeMap: { byMenuItemId: prepMinutesByMenuItemId, byItemName: prepMinutesByItemName }
    };
  },

  /**
   * Retrieve configured kitchen preparation stations from live backend
   */
  getKitchenStations: async (params = {}) => {
    const { stations } = await staffOrderService.getKitchenStationData(params);
    return stations;
  },

  /**
   * GET /api/v1/canteen-orders/verify-pickup
   * Query backend to verify counter pickup token / order
   */
  verifyPickupHandover: async (tokenOrIdInput, targetOrderId = null) => {
    if (!tokenOrIdInput || !String(tokenOrIdInput).trim()) {
      throw new Error('Please enter a valid counter token (e.g., T-101) or Order ID.');
    }

    const query = String(tokenOrIdInput).trim();
    let orderData = null;
    if (targetOrderId) {
      const response = await apiClient.get(API_ENDPOINTS.ORDERS.BY_ID(targetOrderId));
      orderData = response?.data ?? response;
    } else {
      const response = await apiClient.get(API_ENDPOINTS.ORDERS.BASE, { searchTerm: query });
      const list = Array.isArray(response?.data) ? response.data : (Array.isArray(response) ? response : []);
      orderData = list.find((o) =>
        String(o.token || '').toLowerCase() === query.toLowerCase() ||
        String(o.orderId || o.id || '').toLowerCase() === query.toLowerCase()
      ) || list[0] || null;
    }

    if (!orderData || (typeof orderData === 'object' && Object.keys(orderData).length === 0)) {
      throw new Error(`No matching order found for token/ID "${tokenOrIdInput}". Please check the customer's receipt.`);
    }

    const normalized = normalizeOrder(orderData);

    if (isStatusCompleted(normalized.status)) {
      throw new Error(`Order #${normalized.token || normalized.id} has ALREADY been collected and completed! Duplicate pickup blocked.`);
    }

    if (isStatusCancelled(normalized.status)) {
      throw new Error(`Order #${normalized.token || normalized.id} was cancelled/refunded and cannot be collected.`);
    }

    return normalized;
  },

  /**
   * PATCH /api/v1/canteen-orders/{id}/status
   * Update order milestone status on live backend API
   */
  updateOrderStatus: async (orderId, newStatus, staffNote = '', operatorName = 'Staff', extraPayload = {}, options = {}) => {
    const canonicalStatus = normalizeOrderStatus(newStatus);
    const payload = {
      status: canonicalStatus,
      note: staffNote || undefined,
      operator: operatorName,
      ...(extraPayload && typeof extraPayload === 'object' ? extraPayload : {})
    };

    const response = await apiClient.patch(API_ENDPOINTS.ORDERS.UPDATE_STATUS(orderId), payload);
    const entity = unwrapOrderEntity(response);
    const safeRaw =
      entity && typeof entity === 'object'
        ? {
            id: entity.id ?? entity.Id ?? entity.orderId ?? entity.OrderId ?? orderId,
            status: entity.status ?? entity.Status ?? canonicalStatus,
            ...entity
          }
        : { id: orderId, status: canonicalStatus };
    const updatedOrder = normalizeOrder(safeRaw);
    if (isStatusCompleted(canonicalStatus)) {
      updatedOrder.completedAt = new Date(getServerNowMs()).toISOString();
    }

    if (!options?.skipBroadcast) {
      emitOrderStatusBroadcast(orderId, canonicalStatus, updatedOrder);
    }

    return updatedOrder;
  },

  /**
   * Order Workflow Shortcuts
   */
  acceptOrder: async (orderId, operatorName = 'Staff') => {
    const acceptedAt = new Date().toISOString();
    const updated = await staffOrderService.updateOrderStatus(
      orderId,
      ORDER_STATUS.ACCEPTED,
      `ORDER_ACCEPTED:${acceptedAt} by ${operatorName}`,
      operatorName
    );
    updated.acceptedAt = acceptedAt;
    return updated;
  },

  startOrderPreparation: async (orderId, operatorName = 'Kitchen Staff', existingOrder = null) => {
    const key = String(orderId ?? '').trim();
    if (!key) {
      throw new Error('Missing order ID for starting preparation.');
    }

    if (inFlightStartPrepMap.has(key)) {
      return inFlightStartPrepMap.get(key);
    }

    const requestPromise = (async () => {
      try {
        let currentOrder = existingOrder;
        if (!currentOrder) {
          currentOrder = await staffOrderService.getOrderById(orderId).catch(() => null);
        }

        // Do not re-transition or reset timer if already Preparing, Ready for Pickup, or Completed
        if (
          currentOrder &&
          (isStatusPreparing(currentOrder.status) ||
            isStatusReady(currentOrder.status) ||
            isStatusCompleted(currentOrder.status))
        ) {
          if (currentOrder.prepStartedAt) {
            setSessionPrepMeta(key, { prepStartedAt: currentOrder.prepStartedAt });
            emitOrderStatusBroadcast(orderId, currentOrder.status, currentOrder);
            return currentOrder;
          }
          const latest = await staffOrderService.getOrderById(orderId).catch(() => null);
          const resolved = latest || currentOrder;
          if (resolved?.prepStartedAt) {
            setSessionPrepMeta(key, { prepStartedAt: resolved.prepStartedAt });
          }
          emitOrderStatusBroadcast(orderId, resolved.status, resolved);
          return resolved;
        }

        // Validate order is currently Accepted before transitioning to Preparing
        if (currentOrder && !isStatusAccepted(currentOrder.status)) {
          throw new Error(
            `Order #${currentOrder.token || key} must be Accepted before starting preparation (current status: ${currentOrder.status}).`
          );
        }

        const startedAt = new Date(getServerNowMs()).toISOString();
        let updated;
        try {
          updated = await staffOrderService.updateOrderStatus(
            orderId,
            ORDER_STATUS.PREPARING,
            `PREP_STARTED:${startedAt} by ${operatorName}`,
            operatorName,
            {
              preparationStartedAt: startedAt,
              preparation_started_at: startedAt,
              prepStartedAt: startedAt
            },
            { skipBroadcast: true }
          );
        } catch (err) {
          const msg = String(err?.message || '');
          if (/invalid status transition/i.test(msg) || /already\s+preparing/i.test(msg)) {
            const latest = await staffOrderService.getOrderById(orderId).catch(() => null);
            if (
              latest &&
              (isStatusPreparing(latest.status) ||
                isStatusReady(latest.status) ||
                isStatusCompleted(latest.status))
            ) {
              if (latest.prepStartedAt) {
                setSessionPrepMeta(key, { prepStartedAt: latest.prepStartedAt });
              }
              emitOrderStatusBroadcast(orderId, latest.status, latest);
              return latest;
            }
          }
          throw err;
        }

        if (!updated?.prepStartedAt) {
          const detailed = await staffOrderService.getOrderById(orderId).catch(() => null);
          let resolvedStart = detailed?.prepStartedAt || null;

          if (!resolvedStart) {
            const kdsList = await staffOrderService.getKdsOrders().catch(() => []);
            const kdsMatch = Array.isArray(kdsList)
              ? kdsList.find((k) => String(k?.id ?? '') === key)
              : null;
            resolvedStart = kdsMatch?.prepStartedAt || null;
          }

          if (!resolvedStart) {
            const candidateUpdated = toCanonicalUtcIso(
              updated?.updatedAt ?? updated?.UpdatedAt,
              getServerNowMs()
            );
            const createdObj = parseOrderTimestamp(
              updated?.createdAt ?? currentOrder?.createdAt,
              getServerNowMs()
            );
            const candidateObj = candidateUpdated ? new Date(candidateUpdated) : null;
            if (
              candidateUpdated &&
              candidateObj &&
              (!createdObj || candidateObj.getTime() > createdObj.getTime())
            ) {
              resolvedStart = candidateUpdated;
            } else {
              resolvedStart = startedAt;
            }
          }

          updated = {
            ...(currentOrder || {}),
            ...(detailed || {}),
            ...updated,
            id: updated?.id || currentOrder?.id || orderId,
            status: ORDER_STATUS.PREPARING,
            prepStartedAt: resolvedStart,
            preparationStartedAt: resolvedStart
          };
        } else if (currentOrder && (!updated.items || updated.items.length === 0)) {
          updated = {
            ...currentOrder,
            ...updated,
            status: ORDER_STATUS.PREPARING,
            prepStartedAt: updated.prepStartedAt,
            preparationStartedAt: updated.prepStartedAt
          };
        }

        if (updated?.prepStartedAt) {
          setSessionPrepMeta(key, { prepStartedAt: updated.prepStartedAt });
        }
        emitOrderStatusBroadcast(orderId, ORDER_STATUS.PREPARING, updated);
        return updated;
      } finally {
        inFlightStartPrepMap.delete(key);
      }
    })();

    inFlightStartPrepMap.set(key, requestPromise);
    return requestPromise;
  },

  startPreparation: (orderId, operatorName = 'Kitchen Staff', existingOrder = null) =>
    staffOrderService.startOrderPreparation(orderId, operatorName, existingOrder),

  markReadyForPickup: async (orderId, operatorName = 'Kitchen Staff', existingOrder = null) => {
    const key = String(orderId ?? '').trim();
    const prepCompletedAt = new Date(getServerNowMs()).toISOString();
    const sessionMeta = getSessionPrepMeta(key);
    let existingStart = existingOrder?.prepStartedAt || sessionMeta?.prepStartedAt || null;

    if (!existingStart) {
      const detailedBefore = await staffOrderService.getOrderById(orderId).catch(() => null);
      existingStart = detailedBefore?.prepStartedAt || null;
    }

    let durationSecs = 0;
    if (existingStart) {
      const startObj = parseOrderTimestamp(existingStart, getServerNowMs());
      const endObj = parseOrderTimestamp(prepCompletedAt, getServerNowMs());
      if (startObj && endObj) {
        durationSecs = Math.max(0, Math.floor((endObj.getTime() - startObj.getTime()) / 1000));
      }
    }
    const metaParts = [`end=${prepCompletedAt}`];
    if (existingStart) {
      metaParts.push(`start=${existingStart}`);
      metaParts.push(`duration=${durationSecs}s`);
    }
    const note = `PREP_COMPLETED:${metaParts.join(';')} by ${operatorName}`;

    let updated;
    const extraReadyPayload = {
      preparationCompletedAt: prepCompletedAt,
      ...(existingStart ? { preparationStartedAt: existingStart, prepDurationSeconds: durationSecs } : {})
    };
    try {
      updated = await staffOrderService.updateOrderStatus(
        orderId,
        ORDER_STATUS.READY_FOR_PICKUP,
        note,
        operatorName,
        extraReadyPayload,
        { skipBroadcast: true }
      );
    } catch (err) {
      if (err.message && err.message.includes('Invalid status transition')) {
        await staffOrderService.updateOrderStatus(
          orderId,
          ORDER_STATUS.PREPARING,
          `Preparation finalized by ${operatorName}`,
          operatorName,
          {},
          { skipBroadcast: true }
        );
        updated = await staffOrderService.updateOrderStatus(
          orderId,
          ORDER_STATUS.READY_FOR_PICKUP,
          note,
          operatorName,
          extraReadyPayload,
          { skipBroadcast: true }
        );
      } else {
        throw err;
      }
    }

    const merged = existingOrder && (!updated?.items || updated.items.length === 0)
      ? { ...existingOrder, ...updated }
      : { ...updated };

    const resolvedStart = merged.prepStartedAt || existingStart || null;
    const resolvedEnd = merged.prepCompletedAt || prepCompletedAt;
    let resolvedDuration = merged.prepDurationSeconds || durationSecs;
    if (resolvedDuration <= 0 && resolvedStart && resolvedEnd) {
      const startObj = parseOrderTimestamp(resolvedStart, getServerNowMs());
      const endObj = parseOrderTimestamp(resolvedEnd, getServerNowMs());
      if (startObj && endObj) {
        resolvedDuration = Math.max(0, Math.floor((endObj.getTime() - startObj.getTime()) / 1000));
      }
    }

    merged.id = merged.id || existingOrder?.id || orderId;
    merged.status = ORDER_STATUS.READY_FOR_PICKUP;
    if (resolvedStart) {
      merged.prepStartedAt = resolvedStart;
      merged.preparationStartedAt = resolvedStart;
    }
    merged.prepCompletedAt = resolvedEnd;
    merged.preparationCompletedAt = resolvedEnd;
    merged.prepDurationSeconds = resolvedDuration;
    if (resolvedStart || resolvedDuration > 0) {
      merged.prepDurationFormatted = formatDurationHMS(resolvedDuration);
    }

    setSessionPrepMeta(key, {
      prepStartedAt: resolvedStart,
      prepCompletedAt: resolvedEnd,
      prepDurationSeconds: resolvedDuration,
      prepDurationFormatted: merged.prepDurationFormatted || ''
    });
    emitOrderStatusBroadcast(orderId, ORDER_STATUS.READY_FOR_PICKUP, merged);
    return merged;
  },

  rejectOrder: async (orderId, reason = 'Item unavailable', operatorName = 'Staff') => {
    return staffOrderService.updateOrderStatus(
      orderId,
      ORDER_STATUS.CANCELLED,
      `Order rejected: ${reason} (by ${operatorName})`,
      operatorName
    );
  },

  markCollected: async (orderId, operatorName = 'Counter Staff') => {
    const collectedAt = new Date().toISOString();
    const note = `ORDER_COLLECTED:${collectedAt} by ${operatorName}`;
    const updated = await staffOrderService.updateOrderStatus(
      orderId,
      'Collected',
      note,
      operatorName
    );
    updated.status = 'Collected';
    updated.collectedAt = collectedAt;
    updated.completedAt = collectedAt;
    return updated;
  },

  completeOrder: async (orderId, operatorName = 'Counter Staff') => {
    return staffOrderService.markCollected(orderId, operatorName);
  },

  confirmHandover: async (orderId, operatorName = 'Counter Staff') => {
    return staffOrderService.markCollected(orderId, operatorName);
  },

  /**
   * Calculate operational metrics directly from active order list
   */
  calculateMetrics: (orders = []) => {
    const safeOrders = Array.isArray(orders) ? orders : [];
    const total = safeOrders.length;
    const placed = safeOrders.filter((o) => isStatusPlaced(o.status)).length;
    const accepted = safeOrders.filter((o) => isStatusAccepted(o.status)).length;
    const preparing = safeOrders.filter((o) => isStatusPreparing(o.status)).length;
    const ready = safeOrders.filter((o) => isStatusReady(o.status)).length;
    const completed = safeOrders.filter((o) => isStatusCompleted(o.status)).length;
    const completedToday = safeOrders.filter((o) => isOrderCompletedToday(o)).length;
    const cancelled = safeOrders.filter((o) => isStatusCancelled(o.status)).length;

    return {
      total,
      totalToday: total,
      pending: placed + accepted,
      placed,
      accepted,
      preparing,
      ready,
      completed,
      completedToday,
      cancelled
    };
  }
};

export default staffOrderService;
