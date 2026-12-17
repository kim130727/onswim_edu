import { language, useUi } from "../editorLanguage";
import {
  captureProblemViewScreenshot,
  MAX_REVIEW_SCREENSHOT_BYTES,
  MAX_REVIEW_SCREENSHOTS,
  ProgressButton,
  ReviewNoteSuggestions,
} from "@modu/student-renderer";
import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { EditorRequestError } from "../api/editorApi";
import { editorAuthHeaders, sessionToken, storeToken } from "../auth/session";
import { ApiError, TeacherApi } from "../teacher/api";
import {
  attachReviewScreenshot,
  editReview,
  exportReviewForAi,
  getCachedReviewHistory,
  loadReviewAdmin,
  loadReviewHistory,
  saveReviewAdmin,
  verdictLabels,
  type ReviewAdminData,
  type ReviewAiExportResult,
  type ReviewHistory,
  type ReviewScreenshot,
  type ReviewSummary,
  type ReviewWorkflowAction,
  type ReviewWorkflowStatus,
} from "../api/reviewApi";
import type { PreviewViewport } from "./PreviewViewportTabs";
import { ReviewerAvatar, ReviewerReportDialog } from "./ReviewerReportDialog";
import { ReviewVerdictPicker } from "./ReviewVerdictPicker";
import "./ReviewPanel.css";

const LAYOUT_BADGE_LABELS: Record<ReviewScreenshot["layout_type"], string> = {
  desktop: "PC · 유형 1",
  tablet: "태블릿 · 유형 2",
  mobile: "모바일 · 유형 3",
};

function layoutToPreviewViewport(layout: ReviewScreenshot["layout_type"]): PreviewViewport {
  if (layout === "mobile") return "mobile";
  if (layout === "tablet") return "tablet";
  return "full";
}

function AuthenticatedScreenshotImg({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const ui = useUi();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setBlobUrl(null);
    setFailed(false);

    void fetch(src, {
      credentials: "same-origin",
      headers: editorAuthHeaders(),
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [src]);

  if (failed) return <span className="editor-review-shot-fallback">{ui("이미지 로드 실패")}</span>;
  if (!blobUrl) return <span className="editor-review-shot-fallback">{ui("불러오는 중…")}</span>;
  return <img src={blobUrl} alt={alt} className={className} />;
}

const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" });
const authApi = new TeacherApi();

function reviewAccessError(reason: unknown) {
  if (!(reason instanceof EditorRequestError)) return String(reason);
  if (reason.status === 403 || reason.status === 404) return "이 문항의 검토 기록을 볼 수 있는 교사 또는 관리자 권한을 확인해 주세요.";
  return reason.message.replace(/^HTTP \d+: /, "");
}

export function ReviewWorkflowControls({
  status,
  isAdmin,
  busy,
  onAction,
}: {
  status: ReviewWorkflowStatus;
  isAdmin: boolean;
  busy: boolean;
  onAction: (action: ReviewWorkflowAction) => void;
}) {
  const ui = useUi();
  const hint =
    status === "fixed_pending_deploy"
      ? "파란불 상태입니다. 검토자가 확인 후 합격을 저장하면 자동으로 최종 확정됩니다."
      : status === "approved"
        ? "최종 확정된 문항입니다. 필요 시 미진행 또는 개선 필요 상태로 다시 변경할 수 있습니다."
        : "수정 후 파란불(재검토 요청)을 켜거나, 완료된 문항을 최종 확정할 수 있습니다.";

  return (
    <div className="editor-workflow-bar" role="group" aria-label={ui("문항 진행 상태")}>
      <div className="editor-workflow-head">
        <span className="editor-workflow-label">{ui("진행 상태")}</span>
        {status === "fixed_pending_deploy" ? (
          <span className="editor-workflow-badge is-blue">
            <i className="editor-workflow-dot is-blue" aria-hidden="true" />{ui("수정완료 · 재검토 대기")}</span>
        ) : status === "approved" ? (
          <span className="editor-workflow-badge is-approved">
            <i className="editor-workflow-dot is-approved" aria-hidden="true" />{ui("최종 확정")}</span>
        ) : (
          <span className="editor-workflow-badge is-open">{ui("검토 진행중")}</span>
        )}
      </div>
      <p className="editor-workflow-hint">{hint}</p>
      <div className="editor-workflow-actions">
        {status !== "fixed_pending_deploy" && status !== "approved" && (
          <button
            type="button"
            className="editor-workflow-btn is-blue"
            disabled={busy}
            title="문항을 수정한 뒤 파란불로 표시해 검토자에게 최우선 재검토를 요청합니다."
            onClick={() => onAction("mark_fixed")}
          >
            <i className="editor-workflow-dot is-blue" aria-hidden="true" />{ui("수정완료 (파란불)")}</button>
        )}
        {isAdmin && status !== "approved" && (
          <button
            type="button"
            className="editor-workflow-btn is-approved"
            disabled={busy}
            title="추가 검토 없이 문항을 최종 확정(검토 마감) 상태로 완료 처리합니다."
            onClick={() => onAction("approve")}
          >
            <i className="editor-workflow-dot is-approved" aria-hidden="true" />{ui("최종 확정")}</button>
        )}
        {status === "fixed_pending_deploy" && (
          <button
            type="button"
            className="editor-workflow-btn is-reset"
            disabled={busy}
            title="파란불을 해제하고 기본 신호등 상태로 되돌립니다."
            onClick={() => onAction("reopen")}
          >{ui("상태 되돌리기")}</button>
        )}
        {isAdmin && status === "approved" && (
          <>
            <button
              type="button"
              className="editor-workflow-btn is-reset"
              disabled={busy}
              title="최종 확정을 해제하고 현재 버전 검토를 초기화해 미진행(회색) 상태로 되돌립니다."
              onClick={() => onAction("reopen_unreviewed")}
            >{ui("미진행으로 변경")}</button>
            <button
              type="button"
              className="editor-workflow-btn is-reset"
              disabled={busy}
              title="최종 확정을 해제하고 개선 필요(노란색) 상태로 전환해 재검토를 진행합니다."
              onClick={() => onAction("reopen_improve")}
            >{ui("개선 필요로 변경")}</button>
          </>
        )}
      </div>
    </div>
  );
}

export function ReviewTrafficLight({
  summary,
  compact = false,
  prefix,
  onClick,
  title,
}: {
  summary?: ReviewSummary | null;
  compact?: boolean;
  prefix?: string;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  title?: string;
}) {
  const fail = summary?.fail ?? 0;
  const improve = summary?.improve ?? 0;
  const pass = summary?.pass ?? 0;
  const total = fail + improve + pass;
  const scopePrefix = prefix ? `${prefix} ` : "";
  const tooltip =
    title ??
    (total > 0
      ? `${scopePrefix}검토 투표: 불량 ${fail} · 개선 필요 ${improve} · 합격 ${pass} (클릭하여 검토 내용 보기)`
      : `${scopePrefix}검토 내용 보기 (아직 투표 없음)`);

  const content = (
    <>
      {prefix && <span className="review-traffic-prefix">{prefix}</span>}
      <span className={`review-lamp is-red${fail > 0 ? " is-on" : ""}`} aria-label={`불량 ${fail}표`}>
        <i className="review-lamp-dot" aria-hidden="true" />
        {(!compact || fail > 0) && <span>{fail}</span>}
      </span>
      <span className={`review-lamp is-yellow${improve > 0 ? " is-on" : ""}`} aria-label={`개선 필요 ${improve}표`}>
        <i className="review-lamp-dot" aria-hidden="true" />
        {(!compact || improve > 0) && <span>{improve}</span>}
      </span>
      <span className={`review-lamp is-green${pass > 0 ? " is-on" : ""}`} aria-label={`합격 ${pass}표`}>
        <i className="review-lamp-dot" aria-hidden="true" />
        {(!compact || pass > 0) && <span>{pass}</span>}
      </span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={`review-traffic-light${compact ? " is-compact" : ""}${total === 0 ? " is-empty" : ""}`}
        title={tooltip}
        onClick={onClick}
      >
        {content}
      </button>
    );
  }
  return (
    <span className={`review-traffic-light${compact ? " is-compact" : ""}${total === 0 ? " is-empty" : ""}`} title={tooltip}>
      {content}
    </span>
  );
}

export function ProblemReviewModal({
  problemId,
  problemLabel,
  summary,
  isAdmin = false,
  refreshVersion,
  onChange,
  onClose,
}: {
  problemId: string;
  problemLabel: string;
  summary?: ReviewSummary | null;
  isAdmin?: boolean;
  refreshVersion: number;
  onChange: () => void;
  onClose: () => void;
}) {
  const ui = useUi();
  const [signedIn, setSignedIn] = useState(() => Boolean(sessionToken()));
  const requireSignIn = useCallback(() => { storeToken(""); setSignedIn(false); }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="review-modal-backdrop" role="dialog" aria-modal="true" aria-label={ui("문항 검토 내용")} onClick={onClose}>
      <div className="review-modal-dialog" onClick={(event) => event.stopPropagation()}>
        <header className="review-modal-header">
          <div className="review-modal-title-group">
            <h3>{problemLabel || ui("문항 검토 내용")}</h3>
            <ReviewTrafficLight summary={summary} />
          </div>
          <button type="button" className="review-modal-close" aria-label={ui("닫기")} onClick={onClose}>×</button>
        </header>
        <div className="review-modal-body">
          {!signedIn ? (
            <div className="review-modal-signin">
              <ReviewSignIn onSuccess={() => { setSignedIn(true); onChange(); }} />
            </div>
          ) : !problemId ? (
            <p className="review-admin-empty">좌측 문제 탐색에서 문항을 먼저 선택해 주세요.</p>
          ) : (
            <ReviewHistoryPanel
              key={problemId}
              problemId={problemId}
              isAdmin={isAdmin}
              refreshVersion={refreshVersion}
              onChange={onChange}
              onUnauthorized={requireSignIn}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export function ReviewPanel({
  problemId,
  summary,
  isAdmin,
  refreshVersion,
  hasUnsavedChanges = false,
  verdict,
  onVerdictChange,
  reviewNote,
  onReviewNoteChange,
  parentSaving = false,
  parentStatus = "",
  parentError = "",
  onUnifiedSave,
  onSaveAndBuild,
  onChange,
  onOpenAdminWorkspace,
  onPreviewViewport,
}: {
  problemId: string;
  summary?: ReviewSummary | null;
  isAdmin: boolean;
  refreshVersion: number;
  hasUnsavedChanges?: boolean;
  verdict?: keyof typeof verdictLabels | null;
  onVerdictChange?: (next: keyof typeof verdictLabels | null) => void;
  reviewNote?: string;
  onReviewNoteChange?: (next: string) => void;
  parentSaving?: boolean;
  parentStatus?: string;
  parentError?: string;
  onUnifiedSave?: () => Promise<boolean>;
  onSaveAndBuild?: () => Promise<boolean>;
  onChange: (updatedSummary?: ReviewSummary) => void;
  onOpenAdminWorkspace?: () => void;
  onPreviewViewport?: (viewport: PreviewViewport) => void;
}) {
  const ui = useUi();
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const requireSignIn = useCallback(() => { storeToken(""); setNeedsSignIn(true); }, []);
  return <section className="editor-review-panel" role="tabpanel" aria-label={ui("검토 기록")}>
    {(!needsSignIn && (summary || (isAdmin && onOpenAdminWorkspace))) && (
      <div className="editor-review-actions editor-review-overview">
        <ReviewTrafficLight summary={summary} />
        {isAdmin && onOpenAdminWorkspace && (
          <button type="button" onClick={onOpenAdminWorkspace}>{ui("검토 관리 ↗")}</button>
        )}
      </div>
    )}
    {needsSignIn ? <ReviewSignIn onSuccess={() => { setNeedsSignIn(false); onChange(); }} />
      : problemId ? <ReviewHistoryPanel key={problemId} problemId={problemId} isAdmin={isAdmin} refreshVersion={refreshVersion} hasUnsavedChanges={hasUnsavedChanges} verdict={verdict} onVerdictChange={onVerdictChange} reviewNote={reviewNote} onReviewNoteChange={onReviewNoteChange} parentSaving={parentSaving} parentStatus={parentStatus} parentError={parentError} onUnifiedSave={onUnifiedSave} onSaveAndBuild={onSaveAndBuild} onChange={onChange} onUnauthorized={requireSignIn} onPreviewViewport={onPreviewViewport} />
        : <p>{ui("문제 탐색에서 문항을 열어 주세요.")}</p>}
  </section>;
}

export function ReviewAdminWorkspace({ onChange, onClose, children }: {
  onChange: () => void; onClose: () => void;
  children?: React.ReactNode;
}) {
  const ui = useUi();
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const requireSignIn = useCallback(() => { storeToken(""); setNeedsSignIn(true); }, []);
  return (
    <section className="review-admin-workspace" aria-label={ui("검토 관리")}>
      <header className="review-admin-header">
        <div>
          <h2>{ui("검토 관리")}</h2>
          <p>{ui("검토자를 초대·등록하고 전체 또는 선택한 문항을 배정해 검토를 요청합니다.")}</p>
        </div>
        <div className="review-admin-header-actions">
          <button type="button" onClick={onClose}>{ui("편집으로 돌아가기")}</button>
        </div>
      </header>
      <div className="review-admin-body">
        {children}
        {needsSignIn ? (
          <div className="review-admin-signin-card">
            <ReviewSignIn onSuccess={() => { setNeedsSignIn(false); onChange(); }} />
          </div>
        ) : (
          <ReviewAdmin onChange={onChange} onUnauthorized={requireSignIn} />
        )}
      </div>
    </section>
  );
}

function ReviewSignIn({ onSuccess }: { onSuccess: () => void }) {
  const ui = useUi();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewer, setReviewer] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await authApi.signIn(String(data.get("username") ?? "").trim(), String(data.get("password") ?? ""), reviewer);
      onSuccess();
    } catch (reason) {
      setError(reason instanceof ApiError && [400, 401].includes(reason.status)
        ? ui("아이디와 비밀번호를 확인해 주세요.") : reason instanceof Error ? reason.message : ui("로그인하지 못했습니다."));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <h3>{ui("검토 기록 로그인")}</h3>
    <p>교사 또는 관리자 계정으로 로그인해 주세요. 관리자는 검토자도 초대할 수 있습니다.</p>
    <button type="button" aria-pressed={reviewer} disabled={busy} onClick={() => { setReviewer(!reviewer); setError(""); }}>
      {reviewer ? ui("기존 교사·관리자 계정 사용") : ui("검토앱 계정으로 로그인")}
    </button>
    <form key={String(reviewer)} onSubmit={submit}>
      <label>{reviewer ? ui("검토앱 이메일") : ui("아이디 또는 이메일")}<input type={reviewer ? "email" : "text"} name="username" autoComplete="username" required /></label>
      <label>{ui("비밀번호")}<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p role="alert">{error}</p>}
      <button className="editor-review-primary" disabled={busy}>{busy ? ui("로그인 중…") : ui("로그인")}</button>
    </form>
  </>;
}

function ReviewHistoryPanel({
  problemId,
  isAdmin = false,
  refreshVersion,
  hasUnsavedChanges = false,
  verdict: controlledVerdict,
  onVerdictChange,
  reviewNote: controlledReviewNote,
  onReviewNoteChange,
  parentSaving = false,
  parentStatus = "",
  parentError = "",
  onUnifiedSave,
  onSaveAndBuild,
  onChange,
  onUnauthorized,
  onPreviewViewport,
}: {
  problemId: string;
  isAdmin?: boolean;
  refreshVersion: number;
  hasUnsavedChanges?: boolean;
  verdict?: keyof typeof verdictLabels | null;
  onVerdictChange?: (next: keyof typeof verdictLabels | null) => void;
  reviewNote?: string;
  onReviewNoteChange?: (next: string) => void;
  parentSaving?: boolean;
  parentStatus?: string;
  parentError?: string;
  onUnifiedSave?: () => Promise<boolean>;
  onSaveAndBuild?: () => Promise<boolean>;
  onChange: (updatedSummary?: ReviewSummary) => void;
  onUnauthorized: () => void;
  onPreviewViewport?: (viewport: PreviewViewport) => void;
}) {
  const ui = useUi();
  const locale = language.useLocale();
  const [data, setData] = useState<ReviewHistory>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [localBusy, setLocalBusy] = useState(false);
  const [localVerdict, setLocalVerdict] = useState<keyof typeof verdictLabels | null>(null);
  const [localReviewNote, setLocalReviewNote] = useState("");
  const verdict = controlledVerdict !== undefined ? controlledVerdict : localVerdict;
  const setVerdict = onVerdictChange ?? setLocalVerdict;
  const reviewNote = controlledReviewNote !== undefined ? controlledReviewNote : localReviewNote;
  const setReviewNote = onReviewNoteChange ?? setLocalReviewNote;
  const busy = localBusy || parentSaving;
  const setBusy = setLocalBusy;
  const displayError = error || parentError;
  const displayStatus = status || parentStatus;
  const [exportingId, setExportingId] = useState<number | "all" | null>(null);
  const [aiExport, setAiExport] = useState<ReviewAiExportResult | null>(null);
  const [lightboxShot, setLightboxShot] = useState<ReviewScreenshot | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [editingRecordId, setEditingRecordId] = useState<number | null>(null);
  const [editingRecordNote, setEditingRecordNote] = useState("");
  const [reload, setReload] = useState(0);
  const [pendingShots, setPendingShots] = useState<Array<{
    id: string;
    blob: Blob;
    extension: "webp" | "png";
    previewUrl: string;
    containerWidth: number;
    viewportWidth: number;
    viewportHeight: number;
    devicePixelRatio: number;
  }>>([]);
  const [capturingShot, setCapturingShot] = useState(false);
  const shotFileInputRef = useRef<HTMLInputElement | null>(null);
  const lastVersionRef = useRef({ refreshVersion, reload });

  useEffect(() => {
    setPendingShots((prev) => {
      prev.forEach((shot) => URL.revokeObjectURL(shot.previewUrl));
      return [];
    });
  }, [problemId]);

  const removePendingShot = (id: string) => {
    setPendingShots((prev) => {
      const target = prev.find((shot) => shot.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((shot) => shot.id !== id);
    });
  };

  const addBlobAsPendingShot = (
    blob: Blob,
    extension: "webp" | "png",
    dims?: { containerWidth: number; viewportWidth: number; viewportHeight: number; devicePixelRatio: number },
  ) => {
    if (blob.size > MAX_REVIEW_SCREENSHOT_BYTES) {
      setError(ui("스크린샷이 1.5MiB를 초과했습니다."));
      return;
    }
    const dpr = Math.min(6, Math.max(0.5, dims?.devicePixelRatio ?? (window.devicePixelRatio || 1)));
    const cw = Math.max(1, Math.min(10000, Math.round(dims?.containerWidth ?? window.innerWidth)));
    const vw = Math.max(1, Math.min(10000, Math.round(dims?.viewportWidth ?? window.innerWidth)));
    const vh = Math.max(1, Math.min(10000, Math.round(dims?.viewportHeight ?? window.innerHeight)));
    const previewUrl = URL.createObjectURL(blob);
    setPendingShots((prev) => {
      if (prev.length >= MAX_REVIEW_SCREENSHOTS) {
        URL.revokeObjectURL(previewUrl);
        setError(ui("스크린샷은 최대 3장까지 첨부할 수 있습니다."));
        return prev;
      }
      return [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          blob,
          extension,
          previewUrl,
          containerWidth: cw,
          viewportWidth: vw,
          viewportHeight: vh,
          devicePixelRatio: dpr,
        },
      ];
    });
    setError("");
  };

  async function captureCurrentEditorScreen() {
    if (capturingShot || busy || pendingShots.length >= MAX_REVIEW_SCREENSHOTS) return;
    setCapturingShot(true);
    setError("");
    try {
      const target = (
        document.querySelector(".konvajs-content")
        ?? document.querySelector(".editor-source-workspace")
      ) as HTMLElement | null;
      if (!target) {
        throw new Error(ui("캡처할 편집 화면을 찾지 못했습니다."));
      }
      const { toCanvas } = await import("html-to-image");
      await document.fonts.ready;
      const rect = target.getBoundingClientRect();
      const shot = await captureProblemViewScreenshot(target, toCanvas, {
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height)),
        backgroundColor: getComputedStyle(target).backgroundColor || "#ffffff",
      });
      addBlobAsPendingShot(shot.blob, shot.extension === "png" ? "png" : "webp", {
        containerWidth: shot.containerWidth,
        viewportWidth: shot.viewportWidth,
        viewportHeight: shot.viewportHeight,
        devicePixelRatio: shot.devicePixelRatio,
      });
      setStatus(ui("현재 화면을 캡처했습니다. 저장을 누르면 검토 기록에 함께 첨부됩니다."));
    } catch (reason) {
      setError((reason instanceof Error ? reason.message : String(reason)).replace(/^HTTP \d+: /, ""));
    } finally {
      setCapturingShot(false);
    }
  }

  async function handleShotFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      if (file.type !== "image/png" && file.type !== "image/webp") {
        setError(ui("PNG 또는 WebP 이미지만 첨부할 수 있습니다."));
        continue;
      }
      addBlobAsPendingShot(file, file.type === "image/webp" ? "webp" : "png");
    }
    if (shotFileInputRef.current) shotFileInputRef.current.value = "";
  }

  function handleNotePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type === "image/png" || item.type === "image/webp") {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          addBlobAsPendingShot(file, item.type === "image/webp" ? "webp" : "png");
          setStatus(ui("클립보드 스크린샷을 첨부 대기열에 추가했습니다."));
        }
      }
    }
  }

  async function uploadPendingShotsToLatestRecord(): Promise<number> {
    if (pendingShots.length === 0) return 0;
    const fresh = await loadReviewHistory(problemId, { force: true });
    const latestRecord = fresh.records.find(
      (record) => record.submitted_at && record.version === fresh.published?.version,
    );
    if (!latestRecord) {
      setError(ui("스크린샷을 첨부할 최신 배포 버전의 검토 기록을 찾지 못했습니다."));
      return 0;
    }
    let uploaded = 0;
    for (const shot of pendingShots) {
      const form = new FormData();
      form.set("image", shot.blob, `editor-review.${shot.extension}`);
      form.set("review_id", String(latestRecord.id));
      form.set("container_width", String(shot.containerWidth));
      form.set("viewport_width", String(shot.viewportWidth));
      form.set("viewport_height", String(shot.viewportHeight));
      form.set("device_pixel_ratio", String(shot.devicePixelRatio));
      await attachReviewScreenshot(problemId, form);
      uploaded += 1;
    }
    setPendingShots((prev) => {
      prev.forEach((shot) => URL.revokeObjectURL(shot.previewUrl));
      return [];
    });
    setReload((value) => value + 1);
    onChange();
    return uploaded;
  }

  const changeReviewNote = (note: string) => {
    setReviewNote(note);
    setStatus("");
    setError("");
  };

  useEffect(() => {
    const force =
      lastVersionRef.current.refreshVersion !== refreshVersion ||
      lastVersionRef.current.reload !== reload;
    lastVersionRef.current = { refreshVersion, reload };

    const controller = new AbortController();
    setError("");
    const cached = force ? undefined : getCachedReviewHistory(problemId);
    setData(cached);
    if (cached) return () => { controller.abort(); };

    void loadReviewHistory(problemId, { signal: controller.signal, force })
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((reason) => {
        if (controller.signal.aborted) return;
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
        else setError(reviewAccessError(reason));
      });
    return () => { controller.abort(); };
  }, [problemId, refreshVersion, reload, onUnauthorized]);

  async function save(recordId: number, action: "note" | "retest") {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const operation = action === "note" ? { action, note: notes[recordId] ?? "" } as const
        : { action, version: data?.published?.version ?? "" } as const;
      await editReview(problemId, { review_id: recordId, ...operation });
      if (action === "note") setNotes((previous) => ({ ...previous, [recordId]: "" }));
      setStatus(action === "note" ? ui("수정 메모를 저장했습니다.") : ui("재검토를 요청했습니다."));
      setReload((value) => value + 1);
      onChange();
      return true;
    } catch (reason) {
      if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
      else setError(reviewAccessError(reason));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveEditedReviewNote(recordId: number) {
    const trimmed = editingRecordNote.trim();
    if (!trimmed) return false;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await editReview(problemId, { review_id: recordId, action: "edit_note", note: trimmed });
      setEditingRecordId(null);
      setEditingRecordNote("");
      setStatus(ui("검토의견을 보강·수정했습니다."));
      setReload((value) => value + 1);
      onChange();
      return true;
    } catch (reason) {
      if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
      else setError(reviewAccessError(reason));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveWorkflow(action: ReviewWorkflowAction) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const result = await editReview(problemId, { action });
      const deletedCount = result.deleted_screenshots ?? 0;
      setStatus(
        action === "mark_fixed"
          ? "파란불(수정완료 · 재검토 대기)로 변경했습니다. (스크린샷은 최종 확정 전까지 보관됩니다.)"
          : action === "approve"
            ? deletedCount > 0
              ? `문항을 최종 확정(검토 마감)했고, 첨부 스크린샷 ${deletedCount}장을 자동 삭제했습니다.`
              : ui("문항을 최종 확정(검토 마감)했습니다.")
            : action === "reopen_unreviewed"
              ? "최종 확정을 해제하고 미진행(회색) 상태로 변경했습니다."
              : action === "reopen_improve"
                ? "최종 확정을 해제하고 개선 필요(노란색) 상태로 변경했습니다."
                : ui("검토 진행중 상태로 되돌렸습니다."),
      );
      setReload((value) => value + 1);
      onChange(result.summary);
    } catch (reason) {
      if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
      else setError(reviewAccessError(reason));
    } finally {
      setBusy(false);
    }
  }

  async function runAiExport(reviewId?: number) {
    setExportingId(reviewId ?? "all");
    setError("");
    setStatus("");
    try {
      const result = await exportReviewForAi(problemId, reviewId);
      setAiExport(result);
      let copied = false;
      try {
        await navigator.clipboard.writeText(result.prompt);
        copied = true;
      } catch {
        copied = false;
      }
      setStatus(
        copied
          ? `AI 수정용 파일(${result.files.length}개 스크린샷)을 저장하고 프롬프트를 클립보드에 복사했습니다.`
          : `AI 수정용 파일(${result.files.length}개 스크린샷)을 저장했습니다. 아래 프롬프트를 복사해 AI에게 전달해 주세요.`,
      );
    } catch (reason) {
      if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
      else setError(reviewAccessError(reason));
    } finally {
      setExportingId(null);
    }
  }

  const canSaveVerdict = Boolean(verdict && (verdict === "pass" || reviewNote.trim()));

  async function saveVerdict(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((!canSaveVerdict && !hasUnsavedChanges && pendingShots.length === 0) || busy) return;
    if (!canSaveVerdict && !hasUnsavedChanges && pendingShots.length > 0) {
      setBusy(true);
      setError("");
      setStatus("");
      try {
        const count = await uploadPendingShotsToLatestRecord();
        if (count > 0) setStatus(ui(`스크린샷 ${count}장을 최근 검토 기록에 첨부했습니다.`));
      } catch (reason) {
        setError(reviewAccessError(reason));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (onUnifiedSave) {
      setError("");
      setStatus("");
      const saved = await onUnifiedSave();
      if (saved && pendingShots.length > 0) {
        setBusy(true);
        try {
          const count = await uploadPendingShotsToLatestRecord();
          if (count > 0) setStatus(ui(`검토와 스크린샷 ${count}장을 저장했습니다.`));
        } catch (reason) {
          setError(reviewAccessError(reason));
        } finally {
          setBusy(false);
        }
      }
      return;
    }
    if (!verdict || !canSaveVerdict) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      let savedAndBuilt = false;
      if (hasUnsavedChanges && onSaveAndBuild) {
        savedAndBuilt = await onSaveAndBuild();
        if (!savedAndBuilt) {
          setError(ui("편집·정답 저장 및 화면 반영에 실패해 검토를 저장하지 못했습니다."));
          return;
        }
      }
      const result = await editReview(problemId, { action: "verdict", verdict, note: reviewNote.trim() });
      if (pendingShots.length > 0) {
        await uploadPendingShotsToLatestRecord();
      }
      setVerdict(null);
      setReviewNote("");
      setStatus(savedAndBuilt ? ui("저장·화면 반영 및 검토 저장 완료") : ui("검토 저장 완료"));
      setReload((value) => value + 1);
      onChange(result.summary);
    } catch (reason) {
      if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
      else setError(reviewAccessError(reason));
    } finally {
      setBusy(false);
    }
  }

  const wfStatus = data?.workflow_status ?? "open";

  return <>
    <header className="editor-review-heading">
      <h3>{ui("문항 검토 이력")}</h3>
      <div className="editor-review-actions">
        {!data?.read_only && <button type="button" disabled={busy || exportingId !== null || !data?.records?.length} onClick={() => void runAiExport()}>
          {exportingId === "all" ? ui("내보내는 중…") : ui("AI 수정용 내보내기")}
        </button>}
        <button type="button" disabled={busy} onClick={() => setReload((value) => value + 1)}>{ui("새로고침")}</button>
      </div>
    </header>
    {aiExport && (
      <div className="editor-review-ai-export">
        <div className="editor-review-ai-export-head">
          <strong>{ui("AI 수정 컨텍스트 저장됨")}</strong>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(aiExport.prompt).then(
                () => setStatus("AI 수정 프롬프트를 클립보드에 복사했습니다."),
                () => setError("클립보드 복사에 실패했습니다. 아래 텍스트를 직접 복사해 주세요."),
              );
            }}
          >{ui("프롬프트 다시 복사")}</button>
        </div>
        <small>{ui("저장 폴더: ")}<code>{aiExport.export_dir}</code></small>
        {aiExport.warnings.length > 0 && <small className="editor-review-ai-warn">{aiExport.warnings.join(" · ")}</small>}
        <details>
          <summary>{ui("복사된 AI 프롬프트 보기")}</summary>
          <pre className="editor-review-ai-prompt">{aiExport.prompt}</pre>
        </details>
      </div>
    )}
    {data && !data.read_only && (
      <ReviewWorkflowControls
        status={wfStatus}
        isAdmin={isAdmin}
        busy={busy}
        onAction={(action) => void saveWorkflow(action)}
      />
    )}
    {data && !data.read_only && (
      <form className="editor-review-verdict-form ux u295" onSubmit={(event) => void saveVerdict(event)}>
        <ReviewVerdictPicker value={verdict} disabled={busy} onChange={(value) => {
          setVerdict(value);
          setStatus("");
          setError("");
        }} />
        <label className="editor-review-verdict-note">
          <span>{ui("검토 메모 ")}{verdict && verdict !== "pass" ? ui("(필수)") : ""}</span>
          <textarea
            rows={3}
            maxLength={4000}
            value={reviewNote}
            required={Boolean(verdict && verdict !== "pass")}
            readOnly={busy}
            placeholder={ui("수정 의견이나 오류 내용을 적어 주세요. (Ctrl+V로 스크린샷 붙여넣기 가능)")}
            onChange={(event) => changeReviewNote(event.target.value)}
            onPaste={handleNotePaste}
          />
        </label>
        <div className="editor-review-shot-bar">
          <button
            type="button"
            disabled={busy || capturingShot || pendingShots.length >= MAX_REVIEW_SCREENSHOTS}
            onClick={() => void captureCurrentEditorScreen()}
          >
            {capturingShot ? ui("화면 캡처 중…") : ui("현재 화면 캡처")}
            {` (${pendingShots.length}/${MAX_REVIEW_SCREENSHOTS})`}
          </button>
          <button
            type="button"
            disabled={busy || capturingShot || pendingShots.length >= MAX_REVIEW_SCREENSHOTS}
            onClick={() => shotFileInputRef.current?.click()}
          >
            {ui("이미지 첨부")}
          </button>
          <input
            ref={shotFileInputRef}
            type="file"
            accept="image/png,image/webp"
            multiple
            hidden
            onChange={(event) => void handleShotFiles(event.target.files)}
          />
        </div>
        {pendingShots.length > 0 && (
          <div className="editor-review-pending-shots" aria-label={ui("첨부 대기 스크린샷")}>
            {pendingShots.map((shot, idx) => (
              <div key={shot.id} className="editor-review-pending-shot">
                <img src={shot.previewUrl} alt={ui(`첨부 대기 스크린샷 ${idx + 1}`)} />
                <button
                  type="button"
                  aria-label={ui("스크린샷 제거")}
                  onClick={() => removePendingShot(shot.id)}
                >×</button>
              </div>
            ))}
          </div>
        )}
        <ReviewNoteSuggestions locale={locale} value={reviewNote} disabled={busy} onChange={changeReviewNote} />
        <ProgressButton type="submit" className="editor-review-primary" disabled={(!canSaveVerdict && !hasUnsavedChanges && pendingShots.length === 0) || busy}
            busy={busy} done={displayStatus.includes(ui("검토 저장 완료")) && !displayError} busyLabel={ui("저장 중…")} doneLabel={ui("검토 저장 완료")}>{ui("저장하고 화면 반영")}</ProgressButton>
      </form>
    )}
    {displayError && <p role="alert">{displayError}</p>}
    {displayStatus && <p role="status">{displayStatus}</p>}
    {!displayError && !data && <p role="status">{ui("검토 기록 불러오는 중…")}</p>}
    {data && <section className="editor-review-history" aria-label={ui("저장된 검토 기록")}>
      <h4>{data.read_only ? ui("내 검토 기록") : ui("저장된 검토 기록")} <span>{data.records.length}{ui("건")}</span></h4>
      <p className="editor-review-build">
        {data.published ? `테스트 빌드 ${data.published.build_id}` : ui("테스트 배포에 포함되지 않은 문항입니다.")}
        {data.published && !data.read_only && (data.ready ? ui(" · 저장된 문항과 일치") : ui(" · 저장된 문항과 배포 버전이 다름"))}
      </p>
      {!data.records.length && <p className="editor-review-empty">{ui("등록된 검토 기록이 없습니다.")}</p>}
      {data.records.map((record) => {
        const existing = data.records.find((row) => row.original_review_id === record.id && row.version === data.published?.version);
        return <article key={record.id} className="editor-review-record">
          <header>
            <strong className="editor-review-verdict-badge" data-verdict={record.verdict ?? undefined}>{record.verdict ? ui(verdictLabels[record.verdict]) : ui("재검토 대기")}</strong>
            {record.human_score !== null && record.human_score !== undefined && (
              <strong className="editor-review-verdict-badge" data-verdict="pass">{record.human_score}점</strong>
            )}
            <span>{record.display_name}{record.original_review_id ? ` · 재검토 #${record.original_review_id}` : ""}</span>
          </header>
          <div className="editor-review-record-meta">
            <small>#{record.id} · <code title={record.version}>{record.version.slice(0, 12)}</code>
              {record.version === data.published?.version ? ui(" · 현재 테스트 버전") : ui(" · 이전 테스트 버전")}
              {record.viewport_width ? ` · ${record.viewport_width}px` : ""}</small>
            {record.submitted_at && <small><time dateTime={record.submitted_at}>{dateFormat.format(new Date(record.submitted_at))}</time> · {record.tested_build_id}</small>}
          </div>
          {record.issue_tags && record.issue_tags.length > 0 && (
            <div className="editor-review-record-meta" aria-label={ui("결함 태그")}>
              {record.issue_tags.map((tag) => {
                const tagLabels: Record<string, string> = {
                  overlap: "요소 겹침",
                  mobile_clip: "모바일 잘림",
                  text_math: "지문·수식 오류",
                  answer_grading: "정답·채점 오류",
                  input_ux: "입력 UX 불편",
                  visual_mismatch: "원본 그림 불일치",
                };
                return <small key={tag}>#{ui(tagLabels[tag] ?? tag)}</small>;
              })}
            </div>
          )}
          {editingRecordId === record.id ? (
            <div className="editor-review-edit-note">
              <label>{ui("검토의견 보강 · 수정")}<textarea
                  rows={4}
                  maxLength={4000}
                  value={editingRecordNote}
                  disabled={busy}
                  onChange={(event) => setEditingRecordNote(event.target.value)}
                />
              </label>
              <ReviewNoteSuggestions locale={locale} value={editingRecordNote} disabled={busy} onChange={setEditingRecordNote} />
              <div className="editor-review-actions">
                <ProgressButton
                  type="button"
                  className="editor-review-primary"
                  disabled={busy || !editingRecordNote.trim()}
                  task={() => saveEditedReviewNote(record.id)}
                  busyLabel={ui("저장 중…")}
                  doneLabel={ui("검토의견 저장 완료")}
                >{ui("검토의견 저장")}</ProgressButton>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEditingRecordId(null);
                    setEditingRecordNote("");
                  }}
                >{ui("취소")}</button>
              </div>
            </div>
          ) : (
            record.note && <p className="editor-review-note">{record.note}</p>
          )}
          {record.screenshots && record.screenshots.length > 0 && (
            <div className="editor-review-shots">
              {record.screenshots.map((shot) => (
                <div key={shot.id} className="editor-review-shot-card">
                  <button
                    type="button"
                    className="editor-review-shot-thumb"
                    onClick={() => setLightboxShot(shot)}
                    title={ui("클릭하여 크게 보기")}
                  >
                    <AuthenticatedScreenshotImg
                      src={shot.image_url}
                      alt={`${LAYOUT_BADGE_LABELS[shot.layout_type]} 스크린샷`}
                    />
                  </button>
                  <div className="editor-review-shot-meta">
                    <span className={`editor-review-layout-badge is-${shot.layout_type}`}>
                      {LAYOUT_BADGE_LABELS[shot.layout_type]} · {shot.container_width}px
                    </span>
                    {onPreviewViewport && (
                      <button
                        type="button"
                        className="editor-review-viewport-jump"
                        onClick={() => onPreviewViewport(layoutToPreviewViewport(shot.layout_type))}
                        title={ui("학생 미리보기를 이 화면 크기로 엽니다")}
                      >{ui("이 크기로 보기")}</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {record.submitted_at && !data.read_only && (
            <div className="editor-review-record-tools">
              {(record.verdict === "improve" || record.verdict === "fail") && editingRecordId !== record.id && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEditingRecordId(record.id);
                    setEditingRecordNote(record.note ?? "");
                  }}
                >{ui("의견 보강/수정")}</button>
              )}
              <button
                type="button"
                disabled={busy || exportingId !== null}
                onClick={() => void runAiExport(record.id)}
              >
                {exportingId === record.id ? ui("내보내는 중…") : ui("이 의견 AI 수정용 내보내기")}
              </button>
            </div>
          )}
          {record.editor_notes.map((note) => <div key={note.id} className="editor-review-response">
            <small>{note.editor_name} · {dateFormat.format(new Date(note.created_at))}</small>
            <p className="editor-review-note">{note.note}</p>
          </div>)}
          {record.submitted_at && !data.read_only && <details><summary>{ui("수정 메모와 재검토")}</summary>
            <label>{ui("수정 메모")}<textarea rows={3} maxLength={4000} value={notes[record.id] ?? ""}
              onChange={(event) => setNotes((previous) => ({ ...previous, [record.id]: event.target.value }))} /></label>
            <div className="editor-review-actions">
              <ProgressButton type="button" disabled={busy || !notes[record.id]?.trim()} task={() => save(record.id, "note")}
                busyLabel={ui("저장 중…")} doneLabel={ui("메모 저장 완료")}>{ui("메모 저장")}</ProgressButton>
              {record.verdict !== "pass" && <button type="button"
                disabled={busy || Boolean(existing) || !data.ready || data.published?.version === record.version}
                onClick={() => void save(record.id, "retest")}>{existing ? `재검토 #${existing.id}` : ui("재검토 요청")}</button>}
            </div>
          </details>}
        </article>;
      })}
    </section>}
    {lightboxShot && (
      <div
        className="review-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label={ui("검토 스크린샷 크게 보기")}
        onClick={() => setLightboxShot(null)}
      >
        <div className="editor-review-shot-lightbox" onClick={(event) => event.stopPropagation()}>
          <div className="editor-review-shot-lightbox-head">
            <span className={`editor-review-layout-badge is-${lightboxShot.layout_type}`}>
              {LAYOUT_BADGE_LABELS[lightboxShot.layout_type]}{ui(" · 문제영역 ")}{lightboxShot.container_width}{ui("px · 화면 ")}{lightboxShot.viewport_width}×{lightboxShot.viewport_height} (DPR {lightboxShot.device_pixel_ratio})
            </span>
            <div className="editor-review-actions">
              {onPreviewViewport && (
                <button
                  type="button"
                  onClick={() => {
                    onPreviewViewport(layoutToPreviewViewport(lightboxShot.layout_type));
                    setLightboxShot(null);
                  }}
                >{ui("이 화면 크기로 미리보기")}</button>
              )}
              <button type="button" onClick={() => setLightboxShot(null)}>{ui("닫기")}</button>
            </div>
          </div>
          <div className="editor-review-shot-lightbox-body">
            <AuthenticatedScreenshotImg
              src={lightboxShot.image_url}
              alt={`${LAYOUT_BADGE_LABELS[lightboxShot.layout_type]} 스크린샷`}
            />
          </div>
        </div>
      </div>
    )}
  </>;
}

const ALL_GROUPS = "__ALL__";
const ASSIGN_CHUNK_SIZE = 500;

function csvCell(value: unknown): string {
  const str = String(value ?? "");
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const lines = [headers.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function formatDurationSeconds(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return "-";
  if (seconds < 60) return `${seconds}초`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return sec > 0 ? `${min}분 ${sec}초` : `${min}분`;
}

function parseBulkReviewers(raw: string): Array<{ name: string; email: string }> {
  const results: Array<{ name: string; email: string }> = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/[,\t]/).map((part) => part.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const [first, second] = parts;
      if (first.includes("@") && !second.includes("@")) {
        results.push({ name: second, email: first });
      } else {
        results.push({ name: first, email: second });
      }
    } else if (parts.length === 1 && parts[0].includes("@")) {
      results.push({ name: parts[0].split("@")[0], email: parts[0] });
    }
  }
  return results;
}

function ReviewAdmin({ onChange, onUnauthorized }: { onChange: () => void; onUnauthorized: () => void }) {
  const ui = useUi();
  const [data, setData] = useState<ReviewAdminData>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [inviteAllAccess, setInviteAllAccess] = useState(true);
  const [reviewerId, setReviewerId] = useState("");
  const [reportReviewerId, setReportReviewerId] = useState("");
  const [batch, setBatch] = useState("");
  const [group, setGroup] = useState(ALL_GROUPS);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const refresh = useCallback(async () => { setData(await loadReviewAdmin()); }, []);
  const handleError = useCallback((reason: unknown) => {
    if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
    else setError(reviewAccessError(reason));
  }, [onUnauthorized]);
  useEffect(() => { void refresh().catch(handleError); }, [refresh, handleError]);

  const groups = new Map<string, NonNullable<typeof data>["items"]>();
  for (const item of data?.items ?? []) {
    const key = `${item.language.toUpperCase()} · ${item.grade ? `${item.grade}학년` : ui("학년 미지정")} · ${item.category || ui("단원 미지정")}`;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = [];
      groups.set(key, bucket);
    }
    bucket.push(item);
  }
  const groupItems = group === ALL_GROUPS ? (data?.items ?? []) : (groups.get(group) ?? []);
  const query = search.trim().toLowerCase();
  const visibleItems = query
    ? groupItems.filter((item) =>
        item.title.toLowerCase().includes(query) ||
        (item.problem_key ?? String(item.static_id)).toLowerCase().includes(query) ||
        (item.category ?? "").toLowerCase().includes(query))
    : groupItems;

  async function submit(action: "invite" | "assign") {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      if (action === "invite") {
        if (bulkMode) {
          const entries = parseBulkReviewers(bulkText);
          if (!entries.length) {
            setError("한 줄에 '이름, 이메일' 형식으로 입력해 주세요.");
            return;
          }
          for (const entry of entries) {
            await saveReviewAdmin({ action, email: entry.email, name: entry.name, can_review_all: inviteAllAccess });
          }
          setStatus(`총 ${entries.length}명을 검토자로 등록했습니다.`);
          setBulkText("");
        } else {
          await saveReviewAdmin({ action, email, name, can_review_all: inviteAllAccess });
          setStatus(ui("검토자로 등록했습니다."));
          setEmail(""); setName("");
        }
      } else {
        const allItems = data?.items ?? [];
        const ids = allItems.filter((item) => selected.has(item.static_id)).map((item) => item.static_id);
        const buildId = allItems[0]?.build_id ?? "";
        let totalCreated = 0;
        for (let offset = 0; offset < ids.length; offset += ASSIGN_CHUNK_SIZE) {
          const chunk = ids.slice(offset, offset + ASSIGN_CHUNK_SIZE);
          const result = await saveReviewAdmin({ action, reviewer_id: reviewerId, batch, build_id: buildId, items: chunk });
          totalCreated += typeof result.created === "number" ? result.created : 0;
        }
        setStatus(totalCreated ? `${totalCreated}문항을 배정했습니다.` : ui("선택한 문항이 이미 배정되어 있습니다."));
        setSelected(new Set());
        onChange();
      }
      await refresh();
    } catch (reason) {
      handleError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleAllAccess(personId: string, displayName: string, nextValue: boolean) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await saveReviewAdmin({ action: "set_all_access", reviewer_id: personId, can_review_all: nextValue });
      setStatus(
        nextValue
          ? `${displayName}님에게 전체 문항 자동 검토 권한을 부여했습니다. 문항이 추가·수정되어도 계속 검토할 수 있습니다.`
          : `${displayName}님의 전체 문항 자동 검토 권한을 해제했습니다.`,
      );
      await refresh();
    } catch (reason) {
      handleError(reason);
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkRetest() {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const result = await saveReviewAdmin({ action: "bulk_retest" });
      const created = typeof result.created === "number" ? result.created : 0;
      const skipped = result.skipped ?? 0;
      if (result.detail) {
        setStatus(result.detail);
      } else if (created > 0) {
        setStatus(`수정 완료 문항 ${created}건을 원래 검토자에게 일괄 재검토 요청했습니다.${skipped > 0 ? ` (미배포·대상 없음 ${skipped}건 건너뜀)` : ""}`);
      } else {
        setStatus(`재검토 요청을 보낼 수 있는 새 배포 문항이 없습니다.${skipped > 0 ? ` (Cloudflare 새 빌드 배포·등록 후 다시 시도해 주세요 · 대기 ${skipped}건)` : ""}`);
      }
      onChange();
      await refresh();
    } catch (reason) {
      handleError(reason);
    } finally {
      setBusy(false);
    }
  }

  function handleExportSummaryCsv() {
    if (!data) return;
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `onswim-reviewer-summary-${today}.csv`,
      ["검토자", "상태", "배정", "완료", "남음", "오늘 완료", "재검토 대기", "불량", "개선 필요", "합격", "평균 소요시간(초)"],
      data.reviewers.map((p) => [
        p.display_name,
        p.active ? ui("활성") : ui("비활성"),
        p.assigned,
        p.completed,
        p.assigned - p.completed,
        p.today_completed ?? 0,
        p.pending,
        p.fail_count ?? 0,
        p.improve_count ?? 0,
        p.pass_count ?? 0,
        p.avg_seconds ?? "",
      ]),
    );
  }

  function handleExportActivityCsv() {
    if (!data?.activity?.length) return;
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `onswim-review-activity-${today}.csv`,
      ["기록ID", "검토자", "배정", "언어", "문제ID", "문항 제목", "판정", "검토 메모", "빌드ID", "재검토 원본ID", "열람 시각", "제출 시각"],
      data.activity.map((row) => [
        row.id,
        row.reviewer_name,
        row.batch,
        row.language,
        row.problem_key,
        row.title,
        verdictLabels[row.verdict] ?? row.verdict,
        row.note ?? "",
        row.tested_build_id ?? "",
        row.original_review_id ?? "",
        row.opened_at ?? "",
        row.submitted_at,
      ]),
    );
  }

  const allVisibleSelected = visibleItems.length > 0 && visibleItems.every((item) => selected.has(item.static_id));
  const reportReviewer = data?.reviewers.find((person) => person.id === reportReviewerId);

  return (
    <div className="review-admin-grid">
      <div className="review-admin-banner">
        {status && <p className="review-admin-status" role="status">{status}</p>}
        {error && <p className="review-admin-error" role="alert">{error}</p>}
      </div>

      {!data && !error && <p className="review-admin-loading" role="status">{ui("검토 관리 정보 불러오는 중…")}</p>}

      {data && (
        <>
          <aside className="review-admin-sidebar">
            <section className="review-admin-card">
              <div className="review-admin-card-head">
                <h3>{ui("검토자 등록")}</h3>
                <button type="button" className="review-admin-link-btn" onClick={() => setBulkMode((v) => !v)}>
                  {bulkMode ? ui("1명씩 입력") : ui("여러 명 일괄 등록")}
                </button>
              </div>
              <form className="review-admin-form" onSubmit={(event) => { event.preventDefault(); void submit("invite"); }}>
                {bulkMode ? (
                  <label>{ui("이름, 이메일 (한 줄에 1명)")}<textarea
                      rows={4}
                      value={bulkText}
                      placeholder={"홍길동, hong@example.com\n김철수, kim@example.com"}
                      onChange={(event) => setBulkText(event.target.value)}
                      required
                    />
                  </label>
                ) : (
                  <>
                    <label>{ui("이름")}<input value={name} required maxLength={120} placeholder={ui("예: 김선생")} onChange={(event) => setName(event.target.value)} /></label>
                    <label>{ui("이메일")}<input value={email} required type="email" placeholder="reviewer@example.com" onChange={(event) => setEmail(event.target.value)} /></label>
                  </>
                )}
                <label className="review-admin-checkbox-label">
                  <input
                    type="checkbox"
                    checked={inviteAllAccess}
                    onChange={(event) => setInviteAllAccess(event.target.checked)}
                  />
                  <span>전체 문항 자동 검토 권한 부여 (문항 추가·수정 시 자동 반영)</span>
                </label>
                <p className="review-admin-hint">Supabase Users에 생성된 검토자 계정의 이메일을 입력해 등록합니다.</p>
                <button className="editor-review-primary" disabled={busy}>{bulkMode ? ui("일괄 등록") : ui("검토자 등록")}</button>
              </form>
            </section>

            <section className="review-admin-card">
              <div className="review-admin-card-head">
                <h3>{ui("수정 완료 · 일괄 재검토")}</h3>
              </div>
              <p className="review-admin-hint">{ui("수정 완료(재배포 대기) ")}<strong>{data.fixed_pending_count ?? 0}{ui("문항")}</strong>{ui(" · 최종 확정 ")}<strong>{data.approved_count ?? 0}{ui("문항")}</strong>
              </p>
              <button
                type="button"
                className="editor-review-primary"
                disabled={busy || !(data.fixed_pending_count ?? 0)}
                onClick={() => void handleBulkRetest()}
              >{ui("수정 완료 문항 일괄 재검토 요청 (")}{data.fixed_pending_count ?? 0})
              </button>
            </section>

            <section className="review-admin-card">
              <div className="review-admin-card-head">
                <h3>{ui("검토자 활동 리포트 (")}{data.reviewers.length}{ui("명)")}</h3>
                <button type="button" disabled={busy} onClick={() => { setError(""); void refresh().catch(handleError); }}>{ui("새로고침")}</button>
              </div>
              <div className="review-admin-csv-actions">
                <button type="button" disabled={!data.reviewers.length} onClick={handleExportSummaryCsv}>{ui("검토자 요약 CSV")}</button>
                <button type="button" disabled={!data.activity?.length} onClick={handleExportActivityCsv}>{ui("상세 활동 CSV (")}{data.activity?.length ?? 0})</button>
              </div>
              {!data.reviewers.length && <p className="review-admin-empty">{ui("등록된 검토자가 없습니다.")}</p>}
              <div className="review-admin-reviewer-list">
                {data.reviewers.map((person) => {
                  const isPicked = reviewerId === person.id;
                  const hasAllAccess = Boolean(person.can_review_all);
                  return (
                    <div
                      key={person.id}
                      className={`review-admin-reviewer-item${isPicked ? " is-selected" : ""}`}
                    >
                      <button
                        type="button"
                        className="review-admin-reviewer-select"
                        aria-label={`${person.display_name} 활동 리포트 열기`}
                        onClick={() => setReportReviewerId(person.id)}
                      >
                        <span className="review-admin-reviewer-head">
                          <ReviewerAvatar reviewer={person} />
                          <strong>{person.display_name}{person.active ? "" : ui(" (비활성)")}</strong>
                          {hasAllAccess && <span className="review-admin-access-badge">{ui("전체 문항 권한")}</span>}
                        </span>
                        <span>
                          {hasAllAccess ? `완료 ${person.completed} (오늘 ${person.today_completed ?? 0})` : `배정 ${person.assigned} · 완료 ${person.completed} (오늘 ${person.today_completed ?? 0}) · 남음 ${person.assigned - person.completed}`}
                          {person.pending ? ` · 재검토 ${person.pending}` : ""}
                        </span>
                        <span>{ui("불량 ")}{person.fail_count ?? 0}{ui(" · 개선 ")}{person.improve_count ?? 0}{ui(" · 합격 ")}{person.pass_count ?? 0}{ui(" · 평균 ")}{formatDurationSeconds(person.avg_seconds)}</span>
                      </button>
                      {person.active && (
                        <div className="review-admin-reviewer-footer">
                          <button
                            type="button"
                            className={`review-admin-access-toggle${hasAllAccess ? " is-on" : ""}`}
                            disabled={busy}
                            onClick={() => void handleToggleAllAccess(person.id, person.display_name, !hasAllAccess)}
                          >
                            {hasAllAccess ? ui("전체 권한 해제") : ui("전체 문항 권한 부여")}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </aside>
          {reportReviewer && <ReviewerReportDialog
            key={reportReviewer.id}
            reviewer={reportReviewer}
            onClose={() => setReportReviewerId("")}
            onUnauthorized={onUnauthorized}
            onAvatar={(avatar_data) => setData((current) => current && ({
              ...current,
              reviewers: current.reviewers.map((person) =>
                person.id === reportReviewer.id ? { ...person, avatar_data } : person),
            }))}
          />}

          <section className="review-admin-main review-admin-card">
            <form className="review-admin-assign-form" onSubmit={(event) => { event.preventDefault(); void submit("assign"); }}>
              <div className="review-admin-card-head">
                <h3>{ui("문항 선택 및 검토 요청")}</h3>
                <span className="review-admin-count-badge">{ui("선택 ")}{selected.size}{ui(" / 전체 ")}{data.items.length}{ui("문항")}</span>
              </div>

              <div className="review-admin-assign-bar">
                <label>{ui("검토자")}<select required value={reviewerId} onChange={(event) => setReviewerId(event.target.value)}>
                    <option value="">{ui("검토자 선택")}</option>
                    {data.reviewers.filter((person) => person.active).map((person) => (
                      <option key={person.id} value={person.id}>{person.display_name}</option>
                    ))}
                  </select>
                </label>
                <label>{ui("배정 이름")}<input required maxLength={120} value={batch} placeholder={ui("예: 1차 전체 검토")} onChange={(event) => setBatch(event.target.value)} />
                </label>
                <button className="editor-review-primary review-admin-submit-btn" disabled={busy || !selected.size}>
                  {selected.size > 0 ? `${selected.size}문항 검토 요청` : ui("문항을 선택하세요")}
                </button>
              </div>

              <div className="review-admin-filter-bar">
                <select aria-label={ui("단원 필터")} value={group} onChange={(event) => setGroup(event.target.value)}>
                  <option value={ALL_GROUPS}>{ui("전체 단원 (")}{data.items.length}{ui("문항)")}</option>
                  {[...groups.keys()].map((key) => (
                    <option key={key} value={key}>{key} ({groups.get(key)?.length ?? 0})</option>
                  ))}
                </select>
                <input
                  type="search"
                  aria-label={ui("문항 검색")}
                  value={search}
                  placeholder={ui("문항 제목 또는 ID 검색…")}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <div className="review-admin-select-btns">
                  <button
                    type="button"
                    disabled={!visibleItems.length}
                    onClick={() => setSelected((prev) => {
                      const next = new Set(prev);
                      for (const item of visibleItems) next.add(item.static_id);
                      return next;
                    })}
                  >
                    {allVisibleSelected ? ui("현재 목록 모두 선택됨") : `현재 목록 전체 선택 (${visibleItems.length})`}
                  </button>
                  <button type="button" disabled={!selected.size} onClick={() => setSelected(new Set())}>{ui("선택 해제")}</button>
                </div>
              </div>

              {!data.items.length ? (
                <p className="review-admin-empty">{ui("등록된 테스트 배포에 문항이 없습니다.")}</p>
              ) : !visibleItems.length ? (
                <p className="review-admin-empty">{ui("검색 조건에 맞는 문항이 없습니다.")}</p>
              ) : (
                <div className="review-admin-table-wrap">
                  <table className="review-admin-table">
                    <thead>
                      <tr>
                        <th style={{ width: 38 }}>
                          <input
                            type="checkbox"
                            aria-label={ui("현재 목록 전체 선택")}
                            checked={allVisibleSelected}
                            onChange={(event) => {
                              setSelected((prev) => {
                                const next = new Set(prev);
                                for (const item of visibleItems) {
                                  if (event.target.checked) next.add(item.static_id);
                                  else next.delete(item.static_id);
                                }
                                return next;
                              });
                            }}
                          />
                        </th>
                        <th>{ui("단원")}</th>
                        <th>{ui("문항 제목")}</th>
                        <th>{ui("문제 ID")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleItems.map((item) => {
                        const checked = selected.has(item.static_id);
                        return (
                          <tr
                            key={item.static_id}
                            className={checked ? "is-checked" : undefined}
                            onClick={() => setSelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(item.static_id)) next.delete(item.static_id);
                              else next.add(item.static_id);
                              return next;
                            })}
                          >
                            <td onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => setSelected((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(item.static_id)) next.delete(item.static_id);
                                  else next.add(item.static_id);
                                  return next;
                                })}
                              />
                            </td>
                            <td className="review-admin-cell-unit">
                              {item.language.toUpperCase()} · {item.grade ? `${item.grade}학년` : "-"} · {item.category || ui("미지정")}
                            </td>
                            <td className="review-admin-cell-title">{item.title}</td>
                            <td className="review-admin-cell-key"><code>{item.problem_key ?? `#${item.static_id}`}</code></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </form>
          </section>
        </>
      )}
    </div>
  );
}
