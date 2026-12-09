import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import apiClient from "../api/axios.js";
import { apiEndpoints } from "../api/apiEndpoints.js";
import { getAuthToken, getAuthUser } from "../modules/auth/authStorage.js";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { isExplicitlyActiveAcademicRecord } from "../utils/academicRecordStatus.js";

const AcademicContext = createContext(null);
const BOARD_STORAGE_KEY = "cms_selected_board";
const YEAR_STORAGE_KEY = "cms_selected_academic_year";

const getTenantKey = (baseKey) => {
  const u = getAuthUser();
  return u?.collegeId ? `${baseKey}_c${u.collegeId}` : baseKey;
};

const BOARD_CODE_TO_NAME = {
  bieap: "Board of Intermediate Education, Andhra Pradesh",
  tgbie: "Telangana Board of Intermediate Education",
  tsbie: "Telangana Board of Intermediate Education",
  cbse: "Central Board of Secondary Education",
  cisce: "Council for the Indian School Certificate Examinations",
  icse: "Council for the Indian School Certificate Examinations",
  "puc-ka": "Karnataka Pre-University Education",
  "dge-tn": "Tamil Nadu State Board – Higher Secondary",
  "state board": "State Board of Intermediate Education",
};

// Unwrap supported API response shapes while distinguishing an empty list from
// an unrecognized or malformed response envelope.
const asList = (response) => {
  const unwrap = (value, depth = 0) => {
    if (Array.isArray(value)) return { valid: true, items: value };
    if (!value || typeof value !== "object" || depth > 4) return { valid: false, items: [] };

    for (const key of ["items", "Items", "records", "Records", "results", "Results", "$values"]) {
      if (Array.isArray(value[key])) return { valid: true, items: value[key] };
    }
    for (const key of ["data", "Data", "result", "Result", "payload", "Payload"]) {
      if (value[key] !== undefined && value[key] !== null) {
        const nested = unwrap(value[key], depth + 1);
        if (nested.valid) return nested;
      }
    }
    return { valid: false, items: [] };
  };

  return unwrap(response?.data ?? response);
};

const valueOf = (item, ...keys) => keys.map((key) => item?.[key]).find((value) => value !== undefined && value !== null);
const normalize = (value) => String(value ?? "").trim().toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, "");

const isActive = isExplicitlyActiveAcademicRecord;

const boardIdOf = (board) => valueOf(board, "id", "boardId", "BoardId");
const yearIdOf = (year) => valueOf(year, "id", "academicYearId", "AcademicYearId");
const readStored = (key) => { try { const stored = localStorage.getItem(key); return stored ? JSON.parse(stored) : null; } catch { return null; } };
const persist = (key, value) => { try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key); } catch { /* storage can be unavailable */ } };
const scopedYearKey = (campusId, boardId) => `${String(campusId ?? "0")}|${String(boardId ?? "0")}`;
const yearCacheKey = (campusId, boardId) => `${getTenantKey("cms_cached_academic_years")}_c${campusId || "0"}_b${boardId || "0"}`;

const filterScopedActiveYears = (items, campusId, boardId) => items.filter((year) => {
  if (!isActive(year)) return false;
  const yearBoardId = valueOf(year, "boardId", "BoardId");
  const yearCampusId = valueOf(year, "campusId", "CampusId");
  if (boardId != null && String(yearBoardId ?? "") !== String(boardId)) return false;
  if (campusId != null && String(yearCampusId ?? "") !== String(campusId)) return false;
  return true;
});

const readCachedList = (key) => {
  const value = readStored(key);
  return Array.isArray(value) ? value : [];
};

const mapBoard = (item) => {
  const id = valueOf(item, "boardId", "BoardId", "id", "Id");
  if (id === undefined || id === null || String(id).trim() === "") return null;
  const rawCode = valueOf(item, "boardCode", "BoardCode", "code", "Code") ?? `BOARD-${id}`;
  const rawName = valueOf(item, "boardName", "BoardName", "fullName", "FullName", "name", "Name");
  const codeKey = String(rawCode).trim().toLowerCase();
  const nameKey = String(rawName || "").trim().toLowerCase();
  const resolvedName = (rawName && rawName !== rawCode) ? rawName : (BOARD_CODE_TO_NAME[codeKey] || BOARD_CODE_TO_NAME[nameKey] || rawName || rawCode);
  return { ...item, id: String(id), boardId: Number(id) || id, code: String(rawCode), name: String(resolvedName), boardName: String(resolvedName) };
};

const mapYear = (item) => {
  const id = valueOf(item, "academicYearId", "AcademicYearId", "id", "Id");
  if (id === undefined || id === null || String(id).trim() === "") return null;
  const name = valueOf(item, "academicYearName", "AcademicYearName", "yearName", "YearName", "name", "Name", "code", "Code") ?? id;
  return { ...item, id: String(id), code: String(name), name: String(name), label: String(name) };
};

const uniqueById = (items = []) => Array.from(items.reduce((lookup, item) => {
  const id = String(item?.id ?? item?.boardId ?? "").trim();
  const identity = id || normalize(item?.code ?? item?.name ?? item?.label);
  if (identity && !lookup.has(identity)) lookup.set(identity, item);
  return lookup;
}, new Map()).values());

const sameBoard = (left, right) => {
  if (!left || !right) return false;
  const leftId = String(boardIdOf(left) ?? "");
  const rightId = String(boardIdOf(right) ?? "");
  if (leftId && rightId && leftId === rightId) return true;
  return normalize(left?.code ?? left?.name ?? left?.boardName) === normalize(right?.code ?? right?.name ?? right?.boardName);
};

const sameYear = (left, right) => {
  if (!left || !right) return false;
  const leftId = String(yearIdOf(left) ?? "");
  const rightId = String(yearIdOf(right) ?? "");
  // Identically named years can have different saved student/account relationships.
  if (leftId && rightId) return leftId === rightId;
  const name = normalize(left.code ?? left.name ?? left.label);
  return Boolean(name) && name === normalize(right.code ?? right.name ?? right.label);
};

const pickDefaultAcademicYear = (years = []) => {
  if (!Array.isArray(years) || years.length === 0) return null;
  const now = new Date();
  const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const toDateMs = (raw) => {
    if (!raw) return null;
    const datePart = String(raw).split("T")[0];
    const parsed = new Date(`${datePart}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
  };

  const currentSpanMatches = years.filter((y) => {
    const startMs = toDateMs(y?.startDate ?? y?.StartDate);
    const endMs = toDateMs(y?.endDate ?? y?.EndDate);
    return startMs !== null && endMs !== null && startMs <= todayMs && todayMs <= endMs;
  });
  if (currentSpanMatches.length > 0) {
    return [...currentSpanMatches].sort(
      (a, b) => (toDateMs(b?.startDate ?? b?.StartDate) ?? 0) - (toDateMs(a?.startDate ?? a?.StartDate) ?? 0),
    )[0];
  }

  const startedYears = years.filter((y) => {
    const startMs = toDateMs(y?.startDate ?? y?.StartDate);
    return startMs !== null && startMs <= todayMs;
  });
  if (startedYears.length > 0) {
    return [...startedYears].sort(
      (a, b) => (toDateMs(b?.startDate ?? b?.StartDate) ?? 0) - (toDateMs(a?.startDate ?? a?.StartDate) ?? 0),
    )[0];
  }

  return years[0];
};

export function AcademicProvider({ children }) {
  useLocation();
  const isAuthenticated = Boolean(getAuthToken());

  // Connect to Campus Context to filter boards dynamically based on selected campus
  const campusContext = useCampusContext();
  const selectedCampus = campusContext?.selectedCampus;

  const [allBoards, setAllBoards] = useState(() => uniqueById(
    readCachedList(getTenantKey("cms_cached_boards")).filter(isActive).map(mapBoard).filter(Boolean),
  ));
  const [selectedBoard, setSelectedBoardState] = useState(() => {
    const stored = readStored(getTenantKey(BOARD_STORAGE_KEY));
    return isActive(stored) ? stored : null;
  });
  const initialCampusId = selectedCampus?.campusId ?? selectedCampus?.id;
  const initialBoardId = boardIdOf(selectedBoard);
  const initialYearScopeKey = scopedYearKey(initialCampusId, initialBoardId);
  const initialCachedYears = filterScopedActiveYears(
    readCachedList(yearCacheKey(initialCampusId, initialBoardId)),
    initialCampusId,
    initialBoardId,
  ).map(mapYear).filter(Boolean);
  const [academicYears, setAcademicYears] = useState(initialCachedYears);
  const [academicYearsScopeKey, setAcademicYearsScopeKey] = useState(
    () => initialCachedYears.length ? initialYearScopeKey : null,
  );
  const [boardsDataSource, setBoardsDataSource] = useState(() => (
    readCachedList(getTenantKey("cms_cached_boards")).some(isActive) ? "cached" : "none"
  ));
  const [academicYearsDataSource, setAcademicYearsDataSource] = useState(
    () => initialCachedYears.length ? "cached" : "none",
  );
  const [boardsLoading, setBoardsLoading] = useState(false);
  const [academicYearsLoading, setAcademicYearsLoading] = useState(false);
  const [boardsError, setBoardsError] = useState("");
  const [academicYearsError, setAcademicYearsError] = useState("");
  const [selectedAcademicYear, setSelectedAcademicYearState] = useState(() => readStored(getTenantKey(YEAR_STORAGE_KEY)) || null);
  const [refreshToken, setRefreshToken] = useState(0);

  const refreshAcademicContext = useCallback(() => setRefreshToken((value) => value + 1), []);

  // Filter boards based on selected campus's affiliated boards
  const boards = useMemo(() => {
    const u = getAuthUser();
    const isTenantCollege = Boolean(u?.collegeId && Number(u.collegeId) > 1);

    if (!selectedCampus) {
      if (isTenantCollege) return [];
      return allBoards;
    }

    const affiliated = Array.isArray(selectedCampus.affiliatedBoards) && selectedCampus.affiliatedBoards.length > 0
      ? selectedCampus.affiliatedBoards
      : [];

    const boardIds = Array.isArray(selectedCampus.boardIds) && selectedCampus.boardIds.length > 0
      ? selectedCampus.boardIds.map((id) => String(id))
      : [];

    const boardNames = Array.isArray(selectedCampus.boards) && selectedCampus.boards.length > 0
      ? selectedCampus.boards.map((n) => normalize(n))
      : [];

    // If campus does not have any board restrictions defined
    if (!affiliated.length && !boardIds.length && !boardNames.length) {
      if (isTenantCollege) return [];
      return allBoards;
    }

    // Match master boards with selected campus's affiliated board definitions
    const matched = allBoards.filter((b) => {
      const bId = String(b.id || b.boardId || "");
      const bCode = normalize(b.code || b.boardCode || "");
      const bName = normalize(b.name || b.boardName || "");

      const matchesAffiliated = affiliated.some((aff) => {
        const affId = String(aff.boardId || aff.id || "");
        const affCode = normalize(aff.boardCode || aff.code || "");
        const affName = normalize(aff.boardName || aff.name || "");
        return (affId && affId === bId) || (affCode && affCode === bCode) || (affName && affName === bName);
      });

      const matchesId = boardIds.length > 0 && boardIds.includes(bId);
      const matchesName = boardNames.length > 0 && (boardNames.includes(bName) || boardNames.includes(bCode));

      return matchesAffiliated || matchesId || matchesName;
    });

    if (matched.length > 0) return matched;

    // If affiliated list is available directly from campus object, map it
    if (affiliated.length > 0) {
      return uniqueById(affiliated.filter(isActive).map(mapBoard).filter(Boolean));
    }

    return [];
  }, [allBoards, selectedCampus]);

  const validSelectedBoard = boards.find((board) => sameBoard(board, selectedBoard)) ?? null;
  const selectedBoardId = boardIdOf(validSelectedBoard);
  const selectedCampusId = selectedCampus?.campusId ?? selectedCampus?.id;
  const currentYearScopeKey = scopedYearKey(selectedCampusId, selectedBoardId);
  const currentYearCacheKey = yearCacheKey(selectedCampusId, selectedBoardId);
  const scopedAcademicYears = useMemo(
    () => academicYearsScopeKey === currentYearScopeKey ? academicYears : [],
    [academicYearsScopeKey, currentYearScopeKey, academicYears],
  );
  const currentSelectedAcademicYear = scopedAcademicYears.find((year) => sameYear(year, selectedAcademicYear)) ?? null;
  const academicYearsScopeLoading = academicYearsLoading || academicYearsScopeKey !== currentYearScopeKey;
  const visibleAcademicYearsDataSource = academicYearsScopeKey === currentYearScopeKey
    ? academicYearsDataSource
    : "none";

  // Keep selectedBoard in sync with the campus's available boards
  useEffect(() => {
    if (!boards?.length) {
      setSelectedBoardState(null);
      persist(getTenantKey(BOARD_STORAGE_KEY), null);
      return;
    }

    setSelectedBoardState((current) => {
      const isCurrentValid = current && isActive(current) && boards.some((b) => sameBoard(b, current));
      if (isCurrentValid) return current;

      const next = boards[0];
      persist(getTenantKey(BOARD_STORAGE_KEY), next);
      return next;
    });
  }, [boards]);

  const setSelectedBoard = useCallback((boardOrId) => {
    const board = typeof boardOrId === "object" && boardOrId !== null
      ? boards.find((item) => sameBoard(item, boardOrId)) ?? null
      : boards.find((item) => item && (String(item.id) === String(boardOrId) || String(item.code) === String(boardOrId) || String(item.name) === String(boardOrId))) ?? null;
    if (!board || !isActive(board)) return;
    setSelectedBoardState(board);
    persist(getTenantKey(BOARD_STORAGE_KEY), board);
  }, [boards]);

  const setSelectedAcademicYear = useCallback((yearOrId) => {
    const year = typeof yearOrId === "object" && yearOrId !== null
      ? scopedAcademicYears.find((item) => sameYear(item, yearOrId)) ?? null
      : scopedAcademicYears.find((item) => item && (String(item.id) === String(yearOrId) || normalize(item.code) === normalize(yearOrId) || normalize(item.name) === normalize(yearOrId))) ?? null;
    if (!year) return;
    setSelectedAcademicYearState(year);
    persist(getTenantKey(YEAR_STORAGE_KEY), year);
  }, [scopedAcademicYears]);

  const allBoardsRef = useRef([]);
  const pendingPreferredYearRef = useRef(null);
  const prevAcademicYearIdRef = useRef(yearIdOf(currentSelectedAcademicYear));

  useEffect(() => {
    const nextYearId = yearIdOf(currentSelectedAcademicYear);
    if (nextYearId) {
      persist(getTenantKey(YEAR_STORAGE_KEY), currentSelectedAcademicYear);
    }
    if (prevAcademicYearIdRef.current !== nextYearId) {
      prevAcademicYearIdRef.current = nextYearId;
      window.dispatchEvent(
        new CustomEvent("academic-year-changed", {
          detail: { academicYearId: nextYearId, academicYear: currentSelectedAcademicYear },
        }),
      );
    }
  }, [currentSelectedAcademicYear]);

  useEffect(() => {
    allBoardsRef.current = allBoards;
  }, [allBoards]);

  useEffect(() => {
    const handleLogout = () => {
      pendingPreferredYearRef.current = null;
      setAllBoards([]);
      setAcademicYears([]);
      setSelectedBoardState(null);
      setSelectedAcademicYearState(null);
    };
    const handleMastersUpdated = (event) => {
      const detail = event?.detail;
      if (detail?.preferredAcademicYear) {
        pendingPreferredYearRef.current = detail.preferredAcademicYear;
      }
      if (detail?.preferredBoardId) {
        const matchedBoard = allBoardsRef.current.find(
          (board) => String(boardIdOf(board)) === String(detail.preferredBoardId),
        );
        if (matchedBoard) {
          setSelectedBoardState(matchedBoard);
          persist(getTenantKey(BOARD_STORAGE_KEY), matchedBoard);
        }
      }
      refreshAcademicContext();
    };
    window.addEventListener("cms_academic_masters_updated", handleMastersUpdated);
    window.addEventListener("cms-auth-login", refreshAcademicContext);
    window.addEventListener("cms-auth-logout", handleLogout);
    return () => {
      window.removeEventListener("cms_academic_masters_updated", handleMastersUpdated);
      window.removeEventListener("cms-auth-login", refreshAcademicContext);
      window.removeEventListener("cms-auth-logout", handleLogout);
    };
  }, [refreshAcademicContext]);

  // Fetch Master Boards
  useEffect(() => {
    if (!isAuthenticated) {
      setBoardsLoading(false);
      return undefined;
    }
    let active = true;
    setBoardsLoading(true);
    setBoardsError("");
    apiClient.get(apiEndpoints.boards.list, { params: { Status: true, PageNumber: 1, PageSize: 100 } }).then((response) => {
      if (!active) return;
      const result = asList(response);
      if (!result.valid) throw new Error("The Boards API returned an unsupported response format.");
      const fetched = uniqueById(result.items.filter(isActive).map(mapBoard).filter(Boolean));
      const cachedBoards = uniqueById(readCachedList(getTenantKey("cms_cached_boards")).filter(isActive).map(mapBoard).filter(Boolean));
      const useCachedBoards = !fetched.length && cachedBoards.length > 0;
      setAllBoards(useCachedBoards ? cachedBoards : fetched);
      setBoardsDataSource(useCachedBoards ? "cached" : "live");
      if (fetched.length) persist(getTenantKey("cms_cached_boards"), fetched);
      setBoardsError(useCachedBoards
        ? result.items.length ? "Live Board data contained no explicitly active records; showing cached Boards." : "Live Board lookup returned no records; showing cached Boards."
        : fetched.length ? "" : result.items.length ? "No Boards with a valid active status were returned." : "No active Boards are available.");
    }).catch((error) => {
      if (!active) return;
      const fallbackBoards = uniqueById(readCachedList(getTenantKey("cms_cached_boards")).filter(isActive).map(mapBoard).filter(Boolean));
      setAllBoards(fallbackBoards);
      setBoardsDataSource(fallbackBoards.length ? "cached" : "none");
      setBoardsError(fallbackBoards.length
        ? `Live Board lookup failed; showing cached Boards. ${error?.message || ""}`.trim()
        : `Unable to load Boards. ${error?.message || "No valid cached Boards are available."}`.trim());
    }).finally(() => active && setBoardsLoading(false));
    return () => { active = false; };
  }, [isAuthenticated, refreshToken]);

  // Fetch Academic Years for the effective board
  useEffect(() => {
    if (!isAuthenticated) {
      setAcademicYearsLoading(false);
      return undefined;
    }
    let active = true;
    const effectiveBoardId = selectedBoardId;
    const effectiveCampusId = selectedCampusId;
    const cacheKey = currentYearCacheKey;
    setAcademicYears([]);
    setAcademicYearsScopeKey(null);
    setAcademicYearsDataSource("none");
    if (!effectiveBoardId || !effectiveCampusId) {
      setAcademicYearsLoading(false);
      setAcademicYears([]);
      setAcademicYearsScopeKey(scopedYearKey(effectiveCampusId, effectiveBoardId));
      setAcademicYearsError("Select a valid campus and active Board to load academic years.");
      setSelectedAcademicYearState(null);
      persist(getTenantKey(YEAR_STORAGE_KEY), null);
      return () => { active = false; };
    }
    setAcademicYearsLoading(true);
    setAcademicYearsError("");
    const loadYears = async () => {
      const params = {
        isActive: true,
        ...(effectiveBoardId ? { boardId: effectiveBoardId } : {}),
        ...(effectiveCampusId ? { campusId: effectiveCampusId } : {})
      };
      try {
        const response = await apiClient.get(apiEndpoints.academicYears.active, { params });
        if (!asList(response).valid) throw new Error("The active Academic Years API returned an unsupported response format.");
        return response;
      } catch {
        const response = await apiClient.get(apiEndpoints.academicYears.list, {
          params: { ...params, Status: true },
        });
        if (!asList(response).valid) throw new Error("The Academic Years API returned an unsupported response format.");
        return response;
      }
    };

    loadYears().then((response) => {
      if (!active) return;
      const result = asList(response);
      if (!result.valid) throw new Error("The Academic Years API returned an unsupported response format.");
      const fetched = uniqueById(filterScopedActiveYears(result.items, effectiveCampusId, effectiveBoardId).map(mapYear).filter(Boolean));
      const cachedYears = uniqueById(filterScopedActiveYears(readCachedList(cacheKey), effectiveCampusId, effectiveBoardId).map(mapYear).filter(Boolean));
      const useCachedYears = !fetched.length && cachedYears.length > 0;
      const availableYears = useCachedYears ? cachedYears : fetched;
      setAcademicYears(availableYears);
      setAcademicYearsScopeKey(scopedYearKey(effectiveCampusId, effectiveBoardId));
      setAcademicYearsDataSource(useCachedYears ? "cached" : "live");
      if (fetched.length) persist(cacheKey, fetched);
      setAcademicYearsError(useCachedYears
        ? result.items.length ? "Live Academic Year data contained no active records for this scope; showing cached data." : "Live Academic Year lookup returned no records; showing cached data."
        : fetched.length ? "" : result.items.length
          ? "No active Academic Years matched the selected campus and Board."
          : "No active Academic Years are available for the selected campus and Board.");
      const preferred = pendingPreferredYearRef.current;
      if (preferred) {
        pendingPreferredYearRef.current = null;
      }
      const preferredMapped = preferred ? mapYear(preferred) : null;
      setSelectedAcademicYearState((current) => {
        const preferredMatch = preferredMapped
          ? availableYears.find((year) => sameYear(year, preferredMapped))
          : null;
        const next = preferredMatch ?? availableYears.find((year) => sameYear(year, current)) ?? pickDefaultAcademicYear(availableYears) ?? null;
        persist(getTenantKey(YEAR_STORAGE_KEY), next);
        return next;
      });
    }).catch((error) => {
      if (!active) return;
      const fallbackYears = uniqueById(filterScopedActiveYears(readCachedList(cacheKey), effectiveCampusId, effectiveBoardId).map(mapYear).filter(Boolean));
      setAcademicYears(fallbackYears);
      setAcademicYearsScopeKey(scopedYearKey(effectiveCampusId, effectiveBoardId));
      setAcademicYearsDataSource(fallbackYears.length ? "cached" : "none");
      setAcademicYearsError(fallbackYears.length
        ? `Live Academic Year lookup failed; showing cached data. ${error?.message || ""}`.trim()
        : `Unable to load Academic Years for the selected campus and Board. ${error?.message || "No valid cached data is available."}`.trim());
      setSelectedAcademicYearState((current) => {
        const next = fallbackYears.find((year) => sameYear(year, current)) ?? pickDefaultAcademicYear(fallbackYears) ?? null;
        persist(getTenantKey(YEAR_STORAGE_KEY), next);
        return next;
      });
    }).finally(() => active && setAcademicYearsLoading(false));
    return () => { active = false; };
  }, [isAuthenticated, selectedBoardId, selectedCampusId, currentYearCacheKey, refreshToken]);

  const value = useMemo(() => ({
    boards,
    allBoards,
    academicYears: scopedAcademicYears,
    selectedBoard: validSelectedBoard,
    selectedBoardId,
    selectedAcademicYear: currentSelectedAcademicYear,
    selectedAcademicYearId: yearIdOf(currentSelectedAcademicYear),
    setSelectedBoard,
    setSelectedAcademicYear,
    boardsLoading,
    academicYearsLoading: academicYearsScopeLoading,
    boardsError,
    academicYearsError,
    boardsDataSource,
    academicYearsDataSource: visibleAcademicYearsDataSource,
    refreshAcademicContext,
  }), [
    scopedAcademicYears,
    academicYearsError,
    academicYearsScopeLoading,
    visibleAcademicYearsDataSource,
    boards,
    allBoards,
    boardsDataSource,
    boardsError,
    boardsLoading,
    refreshAcademicContext,
    currentSelectedAcademicYear,
    validSelectedBoard,
    selectedBoardId,
    setSelectedAcademicYear,
    setSelectedBoard,
  ]);

  return <AcademicContext.Provider value={value}>{children}</AcademicContext.Provider>;
}

export function useAcademicContext() {
  const context = useContext(AcademicContext);
  return context ?? {
    boards: [],
    allBoards: [],
    academicYears: [],
    selectedBoard: null,
    selectedBoardId: undefined,
    selectedAcademicYear: null,
    selectedAcademicYearId: undefined,
    boardsLoading: false,
    academicYearsLoading: false,
    boardsDataSource: "none",
    academicYearsDataSource: "none",
    boardsError: "",
    academicYearsError: "",
    setSelectedBoard: () => {},
    setSelectedAcademicYear: () => {},
    refreshAcademicContext: () => {},
  };
}

export const useAcademic = useAcademicContext;
export default AcademicContext;
