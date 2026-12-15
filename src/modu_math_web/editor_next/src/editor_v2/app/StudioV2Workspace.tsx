import { useCallback, useEffect, useMemo, useState } from "react";
import type { StudentLocale } from "@modu/student-renderer";
import type { ProblemSummary } from "../../api/editorApi";
import { useStudioLease } from "../../konva_editor/StudioEditLock";
import { isConflictError } from "../adapters/mcpCommandBridge";
import {
  STANDARD_CANVAS_SIZE,
  computeLocalPreview,
  fetchProblemCatalog,
  loadProblemBundle,
  saveAndBuildProblem,
  type LoadedProblemBundle,
} from "../adapters/problemAdapter";
import { CanvasStageV2 } from "../canvas/CanvasStageV2";
import { executeCommand, type StudioCommand } from "../core/commands";
import {
  canRedo,
  canUndo,
  commitHistory,
  createHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from "../core/history";
import type {
  CenterViewMode,
  LeftRailTab,
  PreviewViewportPreset,
  SaveLifecycleState,
  V2AccountInfo,
} from "../core/types";
import { AdvancedPanelV2 } from "../features/advanced/AdvancedPanelV2";
import { CatalogPanel } from "../features/catalog/CatalogPanel";
import { I18nPanelV2 } from "../features/i18n/I18nPanelV2";
import { LayersPanel } from "../features/layers/LayersPanel";
import { ConflictBannerV2 } from "../features/persistence/ConflictBannerV2";
import { PreviewPanel } from "../features/preview/PreviewPanel";
import { ReviewPanelV2 } from "../features/review/ReviewPanelV2";
import { SourceImagePanelV2 } from "../features/source-image/SourceImagePanelV2";
import { RAIL_ITEMS, StudioShell } from "../shell/StudioShell";
import { WidgetCatalogPanel } from "../widgets/WidgetCatalogPanel";
import { WidgetInspectorPanel } from "../widgets/WidgetInspectorPanel";
import type { WidgetDefinition } from "../widgets/registry";

const RECENT_STORAGE_KEY = "onswim_studio_v2_recent";

function loadRecentIds(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export interface StudioV2WorkspaceProps {
  account: V2AccountInfo;
}

export function StudioV2Workspace({ account }: StudioV2WorkspaceProps) {
  const [activeRailTab, setActiveRailTab] = useState<LeftRailTab>("catalog");
  const [centerMode, setCenterMode] = useState<CenterViewMode>("canvas");
  const [previewViewport, setPreviewViewport] = useState<PreviewViewportPreset>("mobile");
  const [zoom, setZoom] = useState(1);
  const [showGrid, setShowGrid] = useState(true);

  const [problems, setProblems] = useState<ProblemSummary[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentIds());

  const [bundle, setBundle] = useState<LoadedProblemBundle | null>(null);
  const [history, setHistory] = useState<HistoryState | null>(null);
  const [loadingProblem, setLoadingProblem] = useState(false);
  const [problemError, setProblemError] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [saveState, setSaveState] = useState<SaveLifecycleState>("idle");
  const [saveMessage, setSaveMessage] = useState("");
  const [conflictMessage, setConflictMessage] = useState("");

  const studioWorkflowEnabled =
    typeof document !== "undefined" &&
    document.getElementById("root")?.dataset.studioWorkflow === "true";
  const leaseState = useStudioLease(studioWorkflowEnabled ? bundle?.problemId ?? null : null);

  const activeDocument = history?.present ?? bundle?.document ?? null;

  const refreshCatalog = useCallback(async (force = false) => {
    setCatalogLoading(true);
    setCatalogError("");
    try {
      const list = await fetchProblemCatalog(force);
      setProblems(list);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : "문항 목록을 불러오지 못했습니다.");
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const openProblem = useCallback(async (problemId: string) => {
    setLoadingProblem(true);
    setProblemError("");
    setSelectedIds([]);
    setSaveState("idle");
    setSaveMessage("");
    setConflictMessage("");
    try {
      const loaded = await loadProblemBundle(problemId);
      setBundle(loaded);
      setHistory(createHistory(loaded.document));
      setRecentIds((prev) => {
        const next = [problemId, ...prev.filter((id) => id !== problemId)].slice(0, 12);
        try {
          window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
    } catch (err) {
      setProblemError(err instanceof Error ? err.message : "문항을 불러오지 못했습니다.");
    } finally {
      setLoadingProblem(false);
    }
  }, []);

  const dispatchCommand = useCallback((command: StudioCommand, label: string) => {
    setHistory((prev) => {
      if (!prev) return prev;
      const result = executeCommand(prev.present, command);
      if (!result.ok) {
        if (result.issues.length > 0) {
          setSaveMessage(result.issues.map((i) => i.message).join(" / "));
        }
        return prev;
      }
      setSaveState("dirty");
      setSaveMessage(label);
      if (command.type === "widget.remove") {
        setSelectedIds((sel) => sel.filter((id) => !result.changedIds.includes(id)));
      } else if (command.type === "widget.insert" && result.changedIds.length > 0) {
        setSelectedIds(result.changedIds);
      }
      return commitHistory(prev, result.document, label);
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => (prev ? undoHistory(prev) : prev));
    setSaveState("dirty");
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => (prev ? redoHistory(prev) : prev));
    setSaveState("dirty");
  }, []);

  const handleInsertWidget = useCallback(
    (def: WidgetDefinition) => {
      const shapes = def.create();
      dispatchCommand({ type: "widget.insert", shapes }, `${def.label} 삽입`);
    },
    [dispatchCommand],
  );

  const handleSave = useCallback(async () => {
    if (!bundle || !activeDocument) return;
    setSaveState("saving");
    setSaveMessage("저장 및 컴파일 중...");
    try {
      const res = await saveAndBuildProblem(
        bundle.problemId,
        activeDocument,
        bundle.baseProblemJson,
        { rebuild: true },
      );
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              baseProblemJson: res.nextProblemJson,
              document: activeDocument,
              detail: {
                ...prev.detail,
                bank_revision: res.bankRevision ?? prev.detail.bank_revision,
                bank_digest: res.bankDigest ?? prev.detail.bank_digest,
              },
            }
          : prev,
      );
      setSaveState("saved");
      setConflictMessage("");
      setSaveMessage(`저장 완료 (패치 ${res.patches.length}건)`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "저장에 실패했습니다.";
      if (isConflictError(err)) {
        setSaveState("conflict");
        setConflictMessage(message);
      } else {
        setSaveState("error");
      }
      setSaveMessage(message);
    }
  }, [bundle, activeDocument]);

  useEffect(() => {
    void refreshCatalog(false);
  }, [refreshCatalog]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialProblem = params.get("problem");
    if (initialProblem) {
      void openProblem(initialProblem);
    }
  }, [openProblem]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedIds.length > 0) {
        e.preventDefault();
        dispatchCommand({ type: "widget.remove", ids: selectedIds }, "선택 삭제");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo, dispatchCommand, selectedIds]);

  const localPreviewContent = useMemo(() => {
    if (!bundle || !activeDocument) return null;
    return computeLocalPreview(activeDocument, bundle.baseProblemJson, bundle.detail);
  }, [bundle, activeDocument]);

  const selectedShapes = useMemo(() => {
    if (!activeDocument) return [];
    const set = new Set(selectedIds);
    return activeDocument.shapes.filter((s) => set.has(s.id));
  }, [activeDocument, selectedIds]);

  const activeSummary = useMemo(
    () => problems.find((p) => p.problem_id === bundle?.problemId) ?? null,
    [problems, bundle],
  );

  const locale: StudentLocale = bundle?.problemId.startsWith("uk/") ? "uk" : "ko";
  const railTitle = RAIL_ITEMS.find((r) => r.id === activeRailTab)?.label ?? "작업";

  return (
    <StudioShell
      activeRailTab={activeRailTab}
      onSelectRailTab={setActiveRailTab}
      topbarLeft={
        <>
          <span className="v2-brand">OnSwim Studio V2</span>
          <span className="v2-badge v2-badge-primary">
            {bundle ? bundle.problemId : "문항 미선택"}
          </span>
          {bundle?.detail.bank_revision !== undefined ? (
            <span className="v2-badge">rev {bundle.detail.bank_revision}</span>
          ) : null}
        </>
      }
      topbarCenter={
        <>
          <button
            type="button"
            className="v2-btn"
            disabled={!history || !canUndo(history)}
            onClick={handleUndo}
            data-testid="v2-undo"
          >
            실행취소
          </button>
          <button
            type="button"
            className="v2-btn"
            disabled={!history || !canRedo(history)}
            onClick={handleRedo}
            data-testid="v2-redo"
          >
            다시실행
          </button>
          <button
            type="button"
            className={`v2-btn ${centerMode === "canvas" ? "v2-btn-active" : ""}`}
            onClick={() => setCenterMode("canvas")}
          >
            캔버스
          </button>
          <button
            type="button"
            className={`v2-btn ${centerMode === "split" ? "v2-btn-active" : ""}`}
            onClick={() => setCenterMode("split")}
          >
            나란히
          </button>
          <button
            type="button"
            className={`v2-btn ${centerMode === "preview" ? "v2-btn-active" : ""}`}
            onClick={() => setCenterMode("preview")}
            data-testid="v2-mode-preview"
          >
            미리보기
          </button>
        </>
      }
      topbarRight={
        <>
          <button
            type="button"
            className="v2-btn v2-btn-primary"
            disabled={!bundle || saveState === "saving"}
            onClick={() => void handleSave()}
            data-testid="v2-save-btn"
          >
            {saveState === "saving" ? "저장 중..." : "저장"}
          </button>
          <a href="/editor-konva/" className="v2-btn">
            V1 에디터
          </a>
          <a href="/editor-konva/?studio=1" className="v2-btn">
            Studio 허브
          </a>
          {account.username ? <span className="v2-badge">{account.username}</span> : null}
          {account.authenticated ? (
            <button type="button" className="v2-btn" onClick={account.onLogout} disabled={account.busy}>
              로그아웃
            </button>
          ) : null}
        </>
      }
      leftPanelTitle={railTitle}
      leftPanelContent={
        activeRailTab === "catalog" ? (
          <CatalogPanel
            problems={problems}
            loading={catalogLoading}
            error={catalogError}
            activeProblemId={bundle?.problemId ?? null}
            recentProblemIds={recentIds}
            onSelectProblem={(id) => void openProblem(id)}
            onRefresh={() => void refreshCatalog(true)}
          />
        ) : activeRailTab === "widgets" ? (
          <WidgetCatalogPanel disabled={!bundle} onInsertWidget={handleInsertWidget} />
        ) : activeRailTab === "layers" ? (
          <LayersPanel
            document={activeDocument}
            preservedObjects={bundle?.preservedObjects ?? []}
            selectedIds={selectedIds}
            onSelectIds={setSelectedIds}
            onDispatch={dispatchCommand}
          />
        ) : activeRailTab === "source" ? (
          <SourceImagePanelV2
            problemId={bundle?.problemId ?? null}
            hasInputPng={Boolean(activeSummary?.has_input_png)}
            onSelectProblem={(id) => void openProblem(id)}
          />
        ) : activeRailTab === "review" ? (
          <ReviewPanelV2 problemId={bundle?.problemId ?? null} />
        ) : activeRailTab === "i18n" ? (
          <I18nPanelV2
            problemId={bundle?.problemId ?? null}
            detail={bundle?.detail ?? null}
            summary={activeSummary}
            document={activeDocument}
            onSwitchProblem={(id) => void openProblem(id)}
          />
        ) : activeRailTab === "advanced" ? (
          <AdvancedPanelV2
            detail={bundle?.detail ?? null}
            document={activeDocument}
            baseProblemJson={bundle?.baseProblemJson ?? null}
          />
        ) : (
          <div className="v2-empty">{railTitle} 패널은 다음 단계에서 활성화됩니다.</div>
        )
      }
      centerContent={
        <>
          <div className="v2-center-toolbar">
            <div className="v2-row">
              <span>기준 캔버스: {STANDARD_CANVAS_SIZE} × {STANDARD_CANVAS_SIZE} (1:1)</span>
              {bundle && bundle.preservedObjects.length > 0 ? (
                <span className="v2-badge v2-badge-warn">
                  보존 객체 {bundle.preservedObjects.length}건 (읽기 전용)
                </span>
              ) : null}
            </div>
            <div className="v2-row">
              <button
                type="button"
                className={`v2-btn ${showGrid ? "v2-btn-active" : ""}`}
                style={{ height: 26 }}
                onClick={() => setShowGrid((g) => !g)}
              >
                격자
              </button>
              <button
                type="button"
                className="v2-btn"
                style={{ height: 26 }}
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
              >
                -
              </button>
              <span>{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                className="v2-btn"
                style={{ height: 26 }}
                onClick={() => setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(2))))}
              >
                +
              </button>
              <button type="button" className="v2-btn" style={{ height: 26 }} onClick={() => setZoom(1)}>
                100%
              </button>
            </div>
          </div>

          <ConflictBannerV2
            conflictMessage={conflictMessage}
            lease={leaseState.lease}
            onReloadLatest={() => {
              if (bundle) void openProblem(bundle.problemId);
            }}
            onDismissConflict={() => setConflictMessage("")}
          />

          {problemError ? (
            <div style={{ padding: 16 }}>
              <div className="v2-alert v2-alert-danger">{problemError}</div>
            </div>
          ) : loadingProblem ? (
            <div className="v2-empty">문항을 불러오는 중...</div>
          ) : centerMode === "split" ? (
            <div className="v2-split-grid">
              <div className="v2-split-pane">
                {activeDocument ? (
                  <CanvasStageV2
                    shapes={activeDocument.shapes}
                    canvasWidth={activeDocument.canvas.width}
                    canvasHeight={activeDocument.canvas.height}
                    zoom={zoom}
                    showGrid={showGrid}
                    interactive={true}
                    selectedIds={selectedIds}
                    onSelectIds={setSelectedIds}
                    onMoveShape={(shapeId, dx, dy) =>
                      dispatchCommand({ type: "widget.move", ids: [shapeId], dx, dy }, "객체 이동")
                    }
                  />
                ) : (
                  <div className="v2-empty">좌측 문제 탐색에서 문항을 선택하세요.</div>
                )}
              </div>
              <div className="v2-split-pane">
                <PreviewPanel
                  problemId={bundle?.problemId ?? null}
                  localPreviewContent={localPreviewContent}
                  locale={locale}
                  viewport={previewViewport}
                  onChangeViewport={setPreviewViewport}
                />
              </div>
            </div>
          ) : centerMode === "preview" ? (
            <div className="v2-stage-viewport">
              <PreviewPanel
                problemId={bundle?.problemId ?? null}
                localPreviewContent={localPreviewContent}
                locale={locale}
                viewport={previewViewport}
                onChangeViewport={setPreviewViewport}
              />
            </div>
          ) : (
            <div className="v2-stage-viewport">
              {activeDocument ? (
                <CanvasStageV2
                  shapes={activeDocument.shapes}
                  canvasWidth={activeDocument.canvas.width}
                  canvasHeight={activeDocument.canvas.height}
                  zoom={zoom}
                  showGrid={showGrid}
                  interactive={true}
                  selectedIds={selectedIds}
                  onSelectIds={setSelectedIds}
                  onMoveShape={(shapeId, dx, dy) =>
                    dispatchCommand({ type: "widget.move", ids: [shapeId], dx, dy }, "객체 이동")
                  }
                />
              ) : (
                <div className="v2-empty">좌측 문제 탐색에서 문항을 선택하세요.</div>
              )}
            </div>
          )}
        </>
      }
      rightPanelTitle="선택 객체 속성"
      rightPanelContent={
        <WidgetInspectorPanel selectedShapes={selectedShapes} onDispatch={dispatchCommand} />
      }
      statusbarLeft={
        <>
          <span>저장 상태: {saveState}</span>
          {saveMessage ? <span>· {saveMessage}</span> : null}
        </>
      }
      statusbarRight={
        <>
          <span>배율 {Math.round(zoom * 100)}%</span>
          <span>·</span>
          <span>
            {bundle?.detail.bank_digest ? `digest ${bundle.detail.bank_digest.slice(0, 8)}` : "미선택"}
          </span>
        </>
      }
    />
  );
}
