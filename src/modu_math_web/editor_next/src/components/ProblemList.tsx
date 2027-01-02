import { getReviewLightState, LanguageComparison, type ReviewLightState } from "@modu/student-renderer";
import { language as screenLanguage, useUi } from "../editorLanguage";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { loadStudentPreview, listProblems, trialMode, type ProblemSummary } from "../api/editorApi";
import { loadReviewSummary, type ReviewSummary } from "../api/reviewApi";
import { ReviewTrafficLight } from "../konva_editor/ReviewPanel";

export const problemLanguages = ["ko", "uk"] as const;
export type ProblemLanguage = (typeof problemLanguages)[number];

interface ProblemListProps {
  selectedProblemId: string;
  language: ProblemLanguage;
  onOpenProblem: (problemId: string) => void;
  onPrefetchProblem?: (problemId: string) => void;
  onLanguageChange: (language: ProblemLanguage) => void;
  reviewVersion?: number;
  reviewSummaries?: Record<string, ReviewSummary>;
  onReviewAdmin?: (allowed: boolean) => void;
  onReviewsLoaded?: (items: Record<string, ReviewSummary> | undefined) => void;
  onOpenProblemReview?: (problemId: string) => void;
  studioCatalog?: ReactNode;
  sourceExplorer?: ReactNode;
}

type ListedProblem = ProblemSummary & { history?: ProblemSummary[] };

function groupOfflineDrafts(problems: ProblemSummary[]): ListedProblem[] {
  const rows: ListedProblem[] = [];
  const drafts = new Map<string, ProblemSummary[]>();
  for (const problem of problems) {
    const id = problem.offline_draft?.source_id;
    if (!id) {
      rows.push(problem);
      continue;
    }
    const versions = drafts.get(id);
    if (versions) versions.push(problem);
    else drafts.set(id, [problem]);
  }
  for (const versions of drafts.values()) {
    versions.sort((a, b) => b.offline_draft!.modified - a.offline_draft!.modified
      || a.problem_id.localeCompare(b.problem_id));
    rows.push({ ...versions[0], history: versions.slice(1) });
  }
  return rows;
}

interface ProblemTreeNode {
  name: string;
  path: string;
  folders: Map<string, ProblemTreeNode>;
  problems: ListedProblem[];
}

type ReviewFilter = "all" | "draft" | ReviewLightState;
const reviewFilters = [
  { key: "all", label: "전체" },
  { key: "blue", label: "수정 완료", dot: "blue" },
  { key: "none", label: "미진행" },
  { key: "red", label: "불량", dot: "red" },
  { key: "yellow", label: "개선", dot: "yellow" },
  { key: "green", label: "합격", dot: "green" },
  { key: "approved", label: "최종 확정", dot: "approved" },
  { key: "draft", label: "미배포" },
] as const satisfies readonly { key: ReviewFilter; label: string; dot?: string }[];

export function ProblemList({ selectedProblemId, language, onOpenProblem, onPrefetchProblem, onLanguageChange,
  reviewVersion, reviewSummaries, onReviewAdmin, onReviewsLoaded, onOpenProblemReview, studioCatalog, sourceExplorer }: ProblemListProps) {
  const ui = useUi();
  const [explorerMode, setExplorerMode] = useState<"files" | "sources">("files");
  const [problems, setProblems] = useState<ProblemSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [autoCollapsedLang, setAutoCollapsedLang] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Record<string, ReviewSummary>>();
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter | null>(null);
  const [reviewError, setReviewError] = useState(false);

  useEffect(() => {
    if (reviewSummaries) setReviews(reviewSummaries);
  }, [reviewSummaries]);

  useEffect(() => {
    if (reviewVersion === undefined) return;
    let cancelled = false;
    let loading = false;
    const refresh = () => {
      if (loading) return;
      loading = true;
      void loadReviewSummary(trialMode()).then((data) => {
        if (cancelled) return;
        setReviews(data.items);
        setReviewError(false);
        onReviewAdmin?.(data.admin);
        onReviewsLoaded?.(data.items);
      }).catch((reason) => {
        if (cancelled) return;
        setReviews(undefined);
        setReviewError(!/^Error: HTTP (401|403)\b/.test(String(reason)));
        onReviewAdmin?.(false);
        onReviewsLoaded?.(undefined);
      }).finally(() => { loading = false; });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", refresh);
    };
  }, [reviewVersion, onReviewAdmin]);

  useEffect(() => {
    let canceled = false;
    let refreshing = false;
    setLoading(true);
    const refresh = (initial = false) => {
      if (refreshing || (!initial && document.hidden)) return;
      refreshing = true;
      void listProblems({ force: !initial })
        .then((response) => {
          if (canceled) return;
          setProblems(response.problems);
          setError(null);
        })
        .catch((err: unknown) => {
          if (!canceled && initial) setError(String(err));
        })
        .finally(() => {
          refreshing = false;
          if (!canceled) setLoading(false);
        });
    };
    refresh(true);
    const refreshVisible = () => refresh();
    const local = ["localhost", "127.0.0.1"].includes(window.location.hostname);
    const interval = trialMode() || local ? window.setInterval(refreshVisible, 30_000) : undefined;
    if (interval !== undefined) {
      window.addEventListener("focus", refreshVisible);
      document.addEventListener("visibilitychange", refreshVisible);
    }
    return () => {
      canceled = true;
      if (interval !== undefined) {
        window.clearInterval(interval);
        window.removeEventListener("focus", refreshVisible);
        document.removeEventListener("visibilitychange", refreshVisible);
      }
    };
  }, []);

  const languageProblems = useMemo(() => groupOfflineDrafts(
    problems.filter((problem) => problem.language === language)
  ), [language, problems]);
  const selectedProblem = useMemo(() => problems.find((problem) => problem.problem_id === selectedProblemId) ?? null, [problems, selectedProblemId]);
  const reviewCounts = useMemo(() => {
    const counts: Record<ReviewFilter, number> = {
      all: 0,
      draft: 0,
      red: 0,
      yellow: 0,
      blue: 0,
      green: 0,
      approved: 0,
      none: 0,
    };
    if (!reviews) return counts;
    for (const problem of languageProblems) {
      const review = reviews[problem.problem_id];
      if (review) {
        counts.all += 1;
        counts[getReviewLightState(review)] += 1;
      } else {
        if (problem.offline_draft) counts.all += 1;
        counts.draft += 1;
      }
    }
    return counts;
  }, [languageProblems, reviews]);

  const activeFilter = reviewFilter ?? (reviewCounts.all === 0 && reviewCounts.draft > 0 ? "draft" : "all");
  const filteredProblems = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    return languageProblems.filter((problem) => {
      if (normalizedQuery && !problemMatches(problem, normalizedQuery)) return false;
      if (problem.offline_draft && activeFilter === "all") return true;
      if (!reviews) return true;
      const review = reviews[problem.problem_id];
      if (activeFilter === "draft") return !review;
      return Boolean(review && (activeFilter === "all" || getReviewLightState(review) === activeFilter));
    });
  }, [query, languageProblems, reviews, activeFilter]);

  const tree = useMemo(() => buildProblemTree(filteredProblems), [filteredProblems]);
  const allFolderPaths = useMemo(() => collectFolderPaths(tree), [tree]);
  const searching = query.trim().length > 0 || (Boolean(reviews) && activeFilter !== "all");
  const scopeCount = reviews ? reviewCounts[activeFilter === "draft" ? "draft" : "all"] : languageProblems.length;

  useEffect(() => {
    if (languageProblems.length <= 50 || autoCollapsedLang === language) return;
    const next = new Set(collectFolderPaths(buildProblemTree(languageProblems)));
    if (selectedProblem && selectedProblem.language === language) {
      let acc = "";
      for (const part of problemFolderParts(selectedProblem)) {
        acc = acc ? `${acc}/${part}` : part;
        next.delete(acc);
      }
    }
    setCollapsed(next);
    setAutoCollapsedLang(language);
  }, [language, languageProblems, selectedProblem, autoCollapsedLang]);

  const allCollapsed = allFolderPaths.length > 0 && allFolderPaths.every((p) => collapsed.has(p));
  const toggleAllFolders = () => {
    setCollapsed(allCollapsed ? new Set() : new Set(allFolderPaths));
  };

  const toggleFolder = (path: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const locale = screenLanguage.useLocale();
  const equivalents = selectedProblem?.equivalent_problem_ids;
  const switchLanguage = (nextLanguage: ProblemLanguage) => {
    if (nextLanguage === language) return;
    const equivalentProblemId = selectedProblem?.equivalent_problem_ids?.[nextLanguage];
    onLanguageChange(nextLanguage);
    if (equivalentProblemId) onOpenProblem(equivalentProblemId);
  };

  return (
    <aside className="problem-list-panel">
      <div className="panel-title">{ui("문제 탐색")}</div>
      {sourceExplorer && (
        <div className="problem-explorer-mode-tabs" role="tablist" aria-label={ui("탐색기 보기 전환")}>
          <button
            type="button"
            role="tab"
            aria-selected={explorerMode === "files"}
            className={`problem-explorer-mode-tab${explorerMode === "files" ? " is-active" : ""}`}
            onClick={() => setExplorerMode("files")}
          >
            {ui("문항 파일")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={explorerMode === "sources"}
            className={`problem-explorer-mode-tab${explorerMode === "sources" ? " is-active" : ""}`}
            title={ui("원본 이미지 보관함에서 새 문항을 만들거나 현재 문항에 원본을 연결합니다")}
            onClick={() => setExplorerMode("sources")}
          >
            {ui("원본 보관함")}
          </button>
        </div>
      )}
      {sourceExplorer && explorerMode === "sources" ? (
        sourceExplorer
      ) : (
      <>
      {studioCatalog}
      <div className="problem-language-block">
      <div className="problem-language-toggle" role="tablist" aria-label={locale === "ko" ? "문항 언어" : "Мова завдань"}>
        {problemLanguages.map((option) => {
          const equivalentProblemId = selectedProblem?.equivalent_problem_ids?.[option];
          const isActive = option === language;
          const missing = !isActive && selectedProblem?.language != null && !equivalentProblemId;
          return (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={isActive ? "active" : ""}
              title={missing ? ui("이 언어에 같은 문제가 없습니다.") : languageLabel(option)}
              onClick={() => switchLanguage(option)}
            >
              {languageLabel(option)}
            </button>
          );
        })}
      </div>
      {equivalents?.ko && equivalents.uk
        ? <LanguageComparison key={selectedProblemId} locale={locale} comparisonKey={`editor.${equivalents.ko}`}
            load={() => Promise.all([loadStudentPreview(equivalents.ko), loadStudentPreview(equivalents.uk)])} />
        : selectedProblem && <small>{locale === "ko" ? "비교 가능한 번역 쌍 없음" : "Немає доступної пари для порівняння"}</small>}
      </div>
      <div className="problem-search-wrap">
        <input
          className="problem-search-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={ui("파일명 또는 폴더 검색")}
          aria-label={ui("파일명 또는 폴더 검색")}
        />
        <div className="problem-count-row">
          <div className="problem-count">
            {filteredProblems.length} / {scopeCount}{ui("개")}</div>
          {allFolderPaths.length > 0 && !searching && (
            <button type="button" className="problem-tree-toggle-all" onClick={toggleAllFolders}>
              {allCollapsed ? ui("모두 펼치기") : ui("모두 접기")}
            </button>
          )}
        </div>
      </div>
      {reviews && (
        <div className="review-filter-chips" role="group" aria-label={ui("검토 신호등 필터")}>
          {reviewFilters.filter(({ key }) => key !== "draft" || reviewCounts.draft > 0 || activeFilter === key).map((filter) => (
            <button
              key={filter.key}
              type="button"
              className={`review-filter-chip${activeFilter === filter.key ? " is-active" : ""}`}
              aria-pressed={activeFilter === filter.key}
              onClick={() => setReviewFilter(filter.key)}
            >
              {"dot" in filter && <i className={`review-filter-dot is-${filter.dot}`} aria-hidden="true" />}
              {ui(filter.label)}{" "}<span className="review-filter-count">{reviewCounts[filter.key]}</span>
            </button>
          ))}
        </div>
      )}
      {reviewError && <small role="status">{ui("검토 현황을 불러오지 못했습니다.")}</small>}
      {loading ? <div className="problem-list-status">{ui("문제를 불러오는 중…")}</div> : null}
      {error ? <div className="problem-list-error">{error}</div> : null}
      <div className="problem-scroll tree-scroll" aria-label="Problem tree">
        {filteredProblems.length ? (
          <ProblemTree
            node={tree}
            selectedProblemId={selectedProblemId}
            collapsed={collapsed}
            searching={searching}
            onToggleFolder={toggleFolder}
            onOpenProblem={onOpenProblem}
            onPrefetchProblem={onPrefetchProblem}
            reviews={reviews}
            onOpenProblemReview={onOpenProblemReview}
          />
        ) : (
          <div className="problem-empty">{ui("검색 결과가 없습니다.")}</div>
        )}
      </div>
      </>
      )}
    </aside>
  );
}

function ProblemTree({
  node,
  selectedProblemId,
  collapsed,
  searching,
  onToggleFolder,
  onOpenProblem,
  onPrefetchProblem,
  reviews,
  onOpenProblemReview,
}: {
  node: ProblemTreeNode;
  selectedProblemId: string;
  collapsed: Set<string>;
  searching: boolean;
  onToggleFolder: (path: string) => void;
  onOpenProblem: (problemId: string) => void;
  onPrefetchProblem?: (problemId: string) => void;
  reviews?: Record<string, ReviewSummary>;
  onOpenProblemReview?: (problemId: string) => void;
}) {
  const ui = useUi();
  const folders = Array.from(node.folders.values()).sort(compareFolderNodes);
  const files = [...node.problems].sort((a, b) => problemFileName(a).localeCompare(problemFileName(b), "ko", { numeric: true }));

  return (
    <ul className="problem-tree-list">
      {folders.map((folder) => {
        const isCollapsed = !searching && collapsed.has(folder.path);
        const folderCount = countTreeProblems(folder);
        return (
          <li className="problem-tree-item" key={folder.path}>
            <button type="button" className="problem-folder-row" onClick={() => onToggleFolder(folder.path)}>
              <span className="problem-chevron">{isCollapsed ? "▸" : "▾"}</span>
              <span className="problem-folder-name">{folder.name}</span>
              <span className="problem-folder-count">{folderCount}</span>
            </button>
            {isCollapsed ? null : (
              <ProblemTree
                node={folder}
                selectedProblemId={selectedProblemId}
                collapsed={collapsed}
                searching={searching}
                onToggleFolder={onToggleFolder}
                onOpenProblem={onOpenProblem}
                onPrefetchProblem={onPrefetchProblem}
                reviews={reviews}
                onOpenProblemReview={onOpenProblemReview}
              />
            )}
          </li>
        );
      })}
      {files.map((problem) => {
        const history = problem.history ?? [];
        const viewingPrevious = history.some(item => item.problem_id === selectedProblemId);
        const summary = reviews?.[problem.problem_id];
        const wf = summary?.workflow_status;
        const lightState = summary ? getReviewLightState(summary) : undefined;
        const wfLabel = wf === "approved" ? ui(" · 최종 확정") : wf === "fixed_pending_deploy" ? ui(" · 수정 완료(재배포 대기)") : "";
        const lightTitle = summary
          ? lightState === "none"
            ? ui("미진행")
            : `검토 투표: 불량 ${summary.fail} · 개선 ${summary.improve} · 합격 ${summary.pass}${wfLabel}`
          : reviews ? ui("미배포") : "";
        const hasVotes = Boolean(summary && (summary.fail + summary.improve + summary.pass > 0));
        return (
          <li className="problem-tree-item" key={problem.problem_id}>
            <div className="problem-file-row-wrap">
              <button
                type="button"
                className={problem.problem_id === selectedProblemId ? "problem-file-row active" : "problem-file-row"}
                style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 6 }}
                title={lightTitle ? `${problemTitle(problem)} (${lightTitle})` : problemTitle(problem)}
                onClick={() => onOpenProblem(problem.problem_id)}
                onPointerEnter={() => onPrefetchProblem?.(problem.problem_id)}
                onFocus={() => onPrefetchProblem?.(problem.problem_id)}
              >
                {lightState && <span
                  className={`problem-traffic-dot is-${lightState}`}
                  aria-label={lightTitle}
                  title={lightTitle}
                />}
                <span className="problem-file-name">{problemDisplayName(problem)}
                  {problem.offline_draft && <small style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {problem.offline_draft.prompt || problem.offline_draft.title}
                  </small>}
                </span>
                {problem.has_input_png ? (
                  <span className="problem-source-pill" title={ui("원본 이미지 있음")}>
                    {ui("원본")}
                  </span>
                ) : null}
              </button>
              {hasVotes && (
                <ReviewTrafficLight
                  summary={summary}
                  compact
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenProblem(problem.problem_id);
                    onOpenProblemReview?.(problem.problem_id);
                  }}
                />
              )}
            </div>
            {history.length > 0 && (
              <details className="offline-draft-history" style={{ paddingLeft: 8, fontSize: 12 }}>
                <summary style={{ cursor: "pointer" }}>
                  {viewingPrevious ? "이전 버전 열람 중 · " : ""}이력 {history.length + 1}개
                </summary>
                {[problem, ...history].map((version, i) => (
                  <button key={version.problem_id} type="button"
                    className={version.problem_id === selectedProblemId ? "problem-file-row active" : "problem-file-row"}
                    title={problemTitle(version)}
                    onClick={() => onOpenProblem(version.problem_id)}>
                    {i === 0 ? "최신" : "이전"} · {new Date(version.offline_draft!.modified * 1000).toLocaleString("ko-KR", {
                      month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
                    })}
                  </button>
                ))}
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function languageLabel(language: ProblemLanguage): string {
  return {
    ko: "한국어",
    uk: "Українська",
  }[language];
}

function buildProblemTree(problems: ListedProblem[]): ProblemTreeNode {
  const root: ProblemTreeNode = { name: "", path: "", folders: new Map(), problems: [] };

  for (const problem of problems) {
    let node = root;
    for (const part of problemFolderParts(problem)) {
      const path = node.path ? `${node.path}/${part}` : part;
      let folder = node.folders.get(part);
      if (!folder) {
        folder = { name: part, path, folders: new Map(), problems: [] };
        node.folders.set(part, folder);
      }
      node = folder;
    }
    node.problems.push(problem);
  }

  return root;
}

function collectFolderPaths(node: ProblemTreeNode): string[] {
  const paths: string[] = [];
  for (const folder of node.folders.values()) {
    paths.push(folder.path);
    paths.push(...collectFolderPaths(folder));
  }
  return paths;
}

function countTreeProblems(node: ProblemTreeNode): number {
  let total = node.problems.length;
  for (const folder of node.folders.values()) {
    total += countTreeProblems(folder);
  }
  return total;
}

const TAIL_FOLDERS = new Set(["기타 초안", "오프라인 초안"]);

function compareFolderNodes(a: ProblemTreeNode, b: ProblemTreeNode): number {
  const aTail = TAIL_FOLDERS.has(a.name) ? 1 : 0;
  const bTail = TAIL_FOLDERS.has(b.name) ? 1 : 0;
  if (aTail !== bTail) return aTail - bTail;
  return a.name.localeCompare(b.name, "ko", { numeric: true });
}

function normalizeFolderSegment(segment: string): string[] {
  const datasetMatch = segment.match(/^(?:TS|VS)_\d+\.(.+?)(?:_\d+\.(?:객관식|주관식|서술형))?$/);
  if (datasetMatch) return [datasetMatch[1].trim()];
  const unitMatch = segment.match(/^(\d+학기)_0*(\d+단원)_(.+)$/);
  if (unitMatch) return [unitMatch[1], `${unitMatch[2]} · ${unitMatch[3].trim()}`];
  return [segment];
}

function problemFolderParts(problem: ProblemSummary): string[] {
  if (problem.offline_draft) return ["오프라인 초안"];
  const rawPath = problem.path || folderPathFromProblemId(problem.problem_id);
  const parts = rawPath.replace(/\\/g, "/").replace(/^\/+/, "").split("/").filter(Boolean);
  if (parts[0] === "problems") {
    if (problemLanguages.includes(parts[1] as ProblemLanguage)) parts.splice(0, 2);
    else parts.splice(0, 1);
  }
  if (parts.at(-1)?.endsWith(".dsl.py")) parts.pop();
  if (parts[0] === "drafts") {
    if (parts[1] === "offline") return ["오프라인 초안"];
    return ["기타 초안"];
  }
  return parts.flatMap(normalizeFolderSegment);
}

function problemFileName(problem: ProblemSummary): string {
  if (problem.offline_draft) return problem.offline_draft.source_id;
  const parts = problem.problem_id.replace(/\\/g, "/").split("/").filter(Boolean);
  const last = parts[parts.length - 1] || problem.problem_id;
  const cleaned = last.replace(/^(?:ko|uk):/, "");
  return cleaned.endsWith(".dsl.py") ? cleaned : `${cleaned}.dsl.py`;
}

function problemDisplayName(problem: ProblemSummary): string {
  return problemFileName(problem).replace(/\.dsl\.py$/, "");
}

function problemTitle(problem: ProblemSummary): string {
  if (problem.offline_draft) {
    const { source_id, title, prompt, modified } = problem.offline_draft;
    return [source_id, title, prompt, new Date(modified * 1000).toLocaleString(), problem.problem_id].join("\n");
  }
  const folder = problem.path || folderPathFromProblemId(problem.problem_id);
  return folder ? `${folder}/${problemFileName(problem)}` : problemFileName(problem);
}

function folderPathFromProblemId(problemId: string): string {
  const parts = problemId.replace(/\\/g, "/").split("/").filter(Boolean);
  if (parts.at(-1)?.endsWith(".dsl.py")) parts.pop();
  return parts.join("/");
}

function problemMatches(problem: ProblemSummary, normalizedQuery: string): boolean {
  return (
    normalizeSearch(problem.offline_draft?.prompt ?? "").includes(normalizedQuery) ||
    normalizeSearch(problem.offline_draft?.title ?? "").includes(normalizedQuery) ||
    normalizeSearch(problem.problem_id).includes(normalizedQuery) ||
    normalizeSearch(problem.root).includes(normalizedQuery) ||
    normalizeSearch(problem.path).includes(normalizedQuery) ||
    normalizeSearch(problem.canonical_problem_id ?? "").includes(normalizedQuery) ||
    normalizeSearch(problemFileName(problem)).includes(normalizedQuery)
  );
}

function normalizeSearch(value: string): string {
  return value.trim().toLocaleLowerCase("ko");
}
