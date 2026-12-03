import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import apiClient from "../api/axios.js";
import { apiEndpoints } from "../api/apiEndpoints.js";
import { getAuthToken, getAuthUser } from "../modules/auth/authStorage.js";
import { useCampusContext } from "@/context/CampusContext.jsx";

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

// Unwrap API response shapes
const asList = (response) => {
  const unwrap = (value, depth = 0) => {
    if (Array.isArray(value)) return value;
    if (!value || typeof value !== "object" || depth > 4) return [];

    for (const key of ["items", "Items", "records", "Records", "results", "Results", "$values"]) {
      if (Array.isArray(value[key])) return value[key];
    }
    for (const key of ["data", "Data", "result", "Result", "payload", "Payload"]) {
      const nested = unwrap(value[key], depth + 1);
      if (nested.length) return nested;
    }
    return [];
  };

  return unwrap(response?.data ?? response);
};

const valueOf = (item, ...keys) => keys.map((key) => item?.[key]).find((value) => value !== undefined && value !== null);
const normalize = (value) => String(value ?? "").trim().toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, "");

const isActive = (item) => {
  const value = valueOf(item, "isActive", "IsActive", "active", "Active", "status", "Status");
  const text = String(value ?? "").trim().toLowerCase();
  return value == null || !(value === false || value === 0 || text === "false" || text === "inactive");
};

const boardIdOf = (board) => valueOf(board, "id", "boardId", "BoardId");
const yearIdOf = (year) => valueOf(year, "id", "academicYearId", "AcademicYearId");
const readStored = (key) => { try { const stored = localStorage.getItem(key); return stored ? JSON.parse(stored) : null; } catch { return null; } };
const persist = (key, value) => { try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key); } catch { /* storage can be unavailable */ } };

const mapBoard = (item, index) => {
  const id = valueOf(item, "boardId", "BoardId", "id", "Id") ?? (index !== undefined ? index + 1 : 1);
  const rawCode = valueOf(item, "boardCode", "BoardCode", "code", "Code") ?? `BOARD-${id}`;
  const rawName = valueOf(item, "boardName", "BoardName", "fullName", "FullName", "name", "Name");
  const codeKey = String(rawCode).trim().toLowerCase();
  const nameKey = String(rawName || "").trim().toLowerCase();
  const resolvedName = (rawName && rawName !== rawCode) ? rawName : (BOARD_CODE_TO_NAME[codeKey] || BOARD_CODE_TO_NAME[nameKey] || rawName || rawCode);
  return { ...item, id: String(id), boardId: Number(id) || id, code: String(rawCode), name: String(resolvedName), boardName: String(resolvedName) };
};

const mapYear = (item, index) => {
  const id = valueOf(item, "academicYearId", "AcademicYearId", "id", "Id") ?? index + 1;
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

export function AcademicProvider({ children }) {
  useLocation();
  const isAuthenticated = Boolean(getAuthToken());

  // Connect to Campus Context to filter boards dynamically based on selected campus
  const campusContext = useCampusContext();
  const selectedCampus = campusContext?.selectedCampus;

  const [allBoards, setAllBoards] = useState(() => uniqueById(readStored(getTenantKey("cms_cached_boards")) || []));
  const [academicYears, setAcademicYears] = useState(() => uniqueById(readStored(getTenantKey("cms_cached_academic_years")) || []));
  const [boardsLoading, setBoardsLoading] = useState(false);
  const [academicYearsLoading, setAcademicYearsLoading] = useState(false);
  const [boardsError, setBoardsError] = useState("");
  const [academicYearsError, setAcademicYearsError] = useState("");
  const [selectedBoard, setSelectedBoardState] = useState(() => readStored(getTenantKey(BOARD_STORAGE_KEY)) || null);
  const [selectedAcademicYear, setSelectedAcademicYearState] = useState(() => readStored(getTenantKey(YEAR_STORAGE_KEY)) || null);
  const [refreshToken, setRefreshToken] = useState(0);

  const selectedBoardId = boardIdOf(selectedBoard);
  const selectedAcademicYearId = yearIdOf(selectedAcademicYear);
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
      return uniqueById(affiliated.map(mapBoard));
    }

    if (boardNames.length > 0) {
      return uniqueById(boardNames.map((name, index) => {
        return {
          id: String(index + 1),
          boardId: index + 1,
          code: name.slice(0, 6).toUpperCase(),
          name,
          boardName: name,
        };
      }));
    }

    if (isTenantCollege) return [];
    return allBoards;
  }, [allBoards, selectedCampus]);

  // Keep selectedBoard in sync with the campus's available boards
  useEffect(() => {
    if (!boards?.length) {
      setSelectedBoardState(null);
      persist(getTenantKey(BOARD_STORAGE_KEY), null);
      return;
    }

    setSelectedBoardState((current) => {
      const isCurrentValid = current && boards.some((b) => sameBoard(b, current));
      if (isCurrentValid) return current;

      const next = boards[0];
      persist(getTenantKey(BOARD_STORAGE_KEY), next);
      return next;
    });
  }, [boards]);

  const setSelectedBoard = useCallback((boardOrId) => {
    const pool = boards.length ? boards : allBoards;
    const board = typeof boardOrId === "object" && boardOrId !== null 
      ? boardOrId 
      : pool.find((item) => item && (String(item.id) === String(boardOrId) || String(item.code) === String(boardOrId) || String(item.name) === String(boardOrId))) ?? null;
    setSelectedBoardState(board);
    persist(getTenantKey(BOARD_STORAGE_KEY), board);
  }, [boards, allBoards]);

  const setSelectedAcademicYear = useCallback((yearOrId) => {
    const year = typeof yearOrId === "object" && yearOrId !== null ? yearOrId : academicYears.find((item) => item && (String(item.id) === String(yearOrId) || normalize(item.code) === normalize(yearOrId) || normalize(item.name) === normalize(yearOrId))) ?? null;
    setSelectedAcademicYearState(year);
    persist(getTenantKey(YEAR_STORAGE_KEY), year);
  }, [academicYears]);

  const allBoardsRef = useRef([]);
  const pendingPreferredYearRef = useRef(null);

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
      const fetched = uniqueById(asList(response).filter(isActive).map(mapBoard));
      setAllBoards(fetched);
      persist(getTenantKey("cms_cached_boards"), fetched);
    }).catch(() => {
      if (!active) return;
      const fallbackBoards = uniqueById(readStored(getTenantKey("cms_cached_boards")) || []);
      setAllBoards(fallbackBoards);
      setBoardsError("");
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
    const u = getAuthUser();
    const isTenantCollege = Boolean(u?.collegeId && Number(u.collegeId) > 1);
    const effectiveBoardId = selectedBoardId || boardIdOf(selectedBoard); const yearCacheKey = `${getTenantKey("cms_cached_academic_years")}_c${selectedCampus?.campusId || selectedCampus?.id || "0"}_b${effectiveBoardId || "0"}`;
    setAcademicYearsLoading(true);
    setAcademicYearsError("");
    const effectiveCampusId = selectedCampus?.campusId || selectedCampus?.id;
    const loadYears = async () => {
      const params = {
        isActive: true,
        ...(effectiveBoardId ? { boardId: effectiveBoardId } : {}),
        ...(effectiveCampusId ? { campusId: effectiveCampusId } : {})
      };
      try {
        return await apiClient.get(apiEndpoints.academicYears.active, { params });
      } catch {
        return apiClient.get(apiEndpoints.academicYears.list, {
          params: { ...params, Status: true },
        });
      }
    };

    loadYears().then((response) => {
      if (!active) return;
      const fetched = uniqueById(asList(response).filter((year) => {
        const boardId = valueOf(year, "boardId", "BoardId");
        const campusId = valueOf(year, "campusId", "CampusId");
        const campusNum = Number(campusId);
        const boardNum = Number(boardId);
        const matchesCampus =
          !effectiveCampusId || campusId == null || (Number.isFinite(campusNum) && campusNum <= 0) || String(campusId) === String(effectiveCampusId);
        const matchesBoard =
          !effectiveBoardId || boardId == null || (Number.isFinite(boardNum) && boardNum <= 0) || String(boardId) === String(effectiveBoardId);
        return matchesCampus && matchesBoard && isActive(year);
      }).map(mapYear));
      setAcademicYears(fetched);
      persist(yearCacheKey, fetched);
      const preferred = pendingPreferredYearRef.current;
      if (preferred) {
        pendingPreferredYearRef.current = null;
      }
      const preferredMapped = preferred ? mapYear(preferred) : null;
      setSelectedAcademicYearState((current) => {
        const preferredMatch = preferredMapped
          ? fetched.find((year) => sameYear(year, preferredMapped))
          : null;
        const next = preferredMatch ?? fetched.find((year) => sameYear(year, current)) ?? fetched[0] ?? null;
        persist(getTenantKey(YEAR_STORAGE_KEY), next);
        return next;
      });
    }).catch(() => {
      if (!active) return;
      const fallbackYears = uniqueById(readStored(yearCacheKey) || []);
      setAcademicYears(fallbackYears);
      setAcademicYearsError("");
      setSelectedAcademicYearState((current) => {
        const next = fallbackYears.find((year) => sameYear(year, current)) ?? fallbackYears[0] ?? null;
        persist(getTenantKey(YEAR_STORAGE_KEY), next);
        return next;
      });
    }).finally(() => active && setAcademicYearsLoading(false));
    return () => { active = false; };
  }, [isAuthenticated, selectedBoardId, selectedBoard, selectedCampus, refreshToken]);

  const value = useMemo(() => ({
    boards,
    allBoards,
    academicYears,
    selectedBoard,
    selectedBoardId,
    selectedAcademicYear,
    selectedAcademicYearId,
    setSelectedBoard,
    setSelectedAcademicYear,
    boardsLoading,
    academicYearsLoading,
    boardsError,
    academicYearsError,
    refreshAcademicContext,
  }), [
    academicYears,
    academicYearsError,
    academicYearsLoading,
    boards,
    allBoards,
    boardsError,
    boardsLoading,
    refreshAcademicContext,
    selectedAcademicYear,
    selectedAcademicYearId,
    selectedBoard,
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
    boardsError: "",
    academicYearsError: "",
    setSelectedBoard: () => {},
    setSelectedAcademicYear: () => {},
    refreshAcademicContext: () => {},
  };
}

export const useAcademic = useAcademicContext;
export default AcademicContext;
