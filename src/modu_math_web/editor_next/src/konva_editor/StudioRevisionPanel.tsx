import { language, useUi } from "../editorLanguage";
import { useEffect, useState } from "react";
import type { StudentProblemContent } from "@modu/student-renderer";
import {
  attachStudioAsset,
  commitStudioDraft,
  compareStudioRevision,
  getCachedStudioDraft,
  getCachedStudioHistory,
  loadStudioDraft,
  loadStudioDraftScore,
  loadStudioHistory,
  loadStudioPreviews,
  rebaseStudioRevision,
  saveStudioDraft,
  setCachedStudioDraft,
  setCachedStudioHistory,
  submitStudioRevision,
  type StudioChanges,
  type StudioComparison,
  type StudioDraft,
  type StudioDraftScoreResponse,
  type StudioDraftState,
  type StudioRevision,
} from "../api/studioApi";
import { EditorRequestError } from "../api/editorApi";
import { StudioCompareModal } from "./StudioCompareModal";

const labels = { committed: "확정", submitted: "검토 대기", approved: "승인", rejected: "반려" };

interface CompareModalState {
  revision: number;
  approvedRevision: number;
  comparison: StudioComparison | null;
  previews: { approved: StudentProblemContent; candidate: StudentProblemContent } | null;
  loading: boolean;
  error: string;
}

export function StudioRevisionPanel({
  editorId,
  readChanges,
  editingVersion,
  assetsEnabled,
  hosted,
  onResume,
  onSaved,
  onAttached,
  onCommitted,
}: {
  editorId: string;
  readChanges: () => StudioChanges;
  editingVersion: string | null;
  assetsEnabled: boolean;
  hosted?: boolean;
  onResume: (draft: StudioDraft) => void;
  onSaved: (draft: StudioDraft, changes: StudioChanges) => void;
  onAttached: (draft: StudioDraft) => void;
  onCommitted?: () => void;
}) {
  const ui = useUi();
  const locale = language.useLocale();
  const initialDraft = getCachedStudioDraft(editorId);
  const initialHistory = getCachedStudioHistory(editorId);

  const [state, setState] = useState<StudioDraftState | null>(initialDraft);
  const [draftScore, setDraftScore] = useState<StudioDraftScoreResponse | null>(initialDraft?.score ?? null);
  const [history, setHistory] = useState<StudioRevision[]>(initialHistory ?? []);
  const [compareModal, setCompareModal] = useState<CompareModalState | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(!initialDraft);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const cachedDraft = getCachedStudioDraft(editorId);
    const cachedHistory = getCachedStudioHistory(editorId);
    if (cachedDraft) {
      setState(cachedDraft);
      if (cachedDraft.score) setDraftScore(cachedDraft.score);
      setBusy(false);
    } else {
      setState(null);
      setDraftScore(null);
      setBusy(true);
    }
    if (cachedHistory) {
      setHistory(cachedHistory);
    } else {
      setHistory([]);
    }
    setError("");
    setCompareModal(null);

    // Fetch draft summary and history independently so neither blocks the other.
    void loadStudioDraft(editorId, controller.signal, { summary: true })
      .then((draft) => {
        if (controller.signal.aborted) return;
        setState(draft);
        if (draft.score) setDraftScore(draft.score);
      })
      .catch((reasonErr) => {
        if (!controller.signal.aborted && !cachedDraft) {
          setError(
            reasonErr instanceof EditorRequestError && reasonErr.status === 404
              ? ui("이 문항의 Studio 작업공간을 사용할 수 없습니다.")
              : String(reasonErr),
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });

    void loadStudioHistory(editorId, controller.signal)
      .then((revisions) => {
        if (controller.signal.aborted) return;
        setHistory(revisions.items);
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [editorId, retry]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (reasonErr) {
      setError(String(reasonErr));
    } finally {
      setBusy(false);
    }
  }

  function updateDraftState(next: StudioDraftState) {
    setState(next);
    setCachedStudioDraft(editorId, next);
  }

  function openCompareModal(revision: number) {
    const approvedRev = state?.approved_revision ?? revision;
    setCompareModal({
      revision,
      approvedRevision: approvedRev,
      comparison: null,
      previews: null,
      loading: true,
      error: "",
    });

    const comparePromise = compareStudioRevision(editorId, revision);
    const previewPromise = state?.approved_revision
      ? loadStudioPreviews(editorId, revision, state.approved_revision).catch(() => null)
      : comparePromise.then((comp) =>
          loadStudioPreviews(editorId, revision, comp.current_approved).catch(() => null),
        );

    void Promise.all([comparePromise, previewPromise])
      .then(([comparison, previews]) => {
        setCompareModal((prev) =>
          prev && prev.revision === revision
            ? {
                revision,
                approvedRevision: comparison.current_approved ?? approvedRev,
                comparison,
                previews,
                loading: false,
                error: "",
              }
            : prev,
        );
      })
      .catch((err) => {
        setCompareModal((prev) =>
          prev && prev.revision === revision
            ? { ...prev, loading: false, error: String(err) }
            : prev,
        );
      });
  }

  return (
    <section className="editor-review-panel" aria-label={ui("Studio 변경 내역")}>
      <h3>{ui("Studio 변경 내역")}</h3>
      {!state && busy && <p role="status">{ui("Studio 초안을 불러오는 중입니다.")}</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {state && (
        <>
          <p>
            {ui("현재 승인본 ")}
            {state.approved_revision} · {state.draft ? ui("편집자 초안 있음") : ui("편집자 초안 없음")}
          </p>
          {draftScore && (
            <div className="editor-review-record" aria-label={ui("자동 품질 점수 비교")}>
              <strong>
                {ui("자동 품질 점수: ")}
                {ui("승인본 ")}
                {draftScore.approved_score.auto_score}점
                {draftScore.draft_score
                  ? ` → ${ui("초안 ")}${draftScore.draft_score.auto_score}점 (${draftScore.score_delta >= 0 ? "+" : ""}${draftScore.score_delta})`
                  : ""}
              </strong>
              {(draftScore.draft_score?.deductions ?? draftScore.approved_score.deductions).length > 0 && (
                <ul>
                  {(draftScore.draft_score?.deductions ?? draftScore.approved_score.deductions).map((item, idx) => (
                    <li key={`${item.code}-${idx}`}>
                      {item.message} ({item.points}점)
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="editor-review-actions">
            {hosted && !state.draft && (
              <button
                type="button"
                className="editor-review-primary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const draft = await saveStudioDraft(editorId, state, { patches: [] });
                    updateDraftState({ ...state, draft });
                    onResume(draft);
                  })
                }
              >
                {ui("초안 편집 시작")}
              </button>
            )}
            {state.draft && editingVersion !== state.draft.version && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (state.draft) onResume(state.draft);
                }}
              >
                {ui("저장된 초안 이어서 편집")}
              </button>
            )}
            {(!hosted || editingVersion !== null) && (
              <button
                type="button"
                disabled={busy}
                className="editor-review-primary"
                onClick={() =>
                  void run(async () => {
                    if (editingVersion !== null && state.draft?.version !== editingVersion) {
                      throw new Error(
                        ui("열어 둔 초안의 버전이 변경됐습니다. 상태를 다시 확인하고 저장된 초안을 열어 주세요."),
                      );
                    }
                    const changes = readChanges();
                    if (!changes.patches.length && !changes.answer_review && !changes.tutor_flow) {
                      setMessage(ui("현재 편집기에 저장할 변경이 없습니다."));
                      return;
                    }
                    const saved = await saveStudioDraft(editorId, state, changes);
                    updateDraftState({ ...state, draft: saved });
                    onSaved(saved, changes);
                    void loadStudioDraftScore(editorId).then(setDraftScore).catch(() => undefined);
                    setMessage(ui("Studio 초안에 저장했습니다. 학생과 검토앱에는 반영되지 않았습니다."));
                  })
                }
              >
                {ui("현재 편집을 Studio 초안에 저장")}
              </button>
            )}
          </div>
          {state.draft && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const version = state.draft?.version;
                if (!version) return;
                void run(async () => {
                  if (hosted && editingVersion === version) {
                    const changes = readChanges();
                    if (changes.patches.length || changes.answer_review || changes.tutor_flow) {
                      throw new Error(ui("현재 편집을 초안에 저장한 뒤 제출 준비를 해 주세요."));
                    }
                  }
                  const record = await commitStudioDraft(editorId, version, reason.trim());
                  updateDraftState({ ...state, draft: null });
                  setReason("");
                  if (hosted) onCommitted?.();
                  setMessage(
                    hosted
                      ? `리비전 ${record.revision}을 제출할 수 있습니다.`
                      : `리비전 ${record.revision}을 확정했습니다.`,
                  );
                  const latestHistory = (await loadStudioHistory(editorId)).items;
                  setHistory(latestHistory);
                });
              }}
            >
              <label>
                {ui("변경 사유")}
                <input value={reason} onChange={(event) => setReason(event.target.value)} required maxLength={1000} />
              </label>
              <button disabled={busy || !reason.trim()}>
                {hosted ? ui("제출 준비") : ui("초안 확정")}
              </button>
            </form>
          )}
          {assetsEnabled && state.draft && (
            <details>
              <summary>{ui("초안에 이미지·음원 첨부")}</summary>
              {Object.entries(state.draft.artifacts.assets ?? {}).map(([name, asset]) => (
                <p key={name}>
                  {name} · {asset.visibility === "student" ? ui("학생 공개 예정") : ui("편집 전용")}
                </p>
              ))}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const version = state.draft?.version;
                  if (!version) return;
                  const form = new FormData(event.currentTarget);
                  form.set("visibility", form.has("student_release") ? "student" : "editor");
                  form.delete("student_release");
                  void run(async () => {
                    const saved = await attachStudioAsset(editorId, version, form);
                    updateDraftState({ ...state, draft: saved });
                    onAttached(saved);
                    setMessage(ui("첨부를 초안에 저장했습니다."));
                  });
                }}
              >
                <label>
                  {ui("첨부 이름 ")}
                  <input name="name" required maxLength={96} pattern="[A-Za-z0-9][A-Za-z0-9_.\-]{0,95}" />
                </label>
                <label>
                  {ui("파일 ")}
                  <input
                    name="file"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,audio/wav,audio/ogg,audio/mpeg"
                    required
                  />
                </label>
                <label>
                  <input name="student_release" type="checkbox" />
                  {ui(" 승인 후 학생용 배포에 포함")}
                </label>
                <button disabled={busy}>{ui("초안에 첨부")}</button>
              </form>
            </details>
          )}
          {history.map((item) => (
            <article key={item.revision} className="editor-review-record">
              <strong>
                {ui("리비전 ")}
                {item.revision} · {hosted && item.status === "committed" ? ui("제출 전") : ui(labels[item.status])}
                {item.actor_type === "mcp" ? " · MCP" : ""}
              </strong>
              {(item.auto_score !== null && item.auto_score !== undefined) ||
              (item.human_score !== null && item.human_score !== undefined) ? (
                <p>
                  {item.auto_score !== null && item.auto_score !== undefined
                    ? `${ui("자동 ")}${item.auto_score}점`
                    : ""}
                  {item.auto_score !== null &&
                  item.auto_score !== undefined &&
                  item.human_score !== null &&
                  item.human_score !== undefined
                    ? " · "
                    : ""}
                  {item.human_score !== null && item.human_score !== undefined
                    ? `${ui("검토 ")}${item.human_score}점`
                    : ""}
                  {item.issue_tags && item.issue_tags.length > 0 ? ` · [${item.issue_tags.join(", ")}]` : ""}
                </p>
              ) : null}
              <p>{item.reason}</p>
              {item.rejection_reason && (
                <p>
                  {ui("반려 사유 ")}
                  {item.rejection_reason}
                </p>
              )}
              <div className="editor-review-actions">
                <button type="button" disabled={busy} onClick={() => openCompareModal(item.revision)}>
                  {ui("Before/After 비교")}
                </button>
                {item.status === "committed" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await submitStudioRevision(editorId, item.revision);
                        const nextItems = history.map((row) =>
                          row.revision === item.revision ? { ...row, status: "submitted" as const } : row,
                        );
                        setHistory(nextItems);
                        setCachedStudioHistory(editorId, nextItems);
                        setMessage(`리비전 ${item.revision}의 검토를 요청했습니다.`);
                      })
                    }
                  >
                    {hosted ? ui("관리자에게 제출") : ui("검토 요청")}
                  </button>
                )}
                {item.can_rebase &&
                  item.status !== "approved" &&
                  item.approved_base !== state.approved_revision &&
                  !state.draft && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const draft = await rebaseStudioRevision(
                            editorId,
                            item.revision,
                            state.approved_revision,
                          );
                          updateDraftState({ ...state, draft });
                          setMessage(ui("변경을 최신 승인본 기준의 새 초안에 저장했습니다."));
                        })
                      }
                    >
                      {ui("최신 승인본 기준으로 병합")}
                    </button>
                  )}
              </div>
            </article>
          ))}
        </>
      )}
      {!state && !busy && (
        <button type="button" onClick={() => setRetry((n) => n + 1)}>
          {ui("다시 불러오기")}
        </button>
      )}
      {compareModal && (
        <StudioCompareModal
          revision={compareModal.revision}
          approvedRevision={compareModal.approvedRevision}
          comparison={compareModal.comparison}
          previews={compareModal.previews}
          loading={compareModal.loading}
          error={compareModal.error}
          locale={locale}
          onClose={() => setCompareModal(null)}
        />
      )}
    </section>
  );
}
