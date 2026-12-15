import { useEffect, useMemo, useState } from "react";
import {
  normalizeProblemContent,
  StudentProblemView,
  type StudentLocale,
  type StudentProblemContent,
} from "@modu/student-renderer";
import { useUi } from "../editorLanguage";
import type { StudioComparison } from "../api/studioApi";

type CompareViewMode = "side-by-side" | "toggle" | "diff";

interface DiffEntry {
  id: string;
  kind: "added" | "removed" | "modified";
  summary: string;
}

interface RawRendererEl {
  id?: string;
  type?: string;
  text?: string;
  attributes?: Record<string, unknown>;
}

function extractElements(content: StudentProblemContent | null | undefined): RawRendererEl[] {
  const renderer = (content as { renderer?: { elements?: RawRendererEl[] } } | null | undefined)?.renderer;
  return Array.isArray(renderer?.elements) ? renderer.elements : [];
}

function computePreviewDiff(
  approved: StudentProblemContent | null | undefined,
  candidate: StudentProblemContent | null | undefined,
): DiffEntry[] {
  const beforeMap = new Map<string, RawRendererEl>();
  const afterMap = new Map<string, RawRendererEl>();
  for (const el of extractElements(approved)) {
    if (el.id) beforeMap.set(el.id, el);
  }
  for (const el of extractElements(candidate)) {
    if (el.id) afterMap.set(el.id, el);
  }

  const diffs: DiffEntry[] = [];
  for (const [id, after] of afterMap.entries()) {
    const before = beforeMap.get(id);
    if (!before) {
      diffs.push({
        id,
        kind: "added",
        summary: `추가됨 (${after.type ?? "요소"})${after.text ? `: "${after.text.slice(0, 30)}"` : ""}`,
      });
      continue;
    }
    const changes: string[] = [];
    if ((before.text ?? "") !== (after.text ?? "")) {
      changes.push(`텍스트 "${(before.text ?? "").slice(0, 20)}" → "${(after.text ?? "").slice(0, 20)}"`);
    }
    const bx = before.attributes?.x;
    const by = before.attributes?.y;
    const ax = after.attributes?.x;
    const ay = after.attributes?.y;
    if (bx !== ax || by !== ay) {
      changes.push(`위치 (${bx ?? "?"}, ${by ?? "?"}) → (${ax ?? "?"}, ${ay ?? "?"})`);
    }
    const bw = before.attributes?.width;
    const bh = before.attributes?.height;
    const aw = after.attributes?.width;
    const ah = after.attributes?.height;
    if (bw !== aw || bh !== ah) {
      changes.push(`크기 ${bw ?? "?"}×${bh ?? "?"} → ${aw ?? "?"}×${ah ?? "?"}`);
    }
    if (changes.length === 0 && JSON.stringify(before.attributes ?? {}) !== JSON.stringify(after.attributes ?? {})) {
      changes.push("스타일/속성 변경");
    }
    if (changes.length > 0) {
      diffs.push({ id, kind: "modified", summary: changes.join(" · ") });
    }
  }

  for (const [id, before] of beforeMap.entries()) {
    if (!afterMap.has(id)) {
      diffs.push({
        id,
        kind: "removed",
        summary: `삭제됨 (${before.type ?? "요소"})${before.text ? `: "${before.text.slice(0, 30)}"` : ""}`,
      });
    }
  }

  return diffs;
}

export interface StudioCompareModalProps {
  revision: number;
  approvedRevision: number;
  comparison: StudioComparison | null;
  previews: { approved: StudentProblemContent; candidate: StudentProblemContent } | null;
  loading: boolean;
  error: string;
  locale: StudentLocale;
  onClose: () => void;
}

export function StudioCompareModal({
  revision,
  approvedRevision,
  comparison,
  previews,
  loading,
  error,
  locale,
  onClose,
}: StudioCompareModalProps) {
  const ui = useUi();
  const [mode, setMode] = useState<CompareViewMode>("side-by-side");
  const [toggleSide, setToggleSide] = useState<"before" | "after">("after");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === " " && mode === "toggle") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "BUTTON") {
          e.preventDefault();
          setToggleSide((prev) => (prev === "before" ? "after" : "before"));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, onClose]);

  const approvedItem = useMemo(() => {
    if (!previews?.approved) return null;
    return normalizeProblemContent(previews.approved, previews.approved.problem_id ?? "before");
  }, [previews]);

  const candidateItem = useMemo(() => {
    if (!previews?.candidate) return null;
    return normalizeProblemContent(previews.candidate, previews.candidate.problem_id ?? "after");
  }, [previews]);

  const diffs = useMemo(
    () => computePreviewDiff(previews?.approved, previews?.candidate),
    [previews],
  );

  const scoreDelta = comparison?.score_delta?.auto;
  const approvedAuto = comparison?.approved_score?.auto_score;
  const candidateAuto = comparison?.candidate_score?.auto_score;

  return (
    <div
      className="studio-compare-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={ui("Before/After 비교")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="studio-compare-modal">
        <header className="studio-compare-header">
          <div className="studio-compare-title-group">
            <strong>
              {ui("Before / After 비교")} — {ui("승인본")} {approvedRevision} vs {ui("리비전")} {revision}
            </strong>
            {approvedAuto !== undefined && candidateAuto !== undefined ? (
              <span className="studio-compare-score-badge">
                {ui("자동 점수")} {approvedAuto} → {candidateAuto}
                {scoreDelta !== undefined ? ` (${scoreDelta >= 0 ? "+" : ""}${scoreDelta})` : ""}
              </span>
            ) : null}
            <span className="studio-compare-score-badge">
              {ui("변경 객체")} {diffs.length}건
            </span>
          </div>

          <div className="studio-compare-controls">
            <div className="studio-compare-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "side-by-side"}
                onClick={() => setMode("side-by-side")}
              >
                {ui("나란히 보기")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "toggle"}
                onClick={() => setMode("toggle")}
              >
                {ui("빠른 전환")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "diff"}
                onClick={() => setMode("diff")}
              >
                {ui("변경 요약")} ({diffs.length})
              </button>
            </div>
            <button type="button" className="studio-compare-close" onClick={onClose}>
              {ui("닫기")}
            </button>
          </div>
        </header>

        <div className="studio-compare-body">
          {loading ? (
            <div className="studio-compare-empty">{ui("비교 미리보기를 불러오는 중입니다...")}</div>
          ) : error ? (
            <div className="studio-compare-empty" role="alert">{error}</div>
          ) : mode === "diff" ? (
            <div className="studio-compare-diff-list">
              {diffs.length === 0 ? (
                <div className="studio-compare-empty">{ui("렌더러 요소의 위치·텍스트 차이가 없습니다.")}</div>
              ) : (
                diffs.map((item) => (
                  <div key={`${item.kind}-${item.id}`} className={`studio-compare-diff-row is-${item.kind}`}>
                    <span className="studio-compare-diff-tag">
                      {item.kind === "added" ? "추가" : item.kind === "removed" ? "삭제" : "수정"}
                    </span>
                    <code>{item.id}</code>
                    <span>{item.summary}</span>
                  </div>
                ))
              )}
            </div>
          ) : !approvedItem || !candidateItem ? (
            <div className="studio-compare-empty">{ui("비교할 미리보기 데이터가 없습니다.")}</div>
          ) : mode === "toggle" ? (
            <div className="studio-compare-toggle-wrap">
              <div className="studio-compare-toggle-bar">
                <button
                  type="button"
                  className={toggleSide === "before" ? "active" : ""}
                  onClick={() => setToggleSide("before")}
                >
                  {ui("수정 전 (승인본 ")}{approvedRevision})
                </button>
                <button
                  type="button"
                  className={toggleSide === "after" ? "active" : ""}
                  onClick={() => setToggleSide("after")}
                >
                  {ui("수정 후 (리비전 ")}{revision})
                </button>
                <span className="studio-compare-hint">{ui("Space 키로 즉시 전환")}</span>
              </div>
              <div
                className="studio-compare-card studio-compare-card-single"
                data-mm-surface="student"
                onClick={() => setToggleSide((s) => (s === "before" ? "after" : "before"))}
              >
                <div className="studio-compare-card-label">
                  {toggleSide === "before" ? `${ui("수정 전 (승인본 ")}${approvedRevision})` : `${ui("수정 후 (리비전 ")}${revision})`}
                </div>
                <StudentProblemView
                  item={toggleSide === "before" ? approvedItem : candidateItem}
                  value=""
                  enabled={false}
                  locale={locale}
                  onChange={() => undefined}
                />
              </div>
            </div>
          ) : (
            <div className="studio-compare-grid">
              <article className="studio-compare-card" data-mm-surface="student">
                <div className="studio-compare-card-label">
                  {ui("수정 전 (승인본 ")}{approvedRevision})
                </div>
                <StudentProblemView
                  item={approvedItem}
                  value=""
                  enabled={false}
                  locale={locale}
                  onChange={() => undefined}
                />
              </article>
              <article className="studio-compare-card is-after" data-mm-surface="student">
                <div className="studio-compare-card-label">
                  {ui("수정 후 (리비전 ")}{revision})
                </div>
                <StudentProblemView
                  item={candidateItem}
                  value=""
                  enabled={false}
                  locale={locale}
                  onChange={() => undefined}
                />
              </article>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
