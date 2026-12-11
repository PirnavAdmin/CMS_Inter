import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Upload } from "lucide-react";
import apiClient from "@/api/axios.js";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useFacultySafe } from "../FacultyContext.jsx";
import PreviousYearPapers from "@/modules/admin/AdminExaminations/PreviousYearPapers/PreviousYearPapers.jsx";
import UploadExamPaper from "@/modules/admin/AdminExaminations/PreviousYearPapers/UploadExamPaper.jsx";
import {
  deleteExamPaperFile,
  getApiErrorMessage,
  getPreviousYearPapers,
  replaceExamPaperFile,
} from "@/modules/admin/AdminExaminations/PreviousYearPapers/examPaperService.js";

const normalizeId = (value) => (value == null || value === "" ? "" : String(value));
const ensureArray = (value) => (Array.isArray(value) ? value : []);
const unwrap = (response) => {
  const payload = response?.data;
  if (payload && typeof payload === "object" && "data" in payload) {
    return ensureArray(payload.data);
  }
  return ensureArray(payload);
};

export default function FacultyQuestionPapers() {
  const facultyCtx = useFacultySafe();
  const { selectedCampus, selectedCampusId } = useCampusContext();
  const {
    selectedBoardId,
    selectedAcademicYearId,
    academicYears: contextAcademicYears = [],
  } = useAcademicContext();

  const [searchParams, setSearchParams] = useSearchParams();
  const isUploadPaperView = searchParams.get("action") === "upload-paper";

  const [previousYearPapers, setPreviousYearPapers] = useState([]);
  const [loadingPreviousPapers, setLoadingPreviousPapers] = useState(false);
  const [editingPaperRecord, setEditingPaperRecord] = useState(null);

  const [academicYears, setAcademicYears] = useState([]);
  const [academicLevels, setAcademicLevels] = useState([]);
  const [groups, setGroups] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [subjects, setSubjects] = useState([]);

  const effectiveCampusId = useMemo(() => {
    const rawId =
      selectedCampusId ?? selectedCampus?.campusId ?? selectedCampus?.id ?? "";
    return normalizeId(rawId);
  }, [selectedCampus, selectedCampusId]);

  const effectiveBoardId = useMemo(
    () => normalizeId(selectedBoardId),
    [selectedBoardId]
  );

  const effectiveAcademicYearId = useMemo(
    () => normalizeId(selectedAcademicYearId),
    [selectedAcademicYearId]
  );

  const showToast = useCallback(
    (text, type = "success") => {
      if (facultyCtx?.notify) {
        facultyCtx.notify(text, type);
      }
    },
    [facultyCtx]
  );

  const effectiveAcademicYears = useMemo(() => {
    if (academicYears.length > 0) return academicYears;
    return ensureArray(contextAcademicYears).map((y) => ({
      id: normalizeId(y.academicYearId ?? y.id ?? y.AcademicYearId),
      name: y.academicYearName ?? y.yearName ?? y.name ?? y.AcademicYearName,
      code: y.code ?? y.academicYearName ?? y.name ?? y.AcademicYearName,
      boardId: normalizeId(y.boardId ?? y.BoardId),
      campusId: normalizeId(y.campusId ?? y.CampusId),
      isActive: y.isActive !== false,
    }));
  }, [academicYears, contextAcademicYears]);

  // Load previous year papers when in list view
  useEffect(() => {
    if (isUploadPaperView) return undefined;
    const controller = new AbortController();
    let active = true;
    setLoadingPreviousPapers(true);

    getPreviousYearPapers(
      {
        campusId: effectiveCampusId || undefined,
        boardId: effectiveBoardId || undefined,
        academicYearId: effectiveAcademicYearId || undefined,
      },
      controller.signal
    )
      .then((rows) => {
        if (active) setPreviousYearPapers(rows);
      })
      .catch((err) => {
        if (!active || err?.name === "CanceledError" || err?.code === "ERR_CANCELED") {
          return;
        }
        showToast(
          getApiErrorMessage(err, "Failed to load previous year question papers."),
          "error"
        );
      })
      .finally(() => {
        if (active) setLoadingPreviousPapers(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    isUploadPaperView,
    effectiveCampusId,
    effectiveBoardId,
    effectiveAcademicYearId,
    showToast,
  ]);

  // Load master academic lookups needed by UploadExamPaper
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let active = true;

    const loadMasterData = async () => {
      try {
        const [yearsRes, levelsRes, groupsRes, subjectsRes, programsRes] =
          await Promise.allSettled([
            apiClient
              .get("/api/v1/academic-years", {
                signal,
                params: {
                  ...(effectiveCampusId
                    ? { campusId: effectiveCampusId, CampusId: effectiveCampusId }
                    : {}),
                  ...(effectiveBoardId
                    ? { boardId: effectiveBoardId, BoardId: effectiveBoardId }
                    : {}),
                  isActive: true,
                },
              })
              .catch(() => null),
            apiClient.get("/api/v1/academic-levels", { signal }),
            apiClient.get("/api/v1/groups", { signal }).catch((err) => {
              if (signal?.aborted) throw err;
              return apiClient
                .get("/api/v1/groups/dropdown", { signal })
                .catch(() => null);
            }),
            apiClient.get("/api/v1/subjects", { signal }).catch(() => null),
            apiClient.get("/api/v1/programs", { signal }),
          ]);

        if (!active) return;

        if (yearsRes?.status === "fulfilled" && yearsRes.value) {
          const mappedYears = unwrap(yearsRes.value)
            .map((y) => ({
              id: normalizeId(y.academicYearId ?? y.id ?? y.AcademicYearId),
              name:
                y.academicYearName ??
                y.yearName ??
                y.name ??
                y.AcademicYearName,
              code:
                y.code ??
                y.academicYearName ??
                y.name ??
                y.AcademicYearName,
              boardId: normalizeId(y.boardId ?? y.BoardId),
              campusId: normalizeId(y.campusId ?? y.CampusId),
              isActive: y.isActive !== false,
            }))
            .filter((y) => y.name);
          if (mappedYears.length > 0) {
            setAcademicYears(mappedYears);
          }
        }

        if (levelsRes.status === "fulfilled") {
          setAcademicLevels(
            unwrap(levelsRes.value).map((l) => ({
              id: normalizeId(l.academicLevelId ?? l.id),
              name: l.academicLevelName ?? l.levelName ?? l.name,
              code: l.levelCode ?? l.code ?? "",
              boardId: normalizeId(l.boardId),
            }))
          );
        }

        let extractedPrograms = [];
        if (groupsRes.status === "fulfilled" && groupsRes.value) {
          const mappedGroups = unwrap(groupsRes.value).map((g) => {
            const gid = normalizeId(g.groupId ?? g.id);
            const progs = ensureArray(g.programs).map((p) => ({
              id: normalizeId(p.programId ?? p.id),
              name: p.programName ?? p.name,
              code: p.programCode ?? p.code ?? "",
              groupId: gid,
              candidateStrength:
                Number(p.candidateStrength ?? p.strength ?? p.capacity) || 0,
              capacity: Number(p.capacity ?? p.candidateStrength) || 0,
              isActive: p.isActive !== false,
              objectivePatternCodes: p.objectivePatternCodes || [],
            }));
            return {
              id: gid,
              name: g.groupName ?? g.name,
              code: g.groupCode ?? g.code ?? "",
              boardId: normalizeId(g.boardId),
              programs: progs,
              isActive: g.isActive !== false,
            };
          });
          setGroups(mappedGroups);
          extractedPrograms = mappedGroups.flatMap((g) => g.programs || []);
        }

        if (programsRes.status === "fulfilled" && programsRes.value) {
          const rawProgs = unwrap(programsRes.value);
          const map = new Map(
            extractedPrograms.map((p) => [`${p.groupId}_${p.id}`, p])
          );
          rawProgs.forEach((rp) => {
            const rId = normalizeId(rp.programId ?? rp.id);
            const rGid = normalizeId(rp.groupId);
            if (rGid) {
              map.set(`${rGid}_${rId}`, {
                id: rId,
                name: rp.programName ?? rp.name,
                code: rp.programCode ?? rp.code ?? "",
                groupId: rGid,
                candidateStrength:
                  Number(rp.candidateStrength ?? rp.strength ?? rp.capacity) || 0,
                capacity: Number(rp.capacity ?? rp.candidateStrength) || 0,
                isActive: rp.isActive !== false,
                objectivePatternCodes: rp.objectivePatternCodes || [],
              });
            } else {
              Array.from(map.values()).forEach((p) => {
                if (p.id === rId) {
                  if (rp.programName && !p.name) p.name = rp.programName;
                  if (rp.programCode && !p.code) p.code = rp.programCode;
                }
              });
            }
          });
          setPrograms(Array.from(map.values()));
        } else if (extractedPrograms.length > 0) {
          setPrograms(extractedPrograms);
        }

        if (subjectsRes?.status === "fulfilled" && subjectsRes.value) {
          setSubjects(
            unwrap(subjectsRes.value).map((s) => ({
              id: normalizeId(s.subjectId ?? s.id),
              name: s.subjectName ?? s.name,
              code: s.subjectCode ?? s.code ?? "",
              academicLevelIds: ensureArray(
                s.academicLevelIds || (s.academicLevelId ? [s.academicLevelId] : [])
              ).map(normalizeId),
              groupIds: ensureArray(
                s.groupIds || (s.groupId ? [s.groupId] : [])
              ).map(normalizeId),
              programIds: ensureArray(
                s.programIds || (s.programId ? [s.programId] : [])
              ).map(normalizeId),
              facultyIds: ensureArray(
                s.facultyIds || (s.facultyId ? [s.facultyId] : [])
              ).map(normalizeId),
              isActive: s.isActive !== false,
            }))
          );
        }
      } catch (err) {
        if (!active || err?.name === "CanceledError" || err?.code === "ERR_CANCELED") {
          return;
        }
        showToast(
          getApiErrorMessage(err, "Failed to load academic master data."),
          "error"
        );
      }
    };

    loadMasterData();
    return () => {
      active = false;
      controller.abort();
    };
  }, [effectiveCampusId, effectiveBoardId, showToast]);

  const openUploadPaperScreen = useCallback(() => {
    setEditingPaperRecord(null);
    const next = new URLSearchParams(searchParams);
    next.set("action", "upload-paper");
    setSearchParams(next);
  }, [searchParams, setSearchParams]);

  const backToPreviousPapers = useCallback(
    (savedResult = null) => {
      if (savedResult) {
        const incomingList = Array.isArray(savedResult)
          ? savedResult
          : [savedResult];
        setPreviousYearPapers((prev) => {
          let next = [...prev];
          incomingList.forEach((savedRecord) => {
            const idx = next.findIndex(
              (item) => String(item.id) === String(savedRecord.id)
            );
            if (idx >= 0) {
              next[idx] = savedRecord;
            } else {
              next = [savedRecord, ...next];
            }
          });
          return next;
        });
      }
      setEditingPaperRecord(null);
      const next = new URLSearchParams(searchParams);
      next.delete("action");
      setSearchParams(next);
    },
    [searchParams, setSearchParams]
  );

  const handleDeletePaperFile = useCallback(async (recordId, fileId) => {
    await deleteExamPaperFile(fileId);
    setPreviousYearPapers((prev) =>
      prev
        .map((record) => {
          if (String(record.id) !== String(recordId)) return record;
          const remainingFiles = (record.files || []).filter(
            (f) => String(f.id) !== String(fileId)
          );
          return { ...record, files: remainingFiles };
        })
        .filter((record) => (record.files || []).length > 0)
    );
  }, []);

  const handleReplacePaperFile = useCallback(async (recordId, fileId, newFile) => {
    const updatedFile = await replaceExamPaperFile(fileId, newFile);
    const now = updatedFile?.uploadedAt || new Date().toISOString();
    setPreviousYearPapers((prev) =>
      prev.map((record) => {
        if (String(record.id) !== String(recordId)) return record;
        return {
          ...record,
          lastUploadedAt: now,
          files: (record.files || []).map((f) =>
            String(f.id) === String(fileId) ? { ...f, ...updatedFile } : f
          ),
        };
      })
    );
    return updatedFile;
  }, []);

  return (
    <div className="cms-page-content" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 700, color: "var(--cms-text)" }}>
            {isUploadPaperView ? "Upload Exam Paper" : "Question Papers"}
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: "0.875rem", color: "var(--cms-muted)" }}>
            {isUploadPaperView
              ? "Upload previous year question paper files for an examination and subject."
              : "Browse, preview, download, and upload previous year examination question papers."}
          </p>
        </div>

        {!isUploadPaperView && (
          <button
            type="button"
            className="cms-btn cms-btn-primary"
            onClick={openUploadPaperScreen}
          >
            <Upload size={16} /> Upload Exam Paper
          </button>
        )}
      </div>

      {isUploadPaperView ? (
        <UploadExamPaper
          key={editingPaperRecord?.id || "new-paper"}
          effectiveCampusId={effectiveCampusId}
          selectedBoardId={effectiveBoardId}
          selectedAcademicYearId={effectiveAcademicYearId}
          academicYears={effectiveAcademicYears}
          groups={groups}
          programs={programs}
          academicLevels={academicLevels}
          subjects={subjects}
          editingRecord={editingPaperRecord}
          onBack={() => backToPreviousPapers(null)}
          onUploadSuccess={(savedRecord) => backToPreviousPapers(savedRecord)}
          showToast={showToast}
        />
      ) : (
        <PreviousYearPapers
          records={previousYearPapers}
          loading={loadingPreviousPapers}
          onOpenUpload={openUploadPaperScreen}
          onDeleteFile={handleDeletePaperFile}
          onReplaceFile={handleReplacePaperFile}
          showToast={showToast}
        />
      )}
    </div>
  );
}
