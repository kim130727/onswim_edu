// Lucian UX/UI Prompt #026 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#026
import { handleRadius, handleHitWidth } from "./editor_ux/touchHandles";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Circle, Group, Layer, Line, Path, Rect, Stage, Text } from "react-konva";
import type Konva from "konva";
import { DirectHandles } from "./editor_ux/DirectHandles";
import { InlineMathText, InteractiveWidgetHost, readVisualAid, type VisualAid } from "@modu/student-renderer";
import type { CanvasPresentation, TutorRendererOverlay } from "../api/editorApi";
import type { BaseTenBlockKind, ConnectorShape, EditorShape, LineShape, PathShape, TableShape } from "../types/editorShape";
import { scalePathData } from "../utils/pathData";
import { connectorBounds, connectorControl, connectorEnd, connectorPathData, connectorStart } from "./connectorGeometry";
import { estimateTextWidth, fittedTextHeight, normalizedTextBoxHeight, normalizedTextBoxWidth } from "./converters";
import { detectAutoFlowBlocks } from "./flowBlockAutoDetect";
import { KONVA_PREVIEW_FONT_FAMILY, KONVA_PREVIEW_FONT_LOAD_SPEC } from "./fonts";
import { ShapeRenderer } from "./ShapeRenderer";
import { RichMathTextEditor } from "./RichMathTextEditor";
import { adjustableShapePoint } from "./shapeGeometry";
import {
  getTableCell,
  hitTestTableCell,
  MIN_TABLE_COL_WIDTH,
  MIN_TABLE_ROW_HEIGHT,
  resizeTableColumnDivider,
  resizeTableProportionally,
  resizeTableRowDivider,
  tableColumnEdges,
  tableRowEdges,
  tableTotalHeight,
  tableTotalWidth,
  upsertTableCell,
} from "./tableUtils";
import type { ShapePreset } from "./KonvaToolbar";
import {
  answerSlotReviews,
  type AnswerBindingOption,
  type AnswerBindingStatus,
  type AnswerChoiceReview,
  type AnswerPresentationMode,
  type AnswerSlotReview,
} from "./answerReview";
import { EditorOverlayLayer, getShapeSelectionBadge, type TransformHudState } from "./editor_ux/EditorOverlayLayer";
import { FloatingToolbar, type EditorToolMode } from "./editor_ux/FloatingToolbar";
import { ContextMenu, type ContextMenuState } from "./editor_ux/ContextMenu";
import type { AlignMode, DistributeMode } from "./editor_ux/alignDistribute";
import type { LayerOrderAction } from "./editor_ux/layerOrder";
import { expandSelectionWithGroups, findGroupForShape, hasGroupedSelection, type EditorGroupMap } from "./editor_ux/editorGroups";
import { createShapeFromDrag } from "./drawShape";
import { insertPolygonVertex, removePolygonVertex, updatePolygonVertex } from "./editor_ux/polygonVertices";
import { parseQuadraticArcPath, QuadraticArcHandles, updateQuadraticArcShape } from "./editor_ux/quadraticArcHandles";
import { SpatialSnapIndex } from "./editor_ux/spatialIndex";
import {
  DEFAULT_SMART_SNAP_CONFIG,
  snapPoint,
  snapRotationAngle,
  snapShapeTranslation,
  type SmartSnapConfig,
  type SnapGuide,
  type SnapMarker,
} from "./editor_ux/smartSnap";

interface ProblemContentLayerHandlers {
  setNodeRef: (shapeId: string, node: Konva.Node | null) => void;
  selectShape: (shapeId: string, event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  hoverEnter: (shapeId: string) => void;
  hoverLeave: (shapeId: string) => void;
  doubleClick: (shape: EditorShape, event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  dragStart: (shapeId: string) => void;
  dragMove: (shapeId: string, event: Konva.KonvaEventObject<DragEvent>) => void;
  dragEnd: (shapeId: string, event: Konva.KonvaEventObject<DragEvent>) => void;
  contextMenu: (shape: EditorShape, event: Konva.KonvaEventObject<MouseEvent>) => void;
}

interface ProblemContentLayerProps {
  offsetX: number;
  offsetY: number;
  scale: number;
  crop: { x: number; y: number; width: number; height: number };
  hasInteractiveWidgets: boolean;
  displayShapes: readonly EditorShape[];
  selectedIdSet: ReadonlySet<string>;
  activeTableCell: { shapeId: string; row: number; col: number } | null;
  interactive: boolean;
  answerReviewMode: boolean;
  editorGroups: EditorGroupMap;
  hasOnEditAid: boolean;
  handlersRef: React.RefObject<ProblemContentLayerHandlers>;
}

const ProblemContentLayer = memo(function ProblemContentLayer({
  offsetX,
  offsetY,
  scale,
  crop,
  hasInteractiveWidgets,
  displayShapes,
  selectedIdSet,
  activeTableCell,
  interactive,
  answerReviewMode,
  editorGroups,
  hasOnEditAid,
  handlersRef,
}: ProblemContentLayerProps) {
  return (
    <Layer x={offsetX} y={offsetY} scaleX={scale} scaleY={scale}>
      <Rect
        x={crop.x}
        y={crop.y}
        width={crop.width}
        height={crop.height}
        fill={hasInteractiveWidgets ? undefined : "#ffffff"}
        stroke="#cbd5e1"
        strokeWidth={1}
        listening={false}
      />
      {displayShapes.map((shape) => {
        const hasDoubleClick =
          (shape.type === "image" && !shape.locked && hasOnEditAid && !findGroupForShape(editorGroups, shape.id)) ||
          (shape.type === "interactiveWidget" && !answerReviewMode) ||
          (shape.type === "table" && !answerReviewMode && !shape.locked) ||
          (!answerReviewMode && Boolean(findGroupForShape(editorGroups, shape.id)));
        return (
          <ShapeRenderer
            key={shape.id}
            shape={shape}
            isSelected={selectedIdSet.has(shape.id)}
            scale={scale}
            activeTableCell={
              shape.type === "table" && activeTableCell?.shapeId === shape.id
                ? { row: activeTableCell.row, col: activeTableCell.col }
                : null
            }
            interactive={interactive}
            nodeRef={(node) => handlersRef.current.setNodeRef(shape.id, node)}
            onSelect={(event) => handlersRef.current.selectShape(shape.id, event)}
            onHoverEnter={(id) => handlersRef.current.hoverEnter(id)}
            onHoverLeave={(id) => handlersRef.current.hoverLeave(id)}
            onDoubleClick={
              hasDoubleClick
                ? (event) => handlersRef.current.doubleClick(shape, event)
                : undefined
            }
            onDragStart={() => handlersRef.current.dragStart(shape.id)}
            onDragMove={(event) => handlersRef.current.dragMove(shape.id, event)}
            onDragEnd={(event) => handlersRef.current.dragEnd(shape.id, event)}
            onContextMenu={(event) => handlersRef.current.contextMenu(shape, event)}
          />
        );
      })}
    </Layer>
  );
});

interface KonvaStageProps {
  width: number;
  height: number;
  shapes: EditorShape[];
  selectedShapeIds: string[];
  tutorOverlays?: TutorRendererOverlay[];
  activeTutorOverlayIndex?: number | null;
  drawingPreset?: ShapePreset | null;
  toolMode?: EditorToolMode;
  editorGroups?: EditorGroupMap;
  snapConfig?: SmartSnapConfig;
  showGrid?: boolean;
  canPaste?: boolean;
  answerReviewMode?: boolean;
  highlightedAnswerIndex?: number | null;
  answerOptions?: AnswerBindingOption[];
  answerChoices?: AnswerChoiceReview[];
  answerPresentationMode?: AnswerPresentationMode;
  canvasPresentation?: CanvasPresentation | null;
  hiddenPromptIds?: readonly string[] | null;
  diagramRegionIds?: ReadonlySet<string>;
  showAnswerCanvas?: boolean;
  centerStageMode?: "problem" | "answer";
  onCenterStageModeChange?: (mode: "problem" | "answer") => void;
  centerStageAnswerBadge?: number;
  editorPanel?: ReactNode;
  reviewPanel?: ReactNode;
  answerAreaEditor?: ReactNode;
  showFloatingDock?: boolean;
  onSelectShapes: (ids: string[]) => void;
  onChangeShapes: (shapes: EditorShape[]) => void;
  activeTableCell?: { shapeId: string; row: number; col: number } | null;
  onSelectTableCell?: (cell: { shapeId: string; row: number; col: number } | null) => void;
  onConvertShapesToAnswer?: (ids: string[]) => void;
  onRestoreShapesFromAnswer?: (ids: string[]) => void;
  onEditAid?: (aid: VisualAid, id: string) => void;
  onEditPresentationShape?: (id: string) => void;
  onDrawShape?: (preset: ShapePreset, start: CanvasPoint, end: CanvasPoint, points?: CanvasPoint[]) => void;
  onDrawingComplete?: () => void;
  onToolModeChange?: (mode: EditorToolMode) => void;
  onStartDrawPreset?: (preset: ShapePreset) => void;
  onAddText?: () => void;
  onAddMath?: () => void;
  onSnapConfigChange?: (patch: Partial<SmartSnapConfig>) => void;
  onShowGridChange?: (next: boolean) => void;
  onAlignShapes?: (mode: AlignMode) => void;
  onDistributeShapes?: (mode: DistributeMode) => void;
  onReorderLayer?: (action: LayerOrderAction) => void;
  onGroupShapes?: () => void;
  onUngroupShapes?: () => void;
  onCopyShapes?: () => void;
  onPasteShapes?: () => void;
  onDuplicateShapes?: () => void;
  onToggleLockShapes?: () => void;
  onDeleteShapes?: () => void;
  onDeleteShapeById?: (shapeId: string) => void;
  onSnapTelemetry?: (info: { badge?: string; guides: number; markers: number }) => void;
  onTutorOverlaySelect?: (overlayIndex: number | null) => void;
  onTutorOverlayChange?: (overlayIndex: number, patch: Partial<TutorRendererOverlay>) => void;
  onTutorOverlayMove?: (overlayIndex: number, x: number, y: number) => void;
}

import { useUi } from "../editorLanguage";

export function KonvaStage({
  width,
  height,
  shapes,
  selectedShapeIds,
  tutorOverlays = [],
  activeTutorOverlayIndex = null,
  drawingPreset = null,
  toolMode: controlledToolMode,
  editorGroups = {},
  snapConfig: controlledSnapConfig,
  showGrid: controlledShowGrid,
  canPaste = false,
  answerReviewMode = false,
  highlightedAnswerIndex = null,
  answerOptions = [],
  answerChoices = [],
  answerPresentationMode = "panel_input",
  canvasPresentation,
  hiddenPromptIds,
  diagramRegionIds,
  showAnswerCanvas = true,
  centerStageMode = "problem",
  onCenterStageModeChange,
  centerStageAnswerBadge = 0,
  editorPanel,
  reviewPanel,
  answerAreaEditor,
  showFloatingDock = true,
  onSelectShapes,
  onChangeShapes,
  activeTableCell = null,
  onSelectTableCell,
  onConvertShapesToAnswer,
  onRestoreShapesFromAnswer,
  onEditAid,
  onEditPresentationShape,
  onDrawShape,
  onDrawingComplete,
  onToolModeChange,
  onStartDrawPreset,
  onAddText,
  onAddMath,
  onSnapConfigChange,
  onShowGridChange,
  onAlignShapes,
  onDistributeShapes,
  onReorderLayer,
  onGroupShapes,
  onUngroupShapes,
  onCopyShapes,
  onPasteShapes,
  onDuplicateShapes,
  onToggleLockShapes,
  onDeleteShapes,
  onDeleteShapeById,
  onSnapTelemetry,
  onTutorOverlaySelect,
  onTutorOverlayChange,
  onTutorOverlayMove,
}: KonvaStageProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const shapeRefs = useRef<Record<string, Konva.Node | null>>({});
  const dragStartRef = useRef<{
    activeId: string;
    ids: string[];
    positions: Map<string, { x: number; y: number }>;
    movingBounds: CanvasRect;
  } | null>(null);
  const dragFrameRef = useRef<number | null>(null);
  const pendingDragMoveRef = useRef<{
    shapeId: string;
    x: number;
    y: number;
    bypassSnap: boolean;
    layer: Konva.Layer | null;
  } | null>(null);
  const selectionStartRef = useRef<{ x: number; y: number; additive: boolean } | null>(null);
  const drawStartRef = useRef<CanvasPoint | null>(null);
  const drawPointsRef = useRef<CanvasPoint[]>([]);
  const panStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const tutorTextEditorRef = useRef<HTMLTextAreaElement | null>(null);
  const tableCellEditorRef = useRef<HTMLTextAreaElement | null>(null);
  const [editingTableCell, setEditingTableCell] = useState<{
    shapeId: string;
    row: number;
    col: number;
    text: string;
  } | null>(null);
  const [viewport, setViewport] = useState({ width: 900, height: 640 });
  const [selectionRect, setSelectionRect] = useState<CanvasRect | null>(null);
  const [handleDraft, setHandleDraft] = useState<EditorShape | null>(null);
  const [movingBody, setMovingBody] = useState(false);
  const [waitingForEnd, setWaitingForEnd] = useState(false);
  const [drawingPreview, setDrawingPreview] = useState<EditorShape | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [touchMultiSelect, setTouchMultiSelect] = useState(false);
  const [hoveredShapeId, setHoveredShapeId] = useState<string | null>(null);
  const [isolatedGroupId, setIsolatedGroupId] = useState<string | null>(null);
  const [localToolMode, setLocalToolMode] = useState<EditorToolMode>("select");
  const [spacePanning, setSpacePanning] = useState(false);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [localSnapConfig, setLocalSnapConfig] = useState<SmartSnapConfig>(DEFAULT_SMART_SNAP_CONFIG);
  const [localShowGrid, setLocalShowGrid] = useState(false);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [snapMarkers, setSnapMarkers] = useState<SnapMarker[]>([]);
  const [transformHud, setTransformHud] = useState<TransformHudState | null>(null);
  const toolMode = controlledToolMode ?? localToolMode;
  const snapConfig = controlledSnapConfig ?? localSnapConfig;
  const showGrid = controlledShowGrid ?? localShowGrid;
  const handleToolModeChange = (next: EditorToolMode) => {
    setLocalToolMode(next);
    onToolModeChange?.(next);
  };
  const handleSnapConfigPatch = (patch: Partial<SmartSnapConfig>) => {
    setLocalSnapConfig((prev) => ({ ...prev, ...patch }));
    onSnapConfigChange?.(patch);
  };
  const handleShowGridToggle = (next: boolean) => {
    setLocalShowGrid(next);
    onShowGridChange?.(next);
  };
  const [editingTutorLabel, setEditingTutorLabel] = useState<{
    index: number;
    text: string;
    left: number;
    top: number;
    width: number;
    fontSize: number;
    color: string;
  } | null>(null);
  const [liveWidgetTransforms, setLiveWidgetTransforms] = useState<
    Record<string, { x: number; y: number; width: number; height: number; rotation: number }>
  >({});
  const [interactingWidgetId, setInteractingWidgetId] = useState<string | null>(null);
  const [, setFontLoadRevision] = useState(0);

  useEffect(() => {
    if (!surfaceRef.current) return;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const next = {
        width: Math.max(1, Math.floor(entry.contentRect.width)),
        height: Math.max(1, Math.floor(entry.contentRect.height)),
      };
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setViewport((current) =>
          current.width === next.width && current.height === next.height ? current : next,
        );
      });
    });
    observer.observe(surfaceRef.current);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  useEffect(() => () => {
    if (dragFrameRef.current !== null) cancelAnimationFrame(dragFrameRef.current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (document.fonts) {
      void Promise.allSettled([
        document.fonts.load(KONVA_PREVIEW_FONT_LOAD_SPEC),
        document.fonts.load('30px "Noto Sans KR"'),
        document.fonts.ready,
      ]).then(() => {
        if (!cancelled) setFontLoadRevision((revision) => revision + 1);
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat && !answerReviewMode) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) {
          return;
        }
        setSpacePanning(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpacePanning(false);
    };
    const onBlur = () => setSpacePanning(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [answerReviewMode]);

  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    window.addEventListener("pointerdown", closeMenu);
    window.addEventListener("keydown", closeMenu);
    return () => {
      window.removeEventListener("pointerdown", closeMenu);
      window.removeEventListener("keydown", closeMenu);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!transformerRef.current) return;
    const hasDirectControls =
      selectedShapeIds.length === 1 &&
      shapes.some(
        (candidate) =>
          candidate.id === selectedShapeIds[0] &&
          (candidate.type === "line" ||
            candidate.type === "connector" ||
            candidate.type === "circle" ||
            Boolean(parseQuadraticArcPath(candidate))),
      );
    const selectedNodes = answerReviewMode || drawingPreset || hasDirectControls || shapes.some(s => s.locked && selectedShapeIds.includes(s.id))
      ? []
      : selectedShapeIds
          .map((id) => shapeRefs.current[id])
          .filter((node): node is Konva.Node => Boolean(node));
    transformerRef.current.nodes(selectedNodes);
    transformerRef.current.getLayer()?.batchDraw();
  }, [answerReviewMode, selectedShapeIds, shapes, drawingPreset]);

  useEffect(() => {
    drawStartRef.current = null;
    drawPointsRef.current = [];
    setWaitingForEnd(false);
    setDrawingPreview(null);
    setTransformHud(null);
    setSnapMarkers([]);
    setSnapGuides([]);
  }, [drawingPreset]);

  useEffect(() => {
    setHandleDraft(null);
    setMovingBody(false);
  }, [shapes, answerReviewMode]);

  useEffect(() => {
    if (!answerReviewMode) return;
    selectionStartRef.current = null;
    drawStartRef.current = null;
    drawPointsRef.current = [];
    dragStartRef.current = null;
    panStartRef.current = null;
    setSelectionRect(null);
    setDrawingPreview(null);
    setContextMenu(null);
    setEditingTutorLabel(null);
    setInteractingWidgetId(null);
    setSnapGuides([]);
    setSnapMarkers([]);
    setTransformHud(null);
  }, [answerReviewMode]);

  useEffect(() => {
    if (!interactingWidgetId) return;
    if (!selectedShapeIds.includes(interactingWidgetId)) {
      setInteractingWidgetId(null);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setInteractingWidgetId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [interactingWidgetId, selectedShapeIds]);

  useEffect(() => {
    if (!editingTutorLabel) return;
    tutorTextEditorRef.current?.focus();
    tutorTextEditorRef.current?.select();
  }, [editingTutorLabel?.index]);

  const [editingPromptId, setEditingPromptId] = useState<string | null>(null);
  const [editingPromptText, setEditingPromptText] = useState<string>("");
  const promptEditorRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = promptEditorRef.current;
    if (!editingPromptId || !el) return;
    el.focus();
    const end = el.value.length;
    el.setSelectionRange(end, end);
  }, [editingPromptId]);

  useEffect(() => {
    const el = promptEditorRef.current;
    if (!editingPromptId || !el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [editingPromptId, editingPromptText]);

  const selectedIdSet = useMemo(
    () => new Set(answerReviewMode ? [] : selectedShapeIds),
    [answerReviewMode, selectedShapeIds],
  );
  const hiddenPromptSet = useMemo(() => {
    const ids = canvasPresentation?.hidden_slot_ids ?? hiddenPromptIds;
    return ids?.length ? new Set(ids) : null;
  }, [canvasPresentation, hiddenPromptIds]);
  const promptShapes = useMemo(() => {
    return shapes.filter((shape): shape is Extract<EditorShape, { type: "text" }> => {
      if (shape.type !== "text") return false;
      if (isTopPresentationShape(shape)) return true;
      return isHiddenTopPromptShape(shape, hiddenPromptSet);
    });
  }, [hiddenPromptSet, shapes]);
  const answerPromptShapes = useMemo(
    () => shapes.filter((shape) => shape.type === "text" && shape.semanticRole === "answer_prompt"),
    [shapes],
  );
  const isCanvasSelect = answerPresentationMode === "canvas_select";
  const renderedShapes = useMemo(() => {
    if (canvasPresentation) {
      const hidden = new Set(canvasPresentation.hidden_slot_ids);
      return shapes.filter((shape) => !hidden.has(shape.id)).sort(compareRenderOrder);
    }
    // After a local edit the built viewport is stale. Resolve the current
    // frames before hiding panel choices, just as the server does at build.
    const diagramFrames = shapes
      .filter((shape) => isDiagramFrame(shape, diagramRegionIds))
      .map(shapeBounds);
    const hiddenChoices: EditorShape[] = [];
    const kept: EditorShape[] = [];
    for (const shape of shapes) {
      if (
        isTopPresentationShape(shape) ||
        isHiddenTopPromptShape(shape, hiddenPromptSet) ||
        shape.semanticRole === "answer_prompt"
      ) {
        continue;
      }
      const visibleCardLabel = isChoiceShape(shape) && diagramFrames.some((frame) => shapeCenterInside(frame, shape));
      if (!isCanvasSelect && answerChoices.length > 0 && !visibleCardLabel && (isChoiceShape(shape) || isChoiceDecoration(shape))) {
        hiddenChoices.push(shape);
        continue;
      }
      kept.push(shape);
    }
    const visible = hiddenChoices.length
      ? kept.filter((shape) => isDiagramFrame(shape, diagramRegionIds) || !isEmptyChoiceFrame(shape, hiddenChoices, kept))
      : kept;
    return visible.sort(compareRenderOrder);
  }, [answerChoices.length, canvasPresentation, diagramRegionIds, hiddenPromptSet, isCanvasSelect, shapes]);
  const interactiveWidgetShapes = useMemo(
    () =>
      renderedShapes.filter(
        (shape): shape is Extract<EditorShape, { type: "interactiveWidget" }> =>
          shape.type === "interactiveWidget" && shape.visible !== false,
      ),
    [renderedShapes],
  );
  const hasInteractiveWidgets = interactiveWidgetShapes.length > 0;
  const [showMobileGuide, setShowMobileGuide] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const fittedCrop = useMemo(() => toSquareCrop(
    canvasPresentation?.viewport ?? contentCrop(renderedShapes, width, height),
  ), [canvasPresentation, height, renderedShapes, width]);

  // Keep a stable edit frame even when dragging changes the content bounds.
  const pageFrame = () => {
    const bounds = contentCrop(renderedShapes, width, height, 0);
    const x = Math.min(0, bounds.x);
    const y = Math.min(0, bounds.y);
    const right = Math.max(width, bounds.x + bounds.width);
    const bottom = Math.max(height, bounds.y + bounds.height);
    return { width, height, crop: toSquareCrop({ x, y, width: right - x, height: bottom - y }), fit: false };
  };
  const hasVisibleShapes = renderedShapes.some(shape => shape.visible !== false);
  const initialFrame = () => {
    const page = pageFrame();
    if (hasVisibleShapes) {
      return {
        width,
        height,
        crop: fittedCrop,
        fit: true,
        populated: true,
        fromPresentation: Boolean(canvasPresentation?.viewport),
      };
    }
    return { ...page, populated: false, fromPresentation: false };
  };
  const userToggledFitRef = useRef(false);
  const [editFrame, setEditFrame] = useState(initialFrame);
  if (
    editFrame.width !== width
    || editFrame.height !== height
    || (!userToggledFitRef.current && !editFrame.populated && hasVisibleShapes)
    || (!userToggledFitRef.current && editFrame.fit && Boolean(canvasPresentation?.viewport) && !editFrame.fromPresentation)
  ) {
    setEditFrame(initialFrame());
  }
  const [fitReview, setFitReview] = useState(true);
  const fitContent = answerReviewMode ? fitReview : editFrame.fit;
  const crop = answerReviewMode
    ? fitReview ? fittedCrop : toSquareCrop({ x: 0, y: 0, width, height })
    : editFrame.crop;
  const fitView = (toContent: boolean) => {
    if (answerReviewMode) {
      setFitReview(toContent);
    } else {
      userToggledFitRef.current = true;
      setEditFrame(
        toContent
          ? {
              width,
              height,
              crop: fittedCrop,
              fit: true,
              populated: hasVisibleShapes,
              fromPresentation: Boolean(canvasPresentation?.viewport),
            }
          : { ...pageFrame(), populated: hasVisibleShapes, fromPresentation: false },
      );
    }
    setZoom(null);
    setPanOffset({ x: 0, y: 0 });
  };
  const contentWidth = Math.max(0, Math.round(fittedCrop.width - 40));
  const isMobileWidthWarning = contentWidth > 760;
  const mobileGuideX = crop.x + 20 + 720;
  const presentationPanel = answerReviewMode ? reviewPanel : editorPanel;
  // Measure the canvas grid cell so prompt, answer and panel sizes are all respected.
  const canvasGutter = 32;
  const fitScale = Math.max(0.01, Math.min(Math.max(1, viewport.width - canvasGutter) / crop.width, Math.max(1, viewport.height - canvasGutter) / crop.height, 5));
  const scale = zoom ?? fitScale;
  const stageWidth = Math.max(viewport.width, crop.width * scale + canvasGutter);
  const stageHeight = Math.max(viewport.height, crop.height * scale + canvasGutter);
  const offsetX = (stageWidth - crop.width * scale) / 2 - crop.x * scale + panOffset.x;
  const offsetY = (stageHeight - crop.height * scale) / 2 - crop.y * scale + panOffset.y;
  const cancelConstruction = () => {
    panStartRef.current = null;
    setWaitingForEnd(false);
    setHandleDraft(null);
    setTransformHud(null);
    drawStartRef.current = null;
    drawPointsRef.current = [];
    selectionStartRef.current = null;
    setDrawingPreview(null);
    setSelectionRect(null);
    setSnapGuides([]);
    setSnapMarkers([]);
  };
  const pinch = useRef<{ worldX: number; worldY: number; distance: number; scale: number } | null>(null);
  // Wheel and pinch both anchor a document point under the cursor or finger midpoint.
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface || answerReviewMode) {
      pinch.current = null;
      return;
    }
    const position = (clientX: number, clientY: number) => {
      const rect = surface.getBoundingClientRect();
      return {
        x: clientX - rect.left - surface.clientLeft + surface.scrollLeft,
        y: clientY - rect.top - surface.clientTop + surface.scrollTop,
      };
    };
    const place = (cursor: CanvasPoint, worldX: number, worldY: number, nextScale: number) => {
      const baseX = Math.max(viewport.width - crop.width * nextScale, canvasGutter) / 2 - crop.x * nextScale;
      const baseY = Math.max(viewport.height - crop.height * nextScale, canvasGutter) / 2 - crop.y * nextScale;
      setZoom(nextScale);
      setPanOffset({
        x: roundStageNumber(cursor.x - worldX * nextScale - baseX),
        y: roundStageNumber(cursor.y - worldY * nextScale - baseY),
      });
    };
    const zoomAtPointer = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const cursor = position(event.clientX, event.clientY);
      const factor = Math.exp(-clamp(event.deltaY * (event.deltaMode ? 16 : 1), -120, 120) * 0.002);
      place(cursor, (cursor.x - offsetX) / scale, (cursor.y - offsetY) / scale,
        clamp(Math.round(scale * factor * 100) / 100, 0.2, 5));
    };
    const gesture = (event: TouchEvent) => {
      if (!pinch.current && event.touches.length < 2) return;
      if (event.cancelable) event.preventDefault();
      if (event.type === "touchend" || event.type === "touchcancel") {
        if (!event.touches.length) pinch.current = null;
        return;
      }
      // Block Konva's one-finger drag until both fingers have lifted.
      event.stopPropagation();
      if (event.touches.length !== 2) return;
      const [a, b] = [event.touches[0], event.touches[1]];
      const center = position((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      const distance = Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
      if (!pinch.current || event.type === "touchstart") {
        pinch.current = { worldX: (center.x - offsetX) / scale, worldY: (center.y - offsetY) / scale, distance, scale };
        cancelConstruction();
        const drag = dragStartRef.current;
        if (drag) {
          dragStartRef.current = null;
          drag.positions.forEach((pos, id) => shapeRefs.current[id]?.position(pos));
          shapeRefs.current[drag.activeId]?.stopDrag();
        }
        return;
      }
      const start = pinch.current;
      place(center, start.worldX, start.worldY, clamp(start.scale * distance / start.distance, 0.1, 5));
    };
    const events = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;
    surface.addEventListener("wheel", zoomAtPointer, { passive: false });
    events.forEach(type => surface.addEventListener(type, gesture, { capture: true, passive: false }));
    return () => {
      surface.removeEventListener("wheel", zoomAtPointer);
      events.forEach(type => surface.removeEventListener(type, gesture, true));
    };
  }, [answerReviewMode, crop, viewport, offsetX, offsetY, scale]);

  const spatialIndex = useMemo(() => {
    if (answerReviewMode || !snapConfig.enabled) return null;
    return new SpatialSnapIndex(renderedShapes);
  }, [answerReviewMode, snapConfig.enabled, renderedShapes]);
  const isPanMode = !answerReviewMode && (toolMode === "pan" || spacePanning);
  const answerReviews = answerReviewMode && !reviewPanel ? answerSlotReviews(shapes, answerOptions) : new Map<string, AnswerSlotReview>();
  const shapesById = new Map(shapes.map((shape) => [shape.id, shape]));
  // Keep the crop and snapping index based on the original document for the entire drag.
  const displayShapes = handleDraft && !answerReviewMode
    ? renderedShapes.map(s => s.id === handleDraft.id ? handleDraft : s)
    : renderedShapes;
  const single = !answerReviewMode && !isPanMode && !movingBody && !drawingPreset && selectedShapeIds.length === 1
    ? renderedShapes.find(s => s.id === selectedShapeIds[0] && !s.locked && s.visible !== false) : null;
  const previewOrCommit = (next: EditorShape, commit: boolean) => {
    setHandleDraft(commit ? null : next);
    if (commit && !(next.type === "image" && single?.type === "image" && next.src === single.src)) {
      onChangeShapes([next]);
    }
  };
  const selected = single && handleDraft?.id === single.id ? handleDraft : single;
  const directShape = selected?.type === "circle" ? selected : single;
  const selectedLine = selected?.type === "line" ? selected : null;
  const selectedConnector = selected?.type === "connector" ? selected : null;
  const selectedQuadraticArc = selected?.type === "path" && parseQuadraticArcPath(selected) ? selected : null;
  const selectedAdjustablePath = !selectedQuadraticArc && selected?.type === "path" && adjustableShapePoint(selected) ? selected : null;
  const selectedTable = selected?.type === "table" ? selected : null;
  const aid = useMemo(() => single?.type === "image" ? readVisualAid(single.src) : null, [single]);
  const ui = useUi();
  const hint = drawingPreset === "circle" ? (waitingForEnd ? "원 위의 점을 찍으세요" : "중심을 찍거나 드래그하세요")
    : drawingPreset === "point" ? "점을 놓을 위치를 찍으세요"
    : drawingPreset === "triangle" ? (waitingForEnd ? (drawPointsRef.current.length === 2 ? "세 번째 꼭짓점을 찍으세요" : "두 번째 꼭짓점을 찍으세요") : "세 꼭짓점을 찍거나 드래그하세요")
    : waitingForEnd ? "끝점을 찍으세요"
    : single?.type === "circle" && single.radius * scale >= 18 ? "파란 점은 중심 이동 · 초록 점은 반지름 조절"
    : selectedQuadraticArc ? "양 끝점을 도형 꼭짓점에 맞추고, 파란 중간점으로 호의 휨을 조절하세요"
    : selectedLine || selectedConnector ? "양 끝점을 끌어 조절하세요"
    : aid?.kind === "clock" ? "시침과 분침 끝의 점을 끌어 보세요"
    : aid?.kind === "ruler" && aid.segment !== null ? "선분 끝을 끌어 길이를 조절하세요"
    : aid?.kind === "decimal" ? "초록 점을 끌어 칠할 칸을 정하세요"
    : aid?.kind === "bars" ? "막대 위 점을 끌어 높이를 조절하세요"
    : "문제 캔버스";

  useEffect(() => {
    if (!editingTableCell) return;
    if (!selectedShapeIds.includes(editingTableCell.shapeId)) {
      setEditingTableCell(null);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      const el = tableCellEditorRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [editingTableCell?.shapeId, editingTableCell?.row, editingTableCell?.col, selectedShapeIds]);
  const hasImageSelected = !answerReviewMode && selectedShapeIds.some((id) => shapes.find((shape) => shape.id === id)?.type === "image");

  const pointFromEvent = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const stage = event.target.getStage();
    const pointer = stage?.getPointerPosition();
    if (!pointer) return null;
    return {
      x: (pointer.x - offsetX) / scale,
      y: (pointer.y - offsetY) / scale,
    };
  };

  const openTableCellEditor = (table: TableShape, row: number, col: number) => {
    const cell = getTableCell(table, row, col);
    onSelectTableCell?.({ shapeId: table.id, row, col });
    setEditingTableCell({ shapeId: table.id, row, col, text: cell.text });
  };

  const hitTableCellFromEvent = (table: TableShape, event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const point = pointFromEvent(event);
    if (!point) return null;
    const localX = point.x - table.x;
    const localY = point.y - table.y;
    return hitTestTableCell(table, localX, localY);
  };

  const selectShape = (shapeId: string, event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if ("button" in event.evt && event.evt.button !== 0) return;
    if (isPanMode) return;
    event.cancelBubble = true;
    const additive = isAdditiveSelection(event.evt) || (touchMultiSelect && "touches" in event.evt);
    const targetShape = shapesById.get(shapeId);
    if (!additive && targetShape?.type === "table") {
      const hit = hitTableCellFromEvent(targetShape, event);
      onSelectTableCell?.(hit ? { shapeId, row: hit.row, col: hit.col } : { shapeId, row: 1, col: 1 });
    } else if (!additive) {
      onSelectTableCell?.(null);
      setEditingTableCell(null);
    }
    const groupId = findGroupForShape(editorGroups, shapeId);
    const expanded = expandSelectionWithGroups(editorGroups, [shapeId], isolatedGroupId);
    if (!additive) {
      if (groupId && isolatedGroupId !== groupId && selectedIdSet.has(shapeId) && selectedShapeIds.length > 1) {
        onSelectShapes(expanded);
        return;
      }
      onSelectShapes(expanded);
      return;
    }
    const isAlreadySelected = expanded.every((id) => selectedIdSet.has(id));
    onSelectShapes(
      isAlreadySelected
        ? selectedShapeIds.filter((id) => !expanded.includes(id))
        : Array.from(new Set([...selectedShapeIds, ...expanded])),
    );
  };

  const openShapeContextMenu = (shape: EditorShape, event: Konva.KonvaEventObject<MouseEvent>) => {
    event.evt.preventDefault();
    event.cancelBubble = true;
    const expanded = expandSelectionWithGroups(editorGroups, [shape.id], isolatedGroupId);
    if (!selectedIdSet.has(shape.id)) onSelectShapes(expanded);
    setContextMenu({ x: event.evt.clientX, y: event.evt.clientY, shapeId: shape.id });
  };

  const setLineDash = (shapeIds: string[], strokeDasharray: string | undefined) => {
    const idSet = new Set(shapeIds);
    const updated = shapes
      .filter((candidate) => idSet.has(candidate.id) && (candidate.type === "line" || candidate.type === "connector" || candidate.type === "rect" || candidate.type === "circle" || candidate.type === "path"))
      .map((candidate) => ({ ...candidate, strokeDasharray } as EditorShape));
    if (updated.length) onChangeShapes(updated);
    setContextMenu(null);
  };

  const contextMenuShape = contextMenu?.shapeId ? shapes.find((shape) => shape.id === contextMenu.shapeId) ?? null : null;
  const contextMenuSelectionIds = contextMenuShape
    ? selectedIdSet.has(contextMenuShape.id)
      ? selectedShapeIds
      : [contextMenuShape.id]
    : selectedShapeIds;
  const contextAnswerTargets = shapes.filter((shape) => contextMenuSelectionIds.includes(shape.id) && isAnswerSlotShape(shape));
  const contextSupportsDash = shapes.some(
    (s) => contextMenuSelectionIds.includes(s.id) && (s.type === "line" || s.type === "connector" || s.type === "rect" || s.type === "circle" || s.type === "path"),
  );
  const contextAllLocked = contextMenuSelectionIds.length > 0 && shapes.filter((s) => contextMenuSelectionIds.includes(s.id)).every((s) => Boolean(s.locked));
  const contextCanGroup = contextMenuSelectionIds.length >= 2 && !hasGroupedSelection(editorGroups, contextMenuSelectionIds);
  const contextCanUngroup = hasGroupedSelection(editorGroups, contextMenuSelectionIds);

  const combinedSelectionBounds = (ids: readonly string[]): CanvasRect => {
    const boxes = shapes.filter((s) => ids.includes(s.id)).map(shapeBounds);
    if (!boxes.length) return { x: 0, y: 0, width: 1, height: 1 };
    const minX = Math.min(...boxes.map((b) => b.x));
    const minY = Math.min(...boxes.map((b) => b.y));
    const maxX = Math.max(...boxes.map((b) => b.x + b.width));
    const maxY = Math.max(...boxes.map((b) => b.y + b.height));
    return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
  };

  const startShapeDrag = (shapeId: string) => {
    setMovingBody(true);
    const expanded = expandSelectionWithGroups(editorGroups, [shapeId], isolatedGroupId);
    const ids = selectedIdSet.has(shapeId) ? selectedShapeIds : expanded;
    if (!selectedIdSet.has(shapeId)) onSelectShapes(ids);
    if (dragFrameRef.current !== null) cancelAnimationFrame(dragFrameRef.current);
    dragFrameRef.current = null;
    pendingDragMoveRef.current = null;
    dragStartRef.current = {
      activeId: shapeId,
      ids,
      positions: new Map(
        shapes
          .filter((shape) => ids.includes(shape.id))
          .map((shape) => [shape.id, { x: shape.x, y: shape.y }]),
      ),
      movingBounds: combinedSelectionBounds(ids),
    };
    // A multi-node Transformer recalculates the combined bounds whenever any
    // attached node moves. Detach it while dragging so one pointer event does
    // not trigger the same O(n) bounds calculation for every selected node.
    if (ids.length > 1) transformerRef.current?.nodes([]);
  };

  const positionSelectedDragNodes = (
    dragStart: NonNullable<typeof dragStartRef.current>,
    shapeId: string,
    rawX: number,
    rawY: number,
    bypassSnap: boolean,
    layer: Konva.Layer | null,
    commit = false,
  ): { dx: number; dy: number } => {
    const activeStart = dragStart.positions.get(shapeId);
    if (!activeStart) return { dx: 0, dy: 0 };
    const rawDx = rawX - activeStart.x;
    const rawDy = rawY - activeStart.y;
    const snapped = snapShapeTranslation(
      dragStart.movingBounds,
      rawDx,
      rawDy,
      spatialIndex,
      snapConfig,
      scale,
      new Set(dragStart.ids),
      bypassSnap,
    );
    const dx = snapped.dx;
    const dy = snapped.dy;
    for (const id of dragStart.ids) {
      const start = dragStart.positions.get(id);
      const node = shapeRefs.current[id];
      if (start && node) node.position({ x: start.x + dx, y: start.y + dy });
    }
    if (!commit) {
      setSnapGuides(snapped.guides);
      setSnapMarkers(snapped.markers);
      onSnapTelemetry?.({
        badge: snapped.markers[0]?.label ?? (snapped.guides.length ? "정렬" : undefined),
        guides: snapped.guides.length,
        markers: snapped.markers.length,
      });
    }
    if (hasInteractiveWidgets) {
      const nextTransforms: Record<string, { x: number; y: number; width: number; height: number; rotation: number }> = {};
      for (const widgetShape of interactiveWidgetShapes) {
        if (!dragStart.ids.includes(widgetShape.id)) continue;
        const start = dragStart.positions.get(widgetShape.id);
        if (!start) continue;
        nextTransforms[widgetShape.id] = {
          x: start.x + dx,
          y: start.y + dy,
          width: widgetShape.width,
          height: widgetShape.height,
          rotation: widgetShape.rotation ?? 0,
        };
      }
      if (Object.keys(nextTransforms).length > 0) {
        setLiveWidgetTransforms(nextTransforms);
      }
    }
    layer?.batchDraw();
    return { dx, dy };
  };

  const flushSelectedDragMove = () => {
    dragFrameRef.current = null;
    const pending = pendingDragMoveRef.current;
    pendingDragMoveRef.current = null;
    const dragStart = dragStartRef.current;
    if (!pending || !dragStart) return;
    positionSelectedDragNodes(dragStart, pending.shapeId, pending.x, pending.y, pending.bypassSnap, pending.layer, false);
  };

  const moveSelectedShapes = (shapeId: string, event: Konva.KonvaEventObject<DragEvent>) => {
    if (!dragStartRef.current) return;
    pendingDragMoveRef.current = {
      shapeId,
      x: event.target.x(),
      y: event.target.y(),
      bypassSnap: Boolean(event.evt?.altKey),
      layer: event.target.getLayer(),
    };
    if (dragFrameRef.current === null) {
      dragFrameRef.current = requestAnimationFrame(flushSelectedDragMove);
    }
  };

  const finishSelectedDrag = (shapeId: string, event: Konva.KonvaEventObject<DragEvent>) => {
    const dragStart = dragStartRef.current;
    if (dragFrameRef.current !== null) cancelAnimationFrame(dragFrameRef.current);
    dragFrameRef.current = null;
    pendingDragMoveRef.current = null;
    dragStartRef.current = null;
    setMovingBody(false);
    setLiveWidgetTransforms({});
    setSnapGuides([]);
    setSnapMarkers([]);
    const activeStart = dragStart?.positions.get(shapeId);
    if (!dragStart || !activeStart) return;
    const { dx, dy } = positionSelectedDragNodes(
      dragStart,
      shapeId,
      event.target.x(),
      event.target.y(),
      Boolean(event.evt?.altKey),
      event.target.getLayer(),
      true,
    );
    const selected = new Set(dragStart.ids);
    onChangeShapes(
      shapes
        .filter((shape) => selected.has(shape.id))
        .map((shape) => {
          const start = dragStart.positions.get(shape.id);
          return start
            ? ({ ...shape, x: roundStageNumber(start.x + dx), y: roundStageNumber(start.y + dy) } as EditorShape)
            : shape;
        }),
    );
  };

  const updateLineEndpoint = (
    line: LineShape,
    endpoint: "start" | "end",
    event: Konva.KonvaEventObject<DragEvent>,
    commit = false,
  ) => {
    event.cancelBubble = true;
    const rawPoint = pointFromEvent(event);
    if (!rawPoint || line.points.length < 4) return;
    const start = localLinePointToCanvasPoint(line, { x: line.points[0], y: line.points[1] });
    const end = localLinePointToCanvasPoint(line, {
      x: line.points[line.points.length - 2],
      y: line.points[line.points.length - 1],
    });
    const anchorPoint = endpoint === "start" ? end : start;
    const snapped = snapPoint(rawPoint, spatialIndex, snapConfig, scale, new Set([line.id]), {
      anchorPoint,
      forceAngleStep: Boolean(event.evt?.shiftKey),
      bypass: Boolean(event.evt?.altKey),
    });
    const point = { x: snapped.x, y: snapped.y };
    event.target.position(point);
    const nextStart = endpoint === "start" ? point : start;
    const nextEnd = endpoint === "end" ? point : end;
    const nextLine: LineShape = {
      ...line,
      x: nextStart.x,
      y: nextStart.y,
      rotation: 0,
      offsetX: 0,
      offsetY: 0,
      points: [0, 0, roundStageNumber(nextEnd.x - nextStart.x), roundStageNumber(nextEnd.y - nextStart.y)],
    };
    if (commit) {
      setSnapGuides([]);
      setSnapMarkers([]);
      setTransformHud(null);
    } else {
      setSnapGuides(snapped.guides);
      setSnapMarkers(snapped.markers);
      setTransformHud({
        x: point.x + 10 / Math.max(0.25, scale),
        y: point.y + 10 / Math.max(0.25, scale),
        text: snapped.badge ? `${getShapeSelectionBadge(nextLine)} · ${snapped.badge}` : getShapeSelectionBadge(nextLine),
      });
      onSnapTelemetry?.({ badge: snapped.badge, guides: snapped.guides.length, markers: snapped.markers.length });
    }
    previewOrCommit(nextLine, commit);
  };

  const updateConnectorEndpoint = (
    connector: ConnectorShape,
    endpoint: "start" | "end",
    event: Konva.KonvaEventObject<DragEvent>,
    commit = false,
  ) => {
    event.cancelBubble = true;
    const rawPoint = pointFromEvent(event);
    if (!rawPoint) return;
    const start = connectorPointToCanvasPoint(connector, connectorStart(connector));
    const end = connectorPointToCanvasPoint(connector, connectorEnd(connector));
    const control = connector.kind === "straight" ? undefined : connectorPointToCanvasPoint(connector, connectorControl(connector));
    const anchorPoint = endpoint === "start" ? end : start;
    const snapped = snapPoint(rawPoint, spatialIndex, snapConfig, scale, new Set([connector.id]), {
      anchorPoint,
      forceAngleStep: Boolean(event.evt?.shiftKey),
      bypass: Boolean(event.evt?.altKey),
    });
    const point = { x: snapped.x, y: snapped.y };
    event.target.position(point);
    if (commit) {
      setSnapGuides([]);
      setSnapMarkers([]);
      setTransformHud(null);
    } else {
      setSnapGuides(snapped.guides);
      setSnapMarkers(snapped.markers);
      onSnapTelemetry?.({ badge: snapped.badge, guides: snapped.guides.length, markers: snapped.markers.length });
    }
    const nextStart = endpoint === "start" ? point : start;
    const nextEnd = endpoint === "end" ? point : end;
    if (!commit && connector.kind === "straight") {
      const dx = nextEnd.x - nextStart.x, dy = nextEnd.y - nextStart.y;
      setTransformHud({ x: point.x + 12 / scale, y: point.y - 36 / scale,
        text: `${Math.round(Math.hypot(dx, dy))}px · ${Math.round(Math.atan2(-dy, dx) * 180 / Math.PI + 360) % 360}°` });
    }
    previewOrCommit({
      ...connector,
      x: nextStart.x,
      y: nextStart.y,
      rotation: 0,
      offsetX: 0,
      offsetY: 0,
      start: { x: 0, y: 0 },
      end: { x: roundStageNumber(nextEnd.x - nextStart.x), y: roundStageNumber(nextEnd.y - nextStart.y) },
      control: control
        ? { x: roundStageNumber(control.x - nextStart.x), y: roundStageNumber(control.y - nextStart.y) }
        : undefined,
    }, commit);
  };

  const updateConnectorControl = (connector: ConnectorShape, event: Konva.KonvaEventObject<DragEvent>, commit = false) => {
    event.cancelBubble = true;
    const rawPoint = pointFromEvent(event);
    if (!rawPoint || connector.kind === "straight") return;
    const snapped = snapPoint(rawPoint, spatialIndex, snapConfig, scale, new Set([connector.id]), {
      bypass: Boolean(event.evt?.altKey),
    });
    if (commit) {
      setSnapGuides([]);
      setSnapMarkers([]);
    } else {
      setSnapGuides(snapped.guides);
      setSnapMarkers(snapped.markers);
    }
    previewOrCommit({
      ...connector,
      control: { x: roundStageNumber(snapped.x - connector.x), y: roundStageNumber(snapped.y - connector.y) },
    }, commit);
  };

  const handlePolygonVertexDrag = (
    shape: PathShape,
    vertexIndex: number,
    rawPoint: CanvasPoint,
    evt: DragEvent,
    commit: boolean,
  ) => {
    const snapped = snapPoint(rawPoint, spatialIndex, snapConfig, scale, new Set([shape.id]), {
      forceAngleStep: Boolean(evt?.shiftKey),
      bypass: Boolean(evt?.altKey),
    });
    if (commit) {
      setSnapGuides([]);
      setSnapMarkers([]);
      setTransformHud(null);
    } else {
      setSnapGuides(snapped.guides);
      setSnapMarkers(snapped.markers);
      setTransformHud({
        x: snapped.x + 10 / Math.max(0.25, scale),
        y: snapped.y + 10 / Math.max(0.25, scale),
        text: snapped.badge ? `${Math.round(snapped.x)}, ${Math.round(snapped.y)} · ${snapped.badge}` : `${Math.round(snapped.x)}, ${Math.round(snapped.y)}`,
      });
      onSnapTelemetry?.({ badge: snapped.badge, guides: snapped.guides.length, markers: snapped.markers.length });
    }
    previewOrCommit(updatePolygonVertex(shape, vertexIndex, { x: snapped.x, y: snapped.y }), commit);
  };

  const updateQuadraticArcHandle = (
    shape: PathShape,
    handle: "start" | "mid" | "end",
    event: Konva.KonvaEventObject<DragEvent>,
    commit: boolean,
  ) => {
    event.cancelBubble = true;
    const rawPoint = pointFromEvent(event);
    if (!rawPoint) return;
    const snapped =
      handle === "mid"
        ? { x: rawPoint.x, y: rawPoint.y, guides: [], markers: [], badge: undefined }
        : snapPoint(rawPoint, spatialIndex, snapConfig, scale, new Set([shape.id]), {
            forceAngleStep: Boolean(event.evt?.shiftKey),
            bypass: Boolean(event.evt?.altKey),
          });
    if (commit) {
      setSnapGuides([]);
      setSnapMarkers([]);
      setTransformHud(null);
    } else {
      setSnapGuides(snapped.guides);
      setSnapMarkers(snapped.markers);
      setTransformHud({
        x: snapped.x + 10 / Math.max(0.25, scale),
        y: snapped.y + 10 / Math.max(0.25, scale),
        text: handle === "mid"
          ? `호 조절 (${Math.round(snapped.x)}, ${Math.round(snapped.y)})`
          : snapped.badge
            ? `${Math.round(snapped.x)}, ${Math.round(snapped.y)} · ${snapped.badge}`
            : `${Math.round(snapped.x)}, ${Math.round(snapped.y)}`,
      });
    }
    previewOrCommit(updateQuadraticArcShape(shape, handle, { x: snapped.x, y: snapped.y }), commit);
  };

  const updatePathAdjustment = (shape: Extract<EditorShape, { type: "path" }>, event: Konva.KonvaEventObject<DragEvent>, commit: boolean) => {
    event.cancelBubble = true;
    const point = pointFromEvent(event);
    if (!point) return;
    const localPoint = canvasPointToLocalPathPoint(shape, point);
    previewOrCommit({
      ...shape,
      adjustment: {
        x: roundStageNumber(clamp(localPoint.x, 0, shape.width)),
        y: roundStageNumber(clamp(localPoint.y, 0, shape.height)),
      },
    }, commit);
  };

  const hasCanvasContent = renderedShapes.length > 0;
  const showEmptyCanvasNotice = !answerReviewMode && !hasCanvasContent && !drawingPreset && (promptShapes.length > 0 || answerChoices.length > 0);
  const hasCenterStageSwitcher = !answerReviewMode && Boolean(onCenterStageModeChange);
  const isAnswerStageActive = hasCenterStageSwitcher && centerStageMode === "answer";
  const hideReviewCanvas = answerReviewMode
    ? (!showAnswerCanvas || !hasCanvasContent)
    : (!hasCenterStageSwitcher && !showAnswerCanvas);

  const flowBlockGroups = useMemo(() => {
    const map = new Map<string, EditorShape[]>();
    for (const shape of renderedShapes) {
      const blockId = shape.flowBlock?.trim();
      if (!blockId) continue;
      const list = map.get(blockId) ?? [];
      list.push(shape);
      map.set(blockId, list);
    }
    return Array.from(map.entries())
      .map(([id, items]) => {
        const boxes = items.map(shapeBounds);
        const minX = Math.min(...boxes.map((b) => b.x)) - 4;
        const minY = Math.min(...boxes.map((b) => b.y)) - 4;
        const maxX = Math.max(...boxes.map((b) => b.x + b.width)) + 4;
        const maxY = Math.max(...boxes.map((b) => b.y + b.height)) + 4;
        return { id, minX, minY, maxX, maxY, count: items.length };
      })
      .sort((a, b) => {
        const rowDiff = Math.round(a.minY / 40) - Math.round(b.minY / 40);
        return rowDiff !== 0 ? rowDiff : a.minX - b.minX;
      });
  }, [renderedShapes]);

  const selectedCanvasShapes = useMemo(
    () => renderedShapes.filter((shape) => selectedIdSet.has(shape.id)),
    [renderedShapes, selectedIdSet],
  );
  const selectedHasFlowBlock = selectedCanvasShapes.some((shape) => Boolean(shape.flowBlock?.trim()));

  const handleGroupFlowBlock = () => {
    if (!selectedCanvasShapes.length) return;
    const usedIds = new Set(renderedShapes.map((shape) => shape.flowBlock?.trim()).filter(Boolean));
    let nextNum = 1;
    while (usedIds.has(`block_${nextNum}`)) nextNum += 1;
    const nextBlockId = `block_${nextNum}`;
    onChangeShapes(selectedCanvasShapes.map((shape) => ({ ...shape, flowBlock: nextBlockId })));
  };

  const handleUngroupFlowBlock = () => {
    if (!selectedCanvasShapes.length) return;
    onChangeShapes(selectedCanvasShapes.map((shape) => ({ ...shape, flowBlock: undefined })));
  };

  const autoFlowSuggestion = useMemo(
    () => (!isCanvasSelect && !answerReviewMode ? detectAutoFlowBlocks(renderedShapes, shapeBounds) : null),
    [isCanvasSelect, answerReviewMode, renderedShapes],
  );

  const handleApplyAutoFlowBlocks = () => {
    if (!autoFlowSuggestion?.length) return;
    const blockByShapeId = new Map<string, string>();
    for (const block of autoFlowSuggestion) {
      for (const shapeId of block.shapeIds) {
        blockByShapeId.set(shapeId, block.id);
      }
    }
    const updated = renderedShapes
      .filter((shape) => blockByShapeId.has(shape.id))
      .map((shape) => ({ ...shape, flowBlock: blockByShapeId.get(shape.id) }));
    if (updated.length) onChangeShapes(updated);
  };

  const handleClearAllFlowBlocks = () => {
    const grouped = renderedShapes.filter((shape) => Boolean(shape.flowBlock?.trim()));
    if (!grouped.length) return;
    onChangeShapes(grouped.map((shape) => ({ ...shape, flowBlock: undefined })));
  };

  const contentLayerHandlersRef = useRef<ProblemContentLayerHandlers>(null!);
  contentLayerHandlersRef.current = {
    setNodeRef: (shapeId, node) => {
      shapeRefs.current[shapeId] = node;
    },
    selectShape: (shapeId, event) => selectShape(shapeId, event),
    hoverEnter: (shapeId) => setHoveredShapeId(shapeId),
    hoverLeave: (shapeId) => setHoveredShapeId((cur) => (cur === shapeId ? null : cur)),
    doubleClick: (shape, event) => {
      if (shape.type === "image" && !shape.locked && onEditAid && !findGroupForShape(editorGroups, shape.id)) {
        const aid = readVisualAid(shape.src);
        if (!aid) return;
        event.cancelBubble = true;
        onSelectShapes([shape.id]);
        onEditAid(aid, shape.id);
        return;
      }
      if (shape.type === "interactiveWidget" && !answerReviewMode) {
        event.cancelBubble = true;
        onSelectShapes([shape.id]);
        setInteractingWidgetId(shape.id);
        return;
      }
      if (shape.type === "table" && !answerReviewMode && !shape.locked) {
        event.cancelBubble = true;
        onSelectShapes([shape.id]);
        const hit = hitTableCellFromEvent(shape, event) ?? { row: 1, col: 1 };
        openTableCellEditor(shape, hit.row, hit.col);
        return;
      }
      const gid = findGroupForShape(editorGroups, shape.id);
      if (gid && !answerReviewMode) {
        event.cancelBubble = true;
        setIsolatedGroupId(gid);
        onSelectShapes([shape.id]);
      }
    },
    dragStart: (shapeId) => startShapeDrag(shapeId),
    dragMove: (shapeId, event) => moveSelectedShapes(shapeId, event),
    dragEnd: (shapeId, event) => finishSelectedDrag(shapeId, event),
    contextMenu: (shape, event) => openShapeContextMenu(shape, event),
  };

  return (
    <div
      className={`konva-stage-wrap presentation-layout${drawingPreset ? " drawing" : ""}${presentationPanel ? " presentation-with-panel" : ""}${answerReviewMode ? " presentation-review" : ""}${hideReviewCanvas ? " presentation-canvas-hidden" : ""}${hasCenterStageSwitcher ? " has-center-stage-switcher" : ""}${isAnswerStageActive ? " is-answer-stage-active" : ""}`}
      ref={wrapRef}
    >
      {hasCenterStageSwitcher ? (
        <div className="center-stage-switch-bar" role="region" aria-label={ui("가운데 편집 화면 전환")}>
          <div className="center-stage-segmented" role="tablist" aria-label={ui("편집 영역 선택")}>
            <button
              type="button"
              role="tab"
              aria-selected={!isAnswerStageActive}
              className={`center-stage-tab${!isAnswerStageActive ? " is-active" : ""}`}
              data-testid="center-stage-tab-problem"
              onClick={() => onCenterStageModeChange?.("problem")}
            >
              {ui("문제 · 캔버스")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isAnswerStageActive}
              className={`center-stage-tab${isAnswerStageActive ? " is-active" : ""}`}
              data-testid="center-stage-tab-answer"
              onClick={() => onCenterStageModeChange?.("answer")}
            >
              <span>{ui("정답 지문")}</span>
              {centerStageAnswerBadge > 0 ? (
                <span className="center-stage-tab-badge">{centerStageAnswerBadge}</span>
              ) : null}
            </button>
          </div>
          {!showAnswerCanvas ? (
            <span className="center-stage-canvas-pill">{ui("학생 화면: 캔버스 숨김")}</span>
          ) : null}
        </div>
      ) : null}
      {promptShapes.length > 0 ? <div className="konva-question-preview" role="region" aria-label="문제 지문">
          <div className="presentation-zone-title">
            <span>문제 지문</span>
            <small>지문을 클릭하면 이 자리에서 바로 수정할 수 있습니다.</small>
          </div>
          {promptShapes.length ? promptShapes.map((shape) => {
            const roleLabel = "문제 지문";
            const isEditing = editingPromptId === shape.id;
            if (isEditing) {
              const commit = () => {
                const nextText = editingPromptText.trim() ? editingPromptText : shape.text;
                if (nextText !== shape.text || !isTopPresentationShape(shape)) {
                  onChangeShapes([{
                    ...shape,
                    text: nextText,
                    semanticRole: shape.semanticRole === "instruction" ? "instruction" : "question",
                    semanticRoleSource: "explicit",
                  }]);
                }
                setEditingPromptId(null);
              };
              return (
                <div className="presentation-prompt-row" key={shape.id}>
                  <div className="presentation-prompt-item is-editing">
                    <span className="presentation-role-badge">{roleLabel}</span>
                    <div className="presentation-prompt-rich-wrap">
                      <RichMathTextEditor
                        value={editingPromptText}
                        onChange={setEditingPromptText}
                        singleLine
                        autoFocus
                        placeholder={`${roleLabel}을 입력하세요`}
                        onCommit={commit}
                        onCancel={() => setEditingPromptId(null)}
                      />
                    </div>
                  </div>
                  {onDeleteShapeById ? (
                    <button
                      type="button"
                      className="presentation-prompt-delete-btn"
                      title={ui("문제 지문 삭제")}
                      aria-label={ui("문제 지문 삭제")}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setEditingPromptId(null);
                        onDeleteShapeById(shape.id);
                      }}
                    >
                      {ui("삭제")}
                    </button>
                  ) : null}
                </div>
              );
            }
            return (
              <div className="presentation-prompt-row" key={shape.id}>
                <button type="button" className="presentation-prompt-item"
                  onClick={() => {
                    onEditPresentationShape?.(shape.id);
                    setEditingPromptId(shape.id);
                    setEditingPromptText(shape.text);
                  }}>
                  <span className="presentation-role-badge">{roleLabel}</span>
                  <span>{shape.type === "text" ? <InlineMathText text={shape.text} /> : ""}</span>
                </button>
                {onDeleteShapeById ? (
                  <button
                    type="button"
                    className="presentation-prompt-delete-btn"
                    title={ui("문제 지문 삭제")}
                    aria-label={ui("문제 지문 삭제")}
                    onClick={() => onDeleteShapeById(shape.id)}
                  >
                    {ui("삭제")}
                  </button>
                ) : null}
              </div>
            );
          }) : null}
      </div> : null}
      <div className="review-canvas-toolbar">
        <strong className="canvas-action-hint">{ui(hint)}</strong>
        {isMobileWidthWarning ? (
          <span
            className="mobile-width-warning-badge"
            role="status"
            title="모바일 가로(760px)에서 캔버스가 축소될 수 있습니다. 콘텐츠 폭을 720~760px 이내로 권장합니다."
          >
            모바일 축소 주의 · 가로 {contentWidth}px
          </span>
        ) : null}
        {!isCanvasSelect && !answerReviewMode && flowBlockGroups.length >= 2 ? (
          <div className="flow-block-actions" role="group" aria-label="적용된 반응형 블록">
            <span className="flow-block-status-badge" title="모바일 세로 화면에서 블록 단위로 자동 행 전환됩니다.">
              반응형 {flowBlockGroups.length}블록
            </span>
            <button
              type="button"
              className="flow-block-btn is-secondary"
              title="캔버스의 모든 반응형 블록 지정을 해제합니다."
              onClick={handleClearAllFlowBlocks}
            >
              전체 해제
            </button>
          </div>
        ) : !isCanvasSelect && !answerReviewMode && autoFlowSuggestion && autoFlowSuggestion.length >= 2 ? (
          <button
            type="button"
            className="flow-block-btn"
            title="좌우로 분리된 독립 도형 군집을 자동으로 반응형 블록으로 묶어 모바일에서 행 전환되게 합니다."
            onClick={handleApplyAutoFlowBlocks}
          >
            자동 행 전환 묶기 ({autoFlowSuggestion.length}블록)
          </button>
        ) : null}
        <label className="review-fit-toggle"><input type="checkbox" checked={fitContent} onChange={(event) => fitView(event.target.checked)} />{ui("내용에 맞춰 보기")}</label>
        <label className="review-mobile-guide-toggle"><input type="checkbox" checked={showMobileGuide} onChange={(event) => setShowMobileGuide(event.target.checked)} />{ui("모바일 가로 가이드")} (720px)</label>
        {!answerReviewMode && selectedCanvasShapes.length >= 1 ? (
          <div className="flow-block-actions" role="group" aria-label="반응형 블록">
            <button
              type="button"
              className="flow-block-btn"
              title="선택한 도형들을 모바일에서 함께 행 전환되는 반응형 블록으로 묶습니다."
              onClick={handleGroupFlowBlock}
            >
              반응형 블록 묶기 ({selectedCanvasShapes.length})
            </button>
            {selectedHasFlowBlock ? (
              <button
                type="button"
                className="flow-block-btn is-secondary"
                title="선택한 도형의 반응형 블록 지정을 해제합니다."
                onClick={handleUngroupFlowBlock}
              >
                블록 해제
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="canvas-zoom-controls" aria-label="캔버스 확대 및 축소">
          <button type="button" aria-label="캔버스 축소" disabled={scale <= 0.1} onClick={() => setZoom(Math.max(0.1, scale - 0.25))}>−</button>
          <span aria-live="polite">{Math.round(scale * 100)}%</span>
          <button type="button" aria-label="캔버스 확대" disabled={scale >= 5} onClick={() => setZoom(Math.min(5, scale + 0.25))}>+</button>
          <button type="button" title="실제 크기" onClick={() => { setZoom(1); setPanOffset({ x: 0, y: 0 }); }}>1:1</button>
          <button type="button" title="화면에 맞추기" aria-pressed={zoom === null && panOffset.x === 0 && panOffset.y === 0} onClick={() => fitView(fitContent)}>{ui("맞춤")}</button>
        </div>
        {!answerReviewMode && (
          <div className="editor-touch-actions">
            <button type="button" aria-pressed={touchMultiSelect} onClick={() => setTouchMultiSelect(value => !value)}>
              다중 선택
            </button>
            <button type="button" aria-haspopup="menu" disabled={!selectedShapeIds.length && !canPaste} onClick={(event) => {
              const anchor = event.currentTarget.getBoundingClientRect();
              setContextMenu({ x: anchor.left, y: anchor.bottom, shapeId: selectedShapeIds[0] ?? null });
            }}>편집 명령</button>
          </div>
        )}
      </div>
      <div
        className={`konva-canvas-viewport${showEmptyCanvasNotice ? " is-empty-canvas" : ""}${isPanMode ? " is-pan-mode" : ""}`}
        ref={surfaceRef}
      >
      {showEmptyCanvasNotice ? (
        <div className="konva-canvas-empty-notice" role="status">
          <strong>빈 캔버스</strong>
          <p>추가 탭에서 도형·글자·이미지·교구를 선택하세요.</p>
        </div>
      ) : null}
      <div
        className={`konva-canvas-surface-stack${hasInteractiveWidgets ? " has-live-widgets" : ""}`}
        style={{ position: "relative", width: stageWidth, height: stageHeight, cursor: isPanMode ? "grab" : drawingPreset ? "crosshair" : movingBody ? "grabbing" : hoveredShapeId && !shapesById.get(hoveredShapeId)?.locked ? "move" : undefined }}
      >
      {hasInteractiveWidgets ? (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: offsetX + crop.x * scale,
            top: offsetY + crop.y * scale,
            width: crop.width * scale,
            height: crop.height * scale,
            background: "#ffffff",
            border: "1px solid #cbd5e1",
            boxSizing: "border-box",
            pointerEvents: "none",
          }}
        />
      ) : null}
      {hasInteractiveWidgets ? (
        <div
          className="konva-live-widgets-layer"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: interactingWidgetId ? 2 : 0,
            pointerEvents: "none",
            overflow: "hidden",
          }}
        >
          <div style={{ position: "absolute", left: offsetX, top: offsetY }}>
            {interactiveWidgetShapes.map((shape) => {
              const live = liveWidgetTransforms[shape.id];
              const wx = live?.x ?? shape.x;
              const wy = live?.y ?? shape.y;
              const ww = live?.width ?? shape.width;
              const wh = live?.height ?? shape.height;
              const rot = live?.rotation ?? (shape.rotation ?? 0);
              const isInteracting = interactingWidgetId === shape.id && !answerReviewMode;
              return (
                <div
                  key={shape.id}
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    opacity: shape.opacity ?? 1,
                    pointerEvents: isInteracting ? "auto" : "none",
                    transform: rot
                      ? `translate(${wx * scale}px, ${wy * scale}px) rotate(${rot}deg) translate(${-wx * scale}px, ${-wy * scale}px)`
                      : undefined,
                    filter: isInteracting ? "drop-shadow(0 6px 18px rgba(2, 132, 199, 0.22))" : undefined,
                  }}
                >
                  <InteractiveWidgetHost
                    element={{
                      id: shape.id,
                      type: "interactive_widget",
                      attributes: { x: wx, y: wy, width: ww, height: wh },
                      widget: shape.widget,
                    }}
                    scale={scale}
                    interactive={true}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      {hasInteractiveWidgets && !answerReviewMode ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 3,
            pointerEvents: "none",
          }}
        >
          {interactiveWidgetShapes
            .filter((shape) => selectedIdSet.has(shape.id) && selectedShapeIds.length === 1)
            .map((shape) => {
              const live = liveWidgetTransforms[shape.id];
              const wx = live?.x ?? shape.x;
              const wy = live?.y ?? shape.y;
              const isInteracting = interactingWidgetId === shape.id;
              const pillLeft = Math.max(8, offsetX + wx * scale);
              const pillTop = Math.max(6, offsetY + wy * scale - 32);
              return (
                <button
                  key={`${shape.id}.interact-toggle`}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    setInteractingWidgetId(isInteracting ? null : shape.id);
                  }}
                  style={{
                    position: "absolute",
                    left: pillLeft,
                    top: pillTop,
                    pointerEvents: "auto",
                    padding: "4px 10px",
                    borderRadius: 999,
                    border: isInteracting ? "1px solid #047857" : "1px solid #0284c7",
                    background: isInteracting ? "#059669" : "#0284c7",
                    color: "#ffffff",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 2px 8px rgba(15, 23, 42, 0.16)",
                  }}
                >
                  {isInteracting ? "조작 완료 (ESC)" : "위젯 직접 조작 (회전 · 값 드래그)"}
                </button>
              );
            })}
        </div>
      ) : null}
      <Stage
        className={`konva-canvas-surface${hasInteractiveWidgets ? " has-live-widgets" : ""}`}
        style={{ position: "relative", zIndex: 1 }}
        width={stageWidth}
        height={stageHeight}
        onContextMenu={(event) => {
          if (answerReviewMode) return;
          if (event.target !== event.target.getStage()) return;
          event.evt.preventDefault();
          setContextMenu({ x: event.evt.clientX, y: event.evt.clientY, shapeId: null });
        }}
        onPointerDown={(event) => {
          if (answerReviewMode || pinch.current || !event.evt.isPrimary) return;
          if (event.evt.button === 1 || (event.evt.button === 0 && isPanMode)) {
            event.evt.preventDefault();
            panStartRef.current = {
              clientX: event.evt.clientX,
              clientY: event.evt.clientY,
              panX: panOffset.x,
              panY: panOffset.y,
            };
            return;
          }
          if (event.evt.button !== 0) return;
          if (event.target !== event.target.getStage()) return;
          setIsolatedGroupId(null);
          const rawPoint = pointFromEvent(event);
          if (!rawPoint) return;
          if (drawingPreset && onDrawShape) {
            const snapped = snapPoint(rawPoint, spatialIndex, snapConfig, scale, new Set(), {
              bypass: Boolean(event.evt.altKey),
            });
            const point = { x: snapped.x, y: snapped.y };
            if (waitingForEnd && drawStartRef.current) return;
            drawStartRef.current = point;
            drawPointsRef.current = [point];
            setSnapGuides(snapped.guides);
            setSnapMarkers(snapped.markers);
            setDrawingPreview(previewShapeForDrawing(drawingPreset, point, point, drawPointsRef.current));
            onSelectShapes([]);
            return;
          }
          selectionStartRef.current = { ...rawPoint, additive: isAdditiveSelection(event.evt) };
          setSelectionRect({ x: rawPoint.x, y: rawPoint.y, width: 0, height: 0 });
        }}
        onPointerMove={(event) => {
          if (answerReviewMode || pinch.current || !event.evt.isPrimary) return;
          if (panStartRef.current) {
            const dx = event.evt.clientX - panStartRef.current.clientX;
            const dy = event.evt.clientY - panStartRef.current.clientY;
            setPanOffset({ x: panStartRef.current.panX + dx, y: panStartRef.current.panY + dy });
            return;
          }
          if (event.evt.buttons && (event.evt.buttons & 1) === 0) return;
          if (drawStartRef.current && drawingPreset) {
            const rawPoint = pointFromEvent(event);
            if (!rawPoint) return;
            const snapped = snapPoint(rawPoint, spatialIndex, snapConfig, scale, new Set(), {
              anchorPoint: drawStartRef.current,
              forceAngleStep: Boolean(event.evt.shiftKey),
              bypass: Boolean(event.evt.altKey),
            });
            const point = { x: snapped.x, y: snapped.y };
            setSnapGuides(snapped.guides);
            setSnapMarkers(snapped.markers);
            onSnapTelemetry?.({ badge: snapped.badge, guides: snapped.guides.length, markers: snapped.markers.length });
            if (drawingPreset === "freeformScribble") drawPointsRef.current = appendFreeformPoint(drawPointsRef.current, point);
            const preview = previewShapeForDrawing(
              waitingForEnd && drawingPreset === "triangle" && drawPointsRef.current.length === 1 ? "line" : drawingPreset,
              drawStartRef.current, point, drawPointsRef.current,
            );
            setDrawingPreview(preview);
            const distance = Math.hypot(point.x - drawStartRef.current.x, point.y - drawStartRef.current.y);
            const text = preview.type === "circle" ? `반지름 ${Math.round(distance * 10) / 10}`
              : preview.type === "line" || preview.type === "connector" ? getShapeSelectionBadge(preview)
              : `${Math.round(Math.abs(point.x - drawStartRef.current.x))} × ${Math.round(Math.abs(point.y - drawStartRef.current.y))}`;
            setTransformHud({ x: point.x + 12 / scale, y: point.y - 36 / scale, text });
            return;
          }
          const start = selectionStartRef.current;
          if (!start) return;
          const point = pointFromEvent(event);
          if (!point) return;
          setSelectionRect(normalizeRect(start.x, start.y, point.x - start.x, point.y - start.y));
        }}
        onPointerUp={(event) => {
          if (answerReviewMode || pinch.current || !event.evt.isPrimary) return;
          if (panStartRef.current) {
            panStartRef.current = null;
            return;
          }
          if (event.evt.button !== 0) return;
          if (drawStartRef.current && drawingPreset && onDrawShape) {
            const start = drawStartRef.current;
            const points = drawPointsRef.current;
            const rawEnd = pointFromEvent(event);
            const snappedEnd = rawEnd
              ? snapPoint(rawEnd, spatialIndex, snapConfig, scale, new Set(), {
                  anchorPoint: start,
                  forceAngleStep: Boolean(event.evt.shiftKey),
                  bypass: Boolean(event.evt.altKey),
                })
              : null;
            const end = snappedEnd
              ? { x: snappedEnd.x, y: snappedEnd.y }
              : drawingEndPoint(drawingPreview ?? previewShapeForDrawing(drawingPreset, start, start, points));
            if (["circle", "line", "arrow", "rect", "triangle"].includes(drawingPreset)
                && Math.hypot(end.x - start.x, end.y - start.y) * scale < 4) {
              setWaitingForEnd(true);
              setDrawingPreview(null);
              setTransformHud(null);
              return;
            }
            if (drawingPreset === "triangle" && waitingForEnd) {
              if (points.length === 1) {
                drawPointsRef.current = [start, end];
                setDrawingPreview(previewShapeForDrawing("line", start, end));
                setTransformHud(null);
                return;
              }
              const { x, y } = points[1];
              const area2 = Math.abs((x - start.x) * (end.y - start.y) - (y - start.y) * (end.x - start.x));
              if (area2 * scale < 3 * Math.hypot(x - start.x, y - start.y)) {
                setTransformHud({ x: end.x, y: end.y - 35 / scale, text: "선 밖을 찍으세요" });
                return;
              }
            }
            setWaitingForEnd(false);
            setTransformHud(null);
            drawStartRef.current = null;
            drawPointsRef.current = [];
            setSnapGuides([]);
            setSnapMarkers([]);
            setDrawingPreview(null);
            if (shapeLongEnough(previewShapeForDrawing(drawingPreset, start, end, points))) {
              onDrawShape(drawingPreset, start, end, points);
            }
            onDrawingComplete?.();
            return;
          }
          const start = selectionStartRef.current;
          const rect = selectionRect;
          selectionStartRef.current = null;
          setSelectionRect(null);
          if (!start || !rect) return;

          if (Math.abs(rect.width) < 4 && Math.abs(rect.height) < 4) {
            if (!start.additive) onSelectShapes([]);
            return;
          }

          const hits = renderedShapes.filter((shape) => intersectsRect(shapeBounds(shape), rect)).map((shape) => shape.id);
          const expandedHits = expandSelectionWithGroups(editorGroups, hits, isolatedGroupId);
          onSelectShapes(start.additive ? Array.from(new Set([...selectedShapeIds, ...expandedHits])) : expandedHits);
        }}
        onPointerCancel={cancelConstruction}
      >
        {/* Layer 1: Problem Content Graphics (memoized so hover/snap/overlay updates skip shape rerenders) */}
        <ProblemContentLayer
          offsetX={offsetX}
          offsetY={offsetY}
          scale={scale}
          crop={crop}
          hasInteractiveWidgets={hasInteractiveWidgets}
          displayShapes={displayShapes}
          selectedIdSet={selectedIdSet}
          activeTableCell={activeTableCell}
          interactive={!answerReviewMode && !isPanMode && !drawingPreset}
          answerReviewMode={answerReviewMode}
          editorGroups={editorGroups}
          hasOnEditAid={Boolean(onEditAid)}
          handlersRef={contentLayerHandlersRef}
        />

        {/* Layer 2: Editor-only Overlays, Selection, Handles, Smart Snap Guides & Grid */}
        <EditorOverlayLayer
          offsetX={offsetX}
          offsetY={offsetY}
          scale={scale}
          crop={crop}
          canvasWidth={width}
          canvasHeight={height}
          showGrid={showGrid && !answerReviewMode}
          gridSize={snapConfig.gridSize}
          showMobileGuide={showMobileGuide}
          isMobileWidthWarning={isMobileWidthWarning}
          mobileGuideX={mobileGuideX}
          renderedShapes={displayShapes}
          selectedShapeIds={answerReviewMode || movingBody || isPanMode || drawingPreset ? [] : selectedShapeIds}
          hoveredShapeId={answerReviewMode ? null : hoveredShapeId}
          editorGroups={editorGroups}
          isolatedGroupId={isolatedGroupId}
          selectionRect={answerReviewMode ? null : selectionRect}
          snapGuides={answerReviewMode ? [] : snapGuides}
          snapMarkers={answerReviewMode ? [] : snapMarkers}
          transformHud={answerReviewMode ? null : transformHud}
          transformerRef={transformerRef}
          hasImageSelected={hasImageSelected}
          cornersOnly={!!aid}
          onDragVertexMove={(shape, index, point, evt) => handlePolygonVertexDrag(shape, index, point, evt, false)}
          onDragVertexEnd={(shape, index, point, evt) => handlePolygonVertexDrag(shape, index, point, evt, true)}
          onInsertPolygonVertex={(shape, edgeIndex, point) => {
            onChangeShapes([insertPolygonVertex(shape, edgeIndex, point)]);
          }}
          onRemovePolygonVertex={(shape, index) => {
            const next = removePolygonVertex(shape, index);
            if (next) onChangeShapes([next]);
          }}
          onTransformStart={() => setMovingBody(true)}
          onTransform={() => {
            const tr = transformerRef.current;
            if (tr && selectedShapeIds.length >= 1) {
              const firstNode = shapeRefs.current[selectedShapeIds[0]];
              const firstShape = shapesById.get(selectedShapeIds[0]);
              if (firstNode && firstShape) {
                if (tr.getActiveAnchor() === "rotater") {
                  const snapped = snapRotationAngle(firstNode.rotation(), false, 15, 3.5);
                  if (snapped.snapped && selectedShapeIds.length === 1) {
                    firstNode.rotation(snapped.rotation);
                  }
                  const b = shapeBounds(firstShape);
                  setTransformHud({
                    x: b.x + b.width / 2,
                    y: b.y - 24 / Math.max(0.25, scale),
                    text: `${Math.round(((firstNode.rotation() % 360) + 360) % 360)}°`,
                  });
                } else {
                  const box = tr.getClientRect();
                  const w = Math.round(box.width / Math.max(0.01, scale));
                  const h = Math.round(box.height / Math.max(0.01, scale));
                  setTransformHud({
                    x: (box.x - offsetX) / scale,
                    y: (box.y - offsetY) / scale + h + 8 / Math.max(0.25, scale),
                    text: `${w} × ${h}`,
                  });
                }
              }
            }
            if (!hasInteractiveWidgets) return;
            const nextTransforms: Record<string, { x: number; y: number; width: number; height: number; rotation: number }> = {};
            for (const id of selectedShapeIds) {
              const shape = interactiveWidgetShapes.find((candidate) => candidate.id === id);
              const node = shapeRefs.current[id];
              if (!shape || !node) continue;
              nextTransforms[id] = {
                x: node.x(),
                y: node.y(),
                width: Math.max(40, shape.width * Math.abs(node.scaleX())),
                height: Math.max(40, shape.height * Math.abs(node.scaleY())),
                rotation: node.rotation(),
              };
            }
            if (Object.keys(nextTransforms).length > 0) {
              setLiveWidgetTransforms(nextTransforms);
            }
          }}
          onTransformEnd={() => {
            setMovingBody(false);
            setLiveWidgetTransforms({});
            setTransformHud(null);
            const scaleTextFont = selectedShapeIds.length > 1;
            const transformed = selectedShapeIds
              .map((id) => {
                const node = shapeRefs.current[id];
                const shape = shapes.find((candidate) => candidate.id === id);
                return node && shape ? shapeFromNode(shape, node, scaleTextFont) : null;
              })
              .filter((shape): shape is EditorShape => Boolean(shape));
            if (transformed.length) onChangeShapes(transformed);
          }}
        >
          {!isCanvasSelect && !answerReviewMode
            ? flowBlockGroups.map((group, index) => {
                const badgeText = `블록 ${index + 1}`;
                const badgeWidth = Math.max(46, badgeText.length * 9 + 14);
                const strokeScale = Math.max(0.25, scale);
                return (
                  <Group key={`flow-block-${group.id}`} listening={false}>
                    <Rect
                      x={group.minX}
                      y={group.minY}
                      width={Math.max(16, group.maxX - group.minX)}
                      height={Math.max(16, group.maxY - group.minY)}
                      stroke="#34785c"
                      strokeWidth={1.6 / strokeScale}
                      dash={[6 / strokeScale, 4 / strokeScale]}
                      cornerRadius={6}
                      fill="rgba(52, 120, 92, 0.04)"
                    />
                    <Rect
                      x={group.minX}
                      y={Math.max(crop.y, group.minY - 20)}
                      width={badgeWidth}
                      height={18}
                      cornerRadius={9}
                      fill="#34785c"
                    />
                    <Text
                      x={group.minX}
                      y={Math.max(crop.y, group.minY - 20) + 3}
                      width={badgeWidth}
                      align="center"
                      text={badgeText}
                      fontSize={11}
                      fontStyle="bold"
                      fill="#ffffff"
                    />
                  </Group>
                );
              })
            : null}
          {isCanvasSelect
            ? answerChoices.map((choice, index) => {
                const refs = choice.sourceRefs?.length ? choice.sourceRefs : [choice.id];
                const matched = renderedShapes.filter((shape) => refs.includes(shape.id));
                if (!matched.length) return null;
                const boxes = matched.map(shapeBounds);
                const minX = Math.min(...boxes.map((b) => b.x)) - 3;
                const minY = Math.min(...boxes.map((b) => b.y)) - 3;
                const maxX = Math.max(...boxes.map((b) => b.x + b.width)) + 3;
                const maxY = Math.max(...boxes.map((b) => b.y + b.height)) + 3;
                const badgeText = choice.correct ? `✓ 정답` : `보기 ${index + 1}`;
                const badgeWidth = Math.max(46, badgeText.length * 9 + 12);
                const color = choice.correct ? "#15803d" : "#2563eb";
                return (
                  <Group key={`canvas-choice-${choice.id}`} listening={false}>
                    <Rect
                      x={minX}
                      y={minY}
                      width={Math.max(16, maxX - minX)}
                      height={Math.max(16, maxY - minY)}
                      stroke={color}
                      strokeWidth={choice.correct ? 2.5 : 1.6}
                      dash={choice.correct ? undefined : [6, 4]}
                      fill={choice.correct ? "rgba(21, 128, 61, 0.08)" : "rgba(37, 99, 235, 0.05)"}
                      cornerRadius={6}
                    />
                    <Rect
                      x={minX}
                      y={Math.max(2, minY - 20)}
                      width={badgeWidth}
                      height={18}
                      fill={color}
                      cornerRadius={4}
                    />
                    <Text
                      x={minX}
                      y={Math.max(4, minY - 18)}
                      width={badgeWidth}
                      text={badgeText}
                      fontFamily={KONVA_PREVIEW_FONT_FAMILY}
                      fontSize={11}
                      fontStyle="bold"
                      fill="#ffffff"
                      align="center"
                    />
                  </Group>
                );
              })
            : null}
          {renderedShapes.map((shape) => {
            if (!shape.interaction) return null;
            const review = answerReviews.get(shape.id);
            const answerIndex = review?.option?.index ?? (review ? review.displayOrder - 1 : null);
            const highlighted = highlightedAnswerIndex !== null && answerIndex === highlightedAnswerIndex;
            return (
              <AnswerSlotOverlay
                key={`${shape.id}.answer-overlay`}
                shape={shape}
                review={review}
                reviewMode={answerReviewMode}
                highlighted={highlighted}
              />
            );
          })}
          <TutorOverlayLayer
            overlays={tutorOverlays}
            shapesById={shapesById}
            activeOverlayIndex={answerReviewMode ? null : activeTutorOverlayIndex}
            onOverlaySelect={answerReviewMode ? undefined : onTutorOverlaySelect}
            onOverlayTextEditStart={answerReviewMode ? undefined : (index, overlay, metrics) => {
              onTutorOverlaySelect?.(index);
              setEditingTutorLabel({
                index,
                text: overlay.text ?? "",
                left: offsetX + (overlay.x ?? 0) * scale,
                top: offsetY + (overlay.y ?? 0) * scale,
                width: Math.max(160, metrics.width * scale),
                fontSize: Math.max(14, metrics.fontSize * scale),
                color: metrics.fill,
              });
            }}
            onOverlayMove={answerReviewMode ? undefined : onTutorOverlayMove}
          />
          {waitingForEnd && drawPointsRef.current.map((point, i) =>
            <Circle key={i} {...point} radius={5 / scale} fill="#18735c" stroke="white" strokeWidth={1.5 / scale} listening={false} />)}
          {drawingPreview ? (
            <ShapeRenderer
              shape={drawingPreview}
              isSelected={false}
              interactive={false}
              nodeRef={() => undefined}
              onSelect={(event) => {
                event.cancelBubble = true;
              }}
              onDragStart={() => undefined}
              onDragMove={() => undefined}
              onDragEnd={() => undefined}
              onContextMenu={(event) => {
                event.cancelBubble = true;
              }}
            />
          ) : null}
          {directShape && (directShape.type === "circle" || (directShape.type === "image" && aid)) &&
            <DirectHandles key={directShape.id} shape={directShape} scale={scale}
              onAdjust={(next, commit, point, label) => {
                setTransformHud(commit ? null : { x: point.x + 12 / scale, y: point.y - 36 / scale, text: label });
                previewOrCommit(next, commit);
              }} />}
          {selectedLine ? (
            <LineEndpointHandles scale={scale}
              line={selectedLine}
              onDragMove={(endpoint, event) => updateLineEndpoint(selectedLine, endpoint, event, false)}
              onDragEnd={(endpoint, event) => updateLineEndpoint(selectedLine, endpoint, event, true)}
            />
          ) : null}
          {selectedConnector ? (
            <ConnectorHandles scale={scale}
              connector={selectedConnector}
              onEndpointDrag={(endpoint, event) => updateConnectorEndpoint(selectedConnector, endpoint, event, false)}
              onEndpointDragEnd={(endpoint, event) => updateConnectorEndpoint(selectedConnector, endpoint, event, true)}
              onControlDrag={(event) => updateConnectorControl(selectedConnector, event, false)}
              onControlDragEnd={(event) => updateConnectorControl(selectedConnector, event, true)}
            />
          ) : null}
          {selectedQuadraticArc ? (
            <QuadraticArcHandles
              shape={selectedQuadraticArc}
              scale={scale}
              onHandleDrag={(handle, event) => updateQuadraticArcHandle(selectedQuadraticArc, handle, event, false)}
              onHandleDragEnd={(handle, event) => updateQuadraticArcHandle(selectedQuadraticArc, handle, event, true)}
            />
          ) : null}
          {selectedAdjustablePath ? (
            <PathAdjustmentHandle scale={scale}
              shape={selectedAdjustablePath}
              onDragMove={(event) => updatePathAdjustment(selectedAdjustablePath, event, false)}
              onDragEnd={(event) => updatePathAdjustment(selectedAdjustablePath, event, true)}
            />
          ) : null}
          {selectedTable ? (
            <TableDividerHandles
              table={selectedTable}
              scale={scale}
              onUpdate={(nextTable) => onChangeShapes([nextTable])}
            />
          ) : null}
        </EditorOverlayLayer>
      </Stage>
      </div>
      {!answerReviewMode && (onStartDrawPreset || onToolModeChange) ? (
        <FloatingToolbar
          toolMode={isPanMode ? "pan" : toolMode}
          drawingPreset={drawingPreset}
          selectedCount={selectedShapeIds.length}
          canGroup={selectedShapeIds.length >= 2 && !hasGroupedSelection(editorGroups, selectedShapeIds)}
          canUngroup={hasGroupedSelection(editorGroups, selectedShapeIds)}
          allLocked={selectedShapeIds.length > 0 && shapes.filter((s) => selectedIdSet.has(s.id)).every((s) => Boolean(s.locked))}
          snapConfig={snapConfig}
          showGrid={showGrid}
          showDock={showFloatingDock}
          onToolModeChange={handleToolModeChange}
          onStartDrawPreset={(preset) => onStartDrawPreset?.(preset)}
          onAddText={() => onAddText?.()}
          onAddMath={() => onAddMath?.()}
          onSnapConfigChange={handleSnapConfigPatch}
          onShowGridChange={handleShowGridToggle}
          onAlign={onAlignShapes}
          onDistribute={onDistributeShapes}
          onReorderLayer={onReorderLayer}
          onGroup={onGroupShapes}
          onUngroup={onUngroupShapes}
          onDuplicate={onDuplicateShapes}
          onToggleLock={onToggleLockShapes}
          onDelete={onDeleteShapes}
        />
      ) : null}
      </div>
      {!answerReviewMode && answerAreaEditor ? (
        isAnswerStageActive || !hasCenterStageSwitcher ? answerAreaEditor : null
      ) : (answerPromptShapes.length > 0 || (!isCanvasSelect && answerChoices.length > 0)) && !answerReviewMode ? (
        <div className="konva-answer-prompt-preview" role="region" aria-label="정답 선택 영역">
          <strong>정답 선택 영역</strong>
          {answerPromptShapes.map((shape) => (
            <div className="presentation-prompt-row" key={shape.id}>
              <button type="button" className="presentation-prompt-item"
                onClick={() => onEditPresentationShape?.(shape.id)}>
                {shape.type === "text" ? shape.text : ""}
              </button>
              {onDeleteShapeById ? (
                <button
                  type="button"
                  className="presentation-prompt-delete-btn"
                  title={ui("정답 안내 지문 삭제")}
                  aria-label={ui("정답 안내 지문 삭제")}
                  onClick={() => onDeleteShapeById(shape.id)}
                >
                  {ui("삭제")}
                </button>
              ) : null}
            </div>
          ))}
          <div className="answer-review-choices">
            {answerChoices.map((choice) => {
              const labelText = String(choice.label ?? "").trim();
              const bodyText = String(choice.text ?? "").trim();
              const showBody = Boolean(bodyText) && bodyText !== labelText && !labelText.endsWith(bodyText);
              return (
                <button type="button" key={choice.id} className="answer-review-choice"
                  onClick={() => onEditPresentationShape?.(choice.sourceRefs?.[0] ?? choice.id)}>
                  <span><InlineMathText text={labelText} /></span>
                  {showBody ? <span><InlineMathText text={bodyText} /></span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {presentationPanel}
      {answerReviewMode && !reviewPanel && answerPresentationMode === "panel_input" ? (
        <AnswerPanelPreview answerOptions={answerOptions} />
      ) : null}
      {answerReviewMode && !reviewPanel && answerPresentationMode === "choice" && answerChoices.length > 0 ? <AnswerChoicePanelPreview choices={answerChoices} /> : null}
      {!answerReviewMode && editingTableCell ? (() => {
        const table = shapesById.get(editingTableCell.shapeId);
        if (!table || table.type !== "table") return null;
        const colEdges = tableColumnEdges(table.columnWidths);
        const rowEdges = tableRowEdges(table.rowHeights);
        const cIdx = editingTableCell.col - 1;
        const rIdx = editingTableCell.row - 1;
        if (cIdx < 0 || rIdx < 0 || cIdx >= table.columnWidths.length || rIdx >= table.rowHeights.length) return null;
        const cellLeft = colEdges[cIdx];
        const cellTop = rowEdges[rIdx];
        const cellW = Math.max(24, colEdges[cIdx + 1] - cellLeft);
        const cellH = Math.max(20, rowEdges[rIdx + 1] - cellTop);
        const cellData = getTableCell(table, editingTableCell.row, editingTableCell.col);
        const rows = table.rowHeights.length;
        const cols = table.columnWidths.length;
        const moveToCell = (nextRow: number, nextCol: number) => {
          const clampedRow = Math.max(1, Math.min(rows, nextRow));
          const clampedCol = Math.max(1, Math.min(cols, nextCol));
          openTableCellEditor(table, clampedRow, clampedCol);
        };
        return (
          <textarea
            ref={tableCellEditorRef}
            className="konva-overlay-text-editor konva-table-cell-editor"
            aria-label={`표 셀 ${editingTableCell.row}행 ${editingTableCell.col}열`}
            value={editingTableCell.text}
            style={{
              left: offsetX + (table.x + cellLeft) * scale,
              top: offsetY + (table.y + cellTop) * scale,
              width: Math.max(36, cellW * scale),
              height: Math.max(28, cellH * scale),
              fontSize: Math.max(12, (cellData.fontSize || 20) * scale),
              color: cellData.color || "#111827",
              textAlign: cellData.align ?? "center",
              background: cellData.fill || table.fill || "#ffffff",
            }}
            onChange={(event) => {
              const text = event.target.value;
              setEditingTableCell((current) => (current ? { ...current, text } : current));
              onChangeShapes([upsertTableCell(table, editingTableCell.row, editingTableCell.col, { text })]);
            }}
            onBlur={() => setEditingTableCell(null)}
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setEditingTableCell(null);
              } else if (event.key === "Tab") {
                event.preventDefault();
                const linear = (editingTableCell.row - 1) * cols + (editingTableCell.col - 1);
                const nextLinear = event.shiftKey ? linear - 1 : linear + 1;
                if (nextLinear >= 0 && nextLinear < rows * cols) {
                  moveToCell(Math.floor(nextLinear / cols) + 1, (nextLinear % cols) + 1);
                } else {
                  setEditingTableCell(null);
                }
              } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                setEditingTableCell(null);
              }
            }}
          />
        );
      })() : null}
      {!answerReviewMode && editingTutorLabel ? (
        <textarea
          ref={tutorTextEditorRef}
          className="konva-overlay-text-editor"
          value={editingTutorLabel.text}
          style={{
            left: editingTutorLabel.left,
            top: editingTutorLabel.top,
            width: editingTutorLabel.width,
            fontSize: editingTutorLabel.fontSize,
            color: editingTutorLabel.color,
          }}
          onChange={(event) => {
            const text = event.target.value;
            setEditingTutorLabel((current) => (current ? { ...current, text } : current));
            onTutorOverlayChange?.(editingTutorLabel.index, { text });
          }}
          onBlur={() => setEditingTutorLabel(null)}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
              event.preventDefault();
              setEditingTutorLabel(null);
            }
          }}
        />
      ) : null}
      {!answerReviewMode && contextMenu ? (
        <ContextMenu
          menu={contextMenu}
          selectionCount={contextMenuSelectionIds.length}
          canPaste={canPaste}
          canGroup={contextCanGroup}
          canUngroup={contextCanUngroup}
          allLocked={contextAllLocked}
          supportsStrokeDash={contextSupportsDash}
          answerTargets={contextAnswerTargets}
          onClose={() => setContextMenu(null)}
          onCopy={() => onCopyShapes?.()}
          onPaste={() => onPasteShapes?.()}
          onDuplicate={() => onDuplicateShapes?.()}
          onDelete={() => onDeleteShapes?.()}
          onGroup={() => onGroupShapes?.()}
          onUngroup={() => onUngroupShapes?.()}
          onToggleLock={() => onToggleLockShapes?.()}
          onReorderLayer={(action) => onReorderLayer?.(action)}
          onAlign={onAlignShapes}
          onSetLineDash={(dash) => setLineDash(contextMenuSelectionIds, dash)}
          onConvertToAnswer={onConvertShapesToAnswer}
          onRestoreFromAnswer={onRestoreShapesFromAnswer}
        />
      ) : null}
    </div>
  );
}

function TutorOverlayLayer({
  overlays,
  shapesById,
  activeOverlayIndex,
  onOverlaySelect,
  onOverlayTextEditStart,
  onOverlayMove,
}: {
  overlays: TutorRendererOverlay[];
  shapesById: Map<string, EditorShape>;
  activeOverlayIndex: number | null;
  onOverlaySelect?: (overlayIndex: number | null) => void;
  onOverlayTextEditStart?: (
    overlayIndex: number,
    overlay: TutorRendererOverlay,
    metrics: { width: number; fontSize: number; fill: string },
  ) => void;
  onOverlayMove?: (overlayIndex: number, x: number, y: number) => void;
}) {
  if (!overlays.length) return null;
  return (
    <>
      {overlays.map((overlay, index) => {
        if (overlay.type === "highlight" && overlay.target_ref) {
          const shape = shapesById.get(overlay.target_ref);
          if (!shape) return null;
          return <TutorHighlight key={`highlight-${overlay.target_ref}-${index}`} shape={shape} />;
        }
        if (overlay.type === "label" && typeof overlay.text === "string" && typeof overlay.x === "number" && typeof overlay.y === "number") {
          const style = isRecord(overlay.style) ? overlay.style : {};
          const fontSize = numberStyle(style.font_size, 22);
          const fill = stringStyle(style.fill, "#0f766e");
          const width = Math.max(120, overlay.text.length * fontSize * 0.62 + 24);
          const isActive = activeOverlayIndex === index;
          const canEdit = Boolean(onOverlayMove);
          return (
            <Text
              key={`label-${index}`}
              x={overlay.x}
              y={overlay.y}
              text={overlay.text}
              fontSize={fontSize}
              fontFamily="Noto Sans KR, sans-serif"
              fill={fill}
              width={width}
              height={fontSize * 1.45}
              padding={4}
              draggable={canEdit}
              listening={canEdit}
              stroke={isActive ? "#0f766e" : undefined}
              strokeWidth={isActive ? 0.5 : 0}
              onMouseDown={(event) => {
                event.cancelBubble = true;
                onOverlaySelect?.(index);
              }}
              onTouchStart={(event) => {
                event.cancelBubble = true;
                onOverlaySelect?.(index);
              }}
              onDblClick={(event) => {
                event.cancelBubble = true;
                onOverlayTextEditStart?.(index, overlay, { width, fontSize, fill });
              }}
              onDblTap={(event) => {
                event.cancelBubble = true;
                onOverlayTextEditStart?.(index, overlay, { width, fontSize, fill });
              }}
              onDragStart={(event) => {
                event.cancelBubble = true;
                onOverlaySelect?.(index);
              }}
              onDragEnd={(event) => {
                onOverlaySelect?.(index);
                onOverlayMove?.(index, roundCanvasNumber(event.target.x()), roundCanvasNumber(event.target.y()));
              }}
            />
          );
        }
        return null;
      })}
    </>
  );
}

function roundCanvasNumber(value: number): number {
  return Math.round(value * 100) / 100;
}

function TutorHighlight({ shape }: { shape: EditorShape }) {
  const common = {
    stroke: "#0f766e",
    strokeWidth: 5,
    dash: [8, 5],
    opacity: 0.92,
    listening: false,
  };
  if (shape.type === "circle") {
    return <Circle x={shape.x} y={shape.y} radius={shape.radius + 5} {...common} fill="rgba(15, 118, 110, 0.08)" />;
  }
  if (shape.type === "line") {
    return (
      <Line
        x={shape.x}
        y={shape.y}
        points={shape.points}
        rotation={shape.rotation ?? 0}
        offsetX={shape.offsetX ?? 0}
        offsetY={shape.offsetY ?? 0}
        lineCap="round"
        {...common}
      />
    );
  }
  if (shape.type === "path") {
    return (
      <Path
        x={shape.x}
        y={shape.y}
        data={shape.d}
        rotation={shape.rotation ?? 0}
        offsetX={shape.offsetX ?? 0}
        offsetY={shape.offsetY ?? 0}
        fill="rgba(15, 118, 110, 0.04)"
        {...common}
      />
    );
  }
  if (shape.type === "connector") {
    return (
      <Path
        x={shape.x}
        y={shape.y}
        data={connectorPathData(shape)}
        rotation={shape.rotation ?? 0}
        offsetX={shape.offsetX ?? 0}
        offsetY={shape.offsetY ?? 0}
        fill="rgba(15, 118, 110, 0.04)"
        {...common}
      />
    );
  }
  const bounds = paddedRect(shapeBounds(shape), 6);
  return (
    <Rect
      x={bounds.x}
      y={bounds.y}
      width={bounds.width}
      height={bounds.height}
      fill="rgba(15, 118, 110, 0.10)"
      cornerRadius={8}
      {...common}
    />
  );
}

function AnswerSlotOverlay({
  shape,
  review,
  reviewMode,
  highlighted = false,
}: {
  shape: EditorShape;
  review?: AnswerSlotReview;
  reviewMode: boolean;
  highlighted?: boolean;
}) {
  if (!shape.interaction) return null;
  const input = shape.interaction.type === "input";
  const originalBounds = shapeBounds(shape);
  const bounds = input ? originalBounds : paddedRect(originalBounds, reviewMode ? 5 : 2);
  const radius = input ? Math.min(14, bounds.width * .26, bounds.height * .26) : 4;
  if (reviewMode && review) {
    const colors = answerReviewColors(review.status);
    const isChoice = shape.interaction.role === "choice";
    const value = isChoice ? "정답" : review.option?.value ?? "미연결";
    const fontSize = calculateAnswerPreviewFontSize(shape, value);
    const badgeText = `답 ${review.displayOrder}`;
    const badgeWidth = Math.max(38, badgeText.length * 10 + 12);
    return (
      <>
        <Rect
          x={bounds.x}
          y={bounds.y}
          width={bounds.width}
          height={bounds.height}
          stroke={colors.stroke}
          strokeWidth={2}
          dash={review.status === "inferred" ? [6, 4] : undefined}
          fill={colors.fill}
          cornerRadius={radius}
          listening={false}
        />
        <Text
          x={bounds.x}
          y={bounds.y}
          width={bounds.width}
          height={bounds.height}
          text={value}
          fontFamily={KONVA_PREVIEW_FONT_FAMILY}
          fontSize={fontSize}
          fontStyle="bold"
          fill={colors.text}
          align="center"
          verticalAlign="middle"
          listening={false}
        />
        <Rect
          x={bounds.x}
          y={bounds.y - 22}
          width={badgeWidth}
          height={20}
          fill={colors.stroke}
          cornerRadius={5}
          listening={false}
        />
        <Text
          x={bounds.x}
          y={bounds.y - 19}
          width={badgeWidth}
          text={badgeText}
          fontFamily={KONVA_PREVIEW_FONT_FAMILY}
          fontSize={11}
          fontStyle="bold"
          fill="#ffffff"
          align="center"
          listening={false}
        />
      </>
    );
  }
  const orderLabel = review ? String(review.displayOrder) : "";
  const badgeSize = 14;
  return (
    <>
      <Rect
        x={bounds.x}
        y={bounds.y}
        width={bounds.width}
        height={bounds.height}
        stroke={highlighted ? "#4338ca" : input ? "#a8bcaf" : "#2563eb"}
        strokeWidth={highlighted ? 2.2 : 1.2}
        dash={highlighted || input ? undefined : [5, 4]}
        fill={highlighted ? "rgba(67, 56, 202, 0.14)" : input ? "#ffffff" : "rgba(37, 99, 235, 0.05)"}
        cornerRadius={radius}
        listening={false}
      />
      {orderLabel ? (
        <>
          <Rect
            x={bounds.x + 1}
            y={bounds.y + 1}
            width={Math.max(badgeSize, orderLabel.length * 7 + 6)}
            height={badgeSize}
            fill={highlighted ? "#4338ca" : "rgba(37, 99, 235, 0.88)"}
            cornerRadius={3}
            listening={false}
          />
          <Text
            x={bounds.x + 1}
            y={bounds.y + 2}
            width={Math.max(badgeSize, orderLabel.length * 7 + 6)}
            height={badgeSize}
            text={orderLabel}
            fontFamily={KONVA_PREVIEW_FONT_FAMILY}
            fontSize={10}
            fontStyle="bold"
            fill="#ffffff"
            align="center"
            listening={false}
          />
        </>
      ) : null}
    </>
  );
}

function calculateAnswerPreviewFontSize(shape: EditorShape, answerValue = ""): number {
  const bounds = shapeBounds(shape);
  const style = shape.input_style;
  if (style?.font_size_mode === "fixed" && typeof style.font_size === "number") return Math.round(style.font_size);
  const capacity = shape.interaction?.max_length ?? 64;
  const displayHint = capacity >= 64 ? (shape.interaction?.value_type === "integer" ? 3 : 1) : capacity;
  const maxLength = Math.max(1, answerValue.length, displayHint);
  const padding = style?.padding ?? 6;
  const availableWidth = Math.max(1, bounds.width - padding * 2);
  const availableHeight = Math.max(1, bounds.height - padding * 2);
  const byHeight = availableHeight * 0.68;
  const byWidth = availableWidth / maxLength / characterWidthRatio(shape.interaction?.value_type);
  const adjusted = Math.min(byHeight, byWidth) + (style?.font_size_adjust ?? 0);
  return Math.round(clamp(adjusted, style?.min_font_size ?? 14, style?.max_font_size ?? 52));
}

function answerReviewColors(status: AnswerBindingStatus): { stroke: string; fill: string; text: string } {
  if (status === "connected") return { stroke: "#16a34a", fill: "rgba(34, 197, 94, 0.14)", text: "#166534" };
  if (status === "inferred") return { stroke: "#d97706", fill: "rgba(245, 158, 11, 0.16)", text: "#92400e" };
  return { stroke: "#dc2626", fill: "rgba(239, 68, 68, 0.14)", text: "#991b1b" };
}

function AnswerPanelPreview({ answerOptions }: { answerOptions: AnswerBindingOption[] }) {
  return (
    <aside className="answer-review-panel" aria-label="Flutter 정답 패널 미리보기">
      <div className="answer-review-panel__eyebrow">정답 검수 · panel_input</div>
      <strong>정답을 입력하세요</strong>
      <div className="answer-review-panel__field">
        {answerOptions.length ? answerOptions.map((option) => `${option.value}${option.unit ? ` ${option.unit}` : ""}`).join(" / ") : "정답 데이터 없음"}
      </div>
      <button type="button" disabled>정답 확인</button>
    </aside>
  );
}

function AnswerChoicePanelPreview({ choices }: { choices: AnswerChoiceReview[] }) {
  return (
    <aside className="answer-review-panel" aria-label="선택형 정답 패널 미리보기">
      <div className="answer-review-panel__eyebrow">정답 검수 · choice</div>
      <strong>알맞은 정답을 선택하세요</strong>
      <div className="answer-review-choices">
        {choices.length ? (
          choices.map((choice) => (
            <div key={choice.id} className={choice.correct ? "answer-review-choice correct" : "answer-review-choice"}>
              <span>{choice.label}</span>
              <span>{choice.text}</span>
              {choice.correct ? <b>정답</b> : null}
            </div>
          ))
        ) : (
          <div className="answer-review-choice missing">선택지 데이터 없음</div>
        )}
      </div>
      <button type="button" disabled>정답 확인</button>
    </aside>
  );
}

function characterWidthRatio(valueType: string | undefined): number {
  if (valueType === "digit") return 0.58;
  if (valueType === "integer") return 0.6;
  if (valueType === "decimal") return 0.62;
  if (valueType === "fraction") return 0.72;
  if (valueType === "text") return 0.92;
  return 0.7;
}

function compareRenderOrder(a: EditorShape, b: EditorShape): number {
  return renderPriority(a) - renderPriority(b);
}

function renderPriority(shape: EditorShape): number {
  if (shape.type === "text" || shape.type === "math") return 2;
  if (shape.type === "line" || shape.type === "connector") return 1;
  return 0;
}

function isAnswerSlotShape(shape: EditorShape): boolean {
  return shape.type === "rect" || shape.type === "circle" || shape.type === "path" || shape.type === "text";
}

interface CanvasRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasPoint {
  x: number;
  y: number;
}

function normalizeRect(x: number, y: number, width: number, height: number): CanvasRect {
  return {
    x: width < 0 ? x + width : x,
    y: height < 0 ? y + height : y,
    width: Math.abs(width),
    height: Math.abs(height),
  };
}

function isAdditiveSelection(event: MouseEvent | TouchEvent): boolean {
  return "shiftKey" in event && (event.shiftKey || event.ctrlKey || event.metaKey);
}

function intersectsRect(a: CanvasRect, b: CanvasRect): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

function isTopPresentationShape(shape: EditorShape): shape is Extract<EditorShape, { type: "text" }> {
  if (shape.type !== "text" || !["question", "instruction"].includes(shape.semanticRole ?? "")) return false;
  return shape.semanticRoleSource !== "inferred" || /(?:^|[._])stem(?:[._]|$)/.test(shape.sourceRegionId ?? "");
}

function isHiddenTopPromptShape(
  shape: EditorShape,
  hiddenSet: ReadonlySet<string> | null,
): shape is Extract<EditorShape, { type: "text" }> {
  if (shape.type !== "text" || !hiddenSet?.has(shape.id)) return false;
  if (
    shape.semanticRoleSource === "explicit" &&
    shape.semanticRole &&
    !["question", "instruction"].includes(shape.semanticRole)
  ) {
    return false;
  }
  return (
    shape.semanticRole !== "answer_prompt" &&
    !isChoiceShape(shape) &&
    !isChoiceDecoration(shape) &&
    shape.text.trim().length > 0 &&
    !/(?:^|[._])(?:choice|choices|option|options)(?:[._]|$)/i.test(shape.sourceRegionId ?? "")
  );
}

function isChoiceShape(shape: EditorShape): boolean {
  return shape.type === "text" && shape.semanticRole === "choice";
}

function isDiagramFrame(shape: EditorShape, diagramRegionIds?: ReadonlySet<string>): boolean {
  if (shape.type !== "rect" || shape.visible === false || shape.interaction) return false;
  const region = shape.sourceRegionId ?? "";
  return Boolean(diagramRegionIds?.has(region))
    || /(?:^|[._])(?:diagram|canvas)(?:[._]|$)/i.test(region)
    || ["canvas", "diagram", "diagram_label", "symbol_label", "label"].includes(shape.semanticRole ?? "");
}

function shapeCenterInside(box: CanvasRect, shape: EditorShape): boolean {
  const bounds = shapeBounds(shape);
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
}

function isChoiceDecoration(shape: EditorShape): boolean {
  return shape.type === "text" && /(?:^|[._])choices(?:[._]|$)/.test(shape.sourceRegionId ?? "") && /^[\s(),，]+$/.test(shape.text);
}

function isEmptyChoiceFrame(shape: EditorShape, hiddenChoices: EditorShape[], kept: EditorShape[]): boolean {
  if (shape.type !== "rect" || shape.interaction) return false;
  if (!/choice|option/i.test(`${shape.id} ${shape.sourceRegionId ?? ""}`)) return false;
  const box = shapeBounds(shape);
  const belongsInside = (other: EditorShape) => {
    const b = shapeBounds(other);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    if (cx >= box.x && cx <= box.x + box.width && cy >= box.y && cy <= box.y + box.height) return true;
    if (other.type === "text") {
      return other.x >= box.x && other.x <= box.x + box.width && other.y >= box.y && other.y <= box.y + box.height;
    }
    return false;
  };
  return (
    hiddenChoices.some(belongsInside) &&
    !kept.some((other) => other.id !== shape.id && belongsInside(other))
  );
}

function toSquareCrop(rect: CanvasRect): CanvasRect {
  const side = Math.max(1, rect.width, rect.height);
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return {
    x: cx - side / 2,
    y: cy - side / 2,
    width: side,
    height: side,
  };
}

function contentCrop(shapes: EditorShape[], width: number, height: number, padding = 20): CanvasRect {
  const boxes = shapes
    .filter((shape) => shape.visible !== false)
    .map(shapeBounds)
    .filter((box) => Number.isFinite(box.x + box.y + box.width + box.height));
  if (!boxes.length) return { x: 0, y: 0, width, height };
  const minX = Math.min(...boxes.map((box) => box.x));
  const minY = Math.min(...boxes.map((box) => box.y));
  const maxX = Math.max(...boxes.map((box) => box.x + box.width));
  const maxY = Math.max(...boxes.map((box) => box.y + box.height));
  return {
    x: minX - padding,
    y: minY - padding,
    width: Math.max(1, maxX - minX + 2 * padding),
    height: Math.max(1, maxY - minY + 2 * padding),
  };
}

function shapeBounds(shape: EditorShape): CanvasRect {
  let bounds: CanvasRect;
  if (shape.type === "circle") {
    bounds = { x: shape.x - shape.radius, y: shape.y - shape.radius, width: shape.radius * 2, height: shape.radius * 2 };
  } else if (shape.type === "line") {
    const xs = shape.points.filter((_, index) => index % 2 === 0);
    const ys = shape.points.filter((_, index) => index % 2 === 1);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    bounds = { x: shape.x + minX, y: shape.y + minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
  } else if (shape.type === "connector") {
    bounds = connectorBounds(shape);
  } else if (shape.type === "text") {
    const textWidth =
      shape.sourceKind === "text_box"
        ? normalizedTextBoxWidth(shape.text, shape.fontSize, shape.width ?? estimateTextWidth(shape.text, shape.fontSize), shape.align ?? "left")
        : shape.width ?? estimateTextWidth(shape.text, shape.fontSize);
    bounds = {
      x: shape.x,
      y: shape.y,
      width: textWidth,
      height: normalizedTextBoxHeight(shape.text, shape.fontSize, textWidth, shape.height, shape.lineHeight ?? 1.25, shape.fontFamily, Boolean(shape.interaction)),
    };
  } else if (shape.type === "path") {
    bounds = { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
  } else if (shape.type === "baseTenBlock") {
    const depth = naturalBaseTenDepth(shape);
    bounds = { x: shape.x, y: shape.y, width: shape.width + depth, height: shape.height + depth };
  } else if (shape.type === "table") {
    bounds = { x: shape.x, y: shape.y, width: tableTotalWidth(shape), height: tableTotalHeight(shape) };
  } else {
    bounds = { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
  }
  return transformedBounds(bounds, shape.x, shape.y, shape.rotation ?? 0, shape.offsetX ?? 0, shape.offsetY ?? 0);
}

function transformedBounds(
  bounds: CanvasRect,
  originX: number,
  originY: number,
  rotationDegrees: number,
  offsetX: number,
  offsetY: number,
): CanvasRect {
  if (!rotationDegrees && !offsetX && !offsetY) return bounds;
  const radians = degreesToRadians(rotationDegrees);
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const corners = [
    [bounds.x, bounds.y],
    [bounds.x + bounds.width, bounds.y],
    [bounds.x + bounds.width, bounds.y + bounds.height],
    [bounds.x, bounds.y + bounds.height],
  ].map(([x, y]) => {
    const localX = x - originX - offsetX;
    const localY = y - originY - offsetY;
    return {
      x: originX + localX * cos - localY * sin,
      y: originY + localX * sin + localY * cos,
    };
  });
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(1, Math.max(...xs) - minX),
    height: Math.max(1, Math.max(...ys) - minY),
  };
}

function paddedRect(rect: CanvasRect, padding: number): CanvasRect {
  return {
    x: rect.x - padding,
    y: rect.y - padding,
    width: rect.width + padding * 2,
    height: rect.height + padding * 2,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberStyle(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stringStyle(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function previewShapeForDrawing(preset: ShapePreset, start: CanvasPoint, end: CanvasPoint, points: CanvasPoint[] = []): EditorShape {
  const shape = createShapeFromDrag(preset, "drawing.preview", start, end, points);
  if (shape.type === "rect" || shape.type === "circle" && preset !== "point" || shape.type === "path" && preset === "triangle") {
    return { ...shape, fill: "rgba(47, 111, 237, 0.06)" };
  }
  return shape;
}

function appendFreeformPoint(points: CanvasPoint[], point: CanvasPoint): CanvasPoint[] {
  const last = points[points.length - 1];
  if (last && Math.hypot(point.x - last.x, point.y - last.y) < 3) return points;
  return [...points, point];
}

function shapeLongEnough(shape: EditorShape): boolean {
  if (shape.type === "line") return Math.hypot(shape.points[2] ?? 0, shape.points[3] ?? 0) >= 4;
  if (shape.type === "connector") return Math.hypot(shape.end.x - shape.start.x, shape.end.y - shape.start.y) >= 4;
  if (shape.type === "path" || shape.type === "rect" || shape.type === "image" || shape.type === "math" || shape.type === "interactiveWidget") {
    return Math.max(shape.width, shape.height) >= 4;
  }
  if (shape.type === "baseTenBlock") return Math.max(shape.width, shape.height) >= 4;
  if (shape.type === "text") return Math.max(shape.width ?? 0, shape.height ?? 0) >= 4;
  if (shape.type === "circle") return shape.radius >= 2;
  return false;
}

function drawingEndPoint(shape: EditorShape): CanvasPoint {
  if (shape.type === "line") {
    return { x: shape.x + (shape.points[2] ?? 0), y: shape.y + (shape.points[3] ?? 0) };
  }
  if (shape.type === "connector") {
    return connectorPointToCanvasPoint(shape, connectorEnd(shape));
  }
  if (shape.type === "path" || shape.type === "rect" || shape.type === "image" || shape.type === "math" || shape.type === "interactiveWidget") {
    return { x: shape.x + shape.width, y: shape.y + shape.height };
  }
  if (shape.type === "table") {
    return { x: shape.x + tableTotalWidth(shape), y: shape.y + tableTotalHeight(shape) };
  }
  if (shape.type === "baseTenBlock") {
    const depth = naturalBaseTenDepth(shape);
    return { x: shape.x + shape.width + depth, y: shape.y + shape.height + depth };
  }
  return { x: shape.x, y: shape.y };
}

function naturalBaseTenDepth(shape: Extract<EditorShape, { type: "baseTenBlock" }>): number {
  const grid = baseTenGridSpec(shape.kind);
  const cellWidth = shape.width / grid.cols;
  const cellHeight = shape.height / grid.rows;
  return Math.max(0, (Math.min(cellWidth, cellHeight) / Math.SQRT2) * grid.depthSegments);
}

function baseTenGridSpec(kind: BaseTenBlockKind): { rows: number; cols: number; depthSegments: number } {
  switch (kind) {
    case "thousand":
      return { rows: 10, cols: 10, depthSegments: 10 };
    case "hundred":
      return { rows: 10, cols: 10, depthSegments: 1 };
    case "ten":
      return { rows: 10, cols: 1, depthSegments: 1 };
    case "one":
      return { rows: 1, cols: 1, depthSegments: 1 };
  }
}

function LineEndpointHandles({
  scale,
  line,
  onDragMove,
  onDragEnd,
}: {
  scale: number;
  line: LineShape;
  onDragMove: (endpoint: "start" | "end", event: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd: (endpoint: "start" | "end", event: Konva.KonvaEventObject<DragEvent>) => void;
}) {
  if (line.points.length < 4) return null;
  const start = localLinePointToCanvasPoint(line, { x: line.points[0], y: line.points[1] });
  const end = localLinePointToCanvasPoint(line, {
    x: line.points[line.points.length - 2],
    y: line.points[line.points.length - 1],
  });

  return (
    <>
      <Circle
        x={start.x}
        y={start.y}
        radius={handleRadius / scale}
        fill="#ffffff"
        stroke="#2F6FED"
        strokeWidth={2 / scale} hitStrokeWidth={handleHitWidth / scale}
        draggable
        onMouseDown={(event) => {
          event.cancelBubble = true;
        }}
        onTouchStart={(event) => {
          event.cancelBubble = true;
        }}
        onDragMove={(event) => onDragMove("start", event)}
        onDragEnd={(event) => onDragEnd("start", event)}
      />
      <Circle
        x={end.x}
        y={end.y}
        radius={handleRadius / scale}
        fill="#ffffff"
        stroke="#2F6FED"
        strokeWidth={2 / scale} hitStrokeWidth={handleHitWidth / scale}
        draggable
        onMouseDown={(event) => {
          event.cancelBubble = true;
        }}
        onTouchStart={(event) => {
          event.cancelBubble = true;
        }}
        onDragMove={(event) => onDragMove("end", event)}
        onDragEnd={(event) => onDragEnd("end", event)}
      />
    </>
  );
}

function ConnectorHandles({
  scale,
  connector,
  onEndpointDrag,
  onEndpointDragEnd,
  onControlDrag,
  onControlDragEnd,
}: {
  scale: number;
  connector: ConnectorShape;
  onEndpointDrag: (endpoint: "start" | "end", event: Konva.KonvaEventObject<DragEvent>) => void;
  onEndpointDragEnd: (endpoint: "start" | "end", event: Konva.KonvaEventObject<DragEvent>) => void;
  onControlDrag: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onControlDragEnd: (event: Konva.KonvaEventObject<DragEvent>) => void;
}) {
  const start = connectorPointToCanvasPoint(connector, connectorStart(connector));
  const end = connectorPointToCanvasPoint(connector, connectorEnd(connector));
  const control = connector.kind === "straight" ? null : connectorPointToCanvasPoint(connector, connectorControl(connector));
  return (
    <>
      <Circle
        x={start.x}
        y={start.y}
        radius={handleRadius / scale}
        fill="#ffffff"
        stroke="#2F6FED"
        strokeWidth={2 / scale} hitStrokeWidth={handleHitWidth / scale}
        draggable
        onMouseDown={(event) => {
          event.cancelBubble = true;
        }}
        onTouchStart={(event) => {
          event.cancelBubble = true;
        }}
        onDragMove={(event) => onEndpointDrag("start", event)}
        onDragEnd={(event) => onEndpointDragEnd("start", event)}
      />
      <Circle
        x={end.x}
        y={end.y}
        radius={handleRadius / scale}
        fill="#ffffff"
        stroke="#2F6FED"
        strokeWidth={2 / scale} hitStrokeWidth={handleHitWidth / scale}
        draggable
        onMouseDown={(event) => {
          event.cancelBubble = true;
        }}
        onTouchStart={(event) => {
          event.cancelBubble = true;
        }}
        onDragMove={(event) => onEndpointDrag("end", event)}
        onDragEnd={(event) => onEndpointDragEnd("end", event)}
      />
      {control ? (
        <Circle
          x={control.x}
          y={control.y}
          radius={handleRadius / scale}
          fill="#facc15"
          stroke="#2F6FED"
          strokeWidth={2 / scale} hitStrokeWidth={handleHitWidth / scale}
          draggable
          onMouseDown={(event) => {
            event.cancelBubble = true;
          }}
          onTouchStart={(event) => {
            event.cancelBubble = true;
          }}
          onDragMove={onControlDrag}
          onDragEnd={onControlDragEnd}
        />
      ) : null}
    </>
  );
}

function PathAdjustmentHandle({
  scale,
  shape,
  onDragMove,
  onDragEnd,
}: {
  scale: number;
  shape: Extract<EditorShape, { type: "path" }>;
  onDragMove: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd: (event: Konva.KonvaEventObject<DragEvent>) => void;
}) {
  const point = adjustableShapePoint(shape);
  if (!point) return null;
  const canvasPoint = localPathPointToCanvasPoint(shape, point);
  return (
    <Circle
      x={canvasPoint.x}
      y={canvasPoint.y}
      radius={6}
      fill="#facc15"
      stroke="#6b7280"
      strokeWidth={2}
      draggable
      onMouseDown={(event) => {
        event.cancelBubble = true;
      }}
      onTouchStart={(event) => {
        event.cancelBubble = true;
      }}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
    />
  );
}

function localPathPointToCanvasPoint(shape: Extract<EditorShape, { type: "path" }>, point: { x: number; y: number }): { x: number; y: number } {
  const rotation = degreesToRadians(shape.rotation ?? 0);
  const localX = point.x - (shape.offsetX ?? 0);
  const localY = point.y - (shape.offsetY ?? 0);
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return {
    x: shape.x + localX * cos - localY * sin,
    y: shape.y + localX * sin + localY * cos,
  };
}

function canvasPointToLocalPathPoint(shape: Extract<EditorShape, { type: "path" }>, point: { x: number; y: number }): { x: number; y: number } {
  const rotation = degreesToRadians(-(shape.rotation ?? 0));
  const dx = point.x - shape.x;
  const dy = point.y - shape.y;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return {
    x: dx * cos - dy * sin + (shape.offsetX ?? 0),
    y: dx * sin + dy * cos + (shape.offsetY ?? 0),
  };
}

function connectorPointToCanvasPoint(connector: ConnectorShape, point: { x: number; y: number }): { x: number; y: number } {
  const rotation = degreesToRadians(connector.rotation ?? 0);
  const localX = point.x - (connector.offsetX ?? 0);
  const localY = point.y - (connector.offsetY ?? 0);
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return {
    x: connector.x + localX * cos - localY * sin,
    y: connector.y + localX * sin + localY * cos,
  };
}

function localLinePointToCanvasPoint(line: LineShape, point: { x: number; y: number }): { x: number; y: number } {
  const rotation = degreesToRadians(line.rotation ?? 0);
  const localX = point.x - (line.offsetX ?? 0);
  const localY = point.y - (line.offsetY ?? 0);
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return {
    x: line.x + localX * cos - localY * sin,
    y: line.y + localX * sin + localY * cos,
  };
}

function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function roundStageNumber(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function shapeFromNode(shape: EditorShape, node: Konva.Node, scaleTextFont = false): EditorShape {
  const scaleX = node.scaleX();
  const scaleY = node.scaleY();
  node.scaleX(1);
  node.scaleY(1);

  if (shape.type === "rect") {
    const size = scaledNodeSize(shape.width, shape.height, scaleX, scaleY, 6, 6);
    return {
      ...shape,
      x: node.x(),
      y: node.y(),
      rotation: node.rotation(),
      width: size.width,
      height: size.height,
    };
  }
  if (shape.type === "image") {
    const size = scaledNodeSize(shape.width, shape.height, scaleX, scaleY, 6, 6);
    return {
      ...shape,
      x: node.x(),
      y: node.y(),
      rotation: node.rotation(),
      width: size.width,
      height: size.height,
    };
  }
  if (shape.type === "text") {
    const isWidthScaled = Math.abs(Math.abs(scaleX) - 1) > 0.01;
    const isHeightScaled = Math.abs(Math.abs(scaleY) - 1) > 0.01;
    const avgScale = (Math.abs(scaleX) + Math.abs(scaleY)) / 2;
    const nextFontSize =
      scaleTextFont && (isWidthScaled || isHeightScaled)
        ? Math.max(8, roundStageNumber(shape.fontSize * avgScale))
        : shape.fontSize;
    const rawScaledWidth = roundStageNumber(Math.max(12, (shape.width ?? node.width()) * Math.abs(scaleX)));
    const minTextWidth =
      scaleTextFont && shape.sourceKind !== "text_box"
        ? roundStageNumber(estimateTextWidth(shape.text, nextFontSize) + Math.max(8, nextFontSize * 0.25))
        : 12;
    const width = Math.max(rawScaledWidth, minTextWidth);
    const baseHeight = shape.height ?? node.height();
    const minFittedHeight = fittedTextHeight(shape.text, nextFontSize, width, shape.lineHeight ?? 1.25, shape.fontFamily);
    const scaledHeight = isHeightScaled ? roundStageNumber(Math.max(minFittedHeight, baseHeight * Math.abs(scaleY))) : (typeof shape.height === "number" ? Math.max(shape.height, minFittedHeight) : undefined);

    return {
      ...shape,
      x: roundStageNumber(node.x()),
      y: roundStageNumber(node.y()),
      rotation: roundStageNumber(node.rotation()),
      fontSize: nextFontSize,
      width,
      height: normalizedTextBoxHeight(shape.text, nextFontSize, width, scaledHeight, shape.lineHeight ?? 1.25, shape.fontFamily, Boolean(shape.interaction)),
      sourceKind: scaleTextFont ? shape.sourceKind : "text_box",
    };
  }
  if (shape.type === "math") {
    const avgScale = (Math.abs(scaleX) + Math.abs(scaleY)) / 2;
    const nextFontSize = Math.max(10, roundStageNumber((shape.fontSize ?? 28) * avgScale));
    const size = scaledNodeSize(shape.width, shape.height, scaleX, scaleY, 24, 16);
    return {
      ...shape,
      x: roundStageNumber(node.x()),
      y: roundStageNumber(node.y()),
      rotation: roundStageNumber(node.rotation()),
      fontSize: nextFontSize,
      width: size.width,
      height: size.height,
    };
  }
  if (shape.type === "table") {
    const nextWidth = tableTotalWidth(shape) * Math.abs(scaleX);
    const nextHeight = tableTotalHeight(shape) * Math.abs(scaleY);
    const resized = resizeTableProportionally(shape, nextWidth, nextHeight);
    return {
      ...resized,
      x: roundStageNumber(node.x()),
      y: roundStageNumber(node.y()),
      rotation: roundStageNumber(node.rotation()),
    };
  }
  if (shape.type === "baseTenBlock") {
    const depthScale = (Math.abs(scaleX) + Math.abs(scaleY)) / 2;
    return {
      ...shape,
      x: node.x(),
      y: node.y(),
      rotation: node.rotation(),
      width: Math.max(6, shape.width * Math.abs(scaleX)),
      height: Math.max(6, shape.height * Math.abs(scaleY)),
      depth: Math.max(0, shape.depth * depthScale),
    };
  }
  if (shape.type === "interactiveWidget") {
    const size = scaledNodeSize(shape.width, shape.height, scaleX, scaleY, 80, 60);
    return {
      ...shape,
      x: node.x(),
      y: node.y(),
      rotation: node.rotation(),
      width: size.width,
      height: size.height,
    };
  }
  if (shape.type === "path") {
    return {
      ...shape,
      x: node.x(),
      y: node.y(),
      rotation: node.rotation(),
      d: scalePathData(shape.d, scaleX, scaleY),
      width: Math.max(1, shape.width * Math.abs(scaleX)),
      height: Math.max(1, shape.height * Math.abs(scaleY)),
      adjustment: shape.adjustment ? { x: shape.adjustment.x * scaleX, y: shape.adjustment.y * scaleY } : undefined,
    };
  }
  if (shape.type === "circle") {
    return {
      ...shape,
      x: node.x(),
      y: node.y(),
      rotation: node.rotation(),
      radius: Math.max(4, shape.radius * ((Math.abs(scaleX) + Math.abs(scaleY)) / 2)),
    };
  }
  if (shape.type === "line") {
    const avgScale = (Math.abs(scaleX) + Math.abs(scaleY)) / 2;
    return {
      ...shape,
      x: roundStageNumber(node.x()),
      y: roundStageNumber(node.y()),
      rotation: roundStageNumber(node.rotation()),
      points: shape.points.map((point, index) => roundStageNumber(point * (index % 2 === 0 ? scaleX : scaleY))),
      strokeWidth: shape.strokeWidth !== undefined
        ? Math.max(1, roundStageNumber(shape.strokeWidth * Math.sqrt(avgScale)))
        : undefined,
    };
  }
  if (shape.type === "connector") {
    return {
      ...shape,
      x: node.x(),
      y: node.y(),
      rotation: node.rotation(),
      start: { x: shape.start.x * scaleX, y: shape.start.y * scaleY },
      end: { x: shape.end.x * scaleX, y: shape.end.y * scaleY },
      control: shape.control ? { x: shape.control.x * scaleX, y: shape.control.y * scaleY } : undefined,
    };
  }
  return shape;
}

function scaledNodeSize(width: number, height: number, scaleX: number, scaleY: number, minWidth: number, minHeight: number): { width: number; height: number } {
  return {
    width: roundStageNumber(Math.max(minWidth, width * Math.abs(scaleX))),
    height: roundStageNumber(Math.max(minHeight, height * Math.abs(scaleY))),
  };
}

function TableDividerHandles({
  table,
  scale,
  onUpdate,
}: {
  table: TableShape;
  scale: number;
  onUpdate: (next: TableShape) => void;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const colEdges = tableColumnEdges(table.columnWidths);
  const rowEdges = tableRowEdges(table.rowHeights);
  const totalW = tableTotalWidth(table);
  const totalH = tableTotalHeight(table);
  const hitThickness = Math.max(8, 10 / Math.max(0.25, scale));
  const halfHit = hitThickness / 2;

  const setCursor = (event: Konva.KonvaEventObject<MouseEvent | DragEvent>, cursor: string) => {
    const container = event.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  };

  return (
    <Group x={table.x} y={table.y} rotation={table.rotation ?? 0}>
      {/* Internal vertical column dividers */}
      {colEdges.slice(1, -1).map((edgeX, index) => {
        const dividerIndex = index + 1;
        const key = `col-${dividerIndex}`;
        const prevEdge = colEdges[dividerIndex - 1];
        const nextEdge = colEdges[dividerIndex + 1];
        const isHot = hovered === key;
        return (
          <Group key={key}>
            {isHot ? (
              <Line
                points={[edgeX, 0, edgeX, totalH]}
                stroke="#2563eb"
                strokeWidth={Math.max(1.5, 2 / Math.max(0.25, scale))}
                dash={[4, 3]}
                listening={false}
              />
            ) : null}
            <Rect
              x={edgeX - halfHit}
              y={0}
              width={hitThickness}
              height={totalH}
              fill="transparent"
              draggable
              onMouseEnter={(event) => {
                setHovered(key);
                setCursor(event, "col-resize");
              }}
              onMouseLeave={(event) => {
                setHovered((cur) => (cur === key ? null : cur));
                setCursor(event, "default");
              }}
              onDragStart={(event) => {
                event.cancelBubble = true;
                setHovered(key);
                setCursor(event, "col-resize");
              }}
              onDragMove={(event) => {
                event.cancelBubble = true;
                const node = event.target;
                const rawLocalX = node.x() + halfHit;
                const clampedX = Math.max(prevEdge + MIN_TABLE_COL_WIDTH, Math.min(nextEdge - MIN_TABLE_COL_WIDTH, rawLocalX));
                node.x(clampedX - halfHit);
                node.y(0);
                onUpdate(resizeTableColumnDivider(table, dividerIndex, clampedX));
              }}
              onDragEnd={(event) => {
                event.cancelBubble = true;
                const node = event.target;
                const rawLocalX = node.x() + halfHit;
                const clampedX = Math.max(prevEdge + MIN_TABLE_COL_WIDTH, Math.min(nextEdge - MIN_TABLE_COL_WIDTH, rawLocalX));
                node.x(clampedX - halfHit);
                node.y(0);
                setHovered(null);
                setCursor(event, "default");
                onUpdate(resizeTableColumnDivider(table, dividerIndex, clampedX));
              }}
            />
          </Group>
        );
      })}
      {/* Internal horizontal row dividers */}
      {rowEdges.slice(1, -1).map((edgeY, index) => {
        const dividerIndex = index + 1;
        const key = `row-${dividerIndex}`;
        const prevEdge = rowEdges[dividerIndex - 1];
        const nextEdge = rowEdges[dividerIndex + 1];
        const isHot = hovered === key;
        return (
          <Group key={key}>
            {isHot ? (
              <Line
                points={[0, edgeY, totalW, edgeY]}
                stroke="#2563eb"
                strokeWidth={Math.max(1.5, 2 / Math.max(0.25, scale))}
                dash={[4, 3]}
                listening={false}
              />
            ) : null}
            <Rect
              x={0}
              y={edgeY - halfHit}
              width={totalW}
              height={hitThickness}
              fill="transparent"
              draggable
              onMouseEnter={(event) => {
                setHovered(key);
                setCursor(event, "row-resize");
              }}
              onMouseLeave={(event) => {
                setHovered((cur) => (cur === key ? null : cur));
                setCursor(event, "default");
              }}
              onDragStart={(event) => {
                event.cancelBubble = true;
                setHovered(key);
                setCursor(event, "row-resize");
              }}
              onDragMove={(event) => {
                event.cancelBubble = true;
                const node = event.target;
                const rawLocalY = node.y() + halfHit;
                const clampedY = Math.max(prevEdge + MIN_TABLE_ROW_HEIGHT, Math.min(nextEdge - MIN_TABLE_ROW_HEIGHT, rawLocalY));
                node.x(0);
                node.y(clampedY - halfHit);
                onUpdate(resizeTableRowDivider(table, dividerIndex, clampedY));
              }}
              onDragEnd={(event) => {
                event.cancelBubble = true;
                const node = event.target;
                const rawLocalY = node.y() + halfHit;
                const clampedY = Math.max(prevEdge + MIN_TABLE_ROW_HEIGHT, Math.min(nextEdge - MIN_TABLE_ROW_HEIGHT, rawLocalY));
                node.x(0);
                node.y(clampedY - halfHit);
                setHovered(null);
                setCursor(event, "default");
                onUpdate(resizeTableRowDivider(table, dividerIndex, clampedY));
              }}
            />
          </Group>
        );
      })}
    </Group>
  );
}

