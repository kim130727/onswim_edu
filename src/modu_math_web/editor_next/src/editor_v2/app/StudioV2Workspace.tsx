import { useCallback, useEffect, useMemo, useState } from "react";
import type { StudentLocale } from "@modu/student-renderer";
import type { ProblemSummary } from "../../api/editorApi";
import {
  STANDARD_CANVAS_SIZE,
  computeLocalPreview,
  fetchProblemCatalog,
  loadProblemBundle,
  type LoadedProblemBundle,
} from "../adapters/problemAdapter";
import { CanvasStageV2 } from "../canvas/CanvasStageV2";
import type {
  CenterViewMode,
  LeftRailTab,
  PreviewViewportPreset,
  V2AccountInfo,
} from "../core/types";
import { CatalogPanel } from "../features/catalog/CatalogPanel";
import { PreviewPanel } from "../features/preview/PreviewPanel";
import { RAIL_ITEMS, StudioShell } from "../shell/StudioShell";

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
  const [loadingProblem, setLoadingProblem] = useState(false);
  const [problemError, setProblemError] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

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
    try {
      const loaded = await loadProblemBundle(problemId);
      setBundle(loaded);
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

  const localPreviewContent = useMemo(() => {
    if (!bundle) return null;
    return computeLocalPreview(bundle.document, bundle.baseProblemJson, bundle.detail);
  }, [bundle]);

  const selectedShapes = useMemo(() => {
    if (!bundle) return [];
    const set = new Set(selectedIds);
    return bundle.document.shapes.filter((s) => set.has(s.id));
  }, [bundle, selectedIds]);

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
            나란히 보기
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
        ) : (
          <div className="v2-empty">
            {railTitle} 패널은 다음 단계에서 활성화됩니다.
          </div>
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

          {problemError ? (
            <div style={{ padding: 16 }}>
              <div className="v2-alert v2-alert-danger">{problemError}</div>
            </div>
          ) : loadingProblem ? (
            <div className="v2-empty">문항을 불러오는 중...</div>
          ) : centerMode === "split" ? (
            <div className="v2-split-grid">
              <div className="v2-split-pane">
                {bundle ? (
                  <CanvasStageV2
                    shapes={bundle.document.shapes}
                    canvasWidth={bundle.document.canvas.width}
                    canvasHeight={bundle.document.canvas.height}
                    zoom={zoom}
                    showGrid={showGrid}
                    interactive={false}
                    selectedIds={selectedIds}
                    onSelectIds={setSelectedIds}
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
              {bundle ? (
                <CanvasStageV2
                  shapes={bundle.document.shapes}
                  canvasWidth={bundle.document.canvas.width}
                  canvasHeight={bundle.document.canvas.height}
                  zoom={zoom}
                  showGrid={showGrid}
                  interactive={false}
                  selectedIds={selectedIds}
                  onSelectIds={setSelectedIds}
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
        !bundle ? (
          <div className="v2-empty">문항을 선택하면 객체 속성이 표시됩니다.</div>
        ) : selectedShapes.length === 0 ? (
          <div>
            <div className="v2-section-title">문항 요약</div>
            <div className="v2-field">
              <span className="v2-field-label">문제 ID</span>
              <div>{bundle.problemId}</div>
            </div>
            <div className="v2-field">
              <span className="v2-field-label">도형 / 교구 수</span>
              <div>{bundle.document.shapes.length}개</div>
            </div>
            <div className="v2-field">
              <span className="v2-field-label">캔버스 크기</span>
              <div>
                {bundle.document.canvas.width} × {bundle.document.canvas.height}
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div className="v2-section-title">선택 객체 ({selectedShapes.length}개)</div>
            {selectedShapes.map((shape) => (
              <div key={shape.id} className="v2-alert">
                <strong>{shape.type}</strong> · {shape.id}
                <div style={{ fontSize: "0.75rem", color: "var(--v2-text-muted)", marginTop: 4 }}>
                  x: {Math.round(shape.x)}, y: {Math.round(shape.y)}
                </div>
              </div>
            ))}
          </div>
        )
      }
      statusbarLeft={
        <>
          <span>상태: 읽기 전용 탐색 (1단계)</span>
          <span>·</span>
          <span>문항 수: {problems.length.toLocaleString()}</span>
        </>
      }
      statusbarRight={
        <>
          <span>배율 {Math.round(zoom * 100)}%</span>
          <span>·</span>
          <span>{bundle?.detail.bank_digest ? `digest ${bundle.detail.bank_digest.slice(0, 8)}` : "미선택"}</span>
        </>
      }
    />
  );
}
