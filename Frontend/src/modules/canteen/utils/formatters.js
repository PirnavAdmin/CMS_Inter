/**
 * Common formatting utilities
 */

import { CURRENCY } from '../constants/appConstants';

export const formatCurrency = (amount) => {
  const num = Number(amount);
  if (isNaN(num)) return `${CURRENCY.SYMBOL}0.00`;
  return `${CURRENCY.SYMBOL}${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
};

export const formatNumber = (val) => {
  const num = Number(val);
  if (isNaN(num)) return '0';
  return num.toLocaleString('en-IN');
};

export const formatTime12Hour = (timeStr) => {
  if (!timeStr) return '--:--';
  const trimmed = String(timeStr).trim();
  // Return as-is if already formatted in 12-hour AM/PM
  if (/\b(AM|PM)\b/i.test(trimmed)) {
    return trimmed;
  }
  const parts = trimmed.split(':');
  if (parts.length < 2) return trimmed;
  let hours = parseInt(parts[0], 10);
  const minutes = parts[1].slice(0, 2);
  if (isNaN(hours)) return trimmed;
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12;
  return `${hours.toString().padStart(2, '0')}:${minutes} ${ampm}`;
};

const parseTimeToMinutes = (timeStr) => {
  if (!timeStr) return null;
  const trimmed = String(timeStr).trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3] ? match[3].toUpperCase() : null;
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
};

export const calculateDuration = (startTime, endTime) => {
  const startMins = parseTimeToMinutes(startTime);
  const endMins = parseTimeToMinutes(endTime);
  if (startMins === null || endMins === null) return '--';
  let diff = endMins - startMins;
  if (diff < 0) diff += 24 * 60;
  if (diff === 0) return '0 mins';
  return `${diff} mins`;
};

export const formatWorkingDays = (days = []) => {
  if (!Array.isArray(days) || days.length === 0) return 'None';
  if (days.length === 7) return 'All 7 Days (Mon - Sun)';

  const standardWeekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const isAllWeekdays = standardWeekdays.every(d => days.includes(d)) && days.length === 5;
  if (isAllWeekdays) return 'Weekdays (Mon - Fri)';

  const standardWeekend = ['Saturday', 'Sunday'];
  const isWeekendOnly = standardWeekend.every(d => days.includes(d)) && days.length === 2;
  if (isWeekendOnly) return 'Weekends (Sat - Sun)';

  const shortMap = {
    'Monday': 'Mon',
    'Tuesday': 'Tue',
    'Wednesday': 'Wed',
    'Thursday': 'Thu',
    'Friday': 'Fri',
    'Saturday': 'Sat',
    'Sunday': 'Sun'
  };

  return days.map(d => shortMap[d] || d).join(', ');
};

export const parseUtcDate = (dateVal) => {
  if (!dateVal) return null;
  if (dateVal instanceof Date) return isNaN(dateVal.getTime()) ? null : dateVal;
  let str = String(dateVal).trim();
  if (!str) return null;

  // Date-only string (e.g. "2026-11-19") -> construct safe midday date to avoid boundary shifts
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }

  // Space-separated SQL/MySQL timestamp (e.g. "2026-11-19 04:51:42") -> normalize to UTC ISO
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(str)) {
    str = str.replace(/\s+/, 'T') + 'Z';
  }

  // ISO timestamp missing timezone suffix (e.g. "2026-11-19T04:51:42") -> append 'Z' (UTC)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(str)) {
    str += 'Z';
  }

  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
};

let _serverClockOffsetMs = 0;

/**
 * Synchronize in-memory server clock offset using backend HTTP Date header or serverTime field.
 * Avoids relying purely on a drifted browser clock without using localStorage.
 */
export const syncServerTime = (serverDateVal, highPrecision = false) => {
  if (!serverDateVal) return;
  let parsedMs = NaN;
  if (serverDateVal instanceof Date) {
    parsedMs = serverDateVal.getTime();
  } else {
    const raw = String(serverDateVal).trim();
    if (!raw) return;
    // HTTP Date header (RFC 7231) or ISO string
    const direct = Date.parse(raw);
    if (!Number.isNaN(direct)) {
      parsedMs = direct;
    } else {
      const utcParsed = parseUtcDate(raw);
      if (utcParsed) parsedMs = utcParsed.getTime();
    }
  }
  if (!Number.isFinite(parsedMs)) return;
  const year = new Date(parsedMs).getUTCFullYear();
  if (year < 2000) return;

  const offset = parsedMs - Date.now();
  // Reject nonsensical clock offsets > 12h
  if (Math.abs(offset) >= 12 * 3600 * 1000) return;

  // HTTP Date headers have 1s resolution; only update offset if >= 2s drift or high-precision serverTime
  if (highPrecision || Math.abs(offset) >= 2000) {
    _serverClockOffsetMs = offset;
  } else if (Math.abs(_serverClockOffsetMs) >= 2000) {
    _serverClockOffsetMs = 0;
  }
};

export const getServerNowMs = () => Date.now() + _serverClockOffsetMs;

export const isValidOrderTimestamp = (dateVal) => {
  if (!dateVal) return false;
  if (dateVal instanceof Date) {
    return !isNaN(dateVal.getTime()) && dateVal.getUTCFullYear() >= 2000;
  }
  const str = String(dateVal).trim();
  if (!str) return false;
  // Ignore .NET DateTime.MinValue ("0001-01-01...") or placeholder epoch defaults (< 2000)
  const yearMatch = str.match(/^(\d{4})-/);
  if (yearMatch && parseInt(yearMatch[1], 10) < 2000) return false;
  return true;
};

/**
 * Parse a backend order event timestamp (prepStartedAt, prepCompletedAt, updatedAt).
 * Handles explicit offsets/UTC as well as naive ISO/SQL strings that may be UTC or IST (UTC+05:30).
 */
export const parseOrderTimestamp = (dateVal, referenceNowMs = getServerNowMs()) => {
  if (!isValidOrderTimestamp(dateVal)) return null;
  if (dateVal instanceof Date) return dateVal;

  const raw = String(dateVal).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }

  // Explicit timezone offset or Z / GMT / UTC -> exact instant
  if (/([zZ]|[+-]\d{2}:?\d{2}|GMT|UTC)$/.test(raw)) {
    const parsed = new Date(raw);
    return !isNaN(parsed.getTime()) && parsed.getUTCFullYear() >= 2000 ? parsed : null;
  }

  // Naive datetime without timezone suffix
  const naiveMatch = raw.match(/^(\d{4}-\d{2}-\d{2})[\sT](\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/);
  if (naiveMatch) {
    const isoBase = `${naiveMatch[1]}T${naiveMatch[2]}`;
    const utcDate = new Date(`${isoBase}Z`);
    const istDate = new Date(`${isoBase}+05:30`);
    if (!isNaN(utcDate.getTime()) && !isNaN(istDate.getTime())) {
      // If UTC interpretation puts the event > 4h in the future while IST puts it in the past/near-present,
      // the backend serialized an IST DateTime.Now timestamp without timezone offset.
      if (
        utcDate.getTime() > referenceNowMs + 4 * 3600 * 1000 &&
        istDate.getTime() <= referenceNowMs + 5 * 60 * 1000
      ) {
        return istDate.getUTCFullYear() >= 2000 ? istDate : null;
      }
      return utcDate.getUTCFullYear() >= 2000 ? utcDate : null;
    }
  }

  const fallback = parseUtcDate(raw);
  return fallback && fallback.getUTCFullYear() >= 2000 ? fallback : null;
};

export const toCanonicalUtcIso = (dateVal, referenceNowMs = getServerNowMs()) => {
  const parsed = parseOrderTimestamp(dateVal, referenceNowMs);
  return parsed ? parsed.toISOString() : null;
};

export const formatDate = (dateString) => {
  if (!dateString) return '--';
  try {
    const d = parseUtcDate(dateString);
    if (!d) return String(dateString);
    return d.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return String(dateString);
  }
};

export const formatDateTime = (dateString) => {
  if (!dateString) return '--';
  try {
    const d = parseUtcDate(dateString);
    if (!d) return String(dateString);
    return d.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch {
    return String(dateString);
  }
};

export const formatTimeIST = (dateString) => {
  if (!dateString) return '--:--';
  try {
    const d = parseUtcDate(dateString);
    if (!d) return String(dateString);
    return d.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch {
    return String(dateString);
  }
};

export const getIstDateString = (dateVal = new Date()) => {
  const d = parseUtcDate(dateVal) || new Date();
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
};

export const isSameIstDate = (dateVal1, dateVal2 = new Date()) => {
  const d1 = getIstDateString(dateVal1);
  const d2 = getIstDateString(dateVal2);
  return Boolean(d1 && d2 && d1 === d2);
};

export const isYesterdayIST = (dateVal) => {
  const dateStr = getIstDateString(dateVal);
  if (!dateStr) return false;
  const orderTime = new Date(dateStr + 'T00:00:00+05:30').getTime();
  const todayStr = getIstDateString(new Date());
  const todayTime = new Date(todayStr + 'T00:00:00+05:30').getTime();
  const diffDays = Math.round((todayTime - orderTime) / (1000 * 60 * 60 * 24));
  return diffDays === 1;
};

export const isWithinDaysIST = (dateVal, days = 7) => {
  const dateStr = getIstDateString(dateVal);
  if (!dateStr) return false;
  const orderTime = new Date(dateStr + 'T00:00:00+05:30').getTime();
  const todayStr = getIstDateString(new Date());
  const todayTime = new Date(todayStr + 'T00:00:00+05:30').getTime();
  const diffDays = (todayTime - orderTime) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= days;
};

export const appendNgrokBypass = (url) => {
  if (!url || typeof url !== 'string') return url;
  if (/ngrok/i.test(url) && !url.includes('ngrok-skip-browser-warning')) {
    return `${url}${url.includes('?') ? '&' : '?'}ngrok-skip-browser-warning=true`;
  }
  return url;
};

export const getActiveBackendOrigin = () => {
  const rawBase = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE_URL);
  let origin = (rawBase || '').replace(/\/api(\/v\d+)?\/?$/, '').replace(/\/+$/, '');

  if (typeof window !== 'undefined' && window.location) {
    const host = window.location.hostname;
    const isClientOnLan = /^192\.168\./.test(host) || /^10\./.test(host);
    const isClientOnNgrok = /ngrok/i.test(host);
    const isLocalhost = host === 'localhost' || host === '127.0.0.1';
    const isConfigLocal = !origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(origin);

    // If accessing from localhost/127.0.0.1, route media requests through window.location.origin
    // so Vite's dev proxy forwards them to backend with the ngrok-skip-browser-warning header attached
    if (isLocalhost) {
      return window.location.origin;
    }

    if (isClientOnNgrok && isConfigLocal) {
      // Remote developer on ngrok: route through same host origin (via Vite proxy)
      return window.location.origin;
    }

    if (isClientOnLan && isConfigLocal) {
      try {
        const urlObj = new URL(origin || `http://${host}:5000`);
        urlObj.hostname = host;
        origin = urlObj.origin;
      } catch {
        origin = `http://${host}:5000`;
      }
    }
  }

  return origin || (typeof window !== 'undefined' ? window.location.origin : 'http://13.233.170.28:5000');
};

export const resolveImageUrl = (path, fallback = '') => {
  if (!path || typeof path !== 'string') return fallback;

  const trimmed = path.trim();
  if (!trimmed) return fallback;

  // 1. Corrupted base64 string or truncated data URL
  if (trimmed.startsWith('data:') && (!trimmed.includes(';base64,') || trimmed.length < 100 || trimmed.endsWith('...'))) {
    return fallback;
  }

  // 2. Blob URL or inline base64 (Instant camera/file preview)
  if (trimmed.startsWith('blob:') || (trimmed.startsWith('data:image/') && trimmed.includes(';base64,'))) {
    return trimmed;
  }

  const backendOrigin = getActiveBackendOrigin();

  let cleanUploadPath = trimmed;
  if (cleanUploadPath.toLowerCase().startsWith('/upload/')) {
    cleanUploadPath = '/uploads/' + cleanUploadPath.slice('/upload/'.length);
  }

  // 3. Server Relative or Absolute Upload Path (contains /uploads/...)
  // Handles:
  // - "/uploads/menu/xyz.png"
  // - "http://localhost:5000/uploads/menu/xyz.png" (uploaded from another machine/local dev)
  // - "http://127.0.0.1:5000/uploads/menu/xyz.png"
  // - "https://old-tunnel.ngrok-free.dev/uploads/menu/xyz.png"
  // Strips foreign/local origins and re-routes directly to the active backend origin.
  const uploadsIdx = cleanUploadPath.indexOf('/uploads/');
  if (uploadsIdx !== -1) {
    const relativePath = cleanUploadPath.slice(uploadsIdx);
    let finalUrl = backendOrigin ? `${backendOrigin}${relativePath}` : relativePath;
    if (backendOrigin) {
      finalUrl = appendNgrokBypass(finalUrl);
    }
    return finalUrl;
  }

  // 4. External Web URL (from internet, e.g. Unsplash, CDN, or pasted web link)
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    // If it's a localhost URL that wasn't an upload, but client is remote, remap to active backend
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(trimmed)) {
      if (backendOrigin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(backendOrigin)) {
        const pathPart = trimmed.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, '');
        let remapped = `${backendOrigin}${pathPart.startsWith('/') ? pathPart : `/${pathPart}`}`;
        remapped = appendNgrokBypass(remapped);
        return remapped;
      }
    }

    return appendNgrokBypass(trimmed);
  }

  // 5. Bare image filename (e.g. "134ec0643b1f43c4a060c190842b1fe7.png")
  if (!trimmed.includes('/') && !trimmed.includes('\\') && /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(trimmed)) {
    let finalUrl = `${backendOrigin}/uploads/canteen/menu/${trimmed}`;
    finalUrl = appendNgrokBypass(finalUrl);
    return finalUrl;
  }

  // 6. Subfolder relative image path without leading uploads (e.g. "menu/xyz.png" or "outlets/xyz.png")
  if (/^(menu|outlets)\/[^/]+\.(png|jpe?g|webp|gif|svg|avif)$/i.test(trimmed)) {
    let finalUrl = `${backendOrigin}/uploads/canteen/${trimmed}`;
    finalUrl = appendNgrokBypass(finalUrl);
    return finalUrl;
  }

  // 7. General relative path
  const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  let finalUrl = `${backendOrigin}${cleanPath}`;
  finalUrl = appendNgrokBypass(finalUrl);
  return finalUrl;
};
