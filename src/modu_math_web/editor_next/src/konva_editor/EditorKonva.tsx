import { language as editorLanguage, useUi } from "../editorLanguage";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createShapeFromDrag, defaultConnectorControlFromDelta, roundCanvasNumber } from "./drawShape";
import { VisualAidDialog } from "./VisualAidDialog";
import { ONS_MATH_TOKENS, visualAidImage, type VisualAid } from "@modu/student-renderer";
import { ProblemList, problemLanguages, type ProblemLanguage } from "../components/ProblemList";
import {
  applyLayoutPatches,
  buildProblem,
  checkoutProblemRevision,
  createProblem,
  listProblems,
  loadProblem,
  problemDetailToCanonicalProblem,
  saveTutorFlow,
  saveAnswerReview,
  setStudioDraftProblem,
  trialMode,
  type ProblemDetailResponse,
  type ProblemRevisionSummary,
  type TutorRendererStep,
  type TutorRendererOverlay,
} from "../api/editorApi";
import { problemJsonToLayoutPatches } from "../utils/problemJsonToLayoutPatches";
import type { BaseTenBlockKind, EditorShape, EditorShapeDocument, InputInteraction, InputStyle, InteractiveWidgetShape } from "../types/editorShape";
import {
  createDefaultWidgetSpec,
  type InteractiveWidgetKind,
} from "@modu/student-renderer";
import type { ProblemJson } from "../types/problem";
import { scalePathData } from "../utils/pathData";
import sampleProblem from "../samples/sample_problem.json";
import { connectorArrowForPreset, connectorKindForPreset } from "./connectorGeometry";
import { editorDocumentToProblemJson, estimateTextWidth, fittedTextHeight, fractionMathSize, normalizedTextBoxHeight, normalizedTextBoxWidth, problemJsonToEditorDocument } from "./converters";
import { createDefaultTableShape, resizeTableProportionally, tableTotalHeight, tableTotalWidth } from "./tableUtils";
import { KONVA_PREVIEW_FONT_FAMILY } from "./fonts";
import { JsonImportExport } from "./JsonImportExport";
import { KonvaStage, type CanvasPoint } from "./KonvaStage";
import { InsertPanel } from "./InsertPanel";
import { KonvaToolbar, ToolbarIcon, type CompactEditorPanel, type ShapePreset } from "./KonvaToolbar";
import { KidAvatarMakerModal, type AvatarInsertPayload } from "./avatar/KidAvatarMakerModal";
import { isIllustrationUri, isPeepsUri, parsePeepsUri } from "./avatar/openPeepsRenderer";
import { avatarTargets, replaceAvatarShapes } from "./avatar/avatarReplacement";
import { IconPickerModal } from "./icons/IconPickerModal";
import { encodeIconUri, isIconUri, parseIconUri, type MathIconConfig } from "./icons/mathIconCatalog";
import { PropertyPanel } from "./PropertyPanel";
import { PlacementSyncPanel } from "./PlacementSyncPanel";
import { answerChoicesFromArtifacts, inferAnswerPresentationMode, reviewSettings, sortChoicesByLabel, type AnswerChoiceReview, type AnswerReviewSettings, type AnswerBindingOption } from "./answerReview";
import { AnswerReviewPanel } from "./AnswerReviewPanel";
import { AnswerAreaWorkspace } from "./AnswerAreaEditor";
import { AnswerReviewSyncPanel } from "./AnswerReviewSyncPanel";
import { TutorFlowPanel } from "./TutorFlowPanel";
import { EditorPublication } from "./EditorPublication";
import { ReactStudentPreview } from "./ReactStudentPreview";
import { buildLocalStudentPreviewContent } from "./localStudentPreview";
import { claimStudioSource, linkStudioSource, prefetchSourceImage, type StudioSourceItem } from "../api/sourceApi";
import { StudioSourceExplorer } from "./StudioSourceExplorer";
import { SourceImageComparePanel } from "./SourceImageComparePanel";
import type { PreviewViewport } from "./PreviewViewportTabs";
import { ReviewAdminWorkspace, ReviewPanel, ReviewTrafficLight } from "./ReviewPanel";
import { editReview, type ReviewSummary, type ReviewVerdict } from "../api/reviewApi";
import { EditorRequestError } from "../api/editorApi";
import { usePanelWidth } from "./PanelResizeHandle";
import { EditorSaveFeedback, type SaveStatus } from "./EditorSaveFeedback";
import { isStudioPreview } from "./StudioWorkspaceNav";
import { StudioRevisionPanel } from "./StudioRevisionPanel";
import { StudioReviewQueue } from "./StudioReviewQueue";
import { StudioHubWorkspace } from "./StudioHubWorkspace";
import { McpMetricsWorkspace } from "./McpMetricsWorkspace";
import { OfflineTransfer } from "./OfflineTransfer";
import { StudioAssignmentsPanel } from "./StudioAssignmentsPanel";
import { StudioCatalogPanel } from "./StudioCatalogPanel";
import { StudioTranslationPanel } from "./StudioTranslationPanel";
import { StudioLocalePanel } from "./StudioLocalePanel";
import { StudioEditLock, useStudioLease } from "./StudioEditLock";
import { loadStudioCapabilities, saveStudioDraft, type StudioChanges, type StudioDraft } from "../api/studioApi";
import { VerticalArithmeticModal } from "./VerticalArithmeticModal";
import {
  buildVerticalArithmeticPanelBlock,
  buildVerticalArithmeticShapes,
  type VerticalArithmeticConfig,
} from "./verticalArithmetic";
import { MultiplicationModal } from "./MultiplicationModal";
import { buildMultiplicationShapes, type MultiplicationConfig } from "./multiplicationTool";
import { DivisionModal } from "./DivisionModal";
import { buildDivisionShapes, type DivisionConfig } from "./divisionTool";
import { NumberCardsModal } from "./NumberCardsModal";
import { buildNumberCardShapes, type NumberCardsConfig } from "./numberCardsTool";
import { alignShapes, distributeShapes, type AlignMode, type DistributeMode } from "./editor_ux/alignDistribute";
import {
  groupShapeIds,
  hasGroupedSelection,
  loadPersistedEditorGroups,
  normalizeEditorGroups,
  pruneDeletedFromGroups,
  savePersistedEditorGroups,
  ungroupShapeIds,
  type EditorGroupMap,
} from "./editor_ux/editorGroups";
import type { EditorToolMode } from "./editor_ux/FloatingToolbar";
import { reorderShapes, type LayerOrderAction } from "./editor_ux/layerOrder";
import { DEFAULT_SMART_SNAP_CONFIG, type SmartSnapConfig } from "./editor_ux/smartSnap";
import {
  DEFAULT_SHAPE_STYLE,
  FONT_SIZE_BY_SIZE,
  applyStylePatch,
  applyStyleToNewShape,
  mergeStyleCapabilities,
  readSelectionStyle,
  type ShapeStyleState,
} from "./editor_ux/shapeStyle";
import { StylePanel } from "./editor_ux/StylePanel";

const StudioAdminPanels = lazy(() => import("./StudioAdminPanels"));

const initialProblem = sampleProblem as ProblemJson;
type SidePanelTab = "insert" | "properties" | "answers" | "flow" | "json" | "review";
type CachedProblemRequest = { expiresAt: number; promise: Promise<ProblemDetailResponse> };

export type EditorAccountProps = {
  local: boolean;
  authenticated: boolean;
  username?: string;
  role?: string;
  busy?: boolean;
  canLocalRelogin?: boolean;
  onLogout?: () => void | Promise<void>;
  onLocalRelogin?: () => void | Promise<void>;
};

export function EditorKonva({ account }: { account?: EditorAccountProps } = {}) {
  const ui = useUi();
  const [baseProblemJson, setBaseProblemJson] = useState<ProblemJson>(initialProblem);
  const [document, setDocument] = useState<EditorShapeDocument>(() => restoreGroups(problemJsonToEditorDocument(initialProblem)));
  const builtDocumentRef = useRef<EditorShapeDocument | null>(null);
  const [previewArtifacts, setPreviewArtifacts] = useState<{
    semantic: Record<string, unknown> | null;
    solvable: Record<string, unknown> | null;
    layout: import("../api/editorApi").LayoutDocument | null;
    renderer: import("../api/editorApi").RendererDocument | null;
    canvas_presentation?: import("../api/editorApi").CanvasPresentation | null;
  }>({ semantic: null, solvable: null, layout: null, renderer: null });
  const [selectedShapeIds, setSelectedShapeIds] = useState<string[]>([]);
  const [activeTableCell, setActiveTableCell] = useState<{ shapeId: string; row: number; col: number } | null>(null);
  const [selectedProblemId, setSelectedProblemId] = useState(initialProblem.id);
  const [openingProblemId, setOpeningProblemId] = useState<string | null>(null);
  const problemRequestSequenceRef = useRef(0);
  const problemLoadCacheRef = useRef<Map<string, CachedProblemRequest>>(new Map());
  const prefetchTimerRef = useRef<number | null>(null);
  const [activeProblemLanguage, setActiveProblemLanguage] = useState<ProblemLanguage>("ko");
  const [message, setMessage] = useState("Loaded sample problem in Konva editor.");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [buildFailed, setBuildFailed] = useState(false);
  const [bankRevision, setBankRevision] = useState<number | null>(null);
  const [bankRevisions, setBankRevisions] = useState<ProblemRevisionSummary[]>([]);
  const [undoStack, setUndoStack] = useState<EditorShapeDocument[]>([]);
  const [redoStack, setRedoStack] = useState<EditorShapeDocument[]>([]);
  const prevDocumentRef = useRef<EditorShapeDocument>(document);
  const skipHistoryRef = useRef(false);
  const saveRetry = useRef<{ mode: "save" | "build" | "preview"; review?: AnswerReviewSettings } | null>(null);
  const [drawingPreset, setDrawingPreset] = useState<ShapePreset | null>(null);
  const [toolMode, setToolMode] = useState<EditorToolMode>("select");
  const editorGroups = document.editorGroups ?? {};
  const groupsOwnerProblemIdRef = useRef<string>(initialProblem.id);

  useEffect(() => {
    if (groupsOwnerProblemIdRef.current !== selectedProblemId) return;
    savePersistedEditorGroups(selectedProblemId, editorGroups);
  }, [editorGroups, selectedProblemId]);
  const [snapConfig, setSnapConfig] = useState<SmartSnapConfig>(DEFAULT_SMART_SNAP_CONFIG);
  const [showGrid, setShowGrid] = useState(false);
  const [nextShapeStyle, setNextShapeStyle] = useState<ShapeStyleState>(DEFAULT_SHAPE_STYLE);
  const [stylePanelCollapsed, setStylePanelCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem("onswim.stylePanel.collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [answerReviewMode, setAnswerReviewMode] = useState(false);
  const [studentPreviewOpen, setStudentPreviewOpen] = useState(false);
  const [previewSyncVersion, setPreviewSyncVersion] = useState(0);
  const [studentPreviewViewport, setStudentPreviewViewport] = useState<PreviewViewport>("full");
  const [activeSourceProblem, setActiveSourceProblem] = useState<StudioSourceItem | null>(null);
  const [activeProblemHasInputPng, setActiveProblemHasInputPng] = useState(false);

  const effectiveSourceProblem = useMemo<StudioSourceItem | null>(() => {
    if (activeSourceProblem) return activeSourceProblem;
    if (!activeProblemHasInputPng || !selectedProblemId || selectedProblemId === initialProblem.id) {
      return null;
    }
    const assetUrl = `/api/editor/assets/${selectedProblemId.split("/").map(encodeURIComponent).join("/")}/input.png`;
    const stem = selectedProblemId.split("/").pop() || selectedProblemId;
    return {
      id: 0,
      editor_id: selectedProblemId,
      title: stem,
      subject: "",
      grade: "",
      semester: "",
      unit: "",
      language: "ko",
      image_key: "",
      thumbnail_key: "",
      image_hash: "",
      thumbnail_hash: "",
      image_url: assetUrl,
      thumbnail_url: assetUrl,
      compression_mode: "lossless",
      image_width: 0,
      image_height: 0,
      image_size: 0,
      thumbnail_size: 0,
      source_reference: `${selectedProblemId}/input.png`,
      license_status: "local",
      authoring_status: "unreviewed",
      work_state: "local",
      assigned_to: null,
      claimed_by: null,
      claim_expires_at: null,
      created_at: "",
      updated_at: "",
    };
  }, [activeSourceProblem, activeProblemHasInputPng, selectedProblemId]);

  useEffect(() => {
    if (effectiveSourceProblem) {
      prefetchSourceImage(effectiveSourceProblem.thumbnail_url, effectiveSourceProblem.image_url);
    }
  }, [effectiveSourceProblem]);

  useEffect(() => {
    let active = true;
    if (!selectedProblemId || selectedProblemId === initialProblem.id) {
      setActiveProblemHasInputPng(false);
      return;
    }
    void listProblems()
      .then((res) => {
        if (!active) return;
        const found = res.problems.find((p) => p.problem_id === selectedProblemId);
        setActiveProblemHasInputPng(Boolean(found?.has_input_png));
      })
      .catch(() => {
        if (active) setActiveProblemHasInputPng(false);
      });
    return () => {
      active = false;
    };
  }, [selectedProblemId]);
  const [showSourceComparePanel, setShowSourceComparePanel] = useState(false);
  const [sourceActionBusy, setSourceActionBusy] = useState(false);
  const [sourceActionError, setSourceActionError] = useState("");
  const [sourceExplorerVersion, setSourceExplorerVersion] = useState(0);
  const [reviewAdminOpen, setReviewAdminOpen] = useState(false);
  const [studioHubOpen, setStudioHubOpen] = useState(false);
  const [mcpMetricsOpen, setMcpMetricsOpen] = useState(false);
  const [studioEditingVersion, setStudioEditingVersion] = useState<string | null>(null);
  const [studioNotice, setStudioNotice] = useState("");
  const studioDraftRef = useRef<StudioDraft | null>(null);
  const studioAutosaveRef = useRef<(manual?: boolean, override?: Omit<StudioChanges, "patches">) => Promise<boolean>>(async () => false);
  const studioAutosaveBusy = useRef(false);
  const studioSaveInFlightRef = useRef<Promise<boolean> | null>(null);
  const saveJsonInFlightRef = useRef(false);
  const studioAutosaveFailed = useRef(false);
  useEffect(() => () => setStudioDraftProblem(null), []);
  const [verticalArithModalOpen, setVerticalArithModalOpen] = useState(false);
  const [multiplicationModalOpen, setMultiplicationModalOpen] = useState(false);
  const [divisionModalOpen, setDivisionModalOpen] = useState(false);
  const [aidDialog, setAidDialog] = useState<{ initial: VisualAid; target?: string } | null>(null);
  const [numberCardsModalOpen, setNumberCardsModalOpen] = useState(false);
  const explorer = usePanelWidth({ storageKey: "modu_math_explorer_width_v1", minimum: 180, maximum: 560, initial: 240, wide: 380, direction: 1 });
  const inspector = usePanelWidth({ storageKey: "modu_math_inspector_width_v1", minimum: 240, maximum: 640, initial: 320, wide: 520, direction: -1 });
  const [editorTheme, setEditorTheme] = useState<"light" | "dark">(() => {
    try {
      return window.localStorage.getItem("modu_math_editor_theme_v1") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const toggleEditorTheme = () => {
    setEditorTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem("modu_math_editor_theme_v1", next);
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  };
  const [highlightedAnswerIndex, setHighlightedAnswerIndex] = useState<number | null>(null);
  const [draftReview, setDraftReview] = useState<AnswerReviewSettings | null>(null);
  const [problemListVersion, setProblemListVersion] = useState(0);
  const [reviewSummaryVersion, setReviewSummaryVersion] = useState(0);
  const [reviewSummaries, setReviewSummaries] = useState<Record<string, ReviewSummary> | undefined>();
  const [draftReviewVerdict, setDraftReviewVerdict] = useState<ReviewVerdict | null>(null);
  const [draftReviewNote, setDraftReviewNote] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewSavedNotice, setReviewSavedNotice] = useState("");
  const [reviewSavedError, setReviewSavedError] = useState("");
  const [reviewHistoryReloadVersion, setReviewHistoryReloadVersion] = useState(0);
  const [canManageReviews, setCanManageReviews] = useState(false);
  const [activeSidePanel, setActiveSidePanel] = useState<SidePanelTab>("insert");
  const [centerStageMode, setCenterStageMode] = useState<"problem" | "answer">("problem");
  const [autoEditAnswerPromptId, setAutoEditAnswerPromptId] = useState<string | null>(null);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const savedPanels = useRef({ explorer: true, inspector: true });
  const canvasFocused = !explorerOpen && !inspectorOpen;
  const toggleCanvasFocus = () => {
    setCompactPanel(null);
    if (canvasFocused) {
      setExplorerOpen(savedPanels.current.explorer);
      setInspectorOpen(savedPanels.current.inspector);
    } else {
      savedPanels.current = { explorer: explorerOpen, inspector: inspectorOpen };
      setExplorerOpen(false);
      setInspectorOpen(false);
    }
  };
  const [compactPanel, setCompactPanel] = useState<CompactEditorPanel | null>(null);
  useEffect(() => {
    if (!compactPanel) return;
    const closePanel = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) setCompactPanel(null);
    };
    window.addEventListener("keydown", closePanel);
    return () => window.removeEventListener("keydown", closePanel);
  }, [compactPanel]);
  const [isAvatarModalOpen, setAvatarModalOpen] = useState(false);
  const [avatarTargetId, setAvatarTargetId] = useState("");
  const [isIconModalOpen, setIconModalOpen] = useState(false);
  const [editingIconId, setEditingIconId] = useState("");
  const avatarReplacementTargets = useMemo(() => avatarTargets(document.shapes), [document.shapes]);
  const [activeTutorStepId, setActiveTutorStepId] = useState<string | null>(null);
  const [activeTutorFrameIndex, setActiveTutorFrameIndex] = useState(0);
  const [activeTutorOverlayIndex, setActiveTutorOverlayIndex] = useState<number | null>(null);
  const [draftTutorFlow, setDraftTutorFlow] = useState<TutorRendererStep[] | null>(null);
  const clipboardRef = useRef<{ shapes: EditorShape[]; groups: EditorGroupMap }>({ shapes: [], groups: {} });
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const idPrefix = useMemo(() => `konva_${Date.now()}`, []);

  const selectedShape = selectedShapeIds.length === 1 ? document.shapes.find((shape) => shape.id === selectedShapeIds[0]) ?? null : null;
  const selectedShapes = useMemo(() => {
    const selected = new Set(selectedShapeIds);
    return document.shapes.filter((shape) => selected.has(shape.id));
  }, [document.shapes, selectedShapeIds]);
  // Only selection changes should switch tabs. Editing a field or reopening the library must keep focus.
  const selectionKey = JSON.stringify(selectedShapeIds);
  const hasSelection = selectedShapeIds.length > 0;
  useEffect(() => {
    if (drawingPreset) setSelectedShapeIds(ids => ids.length ? [] : ids);
    setActiveSidePanel(tab => {
      if (tab !== "insert" && tab !== "properties") return tab;
      return drawingPreset || hasSelection ? "properties" : "insert";
    });
  }, [selectionKey, drawingPreset, hasSelection]);

  const selectedAnswerSlotShapeIds = useMemo(() => {
    const selected = new Set(selectedShapeIds);
    return document.shapes.filter((shape) => selected.has(shape.id) && isAnswerSlotShape(shape)).map((shape) => shape.id);
  }, [document.shapes, selectedShapeIds]);
  const answerBindingOptions = useMemo(
    () => {
      const saved = answerOptionsFromArtifacts(previewArtifacts.solvable, previewArtifacts.semantic);
      if (!draftReview || draftReview.mode === "choice" || draftReview.mode === "grouped_choice") return saved;
      return draftReview.answers.map((answer, index) => ({ index, value: answer.value, ref: answer.ref, unit: answer.unit,
        label: `답 ${index + 1}: ${answer.value || ui("미입력")}${answer.unit ? ` ${answer.unit}` : ""}` }));
    },
    [draftReview, previewArtifacts.semantic, previewArtifacts.solvable],
  );
  const answerPresentationMode = useMemo(
    () => inferAnswerPresentationMode(document.shapes, previewArtifacts.semantic, previewArtifacts.solvable),
    [document.shapes, previewArtifacts.semantic, previewArtifacts.solvable],
  );
  const answerChoiceReviews = useMemo(
    () => {
      const existing = answerChoicesFromArtifacts(previewArtifacts.semantic, previewArtifacts.solvable, answerBindingOptions);
      const choices = document.shapes.filter((shape) => shape.type === "text" && shape.semanticRole === "choice");
      return existing.length ? existing : choices.length ? choices.map((shape, index) => ({
        id: shape.id, label: existing[index]?.label ?? String(index + 1),
        text: shape.type === "text" ? shape.text : "", correct: existing[index]?.correct ?? false,
      })) : existing;
    },
    [document.shapes, answerBindingOptions, previewArtifacts.semantic, previewArtifacts.solvable],
  );
  const diagramRegionIds = useMemo(() => new Set(
    (previewArtifacts.layout?.regions ?? [])
      .filter((region) => region.role === "diagram" || region.role === "canvas")
      .map((region) => region.id),
  ), [previewArtifacts.layout]);
  const effectiveTutorFlow = draftTutorFlow ?? previewArtifacts.renderer?.tutor_flow ?? [];
  const activeReview = useMemo(() => draftReview ?? reviewSettings(previewArtifacts.semantic, answerBindingOptions, answerChoiceReviews, answerPresentationMode), [draftReview, previewArtifacts.semantic, answerBindingOptions, answerChoiceReviews, answerPresentationMode]);
  const lastSyncedProblemIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastSyncedProblemIdRef.current === selectedProblemId) return;
    lastSyncedProblemIdRef.current = selectedProblemId;
    setCenterStageMode(activeReview.show_canvas === false ? "answer" : "problem");
    setAutoEditAnswerPromptId(null);
  }, [selectedProblemId, activeReview.show_canvas]);
  const localPreviewContent = useMemo(
    () =>
      studentPreviewOpen && selectedProblemId !== initialProblem.id
        ? buildLocalStudentPreviewContent(selectedProblemId, document, previewArtifacts, activeReview)
        : null,
    [activeReview, document, previewArtifacts, selectedProblemId, studentPreviewOpen],
  );
  const canvasChoiceCandidates = useMemo(
    () => detectCanvasChoiceCandidates(document.shapes, activeReview.answers),
    [document.shapes, activeReview.answers],
  );
  const activeTutorFrames = useMemo(() => {
    if (!activeTutorStepId) return [];
    const step = effectiveTutorFlow.find((item) => item.step_id === activeTutorStepId);
    if (!step) return [];
    return step.frames?.length ? step.frames : [{ id: `${activeTutorStepId}.frame.1`, overlays: step.overlays ?? [] }];
  }, [activeTutorStepId, effectiveTutorFlow]);
  const activeTutorOverlays = activeTutorFrames[activeTutorFrameIndex]?.overlays ?? [];
  const selectTutorFrame = useCallback((stepId: string, frameIndex: number) => {
    setActiveTutorStepId(stepId);
    setActiveTutorFrameIndex(Math.max(0, frameIndex));
    setActiveTutorOverlayIndex(null);
  }, []);
  const selectTutorOverlay = useCallback((overlayIndex: number | null) => {
    setActiveTutorOverlayIndex(overlayIndex);
    if (overlayIndex !== null) setActiveSidePanel("flow");
  }, []);

  const changeAnswerReviewMode = useCallback((reviewing: boolean) => {
    if (reviewing) {
      setSelectedShapeIds([]);
      setDrawingPreset(null);
      setActiveTutorOverlayIndex(null);
    }
    setAnswerReviewMode(reviewing);
  }, []);

  const setProblem = useCallback((problem: ProblemJson, nextMessage: string, artifacts = previewArtifacts) => {
    setBaseProblemJson(problem);
    setPreviewArtifacts(artifacts);
    const nextDocument = restoreGroups(problemJsonToEditorDocument(problem));
    builtDocumentRef.current = nextDocument;
    skipHistoryRef.current = true;
    prevDocumentRef.current = nextDocument;
    setUndoStack([]);
    setRedoStack([]);
    groupsOwnerProblemIdRef.current = problem.id;
    setDocument(nextDocument);
    setSelectedProblemId(problem.id);
    setOpeningProblemId(null);
    setSelectedShapeIds([]);
    setActiveTutorStepId(null);
    setActiveTutorOverlayIndex(null);
    setDraftTutorFlow(null);
    setDraftReview(null);
    setDraftReviewVerdict(null);
    setDraftReviewNote("");
    setReviewSavedNotice("");
    setReviewSavedError("");
    saveRetry.current = null;
    setBuildFailed(false);
    setMessage(nextMessage);
    setSaveStatus("saved");
  }, [previewArtifacts]);

  const loadProblemFast = useCallback((problemId: string) => {
    const now = Date.now();
    const cache = problemLoadCacheRef.current;
    const cached = cache.get(problemId);
    if (cached && cached.expiresAt > now) {
      cache.delete(problemId);
      cache.set(problemId, cached);
      return cached.promise;
    }
    const promise = loadProblem(problemId).catch((error) => {
      cache.delete(problemId);
      throw error;
    });
    cache.set(problemId, { promise, expiresAt: now + 30_000 });
    while (cache.size > 20) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
    return promise;
  }, []);

  const prefetchProblem = useCallback((problemId: string) => {
    if (problemId === selectedProblemId) return;
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
    const cached = problemLoadCacheRef.current.get(problemId);
    if (cached && cached.expiresAt > Date.now()) return;
    prefetchTimerRef.current = window.setTimeout(() => {
      prefetchTimerRef.current = null;
      void loadProblemFast(problemId).catch(() => undefined);
    }, 150);
  }, [loadProblemFast, selectedProblemId]);

  useEffect(() => () => {
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  }, []);

  const openProblem = useCallback(
    async (problemId: string) => {
      if (prefetchTimerRef.current !== null) {
        window.clearTimeout(prefetchTimerRef.current);
        prefetchTimerRef.current = null;
      }
      if (saveStatus === "saving" || saveStatus === "building") return;
      if ((saveStatus === "unsaved" || Boolean(draftReview) || Boolean(draftTutorFlow))
        && !window.confirm(ui("저장하지 않은 수정 내용이 있습니다. 수정 내용을 버리고 다른 문제를 열까요?"))) return;
      if (problemId === selectedProblemId && openingProblemId === null) return;
      const requestSequence = ++problemRequestSequenceRef.current;
      setBuildFailed(false);
      saveRetry.current = null;
      if (saveStatus === "error") setSaveStatus("saved");
      setOpeningProblemId(problemId);
      setMessage(`Loading ${problemId}...`);
      try {
        const detail = await loadProblemFast(problemId);
        if (requestSequence !== problemRequestSequenceRef.current) return;
        const reviewCount = detail.translation_review_paths?.length ?? 0;
        const loadedMessage = detail.dsl_storage === "locale_delta"
          ? `한국어 원본을 공유하는 번역 문제입니다. 이 언어에서 수정한 내용은 이 언어에만 저장됩니다.${reviewCount ? ` 원본 변경으로 번역 ${reviewCount}곳의 검토가 필요합니다.` : ""}`
          : `Loaded ${problemId}.`;
        setProblem(problemDetailToCanonicalProblem(detail), loadedMessage, {
          semantic: detail.semantic,
          solvable: detail.solvable,
          layout: detail.layout,
          renderer: detail.renderer,
          canvas_presentation: detail.canvas_presentation,
        });
        setStudioDraftProblem(null);
        studioDraftRef.current = null;
        setStudioEditingVersion(null);
        setCompactPanel(panel => panel === "explorer" ? null : panel);
        setBankRevision(detail.bank_revision ?? null);
        setBankRevisions(detail.bank_revisions ?? []);
        const problemLanguage = problemLanguageFromId(detail.problem_id);
        if (problemLanguage) setActiveProblemLanguage(problemLanguage);
      } catch (error) {
        if (requestSequence !== problemRequestSequenceRef.current) return;
        setOpeningProblemId(null);
        setMessage(`Could not load ${problemId}: ${String(error)}`);
      }
    },
    [setProblem, draftReview, loadProblemFast, openingProblemId, saveStatus, selectedProblemId, studioEditingVersion],
  );

  const initialLinkOpened = useRef(false);
  useEffect(() => {
    if (initialLinkOpened.current) return;
    initialLinkOpened.current = true;
    const requested = new URLSearchParams(window.location.search).get("problem");
    const trial = trialMode();
    if (requested && (!trial || requested !== initialProblem.id)) {
      void openProblem(requested);
      return;
    }
    if (!trial) return;
    const sequence = problemRequestSequenceRef.current;
    void listProblems().then(({ problems }) => {
      if (sequence !== problemRequestSequenceRef.current) return;
      const firstProblem = problems[0];
      if (firstProblem) void openProblem(firstProblem.problem_id);
      else setMessage(ui("SQLite 시험 DB에 열 수 있는 저장 문항이 없습니다."));
    }).catch((error: unknown) => {
      if (sequence === problemRequestSequenceRef.current) {
        setMessage(`SQLite 문항 목록을 불러오지 못했습니다. ${String(error)}`);
      }
    });
  }, [openProblem]);

  const [isNewFileModalOpen, setNewFileModalOpen] = useState(false);
  const [newFileNameInput, setNewFileNameInput] = useState("");
  const [newFileError, setNewFileError] = useState("");

  const openNewFileModal = useCallback(() => {
    setNewFileNameInput(defaultNewProblemId());
    setNewFileError("");
    setNewFileModalOpen(true);
  }, []);

  const submitNewProblem = useCallback(async () => {
    const problemId = normalizeNewProblemId(newFileNameInput);
    if (!problemId) {
      setNewFileError(ui("새 문제 이름을 입력해 주세요."));
      return;
    }

    setNewFileError("");
    setMessage(`Creating ${problemId}...`);
    try {
      const detail = await createProblem(problemId, fileTitleFromProblemId(problemId));
      setNewFileModalOpen(false);
      setProblem(problemDetailToCanonicalProblem(detail), `새 문제 ${detail.problem_id}를 만들었습니다. 요소를 배치한 뒤 저장하고 화면 반영을 눌러주세요.`, {
        semantic: detail.semantic,
        solvable: detail.solvable,
        layout: detail.layout,
        renderer: detail.renderer,
        canvas_presentation: detail.canvas_presentation,
      });
      setBankRevision(detail.bank_revision ?? null);
      setBankRevisions(detail.bank_revisions ?? []);
      setProblemListVersion((version) => version + 1);
    } catch (error) {
      const msg = `새 파일을 만들지 못했습니다 (${problemId}): ${String(error)}`;
      setNewFileError(msg);
      setMessage(msg);
    }
  }, [newFileNameInput, setProblem]);

  const updateShape = useCallback((nextShape: EditorShape) => {
    setSaveStatus("unsaved");
    setDocument((current) => ({
      ...current,
      shapes: current.shapes.map((shape) => (shape.id === nextShape.id ? nextShape : shape)),
    }));
  }, []);

  const updateShapes = useCallback((nextShapes: EditorShape[]) => {
    const nextShapeById = new Map(nextShapes.map((shape) => [shape.id, shape]));
    if (nextShapeById.size) setSaveStatus("unsaved");
    setDocument((current) => ({
      ...current,
      shapes: current.shapes.map((shape) => nextShapeById.get(shape.id) ?? shape),
    }));
  }, []);

  const patchSelectedShape = useCallback(
    (patch: Partial<EditorShape>) => {
      if (!selectedShape) return;
      updateShape(applyAutoSizing({ ...selectedShape, ...patch } as EditorShape, selectedShape));
    },
    [selectedShape, updateShape],
  );

  const scaleSelectedShapes = useCallback(
    (scalePercent: number) => {
      if (!selectedShapes.length) return;
      const scale = Math.max(1, Number.isFinite(scalePercent) ? scalePercent : 100) / 100;
      const bounds = selectionBounds(selectedShapes);
      updateShapes(selectedShapes.map((shape) => scaleShapeAround(shape, bounds.x, bounds.y, scale)));
    },
    [selectedShapes, updateShapes],
  );

  const updateCanvasSize = useCallback((nextCanvas: { width: number; height: number }) => {
    const side = Math.max(240, Math.min(1600, Math.round(Math.max(nextCanvas.width, nextCanvas.height))));
    setSaveStatus("unsaved");
    setDocument((current) => {
      const visibleShapes = current.shapes.filter((shape) => shape.visible !== false);
      if (!visibleShapes.length) {
        return { ...current, canvas: { width: side, height: side } };
      }
      const bounds = selectionBounds(visibleShapes);
      const pad = Math.round(side * 0.06);
      const maxSpan = Math.max(40, side - pad * 2);
      const fitScale = Math.min(1, maxSpan / bounds.width, maxSpan / bounds.height);
      const originX = bounds.x + bounds.width / 2;
      const originY = bounds.y + bounds.height / 2;
      const dx = side / 2 - originX;
      const dy = side / 2 - originY;
      const nextShapes = current.shapes.map((shape) => {
        const scaled = fitScale < 0.999 ? scaleShapeAround(shape, originX, originY, fitScale) : shape;
        return {
          ...scaled,
          x: roundCanvasNumber(scaled.x + dx),
          y: roundCanvasNumber(scaled.y + dy),
        };
      });
      return {
        ...current,
        canvas: { width: side, height: side },
        shapes: nextShapes,
      };
    });
  }, []);

  const setSelectedTextRole = useCallback((role: string) => {
    updateShapes(selectedShapes.filter((shape) => shape.type === "text").map((shape) => ({
      ...shape,
      semanticRole: role === "top" ? (shape.semanticRole === "instruction" ? "instruction" : "question") : role,
      semanticRoleSource: role ? "explicit" : "inferred",
    })));
  }, [selectedShapes, updateShapes]);

  const addShape = useCallback(
    (shape: EditorShape) => {
      setSaveStatus("unsaved");
      setDocument((current) => ({ ...current, shapes: [...current.shapes, shape] }));
      setSelectedShapeIds([shape.id]);
    },
    [],
  );

  const nextIdSeqRef = useRef(0);
  const nextId = useCallback((kind: string) => {
    nextIdSeqRef.current += 1;
    return `${idPrefix}_${kind}_${Math.round(performance.now())}${String(nextIdSeqRef.current).padStart(4, "0")}`;
  }, [idPrefix]);

  const addShapes = useCallback((shapes: EditorShape[]) => {
    if (!shapes.length) return;
    setSaveStatus("unsaved");
    let insertedIds: string[] = [];
    setDocument((current) => {
      const used = new Set(current.shapes.map((shape) => shape.id));
      const uniqueShapes = shapes.map((shape) => {
        if (!used.has(shape.id)) {
          used.add(shape.id);
          return shape;
        }
        let suffix = 1;
        let candidate = `${shape.id}_${suffix}`;
        while (used.has(candidate)) {
          suffix += 1;
          candidate = `${shape.id}_${suffix}`;
        }
        used.add(candidate);
        return { ...shape, id: candidate };
      });
      insertedIds = uniqueShapes.map((shape) => shape.id);
      return { ...current, shapes: [...current.shapes, ...uniqueShapes] };
    });
    setSelectedShapeIds(insertedIds.length ? insertedIds : Array.from(new Set(shapes.map((shape) => shape.id))));
  }, []);
  const fitInsertBox = useCallback(
    (width: number, height: number, minWidth = 24, minHeight = 24) => {
      const pad = 10;
      const maxWidth = Math.max(minWidth, document.canvas.width - pad * 2);
      const maxHeight = Math.max(minHeight, document.canvas.height - pad * 2);
      const fittedWidth = Math.max(minWidth, Math.min(width, maxWidth));
      const fittedHeight = Math.max(minHeight, Math.min(height, maxHeight));
      return {
        x: clampNumber((document.canvas.width - fittedWidth) / 2, pad, Math.max(pad, document.canvas.width - fittedWidth - pad)),
        y: clampNumber((document.canvas.height - fittedHeight) / 2, pad, Math.max(pad, document.canvas.height - fittedHeight - pad)),
        width: fittedWidth,
        height: fittedHeight,
      };
    },
    [document.canvas.height, document.canvas.width],
  );

  const insertShape = useCallback(
    (preset: ShapePreset) => {
      if (isDragDrawPreset(preset)) {
        setDrawingPreset(preset);
        setMessage(`${shapePresetLabel(preset)}: 캔버스에서 드래그해서 그리세요.`);
        return;
      }
      addShape(applyStyleToNewShape(createShapeFromPreset(preset, nextId(preset)), nextShapeStyle));
    },
    [addShape, nextId, nextShapeStyle],
  );

  const setAnswerSlotState = useCallback(
    (shapeIds: string[], enabled: boolean) => {
      const ids = new Set(shapeIds);
      const targets = document.shapes.filter((shape) => ids.has(shape.id) && isAnswerSlotShape(shape));
      if (!targets.length) return;
      const startOrder = nextAnswerOrder(document.shapes);
      updateShapes(
        targets.map((shape, index) =>
          enabled
            ? ({
                ...shape,
                interaction: shape.interaction ?? defaultInteractionForShape(shape, startOrder + index, answerBindingOptions),
                input_style: shape.input_style ?? defaultInputStyle(),
              } as EditorShape)
            : ({ ...shape, interaction: undefined, input_style: undefined } as EditorShape),
        ),
      );
    },
    [answerBindingOptions, document.shapes, updateShapes],
  );

  const markSelectedAsAnswerSlot = useCallback(() => {
    if (!selectedAnswerSlotShapeIds.length) {
      setMessage("Select a rectangle, circle, path, or text shape first.");
      return;
    }
    setAnswerSlotState(selectedAnswerSlotShapeIds, true);
    setMessage(`Marked ${selectedAnswerSlotShapeIds.length} shape(s) as AnswerSlot.`);
  }, [selectedAnswerSlotShapeIds, setAnswerSlotState]);

  const addDrawnShape = useCallback(
    (preset: ShapePreset, start: CanvasPoint, end: CanvasPoint, points?: CanvasPoint[]) => {
      const shape = applyStyleToNewShape(createShapeFromDrag(preset, nextId(preset), start, end, points), nextShapeStyle);
      if (preset === "point" && shape.type === "circle") {
        addShape({ ...shape, fill: shape.stroke, strokeWidth: 0 });
      } else addShape(shape);
    },
    [addShape, nextId, nextShapeStyle],
  );

  const addText = useCallback(() => {
    const text = "Text";
    const fontSize = FONT_SIZE_BY_SIZE[nextShapeStyle.size];
    const desiredWidth = autoTextWidth(text, fontSize);
    const box = fitInsertBox(desiredWidth, fittedTextHeight(text, fontSize, desiredWidth), 24, 24);
    addShape(
      applyStyleToNewShape(
        {
          id: nextId("text"),
          type: "text",
          x: box.x,
          y: box.y,
          text,
          fontSize,
          fontFamily: KONVA_PREVIEW_FONT_FAMILY,
          fill: "#111827",
          width: box.width,
          height: box.height,
          lineHeight: 1.25,
          sourceKind: "text",
        },
        nextShapeStyle,
      ),
    );
  }, [addShape, fitInsertBox, nextId, nextShapeStyle]);

  const addMathShape = useCallback(
    (latex: string, width?: number, height?: number) => {
      const fontSize = FONT_SIZE_BY_SIZE[nextShapeStyle.size];
      const fracSize = fractionMathSize(latex, fontSize);
      const targetWidth = width ?? (fracSize ? fracSize.width : 260);
      const targetHeight = height ?? (fracSize ? fracSize.height : 72);
      const box = fitInsertBox(targetWidth, targetHeight, 48, 32);
      addShape(
        applyStyleToNewShape(
          {
            id: nextId("math"),
            type: "math",
            x: box.x,
            y: box.y,
            latex,
            width: box.width,
            height: box.height,
            fontSize,
          },
          nextShapeStyle,
        ),
      );
    },
    [addShape, fitInsertBox, nextId, nextShapeStyle],
  );

  const addMath = useCallback(() => {
    const latex = window.prompt("LaTeX", "x + 1 = 5");
    if (latex === null) return;
    addMathShape(latex || "x + 1 = 5");
  }, [addMathShape]);

  const addProperFraction = useCallback(() => {
    addMathShape("\\frac{1}{2}");
  }, [addMathShape]);

  const addMixedFraction = useCallback(() => {
    addMathShape("1\\frac{1}{2}");
  }, [addMathShape]);

  const handleInsertVerticalArithmetic = useCallback(
    (config: VerticalArithmeticConfig, syncAnswers: boolean) => {
      const existingInputs = document.shapes.filter(
        (shape) => shape.interaction?.include_in_submission !== false && shape.interaction?.role === "answer",
      );
      const startOrder = existingInputs.length;
      const estimatedCols = Math.max(config.topNumber.length, config.bottomNumber.length) + 1;
      const box = fitInsertBox(
        estimatedCols * 38,
        config.mode === "horizontal" ? 56 : 180,
        120,
        120,
      );
      const baseId = nextId("vertical_arith");
      const result = buildVerticalArithmeticShapes(config, baseId, Math.round(box.x), Math.round(box.y), startOrder);
      if (!result) return;
      addShapes(result.shapes);
      if (syncAnswers && result.answers.length > 0) {
        const nextAnswers = [...activeReview.answers];
        result.answers.forEach((entry, idx) => {
          nextAnswers[startOrder + idx] = entry;
        });
        setDraftReview({
          ...activeReview,
          mode: "canvas_slots",
          show_canvas: true,
          status: "pending",
          answers: nextAnswers,
        });
      }
      setVerticalArithModalOpen(false);
      setMessage(
        `세로셈(${config.topNumber} ${config.operator === "-" ? "−" : "+"} ${config.bottomNumber} = ${result.resultNumber})을 고정 격자로 삽입했습니다.`,
      );
    },
    [activeReview, addShapes, document.shapes, fitInsertBox, nextId],
  );

  const handleInsertVerticalArithmeticToPanel = useCallback(
    (config: VerticalArithmeticConfig, syncAnswers: boolean) => {
      const hasRealAnswers =
        activeReview.mode === "panel_input" &&
        activeReview.answers.some((a) => a.value.trim().length > 0);
      const baseAnswers = hasRealAnswers ? [...activeReview.answers] : [];
      const startFieldIndex = baseAnswers.length;
      const result = buildVerticalArithmeticPanelBlock(config, startFieldIndex);
      if (!result) return;

      const nextBlocks = [...(activeReview.panel_blocks ?? []), result.block];
      const nextAnswers =
        syncAnswers && result.answers.length > 0
          ? [...baseAnswers, ...result.answers]
          : activeReview.answers;

      setDraftReview({
        ...activeReview,
        mode: result.answers.length > 0 ? "panel_input" : activeReview.mode,
        panel_blocks: nextBlocks,
        answers: nextAnswers,
        status: "pending",
      });
      setSaveStatus("unsaved");
      setCenterStageMode("answer");
      setActiveSidePanel("answers");
      setVerticalArithModalOpen(false);
      setMessage(
        `덧셈·뺄셈 교구(${config.topNumber} ${config.operator === "-" ? "−" : "+"} ${config.bottomNumber} = ${result.resultNumber})를 정답 영역(앱 레이아웃)에 삽입했습니다.`,
      );
    },
    [activeReview],
  );

  const handleInsertMultiplication = useCallback(
    (config: MultiplicationConfig, syncAnswers: boolean) => {
      const existingInputs = document.shapes.filter(
        (shape) => shape.interaction?.include_in_submission !== false && shape.interaction?.role === "answer",
      );
      const startOrder = existingInputs.length;
      const box = fitInsertBox(200, config.mode === "horizontal" ? 56 : 220, 100, 100);
      const result = buildMultiplicationShapes(
        config,
        { x: Math.round(box.x), y: Math.round(box.y) },
        nextId,
      );
      if (!result.shapes.length) return;
      addShapes(result.shapes);
      if (syncAnswers && result.answers.length > 0) {
        const nextAnswers = [...activeReview.answers];
        result.answers.forEach((entry, idx) => {
          nextAnswers[startOrder + idx] = entry;
        });
        setDraftReview({
          ...activeReview,
          mode: "canvas_slots",
          show_canvas: true,
          status: "pending",
          answers: nextAnswers,
        });
      }
      setMultiplicationModalOpen(false);
      setMessage(
        `곱셈 교구(${config.topNumber} × ${config.bottomNumber} = ${result.resultNumber})를 캔버스에 삽입했습니다.`,
      );
    },
    [activeReview, addShapes, document.shapes, fitInsertBox, nextId],
  );

  const handleInsertDivision = useCallback(
    (config: DivisionConfig, syncAnswers: boolean) => {
      const existingInputs = document.shapes.filter(
        (shape) => shape.interaction?.include_in_submission !== false && shape.interaction?.role === "answer",
      );
      const startOrder = existingInputs.length;
      const box = fitInsertBox(200, config.mode === "long_division" ? 200 : 56, 100, 100);
      const result = buildDivisionShapes(
        config,
        { x: Math.round(box.x), y: Math.round(box.y) },
        nextId,
      );
      if (!result.shapes.length) return;
      addShapes(result.shapes);
      if (syncAnswers && result.answers.length > 0) {
        const nextAnswers = [...activeReview.answers];
        result.answers.forEach((entry, idx) => {
          nextAnswers[startOrder + idx] = entry;
        });
        setDraftReview({
          ...activeReview,
          mode: "canvas_slots",
          show_canvas: true,
          status: "pending",
          answers: nextAnswers,
        });
      }
      setDivisionModalOpen(false);
      setMessage(
        `나눗셈 교구(${config.dividend} ÷ ${config.divisor}, 몫 ${result.quotient}${result.remainder > 0 ? ` · 나머지 ${result.remainder}` : ""})를 캔버스에 삽입했습니다.`,
      );
    },
    [activeReview, addShapes, document.shapes, fitInsertBox, nextId],
  );

  const handleInsertNumberCards = useCallback(
    (config: NumberCardsConfig) => {
      const estW = config.cards.length * config.cardWidth + Math.max(0, config.cards.length - 1) * config.gap;
      const box = fitInsertBox(Math.min(620, estW), config.cardHeight + 6, 80, 100);
      const result = buildNumberCardShapes(
        config,
        { x: Math.round(box.x), y: Math.round(box.y) },
        nextId,
      );
      if (!result.shapes.length) return;
      addShapes(result.shapes);
      setNumberCardsModalOpen(false);
      setMessage(`수 카드 ${config.cards.length}장(${config.cards.join(", ")})을 캔버스에 삽입했습니다.`);
    },
    [addShapes, fitInsertBox, nextId],
  );

  const addImage = useCallback(() => {
    imageFileInputRef.current?.click();
  }, []);

  const importLocalImage = useCallback(
    async (file: File) => {
      if (!file.type.startsWith("image/")) {
        setMessage(`Unsupported image file: ${file.name}`);
        return;
      }

      try {
        const src = await readFileAsDataUrl(file);
        const size = await loadImageSize(src);
        const maxBox = fitInsertBox(360, 260, 24, 24);
        const fit = fitImageSize(size.width, size.height, maxBox.width, maxBox.height);
        const box = fitInsertBox(fit.width, fit.height, 24, 24);
        addShape({
          id: nextId("image"),
          type: "image",
          x: box.x,
          y: box.y,
          src,
          width: fit.width,
          height: fit.height,
          preserveAspectRatio: "xMidYMid meet",
        });
        setMessage(`Inserted local image: ${file.name}`);
      } catch (error) {
        setMessage(`Could not insert image ${file.name}: ${String(error)}`);
      }
    },
    [addShape, fitInsertBox, nextId],
  );

  const handleInsertAvatar = useCallback(
    (payload: AvatarInsertPayload) => {
      const isIllus = isIllustrationUri(payload.uri);
      const target = isIllus ? undefined : avatarReplacementTargets.find((item) => item.id === avatarTargetId);
      const box = target
        ? selectionBounds(target.shapes)
        : fitInsertBox(payload.defaultWidth, payload.defaultHeight, 24, 24);
      const targetWidth = box.width;
      const targetHeight = box.height;
      const avatarId =
        target && target.shapes.length === 1 && target.shapes[0].type === "image"
          ? target.shapes[0].id
          : nextId(isIllus ? "illus" : "avatar");

      const newShapes: EditorShape[] = [
        {
          id: avatarId,
          type: "image",
          x: box.x,
          y: box.y,
          src: payload.uri,
          width: targetWidth,
          height: targetHeight,
          preserveAspectRatio: "xMidYMid meet",
          sourceRegionId: target?.shapes[0].sourceRegionId,
        },
      ];

      if (!isIllus && payload.hasSpeechBubble && payload.speechText) {
        const text = payload.speechText;
        const fontSize = 15;
        const bubbleWidth = Math.max(130, autoTextWidth(text, fontSize) + 36);
        const bubbleHeight = 58;

        let bubbleX = box.x + targetWidth + 10;
        let bubbleY = box.y + 10;
        if (payload.bubblePosition === "top-left") {
          bubbleX = Math.max(20, box.x - bubbleWidth - 10);
          bubbleY = Math.max(20, box.y - 15);
        } else if (payload.bubblePosition === "top-right") {
          bubbleX = box.x + targetWidth - 10;
          bubbleY = Math.max(20, box.y - 25);
        }

        const calloutId = nextId("bubble");
        const textId = nextId("text");

        newShapes.push({
          id: calloutId,
          type: "path",
          shapePreset: "calloutRound",
          x: bubbleX,
          y: bubbleY,
          width: bubbleWidth,
          height: bubbleHeight,
          fill: "#ffffff",
          stroke: "#1e293b",
          strokeWidth: 2,
          d: pathForShapePreset("calloutRound"),
        });

        newShapes.push({
          id: textId,
          type: "text",
          x: bubbleX + 10,
          y: bubbleY + 10,
          width: bubbleWidth - 20,
          height: bubbleHeight - 20,
          text,
          fontSize,
          fontFamily: KONVA_PREVIEW_FONT_FAMILY,
          fill: "#1e293b",
          align: "center",
          lineHeight: 1.25,
          sourceKind: "text",
        });
      }

      setDocument((prev) => ({
        ...prev,
        shapes: replaceAvatarShapes(prev.shapes, target, newShapes),
      }));
      setSelectedShapeIds([avatarId]);
      setMessage(
        isIllus
          ? `라인아트 소품(${payload.label})을 캔버스에 삽입했습니다. (${payload.uri})`
          : target
            ? `기존 캐릭터를 Open Peeps 캐릭터로 교체했습니다.`
            : `Open Peeps 캐릭터를 캔버스에 삽입했습니다. (${payload.uri})`,
      );
    },
    [fitInsertBox, nextId, avatarReplacementTargets, avatarTargetId],
  );

  const handleInsertIcon = useCallback(
    (iconConfig: MathIconConfig, iconUri?: string) => {
      const canonicalSrc = iconUri && isIconUri(iconUri) ? iconUri : encodeIconUri(iconConfig);
      if (editingIconId) {
        setDocument((prev) => ({
          ...prev,
          shapes: prev.shapes.map((shape) =>
            shape.id === editingIconId && shape.type === "image"
              ? { ...shape, src: canonicalSrc }
              : shape,
          ),
        }));
        setSelectedShapeIds([editingIconId]);
        setMessage(`아이콘(${iconConfig.name})을 수정했습니다. (IconSlot으로 저장)`);
        return;
      }
      const box = fitInsertBox(120, iconConfig.label ? 132 : 120, 24, 24);
      const iconId = nextId("icon");
      const newShape: EditorShape = {
        id: iconId,
        type: "image",
        x: box.x,
        y: box.y,
        src: canonicalSrc,
        width: box.width,
        height: box.height,
        preserveAspectRatio: "xMidYMid meet",
      };
      addShape(newShape);
      setMessage(`수학 아이콘(${iconConfig.name})을 캔버스에 삽입했습니다. (IconSlot으로 저장)`);
    },
    [addShape, editingIconId, fitInsertBox, nextId],
  );

  const addTable = useCallback(() => {
    const rows = promptInteger(ui("행 수 (Rows)"), 3, 1, 20);
    if (rows === null) return;
    const cols = promptInteger(ui("열 수 (Columns)"), 3, 1, 20);
    if (cols === null) return;

    const desiredCellWidth = 100;
    const desiredCellHeight = 48;
    const box = fitInsertBox(cols * desiredCellWidth, rows * desiredCellHeight, cols * 28, rows * 24);
    const existingIds = new Set(document.shapes.map((shape) => shape.id));
    let tableId = "slot.table";
    let suffix = 1;
    while (existingIds.has(tableId)) {
      tableId = `slot.table_${suffix}`;
      suffix += 1;
    }
    const tableShape = createDefaultTableShape(tableId, box.x, box.y, rows, cols, box.width, box.height);
    addShape(tableShape);
    setActiveTableCell({ shapeId: tableId, row: 1, col: 1 });
    setMessage(`${rows}×${cols} 표를 추가했습니다. 모서리·경계선 드래그로 크기를 조절하고 셀을 더블클릭해 입력하세요.`);
  }, [addShape, document.shapes, fitInsertBox]);

  const addGraphPaper = useCallback(() => {
    const rows = promptInteger("Rows", 8, 1, 40);
    if (rows === null) return;
    const cols = promptInteger("Columns", 10, 1, 40);
    if (cols === null) return;

    const box = fitInsertBox(cols * 25, rows * 25, cols * 4, rows * 4);
    const cellSize = Math.min(box.width / cols, box.height / rows);
    const width = cols * cellSize;
    const height = rows * cellSize;
    const x = box.x;
    const y = box.y;
    const stroke = ONS_MATH_TOKENS.light.palette.blue.stroke;
    const strokeWidth = 1;
    const base = nextId("graphpaper");
    const shapes: EditorShape[] = [];

    for (let col = 0; col <= cols; col += 1) {
      shapes.push({
        id: `${base}_v${col}`,
        type: "line",
        x: x + col * cellSize,
        y,
        points: [0, 0, 0, height],
        stroke,
        strokeWidth,
      });
    }

    for (let row = 0; row <= rows; row += 1) {
      shapes.push({
        id: `${base}_h${row}`,
        type: "line",
        x,
        y: y + row * cellSize,
        points: [0, 0, width, 0],
        stroke,
        strokeWidth,
      });
    }

    addShapes(shapes);
  }, [addShapes, fitInsertBox, nextId]);

  const addNumberLine = useCallback(() => {
    const maxWhole = promptInteger(ui("수직선 끝 자연수 (예: 2)"), 2, 1, 10);
    if (maxWhole === null) return;
    const subdivisions = promptInteger(ui("자연수 1칸 등분 수 (예: 7)"), 7, 1, 20);
    if (subdivisions === null) return;
    const totalTicks = maxWhole * subdivisions;
    const highlightTicks = promptInteger(`색칠할 눈금 수 (0 ~ ${totalTicks})`, Math.min(totalTicks, subdivisions + 2), 0, totalTicks);
    if (highlightTicks === null) return;

    const targetWidth = Math.min(560, Math.max(320, totalTicks * 32));
    const box = fitInsertBox(targetWidth, 84, 200, 64);
    const axisY = Math.round(box.y + 30);
    const step = box.width / totalTicks;
    const base = nextId("numberline");
    const shapes: EditorShape[] = [];

    shapes.push({
      id: `${base}_axis`,
      type: "line",
      x: box.x,
      y: axisY,
      points: [0, 0, box.width, 0],
      stroke: ONS_MATH_TOKENS.light.numberLine.axis,
      strokeWidth: 2,
    });

    if (highlightTicks > 0) {
      shapes.push({
        id: `${base}_highlight`,
        type: "line",
        x: box.x,
        y: axisY,
        points: [0, 0, highlightTicks * step, 0],
        stroke: ONS_MATH_TOKENS.light.numberLine.highlight,
        strokeWidth: 5,
      });
    }

    for (let i = 0; i <= totalTicks; i += 1) {
      const isMajor = i % subdivisions === 0;
      const halfTick = isMajor ? 10 : 6;
      const tickX = Math.round((box.x + i * step) * 100) / 100;
      shapes.push({
        id: `${base}_tick_${i}`,
        type: "line",
        x: tickX,
        y: axisY - halfTick,
        points: [0, 0, 0, halfTick * 2],
        stroke: isMajor ? ONS_MATH_TOKENS.light.numberLine.majorTick : ONS_MATH_TOKENS.light.numberLine.minorTick,
        strokeWidth: isMajor ? 2 : 1.4,
      });
      if (isMajor) {
        const wholeNum = Math.round(i / subdivisions);
        shapes.push({
          id: `${base}_label_${wholeNum}`,
          type: "text",
          x: tickX - 18,
          y: axisY + 14,
          width: 36,
          height: 28,
          text: String(wholeNum),
          fontSize: 22,
          fontFamily: KONVA_PREVIEW_FONT_FAMILY,
          fill: ONS_MATH_TOKENS.light.ink,
          align: "center",
          valign: "middle",
          sourceKind: "text_box",
          semanticRole: "canvas",
          semanticRoleSource: "explicit",
        });
      }
    }

    addShapes(shapes);
  }, [addShapes, fitInsertBox, nextId]);

  const addFractionBar = useCallback(() => {
    const parts = promptInteger(ui("등분 수 (분모, 예: 4)"), 4, 2, 20);
    if (parts === null) return;
    const shaded = promptInteger(`색칠 칸 수 (0 ~ ${parts})`, Math.min(parts, 1), 0, parts);
    if (shaded === null) return;

    const targetWidth = Math.min(480, Math.max(160, parts * 44));
    const box = fitInsertBox(targetWidth, 44, 120, 32);
    const cellW = box.width / parts;
    const base = nextId("fracbar");
    const shapes: EditorShape[] = [];

    for (let i = 0; i < parts; i += 1) {
      shapes.push({
        id: `${base}_cell_${i + 1}`,
        type: "rect",
        x: Math.round((box.x + i * cellW) * 100) / 100,
        y: box.y,
        width: Math.round(cellW * 100) / 100,
        height: box.height,
        fill: i < shaded ? ONS_MATH_TOKENS.light.fractionBar.fill : ONS_MATH_TOKENS.light.fractionBar.empty,
        stroke: ONS_MATH_TOKENS.light.fractionBar.stroke,
        strokeWidth: 1.5,
      });
    }

    addShapes(shapes);
  }, [addShapes, fitInsertBox, nextId]);

  const addBaseTenModel = useCallback(
    (kind: BaseTenBlockKind) => {
      addShape(createBaseTenBlockShape(kind, nextId(`base_ten_${kind}`), fitInsertBox));
    },
    [addShape, fitInsertBox, nextId],
  );

  const addInteractiveWidget = useCallback(
    (kind: InteractiveWidgetKind) => {
      const defaultBox = fitInsertBox(440, 280, 72, 96);
      const answerBlank = document.shapes.find((s) => s.id === "slot.answer" || s.id === "slot.answer.blank");
      const workArea = document.shapes.find((s) => s.id === "slot.work_area" || s.id === "slot.work_area.text");
      const hasOtherVisuals = document.shapes.some(
        (s) =>
          s.id !== "slot.question" &&
          s.id !== "slot.question.text" &&
          s.id !== "slot.instruction" &&
          s.id !== "slot.instruction.text" &&
          s.id !== "slot.work_area" &&
          s.id !== "slot.work_area.text" &&
          s.id !== "slot.answer" &&
          s.id !== "slot.answer.blank",
      );
      const box =
        !hasOtherVisuals && (answerBlank || workArea)
          ? {
              ...defaultBox,
              x: answerBlank ? answerBlank.x : workArea ? workArea.x : defaultBox.x,
              y: workArea ? workArea.y : defaultBox.y,
            }
          : defaultBox;
      const shape: InteractiveWidgetShape = {
        id: nextId(`widget_${kind}`),
        type: "interactiveWidget",
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        widget: createDefaultWidgetSpec(kind, box.width, box.height),
        visible: true,
      };
      addShape(shape);
    },
    [addShape, document.shapes, fitInsertBox, nextId],
  );

  const deleteShapesByIds = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const toRemove = new Set(ids);
    setSaveStatus("unsaved");
    setDocument((current) => {
      const nextShapes = current.shapes.filter((shape) => !toRemove.has(shape.id));
      const validIds = new Set(nextShapes.map((s) => s.id));
      return { ...current, shapes: nextShapes, editorGroups: pruneDeletedFromGroups(current.editorGroups ?? {}, validIds) };
    });
    setSelectedShapeIds((prev) => prev.filter((id) => !toRemove.has(id)));
  }, []);

  const deleteSelected = useCallback(() => {
    deleteShapesByIds(selectedShapeIds);
  }, [deleteShapesByIds, selectedShapeIds]);

  const deleteShapeById = useCallback((shapeId: string) => {
    deleteShapesByIds([shapeId]);
  }, [deleteShapesByIds]);

  const handleAlignShapes = useCallback(
    (mode: AlignMode) => {
      const updated = alignShapes(document.shapes, selectedShapeIds, mode, document.canvas);
      if (updated.length) updateShapes(updated);
    },
    [document.canvas, document.shapes, selectedShapeIds, updateShapes],
  );

  const handleDistributeShapes = useCallback(
    (mode: DistributeMode) => {
      const updated = distributeShapes(document.shapes, selectedShapeIds, mode);
      if (updated.length) updateShapes(updated);
    },
    [document.shapes, selectedShapeIds, updateShapes],
  );

  const handleReorderLayer = useCallback(
    (action: LayerOrderAction) => {
      if (!selectedShapeIds.length) return;
      setSaveStatus("unsaved");
      setDocument((current) => ({
        ...current,
        shapes: reorderShapes(current.shapes, selectedShapeIds, action),
      }));
    },
    [selectedShapeIds],
  );

  const handleGroupSelected = useCallback(() => {
    if (selectedShapeIds.length < 2) return;
    const result = groupShapeIds(editorGroups, selectedShapeIds);
    if (result.groupId) {
      setDocument(current => ({ ...current, editorGroups: result.groups }));
      setSaveStatus("unsaved");
      setMessage(`${selectedShapeIds.length}개 요소를 그룹으로 묶었습니다.`);
    }
  }, [editorGroups, selectedShapeIds]);

  const handleUngroupSelected = useCallback(() => {
    if (!hasGroupedSelection(editorGroups, selectedShapeIds)) return;
    setDocument(current => ({ ...current, editorGroups: ungroupShapeIds(editorGroups, selectedShapeIds) }));
    setSaveStatus("unsaved");
    setMessage(ui("그룹을 해제했습니다."));
  }, [editorGroups, selectedShapeIds]);

  const handleToggleLockSelected = useCallback(() => {
    if (!selectedShapeIds.length) return;
    const selected = new Set(selectedShapeIds);
    const targets = document.shapes.filter((s) => selected.has(s.id));
    if (!targets.length) return;
    const allLocked = targets.every((s) => Boolean(s.locked));
    updateShapes(targets.map((s) => ({ ...s, locked: !allLocked } as EditorShape)));
  }, [document.shapes, selectedShapeIds, updateShapes]);

  const handleSelectAll = useCallback(() => {
    setSelectedShapeIds(document.shapes.filter((s) => s.visible !== false).map((s) => s.id));
  }, [document.shapes]);

  const handleStartDrawPreset = useCallback(
    (preset: ShapePreset) => {
      setToolMode("select");
      setDrawingPreset((cur) => (cur === preset ? null : preset));
    },
    [],
  );

  const handleToggleStylePanel = useCallback(() => {
    setStylePanelCollapsed((cur) => {
      const next = !cur;
      try {
        window.localStorage.setItem("onswim.stylePanel.collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const selectionCaps = useMemo(() => mergeStyleCapabilities(selectedShapes), [selectedShapes]);
  const hasEditableSelectionStyle =
    selectedShapes.length > 0 &&
    (selectionCaps.color || selectionCaps.fill || selectionCaps.dash || selectionCaps.size || selectionCaps.opacity);
  const stylePanelState = useMemo(
    () => (hasEditableSelectionStyle ? readSelectionStyle(selectedShapes) : nextShapeStyle),
    [hasEditableSelectionStyle, nextShapeStyle, selectedShapes],
  );
  const stylePanelCaps = hasEditableSelectionStyle
    ? selectionCaps
    : { color: true, fill: true, dash: true, size: true, opacity: true };
  const stylePanelTargetLabel = hasEditableSelectionStyle
    ? `선택한 요소 ${selectedShapes.length}개`
    : drawingPreset ? `다음 ${shapePresetLabel(drawingPreset)} 스타일` : ui("다음 도형 스타일");

  const handleStylePanelChange = useCallback(
    (patch: Partial<ShapeStyleState>) => {
      if (!hasEditableSelectionStyle) {
        setNextShapeStyle(cur => ({ ...cur, ...patch }));
        return;
      }
      const updated = selectedShapes.map((shape) => applyStylePatch(shape, patch));
      updateShapes(updated);
    },
    [hasEditableSelectionStyle, selectedShapes, updateShapes],
  );

  const copySelected = useCallback(() => {
    const selected = new Set(selectedShapeIds);
    const shapes = document.shapes.filter(shape => selected.has(shape.id)).map(cloneShape);
    const groups = Object.fromEntries(
      Object.entries(editorGroups).filter(([, ids]) => ids.every(id => selected.has(id))),
    );
    clipboardRef.current = { shapes, groups };
    if (shapes.length) setMessage(`Copied ${shapes.length} shape(s).`);
  }, [document.shapes, editorGroups, selectedShapeIds]);

  const pasteClipboard = useCallback(() => {
    const { shapes, groups } = clipboardRef.current;
    if (!shapes.length) return;
    const stamp = crypto.randomUUID();
    const ids = new Map(shapes.map((shape, index) => [shape.id, `${idPrefix}_paste_${stamp}_${index}`]));
    const pasted = shapes.map(shape => ({
      ...cloneShape(shape),
      id: ids.get(shape.id)!,
      x: shape.x + 24,
      y: shape.y + 24,
    }));
    const pastedGroups = Object.fromEntries(
      Object.values(groups).map((members, index) => [
        `editor.copy_${stamp}_${index}`, members.map(id => ids.get(id)!),
      ]),
    );
    setSaveStatus("unsaved");
    setDocument(current => ({
      ...current,
      shapes: [...current.shapes, ...pasted],
      editorGroups: { ...current.editorGroups, ...pastedGroups },
    }));
    setSelectedShapeIds(pasted.map(shape => shape.id));
    clipboardRef.current = { shapes: pasted, groups: pastedGroups };
    setMessage(`Pasted ${pasted.length} shape(s).`);
  }, [idPrefix]);

  const duplicateSelected = useCallback(() => {
    if (!selectedShapeIds.length) return;
    copySelected();
    pasteClipboard();
  }, [copySelected, pasteClipboard, selectedShapeIds]);

  useEffect(() => {
    if (skipHistoryRef.current) {
      skipHistoryRef.current = false;
      prevDocumentRef.current = document;
      return;
    }
    const prev = prevDocumentRef.current;
    if (prev !== document && prev.id === document.id) {
      setUndoStack((stack) => [...stack.slice(-49), prev]);
      setRedoStack([]);
    }
    prevDocumentRef.current = document;
  }, [document]);

  const sortedRevisionsAsc = useMemo(
    () => [...bankRevisions].sort((a, b) => a.revision - b.revision),
    [bankRevisions],
  );
  const currentRevIndex = useMemo(
    () => (bankRevision != null ? sortedRevisionsAsc.findIndex((r) => r.revision === bankRevision) : -1),
    [bankRevision, sortedRevisionsAsc],
  );
  const prevSavedRevision = currentRevIndex > 0 ? sortedRevisionsAsc[currentRevIndex - 1].revision : null;
  const nextSavedRevision =
    currentRevIndex >= 0 && currentRevIndex < sortedRevisionsAsc.length - 1
      ? sortedRevisionsAsc[currentRevIndex + 1].revision
      : null;

  const checkoutRevision = useCallback(
    async (targetRevision: number) => {
      if (selectedProblemId === initialProblem.id) return;
      if (saveStatus === "saving" || saveStatus === "building") return;
      setSaveStatus("building");
      setMessage(`버전 v${targetRevision}(으)로 전환하는 중…`);
      try {
        const detail = await checkoutProblemRevision(selectedProblemId, targetRevision);
        problemLoadCacheRef.current.delete(selectedProblemId);
        setProblem(
          problemDetailToCanonicalProblem(detail),
          targetRevision === 1 ? ui("원본 버전(v1)으로 되돌렸습니다.") : `저장 버전 v${targetRevision}(으)로 전환했습니다.`,
          {
            semantic: detail.semantic,
            solvable: detail.solvable,
            layout: detail.layout,
            renderer: detail.renderer,
            canvas_presentation: detail.canvas_presentation,
          },
        );
        setBankRevision(detail.bank_revision ?? targetRevision);
        setBankRevisions(detail.bank_revisions ?? bankRevisions);
        setSaveStatus("built");
      } catch (error) {
        setSaveStatus("error");
        setMessage(`버전 전환 실패: ${String(error)}`);
      }
    },
    [bankRevisions, saveStatus, selectedProblemId, setProblem],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length > 0) {
      const previous = undoStack[undoStack.length - 1];
      setUndoStack((stack) => stack.slice(0, -1));
      setRedoStack((stack) => [...stack.slice(-49), document]);
      skipHistoryRef.current = true;
      prevDocumentRef.current = previous;
      setDocument(previous);
      setSaveStatus("unsaved");
      setMessage(ui("이전 편집 상태로 되돌렸습니다."));
      return;
    }
    if (prevSavedRevision != null) {
      if (saveStatus === "unsaved" || draftReview || draftTutorFlow) {
        setMessage(ui("저장하지 않은 변경이 있어 이전 저장 버전으로 되돌릴 수 없습니다. 먼저 저장하거나 상단 버전 선택을 이용해 주세요."));
        return;
      }
      if (window.confirm(`저장 버전 v${prevSavedRevision}(으)로 되돌릴까요?`)) {
        void checkoutRevision(prevSavedRevision);
      }
    }
  }, [checkoutRevision, document, draftReview, draftTutorFlow, prevSavedRevision, saveStatus, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length > 0) {
      const next = redoStack[redoStack.length - 1];
      setRedoStack((stack) => stack.slice(0, -1));
      setUndoStack((stack) => [...stack.slice(-49), document]);
      skipHistoryRef.current = true;
      prevDocumentRef.current = next;
      setDocument(next);
      setSaveStatus("unsaved");
      setMessage(ui("되돌린 편집을 다시 실행했습니다."));
      return;
    }
    if (nextSavedRevision != null) {
      if (saveStatus === "unsaved" || draftReview || draftTutorFlow) {
        setMessage(ui("저장하지 않은 변경이 있어 다음 저장 버전으로 전환할 수 없습니다. 먼저 저장하거나 상단 버전 선택을 이용해 주세요."));
        return;
      }
      if (window.confirm(`저장 버전 v${nextSavedRevision}(으)로 전환할까요?`)) {
        void checkoutRevision(nextSavedRevision);
      }
    }
  }, [checkoutRevision, document, draftReview, draftTutorFlow, nextSavedRevision, redoStack, saveStatus]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (studentPreviewOpen) return;
      if (isEditableTarget(event.target)) return;
      const key = event.key.toLowerCase();
      const commandKey = event.ctrlKey || event.metaKey;
      if (event.key === "Escape") {
        setDrawingPreset(null);
        setToolMode("select");
        return;
      }

      if (isArrowKey(event.key) && selectedShapeIds.length) {
        event.preventDefault();
        const distance = event.shiftKey ? 10 : 1;
        const delta = arrowKeyDelta(event.key, distance);
        const selected = new Set(selectedShapeIds);
        updateShapes(
          document.shapes
            .filter((shape) => selected.has(shape.id) && !shape.locked)
            .map((shape) => ({ ...shape, x: shape.x + delta.dx, y: shape.y + delta.dy }) as EditorShape),
        );
        return;
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        if (!selectedShapeIds.length) return;
        event.preventDefault();
        deleteSelected();
        return;
      }

      if (!commandKey && !event.altKey) {
        if (key === "v") {
          setDrawingPreset(null);
          setToolMode("select");
          return;
        }
        if (key === "h") {
          setDrawingPreset(null);
          setToolMode("pan");
          return;
        }
        if (key === "l") {
          handleStartDrawPreset("line");
          return;
        }
        if (key === "a") {
          handleStartDrawPreset("arrow");
          return;
        }
        if (key === "r") {
          handleStartDrawPreset("rect");
          return;
        }
        if (key === "o") {
          handleStartDrawPreset("circle");
          return;
        }
        if (key === "p") {
          handleStartDrawPreset("triangle");
          return;
        }
        if (key === "t") {
          event.preventDefault();
          addText();
          return;
        }
        if (key === "m") {
          event.preventDefault();
          addMath();
          return;
        }
      }

      if (!commandKey) return;
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
      } else if (key === "y" || (key === "z" && event.shiftKey)) {
        event.preventDefault();
        handleRedo();
      } else if (key === "a") {
        event.preventDefault();
        handleSelectAll();
      } else if (key === "g" && event.shiftKey) {
        event.preventDefault();
        handleUngroupSelected();
      } else if (key === "g") {
        event.preventDefault();
        handleGroupSelected();
      } else if (key === "l") {
        event.preventDefault();
        handleToggleLockSelected();
      } else if (
        (event.code === "BracketRight" || event.key === "]" || event.key === "}") &&
        event.shiftKey
      ) {
        event.preventDefault();
        handleReorderLayer("front");
      } else if (event.code === "BracketRight" || event.key === "]") {
        event.preventDefault();
        handleReorderLayer("forward");
      } else if (
        (event.code === "BracketLeft" || event.key === "[" || event.key === "{") &&
        event.shiftKey
      ) {
        event.preventDefault();
        handleReorderLayer("back");
      } else if (event.code === "BracketLeft" || event.key === "[") {
        event.preventDefault();
        handleReorderLayer("backward");
      } else if (key === "c") {
        event.preventDefault();
        copySelected();
      } else if (key === "v") {
        event.preventDefault();
        pasteClipboard();
      } else if (key === "d") {
        event.preventDefault();
        duplicateSelected();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    addMath,
    addText,
    copySelected,
    deleteSelected,
    document.shapes,
    duplicateSelected,
    handleGroupSelected,
    handleRedo,
    handleReorderLayer,
    handleSelectAll,
    handleStartDrawPreset,
    handleToggleLockSelected,
    handleUndo,
    handleUngroupSelected,
    pasteClipboard,
    selectedShapeIds,
    studentPreviewOpen,
    updateShapes,
  ]);

  const refreshJson = useCallback(() => {
    setDocument((current) => ({ ...current }));
    setMessage("Shape JSON refreshed.");
  }, []);

  const importDocument = useCallback((nextDocument: EditorShapeDocument) => {
    if (!Array.isArray(nextDocument.shapes) || !nextDocument.canvas) return;
    setSaveStatus("unsaved");
    setDocument(restoreGroups(nextDocument));
    setSelectedProblemId(nextDocument.id);
    groupsOwnerProblemIdRef.current = nextDocument.id;
    setSelectedShapeIds([]);
    setMessage("Imported shape JSON.");
  }, []);

  const saveJson = useCallback(async (reviewOverride?: AnswerReviewSettings) => {
    if (saveJsonInFlightRef.current) return false;
    setBuildFailed(false);
    const sentDocument = document;
    const nextProblem = editorDocumentToProblemJson(sentDocument, baseProblemJson);
    if (selectedProblemId === initialProblem.id) {
      setMessage("Sample problem is local only. Open a real problem before saving to DSL.");
      setSaveStatus("error");
      return false;
    }

    const patches = problemJsonToLayoutPatches(baseProblemJson, nextProblem);
    const reviewToSave = reviewOverride ?? draftReview;
    if (!patches.length && !draftTutorFlow && !reviewToSave) {
      setMessage(`No DSL changes to save for ${selectedProblemId}.`);
      setSaveStatus("saved");
      return true;
    }

    saveJsonInFlightRef.current = true;
    setSaveStatus("saving");
    setMessage(`Saving ${selectedProblemId}...`);
    try {
      const savedParts: string[] = [];
      let latestRevision: number | undefined;
      let latestRevisions: ProblemRevisionSummary[] | undefined;
      const recordRevisionMeta = (resp: unknown) => {
        const meta = resp as Partial<ProblemDetailResponse> | null | undefined;
        if (typeof meta?.bank_revision === "number") latestRevision = meta.bank_revision;
        if (Array.isArray(meta?.bank_revisions)) latestRevisions = meta.bank_revisions;
      };
      // Save layout first so answer propagation can resolve newly edited slot
      // identities and translated source text from the effective layout.
      if (patches.length) {
        const response = await applyLayoutPatches(selectedProblemId, patches, { format: false, fast: true });
        problemLoadCacheRef.current.delete(selectedProblemId);
        recordRevisionMeta(response);
        setBaseProblemJson(nextProblem);
        savedParts.push(`${response.applied.length} layout patch(es)`);
      }
      if (reviewToSave) {
        const response = await saveAnswerReview(selectedProblemId, reviewToSave);
        problemLoadCacheRef.current.delete(selectedProblemId);
        recordRevisionMeta(response);
        savedParts.push(ui("정답 검수"));
        const synced = response.sync_results?.filter((result) => result.status === "success").length ?? 0;
        const failed = response.sync_results?.filter((result) => result.status !== "success").length ?? 0;
        if (synced) savedParts.push(`번역 ${synced}개 정답`);
        if (failed) savedParts.push(`번역 ${failed}개 확인 필요`);
      }
      if (draftTutorFlow) {
        const response = await saveTutorFlow(selectedProblemId, draftTutorFlow, { format: false, build: false });
        problemLoadCacheRef.current.delete(selectedProblemId);
        recordRevisionMeta(response);
        setDraftTutorFlow(response.tutor_flow);
        savedParts.push("tutor flow");
      }
      if (typeof latestRevision === "number") setBankRevision(latestRevision);
      if (latestRevisions) setBankRevisions(latestRevisions);
      setSaveStatus(prevDocumentRef.current === sentDocument ? "saved" : "unsaved");
      setMessage(`Saved ${savedParts.join(" and ")} for ${selectedProblemId}. Build to refresh artifacts.`);
      return true;
    } catch (error) {
      setSaveStatus("error");
      setMessage(`Could not save ${selectedProblemId}: ${String(error)}`);
      return false;
    } finally {
      saveJsonInFlightRef.current = false;
    }
  }, [baseProblemJson, document, draftTutorFlow, draftReview, selectedProblemId]);

  const saveCurrentTutorFlow = useCallback(
    async (tutorFlow: TutorRendererStep[]) => {
      saveRetry.current = null;
      setBuildFailed(false);
      if (selectedProblemId === initialProblem.id) {
        setMessage(ui("실제 문제를 열어 힌트를 저장해 주세요."));
        setSaveStatus("error");
        throw new Error(ui("실제 문제를 열어 힌트를 저장해 주세요."));
      }

      setSaveStatus("saving");
      setMessage(ui("힌트를 저장하고 학생용 데이터를 빌드합니다…"));
      try {
        const nextProblem = editorDocumentToProblemJson(document, baseProblemJson);
        const patches = problemJsonToLayoutPatches(baseProblemJson, nextProblem);
        if (patches.length) {
          await applyLayoutPatches(selectedProblemId, patches, { format: false, fast: true });
          setBaseProblemJson(nextProblem);
        }
        const response = await saveTutorFlow(selectedProblemId, tutorFlow, { format: false, build: true });
        problemLoadCacheRef.current.delete(selectedProblemId);
        if (!response.built) {
          setBuildFailed(true);
          throw new Error(ui("힌트는 저장됐지만 빌드에 실패했습니다."));
        }
        setPreviewArtifacts((current) => ({
          semantic: response.artifacts.semantic ?? current.semantic,
          solvable: response.artifacts.solvable ?? current.solvable,
          layout: response.artifacts.layout ?? current.layout,
          renderer: response.artifacts.renderer ?? current.renderer,
        }));
        setDraftTutorFlow(response.tutor_flow);
        setActiveTutorFrameIndex(0);
        setSaveStatus("saved");
        setMessage(ui("힌트 저장과 빌드를 완료했습니다."));
      } catch (error) {
        setSaveStatus("error");
        setMessage(`Could not save tutor flow for ${selectedProblemId}: ${String(error)}`);
        throw error;
      }
    },
    [selectedProblemId, document, baseProblemJson],
  );

  const patchTutorOverlay = useCallback(
    (overlayIndex: number, patch: Partial<TutorRendererOverlay>, nextMessage?: string) => {
      if (!activeTutorStepId) return;
      const nextFlow = effectiveTutorFlow.map((step) => {
        if (step.step_id !== activeTutorStepId) return step;
        const frames = (step.frames?.length ? step.frames : [{ id: `${step.step_id}.frame.1`, overlays: step.overlays ?? [] }]).map(
          (frame, frameIndex) => {
            if (frameIndex !== activeTutorFrameIndex) return frame;
            return {
              ...frame,
              overlays: frame.overlays.map((overlay, index) => (index === overlayIndex ? { ...overlay, ...patch } : overlay)),
            };
          },
        );
        return { ...step, frames };
      });
      setSaveStatus("unsaved");
      setDraftTutorFlow(nextFlow);
      setActiveTutorOverlayIndex(overlayIndex);
      if (nextMessage) setMessage(nextMessage);
    },
    [activeTutorFrameIndex, activeTutorStepId, effectiveTutorFlow],
  );

  const moveActiveTutorOverlay = useCallback(
    (overlayIndex: number, x: number, y: number) => {
      patchTutorOverlay(overlayIndex, { x, y }, `Moved tutor overlay ${overlayIndex + 1}. Save to persist it.`);
    },
    [patchTutorOverlay],
  );

  const changeActiveTutorOverlay = useCallback(
    (overlayIndex: number, patch: Partial<TutorRendererOverlay>) => {
      patchTutorOverlay(overlayIndex, patch);
    },
    [patchTutorOverlay],
  );

  const buildSavedProblem = useCallback(async () => {
    if (selectedProblemId === initialProblem.id) {
      setMessage("Sample problem is local only. Open a real problem before building.");
      setSaveStatus("error");
      return false;
    }

    setSaveStatus("building");
    setMessage(`Building ${selectedProblemId}...`);
    try {
      const response = await buildProblem(selectedProblemId);
      problemLoadCacheRef.current.delete(selectedProblemId);
      if (!response.ok) throw new Error(response.stderr || ui("Build에 실패했습니다. 저장된 내용과 오류를 확인하세요."));
      const detail = [response.stdout, response.stderr].filter(Boolean).join("\n").trim();
      const builtArtifacts = {
        semantic: (response.artifacts.semantic as Record<string, unknown> | null | undefined) ?? null,
        solvable: (response.artifacts.solvable as Record<string, unknown> | null | undefined) ?? null,
        layout: (response.artifacts.layout as import("../api/editorApi").LayoutDocument | null | undefined) ?? null,
        renderer: (response.artifacts.renderer as import("../api/editorApi").RendererDocument | null | undefined) ?? null,
        canvas_presentation: response.canvas_presentation,
      };
      const builtProblem = problemDetailToCanonicalProblem({
        problem_id: response.problem_id,
        base_dir: "",
        dsl: "",
        svg: null,
        ...builtArtifacts,
      });
      setPreviewArtifacts({
        ...builtArtifacts,
      });
      setBaseProblemJson(builtProblem);
      const nextDocument = restoreGroups(problemJsonToEditorDocument(builtProblem));
      builtDocumentRef.current = nextDocument;
      skipHistoryRef.current = true;
      prevDocumentRef.current = nextDocument;
      setUndoStack([]);
      setRedoStack([]);
      setDocument(nextDocument);
      const revDetail = response as unknown as ProblemDetailResponse;
      if (typeof revDetail.bank_revision === "number") setBankRevision(revDetail.bank_revision);
      if (Array.isArray(revDetail.bank_revisions)) setBankRevisions(revDetail.bank_revisions);
      setSelectedShapeIds([]);
      setDraftTutorFlow(null);
      setDraftReview(null);
      setSaveStatus("built");
      setMessage(detail ? `Build complete for ${selectedProblemId}.\n${detail}` : `Build complete for ${selectedProblemId}.`);
      return true;
    } catch (error) {
      setBuildFailed(true);
      setSaveStatus("error");
      setMessage(`Could not build ${selectedProblemId}: ${String(error)}`);
      return false;
    }
  }, [selectedProblemId]);

  const buildCurrentProblem = useCallback(async (reviewOverride?: AnswerReviewSettings, openPreview = false) => {
    saveRetry.current = { mode: openPreview ? "preview" : "build", review: reviewOverride };
    const saved = await saveJson(reviewOverride);
    if (!saved) return false;
    const built = await buildSavedProblem();
    if (built && openPreview) setStudentPreviewOpen(true);
    return built;
  }, [buildSavedProblem, saveJson]);

  const saveAndBuildCurrentProblem = useCallback(async () => {
    await buildCurrentProblem();
  }, [buildCurrentProblem]);

  const addAnswerPrompt = useCallback(() => {
    const id = nextId("answer_prompt");
    const text = "정답 지문을 입력하세요.";
    const fontSize = FONT_SIZE_BY_SIZE[nextShapeStyle.size];
    const desiredWidth = Math.max(280, autoTextWidth(text, fontSize));
    const box = fitInsertBox(desiredWidth, fittedTextHeight(text, fontSize, desiredWidth), 24, 24);
    addShape(
      applyStyleToNewShape(
        {
          id,
          type: "text",
          x: box.x,
          y: box.y,
          text,
          fontSize,
          fontFamily: KONVA_PREVIEW_FONT_FAMILY,
          fill: "#111827",
          width: box.width,
          height: box.height,
          lineHeight: 1.25,
          sourceKind: "text",
          semanticRole: "answer_prompt",
          semanticRoleSource: "explicit",
        },
        nextShapeStyle,
      ),
    );
    setCenterStageMode("answer");
    setAutoEditAnswerPromptId(id);
  }, [addShape, fitInsertBox, nextId, nextShapeStyle]);

  const changeAnswerSettings = (settings: AnswerReviewSettings) => {
    const prevShowCanvas = activeReview.show_canvas !== false;
    const nextShowCanvas = settings.show_canvas !== false;
    if (prevShowCanvas !== nextShowCanvas) {
      setCenterStageMode(nextShowCanvas ? "problem" : "answer");
    }
    // Keep created blanks attached to the same answer when another row is removed.
    if (settings.mode !== "choice" && settings.mode !== "grouped_choice") {
      setDocument(current => ({ ...current, shapes: current.shapes.flatMap(shape => {
        const interaction = shape.interaction;
        if (!interaction?.answer_ref || interaction.role !== "answer") return shape;
        const index = settings.answers.findIndex(answer => answer.ref === interaction.answer_ref);
        if (index < 0 && !activeReview.answers.some(answer => answer.ref === interaction.answer_ref)) return shape;
        if (index < 0 && shape.id.includes("_answer_blank_")) return [];
        return { ...shape, interaction: { ...interaction, answer_key_index: index < 0 ? undefined : index, ...(index < 0 ? {} : { order: index }) } } as EditorShape;
      }) }));
    }
    setDraftReview(settings);
    setSaveStatus("unsaved");
  };

  const addAnswerBlank = () => {
    const unused = activeReview.answers.findIndex((answer, index) => !document.shapes.some(shape => shape.interaction?.role === "answer" &&
      (shape.interaction.answer_key_index === index || (answer.ref && shape.interaction.answer_ref === answer.ref) || shape.interaction.order === index)));
    const index = unused < 0 ? activeReview.answers.length : unused;
    const id = `slot.${nextId("answer_blank")}`;
    const ref = id;
    const sourceRegionId = document.shapes.find(shape => shape.sourceRegionId?.includes("diagram"))?.sourceRegionId
      ?? document.shapes.find(shape => shape.sourceRegionId)?.sourceRegionId;
    const shape: EditorShape = { id, type: "rect", sourceRegionId, ...fitInsertBox(100, 56), fill: "#ffffff", stroke: "#6366f1", strokeWidth: 2,
      interaction: { type: "input", role: "answer", value_type: "text", keyboard: "text", max_length: 100, order: index, answer_key_index: index, answer_ref: ref, include_in_submission: true },
      input_style: defaultInputStyle() };
    addShape(shape);
    const answers = [...activeReview.answers];
    answers[index] = { ...answers[index], value: answers[index]?.value ?? "", ref };
    setDraftReview({ ...activeReview, mode: "canvas_slots", show_canvas: true, status: "pending", answers });
    setAnswerReviewMode(false);
    setActiveSidePanel("answers");
    setMessage(`정답 빈칸 ${index + 1}을 추가했습니다. 오른쪽에서 정답을 입력하고 빈칸을 원하는 위치로 옮기세요.`);
  };

  const addSelectedAsCanvasChoice = () => {
    if (!selectedShapes.length) return;
    const refs = selectedShapes.map((shape) => shape.id);
    const nextNumber = activeReview.choices.length + 1;
    const textShape = selectedShapes.find((shape): shape is Extract<EditorShape, { type: "text" }> => shape.type === "text" && shape.text.trim().length > 0);
    let labelText = textShape?.text.trim() ?? "";
    if (!labelText) {
      const rectShape = selectedShapes.find((shape) => shape.type === "rect");
      if (rectShape && rectShape.type === "rect") {
        const innerTexts = document.shapes
          .filter((candidate): candidate is Extract<EditorShape, { type: "text" }> => {
            if (candidate.type !== "text" || !candidate.text.trim()) return false;
            return (
              candidate.x >= rectShape.x - 4 &&
              candidate.x <= rectShape.x + rectShape.width + 4 &&
              candidate.y >= rectShape.y - 4 &&
              candidate.y <= rectShape.y + rectShape.height + 4
            );
          })
          .map((candidate) => candidate.text.trim());
        labelText = innerTexts.join(" ").trim();
      }
    }
    const text = labelText || `보기 ${nextNumber}`;
    const choice: AnswerChoiceReview = {
      id: `choice.canvas.${nextId("select")}`,
      label: String(nextNumber),
      text,
      correct: false,
      sourceRefs: refs,
    };
    setDraftReview({
      ...activeReview,
      mode: "canvas_select",
      show_canvas: true,
      status: "pending",
      choices: [...activeReview.choices, choice],
    });
    setSaveStatus("unsaved");
    setMessage(`'${text}' 요소를 캔버스 클릭 보기로 추가했습니다. 정답인 보기에 체크한 뒤 저장하세요.`);
  };

  const handleReviewChange = useCallback(
    (updatedSummary?: ReviewSummary) => {
      if (updatedSummary && selectedProblemId !== initialProblem.id) {
        setReviewSummaries((prev) => prev?.[selectedProblemId] ? { ...prev, [selectedProblemId]: updatedSummary } : prev);
      }
      setReviewSummaryVersion((value) => value + 1);
    },
    [selectedProblemId],
  );

  const needsPreviewBuild = selectedProblemId !== initialProblem.id &&
    (saveStatus === "unsaved" || Boolean(draftReview) || Boolean(draftTutorFlow) || builtDocumentRef.current !== document);

  const saveAllChanges = useCallback(
    async (options?: { reviewOverride?: AnswerReviewSettings; openPreview?: boolean; forceBuild?: boolean }): Promise<boolean> => {
      if (reviewSaving) return false;
      const hasPendingVerdict = Boolean(draftReviewVerdict);
      const shouldBuildProblem = Boolean(
        options?.reviewOverride ||
        needsPreviewBuild ||
        (options?.forceBuild && !hasPendingVerdict)
      );

      if (hasPendingVerdict && draftReviewVerdict !== "pass" && !draftReviewNote.trim()) {
        const msg = "불량 또는 개선 필요 판정에는 검토 메모를 입력해 주세요.";
        setReviewSavedError(msg);
        setReviewSavedNotice("");
        setMessage(msg);
        return false;
      }

      let savedProblem = false;
      if (shouldBuildProblem) {
        savedProblem = await buildCurrentProblem(options?.reviewOverride, Boolean(options?.openPreview));
        if (!savedProblem) {
          if (hasPendingVerdict) {
            setReviewSavedError(ui("편집·정답 저장 및 화면 반영에 실패해 검토를 저장하지 못했습니다."));
            setReviewSavedNotice("");
          }
          return false;
        }
      }

      if (hasPendingVerdict && draftReviewVerdict && selectedProblemId !== initialProblem.id) {
        setReviewSaving(true);
        setReviewSavedError("");
        setReviewSavedNotice("");
        try {
          const result = await editReview(selectedProblemId, {
            action: "verdict",
            verdict: draftReviewVerdict,
            note: draftReviewNote.trim(),
          });
          setDraftReviewVerdict(null);
          setDraftReviewNote("");
          const statusText = savedProblem ? ui("저장하고 화면 반영 완료 (검토 저장 포함)") : ui("검토 저장 완료");
          setReviewSavedNotice(statusText);
          setMessage(statusText);
          setReviewHistoryReloadVersion((value) => value + 1);
          handleReviewChange(result.summary);
        } catch (reason) {
          const errText =
            reason instanceof EditorRequestError && reason.status === 401
              ? ui("먼저 상단 [검토 관리]에서 관리자·교사 계정으로 로그인해 주세요.")
              : reason instanceof EditorRequestError
                ? reason.message.replace(/^HTTP \d+: /, "")
                : String(reason);
          setReviewSavedError(errText);
          setMessage(errText);
          return false;
        } finally {
          setReviewSaving(false);
        }
      }

      return true;
    },
    [
      reviewSaving,
      draftReviewVerdict,
      draftReviewNote,
      needsPreviewBuild,
      buildCurrentProblem,
      selectedProblemId,
      handleReviewChange,
    ],
  );

  const editorRoot = globalThis.document.getElementById("root");
  const hostedStudio = editorRoot?.dataset.studioHosted === "true";
  const linkedStudio = editorRoot?.dataset.studioLinked === "true";
  const saveAndBuildCurrentProblemUnified = useCallback(async () => {
    if (linkedStudio && studioEditingVersion !== null) return studioAutosaveRef.current(true);
    if (linkedStudio || studioEditingVersion !== null) {
      setStudioNotice(linkedStudio
        ? ui("검토 기록에서 초안 편집을 시작해 주세요.")
        : ui("Studio 초안 편집 중입니다. 검토 패널에서 Studio 초안에 저장해 주세요."));
      setInspectorOpen(true);
      setActiveSidePanel("review");
      setCompactPanel("properties");
      return false;
    }
    return saveAllChanges({ forceBuild: true });
  }, [linkedStudio, saveAllChanges, studioEditingVersion]);

  const studioPreview = isStudioPreview();
  const [studioCapabilities, setStudioCapabilities] = useState<Awaited<ReturnType<typeof loadStudioCapabilities>> | null>(null);
  const studioLease = useStudioLease(studioPreview && !hostedStudio && studioCapabilities && studioEditingVersion !== null ? selectedProblemId : null);
  useEffect(() => {
    if (!studioPreview) return;
    const controller = new AbortController();
    void loadStudioCapabilities(controller.signal).then(capabilities => {
      if (!controller.signal.aborted) setStudioCapabilities(capabilities);
    }).catch(() => {
      if (!controller.signal.aborted) setStudioCapabilities(null);
    });
    return () => controller.abort();
  }, [studioPreview]);

  const studioDetail = (draft: StudioDraft): ProblemDetailResponse => ({
    problem_id: selectedProblemId, base_dir: "", dsl: "", svg: null, ...draft.artifacts,
  });
  const resumeStudioDraft = (draft: StudioDraft) => {
    if (needsPreviewBuild && !window.confirm(ui("저장하지 않은 변경을 버리고 저장된 Studio 초안을 열까요?"))) return;
    const detail = studioDetail(draft);
    setStudioDraftProblem(selectedProblemId);
    studioDraftRef.current = draft;
    studioAutosaveFailed.current = false;
    setStudioEditingVersion(draft.version);
    setStudioNotice("");
    setProblem(problemDetailToCanonicalProblem(detail), ui("Studio 초안을 열었습니다."), draft.artifacts);
  };
  const closeStudioDraft = async () => {
    if (needsPreviewBuild && !window.confirm(ui("저장하지 않은 Studio 변경을 버리고 편집 원본을 열까요?"))) return;
    try {
      const detail = await loadProblem(selectedProblemId);
      setProblem(problemDetailToCanonicalProblem(detail), ui("편집 원본으로 돌아왔습니다."), detail);
      setStudioDraftProblem(null);
      studioDraftRef.current = null;
      setStudioEditingVersion(null);
    } catch (error) {
      setMessage(String(error));
    }
  };
  const markStudioDraftSaved = (draft: StudioDraft, changes: StudioChanges, sentDocument?: EditorShapeDocument) => {
    if (studioEditingVersion === null) return;
    const baseline = problemDetailToCanonicalProblem(studioDetail(draft));
    setBaseProblemJson(baseline);
    setPreviewArtifacts(draft.artifacts);
    builtDocumentRef.current = problemJsonToEditorDocument(baseline);
    setDraftReview(value => value === changes.answer_review ? null : value);
    setDraftTutorFlow(value => value === changes.tutor_flow ? null : value);
    studioDraftRef.current = draft;
    studioAutosaveFailed.current = false;
    setStudioEditingVersion(draft.version);
    setStudioNotice("");
    const hasNewEdits = sentDocument !== undefined && prevDocumentRef.current !== sentDocument;
    setSaveStatus(hasNewEdits ? "unsaved" : "saved");
  };
  const studioChanges = (): StudioChanges => ({
    patches: problemJsonToLayoutPatches(baseProblemJson, editorDocumentToProblemJson(document, baseProblemJson)),
    ...(draftReview ? { answer_review: draftReview } : {}),
    ...(draftTutorFlow ? { tutor_flow: draftTutorFlow } : {}),
  });
  studioAutosaveRef.current = async (manual = false, override) => {
    if (studioSaveInFlightRef.current) {
      if (!manual) return false;
      await studioSaveInFlightRef.current;
    }
    const draft = studioDraftRef.current;
    if (!draft || studioAutosaveBusy.current || (!manual && studioAutosaveFailed.current)) return false;
    const sentDocument = prevDocumentRef.current;
    const changes = { ...studioChanges(), ...override };
    if (!changes.patches.length && !changes.answer_review && !changes.tutor_flow) return true;
    studioAutosaveBusy.current = true;
    const run = (async () => {
      try {
        const saved = await saveStudioDraft(selectedProblemId, {
          draft, approved_revision: draft.parent_revision, approved: draft.artifacts,
        }, changes);
        if (studioDraftRef.current?.version === draft.version) {
          markStudioDraftSaved(saved, changes, sentDocument);
          setStudioNotice(manual ? ui("Studio 초안을 저장했습니다.") : ui("Studio 초안이 자동 저장됐습니다."));
        }
        return true;
      } catch (error) {
        if (studioDraftRef.current?.version === draft.version) {
          studioAutosaveFailed.current = true;
          setStudioNotice(`Studio 초안을 저장하지 못했습니다. ${String(error)}`);
        }
        return false;
      } finally {
        studioAutosaveBusy.current = false;
        studioSaveInFlightRef.current = null;
      }
    })();
    studioSaveInFlightRef.current = run;
    return run;
  };
  useEffect(() => {
    if (studioEditingVersion === null) return;
    const autosaveMs = Math.max(10, studioCapabilities?.autosave_interval_seconds ?? 30) * 1000;
    const timer = window.setInterval(() => void studioAutosaveRef.current(), autosaveMs);
    return () => window.clearInterval(timer);
  }, [studioEditingVersion, studioCapabilities?.autosave_interval_seconds]);
  const saveAnswerSettings = (override?: AnswerReviewSettings) => {
    if (studioEditingVersion !== null) {
      return studioAutosaveRef.current(true, override ? { answer_review: override } : undefined);
    }
    return linkedStudio ? saveAndBuildCurrentProblemUnified() : saveAllChanges({ reviewOverride: override });
  };
  const saveTutorSettings = async (flow: TutorRendererStep[]) => {
    if (studioEditingVersion !== null) {
      if (!await studioAutosaveRef.current(true, { tutor_flow: flow })) throw new Error(ui("Studio 초안을 저장하지 못했습니다."));
    } else if (linkedStudio) {
      await saveAndBuildCurrentProblemUnified();
      throw new Error(ui("검토 기록에서 초안 편집을 시작해 주세요."));
    } else {
      await saveCurrentTutorFlow(flow);
    }
  };
  const editorPanel = (<>
    <div className={`explorer-resizer inspector-resizer${inspector.dragging ? " active" : ""}`}
      {...inspector.handle} aria-label={ui("오른쪽 패널 너비 조절")} data-testid="inspector-resizer" />
    <div className={`konva-side-panel${activeSidePanel === "answers" ? " answer-authoring-dock" : ""}`}>
      <div className="konva-side-tabs" role="tablist" aria-label="Editor side panels">
        <SidePanelButton active={activeSidePanel === "insert"} label={ui("추가")}
          onClick={() => setActiveSidePanel("insert")} icon="insert" />
        <SidePanelButton
          active={activeSidePanel === "properties"}
          label={ui("속성")}
          onClick={() => setActiveSidePanel("properties")}
          icon="properties"
        />
        <SidePanelButton
          active={activeSidePanel === "answers"}
          label={ui("정답")}
          onClick={() => setActiveSidePanel("answers")}
          icon="answers"
        />
        <SidePanelButton
          active={activeSidePanel === "flow"}
          label={ui("힌트")}
          onClick={() => setActiveSidePanel("flow")}
          icon="flow"
        />
        <SidePanelButton
          active={activeSidePanel === "json"}
          label="JSON"
          onClick={() => setActiveSidePanel("json")}
          icon="json"
        />
        <SidePanelButton active={activeSidePanel === "review"} label={ui("검토")}
          onClick={() => setActiveSidePanel("review")} icon="review" />
      </div>
      <div className="konva-side-content">
        <InsertPanel hidden={activeSidePanel !== "insert"}
          onPick={() => {
            setDrawingPreset(null);
            setToolMode("select");
            setCompactPanel(null);
          }}
          onAid={initial => setAidDialog({ initial })}
          onDraw={handleStartDrawPreset}
          onInsertShape={insertShape}
          onOpenAvatarMaker={() => {
            const selectedTargets = avatarReplacementTargets.filter((target) => target.shapes.some((shape) => selectedShapeIds.includes(shape.id)));
            setAvatarTargetId(selectedTargets.length === 1 ? selectedTargets[0].id : "");
            setAvatarModalOpen(true);
          }}
          onOpenIconPicker={() => {
            const selectedIcons = document.shapes.filter(
              (shape) => selectedShapeIds.includes(shape.id) && shape.type === "image" && isIconUri(shape.src),
            );
            setEditingIconId(selectedIcons.length === 1 ? selectedIcons[0].id : "");
            setIconModalOpen(true);
          }}
          onAddMath={addMath}
          onAddVerticalArithmetic={() => setVerticalArithModalOpen(true)}
          onAddMultiplication={() => setMultiplicationModalOpen(true)}
          onAddDivision={() => setDivisionModalOpen(true)}
          onAddNumberCards={() => setNumberCardsModalOpen(true)}
          onAddProperFraction={addProperFraction}
          onAddMixedFraction={addMixedFraction}
          onAddText={addText}
          onAddImage={addImage}
          onAddTable={addTable}
          onAddGraphPaper={addGraphPaper}
          onAddNumberLine={addNumberLine}
          onAddFractionBar={addFractionBar}
          onAddBaseTenThousand={() => addBaseTenModel("thousand")}
          onAddBaseTenHundred={() => addBaseTenModel("hundred")}
          onAddBaseTenTen={() => addBaseTenModel("ten")}
          onAddBaseTenOne={() => addBaseTenModel("one")}
          onAddInteractiveWidget={addInteractiveWidget}
        />
        {activeSidePanel === "review" && (
          <ReviewPanel
            problemId={selectedProblemId === initialProblem.id ? "" : selectedProblemId}
            summary={reviewSummaries?.[selectedProblemId]}
            isAdmin={canManageReviews}
            refreshVersion={reviewSummaryVersion + reviewHistoryReloadVersion}
            hasUnsavedChanges={needsPreviewBuild}
            verdict={draftReviewVerdict}
            onVerdictChange={(next) => {
              setDraftReviewVerdict(next);
              setReviewSavedNotice("");
              setReviewSavedError("");
            }}
            reviewNote={draftReviewNote}
            onReviewNoteChange={(next) => {
              setDraftReviewNote(next);
              setReviewSavedNotice("");
              setReviewSavedError("");
            }}
            parentSaving={reviewSaving || saveStatus === "saving" || saveStatus === "building"}
            parentStatus={reviewSavedNotice}
            parentError={reviewSavedError}
            onUnifiedSave={() => saveAllChanges()}
            onChange={handleReviewChange}
            onOpenAdminWorkspace={() => {
              setCompactPanel(null);
              setStudentPreviewOpen(false);
              setStudioHubOpen(false);
              setReviewAdminOpen(true);
            }}
            onPreviewViewport={(viewport) => {
              setCompactPanel(null);
              setReviewAdminOpen(false);
              setStudioHubOpen(false);
              setStudentPreviewViewport(viewport);
              setStudentPreviewOpen(true);
            }}
          />
        )}
        {studioPreview && activeSidePanel === "review" && (
          <details className="studio-revision-disclosure" open={studioEditingVersion !== null}>
            <summary>{ui("버전 · 변경 이력 (Studio)")}</summary>
            <div className="studio-revision-disclosure-body">
              {selectedProblemId !== initialProblem.id && (
                <StudioRevisionPanel key={selectedProblemId} editorId={selectedProblemId} hosted={hostedStudio}
                  editingVersion={studioEditingVersion} assetsEnabled={Boolean(studioCapabilities?.assets_enabled)}
                  onResume={resumeStudioDraft} onSaved={markStudioDraftSaved} onAttached={draft => {
                    if (studioEditingVersion !== null) {
                      studioDraftRef.current = draft;
                      studioAutosaveFailed.current = false;
                      setStudioEditingVersion(draft.version);
                    }
                  }} onCommitted={() => {
                    setStudioDraftProblem(null);
                    studioDraftRef.current = null;
                    setStudioEditingVersion(null);
                  }} readChanges={studioChanges} />
              )}
              {hostedStudio && studioCapabilities?.can_decide
                && selectedProblemId.startsWith("uk/") && <StudioLocalePanel key={selectedProblemId} editorId={selectedProblemId} />}
              {!hostedStudio && studioCapabilities?.can_decide
                && selectedProblemId !== initialProblem.id && <StudioAssignmentsPanel key={`assignments:${selectedProblemId}`} editorId={selectedProblemId} />}
              {!hostedStudio && studioCapabilities
                && selectedProblemId !== initialProblem.id && <StudioTranslationPanel
                  key={`translation:${selectedProblemId}`} editorId={selectedProblemId} admin={studioCapabilities.can_decide}
                />}
              {!hostedStudio && studioEditingVersion !== null && studioCapabilities
                && <StudioEditLock lock={studioLease} admin={studioCapabilities.can_decide} />}
              {studioCapabilities?.can_review
                && !studioCapabilities.can_decide && <StudioReviewQueue />}
            </div>
          </details>
        )}
        {activeSidePanel === "answers" ? <AnswerReviewPanel key={selectedProblemId} authoring settings={activeReview}
          onAddBlank={addAnswerBlank}
          onAddSelectedAsCanvasChoice={addSelectedAsCanvasChoice}
          hasCanvasSelection={selectedShapeIds.length > 0}
          onChange={changeAnswerSettings}
          onSave={saveAnswerSettings}
          busy={saveStatus === "saving" || saveStatus === "building" || reviewSaving}
          feedback={saveStatus === "error" ? message : saveStatus === "unsaved" ? ui("저장하지 않은 변경") : ""}
          onSelect={ids => { setSelectedShapeIds(ids); setActiveSidePanel("properties"); }}
          onEditLayout={() => setActiveSidePanel("properties")}
          onHighlightAnswer={setHighlightedAnswerIndex}
          canvasChoiceCandidates={canvasChoiceCandidates} /> : null}
        {activeSidePanel === "properties" ? (
          <PropertyPanel
            onEditAid={(initial, target) => setAidDialog({ initial, target })}
            stylePanel={(!selectedShapes.length || hasEditableSelectionStyle) && !selectedShapes.some(shape => shape.locked) && (
              <StylePanel state={stylePanelState} caps={stylePanelCaps}
                targetLabel={stylePanelTargetLabel} collapsed={stylePanelCollapsed}
                onToggleCollapsed={handleToggleStylePanel} onChange={handleStylePanelChange} />
            )}
            syncPanel={!linkedStudio && <PlacementSyncPanel key={selectedProblemId} problemId={selectedProblemId} shapes={document.shapes} selectedIds={selectedShapeIds} onSave={buildCurrentProblem} />}
            shape={selectedShape}
            selectedShapes={selectedShapes}
            activeTableCell={activeTableCell}
            onSelectTableCell={setActiveTableCell}
            answerOptions={answerBindingOptions}
            canvas={document.canvas}
            onCanvasChange={updateCanvasSize}
            saveStatus={saveStatus}
            onChange={patchSelectedShape}
            onScaleSelection={scaleSelectedShapes}
            onTextRoleChange={setSelectedTextRole}
            canGroup={selectedShapeIds.length >= 2 && !hasGroupedSelection(editorGroups, selectedShapeIds)}
            canUngroup={hasGroupedSelection(editorGroups, selectedShapeIds)}
            onAlign={handleAlignShapes}
            onDistribute={handleDistributeShapes}
            onGroup={handleGroupSelected}
            onUngroup={handleUngroupSelected}
            onReorderLayer={handleReorderLayer}
          />
        ) : null}
        {activeSidePanel === "flow" ? (
          <TutorFlowPanel
            studentHints={previewArtifacts.solvable?.student_hints}
            problemId={selectedProblemId}
            tutorFlow={effectiveTutorFlow}
            message={message}
            activeStepId={activeTutorStepId}
            activeFrameIndex={activeTutorFrameIndex}
            activeOverlayIndex={activeTutorOverlayIndex}
            selectedShapeIds={selectedShapeIds}
            onDraftChange={(flow) => {
              setDraftTutorFlow(flow);
              setSaveStatus("unsaved");
            }}
            onSelectFrame={selectTutorFrame}
            onSelectOverlay={selectTutorOverlay}
            onSave={saveTutorSettings}
          />
        ) : null}
        {activeSidePanel === "json" ? <JsonImportExport document={document} message={message} onImport={importDocument} /> : null}
      </div>
    </div>
  </>);

  const trialWithoutProblem = trialMode() && selectedProblemId === initialProblem.id;
  const canRetryBuildOnly = saveStatus === "error" && buildFailed && saveRetry.current !== null;
  let previewLabel = ui("미리보기");
  if (!studentPreviewOpen && needsPreviewBuild) {
    previewLabel = saveStatus === "saved" || canRetryBuildOnly ? ui("반영 후 미리보기") : ui("저장 후 미리보기");
  }
  const retrySave = async () => {
    const retry = saveRetry.current;
    if (!retry) return;
    if (canRetryBuildOnly) {
      const built = await buildSavedProblem();
      if (built && retry.mode === "preview") setStudentPreviewOpen(true);
    } else if (retry.mode === "save") {
      await saveJson();
    } else {
      await buildCurrentProblem(retry.review, retry.mode === "preview");
    }
  };

  const fullPageWorkspaceOpen = reviewAdminOpen || studioHubOpen || mcpMetricsOpen;

  return (
    <div
      className={`math-problem-editor konva-editor${explorerOpen && !fullPageWorkspaceOpen ? "" : " explorer-collapsed"}`}
      data-mm-surface="editor"
      data-theme={editorTheme}
      data-compact-panel={compactPanel ?? undefined}
    >
      <KonvaToolbar
        compactPanel={compactPanel}
        onCompactPanelChange={setCompactPanel}
        workspaceHeader={<>
          <div className="editor-workspace-brand">
            {!studioPreview && <span className="editor-wordmark">{ui("온쉼에듀")}</span>}
            <strong>{studioPreview ? ui("온쉼에듀 Studio") : ui("문제 스튜디오")}</strong>
          </div>
          {studioEditingVersion !== null && <div className="editor-layout-controls">
            <span className="studio-draft-notice" role="status">{studioNotice || ui("Studio 초안 편집 중")}</span>
            <button type="button" onClick={() => void closeStudioDraft()}>{ui("초안 닫기")}</button>
          </div>}
          {linkedStudio && studioEditingVersion === null && selectedProblemId !== initialProblem.id && (
            <div className="editor-layout-controls">
              <button type="button" onClick={() => void saveAndBuildCurrentProblemUnified()}>{ui("초안 편집")}</button>
            </div>
          )}
          {!fullPageWorkspaceOpen && (
            <div className="editor-layout-controls editor-explorer-control" aria-label={ui("작업 영역 배치")}>
              <button type="button" title={ui("문제 탐색 패널 열기/닫기")} aria-pressed={explorerOpen} onClick={() => setExplorerOpen(value => !value)}>{ui("탐색")}</button>
            </div>
          )}
          <div className="editor-document-name"><strong title={selectedProblemId}>{openingProblemId ? ui("문제를 여는 중…") : fileTitleFromProblemId(selectedProblemId)}</strong></div>
          {selectedProblemId !== initialProblem.id && (
            <ReviewTrafficLight
              summary={reviewSummaries?.[selectedProblemId]}
              prefix={ui("현재 문항")}
              onClick={() => {
                setReviewAdminOpen(false);
                setStudentPreviewOpen(false);
                setInspectorOpen(true);
                setActiveSidePanel("review");
                setCompactPanel("properties");
              }}
            />
          )}
          {!linkedStudio && <EditorPublication sourceId={selectedProblemId} busy={saveStatus === "saving" || saveStatus === "building" || saveStatus === "unsaved"} />}
        </>}
        headerStatus={
          <EditorSaveFeedback status={saveStatus} buildFailed={buildFailed} detail={message}
            onRetry={saveRetry.current && selectedProblemId !== initialProblem.id ? () => void retrySave() : undefined} />
        }
        inspectorControl={
          <div className="editor-layout-controls editor-view-controls">
            <button type="button" className="editor-desktop-inspector" title={ui("우측 도구 패널 열기/닫기")} aria-pressed={inspectorOpen}
              disabled={answerReviewMode || studentPreviewOpen || fullPageWorkspaceOpen} onClick={() => {
                setCompactPanel(null);
                setInspectorOpen(value => !value);
              }}>{ui("도구")}</button>
            {!answerReviewMode && !studentPreviewOpen && !fullPageWorkspaceOpen && (
              <button type="button" className="editor-desktop-inspector" title={ui("캔버스 집중 모드 전환")} aria-pressed={canvasFocused}
                onClick={toggleCanvasFocus}>{canvasFocused ? ui("복원") : ui("집중")}</button>
            )}
          </div>
        }
        settingsControl={
          <>
            <editorLanguage.Switch />
            <button
              type="button"
              className="editor-theme-toggle"
              data-testid="editor-theme-toggle"
              aria-pressed={editorTheme === "dark"}
              title={editorTheme === "dark" ? ui("라이트 모드로 전환") : ui("다크 모드로 전환")}
              onClick={toggleEditorTheme}
            >
              {editorTheme === "dark" ? ui("☀ 라이트") : ui("🌙 다크")}
            </button>
            {account?.authenticated && account.onLogout && (
              <div className="editor-account-controls" data-testid="editor-account-controls">
                {account.username && (
                  <span
                    className="editor-account-name"
                    title={account.role ? `${account.username} (${account.role})` : account.username}
                  >
                    {account.username}
                  </span>
                )}
                <button
                  type="button"
                  className="editor-logout-button"
                  data-testid="editor-logout-button"
                  disabled={Boolean(account.busy)}
                  onClick={() => {
                    if (
                      saveStatus === "unsaved" &&
                      !window.confirm(ui("저장하지 않은 변경 사항이 있습니다. 로그아웃할까요?"))
                    ) {
                      return;
                    }
                    void account.onLogout?.();
                  }}
                >
                  {account.busy ? ui("로그아웃 중…") : ui("로그아웃")}
                </button>
              </div>
            )}
            {!account?.authenticated && account?.local && account.canLocalRelogin && account.onLocalRelogin && (
              <button
                type="button"
                className="editor-relogin-button"
                data-testid="editor-local-relogin-button"
                disabled={Boolean(account.busy)}
                title={ui("로컬 자동 로그인을 다시 실행합니다")}
                onClick={() => {
                  void account.onLocalRelogin?.();
                }}
              >
                {account.busy ? ui("로그인 중…") : ui("다시 로그인")}
              </button>
            )}
          </>
        }
        onAddAnswerBlank={addAnswerBlank}
        busy={saveStatus === "saving" || saveStatus === "building" || reviewSaving}
        hasSelection={selectedShapeIds.length > 0}
        hasAnswerSlotCandidate={selectedAnswerSlotShapeIds.length > 0}
        answerReviewMode={answerReviewMode}
        studentPreviewMode={studentPreviewOpen}
        reviewAdminMode={reviewAdminOpen}
        studioHubMode={studioHubOpen}
        mcpMetricsMode={mcpMetricsOpen}
        onMcpMetricsModeChange={account?.local ? (enabled) => {
          if (enabled) {
            setDrawingPreset(null);
            setStudentPreviewOpen(false);
            setReviewAdminOpen(false);
            setStudioHubOpen(false);
          }
          setMcpMetricsOpen(enabled);
        } : undefined}
        studentPreviewLabel={previewLabel}
        studentPreviewSaving={needsPreviewBuild && saveRetry.current?.mode === "preview" && (saveStatus === "saving" || saveStatus === "building")}
        studentPreviewDisabled={trialWithoutProblem || !!openingProblemId || saveStatus === "saving" || saveStatus === "building"}
        onAnswerReviewModeChange={changeAnswerReviewMode}
        onStudioHubModeChange={studioPreview && canManageReviews ? (enabled) => {
          if (enabled) {
            setDrawingPreset(null);
            setStudentPreviewOpen(false);
            setReviewAdminOpen(false);
            setMcpMetricsOpen(false);
            setStudioHubOpen(true);
          } else {
            setStudioHubOpen(false);
          }
        } : undefined}
        onReviewAdminModeChange={(enabled) => {
          if (enabled) {
            setDrawingPreset(null);
            setStudentPreviewOpen(false);
            setStudioHubOpen(false);
            setMcpMetricsOpen(false);
            setReviewAdminOpen(true);
          } else {
            setReviewAdminOpen(false);
          }
        }}
        onStudentPreviewModeChange={(enabled) => {
          if (!enabled) {
            setStudentPreviewOpen(false);
            return;
          }
          if (trialWithoutProblem) return;
          setDrawingPreset(null);
          setMcpMetricsOpen(false);
          if (studioEditingVersion !== null) {
            setStudentPreviewOpen(true);
            if (needsPreviewBuild) {
              void studioAutosaveRef.current(true).then((saved) => {
                if (saved) setPreviewSyncVersion((v) => v + 1);
              });
            }
            return;
          }
          if (linkedStudio && needsPreviewBuild) {
            void saveAndBuildCurrentProblemUnified();
            return;
          }
          if (canRetryBuildOnly) {
            saveRetry.current = { mode: "preview" };
            void retrySave();
          } else if (needsPreviewBuild) {
            // Optimistic local-first preview: open immediately from client state
            // while saving & building asynchronously in the background.
            setStudentPreviewOpen(true);
            void buildCurrentProblem(undefined, false).then((built) => {
              if (built) setPreviewSyncVersion((v) => v + 1);
            });
          } else {
            setStudentPreviewOpen(true);
          }
        }}
        onMarkSelectedAsAnswerSlot={markSelectedAsAnswerSlot}
        onDeleteSelected={deleteSelected}
        onRefreshJson={refreshJson}
        onSave={saveAndBuildCurrentProblemUnified}
        onSaveAndBuild={saveAndBuildCurrentProblemUnified}
        studioDraftOnly={linkedStudio}
        canUndo={undoStack.length > 0 || prevSavedRevision != null}
        canRedo={redoStack.length > 0 || nextSavedRevision != null}
        onUndo={handleUndo}
        onRedo={handleRedo}
        currentRevision={bankRevision}
        revisions={linkedStudio ? undefined : bankRevisions}
        onSelectRevision={(rev) => void checkoutRevision(rev)}
        onBuild={buildCurrentProblem}
        onNewFile={openNewFileModal}
        toolMode={toolMode}
        drawingPreset={drawingPreset}
        snapConfig={snapConfig}
        showGrid={showGrid}
        onToolModeChange={(mode) => {
          setDrawingPreset(null);
          setToolMode(mode);
        }}
        onSnapConfigChange={(patch) => setSnapConfig((prev) => ({ ...prev, ...patch }))}
        onShowGridChange={setShowGrid}
      />
      {aidDialog && <VisualAidDialog initial={aidDialog.initial} editing={!!aidDialog.target}
        onClose={() => setAidDialog(null)}
        onApply={aid => {
          const { width, height, src } = visualAidImage(aid);
          const scale = Math.min(1, (document.canvas.width - 20) / width, (document.canvas.height - 20) / height);
          const box = fitInsertBox(width * scale, height * scale, 1, 1);
          if (!aidDialog.target) {
            addShape({ id: nextId(aid.kind), type: "image", ...box, src, preserveAspectRatio: "xMidYMid meet" });
          } else if (selectedShape?.type === "image" && selectedShape.id === aidDialog.target && !selectedShape.locked) {
            const before = visualAidImage(aidDialog.initial);
            if (before.width === width && before.height === height) {
              patchSelectedShape({ src });
            } else {
              const ratio = Math.min(selectedShape.width / before.width, selectedShape.height / before.height,
                (document.canvas.width - 20) / width, (document.canvas.height - 20) / height);
              const w = width * ratio, h = height * ratio;
              patchSelectedShape({ src, width: w, height: h,
                x: clampNumber(selectedShape.x + (selectedShape.width - w) / 2, 0, document.canvas.width - w),
                y: clampNumber(selectedShape.y + (selectedShape.height - h) / 2, 0, document.canvas.height - h) });
            }
          }
          setAidDialog(null);
        }} />}
      <VerticalArithmeticModal
        open={verticalArithModalOpen}
        onClose={() => setVerticalArithModalOpen(false)}
        onInsert={handleInsertVerticalArithmetic}
        onInsertPanelBlock={handleInsertVerticalArithmeticToPanel}
      />
      <MultiplicationModal
        open={multiplicationModalOpen}
        onClose={() => setMultiplicationModalOpen(false)}
        onInsert={handleInsertMultiplication}
      />
      <DivisionModal
        open={divisionModalOpen}
        onClose={() => setDivisionModalOpen(false)}
        onInsert={handleInsertDivision}
      />
      <NumberCardsModal
        open={numberCardsModalOpen}
        onClose={() => setNumberCardsModalOpen(false)}
        onInsert={handleInsertNumberCards}
      />
      {isNewFileModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-file-dialog-title"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(15, 23, 42, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={() => setNewFileModalOpen(false)}
        >
          <form
            style={{
              width: "min(440px, 100%)",
              background: "#ffffff",
              color: "#0f172a",
              borderRadius: 12,
              padding: 20,
              boxShadow: "0 20px 50px rgba(15, 23, 42, 0.28)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void submitNewProblem();
            }}
          >
            <strong id="new-file-dialog-title" style={{ fontSize: 16 }}>{ui("새 문제 만들기")}</strong>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
              <span>{ui("새 문제 이름 또는 경로")}</span>
              <input
                type="text"
                autoFocus
                value={newFileNameInput}
                onChange={(e) => setNewFileNameInput(e.target.value)}
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid #cbd5e1",
                  fontSize: 14,
                }}
              />
            </label>
            {newFileError ? (
              <div role="alert" style={{ fontSize: 12, color: "#dc2626" }}>
                {newFileError}
              </div>
            ) : null}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                onClick={() => setNewFileModalOpen(false)}
                style={{ padding: "6px 14px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#f8fafc", cursor: "pointer" }}
              >{ui("취소")}</button>
              <button
                type="submit"
                style={{ padding: "6px 14px", borderRadius: 8, border: "1px solid #4f46e5", background: "#4f46e5", color: "#ffffff", fontWeight: 600, cursor: "pointer" }}
              >{ui("만들기")}</button>
            </div>
          </form>
        </div>
      ) : null}
      <KidAvatarMakerModal
        isOpen={isAvatarModalOpen}
        onClose={() => setAvatarModalOpen(false)}
        onInsertAvatar={handleInsertAvatar}
        replacementTargets={avatarReplacementTargets}
        replacementTargetId={avatarTargetId}
        onReplacementTargetChange={setAvatarTargetId}
        initialConfig={(() => {
          const activeTarget = avatarReplacementTargets.find((item) => item.id === avatarTargetId);
          const firstShape = activeTarget?.shapes[0];
          if (firstShape && firstShape.type === "image" && isPeepsUri(firstShape.src)) {
            return parsePeepsUri(firstShape.src);
          }
          return undefined;
        })()}
      />
      <IconPickerModal
        isOpen={isIconModalOpen}
        onClose={() => setIconModalOpen(false)}
        onInsertIcon={handleInsertIcon}
        isEditing={Boolean(editingIconId)}
        initialConfig={(() => {
          if (!editingIconId) return undefined;
          const shape = document.shapes.find((s) => s.id === editingIconId);
          if (shape && shape.type === "image" && isIconUri(shape.src)) {
            return parseIconUri(shape.src);
          }
          return undefined;
        })()}
      />
      <input
        ref={imageFileInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void importLocalImage(file);
        }}
      />
      <div
        className={`editor-body konva-editor-body${answerReviewMode && !studentPreviewOpen && !fullPageWorkspaceOpen ? " reviewing-answers" : ""}${studentPreviewOpen || fullPageWorkspaceOpen ? " previewing-student" : ""}${explorer.dragging || inspector.dragging ? " is-resizing-explorer" : ""}`}
        style={{ "--explorer-width": `${explorer.width}px`, "--inspector-width": `${inspector.width}px` } as React.CSSProperties}
      >
        {compactPanel && <button type="button" className="editor-compact-backdrop" aria-label={ui("패널 닫기")}
          tabIndex={-1} onClick={() => setCompactPanel(null)} />}
        <ProblemList
          key={problemListVersion}
          selectedProblemId={openingProblemId ?? selectedProblemId}
          language={activeProblemLanguage}
          onOpenProblem={openProblem}
          studioCatalog={<>
            {editorRoot?.dataset.transfer && <OfflineTransfer
              local={editorRoot.dataset.transfer === "export"}
              onRefresh={() => { setSourceExplorerVersion(v => v + 1); setProblemListVersion(v => v + 1); }}
            />}
            {studioPreview && !hostedStudio && studioCapabilities && <StudioCatalogPanel onOpen={openProblem} />}
          </>}
          sourceExplorer={
            <StudioSourceExplorer
              selectedSourceId={activeSourceProblem?.id ?? null}
              language={activeProblemLanguage}
              isAdmin={canManageReviews || Boolean(studioCapabilities?.can_decide)}
              refreshVersion={sourceExplorerVersion}
              onSelectSource={(source) => {
                setActiveSourceProblem(source);
                setShowSourceComparePanel(true);
                setSourceActionError("");
                setReviewAdminOpen(false);
                setStudentPreviewOpen(false);
                setStudioHubOpen(false);
                setDrawingPreset(null);
                setCompactPanel(panel => panel === "explorer" ? null : panel);
                if (source.editor_id) {
                  void openProblem(source.editor_id);
                }
              }}
            />
          }
          onPrefetchProblem={prefetchProblem}
          onLanguageChange={setActiveProblemLanguage}
          reviewVersion={reviewSummaryVersion}
          reviewSummaries={reviewSummaries}
          onReviewAdmin={setCanManageReviews}
          onReviewsLoaded={setReviewSummaries}
          onOpenProblemReview={() => {
            setReviewAdminOpen(false);
            setStudentPreviewOpen(false);
            setInspectorOpen(true);
            setActiveSidePanel("review");
            setCompactPanel("properties");
          }}
        />
        <div
          className={`explorer-resizer${explorer.dragging ? " active" : ""}`}
          {...explorer.handle}
          aria-label={ui("문제 탐색 패널 너비 조절")}
          data-testid="explorer-resizer"
        />
        <div className="konva-main-panel">
          {mcpMetricsOpen ? (
            <McpMetricsWorkspace
              onClose={() => setMcpMetricsOpen(false)}
              onOpenProblem={(editorId) => {
                setMcpMetricsOpen(false);
                void openProblem(editorId);
              }}
            />
          ) : studioHubOpen ? (
            <StudioHubWorkspace
              showQueue={studioPreview && canManageReviews}
              adminPanels={studioPreview && !hostedStudio && studioCapabilities?.can_decide ? (
                <StudioAdminPanels
                  onSettingsSaved={(updated) => setStudioCapabilities((prev) => (prev ? {
                    ...prev,
                    autosave_interval_seconds: updated.autosave_interval_seconds,
                    edit_lease_seconds: updated.edit_lease_seconds,
                    allow_self_approval: updated.allow_self_approval,
                  } : prev))}
                />
              ) : undefined}
              onClose={() => setStudioHubOpen(false)}
            />
          ) : reviewAdminOpen ? (
            <ReviewAdminWorkspace
              onChange={() => setReviewSummaryVersion((value) => value + 1)}
              onClose={() => setReviewAdminOpen(false)}
            />
          ) : studentPreviewOpen ? (
            <ReactStudentPreview
              problemId={selectedProblemId}
              theme={editorTheme}
              initialViewport={studentPreviewViewport}
              review={activeReview}
              reviewSummary={reviewSummaries?.[selectedProblemId]}
              isReviewAdmin={canManageReviews}
              hasUnsavedChanges={needsPreviewBuild}
              verdict={draftReviewVerdict}
              onVerdictChange={(next) => {
                setDraftReviewVerdict(next);
                setReviewSavedNotice("");
                setReviewSavedError("");
              }}
              reviewNote={draftReviewNote}
              onReviewNoteChange={(next) => {
                setDraftReviewNote(next);
                setReviewSavedNotice("");
                setReviewSavedError("");
              }}
              saving={reviewSaving || saveStatus === "saving" || saveStatus === "building"}
              localPreviewContent={localPreviewContent}
              syncingPreview={saveStatus === "saving" || saveStatus === "building"}
              previewSyncVersion={previewSyncVersion}
              externalReviewStatus={reviewSavedNotice}
              externalReviewError={reviewSavedError}
              onUnifiedSave={() => saveAllChanges()}
              onReviewChange={handleReviewChange}
              reviewHistoryVersion={reviewSummaryVersion + reviewHistoryReloadVersion}
              onScreenshotAttached={() => setReviewHistoryReloadVersion((value) => value + 1)}
              onClose={() => setStudentPreviewOpen(false)}
            />
          ) : (
          <div className="editor-source-workspace" style={{ position: "relative" }}>
            {effectiveSourceProblem && showSourceComparePanel && (
              <SourceImageComparePanel
                source={effectiveSourceProblem}
                currentEditorId={selectedProblemId}
                canLinkCurrent={Boolean(activeSourceProblem) && selectedProblemId !== initialProblem.id}
                busy={sourceActionBusy}
                error={sourceActionError}
                onHide={() => setShowSourceComparePanel(false)}
                onOpenLinkedProblem={(editorId) => void openProblem(editorId)}
                onLinkCurrentProblem={(source) => {
                  if (!activeSourceProblem || source.id <= 0 || sourceActionBusy || selectedProblemId === initialProblem.id) return;
                  setSourceActionBusy(true);
                  setSourceActionError("");
                  void linkStudioSource(source.id, selectedProblemId)
                    .then((updated) => {
                      setActiveSourceProblem(updated);
                      setSourceExplorerVersion((v) => v + 1);
                      setMessage(`원본 이미지 #${source.id}를 ${selectedProblemId}에 연결했습니다.`);
                    })
                    .catch((err) => setSourceActionError(String(err)))
                    .finally(() => setSourceActionBusy(false));
                }}
                onStartManualAuthoring={(source) => {
                  if (!activeSourceProblem || source.id <= 0 || sourceActionBusy) return;
                  setSourceActionBusy(true);
                  setSourceActionError("");
                  void (async () => {
                    try {
                      await claimStudioSource(source.id, "in_progress");
                      const safeStem = (source.title || `source_${source.id}`)
                        .replace(/[^a-zA-Z0-9가-힣_-]+/g, "_")
                        .replace(/^_+|_+$/g, "") || `source_${source.id}`;
                      const lang = source.language === "uk" ? "uk" : "ko";
                      const problemId = `${lang}/drafts/${safeStem}_s${source.id}.dsl.py`;
                      const detail = await createProblem(problemId, source.title || safeStem);
                      const linked = await linkStudioSource(source.id, detail.problem_id);
                      setActiveSourceProblem(linked);
                      setSourceExplorerVersion((v) => v + 1);
                      setProblemListVersion((v) => v + 1);
                      setProblem(problemDetailToCanonicalProblem(detail), `원본 이미지에서 새 문항 ${detail.problem_id}을 생성했습니다.`, {
                        semantic: detail.semantic,
                        solvable: detail.solvable,
                        layout: detail.layout,
                        renderer: detail.renderer,
                        canvas_presentation: detail.canvas_presentation,
                      });
                      setBankRevision(detail.bank_revision ?? null);
                      setBankRevisions(detail.bank_revisions ?? []);
                    } catch (err) {
                      setSourceActionError(String(err));
                    } finally {
                      setSourceActionBusy(false);
                    }
                  })();
                }}
              />
            )}
          {!answerReviewMode && !canvasFocused && (
            <nav className="editor-quick-tools" aria-label={ui("빠른 편집")}>
              <button type="button" title={ui("선택 도구")} aria-pressed={toolMode === "select" && !drawingPreset}
                onClick={() => { setDrawingPreset(null); setToolMode("select"); }}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 3l15 11h-7l-4 6z" fill="none" stroke="currentColor" strokeWidth="2" />
                </svg>
              </button>
              <button type="button" title={ui("글자 추가")} onClick={() => { setDrawingPreset(null); setToolMode("select"); addText(); }}><ToolbarIcon name="text" /></button>
              <button type="button" title={ui("사각형 그리기")} aria-pressed={drawingPreset === "rect"}
                onClick={() => handleStartDrawPreset("rect")}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="4" y="4" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" />
                </svg>
              </button>
              <button type="button" title={ui("이미지 추가")} onClick={() => { setDrawingPreset(null); setToolMode("select"); addImage(); }}><ToolbarIcon name="image" /></button>
              {effectiveSourceProblem && (
                <>
                  <span className="editor-quick-tools-sep" aria-hidden="true" />
                  <button
                    type="button"
                    title={showSourceComparePanel ? ui("원본 이미지 숨기기") : ui("원본 이미지 보기")}
                    aria-label={showSourceComparePanel ? ui("원본 이미지 숨기기") : ui("원본 이미지 보기")}
                    aria-pressed={showSourceComparePanel}
                    onClick={() => setShowSourceComparePanel((visible) => !visible)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
                      <path d="M9 4v16" fill="none" stroke="currentColor" strokeWidth="2" />
                      <circle cx="15" cy="10" r="1.5" fill="currentColor" />
                      <path d="m12 16 3-3 2 2 2-2" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    </svg>
                  </button>
                </>
              )}
            </nav>
          )}
          <KonvaStage
            key={selectedProblemId}
            width={document.canvas.width}
            height={document.canvas.height}
            shapes={document.shapes}
            selectedShapeIds={selectedShapeIds}
            activeTableCell={activeTableCell}
            onSelectTableCell={setActiveTableCell}
            tutorOverlays={activeTutorOverlays}
            activeTutorOverlayIndex={activeTutorOverlayIndex}
            drawingPreset={drawingPreset}
            toolMode={toolMode}
            editorGroups={editorGroups}
            snapConfig={snapConfig}
            showGrid={showGrid}
            canPaste={clipboardRef.current.shapes.length > 0}
            answerReviewMode={answerReviewMode}
            highlightedAnswerIndex={highlightedAnswerIndex}
            answerOptions={answerBindingOptions}
            answerChoices={
              activeReview.mode === "canvas_select"
                ? activeReview.choices
                : activeReview.mode === "ox" && answerChoiceReviews.length === 0
                  ? [
                      {
                        id: "ox.option.o",
                        label: "1",
                        text: "○",
                        correct: activeReview.answers.some((a) => a.value.toUpperCase() === "O"),
                      },
                      {
                        id: "ox.option.x",
                        label: "2",
                        text: "×",
                        correct: activeReview.answers.some((a) => a.value.toUpperCase() === "X"),
                      },
                    ]
                  : answerChoiceReviews
            }
            canvasPresentation={!draftReview && builtDocumentRef.current === document ? previewArtifacts.canvas_presentation : null}
            hiddenPromptIds={previewArtifacts.canvas_presentation?.hidden_slot_ids ?? null}
            diagramRegionIds={diagramRegionIds}
            answerPresentationMode={
              activeReview.mode === "canvas_select"
                ? "canvas_select"
                : activeReview.mode === "ox" || activeReview.mode === "choice"
                  ? "choice"
                  : answerPresentationMode
            }
            showAnswerCanvas={activeReview.show_canvas !== false}
            centerStageMode={centerStageMode}
            onCenterStageModeChange={setCenterStageMode}
            centerStageAnswerBadge={
              document.shapes.filter((shape) => shape.type === "text" && shape.semanticRole === "answer_prompt").length +
              (activeReview.panel_blocks?.length ?? 0)
            }
            answerAreaEditor={
              <AnswerAreaWorkspace
                settings={activeReview}
                onChange={changeAnswerSettings}
                problemPromptShapes={document.shapes.filter(
                  (shape) =>
                    shape.type === "text" &&
                    (shape.semanticRole === "question" || shape.semanticRole === "instruction"),
                )}
                answerPromptShapes={document.shapes.filter(
                  (shape) => shape.type === "text" && shape.semanticRole === "answer_prompt",
                )}
                autoEditShapeId={autoEditAnswerPromptId}
                onAutoEditHandled={() => setAutoEditAnswerPromptId(null)}
                onAddAnswerPrompt={addAnswerPrompt}
                onUpdateShape={(shape) => updateShapes([shape])}
                onDeleteShapeById={deleteShapeById}
                onShowCanvas={() => changeAnswerSettings({ ...activeReview, show_canvas: true })}
                onSwitchToProblem={() => setCenterStageMode("problem")}
                onOpenVerticalArithModal={() => setVerticalArithModalOpen(true)}
              />
            }
            editorPanel={inspectorOpen || compactPanel === "properties" ? editorPanel : undefined}
            showFloatingDock={false}
            reviewPanel={<AnswerReviewPanel settings={activeReview}
              answerPrompt={document.shapes.filter((shape) => shape.type === "text" && shape.semanticRole === "answer_prompt").map((shape) => shape.type === "text" ? shape.text : "").join("\n")}
              onEditAnswerPrompt={() => {
                setCompactPanel(null);
                setAnswerReviewMode(false);
                setSelectedShapeIds(document.shapes.filter((shape) => shape.semanticRole === "answer_prompt").map((shape) => shape.id));
                setActiveSidePanel("properties");
              }}
              unit={answerBindingOptions.find((option) => option.unit)?.unit}
              syncPanel={!linkedStudio && <AnswerReviewSyncPanel key={selectedProblemId} problemId={selectedProblemId} parentBusy={saveStatus === "saving" || saveStatus === "building"} />}
              onChange={changeAnswerSettings}
              onSave={saveAnswerSettings}
              busy={saveStatus === "saving" || saveStatus === "building" || reviewSaving}
              feedback={saveStatus === "error" ? message : saveStatus === "unsaved" ? ui("저장하지 않은 수정") : saveStatus === "built" ? ui("저장 및 Build 완료") : ""}
              onSelect={(ids) => { setCompactPanel(null); setAnswerReviewMode(false); setSelectedShapeIds(ids); setActiveSidePanel("properties"); }}
              onEditLayout={() => { setCompactPanel(null); setAnswerReviewMode(false); setActiveSidePanel("properties"); }}
              onHighlightAnswer={setHighlightedAnswerIndex}
              canvasChoiceCandidates={canvasChoiceCandidates} />}
            onSelectShapes={ids => {
              setSelectedShapeIds(ids);
              if (ids.length && activeSidePanel === "insert") setActiveSidePanel("properties");
            }}
            onEditAid={(initial, target) => setAidDialog({ initial, target })}
            onChangeShapes={updateShapes}
            onConvertShapesToAnswer={(ids) => setAnswerSlotState(ids, true)}
            onRestoreShapesFromAnswer={(ids) => setAnswerSlotState(ids, false)}
            onEditPresentationShape={(id) => {
              setInspectorOpen(true);
              setAnswerReviewMode(false);
              setSelectedShapeIds([id]);
              setActiveSidePanel("properties");
            }}
            onDrawShape={addDrawnShape}
            onDrawingComplete={() => setDrawingPreset(null)}
            onToolModeChange={(mode) => {
              setDrawingPreset(null);
              setToolMode(mode);
            }}
            onStartDrawPreset={handleStartDrawPreset}
            onAddText={addText}
            onAddMath={addMath}
            onSnapConfigChange={(patch) => setSnapConfig((prev) => ({ ...prev, ...patch }))}
            onShowGridChange={setShowGrid}
            onAlignShapes={handleAlignShapes}
            onDistributeShapes={handleDistributeShapes}
            onReorderLayer={handleReorderLayer}
            onGroupShapes={handleGroupSelected}
            onUngroupShapes={handleUngroupSelected}
            onCopyShapes={copySelected}
            onPasteShapes={pasteClipboard}
            onDuplicateShapes={duplicateSelected}
            onToggleLockShapes={handleToggleLockSelected}
            onDeleteShapes={deleteSelected}
            onDeleteShapeById={deleteShapeById}
            onTutorOverlaySelect={selectTutorOverlay}
            onTutorOverlayChange={changeActiveTutorOverlay}
            onTutorOverlayMove={moveActiveTutorOverlay}
          />
          </div>
          )}
        </div>
      </div>
      <footer className="editor-workspace-footer">
        <span className="editor-context-help">{studentPreviewOpen ? ui("학생 앱과 동일한 화면에서 문제를 풀어볼 수 있습니다 · 왼쪽 목록에서 다른 문제로 바로 전환할 수 있습니다.") : drawingPreset === "circle" ? ui("중심을 찍고 원 위의 한 점을 선택하세요 · 드래그도 가능 · Esc 취소") : drawingPreset === "point" ? ui("점을 놓을 위치를 선택하세요 · Esc 취소") : drawingPreset === "triangle" ? ui("꼭짓점 세 곳을 찍거나 드래그하세요 · Esc 취소") : drawingPreset && ["line", "arrow", "rect"].includes(drawingPreset) ? ui("두 점을 차례로 찍거나 드래그하세요 · Esc 취소") : drawingPreset ? ui("캔버스를 드래그해 도형을 그리세요 · Esc 취소") : answerReviewMode ? ui("학생에게 보이는 정답 화면을 확인하고 검수하세요.") : ui("요소 클릭 → 오른쪽에서 설정 · 글자 두 번 클릭 → 바로 편집 · Shift + 클릭 → 여러 요소 선택")}</span>
        <details className="editor-activity"><summary>{ui("작업 메시지")}</summary><p role="status">{message}</p></details>
        <span>{selectedShapeIds.length ? `${selectedShapeIds.length}개 선택` : `요소 ${document.shapes.length}개`}</span>
      </footer>
    </div>
  );
}

function SidePanelButton({
  active,
  label,
  icon,
  hasDot = false,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: SidePanelTab;
  hasDot?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-label={label}
      aria-selected={active}
      title={hasDot ? `${label} (있음)` : label}
      className={active ? "konva-side-tab active" : "konva-side-tab"}
      onClick={onClick}
    >
      <SidePanelIcon icon={icon} />
      <span>{label}</span>
      {hasDot ? <span className="konva-side-tab-dot" aria-hidden="true" /> : null}
    </button>
  );
}

function SidePanelIcon({ icon }: { icon: SidePanelTab }) {
  if (icon === "insert") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16" /></svg>;
  if (icon === "review") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18H6zM9 8h6m-6 4h6m-6 4h4" /></svg>;
  if (icon === "answers") return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8 12 3 3 5-6" /></svg>;
  if (icon === "properties") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 5h16" />
        <path d="M4 12h16" />
        <path d="M4 19h16" />
        <circle cx="8" cy="5" r="2" />
        <circle cx="16" cy="12" r="2" />
        <circle cx="10" cy="19" r="2" />
      </svg>
    );
  }
  if (icon === "flow") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="6" cy="7" r="2" />
        <circle cx="18" cy="7" r="2" />
        <circle cx="12" cy="17" r="2" />
        <path d="M8 7h8" />
        <path d="M7.5 8.7 11 15" />
        <path d="m16.5 8.7-3.5 6.3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h2" />
      <path d="M16 4h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-2" />
      <path d="m10 9-3 3 3 3" />
      <path d="m14 9 3 3-3 3" />
    </svg>
  );
}

function problemLanguageFromId(problemId: string): ProblemLanguage | null {
  if (problemId.startsWith("drafts/offline/")) return "ko";
  const firstPart = problemId.replace(/\\/g, "/").split("/").filter(Boolean)[0];
  return problemLanguages.includes(firstPart as ProblemLanguage) ? firstPart as ProblemLanguage : null;
}

function detectCanvasChoiceCandidates(
  shapes: EditorShape[],
  answers: Array<{ value: string }>,
): AnswerChoiceReview[] {
  const firstAnswer = answers[0]?.value?.trim() ?? "";
  const selectedNumber = /^[①-⑳]$/.test(firstAnswer)
    ? firstAnswer.charCodeAt(0) - "①".charCodeAt(0) + 1
    : Number(firstAnswer);
  const candidates = shapes
    .filter((shape): shape is Extract<EditorShape, { type: "text" }> => {
      if (shape.type !== "text") return false;
      const text = shape.text.trim();
      if (!text) return false;
      return (
        shape.semanticRole === "choice" ||
        /(?:^|[._])(?:choice|option|opt)[._]?\d+(?:[._]|$)/i.test(shape.id) ||
        /^[①-⑳]\s*\S/.test(text)
      );
    })
    .map((shape, index) => {
      const raw = shape.text.trim();
      const prefix = raw.match(/^([①-⑳]|\([1-9][0-9]?\)|[1-9][0-9]?[.)])\s*/);
      const label = prefix?.[1] ?? String(index + 1);
      const text = prefix ? raw.slice(prefix[0].length) || label : raw;
      const labelNumber = /^[①-⑳]$/.test(label)
        ? label.charCodeAt(0) - "①".charCodeAt(0) + 1
        : Number(label.replace(/[^0-9]/g, ""));
      const correct = Number.isFinite(selectedNumber) && selectedNumber > 0 && labelNumber === selectedNumber;
      return {
        id: shape.id,
        label,
        text,
        correct,
        sourceRefs: [shape.id],
      };
    });
  return sortChoicesByLabel(candidates);
}

function normalizeNewProblemId(value: string): string {
  return value
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+/g, "/")
    .replace(/[<>:"|?*]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/\/(?:\.|\.\.)(?=\/|$)/g, "")
    .replace(/^(?:\.|\.\.)\/?/, "");
}

function defaultNewProblemId(): string {
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
    "_",
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0"),
  ].join("");
  return `drafts/new_problem_${stamp}`;
}

function fileTitleFromProblemId(problemId: string): string {
  const draft = /^drafts\/offline\/([^/]+)\/[0-9a-f]{16}(?:\/problem\.dsl\.py)?$/.exec(problemId);
  if (draft) return draft[1];
  const last = problemId.split("/").filter(Boolean).at(-1) ?? "New problem";
  return last.endsWith(".dsl.py") ? last.slice(0, -lenDslSuffix()) : last;
}

function lenDslSuffix(): number {
  return ".dsl.py".length;
}

function restoreGroups(document: EditorShapeDocument): EditorShapeDocument {
  const ids = new Set(document.shapes.map(shape => shape.id));
  const editorGroups = document.editorGroups
    ? normalizeEditorGroups(document.editorGroups, ids)
    : loadPersistedEditorGroups(document.id, ids);
  return { ...document, editorGroups };
}

function cloneShape<T extends EditorShape>(shape: T): T {
  return JSON.parse(JSON.stringify(shape)) as T;
}

function isAnswerSlotShape(shape: EditorShape): boolean {
  return shape.type === "rect" || shape.type === "circle" || shape.type === "path" || shape.type === "text";
}

function nextAnswerOrder(shapes: EditorShape[]): number {
  const orders = shapes
    .map((shape) => shape.interaction?.order)
    .filter((order): order is number => typeof order === "number" && Number.isFinite(order));
  return orders.length ? Math.max(...orders) + 1 : 0;
}

function defaultInteractionForShape(shape: EditorShape, order: number, answerOptions: AnswerBindingOption[] = []): InputInteraction {
  const singleAnswer = answerOptions.length === 1 ? answerOptions[0] : null;
  const orderedAnswer = answerOptions.find((option) => option.index === order) ?? singleAnswer;
  if (shape.type === "circle" || shape.type === "path") {
    return {
      type: "select",
      role: "choice",
      value_type: "choice",
      choice_value: shape.id,
      include_in_submission: true,
      order,
      group_id: "shape_choice",
      keyboard: "none",
    };
  }
  return {
    type: "input",
    role: "answer",
    value_type: "integer",
    max_length: 64,
    include_in_submission: true,
    order: orderedAnswer?.index ?? order,
    group_id: "final_answer",
    answer_key_index: orderedAnswer?.index,
    answer_ref: orderedAnswer?.ref,
    auto_advance: false,
    keyboard: "number",
  };
}

function answerOptionsFromArtifacts(
  solvable: Record<string, unknown> | null,
  semantic: Record<string, unknown> | null,
): AnswerBindingOption[] {
  return dedupeAnswerOptions([...answerOptionsFromArtifact(solvable), ...answerOptionsFromArtifact(semantic)]);
}

function answerOptionsFromArtifact(artifact: Record<string, unknown> | null): AnswerBindingOption[] {
  const answer = recordValue(artifact?.answer);
  if (!answer) return [];
  const answerUnit = stringValue(answer.unit);
  const answerKey = Array.isArray(answer.answer_key) ? answer.answer_key : [];
  const options = answerKey
    .map((item, index) => answerOptionFromItem(item, index, answerUnit))
    .filter((option): option is AnswerBindingOption => Boolean(option));
  if (options.length) return options;

  const blanks = Array.isArray(answer.blanks) ? answer.blanks : [];
  const blankOptions = blanks
    .map((item, index) => answerOptionFromItem(item, index, answerUnit))
    .filter((option): option is AnswerBindingOption => Boolean(option));
  if (blankOptions.length) return blankOptions;

  const values = Array.isArray(answer.values) ? answer.values : [];
  const valueOptions = values
    .map((item, index) => answerOptionFromItem(item, index, answerUnit))
    .filter((option): option is AnswerBindingOption => Boolean(option));
  if (valueOptions.length) return valueOptions;

  const value = answerValueText(answer.value);
  if (!value) return [];
  const unit = stringValue(answer.unit);
  return [{ index: 0, value, unit, label: answerOptionLabel(0, value, unit, "최종 정답"), ref: "answer.value" }];
}

function dedupeAnswerOptions(options: AnswerBindingOption[]): AnswerBindingOption[] {
  const seen = new Set<string>();
  return options.filter((option) => {
    const key = option.ref || `${option.index}:${option.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function answerOptionFromItem(item: unknown, index: number, fallbackUnit = ""): AnswerBindingOption | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    const value = answerValueText(item);
    return value ? { index, value, unit: fallbackUnit, label: answerOptionLabel(index, value, fallbackUnit) } : null;
  }
  const record = item as Record<string, unknown>;
  const value = answerValueText(record.value ?? record.expected ?? record.result ?? record.answer);
  if (!value) return null;
  const unit = stringValue(record.unit) || fallbackUnit;
  const ref = stringValue(record.slot_id) || stringValue(record.target_ref) || stringValue(record.ref) || stringValue(record.id) || `answer_key[${index}]`;
  const labelSource = stringValue(record.label) || stringValue(record.id) || stringValue(record.slot_id) || `답 ${index + 1}`;
  return { index, value, unit, ref, label: answerOptionLabel(index, value, unit, labelSource) };
}

function answerOptionLabel(index: number, value: string, unit = "", prefix = `답 ${index + 1}`): string {
  return `${prefix}: ${value}${unit ? ` ${unit}` : ""}`;
}

function answerValueText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(answerValueText).join("");
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["value", "expected", "result", "answer", "count", "text"]) {
      const text = answerValueText(record[key]);
      if (text) return text;
    }
  }
  return "";
}

function recordValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function stringValue(value: unknown): string {
  return typeof value === "string" && value.trim() ? value : "";
}

function defaultInputStyle(): InputStyle {
  return {
    font_size_mode: "auto",
    font_size_adjust: 0,
    min_font_size: 14,
    max_font_size: 52,
    font_weight: 700,
    horizontal_align: "center",
    vertical_align: "middle",
    padding: 6,
    text_color: "#222222",
  };
}

function isDragDrawPreset(preset: ShapePreset): boolean {
  return [
    "line",
    "arrow",
    "doubleArrow",
    "elbow",
    "elbowArrow",
    "elbowDoubleArrow",
    "curvedConnector",
    "curvedArrow",
    "curvedDoubleArrow",
    "curve",
    "freeformShape",
    "freeformScribble",
  ].includes(preset);
}

function shapePresetLabel(preset: ShapePreset): string {
  const labels: Partial<Record<ShapePreset, string>> = {
    rect: "사각형", circle: "원", triangle: "삼각형",
    line: "선분",
    arrow: "선 화살표",
    doubleArrow: "선 화살표: 양방향",
    elbow: "연결선: 꺾임",
    elbowArrow: "연결선: 꺾인 화살표",
    elbowDoubleArrow: "연결선: 꺾인 양쪽 화살표",
    curvedConnector: "연결선: 구부러짐",
    curvedArrow: "연결선: 구부러진 화살표",
    curvedDoubleArrow: "연결선: 구부러진 양쪽 화살표",
    curve: "곡선",
    freeformShape: "자유형: 도형",
    freeformScribble: "자유형: 자유 곡선",
    point: "점",
  };
  return labels[preset] ?? "도형";
}

function createShapeFromPreset(preset: ShapePreset, id: string): EditorShape {
  const x = 220;
  const y = 180;
  const stroke = ONS_MATH_TOKENS.light.ink;
  const fill = "#ffffff";
  const strokeWidth = 1.5;

  switch (preset) {
    case "line":
      return { id, type: "line", x, y, points: [0, 0, 220, 0], stroke, strokeWidth };
    case "arrow":
    case "doubleArrow":
    case "elbow":
    case "elbowArrow":
    case "elbowDoubleArrow":
    case "curvedConnector":
    case "curvedArrow":
    case "curvedDoubleArrow":
    case "curve": {
      const connectorKind = connectorKindForPreset(preset) ?? "straight";
      const end = { x: 180, y: connectorKind === "straight" ? 0 : 120 };
      return {
        id,
        type: "connector",
        kind: connectorKind,
        x,
        y,
        start: { x: 0, y: 0 },
        end,
        control: defaultConnectorControlFromDelta(connectorKind, end.x, end.y),
        ...connectorArrowForPreset(preset),
        stroke,
        strokeWidth,
      };
    }
    case "rect":
    case "flowProcess":
      return { id, type: "rect", x, y, width: 180, height: 96, fill, stroke, strokeWidth };
    case "roundRect":
      return { id, type: "rect", x, y, width: 180, height: 96, fill, stroke, strokeWidth, cornerRadius: 14 };
    case "point":
      return { id, type: "circle", x: x + 8, y: y + 8, radius: 6, fill: stroke, stroke, strokeWidth: 0 };
    case "circle":
      return { id, type: "circle", x: x + 70, y: y + 70, radius: 70, fill, stroke, strokeWidth };
    case "arc":
    case "semicircle":
    case "quarterArc":
      return {
        id,
        type: "path",
        x: x + 90,
        y: y + 60,
        offsetX: 90,
        offsetY: 60,
        d: pathForShapePreset(preset),
        width: 180,
        height: 120,
        fill: "none",
        stroke,
        strokeWidth,
      };
    default:
      return {
        id,
        type: "path",
        x,
        y,
        d: pathForShapePreset(preset),
        width: 180,
        height: 120,
        shapePreset: preset,
        adjustment: defaultShapeAdjustment(preset, 180, 120),
        fill: lineLikePreset(preset) ? "none" : fill,
        stroke,
        strokeWidth,
      };
  }
}

function createBaseTenBlockShape(
  kind: BaseTenBlockKind,
  id: string,
  fitInsertBox: (width: number, height: number, minWidth?: number, minHeight?: number) => { x: number; y: number; width: number; height: number },
): EditorShape {
  const dimensions = baseTenBlockDimensions(kind);
  const box = fitInsertBox(dimensions.width + dimensions.depth, dimensions.height + dimensions.depth, 12, 12);
  const scale = Math.min(
    box.width / (dimensions.width + dimensions.depth),
    box.height / (dimensions.height + dimensions.depth),
  );
  return {
    id,
    type: "baseTenBlock",
    kind,
    x: box.x,
    y: box.y,
    width: roundCanvasNumber(dimensions.width * scale),
    height: roundCanvasNumber(dimensions.height * scale),
    depth: roundCanvasNumber(dimensions.depth * scale),
    fill: ONS_MATH_TOKENS.light.baseTen.front,
    topFill: ONS_MATH_TOKENS.light.baseTen.top,
    sideFill: ONS_MATH_TOKENS.light.baseTen.side,
    stroke: ONS_MATH_TOKENS.light.baseTen.stroke,
    strokeWidth: 0.8,
  };
}

function baseTenBlockDimensions(kind: BaseTenBlockKind): { width: number; height: number; depth: number } {
  switch (kind) {
      case "thousand":
        return { width: 120, height: 120, depth: 84.85 };
      case "hundred":
        return { width: 120, height: 120, depth: 8.5 };
      case "ten":
      return { width: 12, height: 120, depth: 8.5 };
    case "one":
      return { width: 24, height: 24, depth: 16.97 };
  }
}

function defaultShapeAdjustment(preset: ShapePreset, width: number, height: number): { x: number; y: number } | undefined {
  if (preset === "triangle") return { x: width / 2, y: 8 };
  if (preset === "rightTriangle") return { x: width - 12, y: 12 };
  return undefined;
}

function selectionBounds(shapes: EditorShape[]): { x: number; y: number; width: number; height: number } {
  const bounds = shapes.map(shapeBoundsForScaling);
  const minX = Math.min(...bounds.map((bound) => bound.x));
  const minY = Math.min(...bounds.map((bound) => bound.y));
  const maxX = Math.max(...bounds.map((bound) => bound.x + bound.width));
  const maxY = Math.max(...bounds.map((bound) => bound.y + bound.height));
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

function shapeBoundsForScaling(shape: EditorShape): { x: number; y: number; width: number; height: number } {
  if (shape.type === "circle") {
    return { x: shape.x - shape.radius, y: shape.y - shape.radius, width: shape.radius * 2, height: shape.radius * 2 };
  }
  if (shape.type === "line") {
    const xs = shape.points.filter((_, index) => index % 2 === 0).map((point) => shape.x + point);
    const ys = shape.points.filter((_, index) => index % 2 === 1).map((point) => shape.y + point);
    const minX = Math.min(shape.x, ...xs);
    const minY = Math.min(shape.y, ...ys);
    const maxX = Math.max(shape.x, ...xs);
    const maxY = Math.max(shape.y, ...ys);
    return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
  }
  if (shape.type === "connector") {
    const points = [shape.start, shape.end, shape.control].filter(Boolean) as Array<{ x: number; y: number }>;
    const xs = points.map((point) => shape.x + point.x);
    const ys = points.map((point) => shape.y + point.y);
    const minX = Math.min(shape.x, ...xs);
    const minY = Math.min(shape.y, ...ys);
    const maxX = Math.max(shape.x, ...xs);
    const maxY = Math.max(shape.y, ...ys);
    return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
  }
  if (shape.type === "text") {
    return {
      x: shape.x,
      y: shape.y,
      width: shape.width ?? estimateTextWidth(shape.text, shape.fontSize),
      height: normalizedTextBoxHeight(shape.text, shape.fontSize, shape.width ?? estimateTextWidth(shape.text, shape.fontSize), shape.height, shape.lineHeight ?? 1.25, shape.fontFamily, Boolean(shape.interaction)),
    };
  }
  if (shape.type === "baseTenBlock") {
    const depth = naturalBaseTenDepth(shape);
    return { x: shape.x, y: shape.y, width: shape.width + depth, height: shape.height + depth };
  }
  if (shape.type === "table") {
    return { x: shape.x, y: shape.y, width: tableTotalWidth(shape), height: tableTotalHeight(shape) };
  }
  return { x: shape.x, y: shape.y, width: shape.width, height: shape.height };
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

function scaleShapeAround(shape: EditorShape, originX: number, originY: number, scale: number): EditorShape {
  const nextX = roundCanvasNumber(originX + (shape.x - originX) * scale);
  const nextY = roundCanvasNumber(originY + (shape.y - originY) * scale);
  const commonPatch = { x: nextX, y: nextY, offsetX: scaleOptional(shape.offsetX, scale), offsetY: scaleOptional(shape.offsetY, scale) };
  if (shape.type === "rect") {
    return { ...shape, ...commonPatch, width: scaledAtLeast(shape.width, scale, 6), height: scaledAtLeast(shape.height, scale, 6), cornerRadius: scaleOptional(shape.cornerRadius, scale) };
  }
  if (shape.type === "image") {
    return { ...shape, ...commonPatch, width: scaledAtLeast(shape.width, scale, 6), height: scaledAtLeast(shape.height, scale, 6) };
  }
  if (shape.type === "math") {
    return { ...shape, ...commonPatch, width: scaledAtLeast(shape.width, scale, 24), height: scaledAtLeast(shape.height, scale, 16), fontSize: scaleOptional(shape.fontSize, scale) };
  }
  if (shape.type === "baseTenBlock") {
    return { ...shape, ...commonPatch, width: scaledAtLeast(shape.width, scale, 6), height: scaledAtLeast(shape.height, scale, 6), depth: scaledAtLeast(shape.depth, scale, 0) };
  }
  if (shape.type === "table") {
    const resized = resizeTableProportionally(shape, tableTotalWidth(shape) * scale, tableTotalHeight(shape) * scale);
    return { ...resized, ...commonPatch };
  }
  if (shape.type === "interactiveWidget") {
    return { ...shape, ...commonPatch, width: scaledAtLeast(shape.width, scale, 80), height: scaledAtLeast(shape.height, scale, 60) };
  }
  if (shape.type === "circle") {
    return { ...shape, ...commonPatch, radius: scaledAtLeast(shape.radius, scale, 4) };
  }
  if (shape.type === "path") {
    return {
      ...shape,
      ...commonPatch,
      d: scalePathData(shape.d, scale, scale),
      width: scaledAtLeast(shape.width, scale, 1),
      height: scaledAtLeast(shape.height, scale, 1),
      adjustment: shape.adjustment
        ? { x: roundCanvasNumber(shape.adjustment.x * scale), y: roundCanvasNumber(shape.adjustment.y * scale) }
        : undefined,
    };
  }
  if (shape.type === "text") {
    return {
      ...shape,
      ...commonPatch,
      fontSize: scaledAtLeast(shape.fontSize, scale, 4),
      width: shape.width === undefined ? undefined : scaledAtLeast(shape.width, scale, 8),
      height: shape.height === undefined ? undefined : scaledAtLeast(shape.height, scale, 8),
    };
  }
  if (shape.type === "line") {
    return { ...shape, ...commonPatch, points: shape.points.map((point) => roundCanvasNumber(point * scale)), strokeWidth: scaleOptional(shape.strokeWidth, scale) };
  }
  if (shape.type === "connector") {
    return {
      ...shape,
      ...commonPatch,
      start: { x: roundCanvasNumber(shape.start.x * scale), y: roundCanvasNumber(shape.start.y * scale) },
      end: { x: roundCanvasNumber(shape.end.x * scale), y: roundCanvasNumber(shape.end.y * scale) },
      control: shape.control ? { x: roundCanvasNumber(shape.control.x * scale), y: roundCanvasNumber(shape.control.y * scale) } : undefined,
      strokeWidth: scaleOptional(shape.strokeWidth, scale),
    };
  }
  return shape;
}

function scaledAtLeast(value: number, scale: number, min: number): number {
  return roundCanvasNumber(Math.max(min, value * scale));
}

function scaleOptional(value: number | undefined, scale: number): number | undefined {
  return value === undefined ? undefined : roundCanvasNumber(value * scale);
}

function lineLikePreset(preset: ShapePreset): boolean {
  return (
    preset === "arrow" ||
    preset === "doubleArrow" ||
    preset === "elbow" ||
    preset === "elbowArrow" ||
    preset === "elbowDoubleArrow" ||
    preset === "curvedConnector" ||
    preset === "curvedArrow" ||
    preset === "curvedDoubleArrow" ||
    preset === "curve" ||
    preset === "freeformScribble" ||
    preset === "arc" ||
    preset === "semicircle" ||
    preset === "quarterArc"
  );
}

function pathForShapePreset(preset: ShapePreset): string {
  switch (preset) {
    case "arrow":
      return "M0 100 L160 20 M160 20 L112 18 M160 20 L136 62";
    case "doubleArrow":
      return "M20 100 L160 20 M20 100 L68 102 M20 100 L44 58 M160 20 L112 18 M160 20 L136 62";
    case "elbow":
      return "M20 20 L20 90 L160 90";
    case "arc":
      return "M10 82 A80 58 0 0 1 170 82";
    case "semicircle":
      return "M10 96 A80 80 0 0 1 170 96";
    case "quarterArc":
      return "M24 104 A80 80 0 0 1 104 24";
    case "triangle":
      return "M90 8 L172 112 L8 112 Z";
    case "rightTriangle":
      return "M20 10 L168 112 L20 112 Z";
    case "diamond":
    case "flowDecision":
      return "M90 6 L174 60 L90 114 L6 60 Z";
    case "pentagon":
      return "M90 6 L174 44 L142 114 L38 114 L6 44 Z";
    case "hexagon":
      return "M48 8 L132 8 L176 60 L132 112 L48 112 L4 60 Z";
    case "plus":
    case "mathPlus":
      return "M68 8 L112 8 L112 42 L166 42 L166 78 L112 78 L112 112 L68 112 L68 78 L14 78 L14 42 L68 42 Z";
    case "rightArrow":
      return "M8 42 L110 42 L110 12 L176 60 L110 108 L110 78 L8 78 Z";
    case "leftArrow":
      return "M172 42 L70 42 L70 12 L4 60 L70 108 L70 78 L172 78 Z";
    case "upArrow":
      return "M68 112 L68 48 L36 48 L90 8 L144 48 L112 48 L112 112 Z";
    case "downArrow":
      return "M68 8 L112 8 L112 72 L144 72 L90 112 L36 72 L68 72 Z";
    case "leftRightArrow":
      return "M4 60 L44 20 L44 42 L136 42 L136 20 L176 60 L136 100 L136 78 L44 78 L44 100 Z";
    case "mathMinus":
      return "M24 48 L156 48 L156 76 L24 76 Z";
    case "mathMultiply":
      return "M50 10 L90 48 L130 10 L164 44 L124 82 L164 120 L130 154 L90 116 L50 154 L16 120 L56 82 L16 44 Z";
    case "mathDivide":
      return "M24 50 L156 50 L156 76 L24 76 Z M78 8 A12 12 0 1 0 102 8 A12 12 0 1 0 78 8 M78 118 A12 12 0 1 0 102 118 A12 12 0 1 0 78 118";
    case "flowDocument":
      return "M8 12 L172 12 L172 88 C132 126 52 76 8 108 Z";
    case "flowDatabase":
      return "M16 28 C16 4 164 4 164 28 L164 92 C164 116 16 116 16 92 Z M16 28 C16 52 164 52 164 28";
    case "star":
      return "M90 6 L112 42 L154 42 L120 68 L134 112 L90 86 L46 112 L60 68 L26 42 L68 42 Z";
    case "burst":
      return "M90 4 L106 34 L144 14 L136 48 L178 54 L142 74 L166 110 L124 102 L108 132 L90 94 L66 132 L58 100 L16 110 L38 74 L2 54 L44 48 L36 14 L74 34 Z";
    case "ribbon":
      return "M10 24 L170 24 L148 60 L170 96 L10 96 L32 60 Z";
    case "calloutRect":
      return "M8 12 L172 12 L172 86 L112 86 L86 118 L94 86 L8 86 Z";
    case "calloutRound":
      return "M28 12 L152 12 Q172 12 172 32 L172 76 Q172 96 152 96 L112 96 L86 118 L94 96 L28 96 Q8 96 8 76 L8 32 Q8 12 28 12 Z";
    case "calloutOval":
      return "M8 52 C8 8 172 8 172 52 C172 96 8 96 8 52 Z M74 92 L52 118 L58 88";
    case "calloutCloud":
      return "M42 94 C10 94 6 60 34 52 C28 18 72 8 92 32 C116 4 164 22 154 58 C184 66 172 100 132 96 L104 96 L82 120 L88 96 Z";
    default:
      return "M8 12 L172 12 L172 108 L8 108 Z";
  }
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function applyAutoSizing(nextShape: EditorShape, previousShape: EditorShape): EditorShape {
  if (nextShape.type === "text" && previousShape.type === "text") return applyAutoTextSizing(nextShape, previousShape);
  if (nextShape.type === "math" && previousShape.type === "math") return applyAutoMathSizing(nextShape, previousShape);
  return nextShape;
}

function applyAutoTextSizing(nextShape: Extract<EditorShape, { type: "text" }>, previousShape: Extract<EditorShape, { type: "text" }>): EditorShape {
  if (
    nextShape.text === previousShape.text &&
    nextShape.fontSize === previousShape.fontSize &&
    nextShape.fontFamily === previousShape.fontFamily &&
    nextShape.width === previousShape.width &&
    nextShape.lineHeight === previousShape.lineHeight
  ) {
    return nextShape;
  }
  const isTextBox = nextShape.sourceKind === "text_box";
  if (isTextBox) {
    const width = normalizedTextBoxWidth(
      nextShape.text,
      nextShape.fontSize,
      nextShape.width ?? autoTextWidth(nextShape.text, nextShape.fontSize),
      nextShape.align ?? "left",
    );
    return {
      ...nextShape,
      sourceKind: "text_box",
      width,
      height: normalizedTextBoxHeight(nextShape.text, nextShape.fontSize, width, nextShape.height, nextShape.lineHeight ?? 1.25, nextShape.fontFamily, Boolean(nextShape.interaction)),
    };
  }
  return {
    ...nextShape,
    width: nextShape.width ?? autoTextWidth(nextShape.text, nextShape.fontSize),
    height: normalizedTextBoxHeight(nextShape.text, nextShape.fontSize, nextShape.width ?? autoTextWidth(nextShape.text, nextShape.fontSize), nextShape.height, nextShape.lineHeight ?? 1.25, nextShape.fontFamily, Boolean(nextShape.interaction)),
  };
}

function applyAutoMathSizing(nextShape: Extract<EditorShape, { type: "math" }>, previousShape: Extract<EditorShape, { type: "math" }>): EditorShape {
  if (nextShape.latex === previousShape.latex && nextShape.fontSize === previousShape.fontSize) return nextShape;
  const fontSize = nextShape.fontSize ?? 28;
  const fractionSize = fractionMathSize(nextShape.latex, fontSize, KONVA_PREVIEW_FONT_FAMILY);
  if (!fractionSize) return nextShape;
  return {
    ...nextShape,
    width: fractionSize.width,
    height: fractionSize.height,
  };
}

function autoTextWidth(text: string, fontSize: number): number {
  const longestLine = text.split(/\n/g).reduce((longest, line) => (line.length > longest.length ? line : longest), "");
  return Math.min(860, Math.ceil(estimateTextWidth(longestLine || text, fontSize) + fontSize * 0.6));
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read file as data URL."));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

function loadImageSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve({ width: image.naturalWidth || image.width, height: image.naturalHeight || image.height });
    image.onerror = () => reject(new Error("Could not load image."));
    image.src = src;
  });
}

function fitImageSize(width: number, height: number, maxWidth: number, maxHeight: number): { width: number; height: number } {
  if (!width || !height) return { width: 180, height: 120 };
  const scale = Math.min(maxWidth / width, maxHeight / height, 1);
  return {
    width: Math.max(12, Math.round(width * scale)),
    height: Math.max(12, Math.round(height * scale)),
  };
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName.toLowerCase();
  return tagName === "input" || tagName === "textarea" || tagName === "select" || target.isContentEditable;
}

function isArrowKey(key: string): boolean {
  return key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown";
}

function arrowKeyDelta(key: string, distance: number): { dx: number; dy: number } {
  switch (key) {
    case "ArrowLeft":
      return { dx: -distance, dy: 0 };
    case "ArrowRight":
      return { dx: distance, dy: 0 };
    case "ArrowUp":
      return { dx: 0, dy: -distance };
    case "ArrowDown":
      return { dx: 0, dy: distance };
    default:
      return { dx: 0, dy: 0 };
  }
}

function promptInteger(label: string, fallback: number, min: number, max: number): number | null {
  const raw = window.prompt(label, String(fallback));
  if (raw === null) return null;
  const value = Math.round(Number(raw));
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}
